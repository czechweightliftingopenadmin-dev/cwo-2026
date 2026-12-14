-- Overflow between the A and B parts of a split class, before anyone leaves the class.
--
-- Until now max_v_a was a hard line: when the B group was over capacity, its weakest
-- athlete moved to the group of the same sex nearest in time, even into another class's
-- session (14 December 2026: Men 85 kg B was one over, and its weakest went to Men
-- 60–70 kg while Men 85 kg A had a free place). Now max_v_a is only the starting line:
--   - B group over capacity and A group with room: the best of B move up to A;
--   - A group over capacity and B group with room: the weakest of A move down to B.
-- Only when both parts are full does the old rule move the weakest to the nearest group.
-- Athletes moved by hand (harmonogram_presuny) never move.

comment on column public.harmonogram_kategorie.max_v_a is
  'Athletes in group A before capacity: when one part is full and the other has room, the line moves.';

create or replace function public.harmonogram_rozdeleni()
returns table (athlete_id uuid, skupina smallint, cast_kategorie text, zpusob text)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
declare
  v_ids uuid[];
  v_skupiny smallint[];
  v_casti text[];
  v_zpusoby text[];
  v_pohlavi text[];
  v_rucne boolean[];
  v_vahovky text[];
  g record;
  k record;
  j integer;
  i integer;
  prebytek integer;
  cil smallint;
begin
  with aktivni as (
    select a.id, a.sex, a.weight_class, a.total, a.last_name, a.first_name, p.skupina as rucne
    from public.athletes a
    join public.registrations r on r.id = a.registration_id
    left join public.harmonogram_presuny p on p.athlete_id = a.id
    where r.status = 'active'
  ), poradi as (
    select z.*, row_number() over (
      partition by z.sex, z.weight_class, z.rucne is null
      order by z.total desc, z.last_name, z.first_name
    ) as poradi
    from aktivni z
  )
  select
    array_agg(z.id order by z.total desc, z.last_name, z.first_name, z.id),
    array_agg(coalesce(z.rucne, case when k.skupina_b is not null and z.poradi > k.max_v_a
      then k.skupina_b else k.skupina end) order by z.total desc, z.last_name, z.first_name, z.id),
    array_agg(case when z.rucne is null and k.skupina_b is not null
      then case when z.poradi > k.max_v_a then 'B' else 'A' end end
      order by z.total desc, z.last_name, z.first_name, z.id),
    array_agg(case when z.rucne is not null then 'ručně'
      when k.skupina is null then 'kategorie nemá skupinu'
      else 'pravidlo' end order by z.total desc, z.last_name, z.first_name, z.id),
    array_agg(z.sex order by z.total desc, z.last_name, z.first_name, z.id),
    array_agg(z.rucne is not null order by z.total desc, z.last_name, z.first_name, z.id),
    array_agg(z.weight_class order by z.total desc, z.last_name, z.first_name, z.id)
  into v_ids, v_skupiny, v_casti, v_zpusoby, v_pohlavi, v_rucne, v_vahovky
  from poradi z
  left join public.harmonogram_kategorie k on k.pohlavi = z.sex and k.vahovka = z.weight_class;

  if v_ids is null then
    return;
  end if;

  -- Split classes first: the line between A and B moves before anyone leaves the class.
  -- The arrays run from the highest total to the lowest, so the strongest of B has the
  -- lowest index and the weakest of A the highest.
  for k in
    select hk.pohlavi, hk.vahovka, hk.skupina, hk.skupina_b, a.kapacita as kapacita_a,
      b.kapacita as kapacita_b
    from public.harmonogram_kategorie hk
    join public.harmonogram_skupiny a on a.id = hk.skupina
    join public.harmonogram_skupiny b on b.id = hk.skupina_b
    where hk.skupina_b is not null
    order by hk.cislo
  loop
    -- A over capacity, B with room: the weakest of A move down.
    loop
      exit when (select count(*) from unnest(v_skupiny) x where x = k.skupina) <= k.kapacita_a
        or (select count(*) from unnest(v_skupiny) x where x = k.skupina_b) >= k.kapacita_b;
      select max(o.i) into j
      from unnest(v_skupiny, v_casti, v_pohlavi, v_vahovky) with ordinality as o (s, c, p, v, i)
      where o.s = k.skupina and o.c = 'A' and o.p = k.pohlavi and o.v = k.vahovka;
      exit when j is null;
      v_skupiny[j] := k.skupina_b;
      v_casti[j] := 'B';
    end loop;
    -- B over capacity, A with room: the best of B move up.
    loop
      exit when (select count(*) from unnest(v_skupiny) x where x = k.skupina_b) <= k.kapacita_b
        or (select count(*) from unnest(v_skupiny) x where x = k.skupina) >= k.kapacita_a;
      select min(o.i) into j
      from unnest(v_skupiny, v_casti, v_pohlavi, v_vahovky) with ordinality as o (s, c, p, v, i)
      where o.s = k.skupina_b and o.c = 'B' and o.p = k.pohlavi and o.v = k.vahovka;
      exit when j is null;
      v_skupiny[j] := k.skupina;
      v_casti[j] := 'A';
    end loop;
  end loop;

  -- Full groups, in time order. The arrays run from the highest total to the lowest,
  -- so the weakest athletes are the last ones; hand-picked athletes stay.
  for g in
    select s.id, s.nazev, s.kapacita, s.den + s.zacatek as cas
    from public.harmonogram_skupiny s
    where s.soutezni
    order by s.den, s.zacatek, s.id
  loop
    prebytek := (select count(*) from unnest(v_skupiny) x where x = g.id) - g.kapacita;
    continue when prebytek <= 0;
    for i in
      select o.i from unnest(v_skupiny, v_rucne) with ordinality as o (s, r, i)
      where o.s = g.id and not o.r
      order by o.i desc
      limit prebytek
    loop
      select s.id into cil
      from public.harmonogram_skupiny s
      where s.soutezni and s.id <> g.id
        and exists (select 1 from public.harmonogram_kategorie k
          where k.pohlavi = v_pohlavi[i] and s.id in (k.skupina, k.skupina_b))
        and (select count(*) from unnest(v_skupiny) x where x = s.id) < s.kapacita
      order by abs(extract(epoch from (s.den + s.zacatek) - g.cas)), s.den, s.zacatek, s.id
      limit 1;
      if cil is not null then
        v_skupiny[i] := cil;
        v_casti[i] := null;
        v_zpusoby[i] := format('přesun z plné skupiny %s', g.nazev);
      end if;
    end loop;
  end loop;

  return query
  select v_ids[o], v_skupiny[o], v_casti[o], v_zpusoby[o]
  from generate_subscripts(v_ids, 1) as o;
end;
$$;
