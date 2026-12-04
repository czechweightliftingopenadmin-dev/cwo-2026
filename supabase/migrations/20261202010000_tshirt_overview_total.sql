-- Keep the total below the last size in the Supabase Table Editor.
create or replace view public.prehled_tricek with (security_invoker = true) as
with pocty as (
  select a.tshirt_size, count(*)::integer as pocet
  from public.athletes a
  join public.registrations r on r.id = a.registration_id
  where r.status = 'active' and a.cwo and a.tshirt_size is not null
  group by a.tshirt_size
), prehled as (
  select v.cislo, v.velikost, coalesce(p.pocet, 0) as pocet
  from (values (1, 'XS'), (2, 'S'), (3, 'M'), (4, 'L'), (5, 'XL'), (6, 'XXL'))
    as v(cislo, velikost)
  left join pocty p on p.tshirt_size = v.velikost
)
select cislo, velikost, pocet from prehled
union all
select 7, 'Celkem', sum(pocet)::integer from prehled
order by cislo;
