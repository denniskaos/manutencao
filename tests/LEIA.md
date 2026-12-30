# Testes automáticos

Correm sozinhos no GitHub em cada PR (separador Actions). Se algum falhar, o PR fica vermelho e não se publica.

- `versao.js`: o número da versão tem de ser igual em `sw.js` (CACHE e SHELL) e em `index.html`.
- `smoke.js`: abre a app com um Supabase falso (`mock-supabase.js`) e dados inventados (`dados.js`), como dono, administrativo e dois técnicos, no telemóvel e no PC, em dezembro de 2026 e janeiro de 2027. Abre todos os separadores, a ficha de uma ordem, o perfil e as notificações. Falha com qualquer erro da página ou ecrã vazio.
- `semrede.js`: com a conta de um técnico, fecha ordens, tira fotografias, pede orçamentos e regista horas sem rede, fecha e abre a app, e confirma que tudo segue quando a rede volta.

Correr no computador: `npm i --no-save playwright && npx playwright install chromium && node tests/smoke.js`.

`dados.js` não tem dados reais (o repositório é público).
