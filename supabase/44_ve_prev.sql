-- 19/12/2026: Preventiva partilhada por pessoa (Equipa → pessoa → Acesso → «Partilhar a Preventiva»); só o dono muda.
-- Substitui o interruptor geral empresa.prev_todos (a coluna fica, sem uso).
alter table public.perfis add column if not exists ve_prev boolean default false not null;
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
  end if;
  return new;
end $function$;
