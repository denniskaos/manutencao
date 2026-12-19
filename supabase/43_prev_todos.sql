-- 19/12/2026: interruptor da Preventiva (só o dono muda: política empresa_dono). Ligado = administrativos e técnicos veem o separador.
alter table public.empresa add column if not exists prev_todos boolean default false not null;
