-- Faturação por técnico (v279): histórico do Excel do Daniel e partilha com administrativos
alter table public.perfis add column if not exists ve_fat boolean default false not null;

create or replace function public.ve_fat() returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((select (ve_stock or (ve_fat and papel = 'admin')) and ativo from public.perfis where id = auth.uid()), false)
$$;

-- uma linha por ocorrência lançada no Excel (só o valor total)
create table if not exists public.fat_hist (
  id bigint generated always as identity primary key,
  ano int not null, mes int not null check (mes between 1 and 12),
  tecnico text not null, tecnico_id uuid references public.perfis(id) on delete set null,
  predio text not null default '', valor numeric(10,2) not null default 0
);
-- totais por mês dos anos anteriores (2023–2025), para comparar
create table if not exists public.fat_hist_mes (
  ano int not null, mes int not null check (mes between 1 and 12), total numeric(12,2) not null default 0,
  primary key (ano, mes)
);
alter table public.fat_hist enable row level security;
alter table public.fat_hist_mes enable row level security;
create policy fat_hist_ler on public.fat_hist for select using ((select public.ve_fat()));
create policy fat_hist_dono on public.fat_hist for all using ((select public.ve_stock())) with check ((select public.ve_stock()));
create policy fat_hist_mes_ler on public.fat_hist_mes for select using ((select public.ve_fat()));
create policy fat_hist_mes_dono on public.fat_hist_mes for all using ((select public.ve_stock())) with check ((select public.ve_stock()));
grant select, insert, update, delete on public.fat_hist, public.fat_hist_mes to authenticated;

-- só o dono liga ou desliga a partilha da Faturação (acrescentar ao proteger_perfil):
--   if new.ve_fat is distinct from old.ve_fat and auth.uid() is not null and not public.ve_stock() then new.ve_fat := old.ve_fat; end if;
