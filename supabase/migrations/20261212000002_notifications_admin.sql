-- Sarees Hub — welcome + "waiting for approval" notifications, admin bulk / individual / offer notifications.

-- 1) Welcome notification for every new account.
create or replace function public.welcome_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, kind, title, body, link, emailed_at)
  values (new.id, 'welcome', 'Welcome to Sarees Hub',
          'Find saree shops and weavers near you, or send a custom saree request. Selling sarees? Register your shop for free.',
          '/', now());
  return new;
end $$;
drop trigger if exists on_auth_user_welcome on auth.users;
create trigger on_auth_user_welcome after insert on auth.users
  for each row execute function public.welcome_new_user();

-- 2) Tell the seller their shop is waiting for approval (admins were already told).
create or replace function public.on_shop_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' and not public.is_admin() then
      perform public.notify_admins('shop_pending', 'New shop waiting for approval', new.name || ' · ' || new.city, '/admin?tab=pending');
      perform public.notify(new.owner_id, 'shop_received', 'We received your shop',
        new.name || ' is waiting for approval. We usually check within a day. Meanwhile, add your best sarees.', '/seller?shop=' || new.id);
    end if;
    return null;
  end if;
  if new.status is distinct from old.status and not new.unclaimed then
    if new.status = 'approved' and old.status in ('pending', 'rejected') then
      perform public.notify(new.owner_id, 'shop_approved', 'Your shop is live on Sarees Hub 🎉',
        new.name || ' is now on the map. Add your best sarees and share your shop link.', '/seller?shop=' || new.id);
    elsif new.status = 'rejected' then
      perform public.notify(new.owner_id, 'shop_rejected', 'Your shop needs a few changes',
        coalesce(new.review_note, 'Please check your details and resubmit.'), '/seller?shop=' || new.id || '&tab=details');
    elsif new.status = 'suspended' then
      perform public.notify(new.owner_id, 'shop_suspended', 'Your listing is hidden',
        coalesce(new.review_note, 'Please contact us.'), '/seller?shop=' || new.id);
    elsif new.status = 'pending' and old.status = 'rejected' then
      perform public.notify_admins('shop_pending', 'Shop resubmitted for approval', new.name || ' · ' || new.city, '/admin?tab=pending');
      perform public.notify(new.owner_id, 'shop_received', 'We received your changes',
        new.name || ' is waiting for approval again. We usually check within a day.', '/seller?shop=' || new.id);
    end if;
  end if;
  if new.pending_changes is not null and old.pending_changes is null then
    perform public.notify_admins('shop_changes', 'Shop change request', new.name, '/admin?tab=changes');
  end if;
  return null;
end $$;

-- 3) Admin sends: one person, everyone, sellers, buyers, sellers on a plan, sellers waiting for approval.
create table if not exists public.broadcasts (
  id          uuid primary key default gen_random_uuid(),
  sent_by     uuid references auth.users(id) on delete set null,
  audience    text not null,
  detail      text,
  title       text not null,
  body        text,
  link        text,
  recipients  integer not null default 0,
  created_at  timestamptz not null default now()
);
alter table public.broadcasts enable row level security;

-- Who would get it? (shared by the count preview and the send)
create or replace function public.audience_users(p_audience text, p_detail text)
returns setof uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if p_audience = 'user' then
    return query select id from public.profiles where email = lower(trim(p_detail));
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
  else
    raise exception 'Unknown audience.';
  end if;
end $$;

create or replace function public.admin_audience_count(p_audience text, p_detail text default null)
returns integer language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select count(*) from public.audience_users(p_audience, p_detail));
end $$;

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
  values (_uid, p_audience, public.nz(p_detail), _title, _body, _link, _n);
  return jsonb_build_object('sent', _n);
end $$;

create or replace function public.admin_broadcasts(p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(b) - 'sent_by' order by b.created_at desc)
                   from (select * from public.broadcasts order by created_at desc limit least(greatest(p_limit, 1), 100)) b), '[]'::jsonb);
end $$;

revoke all on function public.audience_users(text, text) from public, anon, authenticated;
revoke all on function public.admin_audience_count(text, text) from public, anon;
revoke all on function public.admin_send_notification(text, text, text, text, text, boolean) from public, anon;
revoke all on function public.admin_broadcasts(integer) from public, anon;
grant execute on function public.admin_audience_count(text, text) to authenticated;
grant execute on function public.admin_send_notification(text, text, text, text, text, boolean) to authenticated;
grant execute on function public.admin_broadcasts(integer) to authenticated;
