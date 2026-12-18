-- 18/12/2026: só o dono (ve_stock = Daniel) gere as contas dos outros.
-- Cada pessoa continua a poder mudar os seus dados (nome, telefone, assinatura) e a sua palavra-passe.
drop policy if exists perfis_editar on public.perfis;
create policy perfis_editar on public.perfis for update to authenticated
  using ((id = (select auth.uid())) or (select public.ve_stock()))
  with check ((id = (select auth.uid())) or (select public.ve_stock()));

create or replace function public.proteger_perfil()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  -- papel, conta ativa, e-mail e "só regista material": só o dono muda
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
  end if;
  return new;
end $function$;
