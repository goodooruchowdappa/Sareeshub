-- Admin: bulk-import reviews for many shops from a spreadsheet.
-- Each item: {row, shop, author, rating, comment, date}. "shop" is the shop's page slug, exact name, or phone number.
create or replace function public.admin_import_reviews_bulk(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  _it jsonb; _n integer := 0; _skip integer := 0; _errs jsonb := '[]'::jsonb;
  _key text; _digits text; _shop uuid; _cnt integer; _row integer;
  _author text; _rating integer; _comment text; _date timestamptz;
begin
  perform public.require_admin();
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Nothing to import.'; end if;
  if jsonb_array_length(p_items) > 1000 then raise exception 'Import at most 1000 rows at a time.'; end if;
  for _it in select * from jsonb_array_elements(p_items) loop
    _row := coalesce((_it ->> 'row')::integer, 0);
    _key := lower(trim(coalesce(_it ->> 'shop', '')));
    _author := left(trim(coalesce(_it ->> 'author', '')), 80);
    _comment := left(public.nz(_it ->> 'comment'), 1000);
    begin _rating := round((_it ->> 'rating')::numeric)::integer; exception when others then _rating := null; end;
    begin _date := coalesce(nullif(_it ->> 'date', '')::timestamptz, now()); exception when others then _date := now(); end;
    _shop := null;
    if _key = '' then _errs := _errs || jsonb_build_object('row', _row, 'reason', 'Shop is empty'); continue; end if;
    if length(_author) < 2 then _errs := _errs || jsonb_build_object('row', _row, 'reason', 'Reviewer name missing'); continue; end if;
    if _rating is null or _rating not between 1 and 5 then _errs := _errs || jsonb_build_object('row', _row, 'reason', 'Stars must be 1 to 5'); continue; end if;
    -- Match: slug, then exact name, then phone (last 10 digits).
    select count(*), min(id::text)::uuid into _cnt, _shop from public.shops where lower(slug) = _key;
    if _cnt = 0 then
      select count(*), min(id::text)::uuid into _cnt, _shop from public.shops where lower(trim(name)) = _key;
    end if;
    if _cnt = 0 then
      _digits := right(regexp_replace(_key, '\D', '', 'g'), 10);
      if length(_digits) = 10 then
        select count(*), min(id::text)::uuid into _cnt, _shop from public.shops
        where right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) = _digits
           or right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = _digits;
      end if;
    end if;
    if _cnt = 0 then _errs := _errs || jsonb_build_object('row', _row, 'reason', 'Shop not found: ' || left(_it ->> 'shop', 60)); continue; end if;
    if _cnt > 1 then _errs := _errs || jsonb_build_object('row', _row, 'reason', 'More than one shop matches: ' || left(_it ->> 'shop', 60) || ' (use the page slug)'); continue; end if;
    if exists (select 1 from public.reviews where shop_id = _shop and source = 'google'
               and author_name = _author and coalesce(comment, '') = coalesce(_comment, '')) then
      _skip := _skip + 1; continue;
    end if;
    insert into public.reviews (shop_id, user_id, rating, comment, source, author_name, created_at)
    values (_shop, null, _rating, _comment, 'google', _author, least(_date, now()));
    _n := _n + 1;
  end loop;
  return jsonb_build_object('imported', _n, 'duplicates', _skip, 'errors', _errs);
end $$;

revoke all on function public.admin_import_reviews_bulk(jsonb) from public, anon;
grant execute on function public.admin_import_reviews_bulk(jsonb) to authenticated;
