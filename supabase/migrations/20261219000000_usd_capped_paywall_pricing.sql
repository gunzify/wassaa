-- Non-Nigerian members see credit packs in USD at a capped ₦1,500 = $1
-- display rate. Paystack continues to settle every purchase in naira, using
-- the authoritative pack price for the member's country band.
--
-- This replaces the earlier per-country display currency map (GHS, KES, EUR,
-- GBP, CAD, etc.) so the paywall and credit store are consistent worldwide.

update public.fx_rates
   set ngn_per_unit = 1500.0000,
       updated_at = now()
 where currency = 'USD';

insert into public.fx_rates (currency, ngn_per_unit)
values ('USD', 1500.0000)
on conflict (currency) do update
  set ngn_per_unit = excluded.ngn_per_unit,
      updated_at = now();

create or replace function public.wassaa_display_currency(p_country text)
returns text language sql immutable as $$
  select case
    when upper(coalesce(nullif(btrim(p_country), ''), 'NG')) = 'NG' then 'NGN'
    else 'USD'
  end;
$$;

create or replace function public.wassaa_credit_packs_for(p_country text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with ctx as (
    select public.wassaa_pack_band(p_country) as band,
           public.wassaa_display_currency(p_country) as cur,
           case
             when public.wassaa_display_currency(p_country) = 'NGN' then 1::numeric
             else 1500::numeric
           end as rate
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.code,
           'name', p.name,
           'tagline', p.tagline,
           'credits', p.credits,
           'features', p.features,
           'isPopular', p.is_popular,
           'band', c.band,
           'priceNgn', (pr.amount_minor / 100)::numeric,
           'amountMinor', pr.amount_minor,
           'currency', 'NGN',
           'displayCurrency', c.cur,
           'displayPrice', round((pr.amount_minor / 100.0) / c.rate, 2)
         ) order by p.sort_order), '[]'::jsonb)
    from public.credit_packs p
    join public.credit_pack_prices pr on pr.pack_code = p.code
    join ctx c on c.band = pr.band
   where p.active;
$$;
revoke all on function public.wassaa_credit_packs_for(text) from public, anon, authenticated;
grant execute on function public.wassaa_credit_packs_for(text) to service_role;
