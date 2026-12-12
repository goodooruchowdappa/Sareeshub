-- Sarees Hub — sellers can request the flying-bird advertisement; admin approves.
create table if not exists public.ad_requests (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  text        text,
  image_url   text,
  link        text not null,
  status      text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note  text,
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists ad_requests_status_idx on public.ad_requests (status, created_at desc);
alter table public.ad_requests enable row level security;
-- No policies: all access goes through the SECURITY DEFINER functions below.

-- Seller: send an ad request for one of their own shops.
create or replace function public.submit_ad_request(p_shop uuid, p_text text, p_image_url text, p_link text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  _uid uuid := public.require_user();
  _link text := public.nz(p_link);
  _id uuid;
begin
  if not exists (select 1 from public.shops where id = p_shop and owner_id = _uid) then
    raise exception 'This is not your shop.' using errcode = '42501';
  end if;
  if _link is null or _link !~* '^https?://' then
    raise exception 'Add the full link, starting with https://';
  end if;
  if public.nz(p_text) is null and public.nz(p_image_url) is null then
    raise exception 'Add a short text or an image for your advertisement.';
  end if;
  if (select count(*) from public.ad_requests where user_id = _uid and status = 'pending') >= 3 then
    raise exception 'You already have 3 requests waiting. Please wait for approval.';
  end if;
  insert into public.ad_requests (shop_id, user_id, text, image_url, link)
  values (p_shop, _uid, left(public.nz(p_text), 80), public.nz(p_image_url), left(_link, 500))
  returning id into _id;
  return jsonb_build_object('id', _id, 'status', 'pending');
end $$;

-- Seller: their own requests.
create or replace function public.my_ad_requests(p_shop uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'text', r.text, 'image_url', r.image_url, 'link', r.link,
           'status', r.status, 'admin_note', r.admin_note, 'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
  from public.ad_requests r
  where r.shop_id = p_shop and r.user_id = auth.uid()
$$;

-- Admin: list and decide.
create or replace function public.admin_list_ad_requests(p_status text default 'pending')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'shop_name', s.name, 'city', s.city, 'text', r.text,
           'image_url', r.image_url, 'link', r.link, 'status', r.status, 'admin_note', r.admin_note, 'created_at', r.created_at)
           order by r.created_at desc)
         from public.ad_requests r join public.shops s on s.id = r.shop_id
         where (p_status is null or r.status = p_status)), '[]'::jsonb);
end $$;

-- Approving makes it the live bird ad (same single-ad model as admin_upsert_ad).
create or replace function public.admin_review_ad_request(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _r public.ad_requests;
begin
  perform public.require_admin();
  select * into _r from public.ad_requests where id = p_id;
  if not found then raise exception 'Request not found.'; end if;
  update public.ad_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         admin_note = public.nz(p_note), reviewed_at = now()
   where id = p_id;
  if p_approve then
    update public.advertisements set active = false, updated_at = now() where active = true;
    insert into public.advertisements (image_url, text, link, active, updated_at)
    values (_r.image_url, _r.text, _r.link, true, now());
  end if;
  return jsonb_build_object('id', p_id, 'status', case when p_approve then 'approved' else 'rejected' end);
end $$;

grant execute on function public.submit_ad_request(uuid, text, text, text) to authenticated;
grant execute on function public.my_ad_requests(uuid) to authenticated;
grant execute on function public.admin_list_ad_requests(text) to authenticated;
grant execute on function public.admin_review_ad_request(uuid, boolean, text) to authenticated;
