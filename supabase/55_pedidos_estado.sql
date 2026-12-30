-- 30/12/2026: distingue «chegou parte e o resto já não vem» de «já chegou»
-- estado: 0 por encomendar, 1 encomendado, 2 chegou, 3 fechado sem chegar, 4 chegou parte e o resto já não vem
create or replace function public.meus_pedidos_material()
 returns table (id text, ordem_id text, linhas jsonb, estado int, prevista date, criada_em timestamptz)
 language sql stable security definer set search_path to 'public'
as $function$
  select e.id, e.ordem_id, (select jsonb_agg(jsonb_build_object('n', l->'n', 'q', l->'q')) from jsonb_array_elements(e.linhas) l),
    case when e.pedida is null then 0
         when not exists (
           select 1 from jsonb_array_elements(e.linhas) with ordinality as l(x, i)
           where (x->>'q')::numeric > coalesce((select sum((p->>1)::numeric) from jsonb_array_elements(e.entregas) t, jsonb_array_elements(t->'l') p where (p->>0)::int = i - 1), 0)) then 2
         when not e.fechada then 1
         when jsonb_array_length(e.entregas) = 0 then 3 else 4 end,
    case when e.pedida is not null then e.prevista end, e.criada_em
  from encomendas e
  where e.criado_por = auth.uid() and exists (select 1 from perfis p where p.id = auth.uid() and p.ativo and p.pede_mat)
  order by e.criada_em
$function$;
