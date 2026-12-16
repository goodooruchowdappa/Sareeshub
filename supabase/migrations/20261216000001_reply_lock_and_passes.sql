-- Custom requests: contact unlocks only after shortlisting, decisions are final, and request passes can be bought repeatedly.
-- Safe to run more than once.

-- 1) Buyer sees a seller's phone / WhatsApp only once the reply is shortlisted.
create or replace function public.get_request(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  _r public.custom_requests;
  _admin boolean := public.is_admin();
begin
  perform public.require_user();
  select * into _r from public.custom_requests where id = p_id;
  if not found or (_r.user_id <> auth.uid() and not _admin) then raise exception 'Request not found.'; end if;
  if _r.user_id = auth.uid() then
    update public.request_responses set seen_by_buyer = true where request_id = p_id and not seen_by_buyer;
  end if;
  return jsonb_build_object(
    'request', to_jsonb(_r) - 'user_id' || jsonb_build_object('tags', public.request_tag_list(_r.id),
       'status', case when _r.status = 'open' and _r.expires_at <= now() then 'expired' else _r.status end),
    'responses', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'message', x.message, 'price_inr', x.price_inr, 'ready_in_days', x.ready_in_days,
        'images', to_jsonb(x.images), 'status', x.status, 'hidden', x.hidden, 'created_at', x.created_at, 'updated_at', x.updated_at,
        'shop', case when x.status = 'shortlisted' or _admin
                     then public.shop_card(s, _r.lat, _r.lng)
                     else public.shop_card(s, _r.lat, _r.lng) - 'phone' - 'whatsapp' end
                 || jsonb_build_object('country_code', s.country_code))
        order by (x.status = 'shortlisted') desc, x.created_at)
      from public.request_responses x join public.shops s on s.id = x.shop_id
      where x.request_id = p_id and (not x.hidden or _admin)), '[]'::jsonb)
  );
end $$;

