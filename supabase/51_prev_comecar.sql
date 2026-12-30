-- 30/12/2026: data de arranque da Preventiva (separador Preventiva → «Mudar», só o dono).
-- Muda só a primeira data (inicio) dos planos que ainda nunca foram feitos; não toca no técnico nem cria ordens.
-- mapa = [{"id": "...", "inicio": "2027-01-04"}, ...]; muda tudo ou nada.
create or replace function public.prev_comecar(mapa jsonb)
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare n integer;
begin
  if not coalesce(public.ve_stock(), false) then raise exception 'Só o dono pode mudar o arranque da Preventiva.'; end if;
  update planos p set inicio = x.inicio
    from jsonb_to_recordset(mapa) as x(id text, inicio date)
   where p.id = x.id and x.inicio is not null and p.ultima is null
     and not exists (select 1 from ordens o where o.plan_id = p.id and o.estado = 'concluida');
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.prev_comecar(jsonb) from public, anon;
grant execute on function public.prev_comecar(jsonb) to authenticated;
