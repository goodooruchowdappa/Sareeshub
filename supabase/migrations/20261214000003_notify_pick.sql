-- SareesHub — notifications: pick people by search, free-plan sellers/buyers, buyers on a plan.
-- Run once in the Supabase SQL editor. Safe to re-run.

create or replace function public.audience_users(p_audience text, p_detail text)
returns setof uuid language plpgsql stable security definer set search_path = '' as $$
declare _ids uuid[];
begin
  if p_audience = 'user' then
    return query select id from public.profiles where email = lower(trim(p_detail));
  elsif p_audience = 'picked' then
    begin
      _ids := string_to_array(coalesce(p_detail, ''), ',')::uuid[];
    exception when others then
      raise exception 'Pick the people again.';
    end;
    if coalesce(array_length(_ids, 1), 0) > 500 then raise exception 'Pick at most 500 people.'; end if;
    return query select id from public.profiles where id = any(_ids);
  elsif p_audience = 'all' then
    return query select id from public.profiles;
  elsif p_audience = 'sellers' then
    return query select distinct owner_id from public.shops where not unclaimed;
  elsif p_audience = 'buyers' then
    return query select id from public.profiles p where not exists (select 1 from public.shops s where s.owner_id = p.id and not s.unclaimed);
  elsif p_audience = 'pending_sellers' then
    return query select distinct owner_id from public.shops where status = 'pending' and not unclaimed;
  elsif p_audience = 'plan' then
    return query select distinct s.owner_id from public.shops s
      where not s.unclaimed and (public.shop_plan(s.id)).code = p_detail;
  elsif p_audience = 'free_sellers' then
    return query select distinct s.owner_id from public.shops s
      where not s.unclaimed and (public.shop_plan(s.id)).code = 'free';
  elsif p_audience = 'free_buyers' then
    return query select p.id from public.profiles p where (public.buyer_plan(p.id)).code = 'buyer_free';
  elsif p_audience = 'buyer_plan' then
    return query select p.id from public.profiles p where (public.buyer_plan(p.id)).code = p_detail;
  else
    raise exception 'Unknown audience.';
  end if;
end $$;

-- Search people by name, email or shop name (for the tick-box picker).
create or replace function public.admin_search_people(p_q text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare _q text := replace(replace(replace(lower(trim(coalesce(p_q, ''))), '\', '\\'), '%', '\%'), '_', '\_');
begin
  perform public.require_admin();
  if length(_q) < 2 then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(r))
    from (
      select p.id, p.email, p.full_name,
             coalesce((select array_agg(s.name order by s.name) from public.shops s where s.owner_id = p.id and not s.unclaimed), '{}') as shops
      from public.profiles p
      where p.email ilike '%' || _q || '%' or p.full_name ilike '%' || _q || '%'
         or exists (select 1 from public.shops s where s.owner_id = p.id and not s.unclaimed and s.name ilike '%' || _q || '%')
      order by p.email
      limit 25
    ) r), '[]'::jsonb);
end $$;

-- Same as before, but a picked list is stored in the history as a count instead of a long list of ids.
create or replace function public.admin_send_notification(
  p_audience text, p_detail text, p_title text, p_body text, p_link text default null, p_email boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  _uid uuid := public.require_admin();
  _title text := left(public.nz(p_title), 120);
  _body text := left(public.nz(p_body), 400);
  _link text := public.nz(p_link);
  _n integer;
begin
  if _title is null then raise exception 'Add a title.'; end if;
  if _link is not null and (_link !~ '^/' or _link ~ '^//' or _link ~ '://') then
    raise exception 'The link must start with / (a page on this site), for example /seller?tab=plan';
  end if;
  insert into public.notifications (user_id, kind, title, body, link, emailed_at)
  select u, 'announcement', _title, _body, _link, case when p_email then null else now() end
  from public.audience_users(p_audience, p_detail) u;
  get diagnostics _n = row_count;
  if _n = 0 then raise exception 'No one matches this audience.'; end if;
  insert into public.broadcasts (sent_by, audience, detail, title, body, link, recipients)
  values (_uid, p_audience, case when p_audience = 'picked' then null else public.nz(p_detail) end, _title, _body, _link, _n);
  return jsonb_build_object('sent', _n);
end $$;

revoke all on function public.audience_users(text, text) from public, anon, authenticated;
revoke all on function public.admin_search_people(text) from public, anon;
revoke all on function public.admin_send_notification(text, text, text, text, text, boolean) from public, anon;
grant execute on function public.admin_search_people(text) to authenticated;
grant execute on function public.admin_send_notification(text, text, text, text, text, boolean) to authenticated;
