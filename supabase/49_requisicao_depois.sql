-- Requisição do técnico: devolve também o gasto depois da semana escolhida, para não entrar nessa requisição (28/12/2026).
CREATE OR REPLACE FUNCTION public.minha_requisicao(ini date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare car record; fim date := ini + 6; r jsonb;
begin
  select id, nome, lotacao into car from stock_locais where tipo = 'carrinha' and ativo and tecnico = auth.uid() order by ordem limit 1;
  if car.id is null then return jsonb_build_object('carrinha', null); end if;
  select jsonb_build_object(
    'carrinha', car.id, 'nome', car.nome, 'lotacao', car.lotacao,
    'gasto', coalesce((select jsonb_object_agg(codigo, q) from (select codigo, sum(qtd) q from stock_mov where tipo = 'servico' and origem = car.id and data between ini and fim group by codigo) g), '{}'::jsonb),
    'extra', coalesce((select jsonb_object_agg(codigo, q) from (select codigo, sum(qtd) q from stock_mov where tipo = 'carga' and destino = car.id and data between ini and fim and coalesce(obs,'') not like 'Requisição %' group by codigo) x), '{}'::jsonb),
    'stock', coalesce((select jsonb_object_agg(codigo, q) from (select codigo, sum(case when destino = car.id then qtd else -qtd end) q from stock_mov where destino = car.id or origem = car.id group by codigo) s), '{}'::jsonb),
    'depois', coalesce((select jsonb_object_agg(codigo, q) from (select codigo, sum(qtd) q from stock_mov where tipo = 'servico' and origem = car.id and data > fim group by codigo) d), '{}'::jsonb),
    'entregue', coalesce((select jsonb_agg(jsonb_build_object('c', codigo, 'q', qtd, 'd', data, 'obs', obs)) from stock_mov where tipo = 'carga' and destino = car.id and data >= ini and obs like 'Requisição %'), '[]'::jsonb)
  ) into r;
  return r;
end $function$;
