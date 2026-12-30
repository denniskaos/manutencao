-- 30/12/2026: visual novo por pessoa (Equipa → pessoa → Acesso → «Visual novo»); só o dono liga, só nos técnicos.
alter table public.perfis add column if not exists visual_novo boolean default false not null;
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
    new.visual_novo := old.visual_novo;
  end if;
  return new;
end $function$;
