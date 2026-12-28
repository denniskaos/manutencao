-- ============================================================
--  Esquema completo da base de dados (Supabase)
--  Exportado a 16/12/2026 do projeto em produção.
--
--  Serve para recriar a estrutura se o projeto Supabase se perder.
--  Só estrutura: tabelas, regras de acesso, funções, gatilhos,
--  armazenamento de fotografias e tempo real. NÃO tem dados
--  (os dados repõem-se a partir da cópia semanal).
--
--  Não inclui: definições de Auth (e-mails, URLs) nem as
--  Edge Functions (envio de notificações push).
--
--  Ordem para recriar num projeto novo: correr este ficheiro
--  inteiro no SQL Editor do Supabase.
-- ============================================================


-- ---------- sequências ----------

create sequence if not exists public.ordens_numero_seq;


-- ---------- tabelas ----------

create table if not exists public.acessos (
  id bigint generated always as identity not null,
  user_id uuid not null,
  quando timestamp with time zone default now() not null,
  aparelho text default ''::text not null
);

create table if not exists public.condominios (
  id text not null,
  codigo text default ''::text,
  nome text not null,
  morada text default ''::text,
  nif text default ''::text,
  fracoes text default ''::text,
  admin text default ''::text,
  contacto text default ''::text,
  notas text default ''::text,
  lat double precision,
  lon double precision,
  geo_fonte text default ''::text not null
);

create table if not exists public.condominos (
  id text not null,
  condo_id text not null,
  fracao text default ''::text,
  nome text not null,
  telefone text default ''::text,
  email text default ''::text,
  notas text default ''::text
);

create table if not exists public.empresa (
  id integer default 1 not null,
  nome text default ''::text not null,
  subtitulo text default ''::text not null,
  logo text default ''::text not null,
  cor text default ''::text not null,
  ultima_copia date
);

create table if not exists public.equipamentos (
  id text not null,
  condo_id text not null,
  nome text not null,
  tipo text default ''::text,
  local text default ''::text,
  marca text default ''::text,
  modelo text default ''::text,
  serie text default ''::text,
  empresa text default ''::text,
  notas text default ''::text
);

create table if not exists public.folha_valor (
  user_id uuid not null,
  valor numeric default 0 not null,
  dia_inicio integer default 1 not null
);

create table if not exists public.horas (
  id text not null,
  tecnico uuid not null,
  dia date not null,
  condo_id text,
  local text default ''::text not null,
  entrada text default ''::text not null,
  saida text default ''::text not null,
  minutos integer default 0 not null,
  descricao text default ''::text not null,
  criado_por uuid default auth.uid(),
  criado_em timestamp with time zone default now() not null
);

create table if not exists public.materiais (
  codigo text not null,
  nome text not null,
  ordem integer default 0 not null,
  ativo boolean default true not null,
  grupo text default ''::text not null,
  fornecedor text default ''::text not null
);

create table if not exists public.materiais_precos (
  codigo text not null,
  preco numeric(10,2) default 0 not null
);

create table if not exists public.notificacoes (
  id bigint generated always as identity not null,
  user_id uuid not null,
  tipo text not null,
  titulo text not null,
  corpo text default ''::text,
  ordem_id text,
  criada_em timestamp with time zone default now() not null,
  lida boolean default false not null,
  enviada boolean default false not null,
  condo_id text
);

create table if not exists public.ordens (
  id text not null,
  titulo text not null,
  condo_id text not null,
  equip_id text,
  zona text default ''::text,
  tecnico uuid,
  tipo text default 'corretiva'::text,
  prioridade text default 'media'::text,
  estado text default 'aberta'::text not null,
  data date,
  solicitante text default ''::text,
  descricao text default ''::text,
  checklist jsonb default '[]'::jsonb not null,
  pecas jsonb default '[]'::jsonb not null,
  fotos jsonb default '[]'::jsonb not null,
  notas text default ''::text,
  tempo integer default 0,
  plan_id text,
  criada date default CURRENT_DATE,
  criada_em timestamp with time zone default now(),
  criado_por uuid,
  atribuida date,
  atribuida_em timestamp with time zone,
  atribuido_por uuid,
  concluida date,
  concluida_em timestamp with time zone,
  concluida_antes date,
  concluido_por uuid,
  deslocacoes integer default 1 not null,
  so_material boolean default false not null,
  numero bigint default nextval('ordens_numero_seq'::regclass) not null,
  empresa text default ''::text not null,
  contactada date,
  ref_externa text default ''::text not null,
  extra text default ''::text not null,
  origem_stock text,
  dias jsonb default '[]'::jsonb not null,
  falta text default ''::text not null,
  de_folha boolean default false not null,
  ja_tratada boolean default false not null,
  orc_de text,
  orc_enviado date,
  orc_valor numeric,
  orc_empresa text default ''::text,
  orc_nota text default ''::text,
  agenda_dia date,
  agenda_ordem integer,
  agenda_adiada integer default 0 not null,
  agenda_motivo text,
  agenda_fixa boolean default false not null,
  sem_custo boolean default false not null,
  acomp_nota text,
  foc_nao jsonb
);

