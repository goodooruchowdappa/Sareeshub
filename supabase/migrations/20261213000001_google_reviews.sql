-- Google reviews imported by admin + review source.
-- Imported reviews have no buyer account: user_id becomes nullable, author_name holds the Google name.
alter table public.reviews alter column user_id drop not null;
alter table public.reviews add column if not exists source text not null default 'site' check (source in ('site','google'));
alter table public.reviews add column if not exists author_name text check (length(author_name) <= 80);
create index if not exists reviews_source_idx on public.reviews (shop_id, source);

-- Imported reviews must not notify the seller as if a buyer had just posted.
create or replace function public.on_review_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare _s public.shops;
begin
  if new.source <> 'site' then return null; end if;
  select * into _s from public.shops where id = new.shop_id;
  if not _s.unclaimed then
    perform public.notify(_s.owner_id, 'review_new', 'New ' || new.rating || '★ review for ' || _s.name,
      left(coalesce(new.comment, ''), 120), '/seller?shop=' || _s.id || '&tab=reviews');
  end if;
  return null;
end $$;

-- Shop page payload: show the Google author name and the review source.
create or replace function public.get_shop_base(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  _s public.shops;
  _uid uuid := auth.uid();
  _pl public.plans;
begin
  select * into _s from public.shops where slug = p_slug;
  if not found then return null; end if;
  if _s.status <> 'approved' and _s.owner_id is distinct from _uid and not public.is_admin() then
    return null;
  end if;
  _pl := public.shop_plan(_s.id);
  return jsonb_build_object(
    'shop', jsonb_build_object(
      'id', _s.id, 'slug', _s.slug, 'name', _s.name, 'kind', _s.kind, 'tagline', _s.tagline,
      'description', _s.description, 'owner_name', _s.owner_name, 'phone', _s.phone,
      'whatsapp', _s.whatsapp, 'email', _s.email, 'website', _s.website, 'instagram', _s.instagram,
      'hours', _s.hours, 'established_year', _s.established_year, 'address_line', _s.address_line,
      'landmark', _s.landmark, 'locality', _s.locality, 'city', _s.city, 'district', _s.district,
      'state', _s.state, 'country', _s.country, 'country_code', _s.country_code,
      'postal_code', _s.postal_code, 'lat', _s.lat, 'lng', _s.lng, 'photos', to_jsonb(_s.photos),
      'status', _s.status, 'rating_avg', _s.rating_avg, 'rating_count', _s.rating_count,
      'approved_at', _s.approved_at, 'updated_at', _s.updated_at,
      'featured', coalesce(_pl.featured, false), 'plan_name', _pl.name,
      'tags', public.tag_list(array(select tag_id from public.shop_tags where shop_id = _s.id))),
    'products', coalesce((select jsonb_agg(public.product_card(p) order by p.created_at desc)
                          from public.products p where p.shop_id = _s.id and p.active), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'rating', r.rating, 'comment', r.comment, 'created_at', r.created_at,
               'author', coalesce(r.author_name, public.reviewer_name(pr.full_name, pr.email)), 'avatar', pr.avatar_url, 'source', r.source,
               'seller_reply', r.seller_reply, 'replied_at', r.replied_at)
             order by r.created_at desc)
      from (select * from public.reviews where shop_id = _s.id and not hidden
            order by created_at desc limit 50) r
      left join public.profiles pr on pr.id = r.user_id), '[]'::jsonb),
    'rating_breakdown', (select jsonb_object_agg(g, (select count(*) from public.reviews r
                                                      where r.shop_id = _s.id and not r.hidden and r.rating = g))
                         from generate_series(1, 5) g),
    'nearby', coalesce((
      select jsonb_agg(x.card order by x.d)
      from (select public.shop_card(n, _s.lat, _s.lng) as card, public.distance_km(_s.lat, _s.lng, n.lat, n.lng) as d
            from public.shops n where n.status = 'approved' and n.id <> _s.id
              and n.lat between _s.lat - 1 and _s.lat + 1 and n.lng between _s.lng - 1 and _s.lng + 1
            order by d limit 6) x), '[]'::jsonb)
  );
