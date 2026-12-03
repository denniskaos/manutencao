-- Planeamento semanal (agenda) — em teste
alter table public.perfis add column if not exists ve_plano boolean not null default false;
alter table public.ordens add column if not exists agenda_dia date;
alter table public.ordens add column if not exists agenda_ordem integer;
alter table public.ordens add column if not exists agenda_adiada integer not null default 0;
alter table public.ordens add column if not exists agenda_motivo text;
-- ativar para uma conta: update public.perfis set ve_plano = true where id = '...';
