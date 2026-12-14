-- Security hardening. Safe to run more than once; does not change any behaviour for normal use.

-- 1) Shop website must be an http(s) link (blocks javascript: links saved by a malicious seller).
update public.shops set website = 'https://' || trim(website)
  where website is not null and trim(website) <> '' and trim(website) !~* '^[a-z][a-z0-9+.-]*:';
update public.shops set website = null
  where website is not null and website !~* '^https?://';
alter table public.shops drop constraint if exists shops_website_http;
alter table public.shops add constraint shops_website_http check (website is null or website ~* '^https?://');

-- 2) Pending change requests may carry a website too: drop unsafe ones.
update public.shops set pending_changes = pending_changes - 'website'
  where pending_changes ? 'website' and coalesce(pending_changes ->> 'website', '') !~* '^https?://';

-- 3) Functions added after the first lock-down were still executable by "public"/anon. Lock them to signed-in users.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and (p.proname like 'admin\_%' or p.proname in ('submit_ad_request', 'my_ad_requests'))
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  -- Trigger / internal functions must never be callable through the API.
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.proname in ('welcome_new_user', 'on_shop_change', 'on_review_insert', 'handle_new_user', 'refresh_shop_rating')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- 4) Anything created from now on is private until a migration grants it explicitly.
alter default privileges in schema public revoke execute on functions from public, anon;
