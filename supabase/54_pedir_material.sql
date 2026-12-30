-- 30/12/2026: técnicos a pedir material na ordem (Equipa → pessoa → Acesso → «Pode pedir material»); só o dono liga.
-- O técnico nunca lê a tabela encomendas: pede e vê o estado dos seus pedidos por estas duas funções, sem preços nem fornecedores.
alter table public.perfis add column if not exists pede_mat boolean default false not null;
create or replace function public.proteger_perfil()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is not null and not public.ve_stock() then
    new.papel := old.papel;
    new.ativo := old.ativo;
    new.email := old.email;
    new.so_regista_material := old.so_regista_material;
    new.folha_horas := old.folha_horas;
    new.folha_ver := old.folha_ver;
    new.ve_stock := old.ve_stock;
    new.oculto := old.oculto;
    new.ve_plano := old.ve_plano;
    new.ve_fat := old.ve_fat;
    new.ve_prev := old.ve_prev;
    new.ronda := old.ronda;
    new.ronda_on := old.ronda_on;
    new.pede_mat := old.pede_mat;
  end if;
  return new;
end $function$;

-- pid vem do telemóvel: se o pedido for reenviado (falha de rede), não fica repetido
create or replace function public.pedir_material(pid text, vid text, material text, qtd numeric)
 returns text language plpgsql security definer set search_path to 'public'
as $function$
declare v ordens%rowtype; quem text; cond text; m text := left(trim(coalesce(material, '')), 200); n int;
begin
  select nome into quem from perfis where id = auth.uid() and ativo and pede_mat;
  if not found then raise exception 'sem permissão' using errcode = '42501'; end if;
  select * into v from ordens where id = vid and tecnico = auth.uid();
  if not found then raise exception 'sem permissão' using errcode = '42501'; end if;
  if m = '' or qtd is null or not (qtd > 0 and qtd < 10000) or coalesce(pid, '') !~ '^[a-z0-9]{8,40}$' then raise exception 'pedido inválido' using errcode = '23514'; end if;
  insert into encomendas (id, condo_id, ordem_id, pediu, linhas, criado_por)
  values (pid, v.condo_id, vid, quem, jsonb_build_array(jsonb_build_object('n', m, 'q', qtd)), auth.uid())
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  if n = 0 then return pid; end if;
  cond := coalesce((select coalesce(nullif(codigo,'') || ' — ', '') || nome from condominios where id = v.condo_id), '');
  insert into notificacoes (user_id, tipo, titulo, corpo, ordem_id)
  select id, 'mat', quem || ' precisa de material', trim(to_char(qtd, 'FM9999990.###'), '.') || ' × ' || m || case when cond <> '' then ' — ' || cond else '' end, vid
  from perfis where ve_stock and ativo and id is distinct from auth.uid();
  return pid;
end $function$;

-- estado: 0 por encomendar, 1 encomendado, 2 chegou, 3 fechado sem chegar
create or replace function public.meus_pedidos_material()
 returns table (id text, ordem_id text, linhas jsonb, estado int, prevista date, criada_em timestamptz)
 language sql stable security definer set search_path to 'public'
as $function$
  select e.id, e.ordem_id, (select jsonb_agg(jsonb_build_object('n', l->'n', 'q', l->'q')) from jsonb_array_elements(e.linhas) l),
    case when e.pedida is null then 0
         when not e.fechada and exists (
           select 1 from jsonb_array_elements(e.linhas) with ordinality as l(x, i)
           where (x->>'q')::numeric > coalesce((select sum((p->>1)::numeric) from jsonb_array_elements(e.entregas) t, jsonb_array_elements(t->'l') p where (p->>0)::int = i - 1), 0)) then 1
         when jsonb_array_length(e.entregas) = 0 then 3 else 2 end,
    case when e.pedida is not null then e.prevista end, e.criada_em
  from encomendas e
  where e.criado_por = auth.uid() and exists (select 1 from perfis p where p.id = auth.uid() and p.ativo and p.pede_mat)
  order by e.criada_em
$function$;
revoke all on function public.pedir_material(text, text, text, numeric) from public, anon;
revoke all on function public.meus_pedidos_material() from public, anon;
grant execute on function public.pedir_material(text, text, text, numeric) to authenticated;
grant execute on function public.meus_pedidos_material() to authenticated;