end $$;

-- Admin: import reviews (e.g. copied from the shop's Google Maps page) for one shop.
-- p_items: [{author, rating, comment, date (YYYY-MM-DD, optional)}]. Duplicates are skipped.
create or replace function public.admin_import_reviews(p_shop uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  _it jsonb; _n integer := 0; _skip integer := 0;
  _author text; _rating integer; _comment text; _date timestamptz;
begin
  perform public.require_admin();
  if not exists (select 1 from public.shops where id = p_shop) then raise exception 'Shop not found.'; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Nothing to import.'; end if;
  if jsonb_array_length(p_items) > 200 then raise exception 'Import at most 200 reviews at a time.'; end if;
  for _it in select * from jsonb_array_elements(p_items) loop
    _author := left(trim(coalesce(_it ->> 'author', '')), 80);
    _comment := left(public.nz(_it ->> 'comment'), 1000);
    begin _rating := (_it ->> 'rating')::integer; exception when others then _rating := null; end;
    begin _date := coalesce(nullif(_it ->> 'date', '')::timestamptz, now()); exception when others then _date := now(); end;
    if length(_author) < 2 or _rating is null or _rating not between 1 and 5 then _skip := _skip + 1; continue; end if;
    if exists (select 1 from public.reviews where shop_id = p_shop and source = 'google'
               and author_name = _author and coalesce(comment, '') = coalesce(_comment, '')) then
      _skip := _skip + 1; continue;
    end if;
    insert into public.reviews (shop_id, user_id, rating, comment, source, author_name, created_at)
    values (p_shop, null, _rating, _comment, 'google', _author, least(_date, now()));
    _n := _n + 1;
  end loop;
  return jsonb_build_object('imported', _n, 'skipped', _skip);
end $$;

create or replace function public.admin_shop_google_reviews(p_shop uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'author', r.author_name, 'rating', r.rating,
           'comment', r.comment, 'created_at', r.created_at, 'hidden', r.hidden) order by r.created_at desc)
         from public.reviews r where r.shop_id = p_shop and r.source = 'google'), '[]'::jsonb);
end $$;

create or replace function public.admin_delete_imported_review(p_review uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  delete from public.reviews where id = p_review and source = 'google';
  if not found then raise exception 'Only imported Google reviews can be deleted here.'; end if;
end $$;

-- Admin reviews list: show imported author names and the source.
create or replace function public.admin_reviews(p_hidden boolean default null, p_q text default null,
                                                 p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (
    with rows as (
      select r.*, s.name as shop_name, s.slug as shop_slug, pr.email, pr.full_name
      from public.reviews r join public.shops s on s.id = r.shop_id
      left join public.profiles pr on pr.id = r.user_id
      where (p_hidden is null or r.hidden = p_hidden)
        and (public.nz(p_q) is null or r.comment ilike '%' || p_q || '%' or s.name ilike '%' || p_q || '%')
    )
    select jsonb_build_object('total', (select count(*) from rows),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'id', x.id, 'rating', x.rating, 'comment', x.comment, 'hidden', x.hidden, 'hidden_reason', x.hidden_reason,
          'created_at', x.created_at, 'shop_name', x.shop_name, 'shop_slug', x.shop_slug,
          'author', coalesce(x.author_name, x.full_name, x.email), 'email', x.email, 'source', x.source,
          'seller_reply', x.seller_reply)
          order by x.created_at desc)
        from (select * from rows order by created_at desc
              limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) x), '[]'::jsonb))
  );
end $$;

revoke all on function public.admin_import_reviews(uuid, jsonb), public.admin_shop_google_reviews(uuid),
  public.admin_delete_imported_review(uuid) from public, anon;
grant execute on function public.admin_import_reviews(uuid, jsonb), public.admin_shop_google_reviews(uuid),
  public.admin_delete_imported_review(uuid) to authenticated;
