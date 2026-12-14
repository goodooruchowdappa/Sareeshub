-- SareesHub — browser push notifications (free web push).
-- Run once in the Supabase SQL editor. Safe to re-run.

-- 1) Devices that allowed alerts. Nobody can read this table directly; only the functions below touch it.
create table if not exists public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on table public.push_subscriptions from public, anon, authenticated;

-- 2) Which notifications have already been pushed. Old ones are marked done so nobody gets a flood.
alter table public.notifications add column if not exists pushed_at timestamptz;
update public.notifications set pushed_at = now() where pushed_at is null;
create index if not exists notifications_push_idx on public.notifications (created_at) where pushed_at is null;

-- 3) Signed-in user turns alerts on / off for this device.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare _uid uuid := public.require_user();
begin
  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 1000
     or public.nz(p_p256dh) is null or public.nz(p_auth) is null or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'Invalid push subscription.';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, user_agent)
  values (p_endpoint, _uid, p_p256dh, p_auth, left(p_ua, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
  -- Do not push the backlog the moment someone turns alerts on.
  update public.notifications set pushed_at = now() where user_id = _uid and pushed_at is null;
end $$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
declare _uid uuid := public.require_user();
begin
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = _uid;
end $$;

-- 4) Server only: hand out unsent notifications together with the devices to send them to.
create or replace function public.notifications_to_push(p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _out jsonb;
begin
  with picked as (
    select n.id from public.notifications n
    where n.pushed_at is null and n.read_at is null and n.created_at > now() - interval '2 hours'
      and exists (select 1 from public.push_subscriptions s where s.user_id = n.user_id)
    order by n.created_at limit least(greatest(p_limit, 1), 200) for update skip locked
  ), upd as (
    update public.notifications n set pushed_at = now() from picked where n.id = picked.id returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'title', u.title, 'body', u.body, 'link', u.link,
                                               'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
  into _out from upd u join public.push_subscriptions s on s.user_id = u.user_id;
  return _out;
end $$;

-- Server only: forget devices that no longer exist (the browser told us 404 / 410).
create or replace function public.delete_push_endpoints(p_endpoints text[])
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = any(p_endpoints);
$$;

revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke all on function public.delete_push_subscription(text) from public, anon;
revoke all on function public.notifications_to_push(integer) from public, anon, authenticated;
revoke all on function public.delete_push_endpoints(text[]) from public, anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated;
grant execute on function public.notifications_to_push(integer) to service_role;
grant execute on function public.delete_push_endpoints(text[]) to service_role;