create table if not exists public.perfis (
  id uuid not null,
  nome text default ''::text not null,
  email text,
  telefone text default ''::text,
  papel text default 'tec'::text not null,
  ativo boolean default true not null,
  criado_em timestamp with time zone default now() not null,
  assinatura text default ''::text not null,
  ve_stock boolean default false not null,
  oculto boolean default false not null,
  so_regista_material boolean default false not null,
  folha_horas boolean default false not null,
  folha_ver boolean default false not null,
  ve_plano boolean default false not null
);

create table if not exists public.planos (
  id text not null,
  titulo text not null,
  condo_id text not null,
  equip_id text,
  zona text default ''::text,
  tecnico uuid,
  periodo integer default 30 not null,
  inicio date,
  ultima date,
  checklist jsonb default '[]'::jsonb not null
);

create table if not exists public.push_subscricoes (
  endpoint text not null,
  user_id uuid not null,
  p256dh text not null,
  auth text not null,
  criado_em timestamp with time zone default now() not null
);

create table if not exists public.stock_artigos (
  codigo text not null,
  minimo numeric default 10 not null,
  custo numeric,
  categoria text default ''::text not null
);

create table if not exists public.stock_locais (
  id text not null,
  nome text not null,
  tipo text not null,
  tecnico uuid,
  matricula text default ''::text not null,
  ordem integer default 0 not null,
  ativo boolean default true not null,
  lotacao jsonb default '{}'::jsonb not null
);

create table if not exists public.stock_mov (
  id bigint generated always as identity not null,
  data date default CURRENT_DATE not null,
  criado_em timestamp with time zone default now() not null,
  tipo text not null,
  codigo text not null,
  qtd numeric not null,
  origem text,
  destino text,
  ordem_id text,
  condo_id text,
  preco numeric,
  fornecedor text default ''::text not null,
  documento text default ''::text not null,
  obs text default ''::text not null,
  criado_por uuid default auth.uid()
);

create table if not exists public.tarifas (
  id integer default 1 not null,
  deslocacao numeric(10,2) default 0 not null,
  hora numeric(10,2) default 0 not null,
  extra_a numeric(10,2) default 50 not null,
  extra_e numeric(10,2) default 75 not null,
  extras jsonb default '{}'::jsonb not null -- preço por tipo de manutenção (chave de tipos_manutencao)
);

-- v269: tipos de manutenção extra (A, E e os que o Daniel juntar). ordens.extra guarda a chave.
create table if not exists public.tipos_manutencao (
  chave text primary key,
  nome text not null,
  ordem integer not null default 0,
  ativo boolean not null default true
);
insert into public.tipos_manutencao (chave, nome, ordem) values ('A','Manutenção A',1),('E','Manutenção E',2) on conflict do nothing;

create table if not exists public.tarifas_tecnico (
  user_id uuid not null,
  hora1 numeric(10,2) not null,
  hora numeric(10,2) not null
);

create table if not exists public.visitas (
  id text not null,
  tecnico uuid default auth.uid() not null,
  condo_id text,
  dia date not null,
  entrada text default ''::text not null,
  saida text default ''::text not null,
  resposta text default ''::text not null,
  nota text default ''::text not null,
  criado_em timestamp with time zone default now() not null
);

create table if not exists public.zonas_resp (
  zona text not null,
  tecnico uuid
);


-- ---------- chaves e verificações ----------

alter table public.acessos add constraint acessos_pkey PRIMARY KEY (id);
alter table public.condominios add constraint condominios_pkey PRIMARY KEY (id);
alter table public.condominos add constraint condominos_pkey PRIMARY KEY (id);
alter table public.empresa add constraint empresa_id_check CHECK ((id = 1));
alter table public.empresa add constraint empresa_pkey PRIMARY KEY (id);
alter table public.equipamentos add constraint equipamentos_pkey PRIMARY KEY (id);
alter table public.folha_valor add constraint folha_valor_dia_inicio_check CHECK (((dia_inicio >= 1) AND (dia_inicio <= 28)));
alter table public.folha_valor add constraint folha_valor_pkey PRIMARY KEY (user_id);
alter table public.horas add constraint horas_minutos_check CHECK (((minutos >= 0) AND (minutos <= 1440)));
alter table public.horas add constraint horas_pkey PRIMARY KEY (id);
alter table public.materiais_precos add constraint materiais_precos_pkey PRIMARY KEY (codigo);
alter table public.materiais add constraint materiais_pkey PRIMARY KEY (codigo);
alter table public.notificacoes add constraint notificacoes_pkey PRIMARY KEY (id);
alter table public.ordens add constraint ordens_estado_check CHECK ((estado = ANY (ARRAY['aberta'::text, 'curso'::text, 'concluida'::text, 'orcamento'::text])));
alter table public.ordens add constraint ordens_extra_chk CHECK ((extra = ANY (ARRAY[''::text, 'A'::text, 'E'::text])));
alter table public.ordens add constraint ordens_pkey PRIMARY KEY (id);
alter table public.perfis add constraint perfis_papel_check CHECK ((papel = ANY (ARRAY['tec'::text, 'admin'::text])));
alter table public.perfis add constraint perfis_pkey PRIMARY KEY (id);
alter table public.planos add constraint planos_pkey PRIMARY KEY (id);
alter table public.push_subscricoes add constraint push_subscricoes_pkey PRIMARY KEY (endpoint);
alter table public.stock_artigos add constraint stock_artigos_pkey PRIMARY KEY (codigo);
alter table public.stock_locais add constraint stock_locais_pkey PRIMARY KEY (id);
alter table public.stock_locais add constraint stock_locais_tipo_check CHECK ((tipo = ANY (ARRAY['armazem'::text, 'carrinha'::text])));
alter table public.stock_mov add constraint stock_mov_check CHECK (((origem IS NOT NULL) OR (destino IS NOT NULL)));
alter table public.stock_mov add constraint stock_mov_check1 CHECK ((origem IS DISTINCT FROM destino));
alter table public.stock_mov add constraint stock_mov_pkey PRIMARY KEY (id);
alter table public.stock_mov add constraint stock_mov_qtd_check CHECK ((qtd > (0)::numeric));
alter table public.stock_mov add constraint stock_mov_tipo_check CHECK ((tipo = ANY (ARRAY['inicial'::text, 'compra'::text, 'carga'::text, 'devolucao'::text, 'transferencia'::text, 'ajuste'::text, 'servico'::text])));
alter table public.tarifas_tecnico add constraint tarifas_tecnico_pkey PRIMARY KEY (user_id);
alter table public.tarifas add constraint tarifas_id_check CHECK ((id = 1));
alter table public.tarifas add constraint tarifas_pkey PRIMARY KEY (id);
alter table public.visitas add constraint visitas_pkey PRIMARY KEY (id);
alter table public.zonas_resp add constraint zonas_resp_pkey PRIMARY KEY (zona);