-- 2) The buyer's choice is final: sent -> shortlisted or declined, nothing after that.
create or replace function public.set_response_status(p_response uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  _x public.request_responses;
  _r public.custom_requests;
  _owner uuid;
begin
  perform public.require_user();
  if p_status not in ('shortlisted', 'declined') then raise exception 'Unknown status.'; end if;
  select * into _x from public.request_responses where id = p_response;
  select * into _r from public.custom_requests where id = _x.request_id;
  if _r.id is null or _r.user_id <> auth.uid() then raise exception 'Reply not found.'; end if;
  if _x.status <> 'sent' then raise exception 'You have already made your choice for this reply. It cannot be changed.'; end if;
  update public.request_responses set status = p_status where id = p_response;
  if p_status = 'shortlisted' then
    select owner_id into _owner from public.shops where id = _x.shop_id;
    perform public.notify(_owner, 'response_shortlisted', 'A buyer shortlisted your reply',
      _r.title || ' — expect a call or WhatsApp soon.', '/seller?tab=requests');
  end if;
end $$;

-- 3) The seller can edit a reply only until the buyer decides.
create or replace function public.respond_request(p_shop uuid, p_request uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  _s public.shops := public.owned_shop(p_shop);
  _r public.custom_requests;
  _existing public.request_responses;
  _images text[];
  _id uuid;
begin
  if not exists (select 1 from public.request_unlocks where request_id = p_request and shop_id = p_shop) then
    raise exception 'Open the request before replying.';
  end if;
  select * into _r from public.custom_requests where id = p_request;
  if _r.status <> 'open' or _r.expires_at <= now() then raise exception 'This request is closed.'; end if;
  if length(coalesce(public.nz(p ->> 'message'), '')) < 2 then raise exception 'Write a short message to the buyer.'; end if;
  _images := public.check_media_paths(array(select jsonb_array_elements_text(coalesce(p -> 'images', '[]'))), 4);
  select * into _existing from public.request_responses where request_id = p_request and shop_id = p_shop;
  if _existing.id is null then
    if _r.response_count >= public.setting_int('max_responses_per_request', 10) then
      raise exception 'This buyer already has enough replies. Watch for the next request!';
    end if;
    insert into public.request_responses (request_id, shop_id, message, price_inr, ready_in_days, images)
    values (p_request, p_shop, trim(p ->> 'message'), nullif(p ->> 'price_inr', '')::integer,
            nullif(p ->> 'ready_in_days', '')::integer, _images)
    returning id into _id;
    perform public.notify(_r.user_id, 'response_new', _s.name || ' replied to your request',
      left(trim(p ->> 'message'), 120), '/account/requests?id=' || _r.id);
  else
    if _existing.status <> 'sent' then
      raise exception 'The buyer has already decided on your reply, so it can no longer be edited.';
    end if;
    update public.request_responses set message = trim(p ->> 'message'), price_inr = nullif(p ->> 'price_inr', '')::integer,
      ready_in_days = nullif(p ->> 'ready_in_days', '')::integer, images = _images, seen_by_buyer = false
    where id = _existing.id returning id into _id;
  end if;
  return jsonb_build_object('id', _id);
end $$;

-- 4) Every request-pass purchase adds its own allowance (buy as many times as you like).
create or replace function public.buyer_status(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  _pl public.plans := public.buyer_plan(p_user);
  _since timestamptz;
  _ends timestamptz;
  _n integer := 1;
  _quota integer;
  _used integer;
  _refunded integer;
begin
  if _pl.code = 'buyer_free' or _pl.code is null then
    _since := now() - make_interval(days => coalesce(_pl.duration_days, 30));
  else
    select min(starts_at), max(ends_at), count(*) into _since, _ends, _n from public.user_subscriptions
    where user_id = p_user and plan_code = _pl.code and starts_at <= now() and ends_at > now();
  end if;
  _quota := case when _pl.request_quota is null then null else _pl.request_quota * greatest(_n, 1) end;
  select count(*) filter (where public.request_counts(r)), count(*) filter (where not public.request_counts(r))
  into _used, _refunded from public.custom_requests r where r.user_id = p_user and r.created_at >= _since;
  return jsonb_build_object('plan_code', _pl.code, 'plan_name', _pl.name, 'quota', _quota,
    'used', _used, 'refunded', _refunded,
    'remaining', case when _quota is null then null else greatest(_quota - _used, 0) end,
    'ends_at', _ends, 'passes', greatest(_n, 1));
end $$;

-- Limited passes start now and add to what you already have; unlimited plans extend the end date.
create or replace function public.payment_mark_paid(p_order_id text, p_payment_id text,
                                                     p_amount_paise integer, p_method text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  _pay public.payments;
  _pl public.plans;
  _ends timestamptz;
  _start timestamptz;
begin
  select * into _pay from public.payments where razorpay_order_id = p_order_id for update;
  if not found then raise exception 'Unknown order %', p_order_id; end if;
  select * into _pl from public.plans where code = _pay.plan_code;
  if _pay.status = 'paid' then
    return jsonb_build_object('status', 'paid', 'already', true, 'ends_at',
      case when _pl.audience = 'buyer'
           then (select max(ends_at) from public.user_subscriptions where user_id = _pay.user_id and plan_code = _pay.plan_code)
           else public.shop_plan_ends(_pay.shop_id) end);
  end if;
  if p_amount_paise is distinct from _pay.amount_paise then
    raise exception 'Amount mismatch for order %', p_order_id;
  end if;
  update public.payments set status = 'paid', razorpay_payment_id = p_payment_id, method = p_method,
    paid_at = now(), error_reason = null
  where id = _pay.id;
  if _pl.audience = 'buyer' then
    if _pl.request_quota is null then
      select max(ends_at) into _start from public.user_subscriptions
      where user_id = _pay.user_id and plan_code = _pay.plan_code and ends_at > now();
      _start := greatest(coalesce(_start, now()), now());
    else
      _start := now();
    end if;
    _ends := _start + make_interval(days => _pl.duration_days);
    insert into public.user_subscriptions (user_id, plan_code, starts_at, ends_at, payment_id)
    values (_pay.user_id, _pay.plan_code, _start, _ends, _pay.id);
  else
    _ends := public.grant_subscription(_pay.shop_id, _pay.plan_code, _pl.duration_days, _pay.id);
  end if;
  return jsonb_build_object('status', 'paid', 'already', false, 'ends_at', _ends);
end $$;
