// Teste automático do trabalho sem rede, com a conta de um técnico (Supabase falso, dados inventados).
// Correr: node tests/semrede.js  (a primeira parte usa o visual novo; todas com ele: VISUAL=1)
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), T = __dirname, FOTOS = process.env.CAPTURAS || "";
const mime = { ".js": "text/javascript", ".html": "text/html", ".png": "image/png", ".webmanifest": "application/json" };
const TEC = "00000000-0000-4000-8000-000000000001", FOLHA = "00000000-0000-4000-8000-000000000003", ADM = "00000000-0000-4000-8000-000000000005";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
(async () => {
  const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if(p === "/") p = "/index.html"; const f = path.join(ROOT, p);
    if(!f.startsWith(ROOT)){ r.writeHead(403); r.end(); return; }
    fs.readFile(f, (e, b) => { if(e){ r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`;
  const ref = new URL(fs.readFileSync(ROOT + "/config.js", "utf8").match(/SUPABASE_URL:\s*"(https:[^"]+)"/)[1]).hostname.split(".")[0];
  const b = await chromium.launch(); const erros = []; let n = 0;
  const q = (ok, m) => { n++; if(!ok) erros.push(m); };
  // sw = true usa o service worker a sério (abrir a app sem rede nenhuma)
  const abrir = async (me, sw) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: sw ? "allow" : "block", locale: "pt-PT", timezoneId: "Europe/Lisbon", isMobile: true, hasTouch: true });
    await ctx.addInitScript({ content: fs.readFileSync(T + "/dados.js", "utf8") + `;window.__MOCKME=${JSON.stringify(me)};${process.env.VISUAL || sw ? "__MOCKDB.perfis.filter(p => p.papel !== 'admin').forEach(p => { p.visual_novo = true; });" : ""}window.__MOCK_GRAVA=1;window.__MOCK_SEM_SESSAO=1;for(const a of [2026,2027])localStorage.setItem("natal-msg-"+a+"-"+${JSON.stringify(me)},"1");
      if(!localStorage.getItem("sb-${ref}-auth-token"))localStorage.setItem("sb-${ref}-auth-token",JSON.stringify({access_token:"a",refresh_token:"r",expires_at:1,user:{id:${JSON.stringify(me)}}}));` });
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await ctx.route(/cdn\.jsdelivr\.net/, r => r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: fs.readFileSync(T + "/mock-supabase.js", "utf8") }));
    const pg = await ctx.newPage(); pg.setDefaultTimeout(6000); pg.on("pageerror", e => erros.push("página: " + e.message));
    await pg.goto(url); await pg.waitForTimeout(4500);   // 3 s até guardar a cópia dos dados
    return { ctx, pg };
  };
  const esc = pg => pg.evaluate(() => (window.__MOCK_WRITES || []).filter(w => w === "foto" || /^(ordens|horas|visitas|rpc:pedir_orcamento|rpc:pedir_material)$/.test(w[0])));
  const fila = pg => pg.evaluate(() => JSON.parse(localStorage.getItem("fila:v1") || "[]"));
  const pill = pg => pg.evaluate(() => { const e = document.getElementById("fila"); return e && e.style.display !== "none" ? e.textContent : ""; });
  const cap = async (pg, nome) => { if(FOTOS) await pg.screenshot({ path: path.join(FOTOS, nome + ".png") }); };
  const minhas = pg => pg.evaluate(() => window.__MOCKDB.ordens.filter(o => o.tecnico === window.__MOCKME && /aberta|curso/.test(o.estado) && !(o.checklist || []).length && !o.ronda && !/externa|elevadores/.test(o.tipo) && !o.so_material && !Number(o.tempo)).map(o => o.id));
  const terminar = async (pg, id, nota) => {
    await pg.evaluate(id => openOt(id), id); await pg.waitForTimeout(400);
    await pg.evaluate(id => { ccComecei(id); const k = Object.keys(localStorage).find(k => k.startsWith("cc:") && k.endsWith(id)); const c = JSON.parse(localStorage.getItem(k)); c.i = "00:00"; localStorage.setItem(k, JSON.stringify(c)); }, id);
    await pg.waitForTimeout(200); await pg.evaluate(id => ccTerminei(id), id); await pg.waitForSelector("#cc_fim"); await pg.fill("#ccf_n", nota); await pg.click("#cc_fim .btn.pri"); await pg.waitForTimeout(400);
  };
  const parte = async (nome, f) => { const antes = erros.length; try{ await f(); }catch(e){ erros.push(e.message.split("\n")[0]); } for(let i = antes; i < erros.length; i++) erros[i] = nome + ": " + erros[i]; };

  await parte("terminei sem rede, app fechada e aberta sem rede, envio", async () => {
    const { ctx, pg } = await abrir(TEC, true); const id = (await minhas(pg))[0];
    await pg.reload(); await pg.waitForTimeout(4500);   // já com o service worker a servir a app
    await ctx.setOffline(true);
    await terminar(pg, id, "Trocada a lâmpada da garagem");
    let t = await pg.evaluate(() => document.getElementById("toast").textContent);
    q(!/avisado/.test(t), "disse que o escritório foi avisado: " + t); q(/por enviar/.test(await pill(pg)), "sem aviso no topo");
    await cap(pg, "1-concluida-sem-rede");
    await pg.evaluate(id => openOt(id), id); await pg.waitForTimeout(300);
    await pg.evaluate(([id, b64]) => { const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "a.png", { type: "image/png" }); return addFotos(id, { files: [f], value: "" }); }, [id, PNG.toString("base64")]);
    let f = await fila(pg); q(f.some(x => x.foto), "fotografia fora da fila"); q(f.some(x => x.row && x.row.estado === "concluida" && x.row.tempo > 0 && /garagem/.test(x.row.notas)), "conclusão fora da fila: " + JSON.stringify(f));
    // fecha e abre a app sem rede e com a sessão expirada: abre com os dados e mostra o que foi feito
    await pg.reload(); await pg.waitForTimeout(2000);
    q(!(await pg.$("#l_email")), "pediu a palavra-passe sem rede"); q(/por enviar/.test(await pill(pg)), "perdeu o aviso ao reabrir");
    await pg.evaluate(id => openOt(id), id); await pg.waitForTimeout(500);
    q(/Concluída/.test(await pg.evaluate(() => document.querySelector("#sheet").innerText)), "a ordem voltou a aparecer por fazer");
    await pg.evaluate(() => closeSheet()); await pg.waitForTimeout(300); await pg.click("#fila"); await pg.waitForTimeout(300); await cap(pg, "2-por-enviar");
    q(/garagem/.test(await pg.evaluate(() => document.querySelector("#sheet").innerText)), "a lista do que falta enviar está vazia");
    await ctx.setOffline(false); await pg.waitForTimeout(5000);
    const w = await esc(pg); q(w.includes("foto"), "fotografia não enviada"); q(w.some(x => x[0] === "ordens" && x[1].estado === "concluida" && x[1].concluido_por === TEC), "conclusão não enviada: " + JSON.stringify(w));
    q(w.some(x => x[0] === "ordens" && (x[1].fotos || []).length), "ordem sem a fotografia"); q(!(await fila(pg)).length && !(await pill(pg)), "ficou qualquer coisa por enviar"); await ctx.close();
  });
  await parte("rede que não responde e app fechada a meio", async () => {
    const { ctx, pg } = await abrir(TEC); const id = (await minhas(pg))[0];
    await pg.evaluate(() => { window.__MOCK_PENDURA = 1; }); await terminar(pg, id, "Afinada a porta da entrada");
    await pg.reload(); await pg.waitForTimeout(5000); const w = await esc(pg);
    q(w.some(x => x[0] === "ordens" && x[1].estado === "concluida"), "perdeu-se: " + JSON.stringify(w)); q(!(await fila(pg)).length, "fila por esvaziar"); await ctx.close();
  });
  await parte("alteração enquanto a fila está a ser enviada", async () => {
    const { ctx, pg } = await abrir(TEC); const id = (await minhas(pg))[0];
    await ctx.setOffline(true); await pg.evaluate(id => setFalta(id, "um"), id); await pg.waitForTimeout(200);
    await pg.evaluate(() => { window.__MOCK_PENDURA = 1; }); await ctx.setOffline(false); await pg.waitForTimeout(2500);   // o envio começa e fica pendurado
    await pg.evaluate(id => setFalta(id, "dois"), id); await pg.waitForTimeout(200);
    q((await fila(pg)).length === 2, "juntou-se à que já ia a caminho"); await pg.reload(); await pg.waitForTimeout(5000);
    const w = await esc(pg); q(w.length && w[w.length - 1][1].falta === "dois", "perdeu a segunda: " + JSON.stringify(w)); await ctx.close();
  });
  await parte("pedido de orçamento e ordem nova", async () => {
    const { ctx, pg } = await abrir(TEC); const id = (await minhas(pg))[0];
    await ctx.setOffline(true); await pg.evaluate(id => openOt(id), id); await pg.waitForTimeout(400);
    await pg.evaluate(async id => { document.getElementById("av_nota").value = "Motor queimado"; await pedirOrc(id); }, id);
    q((await fila(pg)).some(f => f.rpc === "pedir_orcamento"), "pedido de orçamento perdido");
    await pg.evaluate(() => { closeSheet(); editOt(null, window.__MOCKDB.condominios[0].id); }); await pg.waitForTimeout(400);
    await pg.fill("#f_tit", "Fuga na cave"); await pg.evaluate(() => saveOt(null)); await pg.waitForTimeout(300);
    await ctx.setOffline(false); await pg.waitForTimeout(4000); const w = await esc(pg), i = w.findIndex(x => x[0] === "ordens" && x[1].estado === "concluida"), j = w.findIndex(x => x[0] === "rpc:pedir_orcamento");
    q(i >= 0 && j > i, "ordem do envio errada"); q(w.some(x => x[0] === "ordens" && x[1].titulo === "Fuga na cave"), "ordem nova não enviada"); await ctx.close();
  });
  await parte("Comecei no Novo trabalho sem rede", async () => {
    const { ctx, pg } = await abrir(TEC, true); await pg.reload(); await pg.waitForTimeout(4500);
    const novas = () => pg.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("cc:")).map(k => k.split(":").pop()));
    await ctx.setOffline(true); await pg.evaluate(() => openTrabalho()); await pg.waitForTimeout(400);
    await pg.click("#tw_cc .pri"); await pg.waitForTimeout(200); q(!(await novas()).length, "começou sem prédio");
    await pg.evaluate(() => { closeSheet(); openTrabalho(window.__MOCKDB.condominios[0].id); }); await pg.waitForTimeout(400); await cap(pg, "4-novo-trabalho");
    await pg.evaluate(() => { const b = document.querySelector("#tw_cc .pri"); b.click(); b.click(); saveTrabalho("comecar"); }); await pg.waitForTimeout(400); await cap(pg, "5-comecou");
    let ids = await novas(); q(ids.length === 1, "criou " + ids.length + " ordens com toques seguidos"); const id = ids[0];
    q(/^(Começou às|Sem rede)/.test(await pg.innerText("#toast")), "aviso errado ao começar: " + await pg.innerText("#toast"));
    q(await pg.isVisible("#cc_box .pri") && /Terminei/.test(await pg.innerText("#cc_box .pri")), "não mostra o Terminei");
    await pg.reload(); await pg.waitForTimeout(2500);
    await pg.evaluate(() => openTrabalho(window.__MOCKDB.condominios[0].id)); await pg.waitForTimeout(400); await pg.click("#tw_cc .pri"); await pg.waitForTimeout(400);
    ids = await novas(); q(ids.length === 1, "começou outra vez o mesmo trabalho"); await pg.evaluate(() => closeSheet());
    await terminar(pg, id, "Trocada a fechadura da garagem"); await ctx.setOffline(false); await pg.waitForTimeout(5000);
    const w = (await esc(pg)).filter(x => x[0] === "ordens" && x[1].titulo), u = w[w.length - 1];
    q(u && /^Trocada a fechadura/.test(u[1].titulo) && w.some(x => x[1].deslocacoes === 1), "título ou deslocação errados: " + JSON.stringify(w));
    const e = await pg.evaluate(id => window.__MOCKDB.ordens.filter(o => o.id === id), id); q(e.length <= 1, "ordem repetida"); q(!(await fila(pg)).length, "ficou por enviar"); await ctx.close();
  });
  await parte("pedido de material", async () => {
    const { ctx, pg } = await abrir(TEC); const id = (await minhas(pg))[0];
    await pg.evaluate(async () => { __MOCKDB.perfis.find(p => p.id === __MOCKME).pede_mat = true; await refreshQuiet(); });
    await ctx.setOffline(true); await pg.evaluate(id => openOt(id), id); await pg.waitForTimeout(400);
    await pg.click("text=Preciso de material"); await pg.fill("#pm_n", "Mola"); await pg.click("#pm_box .pri"); await pg.waitForTimeout(300);
    q(/Por enviar/.test(await pg.innerText("#pm_box")), "não mostra que está por enviar");
    await ctx.setOffline(false); await pg.waitForTimeout(4000); q((await esc(pg)).filter(x => x[0] === "rpc:pedir_material").length === 1, "pedido não enviado uma vez"); q(!(await pill(pg)), "ficou por enviar"); await ctx.close();
  });
  await parte("ordem que passou para outra pessoa", async () => {
    const { ctx, pg } = await abrir(TEC); const id = (await minhas(pg))[0];
    await ctx.setOffline(true); await pg.evaluate(id => setFalta(id, "volto amanhã"), id); await pg.waitForTimeout(200);
    await pg.evaluate(() => { window.__MOCK_RECUSA = 1; }); await ctx.setOffline(false); await pg.waitForTimeout(4000);
    q(/1 não enviada/.test(await pill(pg)), "recusa sem aviso: " + await pill(pg)); await pg.click("#fila"); await pg.waitForTimeout(300); await cap(pg, "3-nao-aceite");
    q(/volto amanhã/.test(await pg.evaluate(() => document.querySelector("#sheet").innerText)), "não mostra o que se perdeu");
    await pg.evaluate(() => { window.__MOCK_RECUSA = 0; filaRepetir(); }); await pg.waitForTimeout(1500); q(!(await pill(pg)), "repetir não limpou"); await ctx.close();
  });
  await parte("folha de horas", async () => {
    const { ctx, pg } = await abrir(FOLHA); await ctx.setOffline(true); await pg.evaluate(me => openHora(null, me), FOLHA); await pg.waitForTimeout(400);
    await pg.evaluate(async me => { document.getElementById("h_local").value = "Manutenção"; document.getElementById("h_ent").value = "09:00"; document.getElementById("h_sai").value = "11:00"; await guardarHora(null, me); }, FOLHA);
    q((await fila(pg)).some(f => f.table === "horas" && f.row.minutos === 120), "horas fora da fila"); await ctx.setOffline(false); await pg.waitForTimeout(4000);
    q((await esc(pg)).some(x => x[0] === "horas" && x[1].minutos === 120), "horas não enviadas"); await ctx.close();
  });
  await parte("escritório continua sem fila", async () => {
    const { ctx, pg } = await abrir(ADM); await ctx.setOffline(true); await pg.evaluate(() => setFalta(window.__MOCKDB.ordens.find(o => o.estado === "curso" || o.estado === "aberta").id, "x")); await pg.waitForTimeout(300);
    q(!(await fila(pg)).length, "a fila ligou-se no escritório"); await ctx.close();
  });
  await b.close(); srv.close();
  if(erros.length){ console.log("✗ " + erros.length + " erro(s):\n" + erros.join("\n")); process.exit(1); }
  console.log(`✓ sem rede: ${n} verificações`);
})().catch(e => { console.error(e); process.exit(1); });