alter table public.acessos add constraint acessos_user_id_fkey FOREIGN KEY (user_id) REFERENCES perfis(id) ON DELETE CASCADE;
alter table public.condominos add constraint condominos_condo_id_fkey FOREIGN KEY (condo_id) REFERENCES condominios(id) ON DELETE CASCADE;
alter table public.equipamentos add constraint equipamentos_condo_id_fkey FOREIGN KEY (condo_id) REFERENCES condominios(id) ON DELETE RESTRICT;
alter table public.folha_valor add constraint folha_valor_user_id_fkey FOREIGN KEY (user_id) REFERENCES perfis(id) ON DELETE CASCADE;
alter table public.horas add constraint horas_condo_id_fkey FOREIGN KEY (condo_id) REFERENCES condominios(id) ON DELETE SET NULL;
alter table public.horas add constraint horas_tecnico_fkey FOREIGN KEY (tecnico) REFERENCES perfis(id) ON DELETE CASCADE;
alter table public.materiais_precos add constraint materiais_precos_codigo_fkey FOREIGN KEY (codigo) REFERENCES materiais(codigo) ON DELETE CASCADE;
alter table public.notificacoes add constraint notificacoes_ordem_id_fkey FOREIGN KEY (ordem_id) REFERENCES ordens(id) ON DELETE CASCADE;
alter table public.notificacoes add constraint notificacoes_user_id_fkey FOREIGN KEY (user_id) REFERENCES perfis(id) ON DELETE CASCADE;
alter table public.ordens add constraint ordens_atribuido_por_fkey FOREIGN KEY (atribuido_por) REFERENCES perfis(id) ON DELETE SET NULL;
alter table public.ordens add constraint ordens_concluido_por_fkey FOREIGN KEY (concluido_por) REFERENCES perfis(id) ON DELETE SET NULL;
alter table public.ordens add constraint ordens_condo_id_fkey FOREIGN KEY (condo_id) REFERENCES condominios(id) ON DELETE RESTRICT;
alter table public.ordens add constraint ordens_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES perfis(id) ON DELETE SET NULL;
alter table public.ordens add constraint ordens_equip_id_fkey FOREIGN KEY (equip_id) REFERENCES equipamentos(id) ON DELETE SET NULL;
alter table public.ordens add constraint ordens_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES planos(id) ON DELETE SET NULL;
alter table public.ordens add constraint ordens_tecnico_fkey FOREIGN KEY (tecnico) REFERENCES perfis(id) ON DELETE SET NULL;
alter table public.perfis add constraint perfis_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.planos add constraint planos_condo_id_fkey FOREIGN KEY (condo_id) REFERENCES condominios(id) ON DELETE RESTRICT;
alter table public.planos add constraint planos_equip_id_fkey FOREIGN KEY (equip_id) REFERENCES equipamentos(id) ON DELETE SET NULL;
alter table public.planos add constraint planos_tecnico_fkey FOREIGN KEY (tecnico) REFERENCES perfis(id) ON DELETE SET NULL;
alter table public.push_subscricoes add constraint push_subscricoes_user_id_fkey FOREIGN KEY (user_id) REFERENCES perfis(id) ON DELETE CASCADE;
alter table public.stock_artigos add constraint stock_artigos_codigo_fkey FOREIGN KEY (codigo) REFERENCES materiais(codigo) ON UPDATE CASCADE ON DELETE CASCADE;
alter table public.stock_locais add constraint stock_locais_tecnico_fkey FOREIGN KEY (tecnico) REFERENCES perfis(id) ON DELETE SET NULL;
alter table public.stock_mov add constraint stock_mov_codigo_fkey FOREIGN KEY (codigo) REFERENCES materiais(codigo) ON UPDATE CASCADE;
alter table public.stock_mov add constraint stock_mov_destino_fkey FOREIGN KEY (destino) REFERENCES stock_locais(id);
alter table public.stock_mov add constraint stock_mov_ordem_id_fkey FOREIGN KEY (ordem_id) REFERENCES ordens(id) ON DELETE CASCADE;
alter table public.stock_mov add constraint stock_mov_origem_fkey FOREIGN KEY (origem) REFERENCES stock_locais(id);
alter table public.tarifas_tecnico add constraint tarifas_tecnico_user_id_fkey FOREIGN KEY (user_id) REFERENCES perfis(id) ON DELETE CASCADE;
alter table public.zonas_resp add constraint zonas_resp_tecnico_fkey FOREIGN KEY (tecnico) REFERENCES perfis(id) ON DELETE SET NULL;


