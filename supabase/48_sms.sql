-- Avisar por SMS o condómino que reportou, quando a ocorrência fecha (pedido de 23/12/2026).
-- A fila é lida por um programa num PC do escritório (sms/enviar.ps1), que entrega os SMS ao aparelho Yeastar TG200.
-- Nasce DESLIGADO: só o dono liga, em O meu perfil → SMS aos condóminos.

alter table public.ordens add column if not exists cdm_id text;                              -- condómino que reportou
alter table public.ordens add column if not exists sms_avisar boolean not null default false;  -- o escritório deixou o aviso ligado
-- as ordens que já existem ficam de fora (false); as criadas a partir de agora podem avisar
alter table public.ordens add column if not exists sms_pode boolean not null default false;
alter table public.ordens alter column sms_pode set default true;

create table if not exists public.sms_config (
  id integer primary key default 1 check (id = 1),
  ligado boolean not null default false,
  ultimo_contacto timestamptz,           -- última vez que o programa do PC perguntou por SMS
  aparelho_erro text not null default '' -- último erro a falar com o aparelho ('' = tudo bem)
);
insert into public.sms_config (id) values (1) on conflict do nothing;

-- só a impressão digital (sha-256) da chave do programa; sem políticas: ninguém a lê pela API
create table if not exists public.sms_chave (id integer primary key default 1 check (id = 1), hash text not null, criada_em timestamptz not null default now());

create table if not exists public.sms_fila (
  id bigint generated always as identity primary key,
  ordem_id text unique references public.ordens(id) on delete cascade,  -- unique: um só SMS por ordem
  teste boolean not null default false,
  nome text not null default '',
  numero text not null default '',
  texto text not null default '',
  estado text not null default 'espera' check (estado in ('espera','a_enviar','enviado','falhou','cancelado')),
  enviar_apos timestamptz not null default now(),
  tomada_em timestamptz,
  enviado_em timestamptz,
  tentativas integer not null default 0,
  erro text not null default '',
  criado_em timestamptz not null default now()
);
create index if not exists sms_fila_estado_idx on public.sms_fila (estado, enviar_apos);

alter table public.sms_config enable row level security;
alter table public.sms_chave enable row level security;
alter table public.sms_fila enable row level security;
revoke all on public.sms_config, public.sms_chave, public.sms_fila from anon, authenticated;
grant select on public.sms_config, public.sms_fila to authenticated;
drop policy if exists sms_config_ler on public.sms_config;
create policy sms_config_ler on public.sms_config for select to authenticated using (public.is_admin());
drop policy if exists sms_fila_ler on public.sms_fila;
create policy sms_fila_ler on public.sms_fila for select to authenticated using (public.is_admin());

-- primeiro telemóvel português da ficha ("255 000 000 / 912 345 678" → 912345678)
create or replace function public.sms_movel(t text) returns text language sql immutable set search_path to 'public' as $$
  select coalesce((select m[1] from regexp_split_to_table(coalesce(t, ''), '\s*[/;,]\s*|\s{2,}') with ordinality as x(p, n),
    lateral regexp_match(regexp_replace(x.p, '[^0-9+]', '', 'g'), '^(?:\+351|00351|351)?(9[1236]\d{7})$') as m
    where m is not null order by n limit 1), '')
$$;

