-- 21/12/2026: ronda semanal (a "folha de manutenções semanais" em papel).
-- perfis.ronda: lista fixa de prédios (ids de condominios) que o técnico visita todas as semanas; só o dono muda.
-- ordens.ronda: a ordem é uma visita da ronda. Sem material nem serviço não se cobra (calculado na app).
alter table public.perfis add column if not exists ronda text[] default '{}'::text[] not null;
alter table public.ordens add column if not exists ronda boolean default false not null;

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
  end if;
  return new;
end $function$;

-- visitas da ronda: sem avisos (seriam ~28 por técnico por semana)
create or replace function public.notificar_ordem()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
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
  -- visita da ronda semanal aberta pelo próprio técnico: não avisa ninguém
  if coalesce(new.ronda, false) and new.tecnico is not distinct from quem then return null; end if;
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
end $function$;
