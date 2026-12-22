-- 22/12/2026 (v306): ao reabrir uma ordem, guarda a data de conclusão que tinha, para a poder manter ao voltar a fechar.
alter table public.ordens add column if not exists concluida_antes date;
