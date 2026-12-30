-- 30/12/2026: encomendas de material extra (só o dono, ve_stock). Não mexe no stock.
-- linhas = [{"n": material, "q": quantidade}]; entregas = [{"id","d": dia,"fn": n.º da fatura,"v": valor,"l": [[índice da linha, quantidade]]}]
create table if not exists public.encomendas (
  id text primary key,
  condo_id text references public.condominios(id) on delete set null,
  ordem_id text references public.ordens(id) on delete set null,
  pediu text not null default '',
  linhas jsonb not null default '[]'::jsonb,
  nota text not null default '',
  fornecedor text not null default '',
  por text not null default '',
  preco numeric(10,2),
  pedida date,
  prevista date,
  entregas jsonb not null default '[]'::jsonb,
  fechada boolean not null default false,
  criada_em timestamptz not null default now(),
  criado_por uuid default auth.uid()
);
create index if not exists encomendas_condo_idx on public.encomendas (condo_id);
create index if not exists encomendas_ordem_idx on public.encomendas (ordem_id);
alter table public.encomendas enable row level security;
revoke all on public.encomendas from anon;
grant select, insert, update, delete on public.encomendas to authenticated;
create policy encomendas_dono on public.encomendas for all to authenticated using ((select public.ve_stock())) with check ((select public.ve_stock()));
alter publication supabase_realtime add table public.encomendas;
