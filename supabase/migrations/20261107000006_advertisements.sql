-- Sarees Hub — Advertisement / flying-bird banner feature.
-- One active ad at a time (image, text, link). Admin manages via RPC.

-- ─────────────────────────────── Table ───────────────────────────────
create table if not exists public.advertisements (
  id          uuid primary key default gen_random_uuid(),
  image_url   text,              -- storage path in "media" bucket, e.g. "ads/banner.jpg"
  text        text,              -- caption shown on the banner
  link        text,              -- click-through URL
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Keep only one row (we upsert into id = well-known singleton)
-- RLS: table is not reachable via REST — only through RPC functions below.
alter table public.advertisements enable row level security;
-- No SELECT/INSERT/UPDATE/DELETE policies — all access goes through SECURITY DEFINER functions.

-- ─────────────────────────────── RPC: public read ────────────────────
-- Returns the single active ad, or null fields if none.
create or replace function public.get_active_ad()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object(
       'id',        a.id,
       'image_url', a.image_url,
       'text',      a.text,
       'link',      a.link
     )
     from public.advertisements a
     where a.active = true
     order by a.updated_at desc
     limit 1),
    'null'::jsonb
  )
$$;

-- ─────────────────────────────── RPC: admin upsert ───────────────────
-- Creates or replaces the advertisement (keeps only one active row).
create or replace function public.admin_upsert_ad(
  p_image_url text default null,
  p_text      text default null,
  p_link      text default null,
  p_active    boolean default true
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  _uid uuid := public.require_admin();
  _row public.advertisements;
begin
  -- Deactivate all existing ads then insert fresh (simple single-ad model)
  update public.advertisements set active = false, updated_at = now() where active = true;

  if p_active then
    insert into public.advertisements (image_url, text, link, active, updated_at)
    values (
      public.nz(p_image_url),
      public.nz(p_text),
      public.nz(p_link),
      true,
      now()
    )
    returning * into _row;

    return jsonb_build_object(
      'id',        _row.id,
      'image_url', _row.image_url,
      'text',      _row.text,
      'link',      _row.link,
      'active',    _row.active
    );
  end if;

  return jsonb_build_object('active', false);
end $$;

-- ─────────────────────────────── Grants ──────────────────────────────
grant execute on function public.get_active_ad()         to anon, authenticated;
grant execute on function public.admin_upsert_ad(text, text, text, boolean) to authenticated;
