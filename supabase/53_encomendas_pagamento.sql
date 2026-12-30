-- 30/12/2026: encomendas com método de pagamento e lista de fornecedores gravados (só o dono). Cada entrega passa a ter também "pg" (pagamento) e "gx" (dia em que foi para o Excel do Gecond).
alter table public.encomendas add column if not exists pagamento text not null default '';
create table if not exists public.fornecedores (
  nome text primary key check (btrim(nome) <> ''),
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid()
);
alter table public.fornecedores enable row level security;
revoke all on public.fornecedores from anon;
grant select, insert, update, delete on public.fornecedores to authenticated;
create policy fornecedores_dono on public.fornecedores for all to authenticated using ((select public.ve_stock())) with check ((select public.ve_stock()));
