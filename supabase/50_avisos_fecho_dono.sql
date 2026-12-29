-- 29/12/2026: o dono da app (ve_stock) passa a ser avisado de todos os fechos feitos por outras pessoas,
-- incluindo ordens criadas pelo escritório e fechos feitos pelo escritório. Quem criou a ordem continua a ser avisado.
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
  -- técnico fechou como "já estava feito antes": aviso só a quem vê o stock (Daniel), feche quem fechar
  if tg_op = 'UPDATE' and new.estado = 'concluida' and coalesce(new.ja_tratada, false)
     and old.estado is distinct from 'concluida' and quem is not null then
    insert into public.notificacoes (user_id, tipo, titulo, corpo, ordem_id)
    select id, 'jatrat', nquem || ' fechou como já feita', corpo, new.id
    from public.perfis where ve_stock and ativo and id is distinct from quem;
  end if;
  if new.estado = 'concluida' and not coalesce(new.ja_tratada, false) and (tg_op = 'INSERT' or old.estado is distinct from 'concluida') then
    dono := coalesce(new.criado_por, new.atribuido_por);
    -- avisa quem criou a ordem e sempre o dono da app (ve_stock); uma linha por pessoa, nunca a quem fechou
    insert into public.notificacoes (user_id, tipo, titulo, corpo, ordem_id)
    select id, 'concl', nquem || ' concluiu uma ordem', corpo, new.id
    from public.perfis
    where ativo and id is distinct from quem
      and (id = dono or (ve_stock and (quem is not null or dono is null)));
  end if;
  return null;
end $function$
;
