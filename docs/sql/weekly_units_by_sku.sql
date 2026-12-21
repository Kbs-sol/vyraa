-- Aggregate-only, public-safe weekly unit counts for the storefront "N+ ordered this week" element.
-- Run in Supabase SQL editor (as postgres). Returns NO customer data: only sku + units.
-- Counts a rolling 7 days of real orders.
-- Admin order statuses (confirmed by the owner): Placed, Confirmed, Shipped, Delivered, Cancelled.
--   counted: placed, confirmed, shipped, delivered      excluded: cancelled (and anything unknown)
-- Admin payment filter: Cash on Delivery / Online. Both count (a COD order is a real order), so there is no payment filter.
-- Still worth one check in Supabase: `select status, count(*) from orders group by 1;` - if the stored values are spelled
-- differently (e.g. 'Placed' vs 'placed' is handled by lower(); 'out for delivery' is not), add them below.
create or replace function public.weekly_units_by_sku(p_days int default 7)
returns table(sku text, units int)
language sql stable security definer set search_path = public as $$
  select p.sku, sum(s.q)::int as units
  from (
    select case when coalesce(e->>'id', e->>'product_id') ~ '^[0-9]+$'
                then coalesce(e->>'id', e->>'product_id')::bigint end as pid,
           case when (e->>'quantity') ~ '^[0-9]+$' then greatest(1, (e->>'quantity')::int) else 1 end as q
    from public.orders o
    cross join lateral jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) e
    where o.created_at >= now() - make_interval(days => greatest(1, least(p_days, 31)))
      and lower(coalesce(o.status, '')) in ('placed','confirmed','shipped','delivered')
      and coalesce(o.source, 'website') <> 'test'
  ) s
  join public.products p on p.id = s.pid
  where p.sku is not null
  group by p.sku;
$$;
revoke all on function public.weekly_units_by_sku(int) from public;
grant execute on function public.weekly_units_by_sku(int) to anon, authenticated, service_role;