-- só letras simples: sem acentos cabe tudo num SMS de 160 letras; sem aspas nem % para não baralhar o aparelho
create or replace function public.sms_limpo(t text) returns text language sql immutable set search_path to 'public' as $$
  select trim(regexp_replace(regexp_replace(translate(replace(coalesce(t, ''), '&', 'e'),
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'),
    '[^A-Za-z0-9 .,:;/()-]', '', 'g'), '\s+', ' ', 'g'))
$$;

-- só o escritório escolhe quem recebe o SMS; "sms_pode" não se muda pela app
create or replace function public.sms_proteger() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or coalesce(current_setting('app.orc', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    new.sms_pode := true;
    if not public.is_admin() then new.cdm_id := null; new.sms_avisar := false; end if;
  else
    new.sms_pode := old.sms_pode;
    if not public.is_admin() then new.cdm_id := old.cdm_id; new.sms_avisar := old.sms_avisar; end if;
  end if;
  return new;
end $$;
drop trigger if exists sms_proteger on public.ordens;
create trigger sms_proteger before insert or update on public.ordens for each row execute function public.sms_proteger();

-- fechar → põe na fila (sai 30 minutos depois); reabrir → tira da fila
create or replace function public.sms_ordem() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare k condominos%rowtype; tel text; ini text; fim text; pred text;
begin
  if old.estado = 'concluida' and new.estado is distinct from 'concluida' then
    update sms_fila set estado = 'cancelado', erro = 'ordem reaberta' where ordem_id = new.id and (estado = 'espera' or (estado = 'falhou' and tentativas = 0));   -- já entregue ao aparelho: não se repete
    return null;
  end if;
  if not (new.estado = 'concluida' and old.estado is distinct from 'concluida') then return null; end if;
  if not (new.sms_avisar and new.sms_pode) or new.cdm_id is null or new.ja_tratada or coalesce(new.ronda, false)
     or (new.so_material and new.titulo = 'Entrega de material')
     or coalesce(new.notas, '') like '%Avaliação — precisa de orçamento:%'   -- o aviso segue na ordem do orçamento
     or not coalesce((select ligado from sms_config where id = 1), false) then return null; end if;
  select * into k from condominos where id = new.cdm_id;
  tel := sms_movel(k.telefone);
  ini := 'FLAT Condominios: a ocorrencia n. ' || new.numero || ', que reportou em ';
  fim := ', foi resolvida. Se o problema continuar, ligue para o escritorio.';
  pred := coalesce(nullif(sms_limpo((select nome from condominios where id = new.condo_id)), ''), 'seu predio');
  insert into sms_fila as f (ordem_id, nome, numero, texto, estado, erro, enviar_apos)
  values (new.id, coalesce(nullif(concat_ws(' ', k.nome, '(' || nullif(k.fracao, '') || ')'), ''), 'Condómino'), tel,
          ini || case when length(ini || pred || fim) <= 160 then pred else regexp_replace(left(pred, 160 - length(ini) - length(fim)), '\s+\S*$', '') end || fim,
          case when tel = '' then 'falhou' else 'espera' end, case when tel = '' then 'sem telemóvel na ficha' else '' end, now() + interval '30 minutes')
  on conflict (ordem_id) do update set nome = excluded.nome, numero = excluded.numero, texto = excluded.texto, estado = excluded.estado,
    erro = excluded.erro, enviar_apos = excluded.enviar_apos, tentativas = 0, tomada_em = null
    where f.estado = 'cancelado';   -- enviado, a enviar ou sem confirmação: nunca repete
  return null;
end $$;
drop trigger if exists sms_ordem on public.ordens;
create trigger sms_ordem after update of estado on public.ordens for each row execute function public.sms_ordem();

-- app: "Não enviar"
create or replace function public.sms_cancelar(oid text) returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem permissão'; end if;
  update sms_fila set estado = 'cancelado', erro = 'cancelado no escritório' where ordem_id = oid and estado = 'espera';
  return found;
end $$;

-- app, só o dono: ligar/desligar (desligar cancela o que estava à espera)
create or replace function public.sms_ligar(v boolean) returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.ve_stock() then raise exception 'sem permissão'; end if;
  update sms_config set ligado = coalesce(v, false) where id = 1;
  if not coalesce(v, false) then update sms_fila set estado = 'cancelado', erro = 'envio desligado' where estado = 'espera' and not teste; end if;
  return coalesce(v, false);
end $$;

-- app, só o dono: SMS de teste para um número escrito por ele (funciona com o envio desligado)
create or replace function public.sms_teste(num text) returns bigint language plpgsql security definer set search_path to 'public' as $$
declare t text := sms_movel(num); r bigint;
begin
  if not public.ve_stock() then raise exception 'sem permissão'; end if;
  if t = '' then raise exception 'Escreva um telemóvel com 9 algarismos.'; end if;
  if (select count(*) from sms_fila where teste and criado_em > now() - interval '1 hour') >= 5 then raise exception 'Já pediu 5 testes na última hora.'; end if;
  insert into sms_fila (teste, nome, numero, texto) values (true, 'Teste', t,
    'FLAT Condominios: a ocorrencia n. 0000, que reportou em Edificio Teste, foi resolvida. Se o problema continuar, ligue para o escritorio.') returning id into r;
  return r;
end $$;

-- app, só o dono: cria uma chave nova para o programa do PC (mostrada uma vez; a anterior deixa de servir)
create or replace function public.sms_nova_chave() returns text language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare k text := encode(gen_random_bytes(24), 'hex');
begin
  if not public.ve_stock() then raise exception 'sem permissão'; end if;
  insert into sms_chave (id, hash) values (1, encode(sha256(convert_to(k, 'UTF8')), 'hex'))
  on conflict (id) do update set hash = excluded.hash, criada_em = now();
  return k;
end $$;

create or replace function public.sms_chave_ok(p text) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from sms_chave where hash = encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex'))
$$;

create or replace function public.sms_falhou(p_id bigint) returns void language sql security definer set search_path to 'public' as $$
  insert into notificacoes (user_id, tipo, titulo, corpo, ordem_id)
  select p.id, 'sms', 'SMS não confirmado', f.nome || ' — ' || f.erro, f.ordem_id from sms_fila f, perfis p where f.id = p_id and not f.teste and p.ve_stock and p.ativo
$$;

-- programa do PC: pede os SMS por enviar. Entre as 9h e as 20h de Portugal, no máximo 100 por dia.
create or replace function public.sms_buscar(p_chave text) returns table (id bigint, numero text, texto text) language plpgsql security definer set search_path to 'public' as $$
#variable_conflict use_column
declare h integer := extract(hour from now() at time zone 'Europe/Lisbon'); lig boolean; hoje integer; r record;
begin
  if not sms_chave_ok(p_chave) then raise exception 'chave errada'; end if;
  update sms_config set ultimo_contacto = now() where sms_config.id = 1 returning ligado into lig;
  -- entregue ao programa há mais de 15 minutos e sem resposta: pode ter saído, por isso não se repete
  for r in update sms_fila set estado = 'falhou', erro = 'sem confirmação do computador (pode ter sido enviado)'
           where estado = 'a_enviar' and tomada_em < now() - interval '15 minutes' returning sms_fila.id loop perform sms_falhou(r.id); end loop;
  select count(*) into hoje from sms_fila where not teste and tomada_em >= date_trunc('day', now() at time zone 'Europe/Lisbon') at time zone 'Europe/Lisbon';
  return query
    update sms_fila f set estado = 'a_enviar', tomada_em = now(), tentativas = f.tentativas + 1
    where f.id in (select q.id from sms_fila q where q.estado = 'espera' and q.enviar_apos <= now()
                     and (q.teste or (lig and h between 9 and 19 and hoje < 100))
                   order by q.id limit 1 for update skip locked)
    returning f.id, f.numero, f.texto;
end $$;

-- programa do PC: o que aconteceu. 'enviado'; 'falhou' (o aparelho recusou ou não confirmou); 'devolver' (não chegou a sair: tenta de novo em 5 minutos)
create or replace function public.sms_resultado(p_chave text, p_id bigint, p_estado text, p_erro text default '') returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not sms_chave_ok(p_chave) then raise exception 'chave errada'; end if;
  if p_estado not in ('enviado', 'falhou', 'devolver') then raise exception 'estado errado'; end if;
  update sms_config set aparelho_erro = case when p_estado = 'devolver' then left(coalesce(p_erro, ''), 200) else '' end where id = 1;
  if p_estado = 'enviado' then
    update sms_fila set estado = 'enviado', enviado_em = now(), erro = '' where id = p_id and estado in ('a_enviar', 'falhou');
  elsif p_estado = 'devolver' then
    update sms_fila f set estado = case when o.id is not null and o.estado <> 'concluida' then 'cancelado' else 'espera' end,
      erro = left(coalesce(p_erro, ''), 200), enviar_apos = now() + interval '5 minutes'
      from sms_fila g left join ordens o on o.id = g.ordem_id where g.id = f.id and f.id = p_id and f.estado = 'a_enviar';
  else
    update sms_fila set estado = 'falhou', erro = left(coalesce(p_erro, ''), 200) where id = p_id and estado = 'a_enviar';
    if found then perform sms_falhou(p_id); end if;
  end if;
end $$;

revoke execute on function public.sms_movel(text), public.sms_limpo(text), public.sms_proteger(), public.sms_ordem(), public.sms_cancelar(text), public.sms_ligar(boolean),
  public.sms_teste(text), public.sms_nova_chave(), public.sms_chave_ok(text), public.sms_falhou(bigint), public.sms_buscar(text), public.sms_resultado(text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.sms_cancelar(text), public.sms_ligar(boolean), public.sms_teste(text), public.sms_nova_chave() to authenticated;
grant execute on function public.sms_buscar(text), public.sms_resultado(text, bigint, text, text) to anon;

-- "precisa de orçamento": quem reportou passa para a ordem do orçamento
create or replace function public.pedir_orcamento(vid text, nota text) returns text language plpgsql security definer set search_path to 'public' as $function$
declare v ordens%rowtype; nid text := 'orc-' || replace(gen_random_uuid()::text, '-', ''); quem text; cond text;
begin
  if auth.uid() is null then raise exception 'sem sessão'; end if;
  select * into v from ordens where id = vid;
  if not found then raise exception 'ordem não encontrada'; end if;
  if not (public.is_admin() or v.tecnico = auth.uid()) then raise exception 'sem permissão'; end if;
  if exists (select 1 from ordens where orc_de = vid) then return (select id from ordens where orc_de = vid limit 1); end if;
  perform set_config('app.orc', '1', true);
  insert into ordens (id, titulo, condo_id, equip_id, zona, tipo, prioridade, estado, data, descricao, notas, criada, criado_por, orc_de, orc_nota, solicitante, cdm_id, sms_avisar, sms_pode)
  values (nid, v.titulo, v.condo_id, v.equip_id, coalesce(v.zona,''), v.tipo, v.prioridade, 'orcamento', null,
          coalesce(nullif(trim(nota),''), 'Precisa de orçamento') || E'\n\n' || coalesce(v.descricao,''), '', current_date, auth.uid(), vid, coalesce(nota,''),
          coalesce(v.solicitante,''), v.cdm_id, v.sms_avisar, v.sms_pode);
  perform set_config('app.orc', '', true);
  quem := coalesce((select nome from perfis where id = auth.uid()), 'Alguém');
  cond := coalesce((select coalesce(nullif(codigo,'') || ' — ', '') || nome from condominios where id = v.condo_id), '');
  insert into notificacoes (user_id, tipo, titulo, corpo, ordem_id)
  select id, 'orc', quem || ' avaliou — precisa de orçamento', v.titulo || case when cond <> '' then ' — ' || cond else '' end, nid
  from perfis where ve_stock and ativo and id is distinct from auth.uid();
  return nid;
end $function$;
