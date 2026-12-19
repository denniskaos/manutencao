-- 19/12/2026: minutos da folha de horas (ex.: Jorge Meireles) por técnico e mês, para a Faturação.
-- Quem vê a Faturação (o dono e os administrativos com ve_fat) recebe só os minutos;
-- o que o técnico recebe (folha_valor) continua só para o dono.
create or replace function public.fat_folha(p_ini date, p_fim date)
 returns table(tecnico uuid, ano int, mes int, minutos bigint)
 language sql stable security definer set search_path to 'public'
as $$
  select h.tecnico, extract(year from h.dia)::int, extract(month from h.dia)::int, sum(h.minutos)::bigint
  from public.horas h join public.perfis p on p.id = h.tecnico and p.folha_horas
  where public.ve_fat() and h.dia between p_ini and p_fim
  group by 1, 2, 3
$$;
revoke all on function public.fat_folha(date, date) from public, anon;
grant execute on function public.fat_folha(date, date) to authenticated;