-- ---------- índices ----------

CREATE INDEX acessos_quando ON public.acessos USING btree (quando DESC);
CREATE INDEX acessos_user_idx ON public.acessos USING btree (user_id);
CREATE INDEX condominos_condo_idx ON public.condominos USING btree (condo_id);
CREATE INDEX equipamentos_condo_id_idx ON public.equipamentos USING btree (condo_id);
CREATE INDEX horas_condo_id_idx ON public.horas USING btree (condo_id);
CREATE INDEX horas_tec_dia ON public.horas USING btree (tecnico, dia);
CREATE INDEX notificacoes_ordem_idx ON public.notificacoes USING btree (ordem_id);
CREATE INDEX notificacoes_pend_idx ON public.notificacoes USING btree (enviada) WHERE (NOT enviada);
CREATE INDEX notificacoes_user_idx ON public.notificacoes USING btree (user_id, lida);
CREATE INDEX ordens_atribuido_por_idx ON public.ordens USING btree (atribuido_por);
CREATE INDEX ordens_concluido_por_idx ON public.ordens USING btree (concluido_por);
CREATE INDEX ordens_condo_idx ON public.ordens USING btree (condo_id);
CREATE INDEX ordens_criado_por_idx ON public.ordens USING btree (criado_por);
CREATE INDEX ordens_equip_id_idx ON public.ordens USING btree (equip_id);
CREATE INDEX ordens_estado_idx ON public.ordens USING btree (estado);
CREATE UNIQUE INDEX ordens_numero_uk ON public.ordens USING btree (numero);
CREATE INDEX ordens_plan_id_idx ON public.ordens USING btree (plan_id);
CREATE INDEX ordens_tecnico_idx ON public.ordens USING btree (tecnico);
CREATE INDEX planos_condo_idx ON public.planos USING btree (condo_id);
CREATE INDEX planos_equip_id_idx ON public.planos USING btree (equip_id);
CREATE INDEX planos_tecnico_idx ON public.planos USING btree (tecnico);
CREATE INDEX push_user_idx ON public.push_subscricoes USING btree (user_id);
CREATE INDEX stock_locais_tecnico_idx ON public.stock_locais USING btree (tecnico);
CREATE INDEX stock_mov_codigo_idx ON public.stock_mov USING btree (codigo);
CREATE INDEX stock_mov_destino_idx ON public.stock_mov USING btree (destino);
CREATE INDEX stock_mov_ordem_idx ON public.stock_mov USING btree (ordem_id);
CREATE INDEX stock_mov_origem_idx ON public.stock_mov USING btree (origem);
CREATE INDEX visitas_dia_idx ON public.visitas USING btree (dia);
CREATE INDEX zonas_resp_tecnico_idx ON public.zonas_resp USING btree (tecnico);


-- ---------- funções ----------

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.perfis where id = auth.uid() and papel = 'admin' and ativo);
$function$
;

CREATE OR REPLACE FUNCTION public.ve_stock()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select ve_stock and ativo from public.perfis where id = auth.uid()), false)
$function$
;

