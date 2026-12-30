// Teste automático: abre todos os separadores e várias janelas da app, como dono, administrativo e técnicos,
// no telemóvel e no PC, com um Supabase falso e dados inventados (tests/dados.js). Falha com qualquer erro.
// Correr: node tests/smoke.js  (só uma parte: PAPEL="dono" DATAS="2026-12-17T10:30:00Z")   (precisa de: npm i playwright && npx playwright install chromium)
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), T = __dirname;
const mime = { ".js": "text/javascript", ".html": "text/html", ".png": "image/png", ".webmanifest": "application/json", ".css": "text/css" };
const PAPEIS = [
  ["dono", "62145059-1ea3-4c04-8c37-c1cbee438d08"],
  ["administrativo", "00000000-0000-4000-8000-000000000005"],
  ["técnico", "00000000-0000-4000-8000-000000000001"],
  ["técnico com folha", "00000000-0000-4000-8000-000000000003"],
  ["técnico visual novo", "00000000-0000-4000-8000-000000000001"],   // perfis.visual_novo ligado
];
const JANELAS = [
  ["ficha da ordem", "(() => { go('ordens'); const e = document.querySelector('[onclick*=\"openOt(\"]'); if(!e) throw new Error('sem ordens na lista'); e.click(); })()"],
  ["perfil", "openPerfil()"],
  ["notificações", "openNotifs()"],
];
const DATAS = (process.env.DATAS || "2026-12-17T10:30:00Z,2027-01-20T10:30:00Z").split(",");
(async () => {
  const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if(p === "/") p = "/index.html"; const f = path.join(ROOT, p);
    if(!f.startsWith(ROOT)){ r.writeHead(403); r.end(); return; }
    fs.readFile(f, (e, b) => { if(e){ r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const b = await chromium.launch(); const erros = []; let n = 0;
  for(const dt of DATAS) for(const [papel, me] of PAPEIS.filter(p => !process.env.PAPEL || p[0] === process.env.PAPEL)) for(const w of [390, 1400]){
    const onde = `${papel} · ${w < 500 ? "telemóvel" : "PC"} · ${dt.slice(0, 10)}`;
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: "block", locale: "pt-PT", timezoneId: "Europe/Lisbon", isMobile: w < 500, hasTouch: w < 500 });
    await ctx.addInitScript({ content: fs.readFileSync(T + "/dados.js", "utf8") + `;window.__MOCKME=${JSON.stringify(me)};${papel === "técnico visual novo" ? "__MOCKDB.perfis.find(p => p.id === __MOCKME).visual_novo = true;" : ""}try{localStorage.setItem("natal-msg-2026-"+${JSON.stringify(me)},"1")}catch(e){};(()=>{const F=Date;const t=new F(${JSON.stringify(dt)}).getTime();const o=F.now();class D extends F{constructor(...a){if(a.length)super(...a);else super(t+(F.now()-o));}static now(){return t+(F.now()-o);}}window.Date=D;})();` });
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());   // sem internet: só a app e o Supabase falso
    await ctx.route(/cdn\.jsdelivr\.net/, r => r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(T + "/mock-supabase.js", "utf8") }));
    const pg = await ctx.newPage(); let aqui = "";
    pg.on("pageerror", e => erros.push(`${onde} · ${aqui}: ${e.message}`));
    pg.on("console", m => { if(m.type() === "error" && !/Failed to load resource|net::ERR_FAILED/.test(m.text())) erros.push(`${onde} · ${aqui}: consola: ${m.text()}`); });
    await pg.goto(`http://localhost:${port}/`); await pg.waitForTimeout(1200);
    { // barra flutuante: só no visual novo e no telemóvel, com todos os separadores à vista; os outros ficam com a barra normal
      const f = await pg.evaluate(() => ({ pos: getComputedStyle(document.querySelector("nav")).position, esc: [...document.querySelectorAll("#nav button")].filter(b => !b.offsetWidth).length }));
      const quer = /^dono$|visual novo/.test(papel) && w < 500 ? "absolute" : "relative";
      if(f.pos !== quer || (quer === "absolute" && f.esc)) erros.push(`${onde}: barra do fundo errada: ${JSON.stringify(f)}`);
      if(quer === "absolute"){ // escolher encolhe para um botão; tocar nele abre; tocar fora volta a encolher
        const larg = () => pg.evaluate(() => Math.round(document.querySelector("nav").offsetWidth)), v = [await larg()];
        await pg.click(`#nav button[onclick="go('ordens')"]`); v.push(await larg());
        await pg.click("#fluB"); v.push(await larg());
        await pg.evaluate(() => document.querySelector("header").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))); v.push(await larg());
        await pg.click("#fluB"); await pg.click(`#nav button[onclick="go('inicio')"]`);
        if(v.join() !== "370,46,370,46") erros.push(`${onde}: a barra não encolhe/abre: ${v}`); }
      if(papel === "técnico visual novo"){ // o técnico com o visual novo não ganha separadores nem valores
        const t = await pg.evaluate(() => [document.documentElement.classList.contains("nv"), [...document.querySelectorAll("#nav button")].map(b => b.getAttribute("aria-label")).join()]);
        if(!t[0] || /Encomendas|Stock|Faturação|Equipa|Meireles/.test(t[1])) erros.push(`${onde}: separadores errados: ${t}`); } }
    const tabs = await pg.evaluate(() => [...document.querySelectorAll("#nav button")].map(x => (x.getAttribute("onclick") || "").match(/go\('([^']+)'\)/)).filter(Boolean).map(m => m[1]));
    if(!tabs.length) erros.push(`${onde}: a barra de separadores não apareceu`);
    for(const t of [...tabs, "painel", "prev"]){   // painel e preventiva não estão na barra para todos
      aqui = "separador " + t; await pg.evaluate(t => go(t), t).catch(e => erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`)); await pg.waitForTimeout(350); n++;
      const vazio = await pg.evaluate(() => (document.getElementById("app").innerText || "").trim().length < 10);
      if(vazio) erros.push(`${onde} · ${aqui}: ecrã vazio`);
    }
    for(const [nome, js] of JANELAS){ aqui = nome; await pg.evaluate(js).catch(e => erros.push(`${onde} · ${nome}: ${e.message.split("\n")[0]}`)); await pg.waitForTimeout(300); await pg.evaluate(() => { try{ closeSheet(); }catch(_){} }); n++; }
    if(dt === DATAS[0]){   // aviso a toda a equipa: aparece no Início, fica lido depois de visto, sai ao fechar a app e não volta
      aqui = "aviso à equipa";
      try{
        const av = await ctx.newPage(); await av.goto(`http://localhost:${port}/`); await av.waitForTimeout(1200);   // página nova, no Início
        await av.evaluate(me => { window.__MOCKDB.notificacoes.push({ id: 99001, user_id: me, tipo: "aviso", titulo: "Aviso de teste", corpo: "Texto do aviso", ordem_id: null, condo_id: null, lida: false, criada_em: new Date().toISOString() }); }, me);
        const ha = () => av.evaluate(() => [...document.querySelectorAll(".aveq")].some(e => e.innerText.includes("Aviso de teste")));
        const lido = () => av.evaluate(() => (window.__MOCK_WRITES || []).some(w => w[0] === "notificacoes" && w[1] && w[1].lida));
        await av.evaluate(() => { window.__MOCK_WRITES = []; const F = Date.now; Date.now = () => F() + 60000; window.dispatchEvent(new Event("focus")); });
        await av.waitForSelector(".aveq", { timeout: 4000 }); await av.evaluate(() => scrollTo(0, 0));
        if(await lido()) erros.push(`${onde} · ${aqui}: ficou lido antes de ser visto`);
        await av.waitForTimeout(6500);
        if(!(await lido())) erros.push(`${onde} · ${aqui}: não ficou lido depois de visto`);
        if(!(await ha())) erros.push(`${onde} · ${aqui}: fugiu a meio da leitura`);
        await av.evaluate(() => { window.__MOCKDB.notificacoes.find(n => n.id === 99001).lida = true; Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; });
        if(await ha()) erros.push(`${onde} · ${aqui}: voltou a aparecer`);
        await av.close(); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "dono"){   // Resumo do ano: os botões têm de chegar mesmo a imprimir
      aqui = "resumo do ano";
      try{
        await pg.evaluate(() => { window.__imprimiu = 0; window.print = () => { window.__imprimiu++; }; go("condos"); const z = document.querySelector(".nvz"); if(z) z.click(); /* no visual novo os prédios estão dentro da zona */ });
        await pg.waitForTimeout(300);
        await pg.evaluate(() => { const e = document.querySelector('[onclick*="openCondo("]'); if(!e) throw new Error("sem prédios"); e.click(); });
        await pg.waitForTimeout(400); await pg.click("text=Resumo do ano"); await pg.waitForTimeout(300);
        await pg.click("text=Imprimir / PDF"); await pg.waitForTimeout(800);
        const tst = await pg.evaluate(() => (document.getElementById("toast") || {}).textContent || "");
        if(!(await pg.evaluate(() => window.__imprimiu)) && !/Não há ordens/.test(tst)) erros.push(`${onde} · ${aqui}: o botão Imprimir não imprimiu`);
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel !== "dono" && await pg.evaluate(() => { go("enc"); return !!document.querySelector(".nven"); })) erros.push(`${onde}: as encomendas são só do dono`);
    {   // eliminar ordem: só o dono vê o botão na ficha; pede confirmação e apaga uma vez
      aqui = "eliminar ordem";
      try{
        const el = await ctx.newPage(); el.on("pageerror", e => erros.push(`${onde} · eliminar ordem: ${e.message}`)); el.setDefaultTimeout(4000);
        await el.goto(`http://localhost:${port}/`); await el.waitForTimeout(1200); const q = (ok, m) => { if(!ok) erros.push(`${onde} · ${aqui}: ${m}`); };
        for(const est of ["aberta", "concluida"]){
          const id = await el.evaluate(([est, dono]) => { window.__MOCK_WRITES = []; const o = __MOCKDB.ordens.find(x => x.estado === est && (dono || x.tecnico === __MOCKME) && !x.so_material && !x.ronda); if(!o) return ""; openOt(o.id); return o.id; }, [est, papel === "dono" || papel === "administrativo"]); if(!id) continue;
          await el.waitForTimeout(300); const apag = () => el.evaluate(() => __MOCK_WRITES.filter(w => w[0] === "ordens" && !w[1]).length);
          if(papel !== "dono"){ q(!(await el.$(".cdel.elim")), "botão a quem não é o dono"); await el.evaluate(id => elimAbrir(id), id); q(!(await el.$("#elim_sim")), "abriu a quem não é o dono"); continue; }
          await el.click(".cdel.elim"); q(/Não dá para recuperar/.test(await el.innerText("#sheet")) && !(await apag()), "apagou sem confirmar");
          await el.click("text=Não, voltar"); q(!(await apag()) && !!(await el.$(".cdel.elim")), "voltar não abre a ordem"); await el.click(".cdel.elim");
          if(process.env.CAPTURAS) await el.screenshot({ path: `${process.env.CAPTURAS}/elim-${onde.replace(/\W+/g, "_")}-${est}.png` });
          await ctx.setOffline(true); await el.click("#elim_sim"); q(!(await apag()) && !!(await el.$("#elim_sim")), "tentou eliminar sem rede"); await ctx.setOffline(false);
          await el.evaluate(id => { elimSim(id); elimSim(id); }, id); await el.waitForTimeout(400); q(await apag() === 1, "apagou " + await apag() + " vezes");
          q(!(await el.$(`[data-ot="${id}"]`)) && /Ordem eliminada/.test(await el.innerText("#toast")), "continua na lista");
        }
        await el.close(); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "técnico"){   // pedir material: só com o interruptor ligado (Equipa → pessoa → Acesso)
      aqui = "pedir material";
      try{
        const en = await ctx.newPage(); en.on("pageerror", e => erros.push(`${onde} · pedir material: ${e.message}`)); en.setDefaultTimeout(4000);
        await en.goto(`http://localhost:${port}/`); await en.waitForTimeout(1200);
        const q = [], esp = ms => en.waitForTimeout(ms), txt = () => en.evaluate(() => (document.querySelector("#pm_box") || {}).innerText || "");
        const ot = await en.evaluate(() => { window.__MOCK_GRAVA = true; window.__MOCK_WRITES = []; const o = __MOCKDB.ordens.find(x => x.tecnico === __MOCKME && x.estado === "aberta" && !x.ronda && !/externa|elevadores/.test(x.tipo)); openOt(o.id); return o.id; }); await esp(200);
        q.push(["desligado não mostra nada", !(await txt())]);
        await en.evaluate(async id => { __MOCKDB.perfis.find(p => p.id === __MOCKME).pede_mat = true; await refreshQuiet(); openOt(id); }, ot); await esp(300);
        await en.click("text=Preciso de material"); await en.click("#pm_box .pri"); await esp(100); q.push(["exige o material", !(await en.evaluate(() => __MOCK_WRITES.some(w => w[0] === "rpc:pedir_material")))]);
        await en.fill("#pm_n", "Fechadura <b>x</b>"); await en.fill("#pm_q", "2"); await en.click("#pm_box .pri"); await esp(300);
        q.push(["pede uma vez", await en.evaluate(id => { const w = __MOCK_WRITES.filter(w => w[0] === "rpc:pedir_material"); return w.length === 1 && w[0][1].vid === id && w[0][1].qtd === 2; }, ot)]);
        q.push(["mostra o estado", /2 × Fechadura <b>x<\/b>/.test(await txt()) && /por encomendar/.test(await txt())]);
        await en.evaluate(async () => { const e = __MOCKDB.encomendas.find(x => x.criado_por === __MOCKME); Object.assign(e, { pedida: "2026-12-17", prevista: "2027-01-22", fornecedor: "Segredo Lda", preco: 99 }); openOt(e.ordem_id); }); await esp(300);
        q.push(["encomendado, sem preço nem fornecedor", /Encomendado, deve chegar/.test(await txt()) && !(await en.evaluate(() => /Segredo Lda/.test(document.body.innerText + JSON.stringify(localStorage))))]);
        for(const [k, ok] of q) if(!ok) erros.push(`${onde} · pedir material: ${k}`);
        await en.close(); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "dono"){   // interruptor «Pode pedir material»: só nos técnicos
      const t = await pg.evaluate(() => { const v = id => { openPessoa(id); return /Pode pedir material/.test(document.querySelector("#sheet").innerText); }; const r = [v("00000000-0000-4000-8000-000000000001"), v("00000000-0000-4000-8000-000000000005")]; closeSheet(); return r; });
      if(!t[0] || t[1]) erros.push(`${onde}: interruptor de pedir material ${t}`);
    }
    if(papel === "administrativo" && await pg.evaluate(() => { openPessoa("00000000-0000-4000-8000-000000000001"); const r = /Pode pedir material/.test((document.querySelector("#sheet") || {}).innerText || ""); closeSheet(); return r; })) erros.push(`${onde}: o interruptor de pedir material é só do dono`);
    if(papel === "dono"){   // encomendas: juntar, encomendar, receber uma parte, juntar a fatura; o material fica na ordem com fatura e não mexe no stock
      aqui = "encomendas";
      try{
        const en = await ctx.newPage(); en.on("pageerror", e => erros.push(`${onde} · encomendas: ${e.message}`));
        await en.goto(`http://localhost:${port}/`); await en.waitForTimeout(1200);
        const q = [], esp = ms => en.waitForTimeout(ms), txt = s => en.evaluate(s => (document.querySelector(s) || {}).innerText || "", s);
        q.push(["linha no Início", /1 por encomendar, 1 atrasada, 1 sem fatura/.test(await txt(".nvl"))]);
        await en.evaluate(() => { window.__MOCK_GRAVA = true; window.__MOCK_WRITES = []; go("enc"); }); await en.click("text=+ Material");
        const ot = await en.evaluate(() => { const o = __MOCKDB.ordens.find(x => x.estado === "aberta" && x.condo_id && x.tecnico); escolherCondo(o.condo_id); const s = document.getElementById("en_ot"); s.value = o.id; s.onchange(); return o.id; });
        q.push(["sugere quem pediu", !!(await en.inputValue("#en_quem"))]);
        await en.fill(".en-n", "Mola de porta"); await en.fill(".en-q", "3"); await en.fill("#en_quem", "Pessoa de fora"); await en.evaluate(() => document.activeElement.blur());
        await en.click("text=Juntar à lista"); await esp(300);
        const e = () => en.evaluate(() => __MOCKDB.encomendas.find(x => x.linhas[0].n === "Mola de porta")), pecas = () => en.evaluate(id => (__MOCKDB.ordens.find(o => o.id === id).pecas || []).filter(p => p.ee), ot);
        let x = await e(); q.push(["guarda o pedido", !!x && x.pediu === "Pessoa de fora" && x.ordem_id === ot && x.linhas[0].q === 3 && !x.pedida]);
        await en.evaluate(id => enPedir(id), x.id); await en.click(".ofoot .pri"); await esp(100); q.push(["exige fornecedor", !(await e()).pedida]);
        await en.fill("#en_forn", "Ferragens"); await en.fill("#en_preco", "12,5"); await en.evaluate(() => document.activeElement.blur()); await en.click(".ofoot .pri"); await esp(100); q.push(["preço exige pagamento", !(await e()).pedida]);
        await en.click("text=+ Gravar"); await esp(100); q.push(["grava o fornecedor", await en.evaluate(() => __MOCK_WRITES.some(w => w[0] === "fornecedores") && [...document.querySelectorAll("#dl_enf option")].filter(o => o.value === "Ferragens").length === 1)]);
        q.push(["fornecedores sem repetidos", await en.evaluate(() => { const l = [...document.querySelectorAll("#dl_enf option")].map(o => o.value); return !l.some(x => x.includes("—")) && new Set(l.map(x => x.toLowerCase())).size === l.length; })]);
        await en.evaluate(() => { document.getElementById("en_pag").value = "Transferência"; }); await en.click(".ofoot .pri"); await esp(300);
        x = await e(); q.push(["regista a encomenda", !!x.pedida && !!x.prevista && x.fornecedor === "Ferragens" && x.preco === 12.5 && x.pagamento === "Transferência"]);
        await en.click(".ofoot .pri"); await en.click('.qty [aria-label="Menos"]'); await en.click(".ofoot .pri"); await esp(400);
        x = await e(); let p = await pecas(); q.push(["recebe uma parte", x.entregas.length === 1 && x.entregas[0].l[0][1] === 2 && p.length === 1 && p[0].q === 2 && p[0].f === true && p[0].fo === "Ferragens" && !p[0].fn]);
        await en.click("text=Completar fatura"); await en.fill("#en_fn", "FT 7"); await en.fill("#en_fv", "37,5"); await en.click(".ofoot .pri"); await esp(400);
        p = await pecas(); q.push(["fatura na ordem", p.length === 1 && p[0].fn === "FT 7" && p[0].q === 2]);
        await en.click(".ofoot .pri"); await en.click(".ofoot .pri"); await esp(400); p = await pecas(); q.push(["recebe o resto", p.length === 2 && p[1].q === 1]);
        q.push(["não mexe no stock", !(await en.evaluate(() => __MOCK_WRITES.some(w => w[0] === "stock_mov")))]);
        await en.evaluate(() => { closeSheet(); enIr(2); }); await en.click("text=Excel para o Gecond"); await esp(200);
        const dl = en.waitForEvent("download", { timeout: 4000 }); await en.click("#en_xb"); const fx = fs.readFileSync(await (await dl).path()).toString("utf8"); await esp(300);
        q.push(["Excel do Gecond", /Lancamento/.test(fx) && /Fatura FT 7/.test(fx) && /Fatura FT 12/.test(fx) && /Transferência/.test(fx) && !/Relé/.test(fx)]);
        q.push(["não repete no Excel seguinte", (await e()).entregas.some(y => y.fn === "FT 7" && y.gx) && await en.evaluate(() => document.querySelectorAll(".en-x:checked").length === 0)]);
        await en.evaluate(() => [...document.querySelectorAll(".en-xs")].pop().querySelector(".en-x").click()); q.push(["volta a incluir uma já lançada", /1 fatura,/.test(await txt("#en_xb"))]);
        await en.click(".en-xt"); q.push(["marcar todas", await en.evaluate(() => document.querySelectorAll(".en-x").length > 1 && [...document.querySelectorAll(".en-x")].every(x => x.checked))]);
        await en.click(".en-xt"); q.push(["desmarcar todas", await en.evaluate(() => document.querySelectorAll(".en-x:checked").length === 0 && document.getElementById("en_xb").disabled)]);
        const larg = await en.evaluate(() => document.documentElement.scrollWidth - innerWidth); q.push(["cabe na largura", larg <= 0]);
        for(const [k, ok] of q) if(!ok) erros.push(`${onde} · encomendas: ${k}`);
        await en.close(); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "dono"){   // declaração da folha de horas: leva sempre a data do dia em que se imprime, seja qual for o período
      aqui = "declaração";
      try{
        await pg.evaluate(async () => { window.__imprimiu = 0; window.print = () => { window.__imprimiu++; }; await openDeclaracao("00000000-0000-4000-8000-000000000003"); });
        await pg.fill("#dc_de", "2026-11-01"); await pg.fill("#dc_ate", "2026-11-30"); await pg.fill("#dc_loc", "Freamunde");
        await pg.click("text=Imprimir declaração"); await pg.waitForFunction(() => window.__imprimiu, null, { timeout: 5000 });
        const d = await pg.evaluate(() => document.querySelector("#printArea .dcl-data").textContent), quer = dt.startsWith("2026-12-17") ? "Freamunde, 17 de dezembro de 2026" : "Freamunde, 20 de janeiro de 2027";
        if(DATAS.length === 2 && d !== quer) erros.push(`${onde} · ${aqui}: data errada: ${d}`);
        if(process.env.FOTO && w > 500){ await pg.pdf({ path: `${process.env.FOTO}/${dt.slice(0, 10)}.pdf`, preferCSSPageSize: true }); }
        await pg.evaluate(() => closeSheet()); await pg.waitForTimeout(300); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "dono"){   // requisição: o gasto depois da semana escolhida fica para a seguinte, no ecrã, na folha e ao registar a entrega
      aqui = "requisição até à data";
      try{
        const rq = await ctx.newPage(); rq.on("pageerror", e => erros.push(`${onde} · requisição até à data: ${e.message}`));
        await rq.addInitScript(() => { const m = (id, data, tipo, qtd, origem, destino) => ({ id, data, criado_em: data + "T10:00:00Z", tipo, codigo: "LED9", qtd, origem, destino, ordem_id: null, condo_id: null, preco: null, fornecedor: "", documento: "", obs: "" });
          window.__MOCK_DEVOLVE = true; window.__MOCKDB.stock_mov = [m(1, "2026-11-01", "compra", 50, null, "principal"), m(2, "2026-11-30", "ajuste", 10, null, "car2"), m(3, "2026-12-08", "servico", 1, "car2", null), m(4, "2026-12-14", "servico", 1, "car2", null)]; });
        await rq.goto(`http://localhost:${port}/`); await rq.waitForTimeout(1200);
        const r = await rq.evaluate(async () => {
          const esp = ms => new Promise(f => setTimeout(f, ms)), q = [], W = () => (window.__MOCK_WRITES || []).filter(w => w[0] === "stock_mov").flatMap(w => w[1]);
          const pede = () => Number(document.querySelector('#rq_lista [data-c="LED9"] input').value), folha = async () => { window.print = () => {}; await printRequisicao(); await esp(300); return [...document.querySelectorAll("#printArea .rq-t tr")].find(t => /LED9/.test(t.innerText)).querySelector("td.b").innerText; };
          openRequisicao("2026-12-14", "car2"); q.push(["semana seguinte repõe tudo", pede() === 2]);
          rqSemana(-7); q.push(["não conta o gasto depois da semana", pede() === 1 && /mais 1 depois de 13\/12/.test(document.getElementById("sheet").innerText)]);
          q.push(["folha impressa", await folha() === "1"]);
          await entregarRequisicao(); await esp(200); q.push(["entrega só o da semana", W().length === 1 && W()[0].qtd === 1]);
          q.push(["folha depois de entregue", await folha() === "1"]);
          rqSemana(7); q.push(["o resto fica para a semana seguinte", pede() === 1]); return q; });
        for(const [nome, ok] of r) if(!ok) erros.push(`${onde} · ${aqui}: falhou "${nome}"`); await rq.close(); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "técnico"){   // a requisição do técnico faz a mesma conta
      aqui = "a minha requisição";
      try{
        const t = await pg.evaluate(async () => { window.__MOCK_REQ = { carrinha: "car1", nome: "Carrinha 1 — Rui", lotacao: { LED9: 10 }, gasto: { LED9: 1 }, extra: {}, stock: { LED9: 8 }, depois: { LED9: 1 }, entregue: [] }; await openMinhaReq("2026-12-07"); const t = document.getElementById("sheet").innerText; window.__MOCK_REQ = null; closeSheet(); return t; });
        if(!/1 · 9 · 1/.test(t)) erros.push(`${onde} · ${aqui}: conta errada`); await pg.waitForTimeout(300); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "dono"){   // material que alguém leva: «Registar e imprimir» grava e imprime a folha; «Só registar» não imprime; reimprime nos movimentos
      aqui = "folha do material";
      try{
        const abre = () => pg.evaluate(() => { openMov("carga"); const s = document.getElementById("mv_art"); s.value = "PILH"; mvJuntar(); window.__imprimiu = 0; window.print = () => { window.__imprimiu++; }; const a = document.getElementById("printArea"); if(a) a.innerHTML = ""; });
        const grava = async b => { await pg.click(b); await pg.waitForTimeout(250); if(await pg.evaluate(() => !!document.getElementById("mv_neg"))) await pg.click(b); await pg.waitForTimeout(400); };
        const W = () => pg.evaluate(() => (window.__MOCK_WRITES || []).filter(w => w[0] === "stock_mov").length);
        const folha = () => pg.evaluate(() => window.__imprimiu ? document.getElementById("printArea").innerText : "");
        let w0 = await W(); await abre(); const quem = await pg.evaluate(() => document.getElementById("mv_quem").value); await grava("#mv_btn"); let f = await folha();
        if(await W() !== w0 + 1) erros.push(`${onde} · ${aqui}: não gravou uma vez`);
        if(!quem || !f.includes(quem) || !/Quem recebeu/.test(f) || !/PILH/.test(f)) erros.push(`${onde} · ${aqui}: a folha não imprimiu ou veio incompleta`);
        w0 = await W(); await abre(); await grava("#mv_so"); if(await W() !== w0 + 1 || await folha()) erros.push(`${onde} · ${aqui}: «Só registar» não gravou ou imprimiu`);
        await pg.evaluate(() => { openMovs("mov"); mvSet("mes", "*"); }); await pg.waitForTimeout(200); await pg.click(".mvp"); await pg.waitForTimeout(300);
        if(!/Quem recebeu/.test(await folha())) erros.push(`${onde} · ${aqui}: não reimprimiu`);
        await pg.evaluate(() => closeSheet()); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "administrativo"){   // ocorrência repetida: pergunta antes de criar; "É a mesma" junta à existente, "É outra" cria
      aqui = "ocorrência repetida";
      try{
        const r = await pg.evaluate(() => {
          const o = window.__MOCKDB.ordens.find(x => x.estado === "aberta" && /Portão|Infiltra/.test(x.titulo)), W = () => (window.__MOCK_WRITES || []).filter(w => w[0] === "ordens").length, q = [];
          const abre = () => { editOt(null, o.condo_id); document.getElementById("f_tit").value = o.titulo; saveOt(""); };
          const n = W(); abre(); q.push(W() === n && !!document.querySelector("#rep_conf .rep"));
          document.querySelector("#rep_conf .rep-l .btn").click(); q.push(/Nova queixa em/.test(document.getElementById("sheet").innerText) && !document.getElementById("rep_box"));
          abre(); document.querySelector("#rep_conf .rep-o").click(); q.push(!document.getElementById("rep_box")); return q; });
        r.forEach((ok, i) => { if(!ok) erros.push(`${onde} · ${aqui}: falhou ${["a pergunta antes de criar", "É a mesma", "É outra"][i]}`); });
        await pg.waitForTimeout(300); await pg.evaluate(() => closeSheet()); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "dono" || papel === "administrativo"){   // SMS ao condómino que reportou: escolher ao criar, sem telemóvel, e estado na ficha
      aqui = "SMS ao condómino";
      try{
        const r = await pg.evaluate(async () => {
          const q = [], W = t => (window.__MOCK_WRITES || []).filter(w => w[0] === t).map(w => w[1]), esp = ms => new Promise(f => setTimeout(f, ms)), $ = s => document.querySelector(s);
          const escolhe = id => { const s = $("#f_cdm"); s.value = id; s.onchange(); };
          await esp(100); editOt(null, "c0"); q.push(["Quem reportou à vista", !!$("#f_cdm") && !$("#f_cdm_w").hidden && !$("#f_smson")]);
          escolhe("m0_1"); q.push(["aviso ligado", $("#f_smson").checked && /911 000 777/.test($("#f_sms").innerText)]);
          $("#f_tit").value = "Assunto único para o teste do SMS"; saveOt(""); if($("#rep_conf .rep-o")) $("#rep_conf .rep-o").click(); await esp(150);
          const o = W("ordens").pop(); q.push(["grava quem reportou", o.cdm_id === "m0_1" && o.sms_avisar === true]);
          editOt(o.id); q.push(["continua ao editar", $("#f_cdm").value === "m0_1" && $("#f_smson").checked]); $("#f_smson").checked = false; saveOt(o.id); await esp(150);
          q.push(["desligar grava", W("ordens").pop().sms_avisar === false]);
          const cria = async t => { $("#f_tit").value = t; saveOt(""); if($("#rep_conf .rep-o")) $("#rep_conf .rep-o").click(); await esp(400); };
          const semTel = () => [...$("#f_cdm").options].find(x => /sem telemóvel/.test(x.textContent));
          editOt(null, "c0"); escolhe("+"); const antes = W("ordens").length; $("#f_ktel").value = "912345678"; await cria("Zumbido estranho na cobertura");
          q.push(["acrescentar sem nome não cria", W("ordens").length === antes]);
          $("#f_knome").value = "Rosa Nova"; $("#f_kfr").value = "9Z"; await cria("Zumbido estranho na cobertura");
          const k = W("condominos").pop(), o2 = W("ordens").pop(); q.push(["acrescenta quem falta ao criar", k.nome === "Rosa Nova" && k.condo_id === "c0" && /912 345 678/.test(k.telefone) && o2.cdm_id === k.id && o2.sms_avisar === true && /Rosa Nova/.test(o2.solicitante)]);
          k.telefone = ""; editCdm(k.id, "c0"); $("#k_tel").value = ""; saveCdm(k.id, "c0"); await esp(400);
          editOt(null, "c0"); q.push(["lista mostra quem não tem telemóvel", !!semTel() && semTel().value === k.id]);
          escolhe(k.id); $("#f_smstel").value = "913222111"; await cria("Janela partida no sótão"); const o3 = W("ordens").pop();
          q.push(["número escrito fica na ficha ao criar", /913 222 111/.test(W("condominos").pop().telefone) && o3.cdm_id === k.id && o3.sms_avisar === true]);
          editOt(null, "c0"); escolhe("+"); await cria("Cheiro a gás na cave"); q.push(["acrescentar vazio não grava ninguém", !W("ordens").pop().cdm_id]);
          window.__MOCKDB.sms_fila.push({ id: 1, ordem_id: o.id, nome: "Manuel Rocha (B)", numero: "911000777", texto: "TEXTO DO SMS", estado: "espera", enviar_apos: new Date(Date.now() + 18e5).toISOString(), erro: "", criado_em: new Date().toISOString() });
          updOt(o.id, { estado: "concluida", concluida: new Date().toISOString().slice(0, 10) }); await esp(100); openOt(o.id); await esp(300);
          q.push(["mostra o SMS por enviar", /TEXTO DO SMS/.test($("#sheet").innerText) && /Não enviar/.test($("#sheet").innerText)]);
          window.__MOCKDB.sms_fila[0].estado = "enviado"; window.__MOCKDB.sms_fila[0].enviado_em = new Date().toISOString(); openOt(o.id); await esp(300);
          q.push(["mostra enviado", /SMS enviado/.test($("#sheet").innerText)]);
          const cfg = window.__MOCKDB.sms_config[0], eDono = !!window.__MOCKDB.perfis.find(p => p.id === window.__MOCKME).ve_stock;
          const avisa = async () => { await smsLer(); go("inicio"); await esp(100); return /SMS aos condóminos estão parados/.test($("#app").innerText); };
          cfg.ultimo_contacto = null; window.__MOCKDB.sms_fila.length = 0; closeSheet(); await esp(200); q.push(["PC desligado sem SMS parados não avisa", !(await avisa())]);
          window.__MOCKDB.sms_fila.push({ id: 2, nome: "X", numero: "", texto: "", estado: "espera", enviar_apos: new Date(Date.now() - 36e5).toISOString(), criado_em: new Date().toISOString() }); q.push(["SMS parados avisa só o dono", (await avisa()) === eDono]);
          window.__MOCKDB.sms_fila.length = 0; await openSms(); await esp(100);
          q.push(["definições só para o dono", /Computador que envia/i.test($("#sheet").innerText) === !!window.__MOCKDB.perfis.find(p => p.id === window.__MOCKME).ve_stock]); closeSheet(); return q; });
        for(const [nome, ok] of r) if(!ok) erros.push(`${onde} · ${aqui}: falhou "${nome}"`); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "dono"){   // Excel das ordens: as que não têm valor para lançar aparecem na 2.ª folha, com o motivo
      aqui = "Excel das ordens";
      try{
        const r = await pg.evaluate(async () => {
          const os = window.__MOCKDB.ordens.filter(o => o.tipo === "corretiva").slice(0, 4), dia = "2026-11-05"; let blob = null;
          const base = { estado: "concluida", concluida: dia, tecnico: "00000000-0000-4000-8000-000000000001", tempo: 60, dias: [], pecas: [], semCusto: false, jaTratada: false, soMaterial: false, extra: "" };
          updOt(os[0].id, { ...base, titulo: "Trabalho com horas", notas: "Trabalho com horas" });
          updOt(os[1].id, { ...base, titulo: "Troca de tecla", soMaterial: true, pecas: [{ n: "Tecla", q: 1, f: true }] });
          updOt(os[2].id, { ...base, titulo: "Visita com a empresa", semCusto: true });
          updOt(os[3].id, { ...base, titulo: "Lâmpadas do armazém", soMaterial: true, pecas: [{ c: "LAMP-E27", n: "Lâmpada E27", q: 3, p: 4 }] });
          openBatchPrint(); document.getElementById("b_de").value = document.getElementById("b_ate").value = dia; batchCount();
          const F = URL.createObjectURL, C = HTMLAnchorElement.prototype.click; URL.createObjectURL = b => { blob = b; return "#"; }; HTMLAnchorElement.prototype.click = () => {};
          try{ gecondExcel(); }finally{ URL.createObjectURL = F; HTMLAnchorElement.prototype.click = C; }
          const f = (await blob.text()).split("<worksheet ").slice(1); closeSheet();
          return { n: os.length, f1: f[0], f2: f[1] }; });
        const q = (ok, m) => { if(!ok) erros.push(`${onde} · ${aqui}: ${m}`); };
        q(r.n === 4 && /Trabalho com horas/.test(r.f1) && /Fornecimento de lâmpadas/.test(r.f1) && /3× Lâmpada E27/.test(r.f1) && !/Troca de tecla|Visita com a empresa/.test(r.f1), "1.ª folha errada");
        q(/Troca de tecla — Só aplicação de material, sem mão de obra; o material vem com fatura própria — 1× Tecla/.test(r.f2) && /Visita com a empresa — Acompanhamento sem custo/.test(r.f2) && !/Trabalho com horas|Lâmpadas do armazém/.test(r.f2), "2.ª folha sem as ordens que ficam de fora"); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel === "dono"){   // reabrir e voltar a fechar mantém a data de conclusão; "Hoje" e a correção sem reabrir também funcionam
      aqui = "data ao reabrir";
      try{
        const id = await pg.evaluate(() => { go("ordens"); const e = document.querySelector('[onclick*="openOt("]'); const id = e.getAttribute("onclick").match(/openOt\('([^']+)'/)[1];
          updOt(id, { estado: "concluida", concluida: "2026-12-02", tempo: 5, dias: [], soMaterial: true, checklist: [], notas: "feito de teste" }); openOt(id); return id; });
        const ver = async (que, quer) => { const t = await pg.evaluate(() => document.querySelector("#sheet .body").innerText); if(!t.includes(quer)) erros.push(`${onde} · ${aqui}: ${que}: falta "${quer}"`); };
        await pg.waitForTimeout(200); await pg.click("#sheet >> text=Reabrir"); await pg.waitForTimeout(200); await ver("reaberta", "Manter 02/12/2026");
        await pg.evaluate(id => setEstado(id, "concluida"), id); await pg.waitForTimeout(200); await ver("mantida", "02/12/2026");
        await pg.click("text=Alterar data de conclusão"); await pg.waitForTimeout(200); await pg.evaluate(() => { const b = [...document.querySelectorAll(".dcal button[data-v]")].find(x => x.dataset.v === "2026-12-03"); b.click(); });
        await pg.waitForTimeout(200); await ver("alterada", "03/12/2026");
        await pg.click("#sheet >> text=Reabrir"); await pg.waitForTimeout(200); await pg.click("#conc_dia_dc >> text=Hoje"); await pg.evaluate(id => setEstado(id, "concluida"), id); await pg.waitForTimeout(200);
        await ver("hoje", dt.slice(0, 10).split("-").reverse().join("/"));
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    {   // voltar (botão do Android, gesto do iPhone, seta do browser): fecha a janela, volta ao Início e nunca sai da app por engano
      aqui = "voltar";
      try{
        const vo = await ctx.newPage(); await vo.goto(`http://localhost:${port}/`); await vo.waitForTimeout(1000);
        const est = () => vo.evaluate(() => [document.getElementById("scrim").classList.contains("open") ? "janela" : "", (document.querySelector("#nav button.on") || { getAttribute: () => "" }).getAttribute("onclick").replace(/.*go\('([^']+)'\).*/, "$1"), (history.state && history.state.n) || 0].join("|"));
        const ve = async (m, certo) => { const e = await est().catch(x => "saiu da app"); if(e !== certo) erros.push(`${onde} · ${aqui}: ${m}: esperava ${certo}, ficou ${e}`); };
        const volta = async () => { await vo.evaluate(() => history.back()); await vo.waitForTimeout(150); };
        await vo.evaluate(() => { go("condos"); openPerfil(); }); await vo.waitForTimeout(100); await ve("abrir", "janela|condos|2");
        await volta(); await ve("voltar fecha a janela", "|condos|1"); await volta(); await ve("voltar vai ao Início", "|inicio|0");
        await vo.evaluate(() => openPerfil()); await volta(); await ve("voltar fecha a janela no Início", "|inicio|0");
        await vo.evaluate(() => { openPerfil(); openNotifs(); }); await volta(); await ve("janela aberta por cima de outra", "|inicio|0");
        await vo.evaluate(() => { openPerfil(); closeSheet(); openNotifs(); }); await vo.waitForTimeout(150); await ve("trocar de janela", "janela|inicio|1"); await vo.evaluate(() => closeSheet()); await vo.waitForTimeout(150); await ve("fechar no ×", "|inicio|0");
        for(const ms of [0, 1, 5, 30]) await vo.evaluate(async ms => { const e = () => new Promise(f => setTimeout(f, ms)); for(let i = 0; i < 15; i++){ openPerfil(); closeSheet(); await e(); go("ordens"); openPerfil(); closeSheet(); await e(); go("inicio"); openNotifs(); await e(); closeSheet(); go("condos"); await e(); go("inicio"); } }, ms);
        await vo.waitForTimeout(300); await ve("abrir e fechar depressa", "|inicio|0");
        await vo.evaluate(async () => { go("ordens"); openPerfil(); closeSheet(); history.back(); }); await vo.waitForTimeout(300); await vo.evaluate(() => { go("condos"); openPerfil(); }); await vo.waitForTimeout(150); await ve("voltar logo a seguir a fechar", "janela|condos|2");
        await vo.reload(); await vo.waitForTimeout(1000); await vo.evaluate(() => { go("ordens"); openPerfil(); }); await vo.waitForTimeout(150); await ve("depois de recarregar", "janela|ordens|2"); await volta(); await volta(); await ve("voltar depois de recarregar", "|inicio|0");
        await vo.close(); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    if(papel !== "dono"){ aqui = "atualizar condóminos"; await pg.evaluate(() => openAtualizarCdm()); if(await pg.evaluate(() => !!document.getElementById("acBox"))) erros.push(`${onde} · ${aqui}: abriu a quem não é o dono`); }
    else {   // listas do Gecond: mostra o que mudou, não grava antes de confirmar, guarda o id da ficha e só apaga se for escolhido
      aqui = "atualizar condóminos";
      try{
        await pg.evaluate(() => {
          const m = ". Morada: Rua da Liberdade nº100, 4590-100, Freamunde", f = (n, fracao, nome, telefone, email, notas) => ({ id: "k00000000000" + n, condo_id: "c0", fracao, nome, telefone, email, notas });
          window.__MOCKDB.condominos = window.__MOCKDB.condominos.filter(x => x.condo_id !== "c0").concat([f(1, "A - R/C Esq", "Maria Silva", "911 000 000", "maria.antigo@exemplo.pt", "Proprietário" + m), f(2, "B - R/C Dto", "Manuel Rocha", "911 000 777", "", "Proprietário" + m),
            f(3, "C - 1º Esq", "Beatriz Moreira", "911 001 554 / 939 999 999", "", "Proprietário" + m), f(4, "D - 1º Dto", "António Lopes", "", "", "Inquilino. Só depois das 18h"), { ...f(5, "D", "Vizinho", "911 111 111", "", "Acrescentado por Teste"), id: "mao1" }]);
          window.__MOCK_WRITES = []; openAtualizarCdm();
        });
        const cab = "Referência;Nome;NIF;Telemóvel;Telefone;Permite telefone;E-mail 1;E-mail 2;E-mail 3;Permite e-mail;Cônjuge;Morada;Código Postal;Localidade;País;Data de criação;Data de alteração";
        const e = (n, t, t2, m, mor, c, a) => `1;${n};;${t};${t2};Sim;${m};;;Sim;;${mor};4590-100;Freamunde;Portugal;${c} 10:00;${a} 10:00`;
        const csv = [cab, e("Sra. Maria Silva", "911000000", "", "maria.silva@exemplo.pt", "Rua da Liberdade nº100", "01-02-2020", "10-12-2026"), e("Sr. António Lopes", "+351 911 002 331", "", "", "Rua; da Liberdade nº100", "01-02-2020", "10-12-2026"),
          e("Sra. Beatriz Moreira", "911001554", "", "", "", "01-02-2020", "01-02-2020"), e("Sr. Manuel Rocha", "", "", "", "", "01-02-2020", "01-02-2020"), e("Sr. Tiago Exemplo Novais", "960000111", "", "tiago.novais@exemplo.pt", "Rua da Liberdade; nº100", "15-12-2026", "15-12-2026"), e("Antigo Dono", "960000999", "", "", "", "01-02-2020", "01-02-2020")].join("\r\n") + "\r\n";
        const txt = () => pg.evaluate(() => document.getElementById("acBox").innerText.replace(/\s+/g, " ")), q = (ok, m) => { if(!ok) erros.push(`${onde} · ${aqui}: ${m}`); };
        const lido = () => pg.waitForFunction(() => !document.querySelector(".ac-f .dis") && document.querySelector(".ac-f span"), null, { timeout: 5000 });
        await pg.setInputFiles("#acFich", { name: "entidades.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "latin1") }); await lido(); let t = await txt();
        q(/Contactos alterados 2/i.test(t) && /911 002 331/.test(t) && /maria\.antigo@exemplo\.pt → maria\.silva@exemplo\.pt/.test(t), "contactos alterados: " + t.slice(0, 300));
        q(/Pessoas novas 1/i.test(t) && /Tiago Exemplo Novais/.test(t) && /Prédio provável: C101/.test(t) && !/Antigo Dono/.test(t), "pessoas novas: " + t.slice(0, 500));
        q(!/Beatriz/.test(t), "quis tirar um telefone escrito na app");
        await pg.setInputFiles("#acFich", T + "/C101_lista_de_fracoes.xls"); await pg.waitForSelector(".ac-pr", { timeout: 5000 }); await lido(); t = await txt();
        q(/Entram 2/.test(t) && /Marta Exemplo Reis/.test(t) && /Já não estão na lista 1/.test(t) && /Manuel Rocha/.test(t) && !/Vizinho/.test(t), "lista do prédio: " + t.slice(0, 600));
        q(await pg.evaluate(() => !window.__MOCK_WRITES.filter(w => w[0] === "condominos").length), "gravou antes de confirmar");
        await pg.click("#acGrava"); await pg.waitForTimeout(500);
        const g = await pg.evaluate(() => window.__MOCK_WRITES.filter(w => w[0] === "condominos").map(w => w[1]));
        q(g.length === 4 && g.every(Boolean), "gravações: " + JSON.stringify(g));   // 3 fichas mudadas, 2 novas de uma vez, nada apagado
        q(g.some(x => x.notas === "Proprietário. Só depois das 18h" && x.telefone === "911 002 331"), "perdeu a nota escrita à mão");
        q(g.some(x => Array.isArray(x) && x.length === 2 && x.some(y => y.fracao === "B - R/C Dto" && y.telefone === "960 000 111" && /^Proprietário\. Cônjuge: Rita Novais\. Morada: /.test(y.notas))), "pessoas novas mal gravadas");
        await pg.click(".ac-s >> text=Apagar"); await pg.click("#acGrava"); await pg.waitForTimeout(400); t = await txt();
        q(await pg.evaluate(() => window.__MOCK_WRITES.filter(w => w[0] === "condominos").length) === 5 && !/Manuel Rocha/.test(t) && /Está tudo igual na app/.test(t), "apagar quem saiu: " + t.slice(0, 300));
        await pg.setInputFiles("#acFich", { name: "outra.xls", mimeType: "application/vnd.ms-excel", buffer: Buffer.from("isto não é um excel") }); await pg.waitForTimeout(400);
        q(/outra\.xls: não é um ficheiro/.test(await txt()), "ficheiro errado sem aviso"); n++;
      }catch(e){ erros.push(`${onde} · ${aqui}: ${e.message.split("\n")[0]}`); }
    }
    await ctx.close();
  }
  await b.close(); srv.close();
  if(erros.length){ console.log(`✗ ${erros.length} erro(s) em ${n} ecrãs:\n` + [...new Set(erros)].join("\n")); process.exit(1); }
  console.log(`✓ ${n} ecrãs abertos sem erros`);
})().catch(e => { console.error(e); process.exit(1); });