CREATE OR REPLACE FUNCTION public.apagar_predio(cid text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  fotos jsonb; nome text; r jsonb;
  n_ot int; n_cdm int; n_eq int; n_pl int; n_h int; n_mov int;
begin
  if not coalesce(public.ve_stock(), false) then
    raise exception 'Sem permissão';
  end if;
  select c.nome into nome from condominios c where c.id = cid;
  if nome is null then raise exception 'Prédio não encontrado'; end if;
  select coalesce(jsonb_agg(f), '[]'::jsonb) into fotos
    from ordens o, jsonb_array_elements_text(coalesce(o.fotos, '[]'::jsonb)) f where o.condo_id = cid;
  delete from notificacoes where condo_id = cid;
  delete from visitas where condo_id = cid;
  -- a folha de horas é do técnico: fica, mas sem ligação ao prédio
  update horas set local = case when coalesce(local,'') = '' then nome || ' (prédio removido)' else local end, condo_id = null where condo_id = cid;
  get diagnostics n_h = row_count;
  -- os movimentos de stock ficam (as contas do armazém dependem deles), sem ligação ao prédio
  update stock_mov set condo_id = null where condo_id = cid;
  get diagnostics n_mov = row_count;
  delete from ordens where condo_id = cid; get diagnostics n_ot = row_count;
  delete from planos where condo_id = cid; get diagnostics n_pl = row_count;
  delete from equipamentos where condo_id = cid; get diagnostics n_eq = row_count;
  delete from condominos where condo_id = cid; get diagnostics n_cdm = row_count;
  delete from condominios where id = cid;
  r := jsonb_build_object('nome', nome, 'fotos', fotos, 'ordens', n_ot, 'condominos', n_cdm, 'equipamentos', n_eq, 'planos', n_pl, 'horas', n_h, 'stock', n_mov);
  return r;
end $function$
;

CREATE OR REPLACE FUNCTION public.fechar_entregas()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  livres text[] := array['tecnico','criado_por','atribuido_por','concluido_por','equip_id'];
begin
  if old.so_material and old.titulo = 'Entrega de material'
     and old.criada_em < now() - interval '24 hours'
     and auth.uid() is not null then
    if tg_op = 'DELETE' then
      raise exception 'Esta entrega tem mais de 24 horas: já só pode ser consultada.';
    end if;
    if (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres) then
      raise exception 'Esta entrega tem mais de 24 horas: já só pode ser consultada.';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.guardar_posicao_condo(cid text, la double precision, lo double precision)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int; quem text; cond text;
begin
  if auth.uid() is null then raise exception 'sem sessão'; end if;
  if la is null or lo is null or la < 36 or la > 43 or lo < -10 or lo > -6 then raise exception 'posição inválida'; end if;
  update condominios set lat = round(la::numeric, 5), lon = round(lo::numeric, 5), geo_fonte = 'local'
   where id = cid and coalesce(geo_fonte, '') <> 'local';
  get diagnostics n = row_count;
  -- aviso ao dono (só quem vê o stock) quando alguém grava a localização de um prédio; nunca impede a gravação
  if n > 0 and not public.ve_stock() then
    begin
      quem := coalesce((select nome from perfis where id = auth.uid()), 'Alguém');
      cond := coalesce((select coalesce(nullif(codigo,'') || ' — ', '') || nome from condominios where id = cid), '');
      insert into notificacoes (user_id, tipo, titulo, corpo, condo_id)
      select id, 'geo', quem || ' guardou a localização de um prédio', cond, cid
      from perfis where ve_stock and ativo and id is distinct from auth.uid();
    exception when others then null;
    end;
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.minha_requisicao(ini date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare car record; fim date := ini + 6; r jsonb;
begin
  select id, nome, lotacao into car from stock_locais where tipo = 'carrinha' and ativo and tecnico = auth.uid() order by ordem limit 1;
  if car.id is null then return jsonb_build_object('carrinha', null); end if;
  select jsonb_build_object(
    'carrinha', car.id, 'nome', car.nome, 'lotacao', car.lotacao,
    'gasto', coalesce((select jsonb_object_agg(codigo, q) from (select codigo, sum(qtd) q from stock_mov where tipo = 'servico' and origem = car.id and data between ini and fim group by codigo) g), '{}'::jsonb),
    'extra', coalesce((select jsonb_object_agg(codigo, q) from (select codigo, sum(qtd) q from stock_mov where tipo = 'carga' and destino = car.id and data between ini and fim and coalesce(obs,'') not like 'Requisição %' group by codigo) x), '{}'::jsonb),
    'stock', coalesce((select jsonb_object_agg(codigo, q) from (select codigo, sum(case when destino = car.id then qtd else -qtd end) q from stock_mov where destino = car.id or origem = car.id group by codigo) s), '{}'::jsonb),
    'depois', coalesce((select jsonb_object_agg(codigo, q) from (select codigo, sum(qtd) q from stock_mov where tipo = 'servico' and origem = car.id and data > fim group by codigo) d), '{}'::jsonb),
    'entregue', coalesce((select jsonb_agg(jsonb_build_object('c', codigo, 'q', qtd, 'd', data, 'obs', obs)) from stock_mov where tipo = 'carga' and destino = car.id and data >= ini and obs like 'Requisição %'), '[]'::jsonb)
  ) into r;
  return r;
end $function$
;

CREATE OR REPLACE FUNCTION public.notificar_ordem()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  quem   uuid := auth.uid();
  nquem  text := coalesce((select nome from public.perfis where id = auth.uid()), 'Alguém');
  cond   text := coalesce((select coalesce(nullif(codigo,'') || ' — ', '') || nome from public.condominios where id = new.condo_id), '');
  corpo  text := new.titulo || case when cond <> '' then ' — ' || cond else '' end;
  dono   uuid;
  quem_admin boolean := public.is_admin();
begin
  -- ordem de orçamento criada por pedir_orcamento(): o aviso é feito pela própria função
  if coalesce(current_setting('app.orc', true), '') = '1' then return null; end if;
  if new.tecnico is not null and not coalesce(new.de_folha, false)
     and (tg_op = 'INSERT' or new.tecnico is distinct from old.tecnico)
     and new.tecnico is distinct from quem then
    insert into public.notificacoes (user_id, tipo, titulo, corpo, ordem_id)
    values (new.tecnico, 'atrib', 'Nova ordem atribuída por ' || nquem, corpo, new.id);
  end if;
  if tg_op = 'INSERT' and quem is not null and not quem_admin then
    insert into public.notificacoes (user_id, tipo, titulo, corpo, ordem_id)
    select id, 'ocorr', nquem || ' registou ' || case when new.estado = 'concluida' then 'um trabalho' else 'uma ocorrência' end, corpo, new.id
    from public.perfis where ve_stock and ativo and id is distinct from quem;
    return null;
  end if;
  -- técnico fechou como "já estava feito antes": aviso só a quem vê o stock (Daniel)
  if tg_op = 'UPDATE' and new.estado = 'concluida' and coalesce(new.ja_tratada, false)
     and old.estado is distinct from 'concluida' and quem is not null and not quem_admin then
    insert into public.notificacoes (user_id, tipo, titulo, corpo, ordem_id)
    select id, 'jatrat', nquem || ' fechou como já feita', corpo, new.id
    from public.perfis where ve_stock and ativo and id is distinct from quem;
  end if;
  if new.estado = 'concluida' and not coalesce(new.ja_tratada, false) and (tg_op = 'INSERT' or old.estado is distinct from 'concluida') then
    dono := coalesce(new.criado_por, new.atribuido_por);
    if dono is not null then
      if dono is distinct from quem and exists (select 1 from public.perfis where id = dono and ativo) then
        insert into public.notificacoes (user_id, tipo, titulo, corpo, ordem_id)
        values (dono, 'concl', nquem || ' concluiu uma ordem', corpo, new.id);
      end if;
    elsif not quem_admin then
      insert into public.notificacoes (user_id, tipo, titulo, corpo, ordem_id)
      select id, 'concl', nquem || ' concluiu uma ordem', corpo, new.id
      from public.perfis where ve_stock and ativo and id is distinct from quem;
    end if;
  end if;
  return null;
end $function$
;

CREATE OR REPLACE FUNCTION public.novo_utilizador()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.perfis (id, email, nome, telefone, papel)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nome', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'telefone', ''),
    case when exists (select 1 from public.perfis) then coalesce(nullif(new.raw_user_meta_data->>'papel',''), 'tec') else 'admin' end
  )
  on conflict (id) do nothing;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.pedir_orcamento(vid text, nota text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v ordens%rowtype; nid text := 'orc-' || replace(gen_random_uuid()::text, '-', ''); quem text; cond text;
begin
  if auth.uid() is null then raise exception 'sem sessão'; end if;
  select * into v from ordens where id = vid;
  if not found then raise exception 'ordem não encontrada'; end if;
  if not (public.is_admin() or v.tecnico = auth.uid()) then raise exception 'sem permissão'; end if;
  if exists (select 1 from ordens where orc_de = vid) then return (select id from ordens where orc_de = vid limit 1); end if;
  perform set_config('app.orc', '1', true);
  insert into ordens (id, titulo, condo_id, equip_id, zona, tipo, prioridade, estado, data, descricao, notas, criada, criado_por, orc_de, orc_nota)
  values (nid, v.titulo, v.condo_id, v.equip_id, coalesce(v.zona,''), v.tipo, v.prioridade, 'orcamento', null,
          coalesce(nullif(trim(nota),''), 'Precisa de orçamento') || E'\n\n' || coalesce(v.descricao,''), '', current_date, auth.uid(), vid, coalesce(nota,''));
  perform set_config('app.orc', '', true);
  quem := coalesce((select nome from perfis where id = auth.uid()), 'Alguém');
  cond := coalesce((select coalesce(nullif(codigo,'') || ' — ', '') || nome from condominios where id = v.condo_id), '');
  insert into notificacoes (user_id, tipo, titulo, corpo, ordem_id)
  select id, 'orc', quem || ' avaliou — precisa de orçamento', v.titulo || case when cond <> '' then ' — ' || cond else '' end, nid
  from perfis where ve_stock and ativo and id is distinct from auth.uid();
  return nid;
end $function$
;

CREATE OR REPLACE FUNCTION public.proteger_ordem()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(current_setting('app.orc', true), '') = '1' then return new; end if;  -- ordem de orçamento criada pela função pedir_orcamento
  if not public.is_admin() then
    if tg_op = 'INSERT' then
      new.tecnico := auth.uid();
      new.criado_por := auth.uid();
    else
      new.tecnico := old.tecnico;
      new.criado_por := old.criado_por;
    end if;
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.proteger_perfil()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() and auth.uid() is not null then
    new.papel := old.papel;
    new.ativo := old.ativo;
    new.email := old.email;
    new.so_regista_material := old.so_regista_material;
  end if;
  if auth.uid() is not null and not public.ve_stock() then
    new.folha_horas := old.folha_horas;
    new.folha_ver := old.folha_ver;
  end if;
  if new.ve_stock is distinct from old.ve_stock and auth.uid() is not null and not public.ve_stock() then
    new.ve_stock := old.ve_stock;
  end if;
  if new.oculto is distinct from old.oculto and auth.uid() is not null and not public.ve_stock() then
    new.oculto := old.oculto;
  end if;
  -- só o dono (quem vê o stock) liga ou desliga o Plano
  if new.ve_plano is distinct from old.ve_plano and auth.uid() is not null and not public.ve_stock() then
    new.ve_plano := old.ve_plano;
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.stock_ordem()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare loc text;
begin
  if tg_op = 'UPDATE' and old.estado is not distinct from new.estado and old.pecas is not distinct from new.pecas
     and old.tecnico is not distinct from new.tecnico and old.concluida is not distinct from new.concluida
     and old.origem_stock is not distinct from new.origem_stock then
    return null;
  end if;
  delete from public.stock_mov where ordem_id = new.id and tipo = 'servico';
  if new.estado = 'concluida' then
    loc := coalesce(
      (select id from public.stock_locais where id = nullif(new.origem_stock, '') and ativo),
      (select id from public.stock_locais where tipo = 'carrinha' and ativo and tecnico = new.tecnico order by ordem limit 1),
      'principal');
    insert into public.stock_mov (data, tipo, codigo, qtd, origem, ordem_id, condo_id, criado_por)
    select coalesce(new.concluida, current_date), 'servico', p->>'c', (p->>'q')::numeric, loc, new.id, new.condo_id, new.concluido_por
    from jsonb_array_elements(coalesce(new.pecas, '[]'::jsonb)) p
    where p->>'c' in (select codigo from public.materiais)
      and coalesce(p->>'f', 'false') <> 'true'
      and coalesce(p->>'q', '') ~ '^[0-9]+([.][0-9]+)?$' and (p->>'q')::numeric > 0;
  end if;
  return null;
end $function$
;


-- ---------- gatilhos ----------

CREATE TRIGGER fechar_entregas BEFORE DELETE OR UPDATE ON public.ordens FOR EACH ROW EXECUTE FUNCTION fechar_entregas();
CREATE TRIGGER notificar_ordem AFTER INSERT OR UPDATE ON public.ordens FOR EACH ROW EXECUTE FUNCTION notificar_ordem();
CREATE TRIGGER proteger_ordem BEFORE INSERT OR UPDATE ON public.ordens FOR EACH ROW EXECUTE FUNCTION proteger_ordem();
CREATE TRIGGER stock_ordem AFTER INSERT OR UPDATE ON public.ordens FOR EACH ROW EXECUTE FUNCTION stock_ordem();
CREATE TRIGGER proteger_perfil BEFORE UPDATE ON public.perfis FOR EACH ROW EXECUTE FUNCTION proteger_perfil();
CREATE TRIGGER ao_criar_utilizador AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION novo_utilizador();


-- ---------- regras de acesso (RLS) ----------

alter table public.acessos enable row level security;
alter table public.condominios enable row level security;
alter table public.condominos enable row level security;
alter table public.empresa enable row level security;
alter table public.equipamentos enable row level security;
alter table public.folha_valor enable row level security;
alter table public.horas enable row level security;
alter table public.materiais enable row level security;
alter table public.materiais_precos enable row level security;
alter table public.notificacoes enable row level security;
alter table public.ordens enable row level security;
alter table public.perfis enable row level security;
alter table public.planos enable row level security;
alter table public.push_subscricoes enable row level security;
alter table public.stock_artigos enable row level security;
alter table public.stock_locais enable row level security;
alter table public.stock_mov enable row level security;
alter table public.tarifas enable row level security;
alter table public.tarifas_tecnico enable row level security;
alter table public.tipos_manutencao enable row level security;
alter table public.visitas enable row level security;
alter table public.zonas_resp enable row level security;

create policy acessos_dono on public.acessos for SELECT to authenticated using (ve_stock());
create policy acessos_dono_apagar on public.acessos for DELETE to authenticated using (ve_stock());
create policy acessos_registar on public.acessos for INSERT to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy condominios_admin on public.condominios for ALL to authenticated using (is_admin()) with check (is_admin());
create policy condominios_ler on public.condominios for SELECT to authenticated using (true);
create policy condominos_apagar on public.condominos for DELETE to authenticated using (is_admin());
create policy condominos_editar on public.condominos for UPDATE to authenticated using (true) with check (true);
create policy condominos_inserir on public.condominos for INSERT to authenticated with check (true);
create policy condominos_ler on public.condominos for SELECT to authenticated using (true);
create policy empresa_dono on public.empresa for ALL to authenticated using (ve_stock()) with check (ve_stock());
create policy empresa_ler on public.empresa for SELECT to authenticated using (true);
create policy equipamentos_admin on public.equipamentos for ALL to authenticated using (is_admin()) with check (is_admin());
create policy equipamentos_ler on public.equipamentos for SELECT to authenticated using (true);
create policy folha_valor_dono on public.folha_valor for ALL to authenticated using (( SELECT ve_stock() AS ve_stock)) with check (( SELECT ve_stock() AS ve_stock));
create policy horas_escrever on public.horas for ALL to authenticated using ((( SELECT ve_stock() AS ve_stock) OR (tecnico = ( SELECT auth.uid() AS uid)))) with check ((( SELECT ve_stock() AS ve_stock) OR (tecnico = ( SELECT auth.uid() AS uid))));
create policy horas_ler on public.horas for SELECT to authenticated using ((( SELECT ve_stock() AS ve_stock) OR (tecnico = ( SELECT auth.uid() AS uid))));
create policy precos_dono on public.materiais_precos for ALL to authenticated using (ve_stock()) with check (ve_stock());
create policy precos_ler on public.materiais_precos for SELECT to authenticated using (is_admin());
create policy materiais_dono on public.materiais for ALL to authenticated using (ve_stock()) with check (ve_stock());
create policy materiais_ler on public.materiais for SELECT to authenticated using (true);
create policy notif_ler on public.notificacoes for SELECT to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy notif_marcar on public.notificacoes for UPDATE to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy ordens_apagar on public.ordens for DELETE to authenticated using (( SELECT is_admin() AS is_admin));
create policy ordens_criar on public.ordens for INSERT to authenticated with check ((( SELECT is_admin() AS is_admin) OR (EXISTS ( SELECT 1
   FROM perfis
  WHERE ((perfis.id = ( SELECT auth.uid() AS uid)) AND perfis.ativo)))));
create policy ordens_editar on public.ordens for UPDATE to authenticated using ((( SELECT is_admin() AS is_admin) OR (tecnico = ( SELECT auth.uid() AS uid)))) with check ((( SELECT is_admin() AS is_admin) OR (tecnico = ( SELECT auth.uid() AS uid))));
create policy ordens_ler on public.ordens for SELECT to authenticated using ((( SELECT is_admin() AS is_admin) OR (tecnico = ( SELECT auth.uid() AS uid))));
create policy perfis_editar on public.perfis for UPDATE to authenticated using (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT is_admin() AS is_admin))) with check (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT is_admin() AS is_admin)));
create policy perfis_ler on public.perfis for SELECT to authenticated using (((NOT oculto) OR ( SELECT ve_stock() AS ve_stock) OR (id = ( SELECT auth.uid() AS uid))));
create policy planos_admin on public.planos for ALL to authenticated using (is_admin()) with check (is_admin());
create policy planos_ler on public.planos for SELECT to authenticated using (true);
create policy push_proprias on public.push_subscricoes for ALL to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy stock_artigos_rw on public.stock_artigos for ALL to authenticated using (ve_stock()) with check (ve_stock());
create policy stock_locais_rw on public.stock_locais for ALL to authenticated using (ve_stock()) with check (ve_stock());
create policy stock_mov_rw on public.stock_mov for ALL to authenticated using (ve_stock()) with check ((ve_stock() AND (tipo <> 'servico'::text)));
create policy tarifas_tecnico_dono on public.tarifas_tecnico for ALL to authenticated using (ve_stock()) with check (ve_stock());
create policy tarifas_tecnico_ler on public.tarifas_tecnico for SELECT to authenticated using (is_admin());
create policy tarifas_dono on public.tarifas for ALL to authenticated using (ve_stock()) with check (ve_stock());
create policy tarifas_ler on public.tarifas for SELECT to authenticated using (is_admin());
create policy tipos_manutencao_ler on public.tipos_manutencao for SELECT to authenticated using (true);
create policy tipos_manutencao_dono on public.tipos_manutencao for ALL to authenticated using (ve_stock()) with check (ve_stock());
create policy visitas_escrever on public.visitas for ALL to public using ((( SELECT ve_stock() AS ve_stock) OR (tecnico = ( SELECT auth.uid() AS uid)))) with check ((( SELECT ve_stock() AS ve_stock) OR (tecnico = ( SELECT auth.uid() AS uid))));
create policy visitas_ler on public.visitas for SELECT to public using ((( SELECT ve_stock() AS ve_stock) OR (tecnico = ( SELECT auth.uid() AS uid))));
create policy zonas_admin on public.zonas_resp for ALL to authenticated using (is_admin()) with check (is_admin());
create policy zonas_ler on public.zonas_resp for SELECT to authenticated using (true);


-- ---------- fotografias (Storage) ----------

insert into storage.buckets (id, name, public) values ('fotos', 'fotos', false) on conflict (id) do nothing;

create policy fotos_apagar on storage.objects for DELETE to authenticated using (((bucket_id = 'fotos'::text) AND ((owner = auth.uid()) OR is_admin())));
create policy fotos_enviar on storage.objects for INSERT to authenticated with check ((bucket_id = 'fotos'::text));
create policy fotos_ler on storage.objects for SELECT to authenticated using ((bucket_id = 'fotos'::text));


-- ---------- tempo real ----------

alter publication supabase_realtime add table public.perfis, public.condominios, public.equipamentos, public.planos, public.ordens, public.notificacoes, public.materiais, public.condominos, public.stock_locais, public.stock_artigos, public.stock_mov, public.horas;


-- ---------- depois de repor os dados ----------
-- Correr DEPOIS de repor as ordens a partir da cópia, para a
-- numeração das ordens continuar a partir da última (senão a
-- próxima ordem nova pode repetir um número e dar erro).

select setval('public.ordens_numero_seq', coalesce((select max(numero) from public.ordens), 0) + 1, false);
