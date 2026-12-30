// =====================================================================
//  Manutenção de Condomínios — aplicação (Supabase + PWA)
// =====================================================================
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const norm = s => String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const hit = (txt, ql) => { const t = norm(txt); return norm(ql).split(/\s+/).filter(Boolean).every(w => t.includes(w)); };
const pad = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const nowIso = () => new Date().toISOString();
const addDays = (s, n) => { const [y,m,d] = s.split("-").map(Number); return iso(new Date(y, m-1, d+n)); };
const diffDays = (a, b) => { const p = s => { const [y,m,d] = s.split("-").map(Number); return Date.UTC(y,m-1,d); }; return Math.round((p(a)-p(b))/86400000); };
const fmtDate = s => { if(!s) return "—"; const [y,m,d] = String(s).slice(0,10).split("-"); return `${d}/${m}/${y}`; };
// data curta para listas: Hoje, Ontem, Amanhã, "14 dez" (com o ano se não for o deste ano)
const MES_CURTO = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const fmtCurta = s => { if(!s) return "—"; const d = String(s).slice(0, 10); const t = today(); const k = diffDays(d, t);
  if(k === 0) return "Hoje"; if(k === -1) return "Ontem"; if(k === 1) return "Amanhã";
  const [y, m, dd] = d.split("-"); return `${+dd} ${MES_CURTO[+m - 1]}${y !== t.slice(0, 4) ? " " + y.slice(2) : ""}`; };
function toast(msg){ const t=$("#toast"); t.textContent=msg; t.classList.add("show"); clearTimeout(toast._t); toast._t=setTimeout(()=>t.classList.remove("show"),2800); }
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
if(isIOS) document.documentElement.classList.add("ios"); // o iPhone põe margens próprias ao imprimir
const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

const TIPOS_EQ = ["Elevador","Portão de garagem","Porta de entrada / fechadura","Intercomunicador / videoporteiro","Iluminação de áreas comuns","Quadro elétrico","Hidropressor / bombas de água","Bomba de esgoto / drenagem","Ventilação / desenfumagem da garagem","Extintores / SADI / incêndio","Antena / ITED","Piscina","Jardim / rega","Caldeira / AQS","Outro"];
/* Urgência como no Gecond: Muito urgente, Urgente, Normal ("baixa" antiga conta como Normal) */
const PRIOR = {muito:["Muito urgente","b-red","red"], alta:["Urgente","b-amber","amber"], media:["Normal","b-blue","blue"]};
const isUrg = o => o.prioridade === "alta" || o.prioridade === "muito";
const ESTADOS = {aberta:"Aberta", curso:"Em curso", concluida:"Concluída", orcamento:"Aguarda orçamento"};
// ordens em que se trabalha (as que aguardam aprovação de orçamento ficam à parte)
const ativa = o => o.estado === "aberta" || o.estado === "curso";
/* Tipos iguais aos do Gecond (as chaves antigas mantêm-se para não mexer nos dados) */
const TIPOS_OT = {corretiva:"Avaria", elevadores:"Elevadores", infiltracoes:"Infiltrações", informacoes:"Informações", manutencao:"Manutenção", obras:"Obras", inspecao:"Visita de rotina", externa:"Empresa externa"};
const PREV_ON = () => VE_STOCK() || !!(S.equipa[ME] || {}).vePrev;   // preventivas: o dono vê sempre; os outros quando o dono a partilha (Equipa → pessoa → Acesso; perfis.ve_prev). As ordens só se criam com o botão
const TIPOS_OT_ANTIGOS = {preventiva:"Manutenção preventiva", pedido:"Pedido de condómino"};
const tipoNome = t => TIPOS_OT[t] || TIPOS_OT_ANTIGOS[t] || t || "";
// elevadores: tratados por empresa externa (fecha alguém daqui), por isso abrem com o bloco de acompanhamento
const isExt = o => o && (o.tipo === "externa" || o.tipo === "elevadores");
const PERIODOS = [[7,"Semanal"],[14,"Quinzenal"],[30,"Mensal"],[90,"Trimestral"],[180,"Semestral"],[365,"Anual"]];

/* ---------- ligação ao Supabase ---------- */
const CFG = window.APP_CONFIG || {};
const configured = /^https:\/\//.test(CFG.SUPABASE_URL || "") && CFG.SUPABASE_ANON_KEY && !/COLE_AQUI/.test(CFG.SUPABASE_ANON_KEY);
const sb = configured ? createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

// Tabelas e colunas (a aplicação usa nomes camelCase; a base de dados snake_case)
const TABLES = { condos: "condominios", equip: "equipamentos", plans: "planos", ots: "ordens", cdm: "condominos" };
const COLS = {
  condominios: ["id","codigo","nome","morada","nif","fracoes","admin","contacto","notas","lat","lon","geoFonte"],
  condominos: ["id","condoId","fracao","nome","telefone","email","notas"],
  equipamentos: ["id","condoId","nome","tipo","local","marca","modelo","serie","empresa","notas"],
  planos: ["id","titulo","condoId","equipId","zona","tecnico","periodo","inicio","ultima","checklist"],
  ordens: ["id","titulo","condoId","equipId","zona","tecnico","tipo","prioridade","estado","data","solicitante","descricao","checklist","pecas","fotos","notas","tempo","planId","criada","criadaEm","criadoPor","deFolha","atribuida","atribuidaEm","atribuidoPor","concluida","concluidaAntes","concluidaEm","concluidoPor","deslocacoes","soMaterial","empresa","contactada","refExterna","extra","origemStock","dias","falta","jaTratada","orcDe","orcEnviado","orcValor","orcEmpresa","orcNota","agendaDia","agendaOrdem","agendaAdiada","agendaMotivo","agendaFixa","semCusto","acompNota","focNao","ronda","cdmId","smsAvisar"],
};
const NULLABLE = new Set(["cdmId","focNao","acompNota","origemStock","equipId","tecnico","planId","data","inicio","ultima","criada","criadaEm","criadoPor","atribuida","atribuidaEm","atribuidoPor","concluida","concluidaAntes","concluidaEm","concluidoPor","contactada","orcEnviado","orcValor","orcDe","orcEmpresa","agendaDia","agendaOrdem","agendaMotivo"]);
const snake = k => k.replace(/[A-Z]/g, m => "_" + m.toLowerCase());
const camel = k => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
function toRow(table, o){ const r = {}; for(const k of COLS[table]){ if(!(k in o)) continue; let v = o[k]; if(NULLABLE.has(k) && (v === "" || v === undefined)) v = null; if(k === "periodo" || k === "tempo" || k === "agendaAdiada") v = Number(v) || 0; if(k === "deslocacoes") v = (v === "" || v === undefined) ? 1 : (Number(v) || 0); if(k === "soMaterial" || k === "jaTratada" || k === "deFolha" || k === "semCusto" || k === "ronda" || k === "smsAvisar") v = v === true; r[snake(k)] = v; } return r; }
function fromRow(r){ const o = {}; for(const k in r){ const v = r[k]; o[camel(k)] = v === null ? "" : v; } return o; }

/* ---------- estado ---------- */
const S = { cdm:{}, condos:{}, equip:{}, plans:{}, ots:{}, equipa:{}, notifs:[], mat:{}, precos:{}, tarifas:{ deslocacao: 0, hora: 0, extras: { A: 50, E: 75 }, novas: true, extrasCol: true }, tiposM: [{ chave: "A", nome: "Manutenção A", ordem: 1, ativo: true }, { chave: "E", nome: "Manutenção E", ordem: 2, ativo: true }], tarTec:{}, stk:{ locais:{}, art:{}, mov:[] } };
// tipos de manutenção extra (tabela tipos_manutencao; preços em tarifas.extras, só admin)
const exNome = k => { const t = (S.tiposM || []).find(x => x.chave === k); return t ? t.nome : k === "A" ? "Manutenção A" : k === "E" ? "Manutenção E" : (k || ""); };
const extraVal = k => k ? Number((S.tarifas.extras || {})[k]) || 0 : 0;
const tiposAtivos = (atual = "") => (S.tiposM || []).filter(t => t.ativo || t.chave === atual).sort((a, b) => (a.ordem - b.ordem) || a.nome.localeCompare(b.nome));
const exOpcoes = (atual = "") => [["", "Nenhuma"], ...tiposAtivos(atual).map(t => [t.chave, t.nome])];
const segCls = (atual = "") => exOpcoes(atual).length > 3 ? "seg segx" : "seg";
let ME = null, IS_ADMIN = false, mode = "loading";
const chains = {};

// Depois de atribuída a alguém, a nota "Responsável no Gecond: …" já não é precisa
const semNotaGecond = n => (n || "").replace(/^\s*Responsável no Gecond:[^\n]*\n?/m, "").replace(/^\n+/, "").replace(/\n+$/, "");
/* ---------- sem rede (o dono e os técnicos): o que se grava sem rede fica numa fila no telemóvel e segue quando a rede voltar ----------
   FILA = à espera de rede; VOO = pedidos a meio (se a app fechar antes da resposta, voltam a ser enviados; repetir não duplica nada);
   "fila:rejeitadas" = o que o servidor não aceitou (não se perde: vê-se ao tocar no aviso do topo). */
const OFF_ON = () => VE_STOCK() || !IS_ADMIN;
const semRedeErr = e => !navigator.onLine || /fetch|network|load failed|internet|offline|abort|timed? ?out/i.test(String((e && (e.message || e.details)) || e));
// recusa a sério (regra ou permissão da base de dados); tudo o resto (rede, servidor em baixo, sessão por renovar) tenta-se outra vez
const recusaErr = e => /^(22|23|42|P0|PGRST[12])/.test(String((e && e.code) || ""));
const lsLista = k => { try{ const r = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(r) ? r : []; }catch(_){ return []; } };
let FILA = [...lsLista("fila:voo"), ...lsLista("fila:v1")], VOO = [], filaAtual = null, filaAvisoT = 0;
function filaGravar(){ try{ localStorage.setItem("fila:v1", JSON.stringify(FILA)); localStorage.setItem("fila:voo", JSON.stringify(VOO)); }catch(_){} filaAviso(); }
const filaMinha = f => !f.u || f.u === ME;   // telemóvel usado por duas pessoas: cada uma envia só o que é seu
function filaJuntar(item){
  item.u = ME;
  // várias alterações seguidas ao mesmo registo juntam-se numa só (a ordem entre registos mantém-se); nunca à que já está a ser enviada
  const u = FILA[FILA.length - 1];
  if(u && u !== filaAtual && u.row && u.op !== "delete" && item.op === "update" && u.k === item.k && filaMinha(u)) Object.assign(u.row, item.row); else FILA.push(item);
  filaGravar();
  if((item.row && item.row.estado === "concluida") || Date.now() - filaAvisoT > 60000){ filaAvisoT = Date.now(); toast("Sem rede: ficou guardado no telemóvel e segue sozinho."); }
}
// as alterações ainda por enviar voltam a ser postas por cima do que veio do servidor
function filaReaplicar(){
  for(const f of [...VOO, ...FILA]) if(f.col && S[f.col] && filaMinha(f)){
    if(f.op === "delete"){ delete S[f.col][f.id]; continue; }
    if(f.op === "update" && !S[f.col][f.id]) continue;   // já não é dele
    S[f.col][f.id] = { ...(S[f.col][f.id] || {}), ...fromRow(f.row) };
  }
}
const filaRecusadas = () => lsLista("fila:rejeitadas").filter(filaMinha);
function filaAviso(){
  let el = document.getElementById("fila"); const sy = document.getElementById("sync");
  if(!el && sy){ el = document.createElement("span"); el.id = "fila"; el.className = "fila-pill"; el.setAttribute("role", "button"); el.onclick = openFila; sy.after(el); }
  if(!el) return; const n = FILA.filter(filaMinha).length, r = filaRecusadas().length;
  el.textContent = n ? (navigator.onLine ? "" : "Sem rede · ") + n + " por enviar" : r ? r + (r === 1 ? " não enviada" : " não enviadas") : ""; el.style.display = n || r ? "" : "none";
  if(sy) sy.style.display = n ? "none" : "";   // no telemóvel não cabem os dois: o sino e o nome saíam do ecrã
}
function filaRecusar(f, erro){
  // recusada pelo servidor (permissão/regra): não se perde, fica guardada à parte no telemóvel
  try{ const r = lsLista("fila:rejeitadas"); r.push({ ...f, u: f.u || ME, erro: String((erro && erro.message) || erro), em: nowIso() }); localStorage.setItem("fila:rejeitadas", JSON.stringify(r.slice(-50))); }catch(_){}
  toast("Uma alteração não foi aceite. Toque no aviso do topo para a ver."); filaAviso();
}
function filaNome(f){
  if(f.foto) return "Fotografia · " + (((S.ots[f.foto.split("/")[0]] || {}).titulo) || "ordem");
  if(f.rpc === "pedir_material") return "Pedido de material";
  if(f.rpc) return "Pedido de orçamento";
  if(f.table === "horas") return "Folha de horas · " + fmtDate((f.row || S.horas[f.id] || {}).dia);
  if(f.table === "visitas") return "Visita a um prédio";
  const o = (S[f.col] || {})[f.id] || {}, r = f.row || {};
  return (o.numero ? numOt(o) + " · " : "") + (r.titulo || o.titulo || o.nome || "Registo") + (r.estado ? " (" + (ESTADOS[r.estado] || r.estado) + ")" : "");
}
function openFila(){
  const L = FILA.filter(filaMinha), R = filaRecusadas();
  const txt = f => [f.rpc && f.args ? f.args.nota || (f.args.material ? `${numTxt(f.args.qtd)} × ${f.args.material}` : "") : "", f.row && f.row.notas, f.row && f.row.falta].filter(Boolean).join(" · ");
  const li = (f, e) => `<div class="item"><div class="main"><div class="t">${esc(filaNome(f))}</div>${txt(f) ? `<div class="s">${esc(txt(f))}</div>` : ""}${e ? `<div class="s">${esc(f.erro || "")}</div>` : ""}</div></div>`;
  openSheet("Por enviar", `${L.length ? `<p style="margin-top:0">Está guardado neste telemóvel e segue sozinho quando houver rede. Não saia da conta nem apague a aplicação até lá.</p><div class="list">${L.map(f => li(f)).join("")}</div>` : ""}
    ${R.length ? `<h3>Não foi aceite</h3><p>Normalmente é porque a ordem passou para outra pessoa. Mostre ao escritório antes de apagar.</p><div class="list">${R.map(f => li(f, true)).join("")}</div>
      <div class="actions"><button class="btn" onclick="filaLimpar()">Apagar da lista</button><span class="sp"></span><button class="btn pri" onclick="filaRepetir()">Tentar outra vez</button></div>` : ""}
    ${L.length || R.length ? "" : emptyBox("Está tudo enviado.")}`);
}
function filaTirarRecusadas(){ const R = filaRecusadas(); try{ localStorage.setItem("fila:rejeitadas", JSON.stringify(lsLista("fila:rejeitadas").filter(f => !filaMinha(f)))); }catch(_){} return R; }
function filaRepetir(){ for(const f of filaTirarRecusadas()){ delete f.erro; delete f.em; delete f.t; FILA.push(f); } filaGravar(); closeSheet(); filaEnviar(); }
function filaLimpar(){ for(const f of filaTirarRecusadas()) if(f.foto) fotoApagar(f.foto).catch(() => {}); filaAviso(); closeSheet(); }
// fotografias tiradas sem rede: guardadas no telemóvel (IndexedDB) até se conseguirem enviar
const fotoDb = () => new Promise((res, rej) => { const r = indexedDB.open("manut-fotos", 1); r.onupgradeneeded = () => r.result.createObjectStore("f"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const fotoOp = (modo, fn) => fotoDb().then(db => new Promise((res, rej) => { const t = db.transaction("f", modo); const q = fn(t.objectStore("f")); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
const fotoGuardar = (p, b) => fotoOp("readwrite", s => s.put(b, p));
const fotoLer = p => fotoOp("readonly", s => s.get(p));
const fotoApagar = p => fotoOp("readwrite", s => s.delete(p));
// sessão guardada neste telemóvel (sem rede a biblioteca não a consegue renovar e diz que não há sessão)
function sessaoGuardada(){ try{ const s = JSON.parse(localStorage.getItem("sb-" + new URL(CFG.SUPABASE_URL).hostname.split(".")[0] + "-auth-token") || "null"); return s && s.refresh_token && s.user && s.user.id ? s : null; }catch(_){ return null; } }
// há sessão válida? sem ela os pedidos seguem sem dono: as leituras vêm vazias e as gravações perdem-se sem erro
async function temSessao(){
  const g = sessaoGuardada(); if(!navigator.onLine && g && g.expires_at * 1000 < Date.now()) return false;
  try{ const { data } = await sb.auth.getSession(); return !!(data && data.session); }catch(_){ return false; }
}
const PRAZO_ERR = { message: "timed out" };
const comPrazo = (p, ms) => new Promise(res => { const t = setTimeout(() => res({ data: null, error: PRAZO_ERR }), ms); Promise.resolve(p).then(r => { clearTimeout(t); res(r); }, e => { clearTimeout(t); res({ data: null, error: e }); }); });
// faz um pedido da fila; devolve { data, error }. Com rede muito fraca desiste ao fim do prazo, para não ficar pendurado
async function filaPedido(f){
  if(!(await comPrazo(temSessao(), 15000).then(r => r === true))) return { data: null, error: { message: "network: sessão por renovar" } };
  if(f.foto){
    const blob = await fotoLer(f.foto).catch(() => null); if(!blob) return { data: null, error: null };
    const r = await comPrazo(sb.storage.from("fotos").upload(f.foto, blob, { contentType: "image/jpeg" }), 60000), e = r.error;
    if(e && !/already exists|duplicate/i.test(e.message || "")){ const st = Number(e.statusCode || e.status) || 0; return { data: null, error: [400, 403, 413, 415].includes(st) ? { code: "42", message: e.message } : { message: e.message } }; }
    return { data: null, error: null };
  }
  const ac = new AbortController();
  let q = f.rpc ? sb.rpc(f.rpc, f.args)
    : f.op === "delete" ? sb.from(f.table).delete().eq("id", f.id)
    : (f.op === "update" ? sb.from(f.table).update(f.row).eq("id", f.id) : sb.from(f.table).upsert(f.row)).select(f.table === "ordens" ? "id,numero" : "id");
  if(q.abortSignal) q = q.abortSignal(ac.signal);
  const r = await comPrazo(q, 20000); if(r.error === PRAZO_ERR) ac.abort();
  if(!r.error && f.op === "update" && !(r.data || []).length) return { data: null, error: { code: "42", message: "Este registo já não está atribuído a si." } };
  return r;
}
const vooPor = item => { if(OFF_ON() && !VOO.includes(item)){ item.u = ME; VOO.push(item); filaGravar(); } };
// grava já, ou põe na fila se não houver rede; { fila: true } quando ficou à espera
async function gravarOuFila(item){
  const tirar = () => { VOO = VOO.filter(f => f !== item); };
  if(OFF_ON() && (!navigator.onLine || FILA.some(f => f.k === item.k))){ tirar(); filaJuntar(item); return { data: null, error: null, fila: true }; }
  vooPor(item);
  const r = await filaPedido(item);
  tirar();
  if(r.error && OFF_ON() && !recusaErr(r.error)){ filaJuntar(item); return { data: null, error: null, fila: true }; }
  filaGravar(); return r;
}
let filaAEnviar = false;
async function filaEnviar(){
  if(filaAEnviar || !navigator.onLine || mode !== "ok" || !FILA.some(filaMinha)) return; filaAEnviar = true; let n = 0, falhou = false;
  try{
    let f;
    while((f = FILA.find(filaMinha))){
      filaAtual = f; const { error } = await filaPedido(f);
      // erro do servidor que não é de rede nem recusa: insiste, mas não prende a fila para sempre
      if(error && !recusaErr(error)){ if(!semRedeErr(error)) f.t = (f.t || 0) + 1; if((f.t || 0) < 40){ falhou = true; break; } }
      FILA.splice(FILA.indexOf(f), 1); if(error) filaRecusar(f, error); else { n++; if(f.foto) await fotoApagar(f.foto).catch(() => {}); }
      filaGravar();
    }
  } finally { filaAtual = null; filaAEnviar = false; filaGravar(); }
  if(n) toast(n === 1 ? "Enviada 1 alteração feita sem rede." : "Enviadas " + n + " alterações feitas sem rede.");
  if(n) try{ flushPush(); }catch(_){}
  if(!falhou) refreshQuiet();
}
// a app abriu sem rede (com os dados guardados): quando a rede voltar, carrega tudo sem ser preciso fechar e abrir
let porCarregar = false, aCarregar = false;
async function religar(){ if(!porCarregar || aCarregar || !navigator.onLine || mode !== "ok") return; aCarregar = true; try{ await loadAll(ME); }finally{ aCarregar = false; } }
window.addEventListener("online", () => setTimeout(() => { religar(); filaEnviar(); }, 1500));
window.addEventListener("offline", filaAviso);
setInterval(() => { religar(); filaEnviar(); }, 30000);
async function put(col, obj, quiet){
  if(col === "ots" && obj.tecnico && /Responsável no Gecond:/.test(obj.notas || "")) obj = { ...obj, notas: semNotaGecond(obj.notas) };
  // ordens já existentes: envia só os campos que mudaram, para um aparelho desatualizado
  // não apagar o material/horas/extra que outra pessoa entretanto acrescentou
  const antes = col === "ots" ? S[col][obj.id] : null;
  const mud = antes ? Object.keys(obj).filter(k => k !== "id" && JSON.stringify(obj[k]) !== JSON.stringify(antes[k])) : null;
  S[col][obj.id] = obj; if(!quiet) render();
  if(mud && !mud.length) return chains[col + "/" + obj.id] || Promise.resolve();
  const table = TABLES[col]; const key = col + "/" + obj.id;
  const full = toRow(table, obj);
  const row = mud ? Object.fromEntries(Object.entries(full).filter(([k]) => mud.some(m => snake(m) === k))) : full;
  if(mud && !Object.keys(row).length) return chains[key] || Promise.resolve();
  const item = { k: key, col, id: obj.id, table, op: mud ? "update" : "upsert", row };
  vooPor(item);   // guardado logo no telemóvel, mesmo que ainda esteja à espera da alteração anterior
  chains[key] = (chains[key] || Promise.resolve()).then(async () => {
    // dono e técnicos: sem rede, ou com alterações deste registo à espera, vai para a fila (mantém a ordem)
    if(OFF_ON()){
      const { data, error, fila } = await gravarOuFila(item); if(fila) return;
      if(error){ if(error.code === "42") filaRecusar(item, error); else writeErr(error); await reloadRow(col, obj.id); return; }
      if(col === "ots"){ const num = data && data[0] && data[0].numero; if(num && S.ots[obj.id] && S.ots[obj.id].numero !== num){ S.ots[obj.id] = { ...S.ots[obj.id], numero: num }; render(); } flushPush(); }
      return;
    }
    const q = mud ? sb.from(table).update(row).eq("id", obj.id) : sb.from(table).upsert(row);
    const { data, error } = col === "ots" ? await q.select("numero").maybeSingle() : await q;
    if(error){ writeErr(error); await reloadRow(col, obj.id); }
    else if(col === "ots"){ if(data && data.numero && S.ots[obj.id] && S.ots[obj.id].numero !== data.numero){ S.ots[obj.id] = { ...S.ots[obj.id], numero: data.numero }; render(); } flushPush(); }
  });
  return chains[key];
}
async function del(col, id){
  const antes = S[col][id]; delete S[col][id]; render();
  const { error } = await sb.from(TABLES[col]).delete().eq("id", id);
  if(error){ writeErr(error); if(antes) S[col][id] = antes; await reloadRow(col, id); }
  return !error;
}
async function reloadRow(col, id){
  const { data, error } = await sb.from(TABLES[col]).select("*").eq("id", id).maybeSingle();
  if(error){ render(); return; }   // sem rede não se sabe: fica o que está no ecrã
  if(data) S[col][id] = fromRow(data); else delete S[col][id];
  render();
}
function writeErr(e){
  console.error(e);
  const m = String(e.message || e);
  if(/row-level security|permission/i.test(m)) toast("Não tem permissão para esta alteração.");
  else if(/foreign key/i.test(m)) toast("Não é possível: existem registos associados.");
  else if(/fetch|network/i.test(m)) toast("Sem ligação à internet. Tente de novo.");
  else toast("Não foi possível guardar: " + m);
}
let pushTimer = null;
function flushPush(){ clearTimeout(pushTimer); pushTimer = setTimeout(() => sb.functions.invoke("enviar-push").catch(() => {}), 800); }

/* ---------- arranque e sessão ---------- */
// iPhone: impedir zoom com dois dedos e com duplo toque (a app fica do tamanho do ecrã).
for(const ev of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
// iPhone (app no ecrã principal): o sistema desconta a barra das horas à altura e deixa um vazio em baixo.
// Usamos a altura real do ecrã.
function alturaApp(){
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  if (!isIOS || !standalone) { document.documentElement.style.removeProperty("--apph"); return; }
  const retrato = matchMedia("(orientation: portrait)").matches;
  const ecra = retrato ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
  const h = Math.max(window.innerHeight, document.documentElement.clientHeight, ecra);
  document.documentElement.style.setProperty("--apph", h + "px");
}
alturaApp();
addEventListener("resize", alturaApp);
addEventListener("orientationchange", () => setTimeout(alturaApp, 300));
addEventListener("pageshow", alturaApp);
const scroller = () => document.getElementById("app") || document.scrollingElement;
let lastTouchEnd = 0;
if(isIOS) document.addEventListener("touchend", e => { const n = Date.now(); if(n - lastTouchEnd < 300 && !e.target.closest("input,textarea,select,canvas")) e.preventDefault(); lastTouchEnd = n; }, { passive: false });
// aviso de versão nova quando não dá para recarregar sozinho (há uma janela aberta)
function avisoVersao(){
  if(document.getElementById("avisoVersao")) return;
  const d = document.createElement("div"); d.id = "avisoVersao";
  d.innerHTML = `<span>Há uma versão nova da aplicação.</span><button type="button">Atualizar</button>`;
  d.querySelector("button").onclick = () => location.reload();
  document.body.appendChild(d);
}
async function start(){
  if(!configured){ mode = "config"; render(); return; }
  if("serviceWorker" in navigator){
    try{
      const reg = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
      reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") reg.update().catch(() => {}); });
      // Quando chega uma versão nova da aplicação, recarrega uma vez para a usar
      let reloaded = false; const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener("controllerchange", () => { if(reloaded || !hadController || !navigator.serviceWorker.controller) return; reloaded = true; if(!$("#scrim").classList.contains("open")) location.reload(); else avisoVersao(); });
      setInterval(() => reg.update().catch(() => {}), 15 * 60 * 1000);
    }catch(e){ console.warn(e); }
  }
  const ouvir = () => sb.auth.onAuthStateChange((ev, s) => {
    if(ev === "SIGNED_OUT"){ location.reload(); }
    if(ev === "SIGNED_IN" && !ME && s) loadAll(s.user.id);
  });
  // já tem sessão e dados neste telemóvel: abre logo com eles, mesmo sem rede (a sessão renova-se quando a rede voltar)
  const g = sessaoGuardada(); if(g && lerSnap(g.user.id)){ ouvir(); await loadAll(g.user.id); return; }
  const { data: { session } } = await sb.auth.getSession();
  ouvir();
  if(session) await loadAll(session.user.id);
  else { mode = "login"; render(); }
}

// Cópia local dos dados: a app abre logo com o que tinha da última vez e atualiza por trás.
const SNAP_KEYS = ["equipa","condos","equip","plans","ots","cdm","mat","notifs","precos","tarifas","tiposM","enc","enf","pedMat","tarTec","empresa","zonas","zonasOk","matGrupoCol","diasCol","faltaCol","stk"];
function guardarSnap(){ try{ const o = { v: 1, t: Date.now() }; for(const k of SNAP_KEYS) o[k] = S[k]; localStorage.setItem("snap:" + ME, JSON.stringify(o)); }catch(_){ try{ localStorage.removeItem("snap:" + ME); }catch(__){} } }
function lerSnap(uid){ try{ const o = JSON.parse(localStorage.getItem("snap:" + uid) || "null"); if(!o || o.v !== 1 || Date.now() - o.t > 7 * 86400e3) return null; return o; }catch(_){ return null; } }
let snapTimer = null; const snapDepois = () => { clearTimeout(snapTimer); snapTimer = setTimeout(guardarSnap, 3000); };

async function loadAll(uid){
  ME = uid;
  const snap = lerSnap(uid);
  const religa = mode === "ok";   // a religar depois de abrir sem rede: o que está no ecrã é o mais recente
  if(!religa && snap && snap.equipa && snap.equipa[uid] && snap.equipa[uid].ativo){
    for(const k of SNAP_KEYS) if(snap[k] !== undefined) S[k] = snap[k];
    IS_ADMIN = S.equipa[uid].papel === "admin"; mode = "ok"; filaReaplicar();
    // tempo guardado da última vez: aparece logo (sem o aviso de chuva "saltar" depois); atualiza-se por trás
    try{ const mc = lsGet("meteo2"); if(mc && mc.d && !meteo && Date.now() - mc.t < 12 * 3600e3){ meteo = mc.d; meteoPos = mc.pos; } }catch(_){}
    render();
  } else if(!religa){ mode = "loading"; render(); }
  const all = async (table, q = x => x) => {
    const out = []; let from = 0;
    for(;;){ const { data, error } = await q(sb.from(table).select("*")).range(from, from + 999); if(error) throw error; out.push(...data); if(data.length < 1000) break; from += 1000; }
    return out;
  };
  const opc = p => p.then(r => r, () => ({ data: null, error: true }));
  try{
    if(!(await temSessao())){ if(navigator.onLine && !sessaoGuardada()){ mode = "login"; ME = null; render(); return; } throw new Error("sem ligação (sessão por renovar)"); }
    // tudo em paralelo (antes era em fila, um pedido de cada vez)
    const [perfis, condos, equip, plans, ots, notifs, matsR, cdms, prR, tfR, ttR, emR, zrR, tmR] = await Promise.all([
      all("perfis"), all("condominios"), all("equipamentos"), all("planos"), all("ordens"),
      sb.from("notificacoes").select("*").order("id", { ascending: false }).limit(80).then(r => r.data || []),
      opc(sb.from("materiais").select("*")), all("condominos"),
      opc(sb.from("materiais_precos").select("*")), opc(sb.from("tarifas").select("*").eq("id", 1).maybeSingle()), opc(sb.from("tarifas_tecnico").select("*")),
      opc(sb.from("empresa").select("*").maybeSingle()), opc(sb.from("zonas_resp").select("*")), opc(sb.from("tipos_manutencao").select("*")),
    ]);
    const mats = matsR.data;
    S.mat = Object.fromEntries((mats || []).map(m => [m.codigo, m]));
    S.matGrupoCol = (mats || []).some(m => "grupo" in m); S.matFornCol = (mats || []).some(m => "fornecedor" in m);
    S.equipa = Object.fromEntries(perfis.map(p => [p.id, fromRow(p)]));
    S.condos = Object.fromEntries(condos.map(r => [r.id, fromRow(r)]));
    S.equip = Object.fromEntries(equip.map(r => [r.id, fromRow(r)]));
    S.plans = Object.fromEntries(plans.map(r => [r.id, fromRow(r)]));
    S.cdm = Object.fromEntries(cdms.map(r => [r.id, fromRow(r)]));
    S.ots = Object.fromEntries(ots.map(r => [r.id, fromRow(r)])); S.diasCol = !ots.length || ots.some(r => "dias" in r); S.faltaCol = !ots.length || ots.some(r => "falta" in r); S.folhaCol = !ots.length || ots.some(r => "de_folha" in r);   // técnico ainda sem ordens: conta como tendo
    S.notifs = notifs.map(fromRow);
    if(tmR && !tmR.error && tmR.data){ S.tiposOk = true; S.tiposM = tmR.data.map(t => ({ chave: t.chave, nome: t.nome, ordem: Number(t.ordem) || 0, ativo: t.ativo !== false })); }
    S.empresa = (emR && emR.data) || {};
    S.zonasOk = !!(zrR && !zrR.error); S.zonas = Object.fromEntries(((zrR && zrR.data) || []).map(r => [r.zona, r.tecnico]));
    window.__adm = { pr: prR.data, tf: tfR.data, tt: ttR.data };
  }catch(e){ console.warn(e); porCarregar = true; if(mode !== "ok"){ mode = "error"; render(); } else { const sy = $("#sync"); if(sy) sy.textContent = "Sem ligação"; filaAviso(); } return; }
  porCarregar = false;
  const me = S.equipa[ME];
  if(!me){ mode = "noprofile"; render(); return; }
  if(!me.ativo){ mode = "inactive"; render(); return; }
  IS_ADMIN = me.papel === "admin";
  if(IS_ADMIN){
    smsLer();
    const { pr, tf } = window.__adm;
    S.precos = Object.fromEntries((pr || []).map(x => [x.codigo, Number(x.preco)]));
    if(tf){ const ex = { A: tf.extra_a != null ? Number(tf.extra_a) : 50, E: tf.extra_e != null ? Number(tf.extra_e) : 75 };
      if(tf.extras && typeof tf.extras === "object") for(const [k, v] of Object.entries(tf.extras)) if(v !== null && v !== "" && !isNaN(Number(v))) ex[k] = Number(v);
      S.tarifas = { deslocacao: Number(tf.deslocacao) || 0, hora: Number(tf.hora) || 0, extras: ex, novas: "extra_a" in tf, extrasCol: "extras" in tf }; }
    const tt = window.__adm.tt;
    S.tarTec = Object.fromEntries((tt || []).map(x => [x.user_id, { hora1: Number(x.hora1), hora: Number(x.hora) }]));
  }
  await Promise.all([loadStock(), loadEnc()]);
  if(temFolha(ME)){ fhIni = segDe(today()); try{ await carregarHoras(ME, addDays(fhIni, -28), addDays(fhIni, 6)); }catch(e){ console.warn(e); } }
  const sy = $("#sync"); if(sy && sy.textContent === "A atualizar…") sy.textContent = "";
  loadMeteo(); setInterval(() => loadMeteo(), 30 * 60 * 1000);
  mode = "ok"; filaReaplicar();
  subscribeRealtime();
  render(); guardarSnap(); filaAviso(); setTimeout(filaEnviar, 2000);
  registarAcesso(); geoIniciar();
  autoReadNotifs();
  const q = new URLSearchParams(location.search).get("ordem");
  if(q && S.ots[q]){ history.replaceState(history.state, "", location.pathname); openOt(q); }
  else if(q && q.startsWith("condo:") && S.condos[q.slice(6)]){ history.replaceState(history.state, "", location.pathname); openCondo(q.slice(6)); }
  checkPushState();
}

let rdTimer = null;
function renderDepois(){ clearTimeout(rdTimer); rdTimer = setTimeout(() => { const y = scroller().scrollTop; render(); scroller().scrollTop = y; snapDepois(); }, 250); }
function subscribeRealtime(){
  const ch = sb.channel("dados");
  const map = { perfis: "equipa", condominios: "condos", equipamentos: "equip", planos: "plans", ordens: "ots", condominos: "cdm" };
  for(const [table, col] of Object.entries(map)){
    ch.on("postgres_changes", { event: "*", schema: "public", table }, p => {
      if(p.eventType === "DELETE"){ if(p.old && p.old.id) delete S[col][p.old.id]; }
      else { const o = fromRow(p.new); const antes = col === "equipa" && o.id === ME && temFolha(ME); S[col][o.id] = o; if(col === "equipa" && o.id === ME){ IS_ADMIN = o.papel === "admin"; if(!o.ativo) location.reload(); if(o.folhaHoras && !antes){ fhIni = segDe(today()); carregarHoras(ME, addDays(fhIni, -28), addDays(fhIni, 6)).then(renderDepois).catch(() => {}); } } }
      filaReaplicar(); renderDepois();
    });
  }
  if(VE_STOCK()) for(const t of ["stock_mov", "stock_locais", "stock_artigos"]) ch.on("postgres_changes", { event: "*", schema: "public", table: t }, stockChanged);
  if(ENC()) ch.on("postgres_changes", { event: "*", schema: "public", table: "encomendas" }, encMudou);
  ch.on("postgres_changes", { event: "*", schema: "public", table: "materiais" }, p => {
    if(p.eventType === "DELETE"){ if(p.old && p.old.codigo) delete S.mat[p.old.codigo]; } else S.mat[p.new.codigo] = p.new;
    render();
  });
  ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "notificacoes", filter: `user_id=eq.${ME}` }, p => {
    const n = fromRow(p.new); S.notifs.unshift(n);
    if(sheetRefresh && document.visibilityState === "visible" && $("#sheet .top h4") && S.ots[n.ordemId] && $("#sheet .top h4").textContent.endsWith(S.ots[n.ordemId].titulo)) setTimeout(() => readNotifsForOrder(n.ordemId), 500);
    toast(n.titulo + ": " + n.corpo);
    try{ navigator.vibrate && navigator.vibrate([150,80,150]); }catch(e){}
    render();
  });
  ch.on("postgres_changes", { event: "UPDATE", schema: "public", table: "notificacoes", filter: `user_id=eq.${ME}` }, p => {
    const n = fromRow(p.new); const i = S.notifs.findIndex(x => x.id === n.id); if(i >= 0) S.notifs[i] = n; render();
  });
  ch.subscribe(status => { $("#sync").textContent = status === "SUBSCRIBED" ? "" : (status === "CHANNEL_ERROR" || status === "TIMED_OUT") ? "Sem ligação" : ""; });
  window.addEventListener("online", () => { $("#sync").textContent = ""; });
  window.addEventListener("offline", () => { $("#sync").textContent = "Sem internet"; });
  document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") refreshQuiet(); });
  // iPhone: ao voltar à app nem sempre chega o "visibilitychange" e a ligação em tempo real fica parada em segundo plano
  const voltou = () => { if(Date.now() - ultimoRefresh > 15000) refreshQuiet(); };
  window.addEventListener("focus", voltou);
  window.addEventListener("pageshow", voltou);
  setInterval(() => { if(document.visibilityState === "visible") refreshNotifs(); }, 60 * 1000);
}
// Só as notificações (leve): o que foi lido noutro aparelho (ex.: no PC) passa a lido aqui.
async function refreshNotifs(){
  if(mode !== "ok" || refreshing) return;
  try{
    const { data } = await sb.from("notificacoes").select("*").order("id", { ascending: false }).limit(80);
    if(!data) return;
    const novo = data.map(fromRow);
    const chave = L => L.map(n => n.id + (n.lida ? "l" : "")).join(",");
    if(chave(novo) === chave(S.notifs)) return;
    S.notifs = novo; renderDepois();
  }catch(e){ console.warn(e); }
}
let refreshing = false, ultimoRefresh = 0;
async function refreshQuiet(){
  if(refreshing || mode !== "ok") return; refreshing = true; ultimoRefresh = Date.now();
  try{
    if(!(await temSessao())) return;   // sem sessão válida as listas vinham vazias e as ordens desapareciam do ecrã
    const [{ data: ots }, { data: notifs }, { data: condos }] = await Promise.all([
      sb.from("ordens").select("*").range(0, 9999),
      sb.from("notificacoes").select("*").order("id", { ascending: false }).limit(80),
      // prédios: apanha a localização guardada por um técnico ("Estou aqui") mesmo que a ligação em tempo real tenha falhado
      sb.from("condominios").select("*").range(0, 9999),
    ]);
    if(condos && condos.length) S.condos = Object.fromEntries(condos.map(r => [r.id, fromRow(r)]));
    if(ots) S.ots = Object.fromEntries(ots.map(r => [r.id, fromRow(r)])); if(ots && ots.length) S.diasCol = ots.some(r => "dias" in r); if(ots && ots.length){ S.faltaCol = ots.some(r => "falta" in r); S.folhaCol = ots.some(r => "de_folha" in r); }
    if(notifs) S.notifs = notifs.map(fromRow);
    await loadEnc(); filaReaplicar(); if(IS_ADMIN) smsLer();
    // interruptor da Preventiva (e outros dados da empresa) mudados pelo dono
    try{ const { data: em } = await sb.from("empresa").select("*").maybeSingle(); if(em) S.empresa = em; }catch(_){}
    // o próprio perfil pode ter mudado no escritório (ex.: folha de horas ligada) — apanha sem ter de sair da app
    try{ const { data: eu } = await sb.from("perfis").select("*").eq("id", ME).maybeSingle();
      if(eu){ const tinha = temFolha(ME); S.equipa[ME] = { ...S.equipa[ME], ...fromRow(eu) }; IS_ADMIN = S.equipa[ME].papel === "admin";
        if(!tinha && temFolha(ME)){ fhIni = segDe(today()); await carregarHoras(ME, addDays(fhIni, -28), addDays(fhIni, 6)); } } }catch(e){ console.warn(e); }
    render(); autoReadNotifs();
  } finally { refreshing = false; }
}

/* ---------- login ---------- */
function viewLogin(){
  return `<div class="login">${nvEntrada() ? `<div class="nv-marca">${NV_SIMB}<b>Manutenção</b></div>` : `<div class="logo"><span class="dot"></span>Manutenção</div>`}
    <p style="color:var(--muted);margin-top:0">Entre com o e-mail e a palavra-passe que o escritório lhe deu.</p>
    <form onsubmit="event.preventDefault();doLogin()">
      <label class="f"><span>E-mail</span><input id="l_email" type="email" autocomplete="username" required></label>
      <label class="f"><span>Palavra-passe</span><input id="l_pass" type="password" autocomplete="current-password" required></label>
      <button class="btn pri" style="width:100%;padding:12px" id="l_btn">Entrar</button>
    </form>
    <p style="font-size:13px;color:var(--muted);margin-top:16px">Esqueceu-se da palavra-passe? Peça ao escritório para a repor.</p>${nvEntrada() ? `<img class="nv-flat" src="flat-logo.png" alt="FLAT Condomínios">` : ""}</div>`;
}
async function doLogin(){
  const btn = $("#l_btn"); btn.disabled = true; btn.textContent = "A entrar…";
  const { error } = await sb.auth.signInWithPassword({ email: $("#l_email").value.trim(), password: $("#l_pass").value });
  if(error){ btn.disabled = false; btn.textContent = "Entrar"; toast(/invalid/i.test(error.message) ? "E-mail ou palavra-passe errados." : /banned/i.test(error.message) ? "Esta conta está desativada." : error.message); }
}
async function logout(){
  try{ localStorage.removeItem("snap:" + ME); }catch(_){}
  try{ const reg = await navigator.serviceWorker?.ready; const s = await reg?.pushManager?.getSubscription(); if(s){ await sb.from("push_subscricoes").delete().eq("endpoint", s.endpoint); await s.unsubscribe(); } }catch(e){}
  // só neste aparelho — os outros aparelhos da mesma pessoa continuam com a sessão aberta
  await sb.auth.signOut({ scope: "local" }); location.reload();
}

/* ---------- notificações push ---------- */
let pushOn = null;
async function checkPushState(){
  pushOn = false;
  try{
    if("serviceWorker" in navigator && "PushManager" in window && Notification.permission === "granted"){
      const reg = await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription();
      if(s){ pushOn = true; saveSub(s); }
    }
  }catch(e){}
  render();
}
function b64ToBytes(b64){ const p = "=".repeat((4 - b64.length % 4) % 4); const s = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, c => c.charCodeAt(0)); }
async function saveSub(s){ const j = s.toJSON(); await sb.from("push_subscricoes").upsert({ endpoint: j.endpoint, user_id: ME, p256dh: j.keys.p256dh, auth: j.keys.auth }); }
async function enablePush(){
  if(isIOS && !isStandalone){ showInstallHelp(); return; }
  // Navegadores dentro de outras apps (WhatsApp, Facebook, Gmail…) não têm notificações
  if(typeof Notification === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)){ ajudaNotificacoes("semsuporte"); return; }
  if(Notification.permission === "denied"){ ajudaNotificacoes("bloqueadas"); return; }
  toast("A pedir autorização…");
  let perm;
  try{ perm = await Promise.race([Notification.requestPermission(), new Promise(r => setTimeout(() => r("tempo"), 20000))]); }
  catch(e){ perm = "erro"; }
  if(perm === "denied"){ ajudaNotificacoes("bloqueadas"); return; }
  if(perm !== "granted"){ ajudaNotificacoes("semresposta"); return; }
  try{
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, j) => setTimeout(() => j(new Error("a aplicação ainda não terminou de carregar — feche-a, volte a abrir e tente de novo")), 10000))]);
    let s = await reg.pushManager.getSubscription();
    if(!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(CFG.VAPID_PUBLIC_KEY) });
    await saveSub(s); pushOn = true; render(); if(document.querySelector("#sheet .pf-hero")) openPerfil(); toast("Notificações ativadas neste telemóvel.");
  }catch(e){ console.error(e); toast("Não foi possível ativar as notificações: " + e.message); }
}
function ajudaNotificacoes(caso){
  const passosChrome = `<ol style="line-height:1.7;padding-left:20px;margin-top:0"><li>Abra o <b>Chrome</b> (não o WhatsApp nem outra app).</li><li>Escreva o endereço <b>${esc(location.host + location.pathname)}</b> e entre.</li><li>Toque nos <b>três pontos</b> (⋮) → <b>Instalar aplicação</b> (ou <b>Adicionar ao ecrã principal</b>).</li><li>Abra a app pelo ícone novo e carregue em <b>Ativar</b>.</li></ol>`;
  const txt = {
    semsuporte: `<p style="margin-top:0">Este navegador não permite notificações. Acontece quando a app é aberta a partir de um link no WhatsApp, Facebook ou outra aplicação.</p>${passosChrome}`,
    bloqueadas: `<p style="margin-top:0">As notificações desta app foram bloqueadas neste telemóvel. Para as desbloquear:</p><ol style="line-height:1.7;padding-left:20px"><li>Mantenha o dedo no ícone da app (ou, no Chrome, toque no <b>cadeado</b> ao lado do endereço).</li><li>Escolha <b>Informações da app</b> / <b>Definições do site</b> → <b>Notificações</b>.</li><li>Escolha <b>Permitir</b>, volte à app e carregue em <b>Ativar</b>.</li></ol>`,
    semresposta: `<p style="margin-top:0">O telemóvel não mostrou o pedido de autorização (ou foi fechado sem resposta).</p><p>Se a app estiver aberta dentro de outra aplicação ou num navegador sem notificações, faça assim:</p>${passosChrome}<p style="font-size:13px;color:var(--muted)">Se já estiver no Chrome, veja se apareceu um <b>sino riscado</b> na barra do endereço: toque nele e escolha <b>Permitir</b>.</p>`
  }[["semsuporte", "bloqueadas", "semresposta"].includes(caso) ? caso : "semresposta"];
  openSheet("Ativar notificações", txt + `<div class="actions"><span class="sp"></span><button class="btn" onclick="closeSheet()">Fechar</button></div>`);
}
function showInstallHelp(){
  openSheet("Instalar no iPhone", `<p style="margin-top:0">No iPhone, as notificações só funcionam com a aplicação instalada no ecrã principal:</p>
  <ol style="line-height:1.7;padding-left:20px"><li>Abra esta página no <b>Safari</b>.</li><li>Toque no botão <b>Partilhar</b> (quadrado com seta para cima).</li><li>Escolha <b>Adicionar ao ecrã principal</b> e confirme.</li><li>Abra a aplicação pelo novo ícone <b>Manutenção</b>, entre, e toque em <b>Ativar notificações</b>.</li></ol>
  <p style="font-size:13px;color:var(--muted)">Requer iOS 16.4 ou mais recente.</p>`);
}
let installEvt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; if(mode === "ok") render(); });
window.addEventListener("appinstalled", () => { installEvt = null; toast("Aplicação instalada."); });
async function instalarApp(){ if(!installEvt){ openSheet("Instalar no Android", `<ol style="line-height:1.7;padding-left:20px;margin-top:0"><li>Abra esta página no <b>Chrome</b>.</li><li>Toque nos <b>três pontos</b> (⋮) em cima à direita.</li><li>Escolha <b>Instalar aplicação</b> (ou <b>Adicionar ao ecrã principal</b>).</li></ol><p>Depois abra a <b>Manutenção</b> pelo ícone no ecrã principal.</p>`); return; } installEvt.prompt(); try{ await installEvt.userChoice; }catch(e){} installEvt = null; render(); }
const installBanner = () => (!isIOS && !isStandalone && installEvt) ? `<div class="note" style="display:flex;gap:10px;align-items:center;justify-content:space-between"><span>Instale a aplicação no telemóvel para a abrir como as outras e receber notificações.</span><button class="btn sm pri" onclick="instalarApp()"><i class=ico-install></i>Instalar</button></div>` : "";
const pushBanner = () => {
  if(pushOn !== false) return "";
  if(typeof Notification !== "undefined" && Notification.permission === "denied") return `<div class="note">As notificações estão bloqueadas neste telemóvel. Ative-as nas definições do telemóvel (Notificações → Manutenção / navegador).</div>`;
  return `<div class="note" style="display:flex;gap:10px;align-items:center;justify-content:space-between"><span>${isIOS && !isStandalone ? "Instale a aplicação no ecrã principal para receber notificações." : "Ative as notificações para ser avisado " + (IS_ADMIN ? "quando os técnicos concluem ordens." : "quando lhe atribuem ordens.")}</span><button class="btn sm pri" onclick="enablePush()">${isIOS && !isStandalone ? "Como?" : "Ativar"}</button></div>`;
};

// Técnico: avisos de configuração (instalar, notificações, assinatura). Com 2 ou mais, junta-os num só cartão.
const assBanner = () => (S.equipa[ME]||{}).assinatura ? "" : `<div class="note" style="display:flex;gap:10px;align-items:center;justify-content:space-between"><span>Guarde a sua assinatura para ela sair nos relatórios.</span><button class="btn sm pri" onclick="openPerfilAss()">Assinar</button></div>`;
function avisosLista(){
  const l = [];
  if(installBanner()) l.push(["Instalar a app", installBanner()]);
  if(pushBanner()) l.push(["Notificações", pushBanner()]);
  if(assBanner()) l.push(["Assinatura", assBanner()]);
  return l;
}
function avisosTec(){
  const l = avisosLista();
  if(l.length < 2 || !VIS27()) return l.map(a => a[1]).join("");
  return `<button class="avcfg" onclick="openAvisos()"><span class="n">${l.length}</span><span class="t"><b>Falta configurar</b><small>${l.map(a => a[0]).join(" · ")}</small></span><span class="v">Ver ›</span></button>`;
}
function openAvisos(){
  const l = avisosLista();
  if(!l.length){ closeSheet(); render(); return; }
  openSheet("Falta configurar", l.map(a => a[1]).join("") + `<div class="actions"><span class="sp"></span><button class="btn" onclick="closeSheet()">Fechar</button></div>`);
}

/* ---------- derivados ---------- */
const cLabel = c => (c.codigo ? c.codigo + " — " : "") + c.nome;
const cName = id => S.condos[id] ? cLabel(S.condos[id]) : "Sem condomínio";
const eqName = id => S.equip[id] ? S.equip[id].nome : "";
const condoOf = x => x.condoId || (S.equip[x.equipId] || {}).condoId || "";
const whereTxt = x => [eqName(x.equipId), x.zona || (S.equip[x.equipId] || {}).local].filter(Boolean).join(" · ");
const nm = id => !id ? "Por atribuir" : ((S.equipa[id] || {}).nome || "Sem nome");
const phoneOf = id => ((S.equipa[id] || {}).telefone || "");
function lastExec(p){ let d = p.ultima || ""; for(const o of Object.values(S.ots)) if(o.planId === p.id && o.estado === "concluida" && (o.concluida||"") > d) d = o.concluida; return d; }
const planNext = p => { const l = lastExec(p); return l ? addDays(l, Number(p.periodo)||30) : (p.inicio || today()); };
function planStatus(p){
  const d = diffDays(planNext(p), today());
  if(d < 0) return ["Atrasada " + (-d) + "d", "b-red", "red", d];
  if(d <= 7) return [d === 0 ? "Hoje" : "Em " + d + "d", "b-amber", "amber", d];
  return ["Em dia", "b-green", "green", d];
}
const perLabel = p => (PERIODOS.find(x=>x[0]==p.periodo)||[0,"A cada "+p.periodo+" dias"])[1];
const openOtForPlan = pid => Object.values(S.ots).find(o => o.planId === pid && ativa(o));
const myOts = () => Object.values(S.ots).filter(o => IS_ADMIN || o.tecnico === ME);
const sortOts = arr => arr.sort((a,b) => {
  const r = {curso:0, aberta:1, concluida:2};
  if(r[a.estado] !== r[b.estado]) return r[a.estado] - r[b.estado];
  if(a.estado === "concluida") return (b.concluida||"").localeCompare(a.concluida||"");
  const pr = {muito:0, alta:1, media:2, baixa:2};
  return (a.data||"9999").localeCompare(b.data||"9999") || (pr[a.prioridade]??1) - (pr[b.prioridade]??1);
});
const otsSorted = () => sortOts(myOts());
const condosSorted = () => Object.values(S.condos).sort((a,b) => (a.codigo||"~").localeCompare(b.codigo||"~", "pt", {numeric:true}) || a.nome.localeCompare(b.nome, "pt"));
const pessoas = () => Object.values(S.equipa).filter(p => !p.oculto || VE_STOCK() || p.id === ME).sort((a,b) => (a.papel === b.papel ? (a.nome||"").localeCompare(b.nome||"", "pt") : a.papel === "tec" ? -1 : 1));
const tecnicos = () => pessoas().filter(p => p.ativo);
const matList = () => Object.values(S.mat).filter(m => m.ativo !== false).sort((a,b) => (a.ordem||0) - (b.ordem||0) || a.nome.localeCompare(b.nome, "pt"));
const partLabel = x => x.n + (x.c ? " (" + x.c + ")" : "");
// Material comprado com fatura (não sai do stock — aviso só para o dono): campos f (true) e fn (nº da fatura)
const fatTag = x => x.f ? `<span class="badge fat"><i class=ico-clip></i>Fatura${x.fn ? " " + esc(x.fn) : ""}${x.fo ? " · " + esc(x.fo) : ""}</span>` : "";
const fatTxt = x => x.f ? " (comprado c/ fatura" + (x.fn ? " nº " + x.fn : "") + ")" : "";
const fatTxtCurto = x => x.f ? " (fatura" + (x.fn ? " nº " + x.fn : "") + ")" : "";
const fatCampos = pre => `<label class="fatchk"><input type="checkbox" id="${pre}_fat" onchange="document.getElementById('${pre}_fatn').style.display=this.checked?'':'none'"> Comprado com fatura${VE_STOCK() ? ` <span style="color:var(--muted);font-size:12.5px">(não sai do stock)</span>` : ""}</label><span id="${pre}_fatn" class="fatn2" style="display:none"><input id="${pre}_fatf" class="fatn" placeholder="Comprado em (fornecedor)" list="dl_mforn"><input id="${pre}_fatnn" class="fatn" placeholder="Nº da fatura (opcional)">${dlForn()}</span>`;
const lerFat = pre => { const c = $("#" + pre + "_fat"); if(!c || !c.checked) return {}; const n = val(pre + "_fatnn"), fo = val(pre + "_fatf"); c.checked = false; const i = $("#" + pre + "_fatn"); if(i) i.style.display = "none"; for(const k of ["_fatnn", "_fatf"]){ const e = $("#" + pre + k); if(e) e.value = ""; } return { f: true, ...(n ? { fn: n } : {}), ...(fo ? { fo } : {}) }; };
// fornecedor de uma linha de material: o da fatura, senão o definido no material
const fornLinha = x => (x && (x.fo || (x.c && (S.mat[x.c] || {}).fornecedor))) || "";
// sugestões de fornecedor (compras anteriores + fichas do material) e de quem levou (equipa + entregas anteriores)
const fornNomes = () => { const m = new Map(); for(const f of [...S.stk.mov.map(x => x.fornecedor), ...Object.values(S.mat).map(x => x.fornecedor)]){ const t = (f || "").trim(); if(t && !m.has(t.toLowerCase())) m.set(t.toLowerCase(), t); } return [...m.values()].sort((a, b) => a.localeCompare(b, "pt")); };
const dlFornMov = () => `<datalist id="dl_forn">${fornNomes().map(f => `<option value="${esc(f)}">`).join("")}</datalist>`;
// quem levou: só os técnicos (os administrativos não); uma pessoa de fora escreve-se pela opção "Pessoa externa"
const quemNomes = () => tecnicos().filter(p => p.papel === "tec").map(p => p.nome).filter(Boolean).sort((a, b) => a.localeCompare(b, "pt"));
const dlQuem = () => `<datalist id="dl_quem">${quemNomes().map(f => `<option value="${esc(f)}">`).join("")}</datalist>`;
const dlForn = () => document.getElementById("dl_mforn") ? "" : `<datalist id="dl_mforn">${[...new Set(Object.values(S.mat).map(m => m.fornecedor).filter(Boolean))].sort().map(f => `<option value="${esc(f)}">`).join("")}</datalist>`;
// Escolha de material sem a lista nativa do Android (que ocupa o ecrã todo):
// um campo que abre por baixo uma lista curta, com procura e por grupos.
const isTouch = () => matchMedia("(pointer: coarse)").matches;
function matPicker(id, onch, comCod, opt = {}){
  const ops = matList().map(m => `<option value="${esc(m.codigo)}"${m.codigo === opt.sel ? " selected" : ""}>${esc(m.nome)}${comCod ? " · " + esc(m.codigo) : ""}</option>`).join("");
  // no iPhone a lista nativa é boa (roda por baixo), por isso fica a normal
  if(isIOS) return `<select id="${id}" class="search" style="margin:8px 0 0" onchange="${onch}"><option value="">— Escolher material —</option>${ops}${opt.semOutro ? "" : `<option value="__outro">Outro material (escrever)…</option>`}</select>`;
  return `<select id="${id}" style="display:none" onchange="${onch}"><option value="">— Escolher material —</option>${ops}${opt.semOutro ? "" : `<option value="__outro">Outro material (escrever)…</option>`}</select>
    <div class="mpk" id="${id}_pk"><button type="button" class="mpk-b" onclick="mpkAbrir('${id}')"><span id="${id}_lbl">${opt.sel && S.mat[opt.sel] ? esc(S.mat[opt.sel].nome) : "— Escolher material —"}</span><span class="mpk-c">▾</span></button>
    <div class="mpk-p" id="${id}_pp" style="display:none" onclick="if(event.target===this)mpkAbrir('${id}')"><div class="mpk-m"><input class="search" id="${id}_q" placeholder="Procurar…" autocomplete="off" oninput="mpkLista('${id}')"><div class="mpk-l" id="${id}_l"></div></div></div></div>`;
}
function mpkAbrir(id){ const p = document.getElementById(id + "_pp"); if(!p) return; const ab = p.style.display === "none"; p.style.display = ab ? "" : "none"; if(ab){ mpkLista(id); const q = document.getElementById(id + "_q"); if(q){ q.value = ""; mpkLista(id); } } }
function mpkLista(id){
  const l = document.getElementById(id + "_l"); if(!l) return; const qq = val(id + "_q");
  const ms = matList().filter(m => !qq || hit(m.nome + " " + m.codigo + " " + (m.grupo || ""), qq));
  const g = {}; for(const m of ms){ const k = m.grupo || "Outros"; (g[k] ||= []).push(m); }
  const cur = (document.getElementById(id) || {}).value || "";
  const op = (v, t, cls) => `<button type="button" class="${cls || ""}${cur === v ? " on" : ""}" onclick="mpkEscolher('${id}','${esc(v)}')"><span class="ck">${cur === v ? "✓" : ""}</span>${t}</button>`;
  l.innerHTML = (qq ? "" : op("", "— Escolher material —")) + Object.entries(g).map(([k, a]) => (Object.keys(g).length > 1 ? `<div class="mpk-g">${esc(k)}</div>` : "") + a.map(m => op(m.codigo, esc(m.nome))).join("")).join("")
    + ((document.getElementById(id) || {}).querySelector && document.getElementById(id).querySelector('option[value="__outro"]') ? op("__outro", "Outro material (escrever)…", "mpk-o") : "");
}
function mpkEscolher(id, v){
  const s = document.getElementById(id); if(!s) return; s.value = v; s.dispatchEvent(new Event("change"));
  const lb = document.getElementById(id + "_lbl"); if(lb) lb.textContent = v === "__outro" ? "Outro material (escrever)…" : (S.mat[v] || {}).nome || "— Escolher material —";
  const p = document.getElementById(id + "_pp"); if(p) p.style.display = "none";
  if(v === "__outro"){ const n = document.getElementById(id === "p_sel" ? "p_nome" : "tw_nome"); if(n){ n.style.display = ""; n.focus(); } }
  else if(id === "mv_art"){ const q = document.getElementById("mv_qtd"); if(q) q.focus(); }
  else { const q = document.getElementById(id === "p_sel" ? "p_qtd" : "tw_qtd"); if(q && !isTouch()) q.focus(); }
}
// quando o estado do formulário é reposto (ou limpo), o rótulo acompanha o valor escondido
function mpkSync(){ for(const id of ["p_sel", "tw_sel", "mv_art"]){ const s = document.getElementById(id), lb = document.getElementById(id + "_lbl"); if(s && lb) lb.textContent = !s.value ? "— Escolher material —" : s.value === "__outro" ? "Outro material (escrever)…" : (S.mat[s.value] || {}).nome || s.value; } }
// há material escrito e ainda não acrescentado? (não mexe nos campos, ao contrário de pendingPart, que limpa a fatura)
function temPendente(){ const sel = document.getElementById("p_sel"); return !!((sel && sel.value && sel.value !== "__outro") || val("p_nome")); }
function pendingPart(){
  const sel = document.getElementById("p_sel"); const qt = parseFloat(val("p_qtd")) || 1;
  if(sel && sel.value && sel.value !== "__outro"){ const m = S.mat[sel.value]; if(m) return {n: m.nome, c: m.codigo, q: qt, ...lerFat("p")}; }
  const n = val("p_nome"); return n ? {n, q: qt, ...lerFat("p")} : null;
}
function clearPart(){ const sel = $("#p_sel"), a = $("#p_nome"), b = $("#p_qtd"); if(sel){ sel.value = ""; setTimeout(mpkSync); } if(a){ a.value = ""; a.style.display = matList().length ? "none" : ""; } if(b) b.value = ""; }
function onPartSel(v){ const a = $("#p_nome"); if(!a) return; a.style.display = v === "__outro" ? "" : "none"; if(v === "__outro") a.focus(); else if(v) { const q = $("#p_qtd"); if(q && !isTouch()) q.focus(); } }
const EUR = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
const eur = v => EUR.format(Number(v) || 0);
const unitPrice = x => (x.p !== undefined && x.p !== "" && x.p !== null) ? Number(x.p) : (x.c && S.precos[x.c] !== undefined ? S.precos[x.c] : null);
// material comprado com fatura própria: não se fatura nem se lança no Gecond (vale 0 nas contas)
const lineTotal = x => { if(x.f) return 0; const u = unitPrice(x); return u === null ? null : u * (Number(x.q) || 0); };
const partsTotal = pc => pc.reduce((t, x) => t + (lineTotal(x) || 0), 0);
const parsePrice = v => { const n = parseFloat(String(v).replace(/\s|€/g, "").replace(",", ".")); return isNaN(n) ? null : Math.round(n * 100) / 100; };
const nDesloc = o => (o.deslocacoes === "" || o.deslocacoes === undefined || o.deslocacoes === null) ? 1 : Number(o.deslocacoes) || 0;
const r2 = v => Math.round(v * 100) / 100;
// Tempo por dias: o.dias = [{d:"AAAA-MM-DD", m:minutos}]. Sem dias, conta como um só dia com o.tempo.
const diasDe = o => Array.isArray(o.dias) && o.dias.length ? o.dias : (Number(o.tempo) ? [{ d: o.concluida || o.data || "", m: Number(o.tempo) }] : []);
const nDias = o => Array.isArray(o.dias) ? new Set(o.dias.filter(x => Number(x.m) > 0).map(x => x.d || "")).size : 0;
// notas por dia (só quando há mais de um dia): "14/12 — verificar infiltração"
const notasDias = o => { const l = Array.isArray(o.dias) ? o.dias.filter(x => (x.n || "").trim()) : []; if(new Set((o.dias || []).map(x => x.d || "")).size < 2) return []; return l.map(x => (x.d ? fmtDate(x.d).slice(0, 5) + " — " : "") + x.n.trim()); };
// "Quarta, 16 de dezembro"
const dataLonga = d => { const x = new Date(d + "T12:00:00"); const t = x.toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" }).replace(/-feira/, ""); return t.charAt(0).toUpperCase() + t.slice(1); };
const tempoTxt = o => fmtTempo(o.tempo) + (nDias(o) > 1 ? ` em ${nDias(o)} dias` : "");
const diasTxt = o => { const l = Array.isArray(o.dias) ? o.dias.filter(x => Number(x.m) > 0) : []; if(!(l.length > 1 || l.some(x => x.i))) return "";
  // vários períodos no mesmo dia ficam juntos: "18/11 09:00–12:00 e 14:00–17:00"
  const g = []; for(const x of l){ const u = g[g.length - 1]; if(u && u.d === (x.d || "")) u.p.push(x); else g.push({ d: x.d || "", p: [x] }); }
  return g.map(z => (z.d ? fmtDate(z.d).slice(0, 5) + " " : "") + z.p.map(x => x.i && x.f ? x.i + "–" + x.f : fmtTempo(x.m)).join(" e ")).join(" · "); };
const smOt = o => !!(S.equipa[o.tecnico] || {}).soRegistaMaterial;
// texto para documentos que saem para fora: só o tempo, nunca o preço/hora
const moTxtFora = o => tempoTxt(o);
const deslTxtFora = v => v.tt ? "incluída" : v.nd + (v.nd === 1 ? " deslocação" : " deslocações");
const moTxt = (o, v) => v.tt ? `${tempoTxt(o)} · ${eur(v.tt.hora1)} 1.ª hora + ${eur(v.tt.hora)}/h seguintes` : `${tempoTxt(o)} × ${eur(S.tarifas.hora)}/h`;
function valores(o){
  if(isExt(o)) return { mat: 0, mo: 0, nd: 0, desl: 0, so: false, ext: true, ex: 0, exTipo: "", total: 0 };
  if(o.jaTratada) return { mat: 0, mo: 0, nd: 0, desl: 0, so: false, ext: false, jt: true, ex: 0, exTipo: "", total: 0 };
  if(o.semCusto === true) return { mat: 0, mo: 0, nd: 0, desl: 0, so: false, ext: false, sc: true, ex: 0, exTipo: "", total: 0 };
  if(rondaLivre(o)) return { mat: 0, mo: 0, nd: 0, desl: 0, so: false, ext: false, rl: true, ex: 0, exTipo: "", total: 0 };   // visita da ronda semanal sem material nem serviço: não se cobra   // acompanhamento de empresa externa: não se cobra   // feita antes da app: não tem valores
  const mat = r2(partsTotal(o.pecas || []));
  const horas = (Number(o.tempo) || 0) / 60;
  const so = o.soMaterial === true || smOt(o);   // técnicos que só registam material: mão de obra vem noutra folha
  const tt = S.tarTec[o.tecnico]; const min = Number(o.tempo) || 0;
  // tarifa própria: 1.ª hora só uma vez por ordem, mesmo com vários dias na mesma folha
  const mo = so ? 0 : tt ? r2(min > 0 ? tt.hora1 + Math.max(0, min - 60) / 60 * tt.hora : 0) : r2(horas * S.tarifas.hora);
  const nd = so || tt ? 0 : nDesloc(o); const desl = r2(nd * S.tarifas.deslocacao);
  const ex = so ? 0 : r2(extraVal(o.extra));
  return { mat, mo, nd, desl, so, ex, exTipo: so ? "" : (o.extra || ""), tt, total: r2(mat + mo + desl + ex) };
}
const fmtTempo = t => `${Math.floor((t||0)/60)} h ${pad((t||0)%60)} min`;
const numOt = o => o && o.numero ? String(o.numero).padStart(4, "0") : "";
const numLabel = o => numOt(o) ? "Nº " + numOt(o) : "Nova";
const canEditOt = o => IS_ADMIN || o.criadoPor === ME;

/* ---------- WhatsApp ---------- */
const APP_URL = location.origin + location.pathname;
// Separa um campo com vários números ("912 345 678 / 934 567 890") em números individuais.
function splitTels(t){
  const out = [];
  for(const part of String(t || "").split(/[\/,;|\n]+|\s+(?:e|ou)\s+/i)){
    let d = part.replace(/[^0-9+]/g, ""); if(!d) continue;
    const plus = d.startsWith("+") ? "+" : ""; d = d.replace(/\+/g, "");
    if(!plus && !d.startsWith("00") && d.length > 9 && d.length % 9 === 0){ for(let i = 0; i < d.length; i += 9) out.push(d.slice(i, i + 9)); }
    else out.push(plus + d);
  }
  return [...new Set(out)].filter(x => x.replace(/\D/g, "").length >= 6);
}
const fmtTel = n => /^\d{9}$/.test(n) ? n.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3") : n;
function waNum(t){ let d = String(t||"").replace(/\D/g, ""); if(d.startsWith("00")) d = d.slice(2); if(d.length === 9) d = "351" + d; return d; }
const waLink = (tel, text) => `https://wa.me/${waNum(tel)}?text=${encodeURIComponent(text)}`;
function waOrdem(o){
  const c = S.condos[condoOf(o)] || {};
  return [`🔧 Nova ordem de trabalho ${numLabel(o)}`, `*${o.titulo}*`, c.nome ? cLabel(c) : "", c.morada || "", whereTxt(o), `Urgência: ${(PRIOR[o.prioridade]||PRIOR.media)[0]} · Prevista: ${fmtDate(o.data)}`, o.descricao ? "\n" + o.descricao : "", `\nAbrir: ${APP_URL}?ordem=${o.id}`].filter(Boolean).join("\n");
}
function waConcl(o){ return [`✅ Ordem ${numLabel(o)} concluída`, `*${o.titulo}*`, cName(condoOf(o)), o.notas ? "\n" + o.notas : "", `\nVer: ${APP_URL}?ordem=${o.id}`].filter(Boolean).join("\n"); }
const waBtn = (tel, text, label) => `<a class="btn wa" href="${esc(waLink(tel, text))}" target="_blank" rel="noopener"><i class=ico-mobile></i>${esc(label)}</a>`;

/* ---------- navegação ---------- */
let tab = "inicio", otFilter = "ativas", condoF = "", techF = "", q = "";
const ICONS = {
  plano:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M7.5 14h3M13.5 14h3M7.5 17.5h3"/></svg>',
  apagar:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  editar:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  inicio:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  ordens:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>',
  prev:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4"/></svg>',
  condos:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M2 21h20M8 8h3M8 12h3M8 16h3"/></svg>',
  stock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/></svg>',
  enc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5h12v11H2zM14 9h4l4 4v3h-8z"/><circle cx="6.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg>',
  folha:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  minhas:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7.5" r="3.5"/><path d="M5 20.5c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg>',
  fat:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 6.5A7 7 0 1 0 17.5 17.5M4 10.5h9M4 13.5h9"/></svg>',
  equipa:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/></svg>'
};
// atalho só para o Daniel: folha de horas do Jorge Meireles
const DANIEL_ID = "62145059-1ea3-4c04-8c37-c1cbee438d08";
// Visual 2027 (modo escuro, avisos do técnico, filtros dos Prédios, topo da ordem): o Daniel e os técnicos a quem ele ligar «Visual novo» (Equipa → pessoa → Acesso; perfis.visual_novo).
const VIS27 = () => ME === DANIEL_ID || (!IS_ADMIN && !!(S.equipa[ME] || {}).visualNovo);
// Visual "Claro Grafite" (30/12/2026): para as mesmas pessoas. Cores e desenho em index.html (html.nv); ecrãs no fim deste ficheiro (nv…).
const NV = () => VIS27();
// ecrã de entrada: antes de entrar não se sabe quem é, por isso fica marcado neste aparelho
const nvEntrada = () => mode !== "ok" && lsGet("nv") === 1;
// Estilo novo (botões e tabelas) para todos desde 14/12/2026; o antigo foi retirado a 16/12/2026
const TEC_NOVO = () => !IS_ADMIN;
const ESTILO_NOVO = () => IS_ADMIN;
function atalhoMeireles(){
  if(ME !== DANIEL_ID || !VE_STOCK()) return "";
  const e = Object.entries(S.equipa || {}).find(([, x]) => /^jorge meireles/i.test((x.nome || "").trim()) && x.ativo !== false);
  return e ? e[0] : "";
}
// administrativo com ordens em aberto atribuídas a si (ex.: Nelson, elevadores): separador próprio para não as procurar no meio das dos técnicos
const minhasAdm = () => IS_ADMIN && Object.values(S.ots || {}).some(o => o.tecnico === ME && ativa(o));
const tabsFor = () => IS_ADMIN
  ? [["inicio","Início"],["ordens","Ordens"],...(minhasAdm() ? [["minhas","As minhas"]] : []),...(PREV_ON() ? [["prev","Preventiva"]] : []),["condos","Condomínios"],...(ENC() ? [["enc","Encomendas"]] : []),...(VE_STOCK() ? [["stock","Stock"]] : []),...(VE_FAT() ? [["fat","Faturação"]] : []),...(VE_PLANO() ? [["plano","Plano"]] : []),["equipa","Equipa"]]
  : [["inicio","Hoje"],["ordens","As minhas"],...(PREV_ON() ? [["prev","Preventiva"]] : []),["condos","Condomínios"]];
function go(t){
  if(nvDoca()) hideSheet();   // a ordem aberta ao lado fecha ao mudar de separador
  if(NV()) czSel = "";
  tab = t; histAcerta(); q = ""; listMax = 50; render(); scroller().scrollTop = 0;
}
function renderNav(){
  const flu = mode === "ok" && NV(); // barra flutuante no telemóvel (visual novo): só ícones, com o nome no separador aberto
  document.documentElement.classList.toggle("nv-flu", flu);
  if(mode !== "ok"){ fluMin(false); $("#nav").innerHTML = ""; return; }
  if(flu && $("#fluB")){ const a = tabsFor().find(([k]) => k === tab); $("#fluB").innerHTML = (a && ICONS[tab]) || FLU_ICO; $("#fluB").setAttribute("aria-label", "Abrir a barra" + (a ? ", está em " + a[1] : "")); }
  const atalho = atalhoMeireles();
  $("#nav").classList.toggle("many", tabsFor().length + (atalho ? 1 : 0) > 5);
  $("#nav").innerHTML = tabsFor().map(([k,l]) => `<button class="${tab===k?"on":""}${k==="enc" && !flu?" so-lado":""}" aria-label="${esc(l)}"${tab===k?' aria-current="page"':""} onclick="go('${k}')">${ICONS[k]}<span class="nl" data-l="${esc(l)}"${NAV_CURTO[l] ? ` data-c="${esc(NAV_CURTO[l])}"` : ""}>${esc(l)}</span></button>`).join("")
    + (atalho ? `<button aria-label="Jorge Meireles" onclick="abrirFolha('${atalho}')">${ICONS.folha}<span class="nl" data-l="Jorge Meireles" data-c="Meireles">Jorge Meireles</span></button>` : "");
  fitNav();
}
/* Barra flutuante: depois de escolher um separador (ou de tocar fora) encolhe para um botão com o ícone do separador aberto */
const FLU_ICO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`;
function fluMin(v){ document.documentElement.classList.toggle("nv-flu-min", v); }
{ const n = document.querySelector("nav"), flu = () => document.documentElement.classList.contains("nv-flu");
  n.addEventListener("click", e => { const b = e.target.closest("button"); if(b && flu()) fluMin(b.id !== "fluB"); });
  document.addEventListener("pointerdown", e => { if(flu() && !n.contains(e.target)) fluMin(true); }, { passive: true }); }
/* Encolhe as letras do menu até todos os nomes caberem (o número de separadores muda de pessoa para pessoa) */
const NAV_CURTO = { "Condomínios": "Prédios", "Faturação": "Fatur." };
function fitNav(){
  const bs = [...document.querySelectorAll("#nav button")]; if(!bs.length) return;
  const ls = bs.map(b => b.querySelector(".nl")).filter(Boolean);
  const set = fs => bs.forEach(b => { b.style.fontSize = fs ? fs + "px" : ""; b.style.letterSpacing = fs ? "-.2px" : ""; });
  set(0); ls.forEach(t => { t.textContent = t.dataset.l || t.textContent; });
  if(matchMedia("(min-width:1100px)").matches || document.documentElement.classList.contains("nv-flu")) return;
  const over = () => ls.some(t => t.scrollWidth > t.clientWidth + 0.5);
  const base = parseFloat(getComputedStyle(bs[0]).fontSize) || 12;
  const shrink = min => { let fs = base; while(over() && fs > min){ fs = Math.round((fs - 0.25) * 100) / 100; set(fs); } };
  shrink(9.5);
  if(over() && ls.some(t => t.dataset.c)){ set(0); ls.forEach(t => { if(t.dataset.c) t.textContent = t.dataset.c; }); shrink(8.5); }
}
{ let tFit = 0; const reFit = () => { clearTimeout(tFit); tFit = setTimeout(fitNav, 80); };
  addEventListener("resize", reFit); addEventListener("orientationchange", reFit);
  try{ document.fonts && document.fonts.ready.then(reFit); }catch(_){} }
/* ---------- meteorologia (IPMA, dados abertos) ---------- */
const WX = { 1:"☀️", 2:"🌤️", 3:"⛅", 4:"☁️", 5:"🌥️", 6:"🌦️", 7:"🌦️", 8:"🌧️", 9:"🌧️", 10:"🌦️", 11:"🌧️", 12:"🌧️", 13:"🌦️", 14:"🌧️", 15:"🌦️", 16:"🌫️", 17:"🌫️", 18:"🌨️", 19:"⛈️", 20:"⛈️", 21:"🌨️", 22:"❄️", 23:"⛈️", 24:"☁️", 25:"🌥️", 26:"🌫️", 27:"☁️", 28:"🌨️", 29:"🌨️", 30:"🌨️" };
let meteo = null, meteoPos = null, meteoNegado = false;
const lsGet = k => { try{ return JSON.parse(localStorage.getItem(k) || "null"); }catch(e){ return null; } };
const lsSet = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} };
// iPhone: as apps do ecrã principal esquecem a autorização ao fim de algum tempo; a meteorologia só usa a localização
// se já estiver autorizada (ou se a pessoa carregar em "Usar a localização"); senão usa a última posição guardada ou Freamunde.
const POS_FREAMUNDE = { lat: 41.29, lon: -8.33 };
async function geoJaAutorizada(){
  try{ if(navigator.permissions && navigator.permissions.query){ const r = await navigator.permissions.query({ name: "geolocation" }); return r.state === "granted"; } }catch(_){}
  return false;
}
async function obterPosicao(pedir){
  if(!navigator.geolocation) return null;
  if(!pedir && !(await geoJaAutorizada())) return { ...(lsGet("meteoUltPos") || POS_FREAMUNDE), ult: true };
  return new Promise(res => {
    navigator.geolocation.getCurrentPosition(
      p => { meteoNegado = false; const pos = { lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 }; lsSet("meteoUltPos", pos); res(pos); },
      e => { meteoNegado = e && e.code === 1; res(lsGet("meteoUltPos") || null); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 30 * 60 * 1000 });
  });
}
async function loadMeteo(force, pedir){
  const c = lsGet("meteo2");
  if(!force && c && Date.now() - c.t < 30 * 60 * 1000){ meteo = c.d; meteoPos = c.pos; renderWho(); return; }
  if(c && !meteo){ meteo = c.d; meteoPos = c.pos; renderWho(); }
  const fixo = lsGet("meteoLocal"); // localidade escolhida à mão neste aparelho
  const pos = fixo ? null : await obterPosicao(pedir); meteoPos = pos || null;
  try{
    const { data, error } = await sb.functions.invoke("meteo", { body: fixo ? { local: fixo.id } : (pos ? { lat: pos.lat, lon: pos.lon } : {}) });
    if(error || !data || data.erro || !data.dias) throw (error || new Error(data && data.erro));
    meteo = data; lsSet("meteo2", { t: Date.now(), d: data, pos: meteoPos });
    renderWho(); if(sheetRefresh && document.getElementById("wxSheet")) sheetRefresh();
    if(tab === "inicio" && mode === "ok" && !$("#scrim").classList.contains("open")){ const y = scroller().scrollTop; render(); scroller().scrollTop = y; }
  }catch(e){ console.warn("meteo", e); }
}
let METEO_LOCS = null;
async function mudarLocalMeteo(){
  const w = document.getElementById("wxLocal"); if(!w) return;
  w.innerHTML = `<div class="muted" style="font-size:13px">A carregar as localidades…</div>`;
  try{
    if(!METEO_LOCS){ const { data, error } = await sb.functions.invoke("meteo", { body: { lista: true } }); if(error || !Array.isArray(data)) throw error || new Error("lista"); METEO_LOCS = data; }
    w.innerHTML = `<label class="f" style="margin:0"><span>Escolha o concelho (ex.: Freamunde → Paços de Ferreira)</span><input id="wx_q" class="search" placeholder="Escreva o nome…" autocomplete="off" oninput="procLocalMeteo(this.value)"></label><div class="cres" id="wx_res"></div>`;
    setTimeout(() => { const i = document.getElementById("wx_q"); if(i) i.focus(); }, 50);
  }catch(e){ w.innerHTML = `<div class="muted" style="font-size:13px">Não foi possível carregar a lista. Tente mais tarde.</div>`; }
}
function procLocalMeteo(v){
  const r = document.getElementById("wx_res"); if(!r || !METEO_LOCS) return; const qq = (v || "").trim();
  if(qq.length < 2){ r.innerHTML = ""; return; }
  const l = METEO_LOCS.filter(x => hit(x.local, qq)).slice(0, 10);
  r.innerHTML = l.length ? l.map(x => `<button type="button" onclick="escolherLocalMeteo('${esc(x.id)}', this.textContent)">${esc(x.local)}</button>`).join("") : `<div class="mais">Nenhuma localidade com esse nome.</div>`;
}
function escolherLocalMeteo(id, nome){ lsSet("meteoLocal", { id, local: nome }); lsSet("meteo2", null); meteo = null; if(sheetRefresh) sheetRefresh(); loadMeteo(true); toast("Meteorologia de " + nome + " neste aparelho."); }
function usarLocalizacaoMeteo(){ lsSet("meteoLocal", null); lsSet("meteo2", null); meteo = null; if(sheetRefresh) sheetRefresh(); loadMeteo(true, true); }
function meteoHoje(){ if(!meteo || !meteo.dias) return null; const t = today(); return meteo.dias.find(d => d.data === t) || meteo.dias[0]; }
function meteoChip(){
  const d = meteoHoje(); if(!d) return "";
  const a = meteo.agora; const tipo = a ? a.tipo : d.tipo; const temp = a ? a.temp : d.tMax; const prob = a ? a.prob : d.prob;
  return `<button class="wx" onclick="openMeteo()" aria-label="Meteorologia" title="${esc(a ? a.desc : d.desc)} · ${esc(meteo.local)}">${WX[tipo] || "🌡️"}<b>${Math.round(temp)}°</b>${prob >= 50 ? `<small>💧${Math.round(prob)}%</small>` : ""}</button>`;
}
const DIAS_SEM = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
function openMeteo(){
  const draw = () => {
    if(!meteo) return `<div id="wxSheet">${emptyBox("A carregar a previsão…")}</div>`;
    const t = today(); const am = addDays(t, 1); const a = meteo.agora;
    const fixo = lsGet("meteoLocal");
    const ondeTxt = fixo ? `<i class=ico-pin></i>Localidade escolhida neste aparelho · <a href="#" onclick="event.preventDefault();usarLocalizacaoMeteo()">usar a localização</a>` : meteoPos && meteoPos.ult ? `<i class=ico-pin></i>Pela última localização guardada${meteo.km != null ? ` (estação a ~${meteo.km} km)` : ""} · <a href="#" onclick="event.preventDefault();usarLocalizacaoMeteo()">atualizar</a>` : meteoPos ? `<i class=ico-pin></i>Pela sua localização${meteo.km != null ? ` (estação de previsão a ~${meteo.km} km)` : ""}` : meteoNegado ? "<i class=ico-pin></i>A localização não está autorizada — a mostrar o Porto. Para usar a sua zona, autorize a localização para esta app nas definições do telemóvel." : "<i class=ico-pin></i>Sem localização — a mostrar o Porto.";
    return `<div id="wxSheet">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:6px"><span style="font-size:44px;line-height:1">${WX[a ? a.tipo : meteoHoje().tipo] || "🌡️"}</span><div><div style="font-size:22px;font-weight:700">${esc(meteo.local)}${a ? ` · ${Math.round(a.temp)}°` : ""}</div><div style="color:var(--muted);font-size:14px">${esc(a ? a.desc : meteoHoje().desc)}${a && a.prob >= 0 ? ` · 💧 ${Math.round(a.prob)}%` : ""}</div></div></div>
      <div style="font-size:13px;color:var(--muted);margin-bottom:10px">${ondeTxt} <button class="btn sm" onclick="loadMeteo(true)" style="margin-left:4px">Atualizar</button> <button class="btn sm" onclick="mudarLocalMeteo()">Mudar localidade</button></div>
      <div id="wxLocal" style="margin-bottom:10px"></div>
      <div class="plist" style="border:1px solid var(--line);border-radius:var(--r);margin:0;background:var(--card)">${meteo.dias.map(d => { const nome = d.data === t ? "Hoje" : d.data === am ? "Amanhã" : DIAS_SEM[new Date(d.data + "T12:00:00").getDay()];
        return `<div class="prow" style="cursor:default"><span style="font-size:28px;line-height:1">${WX[d.tipo] || "🌡️"}</span><span class="pn"><b>${nome}</b> <span style="color:var(--muted);font-size:13px">${fmtDate(d.data).slice(0, 5)}</span><small>${esc(d.desc)}${d.vento ? " · vento " + esc(d.vento) : ""}</small></span><span style="text-align:right;white-space:nowrap"><b>${Math.round(d.tMax)}°</b> <span style="color:var(--muted)">${Math.round(d.tMin)}°</span><br><span style="font-size:13px;color:${d.prob >= 50 ? "var(--blue)" : "var(--muted)"}">💧 ${Math.round(d.prob)}%</span></span></div>`; }).join("")}</div>
      <p style="font-size:12px;color:var(--muted);margin-top:10px">Fonte: ${esc(meteo.fonte || "IPMA")}. A localização serve só para escolher o concelho mais próximo; não fica guardada.${meteo.atualizado ? " Atualizado: " + esc(String(meteo.atualizado).replace("T", " ").slice(0, 16)) + "." : ""}</p></div>`;
  };
  openSheet("Meteorologia", draw(), () => { const b = document.querySelector("#sheet .body"); if(b && document.getElementById("wxSheet")) b.innerHTML = draw(); });
}
// Tira da barra do telemóvel os avisos que já estão lidos (cada aviso tem a etiqueta da ordem ou o nº da notificação).
let avisosTimer = null;
function limparAvisosSistema(){
  if(!("serviceWorker" in navigator)) return;
  clearTimeout(avisosTimer);
  avisosTimer = setTimeout(() => {
    const porLer = new Set(S.notifs.filter(n => !n.lida).map(n => n.ordemId ? String(n.ordemId) : String(n.id)));
    navigator.serviceWorker.getRegistration().then(r => r && r.getNotifications ? r.getNotifications() : []).then(ns => ns.forEach(n => { if(!porLer.has(String(n.tag || ""))) n.close(); })).catch(() => {});
  }, 400);
}
function renderWho(){
  const el = $("#who");
  if(mode !== "ok"){ el.innerHTML = ""; document.title = "Manutenção"; return; }
  const nu = S.notifs.filter(n => !n.lida).length;
  document.title = (nu ? "(" + nu + ") " : "") + "Manutenção";
  try{ if(navigator.setAppBadge) nu ? navigator.setAppBadge(nu) : navigator.clearAppBadge(); }catch(e){}
  // Android: o ponto/número no ícone vem dos avisos que ficaram na barra do telemóvel — quando já está tudo lido, tiram-se de lá
  if(!document.hidden) limparAvisosSistema();
  el.innerHTML = `${meteoChip()}<button class="bell" onclick="openNotifs()" aria-label="Notificações"><i class=ico-bell></i>${nu?`<i>${nu>99?"99+":nu}</i>`:""}</button><span class="who-n" onclick="openPerfil()" style="cursor:pointer"></span><span class="badge ${IS_ADMIN?"b-amber":"b-blue"}" onclick="openPerfil()" style="cursor:pointer"><span class="lg-only">${IS_ADMIN?"Administrativo":"Técnico"}</span><span class="sm-only">${IS_ADMIN?"Admin.":"Técnico"}</span></span><button class="bell" onclick="openPerfil()" aria-label="O meu perfil" title="O meu perfil (palavra-passe e assinatura)"><i class=ico-user></i></button>`;
  el.querySelector(".who-n").textContent = (S.equipa[ME] || {}).nome || "";
}

/* ---------- itens de lista ---------- */
function otRow(o, hideCondo){ return otCard(o, hideCondo); }
// Linha de ordem igual em todo o lado: barra da urgência, nº + título, prédio · técnico, data curta e estado
function otCard(o, semCondo, semTec){
  if(NV()) return nvCard(o, semCondo, semTec);
  const late = ativa(o) && o.data && o.data < today();
  const est = o.estado === "concluida" ? '<span class="badge b-green">Concluída</span>' : o.estado === "curso" ? '<span class="badge b-blue">Em curso</span>' : o.estado === "orcamento" ? '<span class="badge b-amber">Orçamento</span>' : "";
  const cd = S.condos[condoOf(o)] || {}; const pred = [cd.codigo, (cd.nome || "").replace(/^(Edif[ií]cio|Ed\.|Condom[ií]nio|Residencial)\s+/i, "")].filter(Boolean).join(" ");
  const tec = !IS_ADMIN || semTec ? "" : o.tecnico ? nm(o.tecnico) : (gecResp(o) ? "Gecond: " + gecResp(o) : "Por atribuir");
  const sub = [semCondo ? "" : pred, tec].filter(Boolean).map(esc).join(" · ").replace("Por atribuir", '<span class="warnTxt">Por atribuir</span>');
  const bar = o.estado === "concluida" ? "g" : o.prioridade === "muito" ? "r" : o.prioridade === "alta" ? "a" : "";
  const nf = (o.fotos || []).length;
  return `<div class="oc" onclick="openOt('${o.id}')"><span class="ocb ${bar}"></span><div class="oct"><b>${numOt(o) ? `<span class="ocn">${esc(numOt(o))}</span>` : ""}${o.agendaFixa ? "📌 " : ""}${isTrab(o) ? "<i class=ico-wrench></i> " : ""}${esc(o.titulo)}${isExt(o) ? " <i class=ico-lift></i>" : ""}</b>${sub || nf ? `<small>${sub}${nf ? `${sub ? " · " : ""}<i class=ico-camera></i>${nf}` : ""}</small>` : ""}</div><div class="ocd"><span class="${late ? "late" : ""}">${o.estado === "concluida" ? fmtCurta(o.concluida) : fmtCurta(o.data)}</span>${est}</div></div>`;
}
// lista de ordens; com grupos=true separa por tipo (iluminação, infiltrações…)
function otCards(lista, op = {}){
  if(!lista.length) return "";
  if(!op.grupos) return `<div class="ocl">${lista.map(o => otCard(o, op.semCondo, op.semTec)).join("")}</div>`;
  const gs = {}; for(const o of lista){ const k = grupoOc(o); (gs[k] ||= []).push(o); }
  const ks = op.ordem || Object.keys(gs).sort((a, b) => (a === "Outros") - (b === "Outros") || gs[b].length - gs[a].length);
  if(ks.length < 2) return `<div class="ocl">${lista.map(o => otCard(o, op.semCondo, op.semTec)).join("")}</div>`;
  return `<div class="ocl">${ks.filter(k => gs[k]).map(k => `<div class="ocg"><i class="ico-${ICO_TIPO[k] || "wrench"}"></i>${esc(k)} <span>${(op.total || gs)[k].length}</span></div>` + gs[k].map(o => otCard(o, op.semCondo, op.semTec)).join("")).join("")}</div>`;
}
let grpOpen = new Set(), listMax = 50;
let TILE_MODE = false; const TILES = {};
function grpBlock(key, label, sub, items, extra){
  if(TILE_MODE){ TILES[key] = { label, sub, ids: items.map(o => o.id), extra: extra || "" };
    return `<button class="mvb tile" onclick="openTile('${esc(key).replace(/'/g, "\\'")}')"><span><b>${label} <span class="badge">${items.length}</span></b>${sub ? `<small>${sub}</small>` : ""}</span></button>`; }
  const aberto = grpOpen.has(key);
  return `<details class="pgrp" ${aberto ? "open" : ""} ontoggle="grpToggle('${esc(key)}', this.open)"><summary><span class="pg-t">${label}</span><span class="badge">${items.length}</span>${sub ? `<span class="pg-s">${sub}</span>` : ""}</summary>${aberto ? `${extra || ""}<div class="ocl">${items.map(o => otRow(o)).join("")}</div>` : ""}</details>`;
}
function grpToggle(k, open){ if(open){ if(!grpOpen.has(k)){ grpOpen.add(k); const y = scroller().scrollTop; render(); scroller().scrollTop = y; } } else { grpOpen.delete(k); } }
async function assignMany(key, tec){
  if(!tec) return;
  const ids = (window.__grp || {})[key] || [];
  for(const id of ids){ const o = S.ots[id]; if(o && !o.tecnico) updOt(id, {tecnico: tec, atribuida: today(), atribuidaEm: nowIso(), atribuidoPor: ME}); }
  toast(ids.length + " ordens atribuídas a " + nm(tec) + "."); render();
}
function otItem(o, hideCondo){ return otCard(o, hideCondo); }
function planItem(p, hideCondo){
  const st = planStatus(p); const open = openOtForPlan(p.id);
  const sub = [hideCondo ? "" : cName(condoOf(p)), whereTxt(p), perLabel(p)].filter(Boolean).join(" · ");
  return `<div class="item" onclick="openPlan('${p.id}')"><div class="bar ${st[2]}"></div>
    <div class="main"><div class="t">${esc(p.titulo)}</div><div class="s">${esc(sub)}</div>
    <div class="s">Próxima: <span class="mono">${fmtDate(planNext(p))}</span>${p.tecnico?" · <i class=ico-worker></i>"+esc(nm(p.tecnico)):""}${open?" · ordem já criada":""}</div></div>
    <div class="r"><span class="badge ${st[1]}">${st[0]}</span></div></div>`;
}
const emptyBox = (msg, btn) => `<div class="empty">${msg}${btn?`<br>${btn}`:""}</div>`;
function procCondoF(v){
  const res = document.getElementById("cf_res"); if(!res) return; const qq = (v || "").trim();
  if(!qq){ res.innerHTML = ""; return; }
  const found = procCondos(qq);
  res.innerHTML = found.length ? found.slice(0, 12).map(c => `<button type="button" onmousedown="event.preventDefault()" onclick="condoF='${c.id}';render()"><b class="mono">${esc(c.codigo || "")}</b> ${esc(c.nome)}<small>${esc(c.morada || "")}</small></button>`).join("") + (found.length > 12 ? `<div class="mais">e mais ${found.length - 12} — escreva mais letras</div>` : "") : `<div class="mais">Nenhum condomínio encontrado.</div>`;
}
const statCard = (n, label, onclick, warn) => `<div class="stat ${warn&&n?"warn":""}" onclick="${onclick}"><b>${n}</b><span>${label}</span></div>`;

/* ---------- vistas ---------- */
function viewEstado(){
  if(mode === "config") return `<div class="panel" style="margin-top:20px"><b>Falta configurar</b><p style="color:var(--muted);font-size:14px">Preencha o ficheiro <code>config.js</code> com o endereço e a chave do seu projeto Supabase (ver GUIA.md, passo 4).</p></div>`;
  if(mode === "loading") return `<div class="empty">A carregar…</div>`;
  if(mode === "error") return `<div class="panel" style="margin-top:20px"><b>Não foi possível carregar os dados</b><p style="color:var(--muted);font-size:14px">Verifique a ligação à internet. Se o problema continuar, o projeto Supabase pode estar em pausa (acontece após 7 dias sem uso) — o responsável pode reativá-lo no painel do Supabase.</p><button class="btn" onclick="location.reload()">Tentar de novo</button> <button class="btn" onclick="logout()">Sair</button></div>`;
  if(mode === "noprofile") return `<div class="panel" style="margin-top:20px"><b>Conta sem perfil</b><p style="color:var(--muted);font-size:14px">Esta conta ainda não tem perfil na aplicação. Peça ao escritório para verificar.</p><button class="btn" onclick="logout()">Sair</button></div>`;
  if(mode === "inactive") return `<div class="panel" style="margin-top:20px"><b>Conta desativada</b><p style="color:var(--muted);font-size:14px">Fale com o escritório.</p><button class="btn" onclick="logout()">Sair</button></div>`;
  return "";
}

// ordens agrupadas por tipo (videoporteiros, iluminação, infiltrações…), o tipo com mais ordens primeiro
const ICO_TIPO = { "Infiltrações e águas": "drop", "Videoporteiros, campainhas e portas": "bell", "Portões e garagem": "gate", "Iluminação": "bulb", "Eletricidade": "bolt", "Placas e sinalização": "signp", "Elevadores": "lift", "Ventilação e exaustão": "fan", "Outros": "wrench" };
function porTipo(lista, pref){
  const g = new Set(lista.map(grupoOc));
  if(g.size === 1 && g.has("Outros")) return `<div class="list">${lista.map(o => otItem(o)).join("")}</div>`;
  return blocosTipo(lista, pref || "tph");
}
// lista de um técnico (escritório): agrupada por tipo, cada grupo com as suas linhas
// grupos por tipo que abrem e fecham (como os outros grupos do Painel)
function blocosTipo(lista, pref){
  const t = today(); const g = {}; for(const o of lista){ const k = grupoOc(o); (g[k] ||= []).push(o); }
  const ks = Object.keys(g).sort((a, b) => (a === "Outros") - (b === "Outros") || g[b].length - g[a].length);
  return ks.map(k => { const os = g[k]; const atr = os.filter(o => ativa(o) && o.data && o.data < t).length; const urg = os.filter(o => ativa(o) && isUrg(o)).length;
    return grpBlock(pref + ":" + k, `<i class="ico-${ICO_TIPO[k] || "wrench"}"></i>${esc(k)}`, [urg ? `<span class="warnTxt">${urg} urgente${urg === 1 ? "" : "s"}</span>` : "", atr ? `<span class="warnTxt">${atr} em atraso</span>` : ""].filter(Boolean).join(" · "), os); }).join("");
}
function openTile(key){
  const t = TILES[key]; if(!t) return;
  const items = t.ids.map(id => S.ots[id]).filter(Boolean);
  openSheet(`${t.label} <span class="mono" style="font-weight:500;color:var(--muted)">${items.length}</span>`, `${t.sub ? `<div style="font-size:13px;color:var(--muted);margin-bottom:6px">${t.sub}</div>` : ""}${t.extra}${items.length ? `<div class="ocl">${items.map(o => otRow(o)).join("")}</div>` : emptyBox("Nada aqui.")}`, () => openTile(key));
}
function tabTipo(lista, vazio){
  if(!lista.length) return `<div class="list">${emptyBox(vazio)}</div>`;
  return otCards(lista, { grupos: true, semTec: true });
}
// Painel do escritório (v262): números em cima, ações em ícones, "Precisa de si" em lista e técnicos numa só lista
function viewInicioAdm(){
  const t = today(); const ots = Object.values(S.ots);
  const porAtribuir = sortOts(ots.filter(o => ativa(o) && !o.tecnico));
  const tecs = tecnicos().filter(x => x.papel === "tec");
  const reg = (key, label, sub, items, extra) => { TILES[key] = { label, sub, ids: items.map(o => o.id), extra: extra || "" }; return key; };
  const linha = (ic, cor, tit, sub, n, ncor, onc) => `<button class="pf-row" onclick="${onc}"><span class="ic ${cor}"><i class=${ic}></i></span><span class=t><b>${tit}</b>${sub ? `<span>${sub}</span>` : ""}</span>${n !== "" ? `<span class="cnt ${ncor}">${n}</span>` : ""}<span class=chev>›</span></button>`;
  const L = [];
  if(porAtribuir.length){
    const g = {}; for(const o of porAtribuir){ const k = isExt(o) ? "Elevadores / empresa externa" : (gecResp(o) || "Sem indicação"); (g[k] ||= []).push(o); }
    window.__grp = {};
    for(const [k, os] of Object.entries(g).sort((a, b) => b[1].length - a[1].length)){
      const key = "pa:" + k; window.__grp[key] = os.map(o => o.id);
      const urg = os.filter(o => isUrg(o)).length; const velhas = os.filter(o => o.data && diffDays(t, o.data) > 30).length;
      const sub = [urg ? `<span class="warnTxt">${urg} urgente${urg === 1 ? "" : "s"}</span>` : "", velhas ? `${velhas} com mais de 30 dias` : ""].filter(Boolean).join(" · ");
      reg(key, "Por atribuir · " + esc(k), sub, os, `${Object.keys(S.zonas || {}).length ? `<div class="actions" style="margin:0 0 8px"><span class="sp"></span><button class="btn sm" onclick="atribuirPorZona();closeSheet()"><i class=ico-worker></i>Atribuir ao responsável de cada zona</button></div>` : ""}<div class="actions" style="margin:6px 0;flex-wrap:nowrap"><span style="font-size:13px;color:var(--muted);white-space:nowrap">Atribuir todas a</span><select onchange="assignMany('${esc(key)}', this.value)" style="flex:1;min-width:0;border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--kb-ffffff,#fff)">${techOptions("")}</select></div>`);
      L.push(linha("ico-alert", "c-red", "Por atribuir" + (Object.keys(g).length > 1 || k !== "Sem indicação" ? ` <span style="font-weight:400;color:var(--muted)">· ${esc(k)}</span>` : ""), sub || "toque para atribuir", os.length, "r", `openTile('${esc(key).replace(/'/g, "\\'")}')`));
    }
  }
  { const ao = ots.filter(o => o.estado === "orcamento").sort((a, b) => (a.criada || "").localeCompare(b.criada || ""));
    if(ao.length){ const velhos = ao.filter(o => o.criada && diffDays(t, o.criada) > 30).length; const d = ao[0].criada ? diffDays(t, ao[0].criada) : 0;
      const sub = velhos ? `<span style="color:var(--amber);font-weight:600">${velhos} há mais de 30 dias</span>` : d > 1 ? `o mais antigo há ${d} dias` : "";
      reg("orc:todos", "Orçamentos por aprovar", sub, ao); L.push(linha("ico-clip", "c-amber", "Orçamentos por aprovar", sub, ao.length, "a", "openTile('orc:todos')")); } }
  { const desde = addDays(t, -7); const tr = ots.filter(o => isTrab(o) && !o.jaTratada && o.estado === "concluida" && (o.concluida || "") >= desde).sort((a,b) => (b.concluida||"").localeCompare(a.concluida||""));
    if(tr.length){ reg("tr:7d", "Trabalhos registados pelos técnicos", "últimos 7 dias · entram no resumo da semana", tr, `<div class="actions" style="margin:6px 0"><span class="sp"></span><button class="btn sm" onclick="otOrig='trab';otFilter='concluida';closeSheet();go('ordens')">Ver todos</button><button class="btn sm" onclick="openBatchPrint()"><i class=ico-print></i>Imprimir semana</button></div>`);
      L.push(linha("ico-wrench", "c-blue", "Trabalhos dos técnicos", `${tr.length} para o resumo da semana`, tr.length, "b", "openTile('tr:7d')")); } }
  { const desde = addDays(t, -7); const fe = ots.filter(o => o.estado === "concluida" && !o.jaTratada && !isTrab(o) && !isEntrega(o) && (o.concluida || "") >= desde).sort((a,b) => (b.concluida||"").localeCompare(a.concluida||""));
    if(fe.length){ const g = {}; for(const o of fe){ const k = isExt(o) ? "Empresa externa" : o.tecnico ? nm(o.tecnico).split(" ")[0] : "Sem técnico"; g[k] = (g[k] || 0) + 1; }
      const sub = Object.entries(g).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} ${n}`).join(" · "); const hoje = fe.filter(o => o.concluida === t).length;
      reg("fe:7d", "Fechadas nos últimos 7 dias", sub, fe); L.push(linha("ico-check", "c-green", "Fechadas nos últimos 7 dias", (hoje ? `${hoje} hoje · ` : "") + sub, fe.length, "g", "openTile('fe:7d')")); } }
  if(VE_STOCK()){ const rt = pessoas().filter(x => rondaLista(x.id).length); if(rt.length){ const seg = semanaDe(t); const fe = rt.reduce((a, x) => { const v = rondaVisitas(x.id, seg); return a + rondaLista(x.id).filter(c => v[c] && v[c].estado === "concluida").length; }, 0), tot = rt.reduce((a, x) => a + rondaLista(x.id).length, 0);
    L.push(linha("ico-clip", "c-green", "Ronda semanal", `${fe} de ${tot} prédios esta semana · imprimir folhas`, "", "", "openRondas()")); } }
  if(VE_STOCK()) L.push(linha("ico-cal", "c-blue", "Painel do mês", "abertas, fechadas, tempo até fechar, prédios · só você vê", "", "", "go('painel')"));
  if(VE_STOCK()){ const desde = addDays(t, -30); const jt = ots.filter(o => o.estado === "concluida" && o.jaTratada && (S.equipa[o.concluidoPor] || {}).papel === "tec" && (o.concluida || "") >= desde).sort((a,b) => (b.concluida||"").localeCompare(a.concluida||""));
    if(jt.length){ reg("jt:30d", "Fechadas pelos técnicos como já feitas", "últimos 30 dias · só você vê", jt); L.push(linha("ico-lock", "c-grey", "Fechadas como já feitas", "pelos técnicos · últimos 30 dias · só você vê", jt.length, "", "openTile('jt:30d')")); } }
  const tl = tecs.map(x => {
    const mine = ots.filter(o => o.tecnico === x.id); const pend = mine.filter(o => ativa(o)); const lt = pend.filter(o => o.data && o.data < t).length; const curso = mine.filter(o => o.estado === "curso").length;
    const ini = String(x.nome || "?").trim().split(/\s+/); const iniciais = ((ini[0] || "?")[0] + (ini.length > 1 ? ini[ini.length - 1][0] : "")).toUpperCase();
    return `<div class="pf-row" style="cursor:pointer" onclick="techF='${x.id}';otFilter='ativas';go('ordens')"><span class="av">${esc(iniciais)}</span><span class=t><b>${esc(x.nome)}</b><span>${pend.length} pendente${pend.length === 1 ? "" : "s"} · ${curso} em curso</span></span>${lt ? `<span class="cnt r" onclick="event.stopPropagation();techF='${x.id}';otFilter='atraso';go('ordens')">${lt} em atraso</span>` : `<span class="cnt g">em dia</span>`}${pend.length ? `<button class="prt" title="Imprimir as ocorrências em aberto" onclick="event.stopPropagation();openPendPrint('${esc(x.nome).replace(/'/g, "\\'")}')"><i class=ico-print></i></button>` : ""}</div>`; }).join("");
  if(NV()) return nvInicio({ t, ots, porAtribuir, tecs, tl, L, linha });
  return `<div class="pnov"><h2>Painel <span class="hoje-data"><i class=ico-cal></i>${dataLonga(t)}</span></h2>${avisosEquipa()}${installBanner()}${pushBanner()}${copiaBanner()}${smsAviso()}${folhaOcBanner()}${meteoAviso()}
  <div class="kpi3"><button class="${porAtribuir.length ? "w" : ""}" onclick="techF='-';otFilter='ativas';otOrig='';go('ordens')"><b>${porAtribuir.length}</b><span>Por atribuir</span></button><button onclick="techF='';otFilter='aberta';otOrig='';go('ordens')"><b>${ots.filter(o=>o.estado==="aberta").length}</b><span>Abertas</span></button><button onclick="techF='';otFilter='curso';otOrig='';go('ordens')"><b>${ots.filter(o=>o.estado==="curso").length}</b><span>Em curso</span></button></div>
  <button class="btn pri bigbtn inbig" onclick="editOt()">+ Nova ocorrência</button>
  <div class="ics4"><button class="nova" onclick="editOt()"><b>+</b>Nova ocorrência</button><button onclick="openResumos()"><i class=ico-clip></i>Resumos</button><button onclick="openSaidaDireta()"><i class=ico-box></i>Entrega de material</button><button onclick="openBatchPrint()"><i class=ico-print></i>Relatórios da semana</button><button onclick="openPendPrint()"><i class=ico-print></i>Em aberto por técnico</button></div>
  <div class="pdash"><div>${L.length ? `<h3>Precisa de si</h3><div class="pf-list">${L.join("")}</div>` : ""}${visitasAdmBloco()}</div>
  <div><h3>Técnicos</h3>${tecs.length ? `<div class="pf-list">${tl}</div>` : emptyBox("Ainda não há técnicos. Crie as contas no separador <b>Equipa</b>.", `<button class="btn pri" onclick="go('equipa')">Ir para Equipa</button>`)}</div></div></div>`;
}
const openPrintMenu = () => openPendPrint();
function viewInicio(){
  if(IS_ADMIN) return viewInicioAdm();
  if(ESTILO_NOVO() && !TILE_MODE){
    TILE_MODE = true; let h; try{ h = viewInicio(); } finally { TILE_MODE = false; }
    h = h.replace(/(<button class="mvb tile"[\s\S]*?<\/button>\s*)+/g, m => `<div class="mvg">${m}</div>`);
    // Resumos e Entrega de material passam para a fila de ações
    h = h.replace(/<button class="btn sm" onclick="openResumos\(\)">[\s\S]*?<\/button><button class="btn sm" onclick="openSaidaDireta\(\)">[\s\S]*?<\/button>/, "")
         .replace('<button class="btn" onclick="openBatchPrint()">', '<button class="btn" onclick="openResumos()"><i class=ico-clip></i>Resumos</button><button class="btn" onclick="openSaidaDireta()"><i class=ico-box></i>Entrega de material</button><button class="btn" onclick="openBatchPrint()">');
    // secções lado a lado, para caber tudo num ecrã
    const i = h.indexOf("<h3");
    if(i >= 0){ const partes = h.slice(i).split(/(?=<h3)/); h = h.slice(0, i) + `<div class="pgrid">${partes.map(x => `<section class="psec">${x}</section>`).join("")}</div>`; }
    return `<div class="pnov">${h}</div>`;
  }
  const t = today();
  if(NV()) return nvTecInicio();
  if(TEC_NOVO()){
    const mine = otsSorted();
    const hoje = mine.filter(o => ativa(o) && (!o.data || o.data <= t));
    const prox = mine.filter(o => ativa(o) && o.data && o.data > t);
    const mes = mine.filter(o => o.estado === "concluida" && (o.concluida||"").slice(0,7) === t.slice(0,7)).length;
    const first = ((S.equipa[ME]||{}).nome||"").split(" ")[0];
    const md = meuDiaBloco();
    return `<div class="pnov tecn"><h2>Olá${first?", "+esc(first):""} <span class="hoje-data"><i class=ico-cal></i>${dataLonga(t)}</span></h2>${avisosEquipa()}${meteoAviso()}${avisosTec()}
    <button class="btn pri tbig" onclick="openTrabalho()">+ Registar trabalho</button>
    <div class="stats">
      ${statCard(hoje.length, "Hoje / em atraso", "otFilter='hoje';go('ordens')", true)}
      ${statCard(mine.filter(o=>o.estado==="curso").length, "Em curso", "otFilter='curso';go('ordens')")}
      ${statCard(prox.length, "Próximos dias", "otFilter='proximas';go('ordens')")}
      ${statCard(mes, "Feitas este mês", "otFilter='concluida';go('ordens')")}
    </div>
    ${visitaBloco()}${rondaBloco()}${md}${folhaBloco()}
    <section class="psec"><h3>Atalhos</h3><div class="mvg"><button class="mvb tile" onclick="openMinhaReq()"><i class="ico-clip"></i><span><b>Requisição</b><small>material da semana</small></span></button></div></section>
    ${md && hoje.length ? `<details class="osec"><summary><span class="ic c-grey"><i class=ico-clip></i></span><span class=t><b>Todas as ordens de hoje e em atraso</b><small>${hoje.length} · as mesmas do plano e as que não estão no plano</small></span></summary><div class="in">${tabTipo(hoje, "")}</div></details>` : `<h3>Para hoje e em atraso</h3>${tabTipo(hoje, "Não tem ordens para hoje.")}`}
    ${prox.length ? `<h3>Próximas</h3>${tabTipo(prox.slice(0, 30), "")}` : ""}</div>`;
  }
  if(!IS_ADMIN){
    const mine = otsSorted();
    const hoje = mine.filter(o => ativa(o) && (!o.data || o.data <= t));
    const prox = mine.filter(o => ativa(o) && o.data && o.data > t);
    const mes = mine.filter(o => o.estado === "concluida" && (o.concluida||"").slice(0,7) === t.slice(0,7)).length;
    const first = ((S.equipa[ME]||{}).nome||"").split(" ")[0];
    return `<h2>Olá${first?", "+esc(first):""} <span class="hoje-data"><i class=ico-cal></i>${dataLonga(t)}</span></h2>${avisosEquipa()}${meteoAviso()}${avisosTec()}
    ${visitaBloco()}
    ${rondaBloco()}
    ${meuDiaBloco()}
    ${folhaBloco()}
    <div class="stats">
      ${statCard(hoje.length, "Para hoje / em atraso", "otFilter='ativas';go('ordens')", true)}
      ${statCard(mine.filter(o=>o.estado==="curso").length, "Em curso", "otFilter='curso';go('ordens')")}
      ${statCard(prox.length, "Próximos dias", "otFilter='ativas';go('ordens')")}
      ${statCard(mes, "Concluídas este mês", "otFilter='concluida';go('ordens')")}
    </div>
    <h3>Para hoje e em atraso</h3>
    ${hoje.length ? porTipo(hoje, "tph:hoje") : `<div class="list">${emptyBox("Não tem ordens para hoje.")}</div>`}
    ${prox.length?`<h3>Próximas</h3>${porTipo(prox.slice(0,20), "tph:prox")}`:""}
    <div class="actions" style="margin-top:18px;flex-wrap:wrap"><button class="btn dark" onclick="openTrabalho()">+ Novo trabalho</button><button class="btn" onclick="openMinhaReq()"><i class=ico-clip></i>A minha requisição de material</button></div>
    <p style="font-size:13px;color:var(--muted);margin-top:6px">Fez um trabalho num prédio? Registe-o aqui com o material, as horas e as fotos.</p>`;
  }
  const ots = Object.values(S.ots);
  const porAtribuir = sortOts(ots.filter(o => ativa(o) && !o.tecnico));
  const plans = Object.values(S.plans);
  const atrasadas = plans.filter(p => planStatus(p)[3] < 0).length;
  const late = sortOts(ots.filter(o => ativa(o) && o.tecnico && o.data && o.data < t));
  const due = !PREV_ON() ? [] : plans.filter(p => planStatus(p)[3] <= 7 && !openOtForPlan(p.id)).sort((a,b) => planNext(a).localeCompare(planNext(b)));
  const tecs = tecnicos().filter(x => x.papel === "tec");
  return `<h2>Painel <span style="display:flex;gap:8px;align-items:center"><button class="btn sm" onclick="openResumos()"><i class=ico-clip></i>Resumos</button><button class="btn sm" onclick="openSaidaDireta()"><i class=ico-box></i>Entrega de material</button><span class="hoje-data"><i class=ico-cal></i>${dataLonga(t)}</span></span></h2>${installBanner()}${pushBanner()}${copiaBanner()}${smsAviso()}${folhaOcBanner()}${meteoAviso()}
  <div class="actions" style="margin:4px 0 14px"><button class="btn dark" onclick="editOt()">+ Nova ocorrência</button><button class="btn" onclick="openBatchPrint()"><i class=ico-print></i>Imprimir relatórios da semana</button><button class="btn" onclick="openPendPrint()"><i class=ico-print></i>Imprimir em aberto por técnico</button></div>
  <div class="stats">
    ${statCard(porAtribuir.length, "Por atribuir", "techF='-';otFilter='ativas';go('ordens')", true)}
    ${statCard(ots.filter(o=>o.estado==="aberta").length, "Ordens abertas", "techF='';otFilter='aberta';go('ordens')")}
    ${statCard(ots.filter(o=>o.estado==="curso").length, "Em curso", "techF='';otFilter='curso';go('ordens')")}
    ${PREV_ON() ? statCard(atrasadas, "Preventivas em atraso", "go('prev')", true) : ""}
  </div>
  ${(() => { const desde = addDays(t, -7); const tr = Object.values(S.ots).filter(o => isTrab(o) && !o.jaTratada && o.estado === "concluida" && (o.concluida || "") >= desde).sort((a,b) => (b.concluida||"").localeCompare(a.concluida||""));
    if(!tr.length) return ""; window.__grp = window.__grp || {};
    return `<h3><i class=ico-wrench></i>Trabalhos registados pelos técnicos <span style="font-weight:400;text-transform:none;letter-spacing:0">— últimos 7 dias</span></h3>` + grpBlock("tr:7d", "Concluídos", `${tr.length} para imprimir no resumo da semana`, tr, `<div class="actions" style="margin:6px 0"><span class="sp"></span><button class="btn sm" onclick="otOrig='trab';otFilter='concluida';go('ordens')">Ver todos</button><button class="btn sm" onclick="openBatchPrint()"><i class=ico-print></i>Imprimir semana</button></div>`); })()}
  ${(() => { const ao = Object.values(S.ots).filter(o => o.estado === "orcamento").sort((a, b) => (a.criada || "").localeCompare(b.criada || ""));
    if(!ao.length) return ""; const velhos = ao.filter(o => o.criada && diffDays(t, o.criada) > 30).length;
    return `<h3><i class=ico-clip></i>A aguardar aprovação de orçamento</h3>` + grpBlock("orc:todos", `${ao.length} ${ao.length === 1 ? "orçamento" : "orçamentos"} por aprovar`, velhos ? `<span style="color:var(--amber);font-weight:600">${velhos} há mais de 30 dias</span>` : "", ao); })()}
  ${(() => { const desde = addDays(t, -7); const fe = Object.values(S.ots).filter(o => o.estado === "concluida" && !o.jaTratada && !isTrab(o) && !isEntrega(o) && (o.concluida || "") >= desde).sort((a,b) => (b.concluida||"").localeCompare(a.concluida||""));
    if(!fe.length) return ""; const g = {}; for(const o of fe){ const k = isExt(o) ? "Elevadores / empresa externa" : o.tecnico ? nm(o.tecnico) : "Sem técnico"; (g[k] ||= []).push(o); }
    return `<h3><i class=ico-check></i>Ocorrências fechadas <span style="font-weight:400;text-transform:none;letter-spacing:0">— últimos 7 dias</span></h3>` + Object.entries(g).sort((a,b) => b[1].length - a[1].length).map(([k, os]) => {
      const hoje = os.filter(o => o.concluida === t).length;
      return grpBlock("fe:" + k, esc(k), [`${os.length} fechada${os.length === 1 ? "" : "s"}`, hoje ? `${hoje} hoje` : ""].filter(Boolean).join(" · "), os);
    }).join(""); })()}
  ${visitasAdmBloco()}
  ${VE_STOCK() ? (() => { const desde = addDays(t, -30); const jt = Object.values(S.ots).filter(o => o.estado === "concluida" && o.jaTratada && (S.equipa[o.concluidoPor] || {}).papel === "tec" && (o.concluida || "") >= desde).sort((a,b) => (b.concluida||"").localeCompare(a.concluida||""));
    if(!jt.length) return ""; const g = {}; for(const o of jt) (g[nm(o.concluidoPor)] ||= []).push(o);
    return `<h3><i class=ico-check></i>Fechadas pelos técnicos como já feitas <span style="font-weight:400;text-transform:none;letter-spacing:0">— últimos 30 dias (só você vê)</span></h3>` + Object.entries(g).sort((a,b) => b[1].length - a[1].length).map(([k, os]) => grpBlock("jt:" + k, esc(k), `${os.length} fechada${os.length === 1 ? "" : "s"} como já feita${os.length === 1 ? "" : "s"}`, os)).join(""); })() : ""}
  ${porAtribuir.length ? (() => { const g = {}; for(const o of porAtribuir){ const k = isExt(o) ? "Elevadores / empresa externa" : (gecResp(o) || "Sem indicação"); (g[k] ||= []).push(o); }
    window.__grp = {};
    return `<h3>Por atribuir <span style="font-weight:400;text-transform:none;letter-spacing:0">— por responsável indicado no Gecond</span></h3>` + (Object.keys(S.zonas || {}).length ? `<div class="actions" style="margin:-4px 0 8px"><span class="sp"></span><button class="btn sm" onclick="atribuirPorZona()"><i class=ico-worker></i>Atribuir ao responsável de cada zona</button></div>` : "") + Object.entries(g).sort((a,b) => b[1].length - a[1].length).map(([k, os]) => { const key = "pa:" + k; window.__grp[key] = os.map(o => o.id);
      const urg = os.filter(o => isUrg(o)).length; const velhas = os.filter(o => o.data && diffDays(t, o.data) > 30).length;
      return grpBlock(key, esc(k), [urg ? `<span class="warnTxt">${urg} urgente${urg===1?"":"s"}</span>` : "", velhas ? `${velhas} com mais de 30 dias` : ""].filter(Boolean).join(" · "), os,
        `<div class="actions" style="margin:6px 0;flex-wrap:nowrap"><span style="font-size:13px;color:var(--muted);white-space:nowrap">Atribuir todas a</span><select onchange="assignMany('${esc(key)}', this.value)" style="flex:1;min-width:0;border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--kb-ffffff,#fff)">${techOptions("")}</select></div>`); }).join(""); })() : ""}
  <h3>Técnicos</h3>
  ${tecs.length && TILE_MODE ? `<div class="mvg">${tecs.map(x => {
      const mine = ots.filter(o => o.tecnico === x.id); const pend = mine.filter(o => ativa(o)); const lt = pend.filter(o => o.data && o.data < t).length; const curso = mine.filter(o => o.estado === "curso").length;
      return `<div class="mvb tile" style="position:relative" onclick="techF='${x.id}';otFilter='ativas';go('ordens')"><span style="flex:1;min-width:0;padding-right:22px"><b>${esc(x.nome)}</b><small>${pend.length} pendente${pend.length===1?"":"s"} · ${curso} em curso</small>${lt ? `<small class="mvneg">${lt} em atraso</small>` : `<small style="color:var(--green)">em dia</small>`}</span>${pend.length ? `<button class="mvx" style="position:absolute;top:8px;right:6px" title="Imprimir as ocorrências em aberto" onclick="event.stopPropagation();openPendPrint('${esc(x.nome).replace(/'/g, "\\'")}')"><i class=ico-print></i></button>` : ""}</div>`; }).join("")}</div>`
  : tecs.length ? `<div class="list">${tecs.map(x => {
      const mine = ots.filter(o => o.tecnico === x.id);
      const pend = mine.filter(o => ativa(o)); const lt = pend.filter(o => o.data && o.data < t).length;
      const curso = mine.filter(o => o.estado === "curso").length;
      return `<div class="item" onclick="techF='${x.id}';otFilter='ativas';go('ordens')"><div class="bar ${lt?"red":pend.length?"amber":"green"}"></div><div class="main"><div class="t">${esc(x.nome)}</div><div class="s">${pend.length} pendente${pend.length===1?"":"s"} · ${curso} em curso</div></div><div class="r">${lt?`<span class="badge b-red">${lt} em atraso</span>`:""}${pend.length ? `<button class="btn sm" title="Imprimir as ocorrências em aberto" onclick="event.stopPropagation();openPendPrint('${esc(x.nome).replace(/'/g, "\\'")}')"><i class=ico-print></i></button>` : ""}</div></div>`;
    }).join("")}</div>` : emptyBox("Ainda não há técnicos. Crie as contas no separador <b>Equipa</b>.", `<button class="btn pri" onclick="go('equipa')">Ir para Equipa</button>`)}
  ${late.length ? `<h3>Em atraso</h3>` + (() => { const g = {}; for(const o of late) (g[nm(o.tecnico)] ||= []).push(o); return Object.entries(g).sort((a,b) => b[1].length - a[1].length).map(([k, os]) => grpBlock("at:" + k, esc(k), "", os)).join(""); })() : ""}
  ${due.length?`<h3>Preventivas a lançar</h3>` + (() => { const g = {}; for(const p of due){ const k = p.tecnico ? nm(p.tecnico) : "Sem técnico"; (g[k] ||= []).push(p); }
    const linha = p => `<div class="item"><div class="bar ${planStatus(p)[2]}"></div><div class="main" onclick="openPlan('${p.id}')"><div class="t">${esc(p.titulo)}</div><div class="s">${esc(cName(condoOf(p)))} · ${fmtDate(planNext(p))}</div></div><div class="r"><button class="btn sm pri" onclick="genFromPlan('${p.id}')">Criar ordem</button></div></div>`;
    return Object.entries(g).sort((a, b) => (a[0] === "Sem técnico") - (b[0] === "Sem técnico") || b[1].length - a[1].length).map(([k, ps]) => { const key = "pv:" + k; const ab = grpOpen.has(key); const atr = ps.filter(p => planStatus(p)[3] < 0).length;
      return `<details class="pgrp" ${ab ? "open" : ""} ontoggle="grpToggle('${esc(key)}', this.open)"><summary><span class="pg-t">${esc(k)}</span><span class="badge">${ps.length}</span>${atr ? `<span class="pg-s"><span class="warnTxt">${atr} em atraso</span></span>` : `<span class="pg-s">próxima a ${fmtDate(planNext(ps[0]))}</span>`}</summary>${ab ? `<div class="list" style="padding:6px">${ps.map(linha).join("")}</div>` : ""}</details>`; }).join(""); })() : ""}
  `;
}

// Trabalho registado por um técnico no local (não veio do escritório nem do Gecond).
const isTrab = o => !!o.criadoPor && (S.equipa[o.criadoPor] || {}).papel === "tec" && !(o.descricao || "").startsWith("Ocorrência Gecond");
let otOrig = "";
function viewOrdens(){
  const f = FEST[otFilter] || (()=>true);
  const tf = !IS_ADMIN || !techF ? () => true : techF === "-" ? o => !o.tecnico : o => o.tecnico === techF;
  const fo = !IS_ADMIN || !otOrig ? () => true : otOrig === "trab" ? isTrab : otOrig === "entr" ? isEntrega : o => !isTrab(o) && !isEntrega(o);
  const base = otsSorted().filter(f).filter(tf).filter(o => !condoF || condoOf(o) === condoF);
  const nTrab = base.filter(isTrab).length, nEntrB = base.filter(isEntrega).length;
  const nEntr = otsSorted().filter(tf).filter(isEntrega).filter(o => !condoF || condoOf(o) === condoF).length;
  const list = otsSorted().filter(otOrig === "entr" ? () => true : f).filter(tf).filter(fo).filter(o => !condoF || condoOf(o) === condoF).filter(o => !q || hit([numOt(o), o.numero, o.titulo, cName(condoOf(o)), whereTxt(o), o.solicitante, o.descricao, o.notas, IS_ADMIN ? nm(o.tecnico) : ""].join(" "), q));
  const chips = [["ativas","Pendentes"],["atraso","Em atraso"],["curso","Em curso"],["orcamento","Orçamento"],["aberta","Abertas"],["concluida","Concluídas"],["todas","Todas"]];
  const any = myOts().length;
  if(TEC_NOVO()){
    const est = [["ativas","Pendentes"],["hoje","Hoje"],["atraso","Em atraso"],["proximas","Próximas"],["curso","Em curso"],["concluida","Feitas"],["todas","Todas"]];
    const mine = otsSorted(); const cnt = k => mine.filter(FEST[k]).filter(o => !condoF || condoOf(o) === condoF).length;
    return `<div class="pnov tecn"><h2>As minhas ordens <button class="btn pri sm" onclick="openTrabalho()">+ Novo trabalho</button></h2>
    <input class="search" placeholder="Procurar prédio ou ocorrência…" value="${esc(q)}" oninput="q=this.value;renderListOnly()">
    <div class="fchips">${est.map(([k, l]) => fChip(otFilter === k, `otFilter='${k}';listMax=50;render()`, l, cnt(k), k === "atraso")).join("")}${condoChip()}</div>
    <div id="lst">${list.length ? otCards(list, { grupos: true, semTec: true }) : `<div class="list">${emptyBox(any ? "Nenhuma ordem corresponde ao filtro." : "Ainda não tem ordens atribuídas.")}</div>`}</div></div>`;
  }
  return viewOrdensNovo({ f, tf, fo, base, nTrab, nEntrB, nEntr, list, chips, any });
}

// "As minhas" do administrativo: só as ordens atribuídas a si, como na lista do técnico
function viewMinhasAdm(){
  const est = [["ativas","Pendentes"],["hoje","Hoje"],["atraso","Em atraso"],["proximas","Próximas"],["curso","Em curso"],["concluida","Feitas"],["todas","Todas"]];
  if(!est.some(([k]) => k === otFilter)) otFilter = "ativas";
  const mine = sortOts(Object.values(S.ots).filter(o => o.tecnico === ME)); const cf = o => !condoF || condoOf(o) === condoF;
  const cnt = k => mine.filter(FEST[k]).filter(cf).length;
  const list = mine.filter(FEST[otFilter]).filter(cf).filter(o => !q || hit([numOt(o), o.numero, o.titulo, cName(condoOf(o)), whereTxt(o), o.solicitante, o.descricao, o.notas, o.empresa].join(" "), q));
  return `<div class="pnov tecn"><h2>As minhas ordens <button class="btn pri sm" onclick="editOt()">+ Nova</button></h2>
    <input class="search" placeholder="Procurar prédio ou ocorrência…" value="${esc(q)}" oninput="q=this.value;renderListOnly()">
    <div class="fchips">${est.map(([k, l]) => fChip(otFilter === k, `otFilter='${k}';listMax=50;render()`, l, cnt(k), k === "atraso")).join("")}${condoChip()}</div>
    <div id="lst">${list.length ? otCards(list, { grupos: true, semTec: true }) : `<div class="list">${emptyBox("Nenhuma ordem corresponde ao filtro.")}</div>`}</div></div>`;
}

// Ordens (escritório): pesquisa, uma fila de estados e uma fila de filtros; lista em cartões no telemóvel, tabela no computador
let otGrp = "";
const FEST = {ativas:o=>ativa(o), hoje:o=>ativa(o) && (!o.data || o.data <= today()), proximas:o=>ativa(o) && !!o.data && o.data > today(), atraso:o=>ativa(o) && !!o.data && o.data < today(), aberta:o=>o.estado==="aberta", curso:o=>o.estado==="curso", orcamento:o=>o.estado==="orcamento", concluida:o=>o.estado==="concluida", todas:()=>true};
const fChip = (on, click, l, n, red) => `<button class="fc${on ? " on" : ""}${red ? " r" : ""}" onclick="${click}">${l}${n !== undefined && n !== "" ? ` <small>${n}</small>` : ""}</button>`;
const condoChip = () => condoF && S.condos[condoF]
  ? `<button class="fc on" onclick="condoF='';listMax=50;render()"><i class=ico-pin></i>${esc(S.condos[condoF].codigo || "")} ${esc(S.condos[condoF].nome.replace(/^(Edif[ií]cio|Ed\.|Condom[ií]nio|Residencial)\s+/i, ""))} ✕</button>`
  : `<button class="fc dd" onclick="openCondoFiltro()"><i class=ico-pin></i>Prédio</button>`;
function openCondoFiltro(){
  openSheet("Filtrar por prédio", `<input class="search" id="cf2" placeholder="Código, nome ou morada…" autocomplete="off" oninput="cf2Lista(this.value)"><div id="cf2r"></div>`);
  cf2Lista(""); setTimeout(() => { const i = document.getElementById("cf2"); if(i && !isIOS) i.focus(); }, 80);
}
function cf2Lista(v){
  const r = document.getElementById("cf2r"); if(!r) return; const qq = (v || "").trim();
  const L = qq ? procCondos(qq) : condosSorted();
  r.innerHTML = `<div class="pf-list">${L.slice(0, 40).map(c => `<button class="pf-row" onclick="condoF='${c.id}';listMax=50;closeSheet();render()"><span class=t><b><span class="mono">${esc(c.codigo || "")}</span> ${esc(c.nome)}</b><span>${esc(moradaCurta(c))}</span></span><span class=chev>›</span></button>`).join("") || `<div class="empty">Nenhum prédio encontrado.</div>`}</div>${L.length > 40 ? `<div class="pf-ver">e mais ${L.length - 40} — escreva mais letras</div>` : ""}`;
}
// morada sem o código postal (a localidade já aparece no grupo)
const moradaCurta = c => String(c.morada || "").replace(/,?\s*\d{4}\s*-\s*\d{3}\s*[^,]*$/, "").replace(/,\s*$/, "").trim();
function openOrdensMais(){
  const row = (ic, cor, t, sub, onc) => `<button class="pf-row" onclick="${onc}"><span class="ic ${cor}"><i class=${ic}></i></span><span class=t><b>${t}</b>${sub ? `<span>${sub}</span>` : ""}</span><span class=chev>›</span></button>`;
  openSheet("Mais ações", `<div class="pf-list">
    ${row("ico-box", "c-amber", "Entrega de material", "material sem ocorrência", "openSaidaDireta()")}
    ${row("ico-check", "c-green", "Fechar já tratadas", "várias ordens antigas de uma vez", "openFecharTratadas()")}</div>
    <h3>Imprimir</h3><div class="pf-list">
    ${row("ico-print", "c-blue", "Relatórios da semana", "", "openBatchPrint()")}
    ${row("ico-print", "c-grey", "Por fechar, por técnico", "ocorrências em aberto", "openPendPrint()")}</div>`);
}
function viewOrdensNovo(c){
  const cf = o => !condoF || condoOf(o) === condoF;
  const tipos = [["","Todos os tipos", c.base.length],["ocorr","Ocorrências", c.base.length - c.nTrab - c.nEntrB],["trab","Trabalhos dos técnicos", c.nTrab],["entr","Entregas de material", c.nEntr]];
  const estC = c.chips.map(([k, l]) => [k, l, otsSorted().filter(FEST[k]).filter(c.tf).filter(c.fo).filter(cf).length]);
  const semTec = !!(techF && techF !== "-");
  const gs = {}; for(const o of c.list){ const k = grupoOc(o); (gs[k] ||= []).push(o); }
  const ks = Object.keys(gs).sort((a, b) => (a === "Outros") - (b === "Outros") || gs[b].length - gs[a].length);
  if(otGrp && !gs[otGrp]) otGrp = "";
  const sel = (on, onch, opts) => `<select class="fc${on ? " on" : ""}" onchange="${onch}">${opts}</select>`;
  const filtros = `<div class="fchips">
    ${sel(!!techF, "techF=this.value;listMax=50;render()", `<option value="">Todas as pessoas</option><option value="-" ${techF==="-"?"selected":""}>Por atribuir</option>${pessoasAgrupadas(techF)}`)}
    ${condoChip()}
    ${sel(!!otOrig, "otOrig=this.value;listMax=50;render()", tipos.map(([k, l, n]) => `<option value="${k}" ${otOrig === k ? "selected" : ""}>${l} (${n})</option>`).join(""))}
    ${ks.length > 1 ? sel(!!otGrp, "otGrp=this.value;listMax=50;render()", `<option value="">Todas as categorias</option>${ks.map(k => `<option value="${esc(k)}" ${otGrp === k ? "selected" : ""}>${esc(k)} (${gs[k].length})</option>`).join("")}`) : ""}
  </div>`;
  if(NV()) return nvOrdens(c, { estC, filtros, gs, ks, semTec });
  const acoes = `<button class="btn sm" onclick="openSaidaDireta()"><i class=ico-box></i>Entrega de material</button><button class="btn sm" onclick="openFecharTratadas()"><i class=ico-check></i>Fechar já tratadas</button><button class="btn sm" onclick="openPendPrint()"><i class=ico-print></i>Por fechar</button><button class="btn sm" onclick="openBatchPrint()"><i class=ico-print></i>Imprimir semana</button>`;
  return `<div class="pnov ordn"><h2>Ordens <span style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end"><span class="so-desk" style="gap:6px;flex-wrap:wrap">${acoes}</span><button class="btn sm so-mob" onclick="openOrdensMais()" aria-label="Mais ações">•••</button><button class="btn pri sm" onclick="editOt()">+ Nova</button></span></h2>
  <input class="search" placeholder="Procurar por nº, título, prédio, zona…" value="${esc(q)}" oninput="q=this.value;renderListOnly()">
  ${otOrig === "entr" ? "" : `<div class="fchips">${estC.map(([k, l, n]) => fChip(otFilter === k, `otFilter='${k}';listMax=50;render()`, l, n, k === "atraso")).join("")}</div>`}
  ${filtros}
  <div id="lst">${(() => {
    const lista = otGrp ? gs[otGrp] : ks.flatMap(k => gs[k]);
    const vis = lista.slice(0, listMax); const cols = 4 + (condoF ? 0 : 1) + (semTec ? 0 : 1);
    let ult = null; const linhas = vis.map(o => { const k = grupoOc(o); const cab = !otGrp && ks.length > 1 && k !== ult ? `<tr class="gcab"><td colspan="${cols}"><i class="ico-${ICO_TIPO[k] || "wrench"}"></i>${esc(k)} <span>${gs[k].length}</span></td></tr>` : ""; ult = k; return cab + otLinha(o, !!condoF, semTec); }).join("");
    const tabela = `<div class="panel" style="padding:0;overflow-x:auto"><table class="otab"><thead><tr><th>Nº</th><th>Ocorrência</th>${condoF ? "" : "<th class=hm>Prédio</th>"}${semTec ? "" : "<th class=hm>Técnico</th>"}<th class=hm>Estado</th><th>Data</th></tr></thead><tbody>${linhas}</tbody></table></div>`;
    const cartoes = otCards(vis, { grupos: !otGrp, semCondo: !!condoF, semTec, ordem: ks, total: gs });
    return c.list.length ? `<div class="so-mob">${cartoes}</div><div class="so-desk">${tabela}</div>${lista.length > listMax ? `<div class="actions" style="justify-content:center;margin:8px 0"><button class="btn" onclick="listMax+=100;renderListOnly()">Mostrar mais (${lista.length - listMax} restantes)</button></div>` : ""}` : emptyBox(c.any ? "Nenhuma ordem corresponde ao filtro." : "Ainda não há ordens de trabalho.");
  })()}</div></div>`;
}

// Ordens em versão compacta (botões com contagens + tabela)
function otLinha(o, semCondo, semTec){
  const late = ativa(o) && o.data && o.data < today();
  const est = o.estado === "concluida" ? '<span class="badge b-green">Concluída</span>' : o.estado === "curso" ? '<span class="badge b-blue">Em curso</span>' : o.estado === "orcamento" ? '<span class="badge b-amber">Orçamento</span>' : '<span class="otab-ab">Aberta</span>';
  const cd = S.condos[condoOf(o)] || {}; const pred = [cd.codigo, (cd.nome || "").replace(/^(Edif[ií]cio|Ed\.|Condom[ií]nio)\s+/i, "")].filter(Boolean).join(" ");
  const tec = o.tecnico ? nm(o.tecnico) : (gecResp(o) ? "Gecond: " + gecResp(o) : "Por atribuir");
  const pr = isUrg(o) ? `<b style="color:var(--${o.prioridade === "muito" ? "red" : "amber"})"><i class=ico-alert></i></b> ` : "";
  return `<tr onclick="openOt('${o.id}')"><td class="mono n">${esc(numOt(o) || "")}</td><td class="tt" title="${esc(o.titulo)}">${pr}${isTrab(o) ? "<i class=ico-wrench></i> " : ""}${esc(o.titulo)}${isExt(o) ? " <i class=ico-lift></i>" : ""}<small class="som">${esc([semCondo ? "" : pred, semTec ? "" : tec].filter(Boolean).join(" · "))}${o.estado !== "aberta" ? " · " + est : ""}</small></td>${semCondo ? "" : `<td class="pr hm" title="${esc(cName(condoOf(o)))}">${esc(pred)}</td>`}${semTec ? "" : `<td class="hm ${o.tecnico ? "mu" : "warnTxt"}">${esc(tec)}</td>`}<td class="hm">${est}</td><td class="mono ${late ? "lt" : "mu"}" style="white-space:nowrap">${o.estado==="concluida" ? fmtCurta(o.concluida) : fmtCurta(o.data)}</td></tr>`;
}
/* ---------- quando começa a Preventiva (só o dono) ----------
   Passa a primeira data dos planos que ainda nunca foram feitos para começarem no dia escolhido,
   mantendo a ordem e a distribuição pelos dias úteis. Não mexe nos técnicos nem cria ordens. */
const feriadosDe = (() => { const m = {}; return a => m[a] ||= (() => {   // feriados nacionais
  const g = a % 19, c = Math.floor(a / 100), h = (c - Math.floor(c / 4) - Math.floor((8 * c + 13) / 25) + 19 * g + 15) % 30, i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - g) / 11));
  const l = i - (a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7, me = 3 + Math.floor((l + 40) / 44), di = l + 28 - 31 * Math.floor(me / 4);
  const pascoa = `${a}-0${me}-${String(di).padStart(2, "0")}`;
  return new Set([...["01-01", "04-25", "05-01", "06-10", "08-15", "10-05", "11-01", "12-01", "12-08", "12-25"].map(x => a + "-" + x), addDays(pascoa, -2), addDays(pascoa, 60)]); })(); })();
const diaUtil = d => { const w = new Date(d + "T12:00:00").getDay(); return w !== 0 && w !== 6 && !feriadosDe(+d.slice(0, 4)).has(d); };
const utilDesde = d => { while(!diaUtil(d)) d = addDays(d, 1); return d; };
const prevPorFazer = () => Object.values(S.plans).filter(p => !lastExec(p) && p.inicio).sort((a, b) => a.inicio.localeCompare(b.inicio));
// novas datas a partir do dia escolhido: cada plano fica à mesma distância, em dias úteis, do primeiro
function prevMapa(d){
  const ps = prevPorFazer(); if(!ps.length || !d) return [];
  let x = utilDesde(ps[0].inicio), y = utilDesde(d); const r = [];
  for(const p of ps){ const alvo = utilDesde(p.inicio); while(x < alvo){ x = utilDesde(addDays(x, 1)); y = utilDesde(addDays(y, 1)); } r.push({ id: p.id, inicio: y }); }
  return r;
}
function prevArranque(){
  if(!VE_STOCK()) return ""; const ps = prevPorFazer(); if(!ps.length) return "";
  const ini = ps[0].inicio, algum = ps.length < Object.keys(S.plans).length;
  return `<div class="panel" style="display:flex;align-items:center;gap:12px;margin:0 0 10px"><span style="flex:1;min-width:0"><b>${algum ? "Primeira ronda por fazer desde" : ini > today() ? "Começa a" : "Primeiro dia marcado:"} ${fmtDate(ini)}</b><small style="display:block;color:var(--muted)">${ps.length} ${ps.length === 1 ? "plano" : "planos"} por fazer pela primeira vez, até ${fmtDate(ps[ps.length - 1].inicio)}</small></span><button class="btn sm" onclick="openPrevArranque()">Mudar</button></div>`;
}
function prevArranqueVer(){
  const d = val("pa_data"), m = prevMapa(d), el = document.getElementById("pa_ver"), b = document.getElementById("pa_ok"); if(!el) return;
  if(b) b.disabled = !m.length;
  if(!m.length){ el.innerHTML = "Escolha o dia."; return; }
  const dias = {}; for(const x of m) dias[x.inicio] = (dias[x.inicio] || 0) + 1;
  const mx = Math.max(...Object.values(dias)), nd = Object.keys(dias).length, a = m.filter(x => x.inicio < today()).length;
  el.innerHTML = `<b>${m.length} ${m.length === 1 ? "plano" : "planos"}, de ${fmtDate(m[0].inicio)} a ${fmtDate(m[m.length - 1].inicio)}</b><br>${nd} ${nd === 1 ? "dia útil" : "dias úteis"}, no máximo ${mx} por dia.${m[0].inicio !== d ? "<br>O dia escolhido não é útil: começa no dia útil seguinte." : ""}<br><span class="${a ? "warnTxt" : ""}">${a ? `${a} ${a === 1 ? "fica" : "ficam"} em atraso.` : "Nenhum fica em atraso."}</span>`;
}
function openPrevArranque(){
  if(!VE_STOCK() || !prevPorFazer().length) return;
  const t = today(), mes = utilDesde(addDays(t.slice(0, 8) + "01", 32).slice(0, 8) + "01"), seg = utilDesde(addDays(semanaDe(t), 7)), ini = prevPorFazer()[0].inicio;
  const ops = [...new Set([seg, mes])].sort().map(d => [d, fmtCurta(d)]);
  openSheet("Quando começa a Preventiva", `<div class="panel"><div class="f"><span>Primeiro dia</span>${dChips("pa_data", ini > t ? ini : mes, { ops, onch: "prevArranqueVer()" })}</div>
    <div id="pa_ver" style="margin-top:12px;line-height:1.5"></div></div>
    <div class="mini">Os prédios mantêm a ordem e o técnico, distribuídos pelos dias úteis. Os que já foram feitos não mudam e nenhuma ordem é criada. Para mudar um prédio só: abra-o na lista → Editar → Primeira execução.</div>
    <div class="ofoot"><button class="btn" onclick="closeSheet()">Cancelar</button><button class="btn pri" id="pa_ok" onclick="prevComecar(this)">Guardar</button></div>`);
  prevArranqueVer();
}
async function prevComecar(b){
  const m = prevMapa(val("pa_data")); if(!VE_STOCK() || !m.length) return;
  if(!navigator.onLine){ toast("Precisa de rede para mudar o arranque."); return; }
  b.disabled = true; const { data, error } = await sb.rpc("prev_comecar", { mapa: m });
  if(error){ b.disabled = false; writeErr(error); return; }
  for(const x of m) if(S.plans[x.id]) S.plans[x.id] = { ...S.plans[x.id], inicio: x.inicio };
  prevF = ""; prevOpen = null; closeSheet(); render();
  toast(data === m.length ? `A Preventiva começa a ${fmtDate(m[0].inicio)}.` : `Mudaram ${data} de ${m.length} planos. Atualize a página para confirmar.`);
}
let prevF = "", prevTec = "", prevQ = "", prevOpen = null;
const semanaDe = d => { const x = new Date(d + "T12:00:00"); const dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); return iso(x); };
function viewPrev(){
  const t = today();
  const all = Object.values(S.plans).filter(p => IS_ADMIN || p.tecnico === ME).filter(p => !condoF || condoOf(p) === condoF)
    .filter(p => !prevTec || (prevTec === "-" ? !p.tecnico : p.tecnico === prevTec))
    .filter(p => !prevQ || hit([cName(condoOf(p)), p.titulo, nm(p.tecnico)].join(" "), prevQ));
  const dd = p => diffDays(planNext(p), t);
  const cnt = { atraso: all.filter(p => dd(p) < 0).length, semana: all.filter(p => dd(p) <= 7).length, mes: all.filter(p => dd(p) <= 30).length, "": all.length };
  if(prevF === null || prevF === undefined) prevF = "";
  const list = all.filter(p => prevF === "atraso" ? dd(p) < 0 : prevF === "semana" ? dd(p) <= 7 : prevF === "mes" ? dd(p) <= 30 : true).sort((a,b) => planNext(a).localeCompare(planNext(b)) || cName(condoOf(a)).localeCompare(cName(condoOf(b)), "pt", {numeric:true}));
  const groups = []; const gi = {};
  for(const p of list){ const n = planNext(p); const k = n < t ? "atraso" : semanaDe(n); if(!(k in gi)){ gi[k] = groups.length; groups.push([k, []]); } groups[gi[k]][1].push(p); }
  if(prevOpen === null) prevOpen = new Set(prevF === "atraso" || prevF === "semana" ? groups.map(g => g[0]) : []);
  const tecs = [...new Set(Object.values(S.plans).map(p => p.tecnico || ""))];
  const fmtCurto = d => d.slice(8, 10) + "/" + d.slice(5, 7);
  return `<h2>Manutenção preventiva ${IS_ADMIN ? `<button class="btn pri sm" onclick="editPlan()">+ Novo plano</button>` : ""}</h2>${prevArranque()}
  <div class="chips">${[["atraso","Em atraso"],["semana","Esta semana"],["mes","Próximos 30 dias"],["","Todas"]].map(([k,l]) => `<button class="chip ${prevF===k?"on":""}" onclick="prevF='${k}';prevOpen=null;render()">${l} <span class="mono" style="opacity:.7">${cnt[k]}</span></button>`).join("")}</div>
  <div class="grid2" style="gap:8px"><input class="search" placeholder="Procurar prédio…" value="${esc(prevQ)}" oninput="prevQ=this.value;prevOpen=null;renderListOnly()" style="margin:0">
  ${IS_ADMIN ? `<select class="search" style="margin:0" onchange="prevTec=this.value;prevOpen=null;render()"><option value="">Todos os técnicos</option>${tecs.includes("") ? `<option value="-" ${prevTec==="-"?"selected":""}>Sem técnico</option>` : ""}${tecnicos().filter(p => p.papel === "tec").sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt")).map(p => `<option value="${p.id}" ${prevTec===p.id?"selected":""}>${esc(p.nome)}</option>`).join("")}</select>` : ""}</div>
  ${condoF ? `<div class="note" style="margin-top:8px">Filtrado por ${esc(cName(condoF))} <button class="btn sm" onclick="condoF='';render()">Ver todos</button></div>` : ""}
  <div id="lst" style="margin-top:10px">${groups.length ? groups.map(([k, ps]) => {
    const label = k === "atraso" ? "Em atraso" : (() => { const fim = addDays(k, 6); return `Semana de ${fmtCurto(k)} a ${fmtCurto(fim)}${k === semanaDe(t) ? " (esta semana)" : ""}`; })();
    const porTec = {}; for(const p of ps){ const n = p.tecnico ? nm(p.tecnico).split(" ")[0] : "sem técnico"; porTec[n] = (porTec[n] || 0) + 1; }
    const semOrdem = ps.filter(p => !openOtForPlan(p.id));
    const aberto = prevOpen.has(k) || !!prevQ || !!condoF;
    return `<details class="pgrp" ${aberto ? "open" : ""} ontoggle="prevToggle('${k}', this.open)"><summary><span class="pg-t ${k === "atraso" ? "warnTxt" : ""}">${label}</span><span class="badge">${ps.length}</span><span class="pg-s">${Object.entries(porTec).map(([n, c]) => `${esc(n)} ${c}`).join(" · ")}</span></summary>
      ${semOrdem.length && IS_ADMIN ? `<div class="actions" style="margin:6px 0"><span style="font-size:13px;color:var(--muted)">${semOrdem.length} sem ordem criada</span><span class="sp"></span><button class="btn sm" onclick="event.stopPropagation();genPlans('${k}')">Criar ${semOrdem.length} ${semOrdem.length === 1 ? "ordem" : "ordens"}</button></div>` : ""}
      <div class="plist">${ps.map(p => { const st = planStatus(p); const o = openOtForPlan(p.id); return `<div class="prow" onclick="openPlan('${p.id}')"><span class="mono pd">${fmtCurto(planNext(p))}</span><span class="pn">${esc(cName(condoOf(p)))}<small>${esc(p.titulo)}${p.tecnico ? " · " + esc(nm(p.tecnico)) : ""}</small></span>${o ? `<span class="badge b-blue">Ordem ${esc(numOt(o) || "")}</span>` : `<span class="badge ${st[1]}">${st[0]}</span>`}</div>`; }).join("")}</div></details>`;
  }).join("") : emptyBox(Object.keys(S.plans).length ? (prevF === "semana" || prevF === "atraso" ? "Nada para esta semana." : "Nenhum plano com estes filtros.") + (prevF ? ` <button class="btn sm" onclick="prevF='';render()">Ver todas</button>` : "") : "Crie planos periódicos — ex.: ronda mensal às áreas comuns — com um técnico responsável.", Object.keys(S.plans).length ? "" : '<button class="btn pri" onclick="editPlan()">+ Criar plano</button>')}</div>`;
}
function prevToggle(k, open){ if(!prevOpen) prevOpen = new Set(); if(open) prevOpen.add(k); else prevOpen.delete(k); }
function genPlans(k){
  const t = today();
  const ps = Object.values(S.plans).filter(p => { const n = planNext(p); return (k === "atraso" ? n < t : n >= t && semanaDe(n) === k) && !openOtForPlan(p.id); })
    .filter(p => !condoF || condoOf(p) === condoF).filter(p => !prevTec || (prevTec === "-" ? !p.tecnico : p.tecnico === prevTec));
  for(const p of ps){
    const tec = p.tecnico || "";
    put("ots", {id:newId(), titulo:p.titulo, condoId:condoOf(p), equipId:p.equipId||"", zona:p.zona||"", tecnico:tec, tipo:"preventiva", prioridade:"media", estado:"aberta", data: planNext(p) < t ? t : planNext(p), descricao:"", solicitante:"", planId:p.id, checklist:(p.checklist||[]).map(x=>({t:x, ok:false})), pecas:[], fotos:[], notas:"", tempo:0, criada: t, criadaEm: nowIso(), criadoPor: ME, atribuida: tec ? t : "", atribuidaEm: tec ? nowIso() : "", atribuidoPor: tec ? ME : ""});
  }
  toast(ps.length + (ps.length === 1 ? " ordem criada." : " ordens criadas.") + (ps.some(p => !p.tecnico) ? " Algumas ficaram por atribuir." : ""));
  render();
}

let condoPend = false;
// Concelho de cada prédio: FL é sempre Felgueiras; os outros pela morada (freguesias juntas ao seu concelho).
const LOCALIDADES = [
  ["Vizela", ["vizela", "guimaraes", "moreira de conegos", "riba d'ave", "riba d ave", "riba de ave", "famalicao"]],
  ["Marco de Canaveses", ["marco de canaveses"]],
  ["Lousada", ["lousada", "lustosa", "lodares", "silvares", "barrosas", "sousela", "covas - lsd", "covas -lsd"]],
  ["Felgueiras", ["felgueiras", "idaes", "margaride", "pedreira", "revinhade"]],
  ["Penafiel", ["penafiel", "guilhufe", "urro", "irivo", "galegos", "marecos", "rio de moinhos"]],
  ["Paredes", ["paredes", "lordelo", "cristelo", "madalena", "castelões de cepeda", "casteloes de cepeda", "rebordosa"]],
  ["Freamunde", ["freamunde"]],
  ["Paços de Ferreira", ["pacos de ferreira", "pacos ferreira", "carvalhosa", "figueiro", "raimonda", "codessos", "ferreira"]],
  ["Porto", ["valongo", "alfena", "ermesinde", "rio tinto", "sao pedro da cova", "gondomar", "aguas santas", "maia", "santo tirso", "s. martinho", "sao martinho", "porto"]],
];
const semAcento = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function localidade(c){
  if(/^FL/i.test(c.codigo || "")) return "Felgueiras";
  const m = String(c.morada || ""); const cp = /\d{4}\s*-\s*\d{3}\s*,?\s*(.+)$/.exec(m) || /\b\d{4}\b\s*-?\s*([^\d,]+)$/.exec(m);
  const partes = [cp ? cp[1] : "", m.split(",").pop(), m];
  for(const parte of partes){ const t = semAcento(parte); if(!t.trim()) continue; for(const [nome, chaves] of LOCALIDADES) if(chaves.some(k => t.includes(semAcento(k)))) return nome; }
  return "Outras";
}
/* ---------- responsáveis por zona ---------- */
const respZona = cid => { const c = S.condos[cid]; const t = c && (S.zonas || {})[localidade(c)]; return t && S.equipa[t] && S.equipa[t].ativo ? t : ""; };
const zonasLista = () => { const g = {}; for(const c of Object.values(S.condos)){ const z = localidade(c); g[z] = (g[z] || 0) + 1; } return Object.entries(g).sort((a, b) => b[1] - a[1]); };
const tecsOnly = () => tecnicos().filter(t => t.papel !== "admin");
function cdmPanel(){
  if(!VE_STOCK()) return "";
  const imp = new Set(Object.values(S.cdm).filter(k => /^(Propriet|Inquilin|Usufrut|Comproprie)/i.test(k.notas || "")).map(k => k.condoId));
  const cs = condosSorted(); const feitos = cs.filter(c => imp.has(c.id)); const falta = cs.filter(c => !imp.has(c.id));
  const pct = cs.length ? Math.round(feitos.length * 100 / cs.length) : 0;
  return `<div class="panel" style="font-size:14px;margin-bottom:10px"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b><i class=ico-lock></i> Listas de condóminos (só eu vejo)</b><span class="badge" style="background:var(--kb-e3f4e8,#e3f4e8);color:var(--kt-1e7b3c,#1e7b3c)">${feitos.length} já estão</span><span class="badge b-amber">${falta.length} faltam</span><span class="mono" style="color:var(--muted);margin-left:auto">${pct}%</span></div>
  <div style="height:6px;background:var(--kb-eeeeee,#eee);border-radius:3px;margin:8px 0 4px;overflow:hidden"><div style="height:100%;width:${pct}%;background:#2e9d55"></div></div>
  <details ${window.cdmAberto ? "open" : ""} ontoggle="window.cdmAberto=this.open"><summary style="cursor:pointer;color:var(--blue)">Ver os que faltam</summary><div class="mono" style="font-size:12.5px;line-height:1.7;margin-top:6px">${falta.map(c => `<span title="${esc(c.nome)}" style="display:inline-block;margin-right:10px">${esc(c.codigo || c.nome)}</span>`).join("") || "Nenhum — estão todos."}</div></details></div>`;
}
function locPanel(){
  if(!VE_STOCK()) return "";
  const cs = condosSorted(); const feitos = cs.filter(c => temGeo(c)); const falta = cs.filter(c => !temGeo(c));
  const pct = cs.length ? Math.round(feitos.length * 100 / cs.length) : 0;
  return `<div class="panel" style="font-size:14px;margin-bottom:10px"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b><i class=ico-lock></i> Localização dos prédios (só eu vejo)</b><span class="badge" style="background:var(--kb-e3f4e8,#e3f4e8);color:var(--kt-1e7b3c,#1e7b3c)">${feitos.length} já estão</span><span class="badge b-amber">${falta.length} faltam</span><span class="mono" style="color:var(--muted);margin-left:auto">${pct}%</span></div>
  <div style="height:6px;background:var(--kb-eeeeee,#eee);border-radius:3px;margin:8px 0 4px;overflow:hidden"><div style="height:100%;width:${pct}%;background:#2e9d55"></div></div>
  <details ${window.locAberto ? "open" : ""} ontoggle="window.locAberto=this.open"><summary style="cursor:pointer;color:var(--blue)">Ver os que faltam</summary><div class="mono" style="font-size:12.5px;line-height:1.7;margin-top:6px">${falta.map(c => `<span title="${esc(c.nome)}" style="display:inline-block;margin-right:10px">${esc(c.codigo || c.nome)}</span>`).join("") || "Nenhum — estão todos."}</div></details></div>`;
}
function zonasPanel(){
  if(!IS_ADMIN) return "";
  const zs = zonasLista(); const def = zs.filter(([z]) => respZona(Object.values(S.condos).find(c => localidade(c) === z)?.id)).length;
  const key = "zr"; const aberto = grpOpen.has(key);
  const semTec = !tecsOnly().length;
  return `<details class="pgrp" ${aberto ? "open" : ""} ontoggle="grpToggle('${key}', this.open)"><summary><span class="pg-t"><i class=ico-worker></i>Responsáveis por zona</span><span class="badge">${def}/${zs.length}</span><span class="pg-s">${def ? "Ordens e rondas novas vão para o responsável da zona" : "Ainda sem responsáveis"}</span></summary>
    <div style="padding:4px 12px 10px">
      ${!S.zonasOk ? `<div class="note" style="font-size:13px">Falta preparar a base de dados (ficheiro ZONAS).</div>` : ""}
      ${semTec ? `<div class="note" style="font-size:13px">Ainda não há técnicos registados. Crie as contas em Equipa e depois escolha aqui o responsável de cada zona.</div>` : ""}
      ${zs.map(([z, n]) => `<div class="trow"><span>${esc(z)} <small>${n} prédios</small></span><select style="max-width:55%;border:1px solid var(--line);border-radius:10px;padding:7px 8px;background:var(--kb-ffffff,#fff)" onchange="setZonaResp(${esc(JSON.stringify(z))}, this.value)" ${semTec || !S.zonasOk ? "disabled" : ""}><option value="">— Ninguém —</option>${tecsOnly().map(t => `<option value="${t.id}" ${(S.zonas || {})[z] === t.id ? "selected" : ""}>${esc(t.nome)}</option>`).join("")}</select></div>`).join("")}
      <div class="hint">Uma ocorrência ou ronda nova num prédio da zona fica logo atribuída ao responsável (pode sempre mudar à mão).</div>
    </div></details>`;
}
async function setZonaResp(z, tec){
  if(!IS_ADMIN) return;
  const antes = (S.zonas || {})[z] || "";
  const { error } = tec ? await sb.from("zonas_resp").upsert({ zona: z, tecnico: tec }) : await sb.from("zonas_resp").delete().eq("zona", z);
  if(error){ writeErr(error); render(); return; }
  S.zonas = { ...(S.zonas || {}) }; if(tec) S.zonas[z] = tec; else delete S.zonas[z];
  render();
  if(!tec){ toast(z + " ficou sem responsável."); return; }
  const naZona = cid => { const c = S.condos[cid]; return c && localidade(c) === z; };
  const elegivel = t => !t || t === antes;
  const ots = Object.values(S.ots).filter(o => ativa(o) && !isExt(o) && !isEntrega(o) && naZona(condoOf(o)) && elegivel(o.tecnico) && o.tecnico !== tec);
  const pls = Object.values(S.plans).filter(p => naZona(condoOf(p)) && elegivel(p.tecnico) && p.tecnico !== tec);
  if(!ots.length && !pls.length){ toast(nm(tec) + " é agora o responsável de " + z + "."); return; }
  window.__zmov = { tec, ots: ots.map(o => o.id), pls: pls.map(p => p.id) };
  openSheet("Responsável de " + esc(z), `<p style="margin-top:0"><b>${esc(nm(tec))}</b> é agora o responsável de ${esc(z)}.</p>
    <p>Quer passar-lhe também o que já existe nesta zona${antes ? ` (que estava com ${esc(nm(antes))} ou sem ninguém)` : " e ainda não tem ninguém"}?</p>
    <div class="panel"><div class="parts"><div class="part"><span class="n">Ordens abertas</span><span class="mono">${ots.length}</span></div><div class="part"><span class="n">Rondas / planos preventivos</span><span class="mono">${pls.length}</span></div></div></div>
    <div class="actions"><button class="btn" onclick="closeSheet()">Não, só as novas</button><span class="sp"></span><button class="btn pri" onclick="passarZona()">Sim, passar tudo</button></div>`);
}
function passarZona(){
  const m = window.__zmov; if(!m) return; closeSheet();
  for(const id of m.ots) updOt(id, { tecnico: m.tec, atribuida: today(), atribuidaEm: nowIso(), atribuidoPor: ME }, true);
  for(const id of m.pls){ const p = S.plans[id]; if(p) put("plans", { ...p, tecnico: m.tec }, true); }
  render(); const pl = (n, a, b) => n + " " + (n === 1 ? a : b); toast(pl(m.ots.length, "ordem", "ordens") + " e " + pl(m.pls.length, "plano", "planos") + " passaram para " + nm(m.tec) + ".");
}
function atribuirPorZona(){
  const ots = Object.values(S.ots).filter(o => !o.tecnico && ativa(o) && !isExt(o) && respZona(condoOf(o)));
  if(!ots.length){ toast("Não há ordens por atribuir em zonas com responsável."); return; }
  for(const o of ots) updOt(o.id, { tecnico: respZona(condoOf(o)), atribuida: today(), atribuidaEm: nowIso(), atribuidoPor: ME }, true);
  render(); toast(ots.length === 1 ? "1 ordem atribuída ao responsável da zona." : ots.length + " ordens atribuídas ao responsável da zona.");
}
function viewCondos(){
  return NV() ? nvCondos() : viewCondosNovo();
}

// Condomínios em versão compacta (botões + tabela)
let czSel = "";
function openPainelCondo(k){
  if(k === "zr") grpOpen.add("zr");
  const seg = `<div class="seg" style="margin-bottom:12px">${[["cdm", "Condóminos"], ["loc", "Localização"], ["zr", "Zonas"]].map(([x, l]) => `<button class="${x === k ? "on" : ""}" onclick="openPainelCondo('${x}')">${l}</button>`).join("")}</div>`;
  return openSheet("Por completar", seg + (k === "cdm" ? cdmPanel() : k === "loc" ? locPanel() : zonasPanel()), () => openPainelCondo(k));
}
function viewCondosNovo(){
  const pendOf = {}; for(const o of myOts()) if(ativa(o)){ const c = condoOf(o); pendOf[c] = (pendOf[c] || 0) + 1; }
  const cdmN = {}; for(const k of Object.values(S.cdm)) cdmN[k.condoId] = (cdmN[k.condoId] || 0) + 1;
  const imp = new Set(Object.values(S.cdm).filter(k => /^(Propriet|Inquilin|Usufrut|Comproprie)/i.test(k.notas || "")).map(k => k.condoId));
  const todos = condosSorted(); const tot = todos.length;
  const nPend = todos.filter(c => pendOf[c.id]).length;
  const nLis = todos.filter(c => imp.has(c.id)).length, nLoc = todos.filter(c => temGeo(c)).length;
  const zs = zonasLista(); const nZr = zs.filter(([z]) => respZona(Object.values(S.condos).find(c => localidade(c) === z)?.id)).length;
  const porZona = {}; for(const c of todos) (porZona[localidade(c)] ||= []).push(c);
  const zonas = Object.entries(porZona).sort((a, b) => a[0] === "Outras" ? 1 : b[0] === "Outras" ? -1 : b[1].length - a[1].length);
  if(czSel && !porZona[czSel]) czSel = "";
  const list = procCondos(q, c => [c.admin]).filter(c => !condoPend || pendOf[c.id]).filter(c => !czSel || localidade(c) === czSel);
  const tile = (on, click, l, sub, extra) => `<button class="mvb tile ${on ? "on" : ""}" onclick="${click}"><span style="width:100%"><b>${l}</b><small>${sub}</small>${extra || ""}</span></button>`;
  const barra = n => `<div class="czbar"><i style="width:${tot ? Math.round(n * 100 / tot) : 0}%"></i></div>`;
  const nomeOrd = c => semAcento(c.nome).replace(/^(condominio\s+)?(edificio|edficio|edíficio|ed\.|urb\.?|urbanizacao)\s*/i, "").replace(/^[\s\-–—.]+/, "");
  const g = {}; for(const c of list) (g[localidade(c)] ||= []).push(c);
  for(const k in g) g[k].sort((a, b) => nomeOrd(a).localeCompare(nomeOrd(b), "pt", { numeric: true }));
  const grupos = Object.entries(g).sort((a, b) => a[0] === "Outras" ? 1 : b[0] === "Outras" ? -1 : b[1].length - a[1].length);
  const linha = c => `<tr onclick="openCondo('${c.id}')"><td class="mono n" style="color:var(--head-t,var(--head));font-weight:700">${esc(c.codigo || "")}</td><td class="tt" title="${esc(c.nome)}">${esc(c.nome.replace(/^(Edif[ií]cio|Ed\.|Condom[ií]nio)\s+/i, ""))}<small class="som">${esc(moradaCurta(c))}</small></td><td class="pr hm" title="${esc(c.morada || "")}">${esc(c.morada || "")}</td><td class="mono" style="${pendOf[c.id] ? "color:var(--amber);font-weight:700" : "color:#bbb"}">${pendOf[c.id] || "—"}</td><td class="mono hm" style="${imp.has(c.id) ? "color:var(--kt-2e7d32,#2e7d32)" : "color:var(--muted)"}">${imp.has(c.id) ? cdmN[c.id] : "falta"}</td>${temGeo(c) ? "<td class=hm style='color:var(--kt-2e7d32,#2e7d32)'>✓</td>" : "<td class=hm style='color:#bbb'>—</td>"}</tr>`;
  return `<div class="pnov ordn"><h2>Condomínios <span class="mono" style="font-size:14px;color:var(--muted);margin-right:auto;margin-left:8px">${tot}</span>${VE_STOCK() ? '<button class="btn sm ac-topo" onclick="openAtualizarCdm()">Atualizar condóminos</button>' : ""}${IS_ADMIN ? '<button class="btn pri sm" onclick="editCondo()">+ Novo</button>' : ""}</h2>
${VIS27() ? `
  <div class="fchips">
    <button class="fc${!condoPend ? " on" : ""}" onclick="condoPend=false;render()">Todos <small>${tot}</small></button>
    <button class="fc${condoPend ? " on" : ""}" onclick="condoPend=true;render()">Com pendentes <small style="color:${condoPend ? "inherit" : "var(--amber)"};opacity:1">${nPend}</small></button>
    <select class="fc${czSel ? " on" : ""}" onchange="czSel=this.value;render()"><option value="">Todas as zonas (${tot})</option>${zonas.map(([z, cs]) => `<option value="${esc(z)}" ${czSel === z ? "selected" : ""}>${esc(z)} (${cs.length})</option>`).join("")}</select>
  </div>
` : `
  <div class="pgrid">
    <section class="psec"><h3>Mostrar</h3><div class="mvg">${tile(!condoPend, "condoPend=false;render()", "Todos", tot)}${tile(condoPend, "condoPend=true;render()", "Com pendentes", `<span style="color:var(--amber)">${nPend}</span>`)}</div></section>

  </div>
  <section class="psec" style="margin-top:4px"><h3>Zona</h3><div class="mvg gtip">${[["", "Todas", tot, 0], ...zonas.map(([z, cs]) => [z, z, cs.length, cs.filter(c => pendOf[c.id]).length])].map(([z, l, n, p]) => `<button class="mvb tile ${czSel === z ? "on" : ""}" onclick="czSel='${esc(z).replace(/'/g, "\\'")}';render()"><span><b>${esc(l)}</b><small>${n}${p ? ` · <span style="color:var(--amber)">${p}</span>` : ""}</small></span></button>`).join("")}</div></section>
`}
  <input class="search" placeholder="Procurar por código, nome, morada ou NIF…" value="${esc(q)}" oninput="q=this.value;renderListOnly()">
  <div id="lst">${list.length ? `<div class="panel" style="padding:0;overflow-x:auto"><table class="otab"><thead><tr><th>Código</th><th>Prédio</th><th class=hm>Morada</th><th>Pend.</th><th class=hm>Condóminos</th><th class=hm>Local.</th></tr></thead><tbody>${grupos.map(([z, cs]) => (grupos.length > 1 ? `<tr class="gcab"><td colspan="6">${esc(z)} <span>${cs.length}</span>${(S.zonas || {})[z] ? ` <span style="color:var(--blue)"><i class=ico-worker></i>${esc(nm(S.zonas[z]))}</span>` : ""}</td></tr>` : "") + cs.map(linha).join("")).join("")}</tbody></table></div>` : emptyBox("Nenhum condomínio encontrado.")}</div>
  ${VE_STOCK() ? `<section class="psec" style="margin-top:18px"><h3><i class=ico-lock></i> Por completar (só eu vejo)</h3><div class="mvg">${tile(false, "openPainelCondo('cdm')", "Listas de condóminos", `${nLis} de ${tot} · ${tot ? Math.round(nLis * 100 / tot) : 0}%`, barra(nLis))}${tile(false, "openPainelCondo('loc')", "Localização", `${nLoc} de ${tot} · ${tot ? Math.round(nLoc * 100 / tot) : 0}%`, barra(nLoc))}${tile(false, "openPainelCondo('zr')", "Responsáveis por zona", nZr ? `${nZr} de ${zs.length}` : `<span style="color:var(--amber)">${nZr} de ${zs.length}</span>`)}</div></section>` : ""}</div>`;
}
function openEqSec(k){
  const t = { tar: "Tarifas e preços dos materiais", emp: "Empresa nas impressões", dad: "Dados e cópias de segurança" }[k];
  const tmp = document.createElement("div"); TILE_MODE = false; tmp.innerHTML = viewEquipaVelha();
  const html = k === "tar" ? precosPanel() : k === "emp" ? empresaPanel() : dadosPanelNovo();
  openSheet(t, html, () => openEqSec(k));
}
function viewEquipa(){
  const all = pessoas(); const ots = Object.values(S.ots); const t = today();
  const card = x => { const mine = ots.filter(o => o.tecnico === x.id); const pend = mine.filter(o => ativa(o)).length; const mes = mine.filter(o => o.estado === "concluida" && (o.concluida||"").slice(0,7) === t.slice(0,7)).length;
    const avisos = [x.telefone ? "" : "sem número", x.assinatura ? "" : "sem assinatura"].filter(Boolean).join(" · ");
    return `<button class="mvb tile eqt" onclick="openPessoa('${x.id}')" title="${esc(x.email||"")}" style="${x.ativo ? "" : "opacity:.55"}"><span style="width:100%"><b>${esc(x.nome)}${x.id===ME?" (eu)":""}${x.oculto?' <i class=ico-lock></i>':""}${x.soRegistaMaterial?' <span class="badge">Só material</span>':""}</b><small>${x.papel==="admin" ? "" : `${pend} pend. · ${mes} concl. · `}${esc(x.telefone || "")}</small>${avisos ? `<small style="color:var(--amber)">${avisos}</small>` : ""}</span></button>`; };
  const tec = all.filter(x => x.ativo && x.papel !== "admin"), adm = all.filter(x => x.ativo && x.papel === "admin"), des = all.filter(x => !x.ativo);
  const sec = (tit, l) => l.length ? `<section class="psec"><h3>${tit} <span>${l.length}</span></h3><div class="mvg">${l.map(card).join("")}</div></section>` : "";
  const st = (k, ic, tt, sub) => `<button class="mvb tile" onclick="${k}"><i class="ico-${ic}"></i><span><b>${tt}</b><small>${sub}</small></span></button>`;
  const uc = ultimaCopia();
  return `<div class="pnov ordn"><h2>Equipa ${VE_STOCK() ? `<button class="btn pri sm" onclick="newUser()">+ Novo utilizador</button>` : ""}</h2>
  <div class="pgrid">${sec("Técnicos", tec)}${sec("Administrativos", adm)}${sec("Desativados", des)}</div>
  <section class="psec" style="margin-top:6px"><h3>Definições</h3><div class="mvg">
    ${VE_STOCK() ? st("verAcessos()", "lock", "Acessos à app", "só eu vejo") : ""}
    ${VE_STOCK() ? st("openEqSec('tar')", "box", "Tarifas e preços", `mão de obra, deslocação, ${Object.keys(S.mat || {}).length} materiais`) : ""}
    ${VE_STOCK() ? st("openEqSec('emp')", "clip", "Empresa nas impressões", "nome, frase e logótipo") : ""}
    ${VE_STOCK() ? st("openEqSec('dad')", "save", "Dados e cópias", `última cópia: ${uc ? fmtDate(uc) : "nunca"}`) : st("exportCSV()", "down", "Exportar ordens", "para abrir no Excel")}
  </div></section></div>`;
}
function viewEquipaVelha(){
  const all = pessoas(); const ots = Object.values(S.ots); const t = today();
  return `<h2>Equipa ${VE_STOCK() ? `<button class="btn pri sm" onclick="newUser()">+ Novo utilizador</button>` : ""}</h2>
  <div class="eqgrid">${all.slice().sort((a,b)=>(b.ativo?1:0)-(a.ativo?1:0)).map(x => {
    const mine = ots.filter(o => o.tecnico === x.id);
    const pend = mine.filter(o => ativa(o)).length;
    const mes = mine.filter(o => o.estado === "concluida" && (o.concluida||"").slice(0,7) === t.slice(0,7)).length;
    const avisos = [x.telefone ? "" : "sem número", x.assinatura ? "" : "sem assinatura"].filter(Boolean).join(" · ");
    return `<div class="item eq" onclick="openPessoa('${x.id}')" style="${x.ativo?"":"opacity:.55"}" title="${esc(x.email||"")}"><div class="bar ${x.papel==="admin"?"amber":"blue"}"></div><div class="main"><div class="t">${esc(x.nome)}${x.id===ME?" (eu)":""}${x.ativo?"":' <span class="badge">Desativado</span>'}${x.oculto?' <span class="badge" style="background:var(--kb-e8eef7,#e8eef7);color:var(--blue)"><i class=ico-lock></i></span>':""}${x.soRegistaMaterial?' <span class="badge">Só material</span>':""}</div><div class="s">${x.papel==="admin"?"Administrativo":`Técnico · ${pend} pend. · ${mes} concl.`}${x.telefone?` · ${esc(x.telefone)}`:""}</div>${avisos?`<div class="s warnTxt">${avisos}</div>`:""}</div></div>`;
  }).join("")}</div>
  ${VE_STOCK() ? `<div class="actions" style="margin:8px 0 4px"><button class="btn" onclick="verAcessos()"><i class=ico-lock></i>Acessos à app (só eu vejo)</button></div>` : ""}
  ${VE_STOCK() ? precosPanel() : ""}
  ${VE_STOCK() ? empresaPanel() : ""}
  ${IS_ADMIN ? `<h3>Dados</h3>
  <div class="panel" style="font-size:14px">${VE_STOCK() ? `O plano gratuito do Supabase <b>não faz cópias de segurança</b>. Faça uma cópia <b>uma vez por semana</b> e guarde o ficheiro fora do computador (pen, Google Drive, OneDrive ou e-mail para si próprio). Se um dia for preciso, os dados repõem-se a partir deste ficheiro.
    <div style="margin-top:8px;color:var(--muted)">Última cópia de segurança: <b>${ultimaCopia() ? fmtDate(ultimaCopia()) : "nunca"}</b> · Fotografias: ${Object.values(S.ots).reduce((a, o) => a + (o.fotos || []).length, 0)} (cerca de ${Math.round(Object.values(S.ots).reduce((a, o) => a + (o.fotos || []).length, 0) * 0.18)} MB de 1 000 MB gratuitos)</div>
    <div style="margin-top:6px;color:var(--muted)">O Supabase suspende projetos gratuitos sem uso durante uma semana — em férias, abra a app pelo menos uma vez por semana.</div>` : `Exportar todas as ordens de trabalho para abrir no Excel.`}
  <div class="actions" style="margin-top:10px">${VE_STOCK() ? `<button class="btn pri" onclick="backupCompleto(this)"><i class=ico-save></i>Fazer cópia de segurança</button>` : ""}<button class="btn" onclick="exportCSV()">Exportar ordens (Excel/CSV)</button></div></div>` : ""}`;
}

const VERSAO = (() => { try{ return new URL(import.meta.url).searchParams.get("v") || ""; }catch(_){ return ""; } })();
const prLogo = () => (S.empresa || {}).logo ? `<img src="${esc(S.empresa.logo)}" alt="">` : "";
// caixa em branco para apontar à mão o(s) nº(s) de lançamento no Gecond
const gecondBox = () => `<br><span class="gecl">Lançamento Gecond: <span></span></span>`;
const prMarca = () => { const e = S.empresa || {}; return e.nome ? " · " + esc(e.nome) + (e.subtitulo ? " — " + esc(e.subtitulo) : "") : ""; };
const eurIn = (val, on, ph = "0,00") => `<span class="eurin"><input inputmode="decimal" value="${val}" placeholder="${ph}" onchange="${on}"><span>€</span></span>`;
const numPt = v => v === undefined || v === null || v === "" || isNaN(Number(v)) ? "" : Number(v).toFixed(2).replace(".", ",");
let matQ = "";
function precosPanel(){
  const T = S.tarifas;
  return `<div class="duo"><div><h3>Tarifas</h3>
  <div class="panel tarifas">
    <div class="trow"><span>Mão de obra <small>por hora</small></span>${eurIn(numPt(T.hora), "setTarifa('hora', this.value)")}</div>
    <div class="trow"><span>Deslocação <small>por deslocação</small></span>${eurIn(numPt(T.deslocacao), "setTarifa('deslocacao', this.value)")}</div>
    ${tiposPanel()}
    <div class="hint">Tarifas próprias de um técnico (ex.: Duarte, 40 € + 20 €/h, sem deslocações): abra o técnico na lista acima.</div>
  </div></div>
  <div><h3>Preços dos materiais <span class="mono" style="font-weight:500">${matList().length}</span></h3>
  <div class="panel mats">
    ${gruposMat().map(g => { const nome = g; const l = matList().filter(m => grupoMat(m) === g); if(!l.length) return "";
      const ps = l.map(m => S.precos[m.codigo]).filter(v => v !== undefined && v !== null);
      const faixa = ps.length ? (Math.min(...ps) === Math.max(...ps) ? numPt(ps[0]) : numPt(Math.min(...ps)) + "–" + numPt(Math.max(...ps))) + " €" : "sem preços";
      const aberto = matOpen.has(g);
      return `<button type="button" class="mgrp2${aberto ? " on" : ""}" onclick="togMat(${esc(JSON.stringify(g))})"><span class=t><b>${esc(nome)}</b><span>${l.length} ${l.length === 1 ? "material" : "materiais"} · ${faixa}</span></span><span class="chev">›</span></button>
      ${aberto ? l.map(m => `<div class="mrow"><div class="mn" onclick="matSel=matSel==='${esc(m.codigo)}'?'':'${esc(m.codigo)}';render()"><div class="t">${esc(m.nome)}</div>${matSel === m.codigo ? `<div class="c">${esc(m.codigo)} · <button class="mx" onclick="event.stopPropagation();armMat(this,'${esc(m.codigo)}')">Retirar</button></div>
          <select class="mgsel" onclick="event.stopPropagation()" onchange="mudarGrupo('${esc(m.codigo)}', this.value)"><option value="">Mudar de grupo…</option>${gruposMat().filter(x => x !== g).map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join("")}<option value="__novo">+ Novo grupo…</option></select>${S.matFornCol ? `<input class="mforn" placeholder="Fornecedor (ex.: Leroy Merlin)" list="dl_mforn" value="${esc(m.fornecedor || "")}" onclick="event.stopPropagation()" onchange="mudarForn('${esc(m.codigo)}', this.value)">` : ""}` : (m.fornecedor ? `<div class="c">${esc(m.fornecedor)}</div>` : "")}</div>${eurIn(numPt(S.precos[m.codigo]), `setPreco('${esc(m.codigo)}', this.value)`)}</div>`).join("") : ""}`; }).join("")}
    ${dlForn()}
    <details class="mnovo"><summary>+ Novo material</summary>
      <div class="grid2" style="margin-top:8px"><label class="f" style="margin:0"><span>Código</span><input id="m_cod" placeholder="Ex.: LAMP-E27" style="text-transform:uppercase"></label>
      <label class="f" style="margin:0"><span>Descrição</span><input id="m_nome" placeholder="Ex.: Lâmpada E27"></label></div>
      <label class="f" style="margin:8px 0 0"><span>Grupo</span><select id="m_grp" onchange="onGrpSel(this.value)">${gruposMat().map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join("")}<option value="__novo">+ Novo grupo…</option></select></label>
      <label class="f" id="m_grp_novo_w" style="margin:8px 0 0;display:none"><span>Nome do novo grupo</span><input id="m_grp_novo" placeholder="Ex.: Canalização"></label>
      ${S.matFornCol ? `<label class="f" style="margin:8px 0 0"><span>Fornecedor</span><input id="m_forn" list="dl_mforn" placeholder="Onde se compra (ex.: Leroy Merlin)"></label>` : ""}
      <div class="actions" style="margin-top:8px"><span class="sp"></span><button class="btn pri sm" onclick="addMat()">Adicionar</button></div>
    </details>
  </div></div></div>`;
}
// Grupos dos materiais: campo "grupo" (nome livre). Sem o campo, deduz-se pelo código.
const GRUPOS_BASE = ["Limpeza", "Placas", "Iluminação"];
function grupoMat(m){
  if(m.grupo) return m.grupo;
  const o = Number(m.ordem) || 0;
  if(o >= 900) return "Outros"; if(o >= 300) return "Iluminação"; if(o >= 200) return "Placas"; if(o >= 100) return "Limpeza";
  const t = (m.codigo + " " + m.nome).toUpperCase();
  if(/LAMP|FOCO|LÂMPADA|LED/.test(t)) return "Iluminação";
  if(/PLACA|QUADRO|SINAL/.test(t)) return "Placas";
  if(/DET|LIX|LIMPA|DESENTUP|DETERG/.test(t)) return "Limpeza";
  return "Outros";
}
const gruposMat = () => [...new Set([...matList().map(grupoMat), ...GRUPOS_BASE])].sort((a, b) => a.localeCompare(b, "pt"));
function onGrpSel(v){ const w = document.getElementById("m_grp_novo_w"); if(w) w.style.display = v === "__novo" ? "" : "none"; if(v === "__novo") setTimeout(() => { const e = document.getElementById("m_grp_novo"); if(e) e.focus(); }, 0); }
async function mudarForn(codigo, f){
  if(!VE_STOCK()) return; f = (f || "").trim();
  const { error } = await sb.from("materiais").update({ fornecedor: f }).eq("codigo", codigo); if(error) return writeErr(error);
  S.mat[codigo] = { ...S.mat[codigo], fornecedor: f }; toast(f ? "Fornecedor: " + f + "." : "Fornecedor retirado.");
}
async function mudarGrupo(codigo, g){
  if(!VE_STOCK()) return;
  if(g === "__novo"){ g = (prompt("Nome do novo grupo:") || "").trim(); if(!g){ render(); return; } }
  if(!S.matGrupoCol){ toast("Falta preparar a base de dados para grupos novos (ficheiro GRUPOS)."); render(); return; }
  const { error } = await sb.from("materiais").update({ grupo: g }).eq("codigo", codigo); if(error) return writeErr(error);
  S.mat[codigo] = { ...S.mat[codigo], grupo: g }; matOpen.add(g); matSel = ""; render(); toast("Passou para " + g + ".");
}
let matOpen = new Set(), matSel = "";
function togMat(g){ matOpen.has(g) ? matOpen.delete(g) : matOpen.add(g); const y = scroller().scrollTop; render(); scroller().scrollTop = y; }
function armMat(btn, codigo){
  if(btn.classList.contains("arm")){ rmMat(codigo); return; }
  btn.classList.add("arm"); btn.textContent = "Confirmar retirar";
  setTimeout(() => { if(btn.isConnected){ btn.classList.remove("arm"); btn.textContent = "Retirar"; } }, 4000);
}
/* ---------- registo de acessos (só o dono vê) ---------- */
const aparelho = () => { const u = navigator.userAgent;
  const tipo = isIOS ? (/ipad/i.test(u) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "iPad" : "iPhone") : /android/i.test(u) ? "Android" : /windows/i.test(u) ? "Computador (Windows)" : /mac os/i.test(u) ? "Computador (Mac)" : "Computador";
  const app = matchMedia("(display-mode: standalone)").matches || navigator.standalone ? "app" : "navegador";
  return tipo + " · " + app; };
async function registarAcesso(){
  try{
    const k = "ultAcesso:" + ME, ult = Number(localStorage.getItem(k) || 0);
    if(Date.now() - ult < 30 * 60 * 1000) return;           // no máximo um registo a cada 30 min por aparelho
    const { error } = await sb.from("acessos").insert({ user_id: ME, aparelho: aparelho() });
    if(!error) localStorage.setItem(k, String(Date.now()));
  }catch(_){}
}
document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible" && mode === "ok") registarAcesso(); });
let acessos = null;
async function verAcessos(){
  if(!VE_STOCK()) return;
  const desde = new Date(Date.now() - 30 * 86400e3).toISOString();
  const { data, error } = await sb.from("acessos").select("*").gte("quando", desde).order("quando", { ascending: false }).limit(1000);
  if(error){ toast(/acessos/.test(error.message || "") ? "Falta preparar a base de dados (ficheiro ACESSOS)." : "Não foi possível ler os acessos."); return; }
  acessos = (data || []).filter(a => a.quando && !isNaN(Date.parse(a.quando))); abrirAcessos();
}
function abrirAcessos(filtro){
  return abrirAcessosNovo(filtro);
}
function empresaPanel(){
  return empresaPanelNovo();
}
function empresaTexto(){ empresaGuardar({ nome: val("em_nome"), subtitulo: val("em_sub") }); }
async function empresaGuardar(campos){
  if(!VE_STOCK()) return;
  const novo = { id: 1, nome: "", subtitulo: "", logo: "", ...S.empresa, ...campos }; delete novo.created_at;
  const { error } = await sb.from("empresa").upsert(novo);
  if(error){ if(/empresa/.test(error.message || "")) toast("Falta preparar a base de dados (ficheiro 07_empresa.sql)."); else writeErr(error); return; }
  S.empresa = novo; render(); toast("Guardado.");
}
function empresaLogo(inp){
  const f = inp.files && inp.files[0]; if(!f) return;
  const img = new Image(); const url = URL.createObjectURL(f);
  img.onload = () => { const h = Math.min(240, img.height); const w = Math.round(img.width * h / img.height);
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
    empresaGuardar({ logo: c.toDataURL("image/png") }); };
  img.onerror = () => toast("Não foi possível ler a imagem.");
  img.src = url;
}
// Natal: tema e mensagem de boas festas (por agora só para o Daniel ver)
// Natal: para o Daniel já; para todos a partir de 15-12-2026 às 23:59 (Lisboa = UTC no inverno); até 6 de janeiro
const NATAL_DESDE = Date.parse("2026-12-15T23:59:00Z");
const NATAL = () => !!ME && (ME === DANIEL_ID || Date.now() >= NATAL_DESDE) && today() <= "2027-01-06";
let natalVisto = false;
function natalTema(){
  const on = NATAL(); document.documentElement.classList.toggle("natal", on);
  const h1 = document.querySelector("header h1"); if(!h1) return;
  let g = h1.querySelector(".gorro");
  if(on && !g){ h1.insertAdjacentHTML("afterbegin", `<svg class="gorro" viewBox="0 0 40 30" aria-hidden="true"><path d="M6 24 C10 10 20 3 31 6 C27 9 25 14 26 22 Z" fill="#c8102e"/><circle cx="33" cy="6" r="4" fill="#fff"/><rect x="3" y="21" width="27" height="7" rx="3.5" fill="#fff"/></svg>`); }
  if(!on && g) g.remove();
}
function natalMensagem(){
  if(!NATAL() || natalVisto) return;
  // só uma vez por pessoa neste aparelho (por ano)
  const chave = "natal-msg-2026-" + ME;
  let ja = false; try{ ja = localStorage.getItem(chave) === "1"; }catch(e){}
  natalVisto = true; if(ja) return;
  try{ localStorage.setItem(chave, "1"); }catch(e){}
  const nome = (nm(ME) || "").split(" ")[0];
  const d = document.createElement("div"); d.className = "natal-msg";
  d.innerHTML = `<div class="nm-card" role="dialog" aria-label="Boas Festas">
    <div class="nm-neve" aria-hidden="true"></div>
    <svg class="nm-arv" viewBox="0 0 60 70" aria-hidden="true"><polygon points="30,4 33,11 41,11 35,16 37,24 30,19 23,24 25,16 19,11 27,11" fill="#f2b632"/><path d="M30 18 L46 40 H38 L52 58 H8 L22 40 H14 Z" fill="#1d6b45"/><rect x="26" y="58" width="8" height="9" fill="#7a4b2a"/><circle cx="24" cy="44" r="2.4" fill="#c8102e"/><circle cx="36" cy="50" r="2.4" fill="#f2b632"/><circle cx="31" cy="34" r="2.2" fill="#c8102e"/><circle cx="18" cy="54" r="2.2" fill="#f2b632"/><circle cx="42" cy="54" r="2.2" fill="#c8102e"/></svg>
    <h2>Boas Festas${nome ? ", " + esc(nome) : ""}!</h2>
    <p>Obrigado pelo trabalho e pela dedicação ao longo de 2026.</p>
    <p>A FLAT Condomínios deseja-lhe a si e à sua família um <b>Feliz Natal</b> e um <b>Próspero Ano Novo</b>.</p>
    <div class="nm-ass">FLAT Condomínios</div>
    <button class="btn dark" onclick="this.closest('.natal-msg').remove()">Obrigado!</button>
  </div>`;
  d.addEventListener("click", e => { if(e.target === d) d.remove(); });
  document.body.appendChild(d);
}
function render(){
  document.documentElement.classList.add("fundoC");
  document.documentElement.classList.toggle("v27", VIS27());
  nvAplicar();
  temaAplicar();
  natalTema();
  if(mode === "ok" && ME) snapDepois();
  renderNav(); renderWho();
  { const nv = document.getElementById("navver"); if(nv && VERSAO) nv.textContent = "Versão " + VERSAO; }
  if(mode === "login"){ $("#app").innerHTML = viewLogin(); return; }
  if(mode !== "ok"){ $("#app").innerHTML = viewEstado(); return; }
  setTimeout(natalMensagem, 600);
  if(!PREV_ON() && tab === "prev") tab = "inicio";
  if(!IS_ADMIN && tab === "equipa") tab = "inicio";
  if(tab === "stock" && !VE_STOCK()) tab = "inicio";
  if(tab === "fat" && !VE_FAT()) tab = "inicio";
  if(tab === "enc" && !ENC()) tab = "inicio";
  if(tab === "painel" && !VE_STOCK()) tab = "inicio";
  if(tab === "plano" && !(IS_ADMIN && VE_PLANO())) tab = "inicio";
  if(tab === "minhas" && !minhasAdm()) tab = IS_ADMIN ? "ordens" : "inicio";
  const v = {painel:viewPainel, inicio:viewInicio, ordens:viewOrdens, minhas:viewMinhasAdm, prev:viewPrev, condos:viewCondos, equipa:viewEquipa, stock:viewStock, enc:viewEnc, fat:viewFat, plano:viewPlano}[tab];
  const active = document.activeElement && document.activeElement.tagName === "INPUT" && document.activeElement.classList.contains("search");
  $("#app").innerHTML = v();
  if(active){ const s = $("input.search"); if(s){ s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
  if(sheetRefresh) sheetRefresh();
}
function renderListOnly(){
  const tmp = document.createElement("div");
  tmp.innerHTML = (tab === "ordens" ? viewOrdens() : tab === "minhas" ? viewMinhasAdm() : tab === "prev" ? viewPrev() : viewCondos());
  const nl = tmp.querySelector("#lst"); if(nl) $("#lst").innerHTML = nl.innerHTML;
}

/* ---------- folha (modal) ---------- */
let sheetRefresh = null;
// "Voltar" (botão do Android, gesto do iPhone, seta do browser): fecha a janela aberta; sem janela, volta ao Início; no Início sai da app.
// Cada nível é uma entrada no histórico, com o número guardado em history.state.n: 1 separador + 1 janela.
// history.back() só acontece um pouco depois de pedido. Enquanto está a caminho não se mexe no histórico; quando chega, acerta-se de novo.
// (Antes contava-se à parte: se outro ecrã abrisse nesse instante, recuava-se uma página a mais e a app fechava.)
let histEspera = 0, histT = null;
const histN = () => (history.state && history.state.n) || 0;
const histQuer = () => (tab !== "inicio" ? 1 : 0) + (tab === "condos" && czSel && NV() ? 1 : 0) + ($("#scrim").classList.contains("open") ? 1 : 0);
let histTem = histN();
function histAcerta(){
  if(histEspera) return;
  try{ while(histTem < histQuer()){ history.pushState({ n: histTem + 1 }, ""); histTem++; } }catch(e){ return; }
  clearTimeout(histT); histT = null;
  // recua só no fim do clique: fechar uma janela para abrir logo outra não mexe no histórico
  if(histTem > histQuer()) histT = setTimeout(() => {
    const d = histQuer() - histTem; if(histEspera || d >= 0) return;
    histEspera = setTimeout(() => { histEspera = 0; histTem = histN(); histAcerta(); }, 1500);   // se o aviso do browser não chegar
    history.go(d);
  }, 0);
}
window.addEventListener("popstate", () => {
  const antes = histTem; histTem = histN();
  if(histEspera){ clearTimeout(histEspera); histEspera = 0; histAcerta(); return; }
  if(histTem < antes && histTem < histQuer()){
    if($("#scrim").classList.contains("open")) hideSheet();
    else if(tab === "condos" && czSel && NV()) nvZona("");
    else { tab = "inicio"; q = ""; listMax = 50; render(); scroller().scrollTop = 0; }
  }
  histAcerta();
});
// Quando a ficha aberta se redesenha (chegou uma atualização), não se pode perder o que a pessoa
// está a escrever: guarda-se o estado dos campos e repõe-se depois.
function guardarForm(){
  const sh = document.getElementById("sheet"); if(!sh) return null; const m = {};
  for(const e of sh.querySelectorAll("input[id],select[id],textarea[id]")){
    m[e.id] = { v: e.value, c: e.checked, d: e.style.display, t: e.type };
  }
  for(const e of sh.querySelectorAll("[id][style*='display']")) if(!m[e.id]) m[e.id] = { d: e.style.display };
  const a = document.activeElement; m.__foco = a && sh.contains(a) && a.id ? { id: a.id, p: (() => { try{ return a.selectionStart; }catch(_){ return null; } })() } : null;
  return m;
}
function reporForm(m){
  if(!m) return; const sh = document.getElementById("sheet"); if(!sh) return;
  for(const [id, st] of Object.entries(m)){
    if(id === "__foco") continue; const e = document.getElementById(id); if(!e || !sh.contains(e)) continue;
    if(st.t === "checkbox" || st.t === "radio"){ if(st.c && !e.checked) e.checked = true; }
    else if(st.v !== undefined && st.v !== "" && (e.value === "" || e.tagName === "SELECT" && e.value !== st.v && !e.value)) e.value = st.v;
    if(st.d === "" && e.style.display === "none") e.style.display = "";
  }
  if(m.__foco){ const e = document.getElementById(m.__foco.id); if(e && sh.contains(e)){ try{ e.focus({ preventScroll: true }); if(m.__foco.p != null && e.setSelectionRange) e.setSelectionRange(m.__foco.p, m.__foco.p); }catch(_){} } }
  try{ condoSync(); }catch(e){}
}
function openSheet(title, html, refresh){
  nvDocar(false);
  $("#sheet").innerHTML = `<div class="top"><h4>${title}</h4><button class="x" onclick="closeSheet()" aria-label="Fechar">×</button></div><div class="body">${html}</div>`;
  $("#scrim").classList.add("open"); $("#sheet").scrollTop = 0; histAcerta();
  sheetRefresh = refresh ? () => { const m = guardarForm(); const y = $("#sheet").scrollTop; refresh(); reporForm(m); mpkSync(); $("#sheet").scrollTop = y; } : null;
}
function hideSheet(){ $("#scrim").classList.remove("open"); sheetRefresh = null; nvTrab = ""; nvDocar(false); }
function closeSheet(){ ccFimFechar(); DIAS_RASC = {}; hideSheet(); histAcerta(); }
$("#scrim").addEventListener("click", e => { if(e.target.id === "scrim") closeSheet(); });
document.addEventListener("keydown", e => { if(e.key === "Escape") closeSheet(); });
function armDelete(btn, fn){
  if(btn.classList.contains("arm")){ if(btn.dataset.busy) return; btn.dataset.busy = "1"; btn.disabled = true; btn.textContent = /desativ/i.test(btn.dataset.label || "") ? "A desativar…" : "A apagar…";
    setTimeout(() => { if(btn.isConnected){ delete btn.dataset.busy; btn.disabled = false; btn.classList.remove("arm"); btn.textContent = btn.dataset.label; } }, 8000);
    try{ fn(); }catch(e){ console.warn(e); } return; }
  if(btn.dataset.busy) return;
  if(!btn.dataset.label) btn.dataset.label = btn.textContent.trim() || "Eliminar";
  btn.classList.add("arm"); btn.textContent = "Confirmar";
  setTimeout(() => { if(btn.isConnected && !btn.dataset.busy){ btn.classList.remove("arm"); btn.textContent = btn.dataset.label; } }, 5000);
}
/* Menu normal do telemóvel (no iPhone abre a lista do próprio sistema) */
const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
// procura de prédios: se o texto bate no código ou no nome, mostra só esses; a morada (e o resto) só conta quando não há nenhum pelo nome
function procCondos(q, extra){
  const todos = condosSorted(); if(!q) return todos;
  const pNome = todos.filter(c => hit([c.codigo, c.nome].join(" "), q));
  return pNome.length ? pNome : todos.filter(c => hit([c.codigo, c.nome, c.morada, c.nif, ...(extra ? extra(c) : [])].join(" "), q));
}
const condoOptions = (sel, f) => `<option value="">— Selecione —</option>` + (() => { const l = procCondos(f); return condosSorted().filter(c => c.id === sel || l.includes(c)); })().map(c => `<option value="${c.id}" ${c.id===sel?"selected":""}>${esc(cLabel(c))}</option>`).join("");
// iPhone: lista nativa (já é compacta). Android/PC: a lista nativa ocupa o ecrã todo — usa-se a lista por baixo da caixa de procura
const condoPicker = (sel, onch) => isIOS
  ? `<div class="f"><span>Condomínio *</span><input id="f_cq" placeholder="Procurar por código, nome ou morada…" oninput="filterCondoSel(this.value)" autocomplete="off" style="margin-bottom:6px"><div id="f_cres" class="cres"></div><select id="f_condo" ${onch?'onchange="onCondoChange()"':""}>${condoOptions(sel)}</select></div>`
  : `<div class="f"><span>Condomínio *</span><input id="f_cq" class="cq1" placeholder="Escolher prédio — procurar por código, nome ou morada…" value="${esc(condoTxt(sel))}" data-sel="${sel ? 1 : ""}" oninput="this.dataset.sel='';filterCondoSel(this.value)" onfocus="if(this.dataset.sel){this.select();}filterCondoSel(this.dataset.sel?'':this.value)" onblur="setTimeout(() => { const r = document.getElementById('f_cres'); if(r && document.activeElement !== this) r.innerHTML = ''; condoSync(); }, 250)" autocomplete="off"><div id="f_cres" class="cres lista" style="margin-top:6px"></div><select id="f_condo" style="display:none" ${onch?'onchange="onCondoChange()"':""}>${condoOptions(sel)}</select></div>`;
const condoTxt = id => id && S.condos[id] ? (S.condos[id].codigo ? S.condos[id].codigo + " — " : "") + S.condos[id].nome : "";
// mostra o prédio escolhido na própria caixa de procura (só no Android/PC)
function condoSync(){ if(isIOS) return; const q = $("#f_cq"), s = $("#f_condo"); if(!q || !s || document.activeElement === q) return; q.value = condoTxt(s.value); q.dataset.sel = s.value ? "1" : ""; }
function condoAbrir(){ const q = $("#f_cq"); if(q) q.focus(); }
function filterCondoSel(v){
  const s = $("#f_condo"); if(!s) return; const cur = s.value; s.innerHTML = condoOptions(cur, v);
  const res = $("#f_cres"); const q = (v || "").trim();
  const todos = !q && !isIOS && document.activeElement === $("#f_cq");
  const found = q ? procCondos(q) : todos ? condosSorted() : [];
  if(q && found.length === 1 && !cur){ escolherCondo(found[0].id); return; }
  if(todos && res){ res.innerHTML = found.map(c => `<button type="button" onmousedown="event.preventDefault()" onclick="escolherCondo('${c.id}')"><b class="mono">${esc(c.codigo || "")}</b> ${esc(c.nome)}<small>${esc(c.morada || "")}</small></button>`).join(""); return; }
  if(res) res.innerHTML = !q ? "" : found.length ? found.slice(0, 8).map(c => `<button type="button" onclick="escolherCondo('${c.id}')"><b class="mono">${esc(c.codigo || "")}</b> ${esc(c.nome)}<small>${esc(c.morada || "")}</small></button>`).join("") + (found.length > 8 ? `<div class="mais">Mais ${found.length - 8} — escreva mais letras para afinar.</div>` : "") : `<div class="mais">Nenhum condomínio encontrado.</div>`;
}
function escolherCondo(id){
  const s = $("#f_condo"); if(!s) return;
  s.innerHTML = condoOptions(id); s.value = id; if(s.onchange) s.onchange();
  const res = $("#f_cres"); if(res) res.innerHTML = "";
  const qi = $("#f_cq"); if(qi){ qi.value = ""; qi.blur(); } condoSync(); if(isIOS && qi) qi.value = "";
}
const equipOptions = (condoId, sel) => {
  const list = Object.values(S.equip).filter(e => e.condoId === condoId).sort((a,b)=>a.nome.localeCompare(b.nome, "pt"));
  return `<option value="">${condoId ? "— Nenhum (área comum / geral) —" : "— Escolha primeiro o condomínio —"}</option>` + list.map(e => `<option value="${e.id}" ${e.id===sel?"selected":""}>${esc(e.nome)}${e.local?" — "+esc(e.local):""}</option>`).join("");
};
const pessoasAgrupadas = sel => { const opt = t => `<option value="${t.id}" ${t.id===sel?"selected":""}>${esc(t.nome)}</option>`; const tec = tecnicos().filter(t => t.papel !== "admin"), adm = tecnicos().filter(t => t.papel === "admin");
  return (tec.length ? `<optgroup label="Técnicos">${tec.map(opt).join("")}</optgroup>` : "") + (adm.length ? `<optgroup label="Administrativos">${adm.map(opt).join("")}</optgroup>` : ""); };
const techOptions = sel => `<option value="">— Por atribuir —</option>` + pessoasAgrupadas(sel) + (sel && !(S.equipa[sel] && S.equipa[sel].ativo) ? `<option value="${esc(sel)}" selected>${esc(nm(sel))}</option>` : "");
/* Zona / fração: sugere as frações e os condóminos registados no prédio escolhido */
/* Condómino: menu do próprio telemóvel com os condóminos do prédio; preenche a fração e o "Pedido por" */
const fracK = f => String(f || "").trim().replace(/^(cave|garagem|-\d)/i, "0$1").replace(/^r\s*\/?\s*c\b/i, "00");
const cdmOpts = (cid, sel) => { const lst = Object.values(S.cdm).filter(x => x.condoId === cid && (x.fracao || x.nome))
    .sort((a, b) => (a.fracao ? 0 : 1) - (b.fracao ? 0 : 1) || fracK(a.fracao).localeCompare(fracK(b.fracao), "pt", {numeric:true}) || (a.nome || "").localeCompare(b.nome || "", "pt"));
  // escritório: pode acrescentar quem falta e vê logo quem não tem telemóvel para o SMS
  const sem = IS_ADMIN && SMS_ON();
  return lst.length || (IS_ADMIN && cid) ? `<option value="">— Escolher condómino —</option>` + (IS_ADMIN ? `<option value="+">+ Não está na lista — acrescentar</option>` : "")
    + lst.map(x => `<option value="${x.id}"${x.id === sel ? " selected" : ""}>${esc([x.fracao, x.nome].filter(Boolean).join(" — "))}${sem && !smsMovel(x.telefone) ? " (sem telemóvel)" : ""}</option>`).join("") : ""; };
function cdmPor(id){
  const x = S.cdm[id]; if(!x) return;
  const inp = $("#f_zona"); if(inp){ if(x.fracao){ inp.value = x.fracao; inp.dataset.auto = x.fracao; } else if(inp.dataset.auto && inp.value === inp.dataset.auto){ inp.value = ""; inp.dataset.auto = ""; } }
  const sol = $("#f_sol"); if(sol && x.nome) sol.value = x.nome + (x.fracao ? " (" + x.fracao + ")" : "");
}
/* ---------- SMS ao condómino que reportou, quando a ocorrência fecha ----------
   A base de dados (supabase/48_sms.sql) põe o SMS na fila ao fechar e tira-o ao reabrir; um programa no PC do escritório (sms/enviar.ps1) envia-o. */
const SMS_ON = () => !!(S.smsCfg && S.smsCfg.ligado);
async function smsLer(){ try{ const { data } = await sb.from("sms_config").select("*").eq("id", 1).maybeSingle(); if(data){ const a = JSON.stringify(S.smsCfg || null), c = fromRow(data);
  // o PC pode estar desligado: só é problema se houver SMS que já deviam ter saído
  if(c.ligado && VE_STOCK()){ const { data: p } = await sb.from("sms_fila").select("id").eq("estado", "espera").lte("enviar_apos", new Date(Date.now() - 20 * 60000).toISOString()).limit(1); c.presos = !!(p && p.length); }
  S.smsCfg = c; if(a !== JSON.stringify(S.smsCfg) && tab === "inicio") render(); } }catch(_){} }
// igual a sms_movel() na base de dados: o primeiro telemóvel português da ficha
const smsMovel = t => { for(const p of String(t || "").split(/\s*[/;,]\s*|\s{2,}/)){ const m = /^(?:\+351|00351|351)?(9[1236]\d{7})$/.exec(p.replace(/[^0-9+]/g, "")); if(m) return m[1]; } return ""; };
const smsNum = n => String(n || "").replace(/(...)(...)(...)/, "$1 $2 $3");
// nova ocorrência / editar: o que acontece com o condómino escolhido em "Quem reportou"
function smsInfo(cdm, ligado, oid){
  const b = $("#f_sms"); if(!b) return; const x = S.cdm[cdm], o = oid ? S.ots[oid] : null;
  if(cdm === "+"){ b.innerHTML = `<div class="rep" style="font-size:13.5px"><b>Acrescentar à lista deste prédio</b>
    <div class="grid2" style="margin-top:8px"><label class="f"><span>Nome *</span><input id="f_knome"></label><label class="f"><span>Fração</span><input id="f_kfr" placeholder="Ex.: 1º Esq Frt"></label></div>
    <label class="f"><span>Telemóvel</span><input id="f_ktel" type="tel" inputmode="tel"></label>
    <div class="actions" style="margin:0"><span class="sp"></span><button type="button" class="btn sm" onclick="cdmNovo('${esc(oid || "")}')">Guardar na lista</button></div></div>`; return; }
  if(!x || !SMS_ON() || (o && (o.smsPode === false || o.estado === "concluida"))){ b.innerHTML = ""; return; }
  const t = smsMovel(x.telefone);
  b.innerHTML = t ? `<div class="pf-list" style="margin-bottom:12px"><label class="otog"><span class=t><b>Avisar por SMS quando fechar</b><small>${esc(x.nome || x.fracao)} · ${smsNum(t)}</small></span><input type="checkbox" id="f_smson" ${ligado === false ? "" : "checked"}></label></div>`
    : `<div class="rep am" style="font-size:13.5px"><b>Sem telemóvel na ficha</b> — não recebe SMS.<div style="display:flex;gap:8px;margin-top:8px"><input id="f_smstel" type="tel" inputmode="tel" placeholder="Telemóvel" aria-label="Telemóvel do condómino" style="flex:1;min-width:0"><button type="button" class="btn sm" onclick="smsTel('${esc(cdm)}','${esc(oid || "")}')">Guardar na ficha</button></div></div>`;
}
const comMovel = (x, t) => ({ ...x, telefone: [smsNum(t), x.telefone].filter(Boolean).join(" / ") });
function smsTel(cdm, oid){
  const x = S.cdm[cdm], t = smsMovel(val("f_smstel")); if(!x) return false;
  if(!t){ toast("Escreva um telemóvel com 9 algarismos."); return false; }
  put("cdm", comMovel(x, t), true); cdmEscolher(cdm, oid); toast("Telemóvel guardado na ficha."); return true;
}
// refaz a lista de "Quem reportou" com esta pessoa escolhida
function cdmEscolher(id, oid){ const s = $("#f_cdm"); if(s) s.innerHTML = cdmOpts(val("f_condo"), id); smsInfo(id, true, oid); }
// "Não está na lista": cria a ficha no prédio (ou usa a que já existe com o mesmo nome e fração) e escolhe-a
function cdmNovo(oid){
  const condoId = val("f_condo"), nome = val("f_knome"), fracao = val("f_kfr"), tel = val("f_ktel"), t = smsMovel(tel), n = v => norm(String(v || "").trim());
  if(!condoId) return false;
  if(!nome){ toast("Indique o nome de quem reportou."); return false; }
  if(tel && !t && tel.replace(/\D/g, "").length < 9){ toast("O número não está completo."); return false; }
  let x = Object.values(S.cdm).find(k => k.condoId === condoId && n(k.nome) === n(nome) && n(k.fracao) === n(fracao));
  if(x){ if(t && !smsMovel(x.telefone)) put("cdm", x = comMovel(x, t), true); }
  else put("cdm", x = { id: newId(), condoId, fracao, nome, telefone: t ? smsNum(t) : tel, email: "", notas: "Acrescentado por " + nm(ME) + " em " + fmtDate(today()) }, true);
  cdmEscolher(x.id, oid); cdmPor(x.id); toast("Guardado na lista do prédio."); return true;
}
// ao criar ou guardar a ordem: não perder o que ficou escrito sem carregar em "Guardar" (false = falta corrigir)
function cdmPendente(oid){
  const s = $("#f_cdm"); if(!IS_ADMIN || !s) return true;
  if(s.value === "+"){ if(val("f_knome") || val("f_kfr") || val("f_ktel")) return cdmNovo(oid); const o = S.ots[oid] || {}; s.value = o.cdmId || ""; smsInfo(o.cdmId, o.smsAvisar, oid); return true; }
  return $("#f_smstel") && val("f_smstel") ? smsTel(s.value, oid) : true;
}
// ficha da ordem fechada: o SMS que vai sair, ou o que aconteceu com ele
const SMSF = {}; let sheetOrdem = "";
async function smsOrdem(id){
  const o = S.ots[id]; if(!IS_ADMIN || !o || !o.cdmId || o.estado !== "concluida") return;
  try{ const { data } = await sb.from("sms_fila").select("*").eq("ordem_id", id).maybeSingle(); const n = data ? fromRow(data) : null;
    if(JSON.stringify(n) !== JSON.stringify(SMSF[id] || null)){ SMSF[id] = n; if(sheetOrdem === id) render(); } }catch(_){}
}
const smsHora = d => { const t = new Date(d); return t.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }); };
const smsDia = d => { const k = iso(new Date(d)); return k === today() ? "hoje" : fmtCurta(k); };
// hora a que sai: 30 minutos depois de fechar, só entre as 9h e as 20h
function smsQuando(d){ const t = new Date(d), h = t.getHours(); if(t < new Date()) t.setTime(Date.now()); if(h >= 20){ t.setDate(t.getDate() + 1); t.setHours(9, 0); } else if(h < 9) t.setHours(9, 0); const k = iso(t); return (k === today() ? "hoje" : k === addDays(today(), 1) ? "amanhã" : fmtCurta(k)) + " às " + smsHora(t); }
function smsPanel(o, id){
  const f = SMSF[id]; if(!IS_ADMIN || !f || o.estado !== "concluida") return "";
  if(f.estado === "espera") return `<div class="panel"><b>SMS para ${esc(f.nome)}</b><div style="font-size:13.5px;color:var(--muted);margin:4px 0 8px">Sai ${smsQuando(f.enviarApos)}. Se foi engano, reabra a ordem ou cancele antes.${f.erro ? `<br><span class="warnTxt">Ainda não saiu: ${esc(f.erro)}.</span>` : ""}</div>
    <div style="font-size:13.5px;background:var(--kb-f3efe7,#f3efe7);border-radius:10px;padding:10px">${esc(f.texto)}</div><div class="actions" style="margin:10px 0 0"><span class="sp"></span><button class="btn" onclick="smsCancelar('${id}')">Não enviar</button></div></div>`;
  if(f.estado === "a_enviar") return `<div class="panel"><b>SMS para ${esc(f.nome)}</b> a ser enviado…</div>`;
  if(f.estado === "enviado") return `<div class="panel svc ok"><i class=ico-check></i><b>SMS enviado</b> a ${esc(f.nome)} ${smsDia(f.enviadoEm)} às ${smsHora(f.enviadoEm)}</div>`;
  return `<div class="rep am" style="font-size:13.5px"><b>${f.estado === "cancelado" ? "SMS cancelado" : "SMS não confirmado"}</b> — ${esc(f.nome)}${f.erro ? ": " + esc(f.erro) : ""}.</div>`;
}
async function smsCancelar(id){
  const { data, error } = await sb.rpc("sms_cancelar", { oid: id }); if(error){ writeErr(error); return; }
  toast(data ? "SMS cancelado." : "Já não dá para cancelar: o SMS já saiu ou já estava cancelado."); smsOrdem(id);
}
// Início (só o dono): o programa do PC deixou de responder
const smsParado = () => { const h = new Date().getHours(); return SMS_ON() && S.smsCfg.presos && h >= 9 && h < 20 && (!S.smsCfg.ultimoContacto || Date.now() - new Date(S.smsCfg.ultimoContacto).getTime() > 20 * 60000); };
const smsAviso = () => !VE_STOCK() || !SMS_ON() || !(smsParado() || S.smsCfg.aparelhoErro) ? "" : `<div class="note" style="display:flex;gap:10px;align-items:center;justify-content:space-between"><span>${smsParado() ? "Os SMS aos condóminos estão parados: o PC que os envia está desligado ou sem ligação." : "Os SMS aos condóminos não estão a sair: " + esc(S.smsCfg.aparelhoErro) + "."}</span><button class="btn sm" onclick="openSms()">Ver</button></div>`;
/* só o dono: ligar/desligar, teste, chave do computador e últimos SMS */
async function openSms(chave){
  if(!VE_STOCK()) return; const [, r] = await Promise.all([smsLer(), sb.from("sms_fila").select("*").order("id", { ascending: false }).limit(30)]);
  const c = S.smsCfg; if(!c){ toast("Falta preparar a base de dados."); return; }
  const l = ((r && r.data) || []).map(fromRow), vivo = c.ultimoContacto && Date.now() - new Date(c.ultimoContacto).getTime() < 5 * 60000;
  const est = { espera: ["por enviar", "b-amber"], a_enviar: ["a enviar", "b-amber"], enviado: ["enviado", "b-green"], falhou: ["não confirmado", "b-red"], cancelado: ["cancelado", ""] };
  openSheet("SMS aos condóminos", `
    <div class="pf-list" style="margin-bottom:8px"><label class="otog"><span class=t><b>Enviar SMS ao fechar</b><small>ao condómino que reportou, 30 minutos depois, das 9h às 20h</small></span><input type="checkbox" ${c.ligado ? "checked" : ""} onchange="smsLigar(this)"></label></div>
    <div class="mini" style="margin-top:0">Só para ocorrências novas com "Quem reportou" escolhido. Desligar cancela os que estão à espera.</div>
    <h3 class="sech">Computador que envia</h3>
    <div class="pf-list" style="margin-bottom:12px"><div class="pf-row"><span class=t><b>${vivo ? "Ligado" : c.ultimoContacto ? "Desligado" : "Ainda não instalado"}</b><span>${c.ultimoContacto ? "último contacto " + smsDia(c.ultimoContacto) + " às " + smsHora(c.ultimoContacto) : "falta instalar o programa"}${c.aparelhoErro ? " · " + esc(c.aparelhoErro) : ""}</span></span></div>
      <button type="button" class="pf-row" onclick="smsChave(this)"><span class=t><b>Criar chave para o computador</b><span>para instalar; a chave anterior deixa de servir</span></span><span class="chev">›</span></button></div>
    <div class="mini" style="margin-top:0">Se estiver desligado ou suspenso, os SMS esperam e saem quando voltar.</div>
    ${chave ? `<div class="panel"><b>Chave nova</b><div class="mono" style="word-break:break-all;margin:6px 0;font-size:13px">${esc(chave)}</div><div class="mini" style="margin:0 0 8px">Só aparece agora. Copie-a para o computador e não a mande a ninguém.</div><button class="btn sm" onclick="copyText('${esc(chave)}')">Copiar</button></div>` : ""}
    <h3 class="sech">Teste</h3>
    <div class="panel"><label class="f" style="margin-bottom:8px"><span>Enviar um SMS de teste para</span><input id="sms_t" type="tel" inputmode="tel" value="${esc(smsNum(smsMovel((S.equipa[ME] || {}).telefone)))}" placeholder="Telemóvel"></label><button class="btn" onclick="smsTeste()">Enviar teste</button><div class="mini" style="margin-bottom:0">Funciona com o envio desligado.</div></div>
    <h3 class="sech">Últimos SMS</h3>
    ${l.length ? `<div class="pf-list">${l.map(f => { const o = f.ordemId && S.ots[f.ordemId], e = est[f.estado] || [f.estado, ""]; return `<${o ? "button type=button" : "div"} class="pf-row"${o ? ` onclick="openOt('${esc(f.ordemId)}')"` : ""}><span class=t><b>${o ? esc(numOt(o)) + " · " : ""}${esc(f.nome)}</b><span>${smsNum(f.numero)} · ${smsDia(f.enviadoEm || f.criadoEm)} às ${smsHora(f.enviadoEm || f.criadoEm)}${f.erro ? " · " + esc(f.erro) : ""}</span></span><span class="badge ${e[1]}">${e[0]}</span></${o ? "button" : "div"}>`; }).join("")}</div>` : `<div class="mini">Ainda não há nenhum.</div>`}
    <div class="ofoot"><button class="btn" onclick="openSms()">Atualizar</button><button class="btn pri" onclick="closeSheet()">Fechar</button></div>`);
}
async function smsLigar(el){
  const v = el.checked; el.disabled = true; const { error } = await sb.rpc("sms_ligar", { v }); el.disabled = false;
  if(error){ el.checked = !v; writeErr(error); return; } S.smsCfg = { ...S.smsCfg, ligado: v }; toast(v ? "Envio de SMS ligado." : "Envio de SMS desligado."); render();
}
async function smsTeste(){ const { error } = await sb.rpc("sms_teste", { num: val("sms_t") }); if(error){ toast(error.message || "Não foi possível."); return; } toast("Teste pedido. Deve chegar em um ou dois minutos."); openSms(); }
async function smsChave(b){
  if(S.smsCfg.ultimoContacto && !b.classList.contains("arm")){ b.classList.add("arm"); b.querySelector("span span").textContent = "O programa instalado deixa de enviar. Toque outra vez para confirmar."; return; }
  const { data, error } = await sb.rpc("sms_nova_chave"); if(error){ writeErr(error); return; } openSms(data);
}
function onCondoChange(){ repDesenhar(); { const w = $("#f_cdm_w"), c = $("#f_cdm"); if(w && c){ const h = cdmOpts(val("f_condo")); c.innerHTML = h; w.hidden = !h; smsInfo(""); } } const s = $("#f_eq"); if(s) s.innerHTML = equipOptions(val("f_condo"), "");
  const t = $("#f_tec"); const r = respZona(val("f_condo"));
  if(t && r && (!t.value || t.dataset.auto === "1")){ t.value = r; t.dataset.auto = "1"; const h = $("#f_tec_h"); if(h) h.textContent = "Responsável da zona " + localidade(S.condos[val("f_condo")]) + "."; } }

/* ---------- perfil próprio ---------- */
// Modo escuro: escolha guardada neste telemóvel ("auto" segue o telemóvel). Por agora só para o Daniel (VIS27).
const temaEscolha = () => { try{ return localStorage.getItem("tema") || "auto"; }catch(e){ return "auto"; } };
const temaMQ = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
function temaAplicar(){
  const t = temaEscolha();
  const dk = ((!!ME && VIS27()) || nvEntrada()) && (t === "escuro" || (t === "auto" && !!(temaMQ && temaMQ.matches)));
  document.documentElement.classList.toggle("dk", dk);
}
if(temaMQ){ try{ temaMQ.addEventListener("change", temaAplicar); }catch(e){ try{ temaMQ.addListener(temaAplicar); }catch(_){} } }
function setTema(t){ try{ localStorage.setItem("tema", t); }catch(e){} temaAplicar(); openPerfil(); }
function openPerfil(){
  const me = S.equipa[ME] || {};
  const ini = String(me.nome || me.email || "?").trim().split(/\s+/).filter(Boolean);
  const iniciais = ((ini[0] || "?")[0] + (ini.length > 1 ? ini[ini.length - 1][0] : "")).toUpperCase();
  const row = (ic, cor, tit, sub, fim, onc, cls) => `<${onc ? "button" : "div"} class="pf-row ${cls || ""}"${onc ? ` onclick="${onc}"` : ""}><span class="ic ${cor}"><i class=${ic}></i></span><span class=t>${tit}${sub ? `<span>${sub}</span>` : ""}</span>${fim || ""}${onc && !cls ? `<span class=chev>›</span>` : ""}</${onc ? "button" : "div"}>`;
  const dado = (rot, v) => `<span>${rot}</span><b>${v ? esc(v) : `<em>Por preencher</em>`}</b>`;
  openSheet("O meu perfil", `
    <div class=pf-hero><div class=pf-av>${esc(iniciais)}</div><div class=pf-who><b>${esc(me.nome || "")}</b><div class=m>${esc(me.email || "")}</div><span class="badge ${IS_ADMIN ? "b-amber" : "b-blue"}">${IS_ADMIN ? "Administrativo" : "Técnico"}</span></div></div>
    <h3>Os meus dados</h3>
    <div class=pf-list>
      ${row("ico-user", "c-grey", dado("Nome", me.nome), "", "", "openPerfilDados('p_nome')")}
      ${row("ico-phone", "c-green", dado("Telemóvel (WhatsApp)", me.telefone), "", "", "openPerfilDados('p_tel')")}
    </div>
    <h3>Este telemóvel</h3>
    <div class=pf-list>
      ${row("ico-bell", "c-amber", "<b>Notificações</b>", pushOn ? "Recebe avisos de ordens novas" : "Desativadas neste telemóvel", pushOn ? `<span class=pf-ok>Ativas</span>` : `<span class="btn sm pri" onclick="event.stopPropagation();enablePush()">Ativar</span>`)}
    </div>
    ${VIS27() ? `<h3>Aspeto</h3>
    <div class="seg" style="margin-bottom:14px">${[["auto", "Automático"], ["claro", "Claro"], ["escuro", "Escuro"]].map(([k, l]) => `<button class="${temaEscolha() === k ? "on" : ""}" onclick="setTema('${k}')">${l}</button>`).join("")}</div>
    <div style="font-size:12.5px;color:var(--muted);margin:-8px 2px 14px">Automático segue o modo claro ou escuro do telemóvel.</div>
    ${IS_ADMIN ? `<div class=pf-list style="margin-bottom:14px">${row("ico-worker", "c-grey", "<b>Ver o ecrã do técnico</b>", "O novo «Hoje», só para ver", "", "openNvTec()")}</div>` : ""}` : ""}
    <h3>Relatórios</h3>
    <div class=pf-list>
      ${row("ico-sign", "c-blue", "<b>Assinatura</b>", me.assinatura ? "Nos relatórios impressos" : "Ainda não tem assinatura", me.assinatura ? `<img class=pf-sig src="${esc(me.assinatura)}" alt="">` : `<span class=pf-warn>Assinar</span>`, "openPerfilAss()")}
    </div>
    ${VE_STOCK() ? `<h3>Condóminos</h3>
    <div class=pf-list>${row("ico-users", "c-blue", "<b>Atualizar condóminos</b>", "Com as listas do Gecond", "", "openAtualizarCdm()")}${S.smsCfg ? row("ico-phone", "c-green", "<b>SMS aos condóminos</b>", S.smsCfg.ligado ? "Ligado — avisa quem reportou quando fecha" : "Desligado", "", "openSms()") : ""}</div>` : ""}
    <h3>Segurança</h3>
    <div class=pf-list>
      ${row("ico-lock", "c-grey", "<b>Mudar palavra-passe</b>", "", "", "openPerfilPw()")}
      ${row("ico-swap", "c-red", "<b>Terminar sessão</b>", "", "", "logout()", "red")}
    </div>
    ${VERSAO ? `<div class=pf-ver>Versão ${esc(VERSAO)}</div>` : ""}`);
}
const perfilTit = t => `<button class=pf-back onclick="openPerfil()" aria-label="Voltar ao perfil">‹</button>${t}`;
function openPerfilDados(foco){
  const me = S.equipa[ME] || {};
  openSheet(perfilTit("Os meus dados"), `
    <label class="f"><span>Nome</span><input id="p_nome" value="${esc(me.nome)}"></label>
    <label class="f"><span>Telemóvel (WhatsApp)</span><input id="p_tel" type="tel" inputmode="tel" value="${esc(me.telefone)}" placeholder="9xx xxx xxx"></label>
    <div class="actions"><button class="btn" onclick="openPerfil()">Cancelar</button><span class="sp"></span><button class="btn pri" onclick="savePerfil()">Guardar</button></div>`);
  if(foco) setTimeout(() => { const i = document.getElementById(foco); if(i) i.focus(); }, 60);
}
function openPerfilAss(){
  const me = S.equipa[ME] || {};
  openSheet(perfilTit("Assinatura"), `
    ${me.assinatura ? `<div class=pf-card><h5>Assinatura atual</h5><div class=pf-sigbig><img src="${esc(me.assinatura)}" alt=""></div></div>` : ""}
    <div class=pf-card><h5>${me.assinatura ? "Nova assinatura" : "Assinar"}</h5>
      <div style="font-size:13px;color:var(--muted);margin-bottom:8px">Assine com o dedo (ou com o rato) dentro do quadro. A assinatura é colocada nos relatórios impressos das suas ordens.</div>
      <canvas id="sigPad" style="width:100%;height:190px;background:var(--kb-ffffff,#fff);border:1px dashed #b9b2a4;border-radius:10px;touch-action:none;display:block"></canvas>
      <div class="actions" style="margin-top:10px"><button class="btn" onclick="sigClear()">Limpar</button><span class="sp"></span><button class="btn pri" onclick="sigSave()">Guardar assinatura</button></div>
    </div>
    ${me.assinatura ? `<button class="btn danger pf-wide" onclick="armDelete(this, sigRemove)">Apagar assinatura</button>` : ""}`);
  setTimeout(sigInit, 50);
}
function openPerfilPw(){
  openSheet(perfilTit("Palavra-passe"), `
    <label class="f"><span>Nova palavra-passe</span><input id="p_pw" type="password" autocomplete="new-password" placeholder="Pelo menos 6 caracteres"></label>
    <div class="actions"><button class="btn" onclick="openPerfil()">Cancelar</button><span class="sp"></span><button class="btn pri" onclick="changePw()">Mudar palavra-passe</button></div>`);
  setTimeout(() => { const i = document.getElementById("p_pw"); if(i) i.focus(); }, 60);
}
/* ---------- assinatura ---------- */
let sigDrawn = false;
function sigInit(){
  const c = document.getElementById("sigPad"); if(!c) return;
  const r = c.getBoundingClientRect(), dpr = Math.max(1, window.devicePixelRatio || 1);
  if(r.width < 20 || r.height < 20){ if((sigInit.n = (sigInit.n || 0) + 1) < 40) setTimeout(sigInit, 150); return; } sigInit.n = 0;
  c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
  const ctx = c.getContext("2d"); ctx.scale(dpr, dpr); ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0b2a6b";
  sigDrawn = false; let down = false, last = null;
  const pos = e => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.onpointerdown = e => { down = true; c.setPointerCapture(e.pointerId); last = pos(e); ctx.beginPath(); ctx.arc(last[0], last[1], 1.1, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); sigDrawn = true; e.preventDefault(); };
  c.onpointermove = e => { if(!down) return; const p = pos(e); ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); last = p; e.preventDefault(); };
  c.onpointerup = c.onpointercancel = () => { down = false; };
}
function sigClear(){ const c = document.getElementById("sigPad"); if(!c) return; c.getContext("2d").clearRect(0, 0, c.width, c.height); sigDrawn = false; }
// Assinatura escrita a subir/descer: endireita-a (só se for alongada, tipo nome escrito, e inclinada 3°–40°)
function sigEndireitar(c){
  const ctx = c.getContext("2d"); const { width: w, height: h } = c; const d = ctx.getImageData(0, 0, w, h).data;
  let n = 0, sx = 0, sy = 0; const pts = [];
  for(let y = 0; y < h; y += 2) for(let x = 0; x < w; x += 2) if(d[(y * w + x) * 4 + 3] > 10){ pts.push(x, y); sx += x; sy += y; n++; }
  if(n < 30) return c;
  const mx = sx / n, my = sy / n; let xx = 0, yy = 0, xy = 0;
  for(let i = 0; i < pts.length; i += 2){ const dx = pts[i] - mx, dy = pts[i + 1] - my; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
  const th = 0.5 * Math.atan2(2 * xy, xx - yy); // ângulo da direção principal (radianos, y para baixo)
  const tr = (xx + yy) / 2, df = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy); const along = Math.sqrt((tr + df) / Math.max(tr - df, 1e-6));
  const graus = Math.abs(th * 180 / Math.PI);
  if(along < 3 || graus < 3 || graus > 40) return c;
  const cos = Math.abs(Math.cos(th)), sin = Math.abs(Math.sin(th));
  const o = document.createElement("canvas"); o.width = Math.ceil(w * cos + h * sin); o.height = Math.ceil(w * sin + h * cos);
  const g = o.getContext("2d"); g.translate(o.width / 2, o.height / 2); g.rotate(-th); g.drawImage(c, -w / 2, -h / 2);
  return o;
}
function sigTrim(c){
  c = sigEndireitar(c);
  const ctx = c.getContext("2d"); const { width: w, height: h } = c; const d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for(let y = 0; y < h; y++) for(let x = 0; x < w; x++) if(d[(y * w + x) * 4 + 3] > 10){ if(x < x0) x0 = x; if(x > x1) x1 = x; if(y < y0) y0 = y; if(y > y1) y1 = y; }
  if(x1 < 0) return null;
  const pad = 6; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1; const k = Math.min(1, 600 / cw, 220 / ch);
  const o = document.createElement("canvas"); o.width = Math.max(1, Math.round(cw * k)); o.height = Math.max(1, Math.round(ch * k));
  o.getContext("2d").drawImage(c, x0, y0, cw, ch, 0, 0, o.width, o.height);
  return o.toDataURL("image/png");
}
async function sigSave(){
  const c = document.getElementById("sigPad"); if(!c || !sigDrawn){ toast("Assine primeiro dentro do quadro."); return; }
  const url = sigTrim(c); if(!url){ toast("Assine primeiro dentro do quadro."); return; }
  const { error } = await sb.from("perfis").update({ assinatura: url }).eq("id", ME);
  if(error) return writeErr(error);
  S.equipa[ME] = { ...S.equipa[ME], assinatura: url }; toast("Assinatura guardada."); openPerfil();
}
async function sigRemove(){
  const { error } = await sb.from("perfis").update({ assinatura: "" }).eq("id", ME);
  if(error) return writeErr(error);
  S.equipa[ME] = { ...S.equipa[ME], assinatura: "" }; toast("Assinatura apagada."); openPerfil();
}
async function savePerfil(){
  const me = S.equipa[ME]; const nome = val("p_nome"); const telefone = val("p_tel");
  if(!nome){ toast("Indique o nome."); return; }
  if(telefone && waNum(telefone).length < 11){ toast("Número inválido."); return; }
  const { error } = await sb.from("perfis").update({ nome, telefone }).eq("id", ME);
  if(error) return writeErr(error);
  S.equipa[ME] = { ...me, nome, telefone }; render(); openPerfil(); toast("Perfil guardado.");
}
async function changePw(){
  const pw = $("#p_pw").value; if(pw.length < 6){ toast("Use pelo menos 6 caracteres."); return; }
  const { error } = await sb.auth.updateUser({ password: pw });
  if(error) toast("Não foi possível mudar: " + error.message); else { openPerfil(); toast("Palavra-passe alterada."); }
}

/* ---------- gestão da equipa (administrativos) ---------- */
const randPw = () => { const a = "abcdefghjkmnpqrstuvwxyz23456789"; let s = ""; const r = crypto.getRandomValues(new Uint8Array(10)); for(const x of r) s += a[x % a.length]; return s; };
async function callUsers(body){
  const { data, error } = await sb.functions.invoke("gerir-utilizadores", { body });
  if(error){ let msg = error.message, st = 0; try{ st = error.context.status; const j = await error.context.json(); msg = j.erro || msg; }catch(e){}
    if(st === 401 || /sess[aã]o inv[aá]lida/i.test(msg)) msg = "A sessão terminou neste aparelho — saia e volte a entrar.";
    throw new Error(msg); }
  if(data && data.erro) throw new Error(data.erro);
  return data;
}
function newUser(){
  if(!GERE_CONTAS()) return;
  openSheet("Novo utilizador", `
    <label class="f"><span>Nome *</span><input id="u_nome" placeholder="Ex.: João Silva"></label>
    <label class="f"><span>E-mail *</span><input id="u_email" type="email" placeholder="usado para entrar na aplicação"></label>
    <div class="grid2"><label class="f"><span>Telemóvel</span><input id="u_tel" type="tel" placeholder="9xx xxx xxx"></label>
    <label class="f"><span>Perfil</span><select id="u_papel"><option value="tec">Técnico</option><option value="admin">Administrativo</option></select></label></div>
    <label class="f"><span>Palavra-passe inicial</span><input id="u_pw" value="${randPw()}"></label>
    <p style="font-size:13px;color:var(--muted);margin-top:-4px">A pessoa pode mudá-la depois em "O meu perfil".</p>
    <div class="actions"><span class="sp"></span><button class="btn" onclick="closeSheet()">Cancelar</button><button class="btn pri" id="u_btn" onclick="createUser()">Criar conta</button></div>`);
}
async function createUser(){
  const nome = val("u_nome"), email = val("u_email").toLowerCase(), telefone = val("u_tel"), papel = val("u_papel"), password = val("u_pw");
  if(!nome || !email){ toast("Preencha o nome e o e-mail."); return; }
  const btn = $("#u_btn"); btn.disabled = true; btn.textContent = "A criar…";
  try{
    await callUsers({ acao: "criar", nome, email, telefone, papel, password });
    const { data } = await sb.from("perfis").select("*"); if(data) S.equipa = Object.fromEntries(data.map(p => [p.id, fromRow(p)]));
    render(); showCredentials(nome, email, password, telefone);
  }catch(e){ btn.disabled = false; btn.textContent = "Criar conta"; toast(e.message); }
}
function showCredentials(nome, email, password, telefone){
  const txt = `Olá ${nome.split(" ")[0]}! Já tens acesso à aplicação de Manutenção.\n\nEndereço: ${APP_URL}\nE-mail: ${email}\nPalavra-passe: ${password}\n\nAndroid: abre o endereço no Chrome, toca em ⋮ (três pontos) → "Instalar aplicação", entra com o e-mail e a palavra-passe e carrega em "Ativar notificações". Autoriza também a localização (para o tempo).\niPhone: abre no Safari → Partilhar → "Adicionar ao ecrã principal", abre pelo ícone e ativa as notificações.\n\nDepois de entrares, muda a palavra-passe e guarda a tua assinatura no 👤.`;
  openSheet("Conta criada", `<p style="margin-top:0">Envie estes dados a ${esc(nome)}:</p><div class="cred">${esc(txt)}</div>
    <div class="actions" style="margin-top:12px">${telefone ? waBtn(telefone, txt, "Enviar por WhatsApp") : ""}<button class="btn" onclick="copyText(${esc(JSON.stringify(txt))})">Copiar</button><span class="sp"></span><button class="btn" onclick="closeSheet()">Fechar</button></div>`);
}
async function copyText(t){ try{ await navigator.clipboard.writeText(t); toast("Copiado."); }catch(e){ toast("Não foi possível copiar."); } }
// Só o dono (quem vê o Stock = o Daniel) gere as contas dos outros: dados, perfil, palavra-passe, desativar.
// Os outros administrativos só veem a ficha; cada um muda a sua palavra-passe em "O meu perfil".
const GERE_CONTAS = () => VE_STOCK();
function pessoaSoVer(id){
  const x = S.equipa[id]; if(!x) return;
  openSheet(esc(x.nome), `<div class="pf-list" style="margin-bottom:12px">
      <div class="pf-row"><span class=t><span>Perfil</span><b>${x.papel === "admin" ? "Administrativo" : "Técnico"}${x.ativo ? "" : " · conta desativada"}</b></span></div>
      ${x.telefone ? `<div class="pf-row"><span class=t><span>Telemóvel</span><b>${esc(x.telefone)}</b></span></div>` : ""}
      <div class="pf-row"><span class=t><span>E-mail de entrada</span><b>${esc(x.email || "")}</b></span></div></div>
    <div class="muted" style="font-size:13px">${id === ME ? "Para mudar os seus dados ou a palavra-passe, use O meu perfil." : "Só o Daniel pode mudar as contas de outras pessoas."}</div>
    <div class="actions"><span class="sp"></span>${id === ME ? `<button class="btn" onclick="closeSheet();openPerfil()">O meu perfil</button>` : ""}<button class="btn pri" onclick="closeSheet()">Fechar</button></div>`);
}
function openPessoa(id){
  if(!GERE_CONTAS()) return pessoaSoVer(id);
  return openPessoaNovo(id);
}
async function setTarTec(id){
  if(!VE_STOCK()) return;
  const a = val("tt_h1"), b = val("tt_h");
  if(!a && !b){ const { error } = await sb.from("tarifas_tecnico").delete().eq("user_id", id); if(error) return writeErr(error); delete S.tarTec[id]; render(); toast("Usa a tarifa normal."); return; }
  const h1 = parsePrice(a), h = parsePrice(b); if(h1 === null || h === null){ toast("Preencha os dois valores."); return; }
  const { error } = await sb.from("tarifas_tecnico").upsert({ user_id: id, hora1: h1, hora: h }); if(error) return writeErr(error);
  S.tarTec[id] = { hora1: h1, hora: h }; render(); toast("Tarifa guardada.");
}
async function savePessoa(id){
  if(!GERE_CONTAS()) return;
  const x = S.equipa[id]; const nome = val("e_nome"), telefone = val("e_tel"); const papel = id === ME ? x.papel : val("e_papel");
  if(!nome){ toast("Indique o nome."); return; }
  const { error } = await sb.from("perfis").update({ nome, telefone, papel }).eq("id", id);
  if(error) return writeErr(error);
  S.equipa[id] = { ...x, nome, telefone, papel }; closeSheet(); render(); toast("Guardado.");
}
async function resetPw(id){
  if(!GERE_CONTAS()) return;
  const x = S.equipa[id]; const pw = randPw();
  try{ await callUsers({ acao: "repor", user_id: id, password: pw }); showCredentials(x.nome, x.email, pw, x.telefone); }
  catch(e){ toast(e.message); }
}
/* ---------- desativar: passar o que a pessoa tem para outra ---------- */
function pendentesDe(id){
  const ots = Object.values(S.ots).filter(o => o.tecnico === id && ativa(o));
  const pls = Object.values(S.plans).filter(p => p.tecnico === id);
  const zonas = Object.entries(S.zonas || {}).filter(([, t]) => t === id).map(([z]) => z);
  const cars = VE_STOCK() && S.stk && S.stk.locais ? Object.values(S.stk.locais).filter(l => l.tipo === "carrinha" && l.tecnico === id) : [];
  return { ots, pls, zonas, cars };
}
function openDesativar(id){
  const x = S.equipa[id]; if(!x) return;
  const d = pendentesDe(id); const nada = !d.ots.length && !d.pls.length && !d.zonas.length && !d.cars.length;
  const outros = tecnicos().filter(t => t.id !== id && (x.papel === "admin" || t.papel !== "admin"));
  openSheet("Desativar " + esc(x.nome), `
    <p style="margin-top:0">${esc(x.nome)} deixa de conseguir entrar na app. O histórico (ordens feitas, fotos, material, relatórios e assinatura) fica guardado com o nome ${x.papel === "admin" ? "dele/dela" : "do técnico"}.</p>
    ${nada ? `<div class="panel" style="font-size:14px">Não tem nada pendente para passar a outra pessoa.</div>` : `
    <div class="panel"><b>Ainda tem:</b><div class="parts" style="margin-top:6px">
      ${d.ots.length ? `<div class="part"><span class="n">Ordens abertas / em curso</span><span class="mono">${d.ots.length}</span></div>` : ""}
      ${d.pls.length ? `<div class="part"><span class="n">Rondas / planos preventivos</span><span class="mono">${d.pls.length}</span></div>` : ""}
      ${d.zonas.length ? `<div class="part"><span class="n">Responsável de zona</span><span>${esc(d.zonas.join(", "))}</span></div>` : ""}
      ${d.cars.length ? `<div class="part"><span class="n">Carrinha</span><span>${esc(d.cars.map(l => l.nome.replace(/ —.*$/, "")).join(", "))}</span></div>` : ""}
    </div></div>
    <label class="f"><span>Passar tudo para</span><select id="dz_para"><option value="">— Deixar por atribuir —</option>${outros.map(t => `<option value="${t.id}">${esc(t.nome)}</option>`).join("")}</select></label>
    <div class="hint" style="font-size:12.5px;color:var(--muted);margin:-4px 0 8px">Se deixar por atribuir, as ordens aparecem no Painel em "Por atribuir"${d.zonas.length ? ", a zona fica sem responsável" : ""}${d.cars.length ? " e a carrinha fica sem técnico (o material continua lá)" : ""}.</div>`}
    <div class="actions"><button class="btn" onclick="openPessoa('${id}')">Cancelar</button><span class="sp"></span><button class="btn pri" style="background:var(--red);border-color:var(--red)" onclick="desativarPassar('${id}')">Desativar${nada ? "" : " e passar"}</button></div>`);
}
async function desativarPassar(id){
  const para = val("dz_para"); const d = pendentesDe(id);
  closeSheet(); toast("A tratar…");
  for(const o of d.ots) updOt(o.id, { tecnico: para, atribuida: para ? today() : "", atribuidaEm: para ? nowIso() : "", atribuidoPor: para ? ME : "" }, true);
  for(const p of d.pls) put("plans", { ...p, tecnico: para }, true);
  for(const z of d.zonas){ const { error } = para ? await sb.from("zonas_resp").upsert({ zona: z, tecnico: para }) : await sb.from("zonas_resp").delete().eq("zona", z);
    if(!error){ S.zonas = { ...(S.zonas || {}) }; if(para) S.zonas[z] = para; else delete S.zonas[z]; } }
  for(const l of d.cars){ const { error } = await sb.from("stock_locais").update({ tecnico: para || null }).eq("id", l.id); if(!error) S.stk.locais[l.id] = { ...S.stk.locais[l.id], tecnico: para || null }; }
  await setAtivo(id, false);
  const partes = [d.ots.length && d.ots.length + (d.ots.length === 1 ? " ordem" : " ordens"), d.pls.length && d.pls.length + (d.pls.length === 1 ? " plano" : " planos"), d.zonas.length && "zona " + d.zonas.join(", "), d.cars.length && "carrinha"].filter(Boolean);
  if(partes.length) setTimeout(() => toast("Conta desativada. " + partes.join(", ") + (para ? " → " + nm(para) : " ficaram por atribuir") + "."), 900);
}

/* ---------- folha de horas (técnicos com "folha_horas": ex. Jorge Meireles) ----------
   Regista-se prédio/tarefa, entrada, saída e descrição; o total sai sozinho (sem desconto de almoço,
   porque o almoço já vem escrito à parte). Imprime-se a folha (sem valores) e, só o dono, a declaração. */
S.horas = {}; let fhIni = "", fhTec = "";
const segDe = d => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return iso(x); };
const hm = m => { m = Math.round(Number(m) || 0); return Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0"); };
const minEntre = (a, b) => { if(!a || !b) return 0; const [h1, m1] = a.split(":").map(Number), [h2, m2] = b.split(":").map(Number); let t = h2 * 60 + m2 - (h1 * 60 + m1); if(t < 0) t += 1440; return t; };
const DSEM = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const diaCurto = d => DSEM[new Date(d + "T12:00:00").getDay()] + " " + fmtDate(d).slice(0, 5);
const localH = h => h.condoId && S.condos[h.condoId] ? cLabel(S.condos[h.condoId]) : (h.local || "—");
// nomes encurtados para as impressões das horas (Edifício → Ed., Rua → R., …)
const ABREV = [[/^condom[ií]nio\s+(do\s+)?/i, "Cond. "], [/\bedif[ií]cio\s+(sito\s+n[ao]\s+)?/gi, "Ed. "], [/\bempreendimento\b/gi, "Emp."], [/\burbaniza[cç][aã]o\b/gi, "Urb."], [/\bavenida\b/gi, "Av."], [/\btravessa\b/gi, "Tv."], [/\bpraceta\b/gi, "Pct."], [/\brua\b/gi, "R."], [/\bestrada nacional\b/gi, "EN"], [/\bbombeiros volunt[aá]rios\b/gi, "B. Vol."], [/\bnossa senhora\b/gi, "N.ª Sr.ª"], [/\bpadre\b/gi, "P."], [/\bquinta\b/gi, "Qta."], [/\bparque\b/gi, "Pq."], [/\bestacionamento\b/gi, "Estac."], [/\bbloco\b/gi, "Bl."], [/\b(entrada|ent[ªa]\.?)(?=\s|$)/gi, "Ent."], [/\bn\.?\s?[ºo°]s?\b\.?/gi, "n.º"], [/\s+-\s*/g, " - "], [/\s{2,}/g, " "], [/^((?:Ed\.|Cond\.) [A-ZÁÉÍÓÚÇ]{2,6}) - .+$/, "$1"]];
const curto = t => ABREV.reduce((a, [r, x]) => a.replace(r, x), String(t || "")).trim();
const localHC = h => h.condoId && S.condos[h.condoId] ? curto(S.condos[h.condoId].nome) : (h.local || "—");
const temFolha = id => !!(S.equipa[id] || {}).folhaHoras;
async function carregarHoras(tec, ini, fim){
  let data, error; try{ ({ data, error } = await sb.from("horas").select("*").eq("tecnico", tec).gte("dia", ini).lte("dia", fim)); }catch(e){ error = e; }
  if(error){ toast("Não foi possível ler as horas."); return null; }
  for(const k of Object.keys(S.horas)){ const h = S.horas[k]; if(h.tecnico === tec && h.dia >= ini && h.dia <= fim) delete S.horas[k]; }
  for(const r of data || []) S.horas[r.id] = fromRow(r);
  filaReaplicar(); return data || [];
}
const horasDe = (tec, ini, fim) => Object.values(S.horas).filter(h => h.tecnico === tec && h.dia >= ini && h.dia <= fim).sort((a, b) => a.dia.localeCompare(b.dia) || (a.entrada || "").localeCompare(b.entrada || ""));
// bloco no ecrã Hoje do técnico
function folhaBloco(){
  if(!temFolha(ME)) return "";
  if(!fhIni) fhIni = segDe(today());
  const fim = addDays(fhIni, 6); const l = horasDe(ME, fhIni, fim); const tot = l.reduce((a, h) => a + (h.minutos || 0), 0);
  const dias = {}; for(const h of l) (dias[h.dia] ||= []).push(h);
  if(!(S.equipa[ME] || {}).folhaVer){
    // só regista: vê o que meteu esta semana (para corrigir), sem totais nem impressões
    return `<div class="actions" style="margin:4px 0 12px"><button class="btn pri" style="flex:1;justify-content:center" onclick="openHora()"><i class=ico-clip></i>Registar horas</button></div>
      ${l.length ? `<h3>Registado esta semana</h3>` + l.slice().reverse().map(h => `<div class="fh-r" onclick="openHora('${h.id}')"><span class="p">${esc(localH(h))}</span><span class="h" style="text-align:right">${diaCurto(h.dia)}</span><span class="h">${esc(h.entrada)} – ${h.saida ? esc(h.saida) : "<b style=\"color:var(--green,var(--kt-22aa77,#2a7))\">no local</b>"}</span><span></span></div>`).join("") : ""}`;
  }
  return `<div class="actions" style="margin:4px 0 12px"><button class="btn pri" style="flex:1;justify-content:center" onclick="openHora()"><i class=ico-clip></i>Registar horas</button></div>
    <h3>Folha de horas</h3>
    <div class="fh-sem"><button class="btn sm" onclick="fhMover(-7)">‹</button><b>Semana ${fmtDate(fhIni).slice(0, 5)} a ${fmtDate(fim).slice(0, 5)}</b><button class="btn sm" onclick="fhMover(7)">›</button></div>
    <div class="fh-tot"><div><b>${hm(tot)}</b><span>Horas na semana</span></div><div><b>${new Set(l.map(localH)).size}</b><span>Prédios / tarefas</span></div></div>
    ${l.length ? Object.keys(dias).sort().reverse().map(d => `<div class="fh-dia"><span>${diaCurto(d)}</span><span>${hm(dias[d].reduce((a, h) => a + h.minutos, 0))}</span></div>` + dias[d].map(h => `<div class="fh-r" onclick="openHora('${h.id}')"><span class="p">${esc(localH(h))}</span><span class="t">${hm(h.minutos)}</span><span class="h">${esc(h.entrada)} – ${h.saida ? esc(h.saida) : "<b style=\"color:var(--green,var(--kt-22aa77,#2a7))\">no local</b>"}</span><span></span>${h.descricao ? `<span class="d">${esc(h.descricao)}</span>` : ""}</div>`).join("")).join("")
      : `<div class="list">${emptyBox("Sem horas registadas nesta semana.")}</div>`}
    <div class="actions" style="margin:8px 0 18px"><button class="btn" onclick="printSemana('${ME}')"><i class=ico-print></i>Imprimir folha da semana</button></div>`;
}
/* ---------- chegada ao prédio (técnicos com folha de horas) ----------
   Com a app aberta, o GPS vê quando o técnico está a menos de ~120 m de um prédio com coordenadas:
   põe esse prédio na folha com a hora de entrada; ao sair (ou ao chegar a outro prédio) põe a hora de saída.
   Com a app fechada o telemóvel não deixa ler a localização — nesse caso regista-se à mão, como antes. */
const CHEGADA_M = 120, SAIDA_M = 300;
let geoWatch = null, geoProc = 0, geoTimer = null, geoUltCo = null, geoHorasOk = "", geoDentro = {};
const horaAgora = () => { const d = new Date(); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
function predioPerto(lat, lon){ let best = null; for(const c of Object.values(S.condos)){ if(!temGeo(c)) continue; const d = distM(lat, lon, +c.lat, +c.lon); if(d <= CHEGADA_M && (!best || d < best.d)) best = { c, d }; } return best; }
// Chegada a um prédio só com leituras boas e repetidas:
//  - cada leitura tem de ter precisão de 50 m ou melhor e ficar a menos de 80 m do ponto do prédio (distância + erro ≤ 130 m);
//  - são precisas 3 leituras seguidas no mesmo prédio, ao longo de pelo menos 2 minutos;
//  - ignoram-se saltos impossíveis (mais de 2 km em menos de 3 min), típicos de posições falsas por Wi-Fi/antena.
let PC_CAND = null, PC_KEY = null, PC_RES = null, PC_ULT = null;
function pertoConf(co){
  const key = co.latitude + "," + co.longitude + "," + co.accuracy; if(PC_KEY === key) return PC_RES; PC_KEY = key;
  const agora = Date.now();
  if(PC_ULT && agora - PC_ULT.t < 180000 && distM(co.latitude, co.longitude, PC_ULT.la, PC_ULT.lo) > 2000){ PC_ULT = { la: co.latitude, lo: co.longitude, t: agora }; PC_CAND = null; return PC_RES = null; }
  PC_ULT = { la: co.latitude, lo: co.longitude, t: agora };
  const p = predioPerto(co.latitude, co.longitude);
  const boa = p && co.accuracy <= 50 && p.d <= 80 && p.d + co.accuracy <= 130;
  if(!boa){ if(!p) PC_CAND = null; return PC_RES = (PC_CAND && p && PC_CAND.ok && PC_CAND.cid === p.c.id) ? p : null; }   // já confirmado: uma leitura fraca não o tira de lá
  if(!PC_CAND || PC_CAND.cid !== p.c.id){ PC_CAND = { cid: p.c.id, t: agora, n: 1, ok: false }; return PC_RES = null; }
  PC_CAND.n++; if(PC_CAND.n >= 3 && agora - PC_CAND.t >= 120000) PC_CAND.ok = true;
  return PC_RES = PC_CAND.ok ? p : null;
}
const abertaHoje = () => Object.values(S.horas).find(h => h.tecnico === ME && h.dia === today() && h.condoId && !h.saida);
async function fecharHora(h, sai){
  const m = minEntre(h.entrada, sai);
  if(m < 5){ const { error } = await gravarOuFila({ k: "horas/" + h.id, col: "horas", id: h.id, table: "horas", op: "delete" }); if(!error) delete S.horas[h.id]; return false; }   // só passou perto: não fica na folha
  const r = { saida: sai, minutos: m }; const { error } = await gravarOuFila({ k: "horas/" + h.id, col: "horas", id: h.id, table: "horas", op: "upsert", row: { id: h.id, tecnico: h.tecnico, dia: h.dia, condo_id: h.condoId || null, local: h.local || "", entrada: h.entrada, descricao: h.descricao || "", ...r } });
  if(!error){ S.horas[h.id] = { ...h, ...r }; }
}
async function geoPosicao(co){
  if(!co || co.accuracy > 150 || !(temFolha(ME) || !IS_ADMIN)) return;
  const agora = Date.now();
  if(agora - geoProc < 45000){   // não processa mais de uma vez a cada 45 s, mas guarda a última posição para depois
    geoUltCo = { latitude: co.latitude, longitude: co.longitude, accuracy: co.accuracy };
    if(!geoTimer) geoTimer = setTimeout(() => { geoTimer = null; const c = geoUltCo; geoUltCo = null; if(c) geoPosicao(c).catch(() => {}); }, 45000 - (agora - geoProc) + 200);
    return;
  }
  geoProc = agora;
  const t = today();
  try{ geoVisita(co); }catch(_){}
  setTimeout(perguntaVisita, 400);
  if(!temFolha(ME)){ if(tab === "inicio" && !$("#scrim").classList.contains("open")) render(); return; }
  if(geoHorasOk !== t){ await carregarHoras(ME, segDe(t), addDays(segDe(t), 6)); geoHorasOk = t; }
  const perto = pertoConf(co), aberta = abertaHoje(), hh = horaAgora();
  if(perto) geoDentro[perto.c.id] = hh;
  if(aberta){
    const ca = S.condos[aberta.condoId];
    if(perto && perto.c.id === aberta.condoId) return;                         // continua no mesmo prédio
    const longe = !ca || !temGeo(ca) || distM(co.latitude, co.longitude, +ca.lat, +ca.lon) > SAIDA_M;
    if(perto || longe){                                                        // saiu: fecha com a última hora em que lá estava
      const sai = geoDentro[aberta.condoId] && geoDentro[aberta.condoId] > aberta.entrada ? geoDentro[aberta.condoId] : hh;
      if(await fecharHora(aberta, sai) !== false) toast("Saída do " + curto(ca ? ca.nome : "prédio") + " às " + sai + ".");
    }
  }
  if(perto && !abertaHoje()){
    const r = { id: newId(), tecnico: ME, dia: t, condo_id: perto.c.id, local: "", entrada: hh, saida: "", minutos: 0, descricao: "" };
    const { error } = await gravarOuFila({ k: "horas/" + r.id, col: "horas", id: r.id, table: "horas", op: "upsert", row: r }); if(error) return;
    S.horas[r.id] = fromRow(r);
    toast("Chegada ao " + curto(perto.c.nome) + " às " + hh + " — já está na folha.");
  }
  if(tab === "inicio" && !$("#scrim").classList.contains("open")) render();
}
function geoIniciar(){
  if(geoWatch !== null || !(temFolha(ME) || !IS_ADMIN) || !navigator.geolocation || document.visibilityState !== "visible") return;
  try{ geoWatch = navigator.geolocation.watchPosition(p => geoPosicao(p.coords).catch(() => {}), () => {}, { enableHighAccuracy: true, maximumAge: 60000, timeout: 60000 }); }catch(_){}
}
/* ---------- visita ao prédio (todos os técnicos): ocorrências à mão, "Em curso" sozinho e tempo pré-preenchido ----------
   Guarda neste aparelho a chegada e a saída de cada prédio do dia (não vai para a base de dados). */
const visKey = () => "visitas:" + ME;
function visitasHoje(){ const v = lsGet(visKey()); return v && v.dia === today() ? v : { dia: today(), l: [] }; }
const visitaAtual = (v = visitasHoje()) => { const u = v.l[v.l.length - 1]; return u && !u.sai ? u : null; };
function geoVisita(co){
  const v = visitasHoje(), hh = horaAgora(), perto = pertoConf(co), cur = visitaAtual(v);
  if(cur){
    if(perto && perto.c.id === cur.cid){ cur.ult = hh; lsSet(visKey(), v); return; }
    const ca = S.condos[cur.cid]; const longe = !ca || !temGeo(ca) || distM(co.latitude, co.longitude, +ca.lat, +ca.lon) > SAIDA_M;
    if(!perto && !longe) return;
    cur.sai = cur.ult || hh;
    if(minEntre(cur.ent, cur.sai) < 5) v.l.pop();          // só passou perto
    else visitaSaiu(cur);
  }
  if(perto){
    const mine = Object.values(S.ots).filter(o => o.tecnico === ME && ativa(o) && condoOf(o) === perto.c.id);
    const auto = mine.filter(o => o.estado === "aberta" && (!o.data || o.data <= today())).map(o => o.id);
    for(const id of auto) updOt(id, { estado: "curso" }, true);
    v.l.push({ id: newId(), cid: perto.c.id, ent: hh, ult: hh, sai: "", auto });
    if(!temFolha(ME)) toast("Chegou ao " + curto(perto.c.nome) + (mine.length ? " — " + mine.length + (mine.length === 1 ? " ocorrência" : " ocorrências") + " aqui." : " — sem ocorrências aqui."));
  }
  lsSet(visKey(), v);
}
// bloco no Início do técnico enquanto está num prédio
/* ---------- ronda semanal (a "folha de manutenções semanais" em papel) ----------
   Cada técnico tem uma lista fixa de prédios (perfis.ronda, só o dono muda) que visita todas as semanas para ver se precisam de alguma coisa.
   Cada visita é uma ordem "Visita de rotina" (tipo inspecao) com ordens.ronda = true, criada quando o técnico a abre no Hoje.
   Sem material nem serviço = não se cobra (valores a 0). Com material, ou "Fiz um serviço" (o tipo passa a Avaria), cobra-se como as outras.
   Por agora só aparece a quem tem lista (o dono põe-na em Equipa → pessoa → Ronda semanal). */
const RONDA_TIT = "Ronda semanal";
const rondaLista = tid => ((S.equipa[tid] || {}).ronda || []).filter(id => S.condos[id]);
const rondaLivre = o => o.ronda === true && o.tipo === "inspecao" && !(o.pecas || []).length;
function rondaVisitas(tid, seg){
  const fim = addDays(seg, 6); const m = {};
  for(const o of Object.values(S.ots)) if(o.ronda === true && o.tecnico === tid && (o.data || "") >= seg && (o.data || "") <= fim){ const c = condoOf(o); if(!m[c] || o.estado === "concluida") m[c] = o; }
  return m;
}
// chegada e saída: o primeiro "das" e o último "às" do tempo da ordem
function rondaHoras(o){ const l = (Array.isArray(o.dias) ? o.dias : []).filter(x => x.i && x.f); return l.length ? [l[0].i, l[l.length - 1].f] : null; }
const rondaMat = o => (o.pecas || []).map(x => (Number(x.q) || 1) + " " + x.n).join(", ");
const rondaDia = o => { const l = Array.isArray(o.dias) ? o.dias.filter(x => x.d) : []; return l.length ? l[0].d : (o.concluida || o.data || ""); };
function rondaBloco(){
  if(IS_ADMIN || !(S.equipa[ME] || {}).rondaOn) return ""; const l = rondaLista(ME); if(!l.length) return "";
  const v = rondaVisitas(ME, semanaDe(today()));
  const feito = c => v[c] && v[c].estado === "concluida";
  const linha = cid => {
    const o = v[cid]; const c = S.condos[cid]; let sub, dir;
    if(o && o.estado === "concluida"){ const h = rondaHoras(o); sub = [fmtDate(rondaDia(o)).slice(0, 5), h ? h[0] + "–" + h[1] : (Number(o.tempo) ? hm(o.tempo) : ""), rondaMat(o) || "sem material"].filter(Boolean).join(" · "); dir = `<span class="rd-ok">✓</span>`; }
    else if(o){ const cc = ccLer(o.id); const ch = ((Array.isArray(o.dias) ? o.dias : [])[0] || {}).i; sub = cc && !cc.f ? "a trabalhar desde as " + cc.i : ch ? "chegou às " + ch : "aberta, por terminar"; dir = `<span class="rd-cur">⏱</span>`; }
    else { sub = "por fazer"; dir = `<span class="btn sm pri">Abrir</span>`; }
    return `<button type="button" class="rd-row" onclick="rondaAbrir('${cid}')"><span class=t><b>${esc(curto(c.nome))}</b><small>${esc(sub)}</small></span>${dir}</button>`;
  };
  const feitos = l.filter(feito), falta = l.filter(c => !feito(c));
  return `<section class="psec rd"><h3>Ronda da semana <span class="rd-n">${feitos.length} de ${l.length}</span></h3>
    <div class="rd-bar"><i style="width:${Math.round(feitos.length / l.length * 100)}%"></i></div>
    <div class="rd-l">${falta.slice(0, 6).map(linha).join("") || `<div class="rd-vz">Ronda desta semana feita.</div>`}</div>
    ${falta.length > 6 ? `<details class="rd-f"><summary>Ver os outros ${falta.length - 6} por fazer</summary><div class="rd-l">${falta.slice(6).map(linha).join("")}</div></details>` : ""}
    ${feitos.length ? `<details class="rd-f"><summary>Feitos esta semana (${feitos.length})</summary><div class="rd-l">${feitos.map(linha).join("")}</div></details>` : ""}</section>`;
}
function rondaAbrir(cid){
  const o = rondaVisitas(ME, semanaDe(today()))[cid];
  if(o){ openRondaVisita(o.id); return; }
  const t = today(), n = nowIso();
  const nova = { id: newId(), titulo: RONDA_TIT, condoId: cid, equipId: "", zona: "", tecnico: ME, tipo: "inspecao", prioridade: "media", estado: "aberta", data: t, descricao: "", solicitante: "", checklist: [], pecas: [], fotos: [], notas: "", tempo: 0, criada: t, criadaEm: n, criadoPor: ME, atribuida: t, atribuidaEm: n, atribuidoPor: ME, ronda: true };
  put("ots", nova, true); openRondaVisita(nova.id);
}
/* ecrã próprio da visita da ronda (não é uma ocorrência): prédio, chegada/saída, material, observações.
   "Fiz um serviço" passa a ordem normal (Avaria) e abre a ficha completa. */
const rondaVisita = o => !!o && o.ronda === true && o.tipo === "inspecao";
let RV_COMPLETA = false;
function rvLer(id){
  const o = S.ots[id]; const i = val("rv_i"), f = val("rv_f"); const d = rondaDia(o) || today();
  const m = i && f ? minEntre(i, f) : 0;
  const p = { dias: i || f ? [{ d, i, f, m, n: "" }] : [], tempo: m };
  const ob = document.getElementById("rv_obs"); if(ob) p.notas = ob.value;
  return p;
}
function openRondaVisita(id){
  const o0 = S.ots[id]; if(!o0) return;
  readNotifsForOrder(id);
  const draw = () => {
    const o = S.ots[id]; if(!o) return ""; const c = S.condos[condoOf(o)] || {}; const d = (Array.isArray(o.dias) ? o.dias : [])[0] || {};
    const mine = o.tecnico === ME || IS_ADMIN; const fech = o.estado === "concluida";
    return `<div class="panel rdv-top"><span class=t><b>${esc(c.nome || "")}</b>${c.morada ? `<small>${esc(c.morada)}</small>` : ""}</span>${rotaUrl(c) ? `<a class="btn sm" href="${rotaUrl(c)}" target="_blank" rel="noopener"><i class=ico-pin></i>Ir</a>` : ""}</div>
      ${fech ? `<div class="panel svc ok"><i class=ico-check></i><b>Visita feita</b> em ${fmtDate(rondaDia(o))}</div>` : ""}
      <div class="panel"><b>Horas</b>
        <div class="grid2" style="margin-top:6px"><label class="f" style="margin:0"><span>Chegada</span><input type="time" id="rv_i" value="${esc(d.i || "")}"></label><label class="f" style="margin:0"><span>Saída</span><input type="time" id="rv_f" value="${esc(d.f || "")}"></label></div>
        ${mine && !fech ? `<div class="actions" style="margin:8px 0 0"><button class="btn sm" onclick="rvAgora('rv_i')">Cheguei agora</button><button class="btn sm" onclick="rvAgora('rv_f')">Saí agora</button></div>` : ""}</div>
      <div class="panel"><b>Material aplicado</b>
        <div class="parts" style="margin-top:6px">${(o.pecas || []).map((x, i) => `<div class="part"><span class="n">${esc(x.n)}</span><span class="mono">× ${esc(x.q)}</span>${mine ? `<button class="btn sm" title="Tirar" onclick="rvTirar('${id}',${i})">✕</button>` : ""}</div>`).join("") || `<div style="font-size:13px;color:var(--muted)">Nenhum.</div>`}</div>
        ${mine ? `${matList().length ? matPicker("p_sel", "onPartSel(this.value)", true) : ""}
        <div class="addpart"><input id="p_nome" placeholder="Nome do material" style="${matList().length ? "display:none" : ""}"><input id="p_qtd" type="number" min="0" step="any" placeholder="Qtd"><button class="btn sm" onclick="rvAddPart('${id}')">Adicionar</button></div>` : ""}</div>
      <label class="f"><span>Observações</span><textarea id="rv_obs" rows="2" placeholder="Ex.: lâmpada da garagem fundida">${esc(o.notas || "")}</textarea></label>
      ${mine && !fech ? `<button type="button" class="linkbtn" style="display:block;margin:4px 0 10px" onclick="rvServico('${id}')">Fiz um serviço — abrir a ficha completa</button>` : ""}
      ${IS_ADMIN ? `<button type="button" class="linkbtn" style="display:block;margin:0 0 10px" onclick="rvCompleta('${id}')">Ver a ficha completa</button>` : ""}
      ${mine ? `<div class="ofoot">${fech ? `<button class="btn" onclick="closeSheet()">Fechar</button><button class="btn pri" onclick="rvGuardar('${id}',true)">Guardar alterações</button>` : `<button class="btn" onclick="rvGuardar('${id}',false)">Guardar e sair</button><button class="btn pri" onclick="rvGuardar('${id}',true)">Concluir visita</button>`}</div>` : ""}`;
  };
  openSheet(RONDA_TIT, draw(), () => { const b = $("#sheet .body"); if(b && S.ots[id] && rondaVisita(S.ots[id])) b.innerHTML = draw(); });
}
function rvAgora(el){ const e = document.getElementById(el); if(e){ e.value = horaAgora(); toast((el === "rv_i" ? "Chegada: " : "Saída: ") + e.value + "."); } }
function rvAddPart(id){
  const part = pendingPart(); if(!part){ toast("Escolha um material ou escreva o nome."); return; }
  const p = rvLer(id); clearPart(); updOt(id, { ...p, pecas: [...(S.ots[id].pecas || []), part] });
}
function rvTirar(id, i){ const p = rvLer(id); updOt(id, { ...p, pecas: (S.ots[id].pecas || []).filter((_, j) => j !== i) }); }
function rvGuardar(id, concluir){
  const o = S.ots[id]; if(!o) return; const p = rvLer(id);
  if(temPendente()){ const part = pendingPart(); if(part){ p.pecas = [...(o.pecas || []), part]; clearPart(); } }
  if(concluir){
    const d = p.dias[0] || {};
    if(!d.i || !d.f || !(d.m > 0)){ toast("Ponha a hora de chegada e de saída."); const e = document.getElementById(d.i ? "rv_f" : "rv_i"); if(e){ e.focus(); e.classList.add("falta"); } return; }
    if(o.estado !== "concluida") Object.assign(p, { estado: "concluida", concluida: rondaDia(o) || today(), concluidaEm: nowIso(), concluidoPor: ME });
  } else if(o.estado === "aberta" && (p.dias[0] || {}).i) p.estado = "curso";
  updOt(id, p); closeSheet();
  toast(concluir ? "Visita registada." : "Guardado.");
}
function rvServico(id){
  const p = rvLer(id); updOt(id, { ...p, tipo: "corretiva" }, true);
  RV_COMPLETA = true; openOt(id); toast("Registe aqui o serviço que fez.");
}
function rvCompleta(id){ RV_COMPLETA = true; openOt(id); }
function rondaPainel(o, id, locked){
  if(o.ronda !== true) return "";
  // sem avisos sobre cobrar (pedido do Daniel): a faturação trata disso sozinha
  if(locked) return `<div class="panel rd-ban"><b>Visita da ronda semanal</b></div>`;
  return `<div class="panel rd-ban rd-ban-a"><span><b>Visita da ronda semanal</b></span>
    <button type="button" class="btn sm" onclick="rondaServico('${id}', ${o.tipo === "inspecao"})">${o.tipo === "inspecao" ? "Fiz um serviço" : "Afinal não fiz nenhum serviço"}</button></div>`;
}
function rondaServico(id, on){
  if(!S.ots[id]) return;
  updOt(id, { tipo: on ? "corretiva" : "inspecao" });
  toast(on ? "Marcado como serviço. Escreva o que fez." : "Voltou a ser só visita.");
}
// Início → Ronda semanal (só o dono): imprimir a folha de cada técnico em dois toques
function openRondas(){
  if(!VE_STOCK()) return;
  const seg = semanaDe(today()), ant = addDays(seg, -7);
  const rt = pessoas().filter(x => rondaLista(x.id).length);
  openSheet("Ronda semanal", `<div class="mini" style="margin-top:0">Semana de ${fmtDate(seg)} a ${fmtDate(addDays(seg, 6))}.</div>
    <div class="pf-list">${rt.map(x => { const l = rondaLista(x.id), v = rondaVisitas(x.id, seg); const f = l.filter(c => v[c] && v[c].estado === "concluida").length;
      return `<div class="pf-row" style="flex-wrap:wrap"><span class="av">${esc(iniciaisDe(x.nome))}</span><span class=t><b>${esc(x.nome)}</b><span>${f} de ${l.length} prédios esta semana</span></span>
        <span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm pri" onclick="rondaImprimir('${x.id}','${seg}')"><i class=ico-print></i>Esta semana</button><button class="btn sm" onclick="rondaImprimir('${x.id}','${ant}')">Semana passada</button><button class="btn sm" onclick="openRonda('${x.id}')">Lista</button></span></div>`; }).join("")}</div>
    <div class="mini">Para dar uma lista a outro técnico: Equipa → técnico → Ronda semanal.</div>`);
}
// Equipa → pessoa → Ronda semanal (só o dono): lista de prédios e folha impressa
let RD_SEL = [];
function openRonda(tid){
  if(!VE_STOCK() || !S.equipa[tid]) return;
  RD_SEL = rondaLista(tid).slice();
  const seg = semanaDe(today());
  const todos = [...RD_SEL.map(i => S.condos[i]), ...condosSorted().filter(c => !RD_SEL.includes(c.id))];
  openSheet("Ronda semanal — " + esc(nm(tid)), `<div class="mini" style="margin-top:0">Prédios que ${esc(nm(tid))} visita todas as semanas. Aparecem no Hoje do técnico, por esta ordem, e na folha impressa.</div>
    <div class="actions" style="margin:0 0 10px;flex-wrap:wrap"><button class="btn" onclick="rondaImprimir('${tid}','${seg}')"><i class=ico-print></i>Folha desta semana</button><button class="btn" onclick="rondaImprimir('${tid}','${addDays(seg, -7)}')">Semana passada</button></div>
    <label class="f"><input id="rd_q" placeholder="Procurar prédio" oninput="rondaFiltrar()"></label>
    <div id="rd_lista" class="pf-list" style="max-height:52vh;overflow:auto">${todos.map(c => `<label class="otog" data-q="${esc(norm(cLabel(c)))}"><span class=t><b>${esc(cLabel(c))}</b></span><input type="checkbox" value="${c.id}" ${RD_SEL.includes(c.id) ? "checked" : ""} onchange="rondaMarca(this)"></label>`).join("")}</div>
    <div class="ofoot"><button class="btn" onclick="openPessoa('${tid}')">Cancelar</button><button class="btn pri" id="rd_g" onclick="rondaGuardar('${tid}')">Guardar (${RD_SEL.length})</button></div>`);
}
function rondaMarca(el){
  RD_SEL = RD_SEL.filter(i => i !== el.value); if(el.checked) RD_SEL.push(el.value);
  const b = document.getElementById("rd_g"); if(b) b.textContent = "Guardar (" + RD_SEL.length + ")";
}
function rondaFiltrar(){ const q = norm(val("rd_q")); for(const r of document.querySelectorAll("#rd_lista label")) r.style.display = !q || r.dataset.q.includes(q) ? "" : "none"; }
async function rondaGuardar(tid){
  if(!VE_STOCK()) return;
  const { data, error } = await sb.from("perfis").update({ ronda: RD_SEL }).eq("id", tid).select("ronda").maybeSingle();
  if(error){ writeErr(error); return; }
  if(!data){ toast("Não foi possível guardar a lista."); return; }
  S.equipa[tid] = { ...S.equipa[tid], ronda: data.ronda || [] };
  toast("Ronda de " + nm(tid) + ": " + (data.ronda || []).length + " prédios."); openPessoa(tid);
}
async function rondaImprimir(tid, seg){
  const l = rondaLista(tid); if(!l.length){ toast("Esta pessoa ainda não tem prédios na ronda."); return; }
  const v = rondaVisitas(tid, seg); const fim = addDays(seg, 6);
  const feito = c => v[c] && v[c].estado === "concluida";
  let tot = 0;
  const rows = l.map(cid => {
    const o = v[cid]; const f = feito(cid); const h = f && rondaHoras(o); if(f) tot += Number(o.tempo) || 0;
    const obs = f ? [o.notas || ""] : [o ? "aberta, não terminada" : ""];
    return `<tr${f ? "" : ' class="rd-nf"'}><td>${esc(S.condos[cid].nome)}</td><td class="c">${f ? fmtDate(rondaDia(o)).slice(0, 5) : ""}</td><td class="c">${h ? h[0] : ""}</td><td class="c">${h ? h[1] : ""}</td><td class="c">${f && Number(o.tempo) ? hm(o.tempo) : ""}</td><td>${f ? esc(rondaMat(o)) : ""}</td><td>${obs.map(esc).join(" · ")}</td></tr>`;
  }).join("");
  const nFeitos = l.filter(feito).length;
  await printHtml(`<div class="pr prh fit1 rdp">${prhCab("Manutenções semanais", esc(nm(tid)), "Semana de " + fmtDate(seg) + " a " + fmtDate(fim))}
    <div class="prh-res"><div><b>${nFeitos} de ${l.length}</b><span>Prédios visitados</span></div><div><b>${hm(tot)}</b><span>Tempo total</span></div></div>
    <table class="prh-t"><thead><tr><th>Condomínio</th><th class="c" style="width:13mm">Dia</th><th class="c" style="width:16mm">Chegada</th><th class="c" style="width:16mm">Saída</th><th class="c" style="width:14mm">Tempo</th><th>Material aplicado</th><th>Observações</th></tr></thead><tbody>${rows}</tbody></table></div>`);
}
function visitaBloco(){
  if(IS_ADMIN) return "";
  const cur = visitaAtual(); if(!cur) return ""; const c = S.condos[cur.cid]; if(!c) return "";
  const mine = sortOts(Object.values(S.ots).filter(o => o.tecnico === ME && ativa(o) && condoOf(o) === cur.cid));
  return `<div class="panel" style="margin-bottom:12px;border-left:4px solid var(--green,#2e9d55)"><div style="font-size:14px"><i class=ico-pin></i> <b>Está no ${esc(curto(c.nome))}</b> <span class="muted">desde ${esc(cur.ent)}</span></div>
    ${mine.length ? `<div class="list" style="margin-top:8px">${mine.map(o => `<div class="item" onclick="openOt('${o.id}')"><div class="main"><div class="t">${esc(o.titulo || "Ocorrência")}</div><div class="s">${o.estado === "curso" ? "Em curso" : "Aberta"}${o.data ? " · " + fmtDate(o.data) : ""}</div></div></div>`).join("")}</div>` : `<div class="muted" style="font-size:13px;margin-top:4px">Não tem ocorrências neste prédio.</div>`}
    <div class="actions" style="margin-top:8px"><button class="btn sm" onclick="editOt(null,'${c.id}')">+ Abrir ocorrência aqui</button></div></div>`;
}
// ao abrir uma ocorrência sem tempo, põe "das … às …" com a hora a que chegou e saiu do prédio hoje (o técnico pode corrigir)
function preTempoVisita(id){
  const o = S.ots[id]; if(!o || IS_ADMIN || o.tecnico !== ME || !ativa(o) || Number(o.tempo) > 0) return;
  const ls = visitasHoje().l.filter(x => x.cid === condoOf(o)); if(!ls.length) return;
  const ent = ls[0].ent, sai = ls[ls.length - 1].sai || horaAgora(); if(minEntre(ent, sai) < 1) return;
  const r = document.querySelector("#t_dias .drow"); if(!r) return;
  const di = r.querySelector(".di"), df = r.querySelector(".df"); if(!di || !df || di.value || df.value) return;
  di.value = ent; df.value = sai; horaDia(df);
  toast("Tempo preenchido com a sua visita: das " + ent + " às " + sai + ". Corrija se for preciso.");
}
// saiu do prédio sem fechar nenhuma ocorrência: fica registado (o Daniel vê) e pergunta-se ao técnico o que aconteceu
function visitaSaiu(x){
  const fechou = Object.values(S.ots).some(o => condoOf(o) === x.cid && o.estado === "concluida" && o.concluida === today() && o.concluidoPor === ME);
  if(fechou) return;
  // paragem dentro da hora de almoço (12h00–14h30) sem ocorrências dele no prédio: é o almoço, não se pergunta
  const dentroAlmoco = x.ent >= "12:00" && x.sai <= "14:30";
  if(dentroAlmoco && !Object.values(S.ots).some(o => o.tecnico === ME && ativa(o) && condoOf(o) === x.cid)) return;
  x.perg = true; x.id = x.id || newId();
  gravarOuFila({ k: "visitas/" + x.id, id: x.id, table: "visitas", op: "upsert", row: { id: x.id, tecnico: ME, condo_id: x.cid, dia: today(), entrada: x.ent, saida: x.sai, resposta: "", nota: "" } }).then(() => {}, () => {});
  setTimeout(perguntaVisita, 300);
}
function perguntaVisita(){
  if(IS_ADMIN || $("#scrim").classList.contains("open")) return;
  const v = visitasHoje(); const i = v.l.findIndex(x => x.perg && !x.resp && (!x.pergEm || Date.now() - x.pergEm > 10 * 60 * 1000)); if(i < 0) return;
  const x = v.l[i]; x.pergEm = Date.now(); lsSet(visKey(), v);
  const c = S.condos[x.cid] || {}; const mine = sortOts(Object.values(S.ots).filter(o => o.tecnico === ME && ativa(o) && condoOf(o) === x.cid));
  openSheet("O que aconteceu?", `<p style="margin-top:0">Esteve no <b>${esc(curto(c.nome || "prédio"))}</b> das <b>${esc(x.ent)}</b> às <b>${esc(x.sai)}</b> e não fechou nenhuma ocorrência.</p>
    ${mine.length ? `<h3>Fechar uma ocorrência agora</h3><div class="list">${mine.map(o => `<div class="item" onclick="respVisita(${i},'fechar','','${o.id}')"><div class="main"><div class="t">${esc(o.titulo || "Ocorrência")}</div><div class="s">Abre com o tempo da visita</div></div></div>`).join("")}</div>` : ""}
    ${mine.length ? `<h3>Ficou por terminar</h3><label class="f"><span>O que falta fazer</span><input id="vis_falta" placeholder="Ex.: falta a peça, volto amanhã"></label><div class="actions"><span class="sp"></span><button class="btn" onclick="respVisita(${i},'porTerminar')">Guardar</button></div>` : ""}
    <div class="actions" style="flex-wrap:wrap;margin-top:12px"><button class="btn" onclick="respVisita(${i},'nada')">Não fiz nada aqui</button><button class="btn pri" onclick="respVisita(${i},'outro')">Fiz outro trabalho — abrir ocorrência</button></div>`);
}
async function respVisita(i, r, _n, oid){
  const v = visitasHoje(); const x = v.l[i]; if(!x) return;
  let nota = "";
  const mine = Object.values(S.ots).filter(o => o.tecnico === ME && ativa(o) && condoOf(o) === x.cid);
  if(r === "porTerminar"){
    nota = val("vis_falta"); if(!nota){ toast("Escreva o que falta fazer."); return; }
    const m = minEntre(x.ent, x.sai), o = mine[0];
    for(const k of mine) updOt(k.id, { estado: "curso", falta: nota }, true);
    if(o && m){ const dias = diasDe(o).filter(d => Number(d.m) > 0).concat([{ d: today(), m, i: x.ent, f: x.sai }]); updOt(o.id, { tempo: (Number(o.tempo) || 0) + m, dias }, true); }
  }
  if(r === "nada") for(const id of (x.auto || [])) if(S.ots[id] && S.ots[id].estado === "curso") updOt(id, { estado: "aberta" }, true);
  x.resp = r; lsSet(visKey(), v);
  if(x.id) gravarOuFila({ k: "visitas/" + x.id, id: x.id, table: "visitas", op: "update", row: { resposta: r, nota } }).then(() => {}, () => {});
  closeSheet();
  if(r === "fechar" && oid) setTimeout(() => openOt(oid), 250);
  else if(r === "outro") setTimeout(() => editOt(null, x.cid), 250);
  else { toast(r === "nada" ? "Ficou registado. As ocorrências voltaram a Aberta." : "Guardado — continua em curso."); render(); }
}
// bloco do Daniel: visitas em que o técnico saiu sem fechar nada
let visAdm = null, visAdmEm = 0;
function visitasAdmBloco(){
  if(!VE_STOCK()) return "";
  if(Date.now() - visAdmEm > 5 * 60 * 1000){ visAdmEm = Date.now(); sb.from("visitas").select("*").gte("dia", addDays(today(), -30)).order("dia", { ascending: false }).then(({ data }) => { if(data){ const novo = JSON.stringify(data); if(novo !== JSON.stringify(visAdm)){ visAdm = data; if(tab === "inicio" && !$("#scrim").classList.contains("open")) render(); } } }, () => {}); }
  if(!visAdm || !visAdm.length) return "";
  const RESP = { fechar: "foi fechar uma ocorrência", porTerminar: "ficou por terminar", nada: "não fez nada", outro: "abriu ocorrência nova", "": "sem resposta" };
  const g = {}; for(const x of visAdm) (g[nm(x.tecnico) || "?"] ||= []).push(x);
  return `<h3><i class=ico-pin></i>Visitas sem ocorrência fechada <span style="font-weight:400;text-transform:none;letter-spacing:0">— últimos 30 dias (só você vê)</span></h3>` + Object.entries(g).map(([k, l]) => `<details class="panel" style="margin-bottom:8px;padding:10px 12px"><summary style="cursor:pointer"><b>${esc(k)}</b> <span class="badge">${l.length}</span></summary>${l.map(x => { const c = S.condos[x.condo_id] || {}; return `<div style="font-size:13.5px;padding:6px 0;border-top:1px solid var(--line)"><b>${fmtDate(x.dia).slice(0, 5)}</b> · ${esc(curto(c.nome || "?"))} · ${esc(x.entrada)}–${esc(x.saida)} · <span class="${x.resposta ? "" : "warnTxt"}">${RESP[x.resposta] || x.resposta}</span>${x.nota ? ` — <i>${esc(x.nota)}</i>` : ""}</div>`; }).join("")}</details>`).join("");
}
window.__geoPos = c => geoPosicao(c);
window.__geoReset = () => { geoProc = 0; if(geoTimer){ clearTimeout(geoTimer); geoTimer = null; } if(geoUltCo){ const c = geoUltCo; geoUltCo = null; geoPosicao(c).catch(() => {}); } };
function geoParar(){ if(geoWatch !== null){ try{ navigator.geolocation.clearWatch(geoWatch); }catch(_){} geoWatch = null; } }
document.addEventListener("visibilitychange", () => { if(mode !== "ok") return; if(document.visibilityState === "visible"){ geoProc = 0; geoIniciar(); setTimeout(perguntaVisita, 1500); } else geoParar(); });
async function fhMover(d){ fhIni = addDays(fhIni || segDe(today()), d); await carregarHoras(fhTec || ME, fhIni, addDays(fhIni, 6)); if(fhTec && $("#fhAdm")) openFolha(fhTec); else render(); }
function openHora(id, tec){
  return openHoraNovo(id, tec);
}
// tarefas sem prédio que se repetem: a reunião de manutenção (segunda de manhã) e as que já foram usadas
function tarefasRapidas(tec){
  const usadas = {}; for(const h of Object.values(S.horas)) if(h.tecnico === tec && !h.condoId && h.local) usadas[h.local] = (usadas[h.local] || 0) + 1;
  return ["Reunião de manutenção", "Manutenção", ...Object.keys(usadas).sort((a, b) => usadas[b] - usadas[a])].filter((x, i, a) => a.findIndex(y => y.toLowerCase() === x.toLowerCase()) === i).slice(0, 6);
}
function tarefaRapida(t){
  const i = $("#h_local"); if(i) i.value = t;
  const s = $("#f_condo"); if(s){ s.value = ""; } const q = $("#f_cq"); if(q) q.value = ""; condoSync();
  toast("Tarefa: " + t);
}
function hTot(){ const m = minEntre(val("h_ent"), val("h_sai")); const e = $("#h_tot"); if(e) e.textContent = m ? "Total: " + hm(m) : ""; }
async function guardarHora(id, tec, outra){
  const dia = val("h_dia"), cid = val("f_condo"), local = val("h_local"), ent = val("h_ent"), sai = val("h_sai");
  if(!dia || !(cid || local) || !ent || !sai){ toast("Indique o dia, o prédio (ou a tarefa), a entrada e a saída."); return; }
  const m = minEntre(ent, sai); if(!m){ toast("A saída tem de ser depois da entrada."); return; }
  const r = { id: id || newId(), tecnico: tec, dia, condo_id: cid || null, local: cid ? "" : local, entrada: ent, saida: sai, minutos: m, descricao: val("h_desc") };
  const { error } = await gravarOuFila({ k: "horas/" + r.id, col: "horas", id: r.id, table: "horas", op: "upsert", row: r }); if(error){ writeErr(error); return; }
  S.horas[r.id] = fromRow(r); window.__fhUltDia = dia;
  if(segDe(dia) !== fhIni) fhIni = segDe(dia);
  toast("Horas guardadas (" + hm(m) + ").");
  if(outra){ openHora(null, tec); } else if(fhTec){ openFolha(fhTec); } else { closeSheet(); render(); }
}
async function apagarHora(id){
  // sai logo do ecrã; o servidor grava por trás (com rede fraca não fica à espera); se falhar, o registo volta
  const h = S.horas[id]; if(!h) return; delete S.horas[id]; toast("Registo apagado.");
  if(fhTec) openFolha(fhTec); else { closeSheet(); render(); }
  const { error } = await gravarOuFila({ k: "horas/" + id, col: "horas", id: id, table: "horas", op: "delete" });
  if(error){ S.horas[id] = h; writeErr(error); if(fhTec) openFolha(fhTec); else render(); }
}
// escritório: ver a semana de um técnico, imprimir a folha e (só o dono) a declaração
// seleção de vários registos de horas para apagar de uma vez (só o dono)
let FH_MODO = false, FH_SEL = new Set();
const fhCk = on => `<span class="fh-ck${on ? " on" : ""}" aria-hidden="true"></span>`;
async function fhRedesenhar(){ const y = $("#sheet").scrollTop; await openFolha(fhTec); $("#sheet").scrollTop = y; }
function fhModo(on){ if(!VE_STOCK()) return; FH_MODO = !!on; FH_SEL = new Set(); fhRedesenhar(); }
function fhTog(id){ FH_SEL.has(id) ? FH_SEL.delete(id) : FH_SEL.add(id); fhRedesenhar(); }
function fhDia(d){ const ls = Object.values(S.horas).filter(h => h.tecnico === fhTec && h.dia === d); const todos = ls.every(h => FH_SEL.has(h.id)); for(const h of ls) todos ? FH_SEL.delete(h.id) : FH_SEL.add(h.id); fhRedesenhar(); }
async function fhApagarSel(){
  if(!VE_STOCK()) return;
  const ids = [...FH_SEL].filter(id => S.horas[id]); if(!ids.length) return;
  const guard = ids.map(id => S.horas[id]); for(const id of ids) delete S.horas[id];
  FH_MODO = false; FH_SEL = new Set(); openFolha(fhTec); toast(`${ids.length} ${ids.length === 1 ? "registo apagado" : "registos apagados"}.`);
  const { error } = await sb.from("horas").delete().in("id", ids);
  if(error){ for(const h of guard) S.horas[h.id] = h; writeErr(error); openFolha(fhTec); }
}
async function openFolha(tec, ini){
  if(!VE_STOCK() && !(tec === ME && (S.equipa[ME] || {}).folhaVer)) return;
  if(tec !== fhTec || (ini && ini !== fhIni)){ FH_MODO = false; FH_SEL = new Set(); }
  fhTec = tec; if(ini) fhIni = ini; if(!fhIni) fhIni = segDe(today());
  const fim = addDays(fhIni, 6);
  if(!horasDe(tec, fhIni, fim).length) await carregarHoras(tec, fhIni, fim);
  const l = horasDe(tec, fhIni, fim); const tot = l.reduce((a, h) => a + h.minutos, 0);
  const dias = {}; for(const h of l) (dias[h.dia] ||= []).push(h);
  const cartoes = Object.keys(dias).sort().map(d => `<div class="fh-dia"${FH_MODO ? ` onclick="fhDia('${d}')" style="cursor:pointer"` : ""}><span>${FH_MODO ? fhCk(dias[d].every(h => FH_SEL.has(h.id))) : ""}${diaCurto(d)}</span><span>${hm(dias[d].reduce((a, h) => a + h.minutos, 0))}</span></div>` + dias[d].map(h => `<div class="fh-r${FH_SEL.has(h.id) ? " sel" : ""}" onclick="${FH_MODO ? `fhTog('${h.id}')` : `openHora('${h.id}')`}"><span class="p">${FH_MODO ? fhCk(FH_SEL.has(h.id)) : ""}${esc(localH(h))}</span><span class="t">${hm(h.minutos)}</span><span class="h">${esc(h.entrada)} – ${esc(h.saida)}</span><span></span>${h.descricao ? `<span class="d">${esc(h.descricao)}</span>` : ""}</div>`).join("")).join("");
  openSheet("Folha de horas — " + esc(nm(tec)), `<div id="fhAdm"></div>
    <div class="fh-nav"><button class="btn sm" onclick="fhMover(-7)" aria-label="Semana anterior">‹</button><div><b>Semana ${fmtDate(fhIni).slice(0, 5)} a ${fmtDate(fim).slice(0, 5)}</b><span>${fhIni.slice(0, 4)}</span></div><button class="btn sm" onclick="fhMover(7)" aria-label="Semana seguinte">›</button></div>
    <div class="fh-mini"><div><b>${hm(tot)}</b><span>horas</span></div><div><b>${new Set(l.map(localH)).size}</b><span>prédios</span></div><div><b>${new Set(l.map(h => h.dia)).size}</b><span>dias</span></div></div>
    ${l.length ? `<div class="fh-cards">${cartoes}</div>
      <div class="fh-tab"><table class="fh"><tr><th>Dia</th><th>Prédio / tarefa</th><th>Entrada</th><th>Saída</th><th>Total</th><th>Descrição do serviço</th></tr>${l.map(h => `<tr onclick="${FH_MODO ? `fhTog('${h.id}')` : `openHora('${h.id}')`}" style="cursor:pointer"${FH_SEL.has(h.id) ? ` class="sel"` : ""}><td class="m">${FH_MODO ? fhCk(FH_SEL.has(h.id)) : ""}${diaCurto(h.dia)}</td><td>${esc(localH(h))}</td><td class="m">${esc(h.entrada)}</td><td class="m">${esc(h.saida)}</td><td class="m">${hm(h.minutos)}</td><td>${esc(h.descricao)}</td></tr>`).join("")}<tr class="tt"><td colspan="4">Total da semana</td><td class="m">${hm(tot)}</td><td></td></tr></table></div>`
      : `<div class="list">${emptyBox("Sem horas registadas nesta semana.")}</div>`}
    <div class="fh-acoes">
      ${FH_MODO ? `<div class="fh-selbar"><span><b>${[...FH_SEL].filter(id => l.some(h => h.id === id)).length}</b> selecionados</span><span class="sp"></span><button class="btn" onclick="fhModo(false)">Cancelar</button><button class="btn danger" ${FH_SEL.size ? "" : "disabled"} onclick="armDelete(this, () => fhApagarSel())">Apagar selecionados</button></div>`
        : `<button class="btn pri" style="width:100%;justify-content:center" onclick="openHora(null,'${tec}')">+ Registar horas</button>`}</div>
      ${FH_MODO ? "" : NV() && VE_STOCK() ? nvFolhaSaidas(tec, fhIni, fim) : secAb("ico-print", "c-blue", VE_STOCK() ? "Imprimir e Excel" : "Imprimir", VE_STOCK() ? "semana, outro período, declaração ou Excel" : "semana ou outro período", `<div class="pf-list">
        <button type="button" class="pf-row" onclick="printSemana('${tec}')"><span class=t><b>Esta semana</b><span>${fmtDate(fhIni).slice(0, 5)} a ${fmtDate(fim).slice(0, 5)}</span></span><span class="chev">›</span></button>
        ${VE_STOCK() ? `<button type="button" class="pf-row" onclick="openDeclaracao('${tec}')"><span class=t><b>Declaração</b><span>para assinar</span></span><span class="chev">›</span></button>
        <button type="button" class="pf-row" onclick="folhaExcelSemana('${tec}')"><span class=t><b>Excel para o Gecond</b><span>esta semana, uma linha por serviço</span></span><span class="chev">›</span></button>` : ""}</div>
        <div class="grid2" style="margin-top:10px"><label class="f" style="margin:0"><span>De</span><input id="fp_de" type="date" value="${esc(fhIni)}"></label><label class="f" style="margin:0"><span>Até</span><input id="fp_ate" type="date" value="${esc(fim)}"></label></div>
        <button class="btn" style="width:100%;justify-content:center;margin-top:8px" onclick="printPeriodo('${tec}')"><i class=ico-print></i>Imprimir outro período</button>
        ${VE_STOCK() ? `<button class="btn" style="width:100%;justify-content:center;margin-top:8px" onclick="folhaExcelPeriodo('${tec}')">Excel de outro período</button>` : ""}`)}
      ${VE_STOCK() && l.length && !FH_MODO ? `<button type="button" class="cdel" style="color:var(--muted);padding-top:0" onclick="fhModo(true)">Selecionar vários para apagar</button>` : ""}`);
}
function printSemana(tec){ const i = fhIni || segDe(today()); return printFolha(tec, i, addDays(i, 6)); }
function printPeriodo(tec){ return printFolha(tec, val("fp_de"), val("fp_ate")); }
function fecharFolha(){ fhTec = ""; closeSheet(); }
function abrirFolha(tec){ fhIni = ""; openFolha(tec); }
// cabeçalho comum das folhas de horas / declaração
const prhCab = (titulo, sub, dir) => `<div class="prh-cab"><div class="prh-logo">${prLogo() || `<b>${esc((S.empresa || {}).nome || "")}</b>`}</div><div class="prh-tit"><h1>${titulo}</h1>${sub ? `<div class="prh-sub">${sub}</div>` : ""}${dir ? `<div class="prh-per">${dir}</div>` : ""}</div></div>`;
async function printFolha(tec, ini, fim){
  if(!ini || !fim || fim < ini){ toast("Escolha as datas."); return; }
  await carregarHoras(tec, ini, fim); const l = horasDe(tec, ini, fim); const tot = l.reduce((a, h) => a + h.minutos, 0);
  const dias = {}; for(const h of l) (dias[h.dia] ||= []).push(h);
  const semana = ini === segDe(ini) && fim === addDays(ini, 6);
  const corpo = Object.keys(dias).sort().map(d => {
    const ls = dias[d]; const td = ls.reduce((a, h) => a + h.minutos, 0);
    return ls.map((h, k) => `<tr>${k === 0 ? `<td class="dia" rowspan="${ls.length}"><b>${DSEM[new Date(d + "T12:00:00").getDay()]}</b><br>${fmtDate(d).slice(0, 5)}</td>` : ""}<td>${esc(localHC(h))}</td><td class="c">${esc(h.entrada)}</td><td class="c">${esc(h.saida)}</td><td class="c b">${hm(h.minutos)}</td><td class="desc">${esc(h.descricao)}</td></tr>`).join("")
      + `<tr class="sub"><td colspan="4" class="r">Total do dia</td><td class="c b">${hm(td)}</td><td></td></tr>`;
  }).join("");
  if(semana){
    // uma semana: grelha com um dia por coluna (folha A4 deitada), como a folha em papel
    const cols = []; for(let k = 0; k < 7; k++){ const d = addDays(ini, k); if(k < 5 || dias[d]) cols.push(d); }
    await printHtml(`<div class="pr prh fit1 deitado sem">${prhCab("Folha de horas", esc(nm(tec)), "Semana de " + fmtDate(ini) + " a " + fmtDate(fim) + " · Total " + hm(tot))}
      <div class="prh-gr" style="grid-template-columns:repeat(${cols.length},1fr)">${cols.map(d => { const ls = dias[d] || []; const td = ls.reduce((a, h) => a + h.minutos, 0);
        return `<div class="prh-col"><div class="prh-dh"><b>${["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][new Date(d + "T12:00:00").getDay()]}</b><span>${fmtDate(d).slice(0, 5)}</span></div>
          ${ls.map(h => `<div class="prh-it"><div class="pi-l">${esc(localHC(h))}</div><div class="pi-h">${esc(h.entrada)} – ${esc(h.saida)}<b>${hm(h.minutos)}</b></div>${h.descricao ? `<div class="pi-d">${esc(h.descricao)}</div>` : ""}</div>`).join("") || `<div class="prh-vz">—</div>`}
          <div class="prh-dt">Total do dia <b>${td ? hm(td) : "—"}</b></div></div>`; }).join("")}</div>
      <div class="prh-pe"><span>${l.length} registos · ${new Set(l.map(localH)).size} prédios / tarefas</span><span>Total da semana <b>${hm(tot)}</b></span></div></div>`);
    return;
  }
  await printHtml(`<div class="pr prh fit1 deitado${l.length > 18 ? " compacto" : ""}">${prhCab("Folha de horas", esc(nm(tec)), (semana ? "Semana de " : "Período de ") + fmtDate(ini) + " a " + fmtDate(fim))}
    <div class="prh-res"><div><b>${hm(tot)}</b><span>Total de horas</span></div><div><b>${Object.keys(dias).length}</b><span>Dias com registo</span></div><div><b>${new Set(l.map(localH)).size}</b><span>Prédios / tarefas</span></div><div><b>${l.length}</b><span>Registos</span></div></div>
    <table class="prh-t"><thead><tr><th style="width:15mm">Dia</th><th>Prédio / tarefa</th><th class="c" style="width:15mm">Entrada</th><th class="c" style="width:15mm">Saída</th><th class="c" style="width:15mm">Total</th><th>Descrição do serviço</th></tr></thead>
    <tbody>${corpo || `<tr><td colspan="6" class="c">Sem registos neste período.</td></tr>`}</tbody>
    <tfoot><tr><td colspan="4" class="r">Total ${semana ? "da semana" : "do período"}</td><td class="c">${hm(tot)}</td><td></td></tr></tfoot></table></div>`);
}
// último período já fechado: ex. dia 26 → de 26 do mês anterior até 25 deste mês (ou do anterior, se ainda não chegou ao 25)
function periodoPago(di){
  const t = today(); const [y, m, d] = t.split("-").map(Number);
  if(di <= 1){ const ini = d >= 28 ? `${y}-${pad(m)}-01` : iso(new Date(y, m - 2, 1)); const [yy, mm] = ini.split("-").map(Number); return [ini, iso(new Date(yy, mm, 0))].map(x => x > t ? t : x); }
  const fimMes = d >= di - 1 ? [y, m] : [m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1];
  const fim = iso(new Date(fimMes[0], fimMes[1] - 1, di - 1)); const ini = iso(new Date(fimMes[0], fimMes[1] - 2, di));
  return [ini, fim];
}
window.periodoPago = periodoPago;
async function openDeclaracao(tec){
  if(!VE_STOCK()) return;
  const { data } = await sb.from("folha_valor").select("*").eq("user_id", tec).maybeSingle();
  const di = (data && data.dia_inicio) || 1; const [de, ate] = periodoPago(di);
  openSheet("Declaração — " + esc(nm(tec)), `<p style="margin-top:0;font-size:14px;color:var(--muted)">Resumo por prédio e por semana, com o valor a receber. Só aparece para si.</p>
    <div class="grid2"><label class="f"><span>De</span><input id="dc_de" type="date" value="${de}"></label><label class="f"><span>Até</span><input id="dc_ate" type="date" value="${ate}"></label></div>
    <div class="grid2"><label class="f"><span>Valor por hora (€)</span><input id="dc_v" inputmode="decimal" value="${data ? String(data.valor).replace(".", ",") : ""}" placeholder="Ex.: 5,50"></label><label class="f"><span>O período começa no dia</span><input id="dc_di" type="number" min="1" max="28" value="${di}" onchange="const p=periodoPago(+this.value||1);dc_de.value=p[0];dc_ate.value=p[1]"></label></div><div class="grid2"><label class="f"><span>Local (para a data)</span><input id="dc_loc" value="${esc(lsGet("declLocal") || "")}" placeholder="Ex.: Freamunde"></label></div>
    <div class="actions"><button class="btn" onclick="openFolha('${tec}')">Voltar</button><span class="sp"></span><button class="btn pri" onclick="printDeclaracao('${tec}')"><i class=ico-print></i>Imprimir declaração</button></div>`);
}
async function printDeclaracao(tec){
  const ini = val("dc_de"), fim = val("dc_ate"), v = parseFloat((val("dc_v") || "").replace(",", ".")) || 0, loc = val("dc_loc"); lsSet("declLocal", loc);
  if(!ini || !fim || fim < ini){ toast("Escolha as datas."); return; }
  await sb.from("folha_valor").upsert({ user_id: tec, valor: v, dia_inicio: Math.min(28, Math.max(1, parseInt(val("dc_di")) || 1)) });
  await carregarHoras(tec, ini, fim); const l = horasDe(tec, ini, fim);
  // semanas (seg–sex) que caem dentro do período; uma semana só com sábado/domingo no período fica de fora se não tiver horas
  const sems = []; for(let d = segDe(ini); d <= fim; d = addDays(d, 7)){ const a = d < ini ? ini : d, b = addDays(d, 4) < fim ? addDays(d, 4) : fim; if(a <= b || l.some(h => segDe(h.dia) === d)) sems.push(d); }
  // Na declaração, as horas de "Manutenção" e "Reunião de manutenção" não aparecem à parte:
  // em cada semana são repartidas pelos prédios onde trabalhou, sempre para o que tem menos horas (de meia em meia hora).
  // "Deixar detergentes" (em qualquer prédio) também conta como manutenção
  const ePool = h => (!h.condoId && /^(reuni[aã]o de manuten[cç][aã]o|manuten[cç][aã]o)$/i.test((h.local || "").trim())) || /\b(deixar|levar|entregar)\s+(os\s+)?detergentes?\b/i.test(h.descricao || "");
  const lin = {}; const pool = {};
  // Enfeites de Natal: repartidos pelos prédios da semana; se a semana tem menos de 3 prédios, passa tudo para a semana seguinte,
  // e cada semana só recebe no máximo tantas horas de Natal quantas as horas feitas em prédios (o resto passa para a seguinte). A última semana fica com o que sobrar.
  const eNatal = h => ePool(h) && /natal|enfeite/i.test((h.descricao || "") + " " + (h.local || ""));
  const natal = {};
  for(const h of l){ const s0 = segDe(h.dia); if(eNatal(h)){ natal[s0] = (natal[s0] || 0) + h.minutos; continue; } if(ePool(h)){ pool[s0] = (pool[s0] || 0) + h.minutos; continue; } const k = localHC(h); (lin[k] ||= {}); lin[k][s0] = (lin[k][s0] || 0) + h.minutos; }
  { const ws = [...new Set([...sems, ...Object.keys(natal)])].sort(); let transp = 0;
    ws.forEach((s0, i) => { const tem = transp + (natal[s0] || 0); if(!tem) return;
      const alvo = Object.keys(lin).filter(k => lin[k][s0] > 0 && !/^(armaz|escrit)/i.test(k));
      const hp = alvo.reduce((a, k) => a + lin[k][s0], 0);
      const cap = i === ws.length - 1 ? Infinity : (alvo.length < 3 ? 0 : Math.floor(hp / 30) * 30);
      const q = Math.min(tem, cap); if(q > 0) pool[s0] = (pool[s0] || 0) + q; transp = tem - q; }); }
  for(const s0 of Object.keys(pool)){
    let resto = pool[s0]; const alvo = Object.keys(lin).filter(k => lin[k][s0] > 0 && !/^(armaz|escrit)/i.test(k));
    if(!alvo.length){ const k = "Manutenção"; (lin[k] ||= {}); lin[k][s0] = (lin[k][s0] || 0) + resto; continue; }
    while(resto > 0){ const k = alvo.slice().sort((a, b) => lin[a][s0] - lin[b][s0] || a.localeCompare(b, "pt"))[0]; const q = Math.min(30, resto); lin[k][s0] += q; resto -= q; }
  }
  const n1 = x => x ? (x / 60).toFixed(1) : "";
  const totS = s0 => l.filter(h => segDe(h.dia) === s0).reduce((a, h) => a + h.minutos, 0);
  const totH = l.reduce((a, h) => a + h.minutos, 0) / 60; const totE = Math.round(totH * v * 100) / 100;
  const sl = s0 => { const a = s0 < ini ? ini : s0; let b = addDays(s0, 4) < fim ? addDays(s0, 4) : fim; if(b < a) b = addDays(s0, 6) < fim ? addDays(s0, 6) : fim; const ult = l.filter(h => segDe(h.dia) === s0).map(h => h.dia).sort().pop(); if(ult && ult > b) b = ult; return fmtDate(a).slice(0, 5) + " – " + fmtDate(b).slice(0, 5); };
  const ext = d => { const x = new Date(d + "T12:00:00"); return x.getDate() + " de " + x.toLocaleDateString("pt-PT", { month: "long" }) + (d.slice(0, 4) !== fim.slice(0, 4) || d === fim ? " de " + d.slice(0, 4) : ""); };
  const hj = new Date(), hojeExt = `${hj.getDate()} de ${hj.toLocaleDateString("pt-PT", { month: "long" })} de ${hj.getFullYear()}`;   // a data é sempre a do dia em que se imprime
  const linhas = Object.keys(lin).sort((a, b) => a.localeCompare(b, "pt"));
  const emp = S.empresa || {}; const cor = /^#[0-9a-f]{6}$/i.test(emp.cor || "") ? emp.cor : "#404040";
  // igual à declaração em Excel: logo, linha de cor, DECLARAÇÃO ao centro, tabela por semana, resumo com total a receber em destaque, data e assinaturas
  await printHtml(`<div class="pr dcl fit1${linhas.length > 22 ? " compacto" : ""}" style="--dc:${cor}">
    <div class="dcl-top"><div class="dcl-logo">${prLogo() || `<b>${esc(emp.nome || "")}</b>`}</div><div class="dcl-loc">${esc(loc)}</div></div>
    <h1 class="dcl-h">DECLARAÇÃO</h1><div class="dcl-s">Prestação de serviços de manutenção</div>
    <p class="dcl-txt">Declara-se, para os devidos efeitos, que ${esc(nm(tec))} recebeu a quantia de <b>${eur(totE)}</b><br>relativa à prestação de serviços no período de ${ext(ini)} a ${ext(fim)}.</p>
    <table class="dcl-t"><thead><tr><th class="l">Local / Tarefa</th>${sems.map(s0 => `<th>${sl(s0)}</th>`).join("")}<th>Total (h)</th></tr></thead>
    <tbody>${linhas.map(k => `<tr><td class="l">${esc(k)}</td>${sems.map(s0 => `<td>${n1(lin[k][s0])}</td>`).join("")}<td class="b">${n1(Object.values(lin[k]).reduce((a, b) => a + b, 0))}</td></tr>`).join("") || `<tr><td class="l" colspan="${sems.length + 2}">Sem horas neste período.</td></tr>`}</tbody>
    <tfoot><tr><td class="l">Total por semana</td>${sems.map(s0 => `<td>${n1(totS(s0))}</td>`).join("")}<td>${totH.toFixed(1)}</td></tr></tfoot></table>
    <table class="dcl-r"><tr><td>Total de horas</td><td>${totH.toFixed(1)} h</td></tr><tr><td>Valor por hora</td><td>${eur(v)}</td></tr><tr class="tot"><td>Total a receber</td><td>${eur(totE)}</td></tr></table>
    <p class="dcl-data">${esc(loc)}${loc ? ", " : ""}${hojeExt}</p>
    <div class="dcl-ass"><div>A Administração</div><div>O Colaborador<small>(${esc(nm(tec))})</small></div></div>
    ${emp.nome ? `<div class="dcl-rod">${esc(emp.nome)}${emp.subtitulo ? " — " + esc(emp.subtitulo) : ""}</div>` : ""}</div>`);
}
async function setFolhaVer(id, v){
  if(!VE_STOCK()) return;
  const { error } = await sb.from("perfis").update({ folha_ver: v }).eq("id", id); if(error){ writeErr(error); return; }
  S.equipa[id] = { ...S.equipa[id], folhaVer: v }; openPessoa(id); toast(v ? nm(id) + " passa a ver a folha de horas." : "Só o senhor vê a folha de horas de " + nm(id) + ".");
}
async function setFolhaHoras(id, v){
  if(!VE_STOCK()) return;
  const { error } = await sb.from("perfis").update({ folha_horas: v }).eq("id", id); if(error){ writeErr(error); return; }
  S.equipa[id] = { ...S.equipa[id], folhaHoras: v }; closeSheet(); render(); toast(v ? nm(id) + " passa a ter folha de horas." : "Folha de horas desligada para " + nm(id) + ".");
}
async function setSoRegMat(id, v){
  if(!VE_STOCK()) return;
  const { error } = await sb.from("perfis").update({ so_regista_material: v }).eq("id", id);
  if(error){ if(/so_regista_material/.test(error.message || "")) toast("Falta preparar a base de dados (ficheiro SO_MATERIAL)."); else writeErr(error); return; }
  S.equipa[id] = { ...S.equipa[id], soRegistaMaterial: v }; closeSheet(); render();
  toast(v ? nm(id) + " passa a registar só o material." : nm(id) + " volta a registar tudo.");
}
async function setVePrev(id, v){
  if(!VE_STOCK()) return;
  const { data, error } = await sb.from("perfis").update({ ve_prev: v }).eq("id", id).select("ve_prev").maybeSingle();
  if(error){ writeErr(error); return; }
  if(!data || !!data.ve_prev !== v){ toast("Não foi possível mudar o acesso à Preventiva."); return; }
  S.equipa[id] = { ...S.equipa[id], vePrev: v }; render();
  toast(v ? nm(id) + " passa a ver a Preventiva." : nm(id) + " deixa de ver a Preventiva.");
}
async function setPedeMat(id, v){
  if(!VE_STOCK()) return;
  const { data, error } = await sb.from("perfis").update({ pede_mat: v }).eq("id", id).select("pede_mat").maybeSingle();
  if(error){ writeErr(error); return; }
  if(!data || !!data.pede_mat !== v){ toast("Não foi possível mudar os pedidos de material."); return; }
  S.equipa[id] = { ...S.equipa[id], pedeMat: v }; render();
  toast(v ? nm(id) + " passa a poder pedir material." : nm(id) + " deixa de poder pedir material.");
}
async function setVisualNovo(id, v){
  if(!VE_STOCK()) return;
  const { data, error } = await sb.from("perfis").update({ visual_novo: v }).eq("id", id).select("visual_novo").maybeSingle();
  if(error){ writeErr(error); return; }
  if(!data || !!data.visual_novo !== v){ toast("Não foi possível mudar o visual."); return; }
  S.equipa[id] = { ...S.equipa[id], visualNovo: v }; render();
  toast(v ? nm(id) + " passa a ter o visual novo." : nm(id) + " volta ao visual de sempre.");
}
async function setVeFat(id, v){
  if(!VE_STOCK()) return;
  const { data, error } = await sb.from("perfis").update({ ve_fat: v }).eq("id", id).select("ve_fat").maybeSingle();
  if(error){ writeErr(error); return; }
  if(!data || !!data.ve_fat !== v){ toast("Não foi possível mudar o acesso à Faturação."); return; }
  S.equipa[id] = { ...S.equipa[id], veFat: v }; render();
  toast(v ? nm(id) + " passa a ver a Faturação." : nm(id) + " deixa de ver a Faturação.");
}
async function setRondaOn(id, v){
  if(!VE_STOCK()) return;
  const { data, error } = await sb.from("perfis").update({ ronda_on: v }).eq("id", id).select("ronda_on").maybeSingle();
  if(error){ writeErr(error); return; }
  if(!data || !!data.ronda_on !== v){ toast("Não foi possível mudar a ronda semanal."); return; }
  S.equipa[id] = { ...S.equipa[id], rondaOn: v }; render();
  toast(v ? nm(id) + " passa a ver a ronda semanal." : nm(id) + " deixa de ver a ronda semanal.");
}
async function setVePlano(id, v){
  if(!VE_STOCK()) return;
  const { data, error } = await sb.from("perfis").update({ ve_plano: v }).eq("id", id).select("ve_plano").maybeSingle();
  if(error){ writeErr(error); return; }
  if(!data || !!data.ve_plano !== v){ toast("Não foi possível mudar o acesso ao Plano."); return; }
  S.equipa[id] = { ...S.equipa[id], vePlano: v }; render(); openPessoa(id);
  toast(v ? nm(id) + " passa a ver o Plano." : nm(id) + " deixa de ver o Plano.");
}
async function setOculto(id, oculto){
  if(!VE_STOCK()) return;
  const { error } = await sb.from("perfis").update({ oculto }).eq("id", id);
  if(error){ if(/oculto/.test(error.message || "")) toast("Falta preparar a base de dados (ficheiro CONTAS_OCULTAS)."); else writeErr(error); return; }
  S.equipa[id] = { ...S.equipa[id], oculto }; closeSheet(); render(); toast(oculto ? "Só a sua conta vê esta pessoa." : "Esta pessoa volta a ser visível para todos.");
}
async function setAtivo(id, ativo){
  if(!GERE_CONTAS()) return;
  try{ await callUsers({ acao: "ativo", user_id: id, ativo }); S.equipa[id] = { ...S.equipa[id], ativo }; closeSheet(); render(); toast(ativo ? "Conta reativada." : "Conta desativada."); }
  catch(e){ toast(e.message); }
}

/* ---------- materiais do armazém ---------- */
async function addMat(){
  if(!VE_STOCK()) return;
  const codigo = val("m_cod").toUpperCase().replace(/\s+/g, "-"), nome = val("m_nome");
  if(!codigo || !nome){ toast("Indique o código e a descrição."); return; }
  let g = val("m_grp"); if(g === "__novo") g = val("m_grp_novo");
  if(!g){ toast("Indique o nome do novo grupo."); return; }
  const novoGrupo = !gruposMat().includes(g);
  if(!S.matGrupoCol && novoGrupo){ toast("Falta preparar a base de dados para grupos novos (ficheiro GRUPOS)."); return; }
  const ordem = Math.max(0, ...Object.values(S.mat).map(m => m.ordem || 0)) + 1;
  const row = { codigo, nome, ordem, ativo: true, ...(S.matGrupoCol ? { grupo: g } : {}), ...(S.matFornCol && val("m_forn") ? { fornecedor: val("m_forn") } : {}) };
  if(!S.matGrupoCol) row.ordem = { "Limpeza": 100, "Placas": 200, "Iluminação": 300 }[g] + ordem || 900 + ordem;
  const { error } = await sb.from("materiais").upsert(row);
  if(error) return writeErr(error);
  S.mat[codigo] = row; matOpen.add(g); render(); toast("Material adicionado.");
}
async function rmMat(codigo){
  if(!VE_STOCK()) return;
  const m = S.mat[codigo]; if(!m) return;
  const { error } = await sb.from("materiais").update({ ativo: false }).eq("codigo", codigo);
  if(error) return writeErr(error);
  S.mat[codigo] = { ...m, ativo: false }; render(); toast(m.nome + " retirado da lista.");
}

async function setPreco(codigo, v){
  if(!VE_STOCK()) return;
  const preco = parsePrice(v); if(preco === null && String(v).trim() !== ""){ toast("Preço inválido."); return; }
  const { error } = preco === null ? await sb.from("materiais_precos").delete().eq("codigo", codigo) : await sb.from("materiais_precos").upsert({ codigo, preco });
  if(error) return writeErr(error);
  if(preco === null) delete S.precos[codigo]; else S.precos[codigo] = preco;
  toast("Preço guardado: " + (S.mat[codigo] || {}).nome + (preco === null ? " sem preço" : " " + eur(preco)));
}
async function gravarTarifas(t){
  const ex = t.extras || {};
  const { error } = await sb.from("tarifas").upsert({ id: 1, deslocacao: t.deslocacao, hora: t.hora, ...(t.novas ? { extra_a: ex.A ?? 50, extra_e: ex.E ?? 75 } : {}), ...(t.extrasCol ? { extras: ex } : {}) });
  if(error){ writeErr(error); return false; }
  S.tarifas = t; return true;
}
async function setTarifa(k, v){
  if(!VE_STOCK()) return;
  const n = parsePrice(v); if(n === null){ toast("Valor inválido."); return; }
  if(await gravarTarifas({ ...S.tarifas, [k]: n })){ render(); toast("Tarifa guardada: " + eur(n)); }
}
/* ---------- tipos de manutenção extra (Tarifas e preços) ---------- */
function tiposPanel(){
  const T = S.tarifas; const at = tiposAtivos(); const tirados = (S.tiposM || []).filter(t => !t.ativo);
  const linhas = at.map(t => `<div class="trow tmrow"><input class="tmnome" value="${esc(t.nome)}" ${S.tiposOk ? `onchange="setTipoNome('${esc(t.chave)}', this.value)"` : "disabled"} aria-label="Nome do tipo">${eurIn(numPt((T.extras || {})[t.chave]), `setExtraPreco('${esc(t.chave)}', this.value)`)}${S.tiposOk ? `<button type="button" class="tmx" onclick="armTipo(this,'${esc(t.chave)}')">Tirar</button>` : ""}</div>`).join("");
  if(!S.tiposOk) return linhas;
  return `${linhas}
    <div class="tmnovo"><input id="tm_nome" placeholder="Novo tipo"><span class="eurin"><input id="tm_preco" inputmode="decimal" placeholder="0,00"><span>€</span></span><button type="button" class="btn sm" onclick="novoTipo()">+ Juntar</button></div>
    ${tirados.length ? `<div class="hint">Tirados (as ordens antigas mantêm-nos): ${tirados.map(t => `${esc(t.nome)} <a href="#" onclick="reporTipo('${esc(t.chave)}');return false">repor</a>`).join(" · ")}</div>` : ""}`;
}
async function setExtraPreco(k, v){
  if(!VE_STOCK()) return;
  const n = parsePrice(v); if(n === null){ toast("Valor inválido."); return; }
  if(await gravarTarifas({ ...S.tarifas, extras: { ...(S.tarifas.extras || {}), [k]: n } })){ render(); toast(exNome(k) + ": " + eur(n)); }
}
async function setTipoNome(k, v){
  if(!VE_STOCK()) return; const nome = String(v || "").trim(); if(!nome){ toast("Escreva um nome."); render(); return; }
  if((S.tiposM || []).some(t => t.chave !== k && t.nome.toLowerCase() === nome.toLowerCase())){ toast("Já existe um tipo com esse nome."); render(); return; }
  const { error } = await sb.from("tipos_manutencao").update({ nome }).eq("chave", k); if(error) return writeErr(error);
  S.tiposM = S.tiposM.map(t => t.chave === k ? { ...t, nome } : t); render(); toast("Nome guardado.");
}
async function novoTipo(){
  if(!VE_STOCK()) return; const nome = val("tm_nome"); if(!nome){ toast("Escreva o nome do tipo."); return; }
  if((S.tiposM || []).some(t => t.nome.toLowerCase() === nome.toLowerCase())){ toast("Já existe um tipo com esse nome."); return; }
  const pv = val("tm_preco"); const preco = pv ? parsePrice(pv) : 0; if(preco === null){ toast("Preço inválido."); return; }
  const chave = "t" + Date.now().toString(36); const ordem = Math.max(0, ...(S.tiposM || []).map(t => t.ordem)) + 1;
  const { error } = await sb.from("tipos_manutencao").insert({ chave, nome, ordem, ativo: true }); if(error) return writeErr(error);
  S.tiposM = [...(S.tiposM || []), { chave, nome, ordem, ativo: true }];
  await gravarTarifas({ ...S.tarifas, extras: { ...(S.tarifas.extras || {}), [chave]: preco } });
  render(); ["tm_nome", "tm_preco"].forEach(i => { const el = document.getElementById(i); if(el) el.value = ""; }); toast(nome + " juntado: " + eur(preco));
}
async function tipoAtivo(k, ativo){
  const { error } = await sb.from("tipos_manutencao").update({ ativo }).eq("chave", k); if(error) return writeErr(error);
  S.tiposM = S.tiposM.map(t => t.chave === k ? { ...t, ativo } : t); render(); toast(exNome(k) + (ativo ? " reposto." : " tirado. As ordens antigas mantêm-no."));
}
function armTipo(btn, k){
  if(btn.classList.contains("arm")){ tipoAtivo(k, false); return; }
  btn.classList.add("arm"); btn.textContent = "Confirmar";
  setTimeout(() => { if(btn.isConnected){ btn.classList.remove("arm"); btn.textContent = "Tirar"; } }, 4000);
}
const reporTipo = k => tipoAtivo(k, true);
function setSemCusto(id, on){ updOt(id, { semCusto: !!on }); toast(on ? "Marcada como acompanhamento sem custo." : "Desmarcada."); }
function setAcomp(id, campo, v){ const o = S.ots[id]; if(!o) return; const t = String(v || "").trim(); if((o[campo] || "") === t) return; updOt(id, { [campo]: t }); }
function setSoMaterial(id, on){ updOt(id, { soMaterial: !!on }); toast(on ? "Marcada como só entrega de material." : "Desmarcada."); }
function setDesloc(id, v){ const n = Math.max(0, parseInt(v) || 0); updOt(id, { deslocacoes: n }); }
function setPartPrice(id, i, v){
  const o = S.ots[id]; if(!o) return; const p = parsePrice(v);
  const pecas = (o.pecas || []).map((x, j) => { if(j !== i) return x; const y = { ...x }; if(p === null || (x.c && S.precos[x.c] === p)) delete y.p; else y.p = p; return y; });
  updOt(id, { pecas });
}

/* ---------- exportação ---------- */
function download(name, text, type){
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
// última cópia de segurança: guardada no servidor (conta para todos os aparelhos); o valor local fica só como recurso
const ultimaCopia = () => { let l = ""; try{ l = localStorage.getItem("ultimaCopia") || ""; }catch(e){} const sv = (S.empresa && S.empresa.ultima_copia) || ""; return sv > l ? sv : l; };
async function backupCompleto(btn){
  if(!VE_STOCK()) return;
  if(!IS_ADMIN) return;
  if(btn){ btn.disabled = true; btn.textContent = "A preparar…"; }
  const tabelas = ["condominios", "condominos", "equipamentos", "planos", "ordens", "materiais", "materiais_precos", "tarifas", "tarifas_tecnico", "tipos_manutencao", "empresa", "zonas_resp", "perfis", ...(VE_STOCK() ? ["stock_locais", "stock_artigos", "stock_mov"] : []), ...(ENC() ? ["encomendas", "fornecedores"] : [])];
  const out = { app: "Manutenção", versao: 1, exportado_em: nowIso(), exportado_por: nm(ME), tabelas: {} }; const falhas = [];
  for(const t of tabelas){
    const rows = []; let from = 0;
    try{ for(;;){ const { data, error } = await sb.from(t).select("*").range(from, from + 999); if(error) throw error; rows.push(...data); if(data.length < 1000) break; from += 1000; } out.tabelas[t] = rows; }
    catch(e){ falhas.push(t); }
  }
  const nf = Object.values(S.ots).reduce((a, o) => a + (o.fotos || []).length, 0);
  out.fotos = { quantidade: nf, nota: "As fotografias ficam no Supabase Storage (pasta 'fotos'); este ficheiro guarda só os caminhos." };
  download(`copia-seguranca-manutencao-${today()}.json`, JSON.stringify(out), "application/json");
  try{ localStorage.setItem("ultimaCopia", today()); }catch(e){}
  try{ if(S.empresa && S.empresa.id != null){ await sb.from("empresa").update({ ultima_copia: today() }).eq("id", S.empresa.id); S.empresa.ultima_copia = today(); } }catch(e){}
  if(btn){ btn.disabled = false; btn.innerHTML = "<i class=ico-save></i>Fazer cópia de segurança"; }
  toast(falhas.length ? "Cópia feita, mas sem: " + falhas.join(", ") : "Cópia de segurança guardada (" + Object.values(out.tabelas).reduce((a, r) => a + r.length, 0) + " registos).");
  render();
}
// Conselho do tempo para o ecrã principal (técnicos e escritório)
// Aviso do tempo no Início: muda com a previsão (quando chove, quanto, frio, calor, dias secos)
// e a dica muda todos os dias.
const DICAS_TEMPO = {
  chuva: [
    "Bom momento para verificar caleiros, ralos e tubos de queda antes da chuva.",
    "Confirme que as grelhas das garagens e os ralos dos terraços estão desentupidos.",
    "Se há infiltrações pendentes, vale a pena ver as zonas afetadas logo a seguir à chuva — é quando melhor se vê de onde entra a água.",
    "Trabalhos em telhados e terraços ficam para dias secos; aproveite para trabalho interior (iluminação, campainhas, portas).",
    "Tapetes à entrada dos prédios evitam escorregadelas nos halls com piso molhado.",
    "Verifique as bombas de esgoto e de águas pluviais nas caves antes de chover forte.",
  ],
  seco: [
    "Dias secos à vista: boa altura para trabalhos exteriores, telhados e terraços.",
    "Aproveite o tempo seco para limpar caleiros e tubos de queda.",
    "Bom tempo para pinturas e retoques exteriores e para marcar trabalhos em fachadas.",
    "Tempo seco é bom para rever impermeabilizações e selagens antes da próxima chuva.",
    "Boa altura para afinar portões de garagem e rever iluminação exterior.",
  ],
  frio: [
    "Noites frias: atenção a canos expostos e contadores no exterior.",
    "Com frio e humidade, os pisos exteriores e rampas de garagem ficam escorregadios.",
    "O frio pode prender fechaduras e trincos exteriores — um pouco de lubrificante ajuda.",
  ],
  calor: [
    "Muito calor: trabalhos em telhados e terraços de manhã cedo ou ao fim da tarde.",
    "Com calor, leve água para as intervenções e evite as horas de maior sol.",
    "Os comandos e motores de portões aquecem ao sol — bom momento para verificar se funcionam bem.",
  ],
};
function meteoAviso(){
  if(!meteo || !meteo.dias || !meteo.dias.length) return "";
  const t = today(); const prox = meteo.dias.filter(d => d.data >= t).slice(0, 4); if(!prox.length) return "";
  const nDia = Math.floor(Date.parse(t) / 864e5); const dica = k => DICAS_TEMPO[k][nDia % DICAS_TEMPO[k].length];
  const qd = d => { const k = diffDays(d.data, t); return k === 0 ? "hoje" : k === 1 ? "amanhã" : DIAS_SEM[new Date(d.data + "T12:00:00").getDay()].toLowerCase(); };
  const caixa = (ic, tit, txt) => `<div class="note wxnote" onclick="openMeteo()"><span style="font-size:22px;line-height:1">${ic}</span><span><b>${tit}</b> ${txt}</span></div>`;
  const chuva = prox.slice(0, 3).find(d => d.prob >= 70);
  if(chuva){
    const dias = prox.slice(0, 3).filter(d => d.prob >= 70).length;
    const tit = dias >= 2 ? `Chuva prevista a partir de ${qd(chuva)} (${chuva.prob}%), vários dias.` : `Chuva prevista ${qd(chuva)} (${chuva.prob}%).`;
    return caixa(chuva.prob >= 90 ? "⛈️" : "🌧️", tit, dica("chuva"));
  }
  const frio = prox.slice(0, 3).find(d => d.tMin <= 3);
  if(frio) return caixa("🥶", `Frio ${qd(frio)}: mínima de ${Math.round(frio.tMin)}°.`, dica("frio"));
  const calor = prox.slice(0, 3).find(d => d.tMax >= 30);
  if(calor) return caixa("🥵", `Calor ${qd(calor)}: máxima de ${Math.round(calor.tMax)}°.`, dica("calor"));
  if(prox.slice(0, 3).every(d => d.prob < 30)) return caixa("☀️", "Sem chuva nos próximos dias.", dica("seco"));
  return "";
}
/* ---------- horas da folha (ex.: Meireles) que podem corresponder a ocorrências abertas ---------- */
let FOC = null, FOC_A = false;
const FOC_GR = [["luz","luzes","lamp","ilumi","foco","electr","eletr","quadr","disju","tomad","interr","sensor"],["sanea","entup","esgot","inund","ralo","cano","caleir","algero","sifão","sifao"],["fuga","agua","infil","humid","pingo"],["bomba","hidro","press"],["porta","portã","porto","fecha","mola","trinc","chave","fechad"],["campa","video","intercom","porteiro"],["telha","telhad","cobert"],["eleva"],["rega","jardi","relva"],["pint","parede","reboc","fissur"],["garag"],["contad"]];
const FOC_STOP = new Set(["manut","verif","frent","entra","predi","edifi","andar","casa","junto","fazer","feito","porque","para","esta","este","dentro","fora","lado","nova","novo","geral","verificacao","verificação"].map(x => x.slice(0, 5)));
const focNorm = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const focToks = t => { const w = focNorm(t).split(/[^a-z0-9]+/).filter(x => x.length >= 3);
  const r = new Set(); for(const x of w){ const g = FOC_GR.findIndex(gr => gr.some(k => x.startsWith(focNorm(k)))); if(g >= 0) r.add("g" + g); else if(x.length >= 5 && !FOC_STOP.has(x.slice(0, 5))) r.add(x.slice(0, 5)); } return r; };
function focNao(){ try{ return new Set(JSON.parse(localStorage.getItem("focNao") || "[]")); }catch(e){ return new Set(); } }
async function focCarregar(){
  if(FOC_A || !VE_STOCK()) return; FOC_A = true;
  const tecs = Object.values(S.equipa).filter(u => u.soRegistaMaterial && u.ativo !== false).map(u => u.id); if(!tecs.length){ FOC = []; return; }
  const ini = addDays(today(), -45);
  let data = []; try{ const r = await sb.from("horas").select("*").in("tecnico", tecs).gte("dia", ini); data = (r.data || []).map(fromRow); }catch(e){ FOC = []; return; }
  const nao = focNao(); const out = [];
  for(const h of data){ if(!h.condoId || !(h.descricao || "").trim()) continue; const th = focToks(h.descricao); if(!th.size) continue;
    for(const o of Object.values(S.ots)){
      if(condoOf(o) !== h.condoId || !["aberta","curso"].includes(o.estado) || isExt(o) || (o.criada && o.criada > h.dia)) continue;
      if(nao.has(h.id + "|" + o.id) || (Array.isArray(o.focNao) && o.focNao.includes(h.id))) continue;
      const to = focToks(o.titulo + " " + (o.descricao || "")); const comum = [...th].filter(x => to.has(x));
      if(comum.length) out.push({ h, o, sc: comum.length + (o.tecnico === h.tecnico ? 0.5 : 0) }); } }
  // por ocorrência fica só a hora que melhor corresponde
  const melhor = {}; for(const x of out){ const k = x.o.id; if(!melhor[k] || x.sc > melhor[k].sc) melhor[k] = x; }
  FOC = Object.values(melhor).sort((a, b) => b.sc - a.sc || a.h.dia.localeCompare(b.h.dia)); render();
}
// só as que ainda estão abertas e não foram marcadas "não é esta" (vale em todos os aparelhos)
const focVivas = () => (FOC || []).filter(x => { const o = S.ots[x.o.id]; return o && ["aberta","curso"].includes(o.estado) && !(Array.isArray(o.focNao) && o.focNao.includes(x.h.id)); });
function folhaOcBanner(){
  if(!VE_STOCK()) return ""; if(FOC === null){ setTimeout(focCarregar, 800); return ""; }
  const V = focVivas(); if(!V.length) return "";
  return `<div class="note" style="display:flex;gap:10px;align-items:center;justify-content:space-between"><span><b>${V.length}</b> ocorrência${V.length===1?"":"s"} aberta${V.length===1?"":"s"} pode${V.length===1?"":"m"} já estar feita${V.length===1?"":"s"} — as horas da folha de ${esc([...new Set(V.map(x => nm(x.h.tecnico)))].join(", "))} falam disso.</span> <button class="btn sm" onclick="openFolhaOc()">Ver</button></div>`;
}
function openFolhaOc(){
  const l = focVivas();
  openSheet("Horas da folha × ocorrências abertas", l.length ? `<div class="note">Cada linha junta uma hora da folha com uma ocorrência aberta do mesmo prédio que fala do mesmo assunto. Se foi esse o trabalho, carregue em <b>Fechar</b>: a ocorrência fecha com a data da folha e sem valores (as horas já são pagas pela folha).</div>
    ${l.map(x => { const o = x.o, h = x.h; return `<div class="panel" id="foc_${o.id}">
      <div style="font-size:13px;color:var(--muted)">${esc(cName(condoOf(o)))}</div>
      <div style="margin:4px 0"><b>Folha de ${esc(nm(h.tecnico))}, ${fmtDate(h.dia)}:</b> ${esc(h.descricao)} <span class="mono">(${fmtTempo(h.minutos)})</span></div>
      <div><b>Ocorrência ${esc(numOt(o))}:</b> ${esc(o.titulo)}${o.descricao ? ` — <span style="color:var(--muted)">${esc(String(o.descricao).slice(0, 140))}</span>` : ""} <span style="font-size:12px;color:var(--muted)">(${esc(ESTADOS[o.estado])}${o.tecnico ? ", " + esc(nm(o.tecnico)) : ""})</span></div>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn sm pri" onclick="focFechar('${o.id}')">Fechar</button><button class="btn sm" onclick="focNaoE('${o.id}')">Não é esta</button><button class="btn sm" onclick="closeSheet();openOt('${o.id}')">Abrir</button></div></div>`; }).join("")}` : `<div class="note">Não há horas da folha que correspondam a ocorrências abertas.</div>`);
}
function focFechar(id){
  const x = (FOC || []).find(y => y.o.id === id); if(!x) return; const o = S.ots[id]; if(!o) return;
  const nota = "Feito por " + nm(x.h.tecnico) + " a " + fmtDate(x.h.dia) + " (folha de horas): " + x.h.descricao;
  updOt(id, { estado: "concluida", concluida: x.h.dia, concluidaEm: nowIso(), concluidoPor: ME, jaTratada: true, notas: ((o.notas || "").trim() ? o.notas.trim() + "\n" : "") + nota }); readNotifsForOrder(id);
  FOC = FOC.filter(y => y.o.id !== id); const el = document.getElementById("foc_" + id); if(el) el.remove(); toast("Ocorrência " + numOt(o) + " fechada.");
}
function focNaoE(id){
  const x = (FOC || []).find(y => y.o.id === id); if(!x) return; const o = S.ots[id];
  if(o) updOt(id, { focNao: [...(Array.isArray(o.focNao) ? o.focNao : []), x.h.id] }, true);
  FOC = FOC.filter(y => y.o.id !== id); const el = document.getElementById("foc_" + id); if(el) el.remove();
}
function copiaBanner(){
  if(!VE_STOCK()) return "";
  if(/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return "";   // só no computador
  const u = ultimaCopia(); const dias = u ? diffDays(today(), u) : null;
  if(dias !== null && dias < 7) return "";
  return `<div class="note" style="display:flex;gap:10px;align-items:center;justify-content:space-between">${u ? `A última cópia de segurança foi há ${dias} dias.` : "Ainda não fez nenhuma cópia de segurança."} <button class="btn sm" onclick="backupCompleto(this)"><i class=ico-save></i>Fazer agora</button></div>`;
}
function exportJSON(){
  const data = { exportado_em: nowIso(), condominios: Object.values(S.condos), equipamentos: Object.values(S.equip), planos: Object.values(S.plans), ordens: Object.values(S.ots), equipa: Object.values(S.equipa).map(({id,nome,email,telefone,papel,ativo}) => ({id,nome,email,telefone,papel,ativo})) };
  download(`manutencao-${today()}.json`, JSON.stringify(data, null, 1), "application/json");
}
function exportCSV(){
  const head = ["Nº","Título","Código","Condomínio","Morada","Equipamento","Zona","Técnico","Tipo","Urgência","Estado","Prevista","Concluída","Pedido por","Descrição","Peças","Tempo (min)","Materiais (€)","Mão de obra (€)","Deslocações","Deslocação (€)","Manutenção extra","Extra (€)","Total (€)","Notas"];
  const cell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = sortOts(Object.values(S.ots)).map(o => { const c = S.condos[condoOf(o)] || {}; return [numOt(o), o.titulo, c.codigo, c.nome, c.morada, eqName(o.equipId), o.zona, nm(o.tecnico), tipoNome(o.tipo), (PRIOR[o.prioridade]||PRIOR.media)[0], ESTADOS[o.estado], fmtDate(o.data), o.concluida?fmtDate(o.concluida):"", o.solicitante, o.descricao, (o.pecas||[]).map(p => partLabel(p) + " x" + p.q).join("; "), o.tempo, ...(v => [v.mat, v.mo, v.nd, v.desl, v.exTipo ? exNome(v.exTipo) : "", v.ex, v.total].map((x, k) => k === 2 || k === 4 ? x : x.toFixed(2).replace(".", ",")))(valores(o)), o.notas].map(cell).join(";"); });
  download(`ordens-${today()}.csv`, "﻿" + [head.map(cell).join(";"), ...rows].join("\r\n"), "text/csv;charset=utf-8");
}

/* ---------- avisos a toda a equipa (notificações do tipo "aviso") no Início ----------
   Cada pessoa vê uma vez: depois de 5 s no ecrã (ou no ✕) fica lido e não volta a aparecer.
   Enquanto a app estiver aberta o aviso não foge a meio da leitura; sai ao fechar ou trocar de app. */
const avisoVisto = new Set(); let avisoTimer = null;
const avisosPorVer = () => S.notifs.filter(n => n.tipo === "aviso" && (!n.lida || avisoVisto.has(n.id)));
function avisosEquipa(){
  const l = avisosPorVer(); if(l.some(n => !n.lida)) avisoContar();
  return l.map(n => `<div class="note wxnote aveq" data-id="${Number(n.id)}"><span style="font-size:22px;line-height:1">📢</span><span class="t"><b>${esc(n.titulo)}.</b> ${esc(n.corpo)}</span><button type="button" onclick="avisoFechar(${Number(n.id)})" aria-label="Fechar aviso">✕</button></div>`).join("");
}
function avisoContar(){
  if(avisoTimer) return; const seg = {};   // segundos seguidos à vista, aviso a aviso
  avisoTimer = setInterval(() => {
    const novos = avisosPorVer().filter(n => !n.lida);
    if(!novos.length){ clearInterval(avisoTimer); avisoTimer = null; return; }
    // só conta com a app em uso e o aviso mesmo à vista (sem janelas nem mensagem de Natal por cima)
    const uso = !document.hidden && document.hasFocus() && !$("#scrim").classList.contains("open") && !document.querySelector(".natal-msg");
    const vistos = novos.filter(n => {
      const e = document.querySelector(`.aveq[data-id="${Number(n.id)}"]`), b = e && e.getBoundingClientRect(), meio = b ? (b.top + b.bottom) / 2 : -1;
      seg[n.id] = uso && b && meio > 0 && meio < innerHeight ? (seg[n.id] || 0) + 1 : 0;
      return seg[n.id] >= 5;
    });
    if(!vistos.length) return;
    vistos.forEach(n => avisoVisto.add(n.id)); markNotifsRead(vistos.map(n => n.id));
  }, 1000);
}
function avisoFechar(id){ avisoVisto.delete(id); markNotifsRead([id]); render(); }
document.addEventListener("visibilitychange", () => { if(document.hidden && avisoVisto.size){ avisoVisto.clear(); render(); } });

/* ---------- notificações (sino) ---------- */
function markNotifsRead(ids){
  ids = [...new Set(ids)].filter(Boolean); if(!ids.length) return;
  S.notifs = S.notifs.map(n => ids.includes(n.id) ? { ...n, lida: true } : n); renderWho();
  sb.from("notificacoes").update({ lida: true }).in("id", ids).then(() => {});
}
// Avisos de "ordem atribuída" deixam de contar quando a ordem está concluída (ou foi apagada).
function autoReadNotifs(){
  markNotifsRead(S.notifs.filter(n => !n.lida && n.tipo === "atrib" && n.ordemId && (!S.ots[n.ordemId] || S.ots[n.ordemId].estado === "concluida")).map(n => n.id));
}
function readNotifsForOrder(id){ markNotifsRead(S.notifs.filter(n => !n.lida && n.ordemId === id).map(n => n.id)); }
function openNotifs(){
  return openNotifsNovo();
}

/* ---------- condomínios ---------- */
function editCondo(id){
  if(!IS_ADMIN) return;
  return editCondoNovo(id);
}
function saveCondo(id){
  const nome = val("c_nome"); if(!nome){ toast("Indique o nome do condomínio."); return; }
  const prev = id ? S.condos[id] : null;
  const c = {...(prev||{}), id: id || ("c" + newId()), codigo: val("c_cod").toUpperCase(), nif: val("c_nif"), nome, morada: val("c_morada"), admin: val("c_admin"), contacto: val("c_contacto"), fracoes: val("c_fracoes"), notas: val("c_notas")};
  const gtxt = val("c_geo"), g = lerCoords(gtxt);
  if(gtxt && !g){ toast("Não percebi as coordenadas. Escreva por exemplo: 41.24123, -8.52901"); return; }
  if(!gtxt){ c.lat = null; c.lon = null; c.geoFonte = ""; }
  else if(!prev || prev.lat !== g.lat || prev.lon !== g.lon){ c.lat = g.lat; c.lon = g.lon; c.geoFonte = "local"; }
  put("condos", c); toast("Condomínio guardado."); openCondo(c.id);
}
// "41.24, -8.52", "41,24123 -8,52901", ou um link do Google Maps (…@41.24,-8.52,17z / ?q=41.24,-8.52)
// link para o GPS (Google Maps abre a navegação; no iPhone/Android abre a app de mapas se existir)
const temGeo = c => !!c && c.lat !== "" && c.lat != null && c.lon !== "" && c.lon != null && isFinite(+c.lat) && isFinite(+c.lon);
const rotaUrl = c => c && (temGeo(c) ? `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}` : c.morada ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.morada)}` : "");
function lerCoords(t){
  t = (t || "").trim(); if(!t) return null;
  let m = t.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/) || t.match(/[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i) || t.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
  if(!m) m = t.replace(/(\d),(\d)/g, "$1.$2").match(/(-?\d{1,2}\.\d+)[\s,;]+(-?\d{1,3}\.\d+)/);
  if(!m) return null;
  const la = +m[1], lo = +m[2];
  if(!(la > 36 && la < 43 && lo > -10 && lo < -6)) return null; // Portugal continental
  return { lat: +la.toFixed(5), lon: +lo.toFixed(5) };
}
function geoInfo(){ const i = document.getElementById("c_geoinfo"), v = val("c_geo"); if(!i) return; const g = lerCoords(v); i.textContent = !v ? "Sem coordenadas." : g ? `Lido: ${g.lat}, ${g.lon}` : "Não percebi — escreva latitude, longitude (ex.: 41.24123, -8.52901)."; }
function geoAqui(){
  const i = document.getElementById("c_geoinfo"); if(i) i.textContent = "A ver onde está…";
  if(!navigator.geolocation){ if(i) i.textContent = "Este aparelho não dá a localização."; return; }
  navigator.geolocation.getCurrentPosition(p => { const e = document.getElementById("c_geo"); if(e) e.value = p.coords.latitude.toFixed(5) + ", " + p.coords.longitude.toFixed(5); const i2 = document.getElementById("c_geoinfo"); if(i2) i2.textContent = `Localização atual (precisão ~${Math.round(p.coords.accuracy)} m). Carregue em Guardar.`; },
    () => { const i2 = document.getElementById("c_geoinfo"); if(i2) i2.textContent = "Não foi possível saber a localização."; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}
// técnico no prédio: guarda a localização (só se o prédio ainda não a tiver confirmada)
function guardarAqui(cid){
  if(!navigator.geolocation){ toast("Este aparelho não dá a localização."); return; }
  toast("A ver onde está…");
  navigator.geolocation.getCurrentPosition(async p => {
    if(p.coords.accuracy > 80){ toast(`A localização está pouco precisa (~${Math.round(p.coords.accuracy)} m). Tente na rua, junto à entrada.`); return; }
    const { error } = await sb.rpc("guardar_posicao_condo", { cid, la: p.coords.latitude, lo: p.coords.longitude });
    if(!error) flushPush();
    if(error){ toast("Não foi possível guardar."); return; }
    S.condos[cid] = { ...S.condos[cid], lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5), geoFonte: "local" }; toast("Localização do prédio guardada."); if(sheetRefresh) sheetRefresh();
  }, () => toast("Não foi possível saber a localização."), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}
/* ---------- perdemos o prédio: apagar toda a informação (só o Daniel) ---------- */
function perdaPredio(id){
  const c = S.condos[id]; if(!c || !VE_STOCK()) return;
  const ots = Object.values(S.ots).filter(o => condoOf(o) === id);
  const nf = ots.reduce((n, o) => n + ((o.fotos || []).length), 0);
  const ncdm = Object.values(S.cdm).filter(k => k.condoId === id).length;
  const neq = Object.values(S.equip).filter(e => e.condoId === id).length, npl = Object.values(S.plans).filter(p => condoOf(p) === id).length;
  const cod = (c.codigo || "").toUpperCase() || "APAGAR";
  openSheet("Apagar " + esc(curto(c.nome)), `<p style="margin-top:0">Vai apagar <b>de vez</b> toda a informação do <b>${esc(c.nome)}</b>${c.codigo ? ` (${esc(c.codigo)})` : ""}:</p>
    <ul style="margin:0 0 10px 18px;font-size:14px;line-height:1.6"><li>${ots.length} ocorrência${ots.length === 1 ? "" : "s"} (abertas e fechadas) e ${nf} fotografia${nf === 1 ? "" : "s"}</li><li>${ncdm} condómino${ncdm === 1 ? "" : "s"} (nomes, telefones, emails, moradas)</li><li>${neq} equipamento${neq === 1 ? "" : "s"} e ${npl} plano${npl === 1 ? "" : "s"}</li><li>visitas e notificações deste prédio</li></ul>
    <p class="muted" style="font-size:13px">Ficam, mas sem ligação ao prédio: as horas da folha de horas dos técnicos e os movimentos de stock (para as contas do armazém não mudarem). No Gecond não se mexe em nada.</p>
    <div class="actions" style="margin:6px 0 12px"><button class="btn sm" onclick="perdaCopia('${id}')">Descarregar uma cópia antes (opcional)</button></div>
    <label class="f"><span>Para confirmar, escreva <b>${esc(cod)}</b></span><input id="pp_cod" autocomplete="off" oninput="document.getElementById('pp_btn').disabled = this.value.trim().toUpperCase() !== '${esc(cod)}'"></label>
    <div class="actions"><button class="btn" onclick="openCondo('${id}')">Cancelar</button><span class="sp"></span><button class="btn danger" id="pp_btn" disabled onclick="perdaApagar('${id}')">Apagar tudo</button></div>`);
}
function perdaCopia(id){
  const c = S.condos[id]; if(!c) return;
  const dados = { predio: c, ocorrencias: Object.values(S.ots).filter(o => condoOf(o) === id), condominos: Object.values(S.cdm).filter(k => k.condoId === id), equipamentos: Object.values(S.equip).filter(e => e.condoId === id), planos: Object.values(S.plans).filter(p => condoOf(p) === id), copiaEm: new Date().toISOString() };
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 1)], { type: "application/json" }));
  a.download = `copia_${(c.codigo || id).toUpperCase()}_${today()}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function perdaApagar(id){
  const b = $("#pp_btn"); if(b){ b.disabled = true; b.textContent = "A apagar…"; }
  const { data, error } = await sb.rpc("apagar_predio", { cid: id });
  if(error){ toast("Não foi possível apagar: " + (error.message || "erro")); if(b){ b.disabled = false; b.textContent = "Apagar tudo"; } return; }
  const fotos = (data && data.fotos) || [];
  for(let i = 0; i < fotos.length; i += 100){ try{ await sb.storage.from("fotos").remove(fotos.slice(i, i + 100)); }catch(_){} }
  for(const [k, o] of Object.entries(S.ots)) if(condoOf(o) === id) delete S.ots[k];
  for(const [k, x] of Object.entries(S.cdm)) if(x.condoId === id) delete S.cdm[k];
  for(const [k, x] of Object.entries(S.equip)) if(x.condoId === id) delete S.equip[k];
  for(const [k, x] of Object.entries(S.plans)) if(condoOf(x) === id) delete S.plans[k];
  delete S.condos[id];
  closeSheet(); go("condos");
  toast(`${(data && data.nome) || "Prédio"} apagado: ${data.ordens} ocorrências, ${fotos.length} fotografias, ${data.condominos} condóminos.`);
}
function delCondo(id){
  const busy = Object.values(S.ots).some(o => condoOf(o) === id) || Object.values(S.plans).some(p => condoOf(p) === id) || Object.values(S.equip).some(e => e.condoId === id);
  if(busy){ toast("Este condomínio tem equipamentos, planos ou ordens. Elimine-os primeiro."); return; }
  del("condos", id); closeSheet(); toast("Condomínio eliminado.");
}
function cdmItem(x, lab){
  return cdmItemNovo(x, lab);
}
function openCondo(id, startSub){
  if(!S.condos[id]) return;
  let sub = startSub || "ordens"; let cq = "";
  const draw = () => {
    const c = S.condos[id]; if(!c) return "";
    const ots = otsSorted().filter(o => condoOf(o) === id);
    const plans = Object.values(S.plans).filter(p => condoOf(p) === id && (IS_ADMIN || p.tecnico === ME)).sort((a,b) => planNext(a).localeCompare(planNext(b)));
    const eqs = Object.values(S.equip).filter(e => e.condoId === id).sort((a,b)=>a.nome.localeCompare(b.nome, "pt"));
    const pend = ots.filter(o => ativa(o));
    let content = "";
    if(sub === "ordens") content = `${ots.length ? `<div class="ocl">${ots.map(o=>otItem(o,true)).join("")}</div>` : `<div class="list">${emptyBox(IS_ADMIN?"Sem ordens de trabalho neste condomínio.":"Não tem ordens neste condomínio.")}</div>`}`;
    if(sub === "prev") content = `<div class="list">${plans.length ? plans.map(p=>planItem(p,true)).join("") : emptyBox("Sem planos preventivos.")}</div>${IS_ADMIN ? `<div class="actions" style="margin-top:10px"><button class="btn" onclick="editPlan(null,'${id}')">+ Plano preventivo</button></div>` : ""}`;
    const cdms = Object.values(S.cdm).filter(x => x.condoId === id).sort((a,b) => (a.fracao ? 0 : 1) - (b.fracao ? 0 : 1) || (a.fracao||"").localeCompare(b.fracao||"", "pt", {numeric:true}) || a.nome.localeCompare(b.nome, "pt"));
    if(sub === "cdm"){
      const list = cdms.filter(x => !cq || hit([x.fracao, x.nome, x.telefone, x.email, x.notas].join(" "), cq));
      const LC = "pf-list";
      content = `${cdms.length ? `<input class="search" placeholder="Procurar condómino, fração ou telefone…" value="${esc(cq)}" oninput="condoCq(this.value)">` : ""}
      <div id="cdmWrap">${(() => { const GR = /^(Ent\.\s*[^·]+?|Cave|Garagem|Garagens|Lojas?)\s*·\s*/i; const gk = x => { const m = (x.fracao || "").match(GR); return m ? m[1].replace(/^Ent\.\s*/i, "Entrada ") : ""; };
        const grupos = [...new Set(list.map(gk))].sort((p, q) => (/^Entrada/.test(p) ? 0 : 1) - (/^Entrada/.test(q) ? 0 : 1) || p.localeCompare(q, "pt", { numeric: true })); if(grupos.length < 2 || !grupos.every(Boolean)) return "";
        return grupos.map(g => { const l = list.filter(x => gk(x) === g); return `<details class="panel" style="padding:8px 12px;margin-bottom:8px"${cq ? " open" : ""}><summary style="cursor:pointer;font-weight:600">${esc(g)} ${(nf => `<span class="badge">${nf} ${nf === 1 ? "fração" : "frações"}</span>`)(new Set(l.map(x => (x.fracao || "").replace(GR, "").split(" - ")[0])).size)}</summary><div class="${LC}" style="margin-top:8px">${l.map(x => cdmItem(x, (x.fracao || "").replace(GR, ""))).join("")}</div></details>`; }).join(""); })() || `<div class="${LC}" id="cdmList">${list.length ? list.map(x => cdmItem(x, x.fracao)).join("") : emptyBox(cdms.length ? "Nenhum condómino encontrado." : "Ainda sem condóminos registados. Carregue em + Condómino para acrescentar.")}</div>`}</div>
      <button class="btn" style="width:100%;justify-content:center;margin-top:10px" onclick="editCdm(null,'${id}')">+ Novo condómino</button>`;
    }
    if(sub === "equip") content = `<div class="list">${eqs.length ? eqs.map(e => `<div class="item" onclick="openEquip('${e.id}')"><div class="bar"></div><div class="main"><div class="t">${esc(e.nome)}</div><div class="s">${esc([e.tipo, e.local].filter(Boolean).join(" · "))}</div></div></div>`).join("") : emptyBox("Sem equipamentos registados.")}</div>${IS_ADMIN?`<div class="actions" style="margin-top:10px"><button class="btn" onclick="editEquip(null,'${id}')">+ Equipamento</button></div>`:""}`;
    const maps = (temGeo(c) || c.morada) ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(temGeo(c) ? c.lat + "," + c.lon : c.morada)}" target="_blank" rel="noopener" style="color:var(--blue);font-size:13px;margin-left:6px">mapa ↗</a>` : "";
    const geoLinha = c.geoFonte === "local" ? `<div class="geol ok"><i class=ico-pin></i>Localização do prédio guardada${IS_ADMIN ? " · para corrigir, use Editar" : ""}</div>` : `<div class="geol"><button class="btn" onclick="guardarAqui('${id}')"><i class=ico-pin></i>Estou aqui — guardar localização</button><span>Carregue quando estiver no prédio.</span></div>`;
    if(NV()){
      if(sub === "ordens" && ots.length) content = nvGrPredio(ots);
      return nvPredioTopo(c, id, pend) + `<div class="nv-tabs">${[["ordens", "Ordens", pend.length], PREV_ON() && ["prev", "Preventiva", plans.length], ["cdm", "Condóminos", cdms.length], eqs.length && ["equip", "Equipamentos", eqs.length]].filter(Boolean).map(([k, l, n]) => `<button class="${sub === k ? "on" : ""}" onclick="condoSub('${k}')">${l}${n ? ` <small>${n}</small>` : ""}</button>`).join("")}</div>${content}`;
    }
    return `<div class="panel" style="padding:14px"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div style="min-width:0">
        <small class="mono" style="color:var(--muted)">${esc([c.codigo, c.fracoes ? c.fracoes + " frações" : "", c.nif ? "NIF " + c.nif : ""].filter(Boolean).join(" · "))}</small>
        <div style="font-weight:700;font-size:18px;margin-top:2px">${esc(c.nome)}</div><div style="color:var(--muted);font-size:14px">${esc(casoNormal(moradaCurta(c)) || "Sem morada")}</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${VE_STOCK() ? `<button class="btn sm" onclick="openResumoAno('${id}')"><i class=ico-print></i>Resumo do ano</button>` : ""}${IS_ADMIN ? `<button class="btn sm" onclick="editCondo('${id}')">Editar</button>` : ""}</div></div>
        ${c.admin || c.contacto ? `<div style="font-size:13.5px;margin-top:8px;color:var(--muted)">${esc([c.admin, c.contacto].filter(Boolean).join(" · "))}</div>` : ""}
        ${c.notas ? `<div class="note" style="margin:10px 0 0;white-space:pre-wrap;font-size:13.5px"><b>Acessos:</b> ${esc(c.notas)}</div>` : ""}
        <div style="display:flex;gap:8px;margin-top:12px">${rotaUrl(c) ? `<a class="btn pri" style="flex:1;justify-content:center" href="${rotaUrl(c)}" target="_blank" rel="noopener"><i class=ico-pin></i>Como chegar</a>` : ""}${c.geoFonte === "local" ? `<span class="btn" style="flex:1;justify-content:center;color:var(--green);pointer-events:none"><i class=ico-check></i>Local guardado</span>` : `<button class="btn" style="flex:1;justify-content:center" onclick="guardarAqui('${id}')"><i class=ico-pin></i>Estou aqui</button>`}</div></div>
      <button class="btn pri bigbtn" style="background:var(--head);border-color:var(--head);margin-bottom:12px" onclick="${IS_ADMIN ? `editOt(null,'${id}')` : `openTrabalho('${id}')`}">+ ${IS_ADMIN ? "Nova ordem neste prédio" : "Novo trabalho neste prédio"}</button>
      <div class="seg" style="margin-bottom:10px">
        <button class="${sub==="ordens"?"on":""}" onclick="condoSub('ordens')">Ordens${pend.length?` (${pend.length})`:""}</button>
        ${PREV_ON()?`<button class="${sub==="prev"?"on":""}" onclick="condoSub('prev')">Preventiva (${plans.length})</button>`:""}
        <button class="${sub==="cdm"?"on":""}" onclick="condoSub('cdm')">Condóminos (${cdms.length})</button>
        ${eqs.length ? `<button class="${sub==="equip"?"on":""}" onclick="condoSub('equip')">Equip. (${eqs.length})</button>` : ""}</div>
      ${content}`;
  };
  window.condoSub = s => { sub = s; cq = ""; const b = $("#sheet .body"); if(b) b.innerHTML = draw(); };
  window.condoCq = v => { cq = v; const tmp = document.createElement("div"); tmp.innerHTML = draw(); const n = tmp.querySelector("#cdmWrap"); if(n && $("#cdmWrap")) $("#cdmWrap").innerHTML = n.innerHTML; };
  openSheet(esc(cLabel(S.condos[id])), draw(), () => { const b = $("#sheet .body"); if(b && S.condos[id]) b.innerHTML = draw(); else if(!S.condos[id]) closeSheet(); });
  if(NV()){ nvPredio = id; nvDocar(true); }
}

/* ---------- condóminos ---------- */
let cdmVolta = null;   // de onde se abriu (ex.: uma ordem) para voltar lá depois de guardar
function editCdm(id, condoId, voltaOt){
  cdmVolta = voltaOt || null;
  const x = id ? S.cdm[id] : { condoId };
  openSheet(id ? "Editar condómino" : "Novo condómino", `
    <p style="margin-top:0;color:var(--muted);font-size:14px">${esc(cName(x.condoId))}</p>
    <div class="grid2"><label class="f"><span>Fração</span><input id="k_fr" value="${esc(x.fracao)}" placeholder="Ex.: 1º Esq Frt"></label>
    <label class="f"><span>Telemóvel / telefone</span><input id="k_tel" type="tel" value="${esc(x.telefone)}"></label></div>
    <label class="f"><span>Nome *</span><input id="k_nome" value="${esc(x.nome)}"></label>
    <label class="f"><span>E-mail</span><input id="k_mail" type="email" value="${esc(x.email)}"></label>
    <label class="f"><span>Notas</span><textarea id="k_notas" placeholder="Proprietário / inquilino, melhor hora para contactar…">${esc(x.notas)}</textarea></label>
    ${!id && !IS_ADMIN ? `<div style="font-size:12.5px;color:var(--muted);margin:-4px 0 8px">Fica guardado na lista de condóminos deste prédio, com o seu nome como quem o acrescentou.</div>` : ""}
    <div class="actions">${id && IS_ADMIN?`<button class="btn danger" onclick="armDelete(this,()=>{del('cdm','${id}');openCondo('${x.condoId}','cdm');toast('Condómino apagado.')})">Eliminar</button>`:""}<span class="sp"></span><button class="btn" onclick="cdmVoltar('${x.condoId}')">Cancelar</button><button class="btn pri" onclick="saveCdm('${id||""}','${x.condoId}')">Guardar</button></div>`);
}
function saveCdm(id, condoId){
  const nome = val("k_nome"); if(!nome){ toast("Indique o nome."); return; }
  let notas = val("k_notas");
  if(!id) notas = (notas ? notas + "\n" : "") + "Acrescentado por " + nm(ME) + " em " + fmtDate(today());
  const x = { ...(id ? S.cdm[id] : {}), id: id || newId(), condoId, fracao: val("k_fr"), nome, telefone: val("k_tel"), email: val("k_mail"), notas };
  put("cdm", x); toast("Condómino guardado."); cdmVoltar(condoId);
}
function cdmVoltar(condoId){ const o = cdmVolta; cdmVolta = null; if(o && S.ots[o]) openOt(o); else openCondo(condoId, "cdm");
}

/* ---------- atualizar condóminos com as listas do Gecond (só o dono) ---------- */
// Lista de entidades (.csv): compara telefones e emails e mostra quem ainda não tem ficha.
// Lista de frações de um prédio (.xls): põe as pessoas na fração certa e mostra quem saiu. Só grava depois de confirmar.
let AC = null;   // { ent, nomeEnt, preds: [{ condoId, titulo, linhas }], nao: Set, junta: Set, apaga: Set, erros: [], aLer, aGravar }
const acNovo = () => ({ ent: null, nomeEnt: "", preds: [], nao: new Set(), junta: new Set(), apaga: new Set(), erros: [], aLer: false, aGravar: false });
const acSemSr = s => String(s || "").replace(/\s+/g, " ").trim().replace(/^(sr\.ª|sr\.a|sra\.|srs\.|sr\.)\s*/i, "");
const acNome = s => norm(acSemSr(s)).replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
const acNums = s => String(s || "").split(/[\/;,]|\s{2,}/).map(x => x.replace(/\D/g, "").replace(/^(00351|351)(?=\d{9}$)/, "")).filter(Boolean);
const acFmt = ns => ns.map(n => n.length === 9 ? smsNum(n) : n).join(" / ");
const acMail = s => String(s || "").trim().toLowerCase();
const AC_TIPO = { P: "Proprietário", I: "Inquilino", U: "Usufrutuário", L: "Locatário" };
const AC_RE_TIPO = /^(Proprietário|Inquilino|Usufrutuário|Locatário)( \([\d,]+%\))?( \(também da [^)]*\))?/;
const acAMao = x => /^koc/.test(x.id) || /Acrescentado por /.test(x.notas || "");
const acDeLista = x => !acAMao(x) && (/^k[0-9a-f]{12}$/.test(x.id) || AC_RE_TIPO.test(x.notas || ""));
const acSemEnt = f => String(f || "").replace(/^.* · /, "");   // há fichas com a entrada à frente: "Ent. 60 · A - R/C DRT"
const acLetra = f => norm(acSemEnt(f).split(" - ")[0]).trim();
const acData = s => { const m = /(\d\d)-(\d\d)-(\d{4})/.exec(s || ""); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
const acDeixados = () => lsGet("ac-deixados") || [];

// ----- leitura dos ficheiros -----
function acCsv(txt){
  const linhas = []; let l = [], c = "", asp = false;
  for(let i = 0; i < txt.length; i++){
    const ch = txt[i];
    if(asp){ if(ch === '"'){ if(txt[i + 1] === '"'){ c += '"'; i++; } else asp = false; } else c += ch; }
    else if(ch === '"' && !c) asp = true;
    else if(ch === ";"){ l.push(c); c = ""; }
    else if(ch === "\n"){ l.push(c.replace(/\r$/, "")); linhas.push(l); l = []; c = ""; }
    else c += ch;
  }
  if(c || l.length){ l.push(c.replace(/\r$/, "")); linhas.push(l); }
  return linhas;
}
function acEntidades(buf){
  const b = new Uint8Array(buf), utf = b[0] === 0xEF && b[1] === 0xBB;
  const [cab, ...ls] = acCsv(new TextDecoder(utf ? "utf-8" : "windows-1252").decode(buf));
  const col = {}; (cab || []).forEach((h, i) => col[norm(h).trim()] = i);
  const falta = ["nome", "telemovel", "telefone", "e-mail 1", "data de criacao", "data de alteracao"].filter(k => !(k in col));
  if(falta.length) throw new Error("não é a lista de entidades do Gecond");
  const g = (l, k) => k in col ? String(l[col[k]] || "").trim() : "";
  return ls.filter(l => l.length > 3).map(l => {
    const a = l.length - cab.length;   // há nomes e moradas com um ";" a mais: junta os dois bocados para as outras colunas não andarem para o lado
    if(a > 0){ const pt = col["permite telefone"], c = pt && !/^(sim|n[aã]o)?$/i.test((l[pt] || "").trim()) || /^(sim|n[aã]o)$/i.test((l[pt + a] || "").trim()) ? col.nome : col.morada ?? col.nome; l.splice(c, a + 1, l.slice(c, c + a + 1).join(" ")); }
    return { nome: acSemSr(g(l, "nome")), chave: acNome(g(l, "nome")), nums: [...new Set([...acNums(g(l, "telemovel")), ...acNums(g(l, "telefone"))])],
      mails: ["e-mail 1", "e-mail 2", "e-mail 3"].map(k => g(l, k)).filter(Boolean), morada: g(l, "morada").replace(/\s+/g, " "), cp: g(l, "codigo postal"), criada: acData(g(l, "data de criacao")), alterada: acData(g(l, "data de alteracao")) };
  }).filter(e => e.chave);
}
// Excel antigo (.xls, BIFF8): devolve as células com valor da primeira folha, por linha: [{ coluna: valor }]
function lerXls(buf){
  const d = new DataView(buf), u16 = p => d.getUint16(p, true), u32 = p => d.getUint32(p, true);
  if(buf.byteLength < 1024 || u32(0) !== 0xE011CFD0) throw new Error("não é um ficheiro .xls do Gecond");
  const tam = 1 << u16(30), FIM = 0xFFFFFFFA, pos = s => (s + 1) * tam;
  const fatS = []; for(let i = 0; i < 109; i++){ const s = u32(76 + i * 4); if(s < FIM) fatS.push(s); }
  for(let s = u32(68), n = 0; s < FIM && n < 1000; n++){ for(let i = 0; i < tam / 4 - 1; i++){ const x = u32(pos(s) + i * 4); if(x < FIM) fatS.push(x); } s = u32(pos(s) + tam - 4); }
  const fat = []; for(const s of fatS) for(let i = 0; i < tam / 4; i++) fat.push(pos(s) + i * 4 + 4 <= buf.byteLength ? u32(pos(s) + i * 4) : FIM);
  const cadeia = s => { const p = []; for(let n = 0; s < FIM && n <= fat.length; n++){ p.push(new Uint8Array(buf, pos(s), Math.min(tam, buf.byteLength - pos(s)))); s = fat[s]; } const o = new Uint8Array(p.length * tam); p.forEach((x, i) => o.set(x, i * tam)); return o; };
  const dir = cadeia(u32(48)), dd = new DataView(dir.buffer); let livro = null, raiz = null;
  for(let p = 0; p + 128 <= dir.length; p += 128){
    const n = dd.getUint16(p + 64, true); let nome = ""; for(let i = 0; i < n - 2 && i < 62; i += 2) nome += String.fromCharCode(dd.getUint16(p + i, true));
    const e = { ini: dd.getUint32(p + 116, true), tam: dd.getUint32(p + 120, true) };
    if(dir[p + 66] === 5) raiz = e; else if(/^(workbook|book)$/i.test(nome)) livro = e;
  }
  if(!livro) throw new Error("não é um ficheiro .xls do Gecond");
  let w;
  if(livro.tam >= u32(56)) w = cadeia(livro.ini).slice(0, livro.tam);
  else { const mini = cadeia(raiz.ini), mf = new DataView(cadeia(u32(60)).buffer), ps = []; for(let s = livro.ini, n = 0; s < FIM && n < 9999; n++){ ps.push(...mini.slice(s * 64, s * 64 + 64)); s = mf.getUint32(s * 4, true); } w = new Uint8Array(ps).slice(0, livro.tam); }
  const v = new DataView(w.buffer), h = p => v.getUint16(p, true), hh = p => v.getUint32(p, true);
  // textos partilhados: uma cadeia pode continuar no registo CONTINUE seguinte
  const sst = []; let folha = -1;
  for(let p = 0; p + 4 <= w.length;){
    const t = h(p), n = h(p + 2);
    if(t === 0x85 && folha < 0) folha = hh(p + 4);
    if(t === 0xFC){
      const seg = [[p + 4, p + 4 + n]]; let q = p + 4 + n; while(q + 4 <= w.length && h(q) === 0x3C){ seg.push([q + 4, q + 4 + h(q + 2)]); q += 4 + h(q + 2); }
      let k = 0, c = p + 12;
      const by = () => { while(c >= seg[k][1]) c = seg[++k][0]; return w[c++]; }, sh = () => by() | by() << 8, lg = () => sh() + sh() * 65536;
      for(let i = 0, tot = hh(p + 8); i < tot; i++){
        const len = sh(); let fl = by(); const rt = fl & 8 ? sh() : 0, ex = fl & 4 ? lg() : 0; let s = "";
        for(let j = 0; j < len; j++){ if(c >= seg[k][1]){ c = seg[++k][0]; fl = w[c++]; } s += String.fromCharCode(fl & 1 ? sh() : by()); }
        for(let j = rt * 4 + ex; j > 0; j--) by();
        sst.push(s);
      }
    }
    if(t === 0x0A) break; p += 4 + n;
  }
  const rk = x => { let r; if(x & 2) r = x >> 2; else { const f = new DataView(new ArrayBuffer(8)); f.setUint32(4, x & 0xFFFFFFFC, true); r = f.getFloat64(0, true); } return x & 1 ? r / 100 : r; };
  const ls = [], por = (r, c, x) => { if(x !== "") (ls[r] ||= {})[c] = x; };
  for(let p = folha; p >= 0 && p + 4 <= w.length;){
    const t = h(p), n = h(p + 2), a = p + 4;
    if(t === 0xFD) por(h(a), h(a + 2), sst[hh(a + 6)] || "");
    else if(t === 0x203) por(h(a), h(a + 2), String(v.getFloat64(a + 6, true)));
    else if(t === 0x27E) por(h(a), h(a + 2), String(rk(v.getInt32(a + 6, true))));
    else if(t === 0xBD) for(let i = 0; i < (n - 6) / 6; i++) por(h(a), h(a + 2) + i, String(rk(v.getInt32(a + 6 + i * 6, true))));
    if(t === 0x0A) break; p = a + n;
  }
  return ls;
}
function acFracoes(buf, ficheiro){
  const ls = lerXls(buf), sp = s => String(s).replace(/\s+/g, " ").trim(), titulo = sp((ls[0] || {})[3] || "");
  if(!/frac+[cç]?[oõ]es/i.test(Object.values(ls[1] || {}).join(" "))) throw new Error("não é uma lista de frações do Gecond");
  const cod = (/^([a-z]+\d+)(?=[_\s\-.(]|$)/i.exec(ficheiro) || [])[1];
  const c = Object.values(S.condos).find(c => cod && norm(c.codigo) === norm(cod)) || (a => a.length === 1 ? a[0] : null)(Object.values(S.condos).filter(c => acNome(c.nome) === acNome(titulo)));
  if(!c) throw new Error("não sei de que prédio é. O nome do ficheiro tem de começar pelo código do prédio, por exemplo FL18_lista_de_fracoes.xls");
  const ps = []; let fr = "", p = null;
  for(const v of ls){
    if(!v || 0 in v || 3 in v) continue;
    const a = String(v[1] || ""), so = Object.keys(v).length === 1;
    if(/Permilagem/.test(v[5] || "")){ fr = sp(a); p = null; continue; }
    const m = /^\[(\w)(?:\s+([\d,]+)%)?\]\s*([\s\S]*)/.exec(a);
    if(m){
      p = { fr, tipo: m[2] ? `Proprietário (${m[2]}%)` : AC_TIPO[m[1]] || "Condómino", nome: acNome(m[3]).length > 1 ? sp(m[3]) : "(sem nome no Gecond)", nums: [], mails: [], conj: "", mor: [] };
      for(const k in v) if(+k >= 6){ const x = sp(v[k]); if(x.startsWith("T:")) p.nums = [...new Set(acNums(String(v[k]).trim().slice(2)))]; else if(x.includes("@")) p.mails.push(x); }
      ps.push(p);
    } else if(a.startsWith("Cônjuge:") && p) p.conj = sp(a.slice(8));
    else if(a && p && so) p.mor.push(a.split(/\s{3,}|\n/).map(y => sp(y).replace(/^[ ,]+|[ ,]+$/g, "")).filter(Boolean).join(", "));
  }
  if(!ps.length) throw new Error("a lista não tem pessoas");
  for(const q of ps){
    const o = [...new Set(ps.filter(z => z !== q && z.nome === q.nome && z.tipo === q.tipo && acLetra(z.fr) !== acLetra(q.fr)).map(z => z.fr.split(" - ")[0]))];
    q.pre = q.tipo + (o.length ? ` (também da ${o.join(", ")})` : "");
    q.notas = q.pre + (q.conj ? ". Cônjuge: " + q.conj : "") + (q.mor.length ? ". Morada: " + q.mor.join(", ") : "");
  }
  return { condoId: c.id, titulo, linhas: ps };
}

// ----- comparação -----
// O que muda num telefone/email. Se o Gecond vier vazio, ou a app já tiver tudo (e mais algum), não se mexe.
function acContacto(x, nums, mails){
  const r = {}, tem = [...new Set(acNums(x.telefone))], falta = nums.filter(n => !tem.includes(n)), aMais = tem.filter(n => !nums.includes(n));
  // se o Gecond só tiver fixo, o telemóvel que está na app fica (é para lá que vão os SMS)
  const junto = acFmt([...nums, ...aMais]), soFixo = !smsMovel(acFmt(nums)) && !!smsMovel(junto);
  if(falta.length) r.tel = { de: x.telefone || "", para: soFixo ? junto : acFmt(nums), juntos: aMais.length && !soFixo ? junto : "" };
  if(mails.length && !mails.some(m => acMail(m) === acMail(x.email))) r.mail = { de: x.email || "", para: mails[0] };
  return r.tel || r.mail ? r : null;
}
function acCompararEnt(){
  const porNome = {}; for(const e of AC.ent) (porNome[e.chave] ||= []).push(e);
  const fichas = Object.values(S.cdm), nomes = new Set(fichas.map(x => acNome(x.nome))), ig = (a, b) => a.nums.slice().sort().join() === b.nums.slice().sort().join() && a.mails.map(acMail).sort().join() === b.mails.map(acMail).sort().join();
  const unico = es => es.length && es.every(e => ig(e, es[0])) ? es[0] : null;
  const g = {}, duvida = {};
  for(const x of fichas) if(acDeLista(x)){
    const es = porNome[acNome(x.nome)]; if(!es) continue;
    // nomes repetidos no Gecond: só serve a entidade que já tem o telefone ou o email desta ficha
    const tem = acNums(x.telefone), e = unico(es) || unico(es.filter(e => e.nums.some(n => tem.includes(n)) || e.mails.some(m => acMail(m) === acMail(x.email))));
    if(!e){ (duvida[acNome(x.nome)] ||= []).push(x); continue; }
    const m = acContacto(x, e.nums, e.mails); if(!m) continue;
    const k = "c|" + acNome(x.nome) + "|" + JSON.stringify(m); (g[k] ||= { k, nome: x.nome, m, fichas: [] }).fichas.push(x);
  }
  const fim = AC.ent.reduce((a, e) => e.alterada > a ? e.alterada : a, ""), lim = new Date(new Date(fim + "T12:00:00Z") - 30 * 864e5).toISOString().slice(0, 10), novas = [];
  const pal = s => new Set(acNome(s).split(" ").filter(Boolean)), moradas = fichas.filter(x => /\d{4}-\d{3}/.test(x.notas || "")).map(x => { const t = x.notas.split("Morada:").pop(); return { c: x.condoId, cp: /\d{4}-\d{3}/.exec(t)?.[0], p: pal(t) }; });
  for(const e of AC.ent) if((e.criada >= lim || e.alterada >= lim) && !nomes.has(e.chave) && !novas.some(n => n.e.chave === e.chave)){
    const ct = {}, p = pal(e.morada), mesmo = fichas.find(x => acNums(x.telefone).some(n => e.nums.includes(n)) || e.mails.some(m => acMail(m) === acMail(x.email)));
    for(const m of moradas) if(e.cp && m.cp === e.cp){ const n = [...p].filter(w => m.p.has(w)).length; if(n >= 3) ct[m.c] = Math.max(ct[m.c] || 0, n) + .01; }
    const [melhor, seg] = Object.entries(ct).sort((a, b) => b[1] - a[1]);
    novas.push({ k: "n|" + e.chave, e, mesmo, condo: melhor && (!seg || melhor[1] > seg[1]) ? melhor[0] : mesmo ? mesmo.condoId : "" });
  }
  const dx = new Set(acDeixados());
  return { fim, mud: Object.values(g).filter(x => !dx.has(x.k)).sort((a, b) => a.nome.localeCompare(b.nome, "pt")), novas: novas.filter(x => !dx.has(x.k)).sort((a, b) => cName(a.condo || "").localeCompare(cName(b.condo || ""), "pt")),
    duvida: Object.values(duvida), deixados: Object.keys(g).concat(novas.map(x => x.k)).filter(k => dx.has(k)).length };
}
function acCompararPred(P){
  const fs = Object.values(S.cdm).filter(x => x.condoId === P.condoId), livres = new Set(fs), par = new Map();
  const casar = f => { for(const q of P.linhas) if(!par.has(q)){ const cs = [...livres].filter(x => f(q, x)); const x = cs.find(x => (x.notas || "").startsWith(q.tipo)) || cs[0]; if(x){ par.set(q, x); livres.delete(x); } } };
  const mN = (q, x) => acNome(q.nome) === acNome(x.nome), mF = (q, x) => acLetra(q.fr) === acLetra(x.fracao);
  const parecido = (a, b) => { a = acNome(a).split(" "); b = acNome(b).split(" "); const n = a.filter(w => w.length > 2 && b.includes(w)).length; return n >= 2 && a[0] === b[0]; };
  casar((q, x) => mN(q, x) && mF(q, x)); casar((q, x) => mN(q, x) && !q.nome.startsWith("(sem nome")); casar((q, x) => mF(q, x) && acDeLista(x) && parecido(q.nome, x.nome));
  const r = { P, novos: [], mud: [], sairam: [], total: P.linhas.length };
  P.linhas.forEach((q, i) => {
    const x = par.get(q); if(!x){ r.novos.push({ k: `p|${P.condoId}|n|${i}|${acNome(q.nome)}`, q }); return; }
    const m = acContacto(x, q.nums, q.mails) || {}, n = x.notas || "";
    if(!mN(q, x)) m.nome = { de: x.nome, para: q.nome };
    if(acSemEnt(x.fracao).replace(/\s+/g, " ").trim() !== q.fr) m.fracao = { de: x.fracao || "", para: q.fr };
    const t = AC_RE_TIPO.exec(n);   // só o tipo e as outras frações; o que alguém escreveu nas notas fica
    const soFalta = t && !t[3] && q.pre.startsWith(t[0]) && !P.linhas.some(z => z.nome === q.nome && !par.has(z));   // só faltava dizer que tem outras frações: não é uma mudança
    if(t ? t[0] !== q.pre && !soFalta : acAMao(x)) m.notas = { de: t ? t[0] : "", para: q.pre, valor: t ? q.pre + n.slice(t[0].length) : q.notas + (n ? "\n" + n : "") };
    if(Object.keys(m).length) r.mud.push({ k: `p|${x.id}|` + JSON.stringify(m), nome: x.nome, m, fichas: [x] });
  });
  r.sairam = [...livres].filter(acDeLista);
  return r;
}

// ----- ecrã -----
function openAtualizarCdm(){
  if(!VE_STOCK()) return;
  AC = AC && AC.aGravar ? AC : acNovo(); acMostrar();
}
function acMostrar(){ openSheet("Atualizar condóminos", `<div id="acBox">${acHtml()}</div>`, acDesenhar); }
function acDesenhar(){ const b = $("#acBox"); if(b && AC) b.innerHTML = acHtml(); }
const acSeta = (rot, d) => `<span class=ac-d><em>${rot}</em>${d.de ? `<s>${esc(d.de)}</s> → ` : ""}<b>${esc(d.para)}</b></span>`;
function acLinhaMud(x){
  const on = !AC.nao.has(x.k), m = x.m, j = AC.junta.has(x.k), onde = [...new Set(x.fichas.map(f => [(S.condos[f.condoId] || {}).codigo, String(f.fracao || "").split(" - ")[0]].filter(Boolean).join(" ")))];
  return `<div class="ac-l${on ? "" : " off"}"><label class=otog><span class=t><b>${esc(x.nome)}</b><small>${esc(onde.join(", "))}</small></span><input type=checkbox ${on ? "checked" : ""} aria-label="Gravar ${esc(x.nome)}" onchange="acMarca('nao',this)" data-k="${esc(x.k)}"></label>
    <div class=ac-m>${m.nome ? acSeta("Nome", m.nome) : ""}${m.fracao ? acSeta("Fração", m.fracao) : ""}${m.tel ? acSeta("Telefone", j && m.tel.juntos ? { de: m.tel.de, para: m.tel.juntos } : m.tel) : ""}${m.mail ? acSeta("Email", m.mail) : ""}${m.notas ? acSeta("Tipo", m.notas) : ""}
    ${m.tel && m.tel.juntos ? `<button class=ac-j data-k="${esc(x.k)}" onclick="acMarca('junta',this)">${j ? "Ficar só com o novo" : "Guardar também o antigo"}</button>` : ""}</div></div>`;
}
function acSecEnt(r){
  const nv = x => { const c = S.condos[x.condo]; return `<div class="ac-l"><div class=ac-n><span class=t><b>${esc(x.e.nome)}</b><small>${esc([acFmt(x.e.nums), x.e.mails[0]].filter(Boolean).join(" · ") || "Sem contactos no Gecond")}</small>
      ${c ? `<span class=ac-p>Prédio provável: <b>${esc(cLabel(c))}</b></span>` : `<span class="ac-p nao">Prédio por identificar${x.e.morada ? `: ${esc(x.e.morada)}` : ""}</span>`}
      ${x.mesmo ? `<small>Mesmo contacto de ${esc(x.mesmo.nome)} (${esc([(S.condos[x.mesmo.condoId] || {}).codigo, String(x.mesmo.fracao || "").split(" - ")[0]].filter(Boolean).join(" "))})</small>` : ""}</span><button class="btn sm" data-k="${esc(x.k)}" onclick="acEsconder(this)">Esconder</button></div></div>`; };
  const ult = (lsGet("ac-ultima") || ""), velha = ult && r.fim < ult;
  return `${velha ? `<div class=note>Esta lista vai até ${fmtDate(r.fim)}. A última que carregou ia até ${fmtDate(ult)}. Tire uma nova do Gecond.</div>` : ""}
    <h3>Contactos alterados <span class=ac-c>${r.mud.length}</span></h3>${r.mud.length ? `<div class=pf-list>${r.mud.map(acLinhaMud).join("")}</div>` : `<div class=ac-v>Está tudo igual ao Gecond.</div>`}
    <h3>Pessoas novas <span class=ac-c>${r.novas.length}</span></h3>${r.novas.length ? `<div class=ac-v>Entraram no Gecond nos últimos 30 dias e não têm ficha na app. Tire a lista de frações do prédio e carregue-a aqui em cima. Se for um fornecedor, esconda.</div><div class=pf-list>${r.novas.map(nv).join("")}</div>` : `<div class=ac-v>Nenhuma nos últimos 30 dias.</div>`}
    ${r.duvida.length ? `<details class=rep style="margin-top:14px"><summary>${r.duvida.length} nome${r.duvida.length === 1 ? "" : "s"} em que não mexo</summary><div class=ac-v style="margin-top:6px">Estão repetidos no Gecond com contactos diferentes e não dá para saber qual é o certo.</div>${r.duvida.map(xs => `<div class=ac-r><b>${esc(xs[0].nome)}</b> <small>${esc(xs.map(x => [(S.condos[x.condoId] || {}).codigo, String(x.fracao || "").split(" - ")[0]].filter(Boolean).join(" ")).join(", "))}</small></div>`).join("")}</details>` : ""}
    ${r.deixados ? `<div class=ac-v style="margin-top:12px">${r.deixados} escondida${r.deixados === 1 ? "" : "s"} por si. <button class=ac-j onclick="acRepor()">Voltar a mostrar</button></div>` : ""}`;
}
function acSecPred(r){
  const c = S.condos[r.P.condoId], novo = x => { const on = !AC.nao.has(x.k), q = x.q; return `<div class="ac-l${on ? "" : " off"}"><label class=otog><span class=t><b>${esc(q.nome)}</b><small>${esc([q.fr, q.pre].join(" · "))}</small><small>${esc([acFmt(q.nums), q.mails[0]].filter(Boolean).join(" · ") || "Sem contactos no Gecond")}</small></span><input type=checkbox ${on ? "checked" : ""} aria-label="Acrescentar ${esc(q.nome)}" data-k="${esc(x.k)}" onchange="acMarca('nao',this)"></label></div>`; };
  const saiu = x => { const on = AC.apaga.has(x.id), n = Object.values(S.ots).filter(o => o.cdmId === x.id).length; return `<div class=ac-l><div class=ac-n><span class=t><b>${esc(x.nome)}</b><small>${esc([x.fracao, x.telefone].filter(Boolean).join(" · "))}</small>${n ? `<small>Reportou ${n} ${n === 1 ? "ordem" : "ordens"}. Se apagar, ${n === 1 ? "a ordem fica" : "as ordens ficam"}, mas sem esta ligação.</small>` : ""}</span><div class="seg ac-s"><button class="${on ? "" : "on"}" data-k="${esc(x.id)}" onclick="acApagar(this,false)">Fica</button><button class="${on ? "on ver" : ""}" data-k="${esc(x.id)}" onclick="acApagar(this,true)">Apagar</button></div></div></div>`; };
  const nada = !r.novos.length && !r.mud.length && !r.sairam.length;
  return `<section class=ac-pr><h3>${esc(cLabel(c))}</h3>${acNome(r.P.titulo) && acNome(r.P.titulo) !== acNome(c.nome) ? `<div class=ac-v>Na lista: ${esc(r.P.titulo)}</div>` : ""}
    ${r.sairam.length > 3 && r.sairam.length > r.total / 2 ? `<div class=note>Há muita gente a sair. Confirme que a lista é mesmo deste prédio.</div>` : ""}
    ${nada ? `<div class=ac-v>${r.total} pessoas na lista. Está tudo igual na app.</div>` : ""}
    ${r.novos.length ? `<h4>Entram <span class=ac-c>${r.novos.length}</span></h4><div class=pf-list>${r.novos.map(novo).join("")}</div>` : ""}
    ${r.mud.length ? `<h4>Mudam <span class=ac-c>${r.mud.length}</span></h4><div class=pf-list>${r.mud.map(acLinhaMud).join("")}</div>` : ""}
    ${r.sairam.length ? `<h4>Já não estão na lista <span class=ac-c>${r.sairam.length}</span></h4><div class=pf-list>${r.sairam.map(saiu).join("")}</div>` : ""}</section>`;
}
function acContas(){
  const e = AC.ent ? acCompararEnt() : null, ps = AC.preds.map(acCompararPred), on = x => !AC.nao.has(x.k), feitas = new Set(ps.flatMap(p => p.mud.flatMap(m => m.fichas.map(f => f.id))));
  // uma ficha que já aparece na lista do prédio não se repete nos contactos das entidades
  if(e) e.mud = e.mud.map(x => ({ ...x, fichas: x.fichas.filter(f => !feitas.has(f.id)) })).filter(x => x.fichas.length);
  const mud = [...(e ? e.mud : []), ...ps.flatMap(p => p.mud)], novos = ps.flatMap(p => p.novos.map(x => ({ ...x, condoId: p.P.condoId })));
  return { e, ps, mud, novos, gMud: mud.filter(on), gNovos: novos.filter(on), gApaga: ps.flatMap(p => p.sairam).filter(x => AC.apaga.has(x.id)) };
}
function acHtml(){
  const c = acContas(), n = c.gMud.length + c.gNovos.length, a = c.gApaga.length, ha = AC.ent || AC.preds.length, ult = (lsGet("ac-ultima") || ""), off = AC.aLer || AC.aGravar;
  const bt = [n ? `Gravar ${n} ${n === 1 ? "alteração" : "alterações"}` : "", a ? `${n ? "apagar" : "Apagar"} ${a} ${a === 1 ? "ficha" : "fichas"}` : ""].filter(Boolean).join(" e ") || "Deixar como está";
  return `<div class=ac-f><label class="btn ${ha ? "" : "pri"} upl${off ? " dis" : ""}"><i class=ico-clip></i>${AC.aLer ? "A ler…" : ha ? "Carregar outra lista" : "Escolher ficheiro"}<input id=acFich type=file multiple accept=".csv,.xls" ${off ? "disabled" : ""} onchange="acLer([...this.files]);this.value=''"></label>
    ${ha ? `<span>${esc([AC.ent ? "Lista de entidades até " + fmtDate(c.e.fim) : "", ...AC.preds.map(p => (S.condos[p.condoId] || {}).codigo)].filter(Boolean).join(" · "))}</span>` : ult ? `<span>Última lista de entidades: ${fmtDate(ult)}</span>` : ""}</div>
    ${AC.erros.map(e => `<div class=note>${esc(e)}</div>`).join("")}
    ${ha ? "" : `<div class=pf-list><div class=ac-x><b>Lista de entidades</b> (entidades.csv)<br>Mostra os telefones e emails que mudaram e as pessoas novas.</div><div class=ac-x><b>Lista de frações de um prédio</b> (FL18_lista_de_fracoes.xls)<br>Põe as pessoas na fração certa e mostra quem saiu.</div></div><div class=ac-v style="margin-top:10px">Nada é gravado sem confirmar.</div>`}
    ${c.ps.slice().reverse().map(acSecPred).join("")}${c.e ? acSecEnt(c.e) : ""}
    ${c.mud.length || c.novos.length || a ? `<div class=ofoot><button class=btn onclick="closeSheet()">Cancelar</button><button class="btn pri" id=acGrava ${off ? "disabled" : ""} onclick="acGravar()">${AC.aGravar ? "A gravar…" : bt}</button></div>` : ""}`;
}
function acMarca(qual, el){ const k = el.dataset.k, s = AC[qual]; if(s.has(k)) s.delete(k); else s.add(k); acDesenhar(); }
function acApagar(el, sim){ if(sim) AC.apaga.add(el.dataset.k); else AC.apaga.delete(el.dataset.k); acDesenhar(); }
function acEsconder(el){ lsSet("ac-deixados", [...new Set([...acDeixados(), el.dataset.k])].slice(-2000)); acDesenhar(); }
function acRepor(){ lsSet("ac-deixados", []); AC.nao.clear(); acDesenhar(); }
// as fichas mais recentes do servidor, para comparar com o que está mesmo gravado
async function acFichas(){
  const o = {};
  for(let i = 0; ; i += 1000){ const { data, error } = await sb.from("condominos").select("*").order("id").range(i, i + 999); if(error) throw error; for(const r of data) o[r.id] = fromRow(r); if(data.length < 1000) break; }
  S.cdm = o;
}
async function acLer(fs){
  if(!fs.length || !AC || AC.aLer) return; const ac = AC; ac.aLer = true; ac.erros = []; acDesenhar();
  try{
    await acFichas();
    for(const f of fs) try{
      const buf = await f.arrayBuffer();
      if(/\.csv$/i.test(f.name)){ ac.ent = acEntidades(buf); if(!ac.ent.length || !ac.ent.some(e => e.alterada)){ ac.ent = null; throw new Error("a lista está vazia"); } }
      else { const p = acFracoes(buf, f.name); ac.preds = [...ac.preds.filter(x => x.condoId !== p.condoId), p]; }
    }catch(e){ console.warn(e); ac.erros.push(`${f.name}: ${/^(não|a lista)/.test(e.message) ? e.message : "não consegui ler o ficheiro"}.`); }
  }catch(e){ console.warn(e); ac.erros.push("Sem ligação à internet. Tente de novo."); }
  ac.aLer = false; acDesenhar();
}
async function acGravar(){
  if(!AC || AC.aGravar) return; const ac = AC, c = acContas();
  // o que ficou desligado não volta a aparecer, a não ser que mude outra vez
  const deixa = (c.e ? c.e.mud : []).filter(x => ac.nao.has(x.k)).map(x => x.k);
  ac.aGravar = true; ac.erros = []; acDesenhar(); let n = 0;
  const ver = ({ error }) => { if(error) throw error; };
  try{
    for(const x of c.gMud) for(const f of x.fichas){
      const m = x.m, r = {}; if(m.tel) r.telefone = ac.junta.has(x.k) && m.tel.juntos ? m.tel.juntos : m.tel.para; if(m.mail) r.email = m.mail.para;
      if(m.nome) r.nome = m.nome.para; if(m.fracao) r.fracao = m.fracao.para; if(m.notas) r.notas = m.notas.valor;
      ver(await sb.from("condominos").update(r).eq("id", f.id)); S.cdm[f.id] = { ...S.cdm[f.id], ...r }; n++;
    }
    const nv = c.gNovos.map(({ q, condoId }) => ({ id: "k" + [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, "0")).join(""), condo_id: condoId, fracao: q.fr, nome: q.nome, telefone: acFmt(q.nums), email: q.mails[0] || "", notas: q.notas }));
    if(nv.length){ ver(await sb.from("condominos").upsert(nv)); for(const r of nv) S.cdm[r.id] = fromRow(r); n += nv.length; }
    if(c.gApaga.length){ const ids = c.gApaga.map(x => x.id); ver(await sb.from("condominos").delete().in("id", ids)); for(const i of ids){ delete S.cdm[i]; ac.apaga.delete(i); } n += ids.length; }
    if(deixa.length) lsSet("ac-deixados", [...new Set([...acDeixados(), ...deixa])].slice(-2000));
    if(c.e && c.e.fim > (lsGet("ac-ultima") || "")) lsSet("ac-ultima", c.e.fim);
    toast(n ? "Condóminos atualizados." : "Ficou tudo como estava.");
  }catch(e){ writeErr(e); ac.erros.push(n ? "Parou a meio. O que falta gravar continua aqui em baixo." : "Não ficou nada gravado. Tente de novo."); }
  ac.aGravar = false; render(); acDesenhar();
}

/* ---------- equipamentos ---------- */
function editEquip(id, condoId){
  if(!IS_ADMIN) return;
  const e = id ? S.equip[id] : {condoId: condoId || condoF || ""};
  openSheet(id ? "Editar equipamento" : "Novo equipamento", `
    ${condoPicker(e.condoId)}
    <label class="f"><span>Nome *</span><input id="f_nome" value="${esc(e.nome)}" placeholder="Ex.: Elevador A, Portão da garagem"></label>
    <div class="grid2"><label class="f"><span>Tipo</span><select id="f_tipo">${TIPOS_EQ.map(t=>`<option ${t===e.tipo?"selected":""}>${t}</option>`).join("")}</select></label>
    <label class="f"><span>Localização no prédio</span><input id="f_local" value="${esc(e.local)}" placeholder="Ex.: Garagem -1, Cobertura"></label></div>
    <div class="grid2"><label class="f"><span>Marca</span><input id="f_marca" value="${esc(e.marca)}"></label>
    <label class="f"><span>Modelo</span><input id="f_modelo" value="${esc(e.modelo)}"></label></div>
    <div class="grid2"><label class="f"><span>Nº de série</span><input id="f_serie" value="${esc(e.serie)}"></label>
    <label class="f"><span>Empresa assistência / contrato</span><input id="f_emp" value="${esc(e.empresa)}" placeholder="Ex.: empresa dos elevadores"></label></div>
    <label class="f"><span>Notas</span><textarea id="f_notas">${esc(e.notas)}</textarea></label>
    <div class="actions">${id?`<button class="btn danger" onclick="armDelete(this,()=>{delEquip('${id}')})">Eliminar</button>`:""}<span class="sp"></span><button class="btn" onclick="closeSheet()">Cancelar</button><button class="btn pri" onclick="saveEquip('${id||""}')">Guardar</button></div>`);
}
function saveEquip(id){
  const nome = val("f_nome"), condoId = val("f_condo");
  if(!nome || !condoId){ toast("Indique o condomínio e o nome."); return; }
  const prev = id ? S.equip[id] : null;
  const e = {...(prev||{}), id: id || newId(), condoId, nome, tipo: val("f_tipo"), local: val("f_local"), marca: val("f_marca"), modelo: val("f_modelo"), serie: val("f_serie"), empresa: val("f_emp"), notas: val("f_notas")};
  put("equip", e); toast("Equipamento guardado."); openEquip(e.id);
}
function delEquip(id){
  if(Object.values(S.ots).some(o => o.equipId === id) || Object.values(S.plans).some(p => p.equipId === id)){ toast("Este equipamento tem ordens ou planos associados."); return; }
  const c = S.equip[id] && S.equip[id].condoId; del("equip", id); toast("Equipamento eliminado.");
  if(c && S.condos[c]) openCondo(c); else closeSheet();
}
function openEquip(id){
  if(!S.equip[id]) return;
  const draw = () => {
    const e = S.equip[id]; if(!e) return "";
    const ots = otsSorted().filter(o => o.equipId === id);
    const plans = IS_ADMIN ? Object.values(S.plans).filter(p => p.equipId === id) : [];
    return `<div class="panel"><dl class="kv">
      <dt>Condomínio</dt><dd><a href="#" style="color:inherit" onclick="event.preventDefault();openCondo('${e.condoId}')">${esc(cName(e.condoId))}</a></dd>
      <dt>Tipo</dt><dd>${esc(e.tipo||"—")}</dd><dt>Local</dt><dd>${esc(e.local||"—")}</dd>
      <dt>Marca / modelo</dt><dd>${esc([e.marca,e.modelo].filter(Boolean).join(" ")||"—")}</dd>
      <dt>Nº série</dt><dd class="mono">${esc(e.serie||"—")}</dd>
      ${e.empresa?`<dt>Assistência</dt><dd>${esc(e.empresa)}</dd>`:""}
      ${e.notas?`<dt>Notas</dt><dd style="white-space:pre-wrap">${esc(e.notas)}</dd>`:""}</dl></div>
      <div class="actions">${IS_ADMIN?`<button class="btn" onclick="editEquip('${id}')">Editar</button><button class="btn" onclick="editPlan(null,'${e.condoId}','${id}')">+ Plano preventivo</button>`:""}<span class="sp"></span><button class="btn dark" onclick="editOt(null,'${e.condoId}','${id}')">+ ${IS_ADMIN?"Ordem":"Ocorrência"}</button></div>
      ${plans.length?`<h3>Planos preventivos</h3><div class="list">${plans.map(p=>planItem(p,true)).join("")}</div>`:""}
      <h3>Histórico de intervenções</h3>${ots.length?`<div class="ocl">${ots.map(o=>otItem(o,true)).join("")}</div>`:`<div class="list">${emptyBox("Sem intervenções registadas.")}</div>`}`;
  };
  openSheet(esc(S.equip[id].nome), draw(), () => { const b = $("#sheet .body"); if(b && S.equip[id]) b.innerHTML = draw(); else if(!S.equip[id]) closeSheet(); });
}

/* ---------- planos preventivos ---------- */
function editPlan(id, condoId, equipId){
  if(!IS_ADMIN) return;
  const p = id ? S.plans[id] : {periodo:30, condoId: condoId || condoF || "", equipId: equipId||"", inicio: today()};
  const cid = condoOf(p);
  const custom = !PERIODOS.some(x => x[0] == p.periodo);
  const last = id ? lastExec(p) : "";
  openSheet(id ? "Editar plano" : "Novo plano preventivo", `
    <label class="f"><span>Título *</span><input id="f_tit" value="${esc(p.titulo)}" placeholder="Ex.: Ronda mensal às áreas comuns"></label>
    ${condoPicker(cid, true)}
    ${p.equipId ? `<div class="grid2"><label class="f"><span>Equipamento (opcional)</span><select id="f_eq">${equipOptions(cid, p.equipId)}</select></label>
    <label class="f"><span>Zona</span><input id="f_zona" value="${esc(p.zona)}" placeholder="Ex.: Garagem, cobertura"></label></div>` : `<select id="f_eq" hidden><option value=""></option></select>
    <label class="f"><span>Zona</span><input id="f_zona" value="${esc(p.zona)}" placeholder="Ex.: Garagem, cobertura"></label>`}
    <label class="f"><span>Técnico responsável</span><select id="f_tec" onchange="this.dataset.auto='0'">${techOptions(p.tecnico || (!id ? respZona(cid) : ""))}</select><small id="f_tec_h" style="color:var(--muted)"></small></label>
    <div class="grid2"><label class="f"><span>Periodicidade</span><select id="f_per" onchange="document.getElementById('f_perc').parentElement.style.display=this.value==='x'?'block':'none'">${PERIODOS.map(([d,l])=>`<option value="${d}" ${d==p.periodo?"selected":""}>${l}</option>`).join("")}<option value="x" ${custom?"selected":""}>Outra…</option></select></label>
    <label class="f" style="display:${custom?"block":"none"}"><span>A cada (dias)</span><input id="f_perc" type="number" min="1" value="${custom?esc(p.periodo):""}"></label></div>
    <div class="grid2"><label class="f"><span>${last?"Última execução":"Primeira execução"}</span><input type="date" id="f_data" value="${esc(last||p.inicio)}"></label><span></span></div>
    <label class="f"><span>Checklist (uma verificação por linha)</span><textarea id="f_ck" style="min-height:140px" placeholder="Verificar iluminação das escadas e patamares&#10;Testar iluminação de emergência&#10;Verificar portão da garagem e fotocélulas&#10;Verificar pressão do hidropressor&#10;Inspecionar caixas de esgoto e caleiras&#10;Verificar validade dos extintores">${esc((p.checklist||[]).join("\n"))}</textarea></label>
    <div class="actions">${id?`<button class="btn danger" onclick="armDelete(this,()=>{del('plans','${id}');closeSheet();toast('Plano eliminado.')})">Eliminar</button>`:""}<span class="sp"></span><button class="btn" onclick="closeSheet()">Cancelar</button><button class="btn pri" onclick="savePlan('${id||""}')">Guardar</button></div>`);
}
function savePlan(id){
  const titulo = val("f_tit"), condoId = val("f_condo");
  if(!titulo || !condoId){ toast("Preencha o título e o condomínio."); return; }
  let equipId = val("f_eq"); if(equipId && (S.equip[equipId]||{}).condoId !== condoId) equipId = "";
  let periodo = val("f_per"); if(periodo === "x") periodo = val("f_perc");
  periodo = Math.max(1, parseInt(periodo) || 30);
  const prev = id ? S.plans[id] : null; const d = val("f_data") || today();
  const p = {...(prev||{}), id: id || newId(), titulo, condoId, equipId, zona: val("f_zona"), tecnico: val("f_tec") || (!prev ? respZona(condoId) : ""), periodo, checklist: val("f_ck").split("\n").map(s=>s.trim()).filter(Boolean)};
  if(prev && lastExec(prev)){ p.ultima = d; } else { p.inicio = d; p.ultima = ""; }
  put("plans", p); toast("Plano guardado."); openPlan(p.id);
}
function openPlan(id){
  if(!S.plans[id]) return;
  // técnicos: abre a ordem desta preventiva, se já foi criada
  if(!IS_ADMIN){ const o = openOtForPlan(id); if(o) openOt(o.id); else toast("O escritório ainda não criou a ordem desta preventiva."); return; }
  const draw = () => {
    const p = S.plans[id]; if(!p) return "";
    const st = planStatus(p); const open = openOtForPlan(id);
    const hist = sortOts(Object.values(S.ots).filter(o => o.planId === id));
    return `<div class="panel"><dl class="kv">
      <dt>Condomínio</dt><dd>${esc(cName(condoOf(p)))}</dd>
      ${whereTxt(p)?`<dt>Equip. / zona</dt><dd>${esc(whereTxt(p))}</dd>`:""}
      <dt>Responsável</dt><dd>${esc(nm(p.tecnico))}</dd>
      <dt>Periodicidade</dt><dd>${esc(perLabel(p))}</dd>
      <dt>Última</dt><dd>${fmtDate(lastExec(p))}</dd><dt>Próxima</dt><dd><span class="mono">${fmtDate(planNext(p))}</span> <span class="badge ${st[1]}">${st[0]}</span></dd></dl>
      ${(p.checklist||[]).length?`<div style="margin-top:10px;font-size:14px"><b>Checklist</b><ul style="margin:4px 0 0;padding-left:18px">${p.checklist.map(c=>`<li>${esc(c)}</li>`).join("")}</ul></div>`:""}</div>
      <div class="actions"><button class="btn" onclick="editPlan('${id}')">Editar</button><span class="sp"></span>${open?`<button class="btn dark" onclick="openOt('${open.id}')">Abrir ordem em curso</button>`:`<button class="btn pri" onclick="genFromPlan('${id}')">Criar ordem de trabalho</button>`}</div>
      ${hist.length?`<h3>Execuções</h3><div class="ocl">${hist.map(o=>otItem(o,true)).join("")}</div>`:""}`;
  };
  openSheet(esc(S.plans[id].titulo), draw(), () => { const b=$("#sheet .body"); if(b && S.plans[id]) b.innerHTML = draw(); else if(!S.plans[id]) closeSheet(); });
}
function genFromPlan(pid){
  if(!IS_ADMIN) return;
  const p = S.plans[pid]; if(!p) return;
  const ex = openOtForPlan(pid); if(ex){ openOt(ex.id); return; }
  const tec = p.tecnico || "";
  const o = {id:newId(), titulo:p.titulo, condoId:condoOf(p), equipId:p.equipId||"", zona:p.zona||"", tecnico:tec, tipo:"preventiva", prioridade:"media", estado:"aberta", data: planNext(p) < today() ? today() : planNext(p), descricao:"", solicitante:"", planId:pid, checklist:(p.checklist||[]).map(t=>({t, ok:false})), pecas:[], fotos:[], notas:"", tempo:0, criada: today(), criadaEm: nowIso(), criadoPor: ME, atribuida: tec ? today() : "", atribuidaEm: tec ? nowIso() : "", atribuidoPor: tec ? ME : ""};
  put("ots", o); toast(tec ? "Ordem criada e atribuída a " + nm(tec) + "." : "Ordem criada — falta atribuir."); openOt(o.id);
}

/* ---------- ordens de trabalho ---------- */
function editOt(id, condoId, equipId){
  return editOtNovo(id, condoId, equipId);
}
/* ---------- ocorrências repetidas no mesmo prédio (escritório) ----------
   Ao abrir uma ocorrência, mostra o que o prédio já tem por fechar e avisa se parecer a mesma. Nunca impede de criar. */
const REP_COMUNS = new Set("para como mais esta este isto essa esse entrada edificio predio porta andar manutencao fracao com que dos das uma foi aberta garagem telm bloco nao fica quando ainda verificar".split(" "));
const repTexto = o => [o.titulo, String(o.descricao || "").replace(/Ocorrência Gecond nº[^\n]*/g, "")].join(" ");
const repPalavras = t => new Set(t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z]+/).filter(x => x.length > 3 && !REP_COMUNS.has(x)).map(x => x.replace(/s$/, "").slice(0, 6)));
function repParece(a, b){
  const g = grupoOc({ titulo: repTexto(a) }); if(g !== "Outros" && g === grupoOc({ titulo: repTexto(b) })) return true;
  const w = repPalavras(repTexto(b)); return [...repPalavras(repTexto(a))].some(x => w.has(x));
}
function repLista(cid, novo){
  const lim = addDays(today(), -30), tem = !!repTexto(novo).trim();
  const L = Object.values(S.ots).filter(o => condoOf(o) === cid && !isEntrega(o) && o.ronda !== true);
  const porData = (a, b) => dataOt(b).localeCompare(dataOt(a));
  const ab = L.filter(o => o.estado !== "concluida").sort(porData);
  const iguais = tem ? ab.filter(o => repParece(novo, o)) : [];
  const fech = tem ? L.filter(o => o.estado === "concluida" && (o.concluida || "") >= lim && repParece(novo, o)).sort((a, b) => b.concluida.localeCompare(a.concluida)).slice(0, 2) : [];
  return { ab, iguais, outras: ab.filter(o => !iguais.includes(o)), fech };
}
const repHa = d => { const n = diffDays(today(), d); return n <= 0 ? "hoje" : n === 1 ? "ontem" : `há ${n} dias`; };
function repLinha(o, botao){
  const f = o.estado === "concluida"; const d = String(o.descricao || "").replace(/Ocorrência Gecond nº[^\n]*/g, "").replace(/\s+/g, " ").trim();
  return `<div class="rep-l"><div class="rep-t"><b><span class="mono">${esc(numOt(o))}</span> ${esc(o.titulo)}</b>${d && d !== o.titulo ? `<span class="rep-d">${esc(d)}</span>` : ""}
    <small>${f ? `Fechada ${repHa(o.concluida)}` : `${o.estado === "aberta" ? "Aberta" : esc(ESTADOS[o.estado]) + " · aberta"} ${repHa(dataOt(o))}`}${o.tecnico ? " · " + esc(nm(o.tecnico)) : ""}</small></div>
    ${botao ? `<button type="button" class="btn sm${botao === "sim" ? " pri" : ""}" onclick="repJuntar('${o.id}')">É a mesma</button>` : ""}</div>`;
}
const repNovo = () => ({ titulo: val("f_tit"), descricao: val("f_desc") });
let REP_OK = false;   // já disse "É outra"
function repDesenhar(){
  const el = $("#rep_box"); if(!el) return; const cid = val("f_condo");
  if(!cid){ el.innerHTML = ""; return; }
  const { ab, iguais, outras, fech } = repLista(cid, repNovo());
  const abrir = !iguais.length && outras.length <= 3;
  el.innerHTML = (iguais.length ? `<div class="rep am"><div class="rep-h"><i class=ico-alert></i>Parece que já existe</div>${iguais.slice(0, 3).map(o => repLinha(o, "sim")).join("")}</div>` : "")
    + (fech.length ? `<div class="rep"><div class="rep-h">Fechada há pouco tempo</div>${fech.map(o => repLinha(o)).join("")}</div>` : "")
    + (outras.length ? `<details class="rep"${abrir ? " open" : ""}><summary>${iguais.length ? `Mais ${outras.length} por fechar` : `${ab.length} por fechar`} neste prédio</summary>${outras.map(o => repLinha(o, true)).join("")}</details>` : "");
}
// "É a mesma": junta a queixa à ordem que já existe, em vez de criar outra
function repJuntar(id){
  const o = S.ots[id]; if(!o) return; const n = repNovo();
  const txt = [n.titulo, n.descricao].filter(Boolean).join(" — ").replace(/\s*\n\s*/g, " · ");
  if(!txt){ toast("Escreva primeiro o que é, para juntar a queixa a esta ordem."); const t = $("#f_tit"); if(t) t.focus(); return; }
  if(!cdmPendente("")) return; const sol = val("f_sol");
  const linha = `Nova queixa em ${fmtDate(today())} (${nm(ME)}): ${txt}${sol ? ` — pedido por ${sol}` : ""}`;
  // se a ordem ainda não tinha quem reportou, o aviso por SMS fica para este condómino
  const k = val("f_cdm"), sms = $("#f_smson"); const quem = k && !o.cdmId && o.smsPode !== false ? { cdmId: k, smsAvisar: !!(sms && sms.checked) } : {};
  updOt(id, { descricao: [o.descricao, linha].filter(Boolean).join("\n\n"), ...quem });
  toast(`Queixa junta à ordem ${numOt(o)}. Não foi criada outra.`); openOt(id);
}
// antes de criar: se parecer repetida, pergunta uma vez
function repPergunta(){
  if(REP_OK || !$("#rep_box")) return false;
  const { iguais } = repLista(val("f_condo"), repNovo()); if(!iguais.length) return false;
  const c = $("#rep_conf"); if(!c) return false;
  c.innerHTML = `<div class="rep am"><div class="rep-h"><i class=ico-alert></i>É a mesma ocorrência?</div>${iguais.slice(0, 3).map(o => repLinha(o, "sim")).join("")}
    <button type="button" class="btn rep-o" onclick="repOutra()">É outra — criar na mesma</button></div>`;
  c.scrollIntoView({ behavior: "smooth", block: "center" }); return true;
}
function repOutra(){ REP_OK = true; saveOt(""); }
function saveOt(id){
  const titulo = val("f_tit"), condoId = val("f_condo");
  if(!titulo || !condoId){ toast("Preencha o título e o condomínio."); return; }
  if(!id && IS_ADMIN && repPergunta()) return;
  if(!cdmPendente(id)) return;
  let equipId = val("f_eq"); if(equipId && (S.equip[equipId]||{}).condoId !== condoId) equipId = "";
  const prev = id ? S.ots[id] : null;
  const old = new Map((prev && prev.checklist || []).map(c => [c.t, c.ok]));
  const checklist = val("f_ck").split("\n").map(s=>s.trim()).filter(Boolean).map(t => ({t, ok: !!old.get(t)}));
  const tecnico = IS_ADMIN ? (val("f_tec") || (!prev ? respZona(condoId) : "")) : (prev ? prev.tecnico : ME);
  const o = {...(prev || {estado:"aberta", pecas:[], fotos:[], notas:"", tempo:0, criada: today(), criadaEm: nowIso(), criadoPor: ME}), id: id || newId(), titulo, condoId, equipId, tecnico, zona: val("f_zona"), tipo: val("f_tipo"), prioridade: val("f_pri"), data: val("f_data"), solicitante: val("f_sol"), descricao: val("f_desc"), checklist};
  if(tecnico && (!prev || prev.tecnico !== tecnico)){ o.atribuida = today(); o.atribuidaEm = nowIso(); o.atribuidoPor = ME; }
  if(IS_ADMIN && $("#f_cdm")){ const k = val("f_cdm");
    if(k || !prev || prev.condoId !== condoId || S.cdm[prev.cdmId]) o.cdmId = k;   // se a ficha já não existe na lista, fica como estava
    const c = $("#f_smson"); if(c) o.smsAvisar = c.checked; else if(!k || !S.cdm[k] || !smsMovel(S.cdm[k].telefone)) o.smsAvisar = false; }
  const folha = !prev && IS_ADMIN && document.getElementById("f_folha") && document.getElementById("f_folha").checked;
  if(folha){ o.deFolha = true; o.estado = "curso"; }
  put("ots", o);
  if(folha) toast("Ordem guardada sem avisar " + (tecnico ? nm(tecnico) : "ninguém") + ". Registe agora o material e o tempo."); else
  toast(IS_ADMIN && tecnico && (!prev || prev.tecnico !== tecnico) ? (tecnico === ME ? "Ordem guardada." : "Ordem atribuída a " + nm(tecnico) + " — vai receber notificação.") : "Ordem guardada.");
  openOt(o.id);
}
function updOt(id, patch, quiet){ const o = S.ots[id]; if(!o) return; if(patch.estado === "concluida" && o.concluidaAntes) patch = { ...patch, concluidaAntes: "" }; if(patch.estado === "concluida"){ const t = twTitulo(o, patch.notas ?? o.notas, patch.dias || o.dias); if(t) patch = { ...patch, titulo: t }; } return put("ots", {...o, ...patch}, quiet); }
function assignOt(id, tec){ updOt(id, {tecnico: tec, atribuida: tec ? today() : "", atribuidaEm: tec ? nowIso() : "", atribuidoPor: tec ? ME : ""}); toast(tec ? "Atribuída a " + nm(tec) + "." : "Ordem sem técnico atribuído."); }
function svcPanel(o, id, locked){
  if(locked) return o.jaTratada ? `<div class="panel svc ok"><i class=ico-check></i><b>Fechada por já estar tratada</b>${o.concluida ? " (fechada em " + fmtDate(o.concluida) + ")" : ""} <span style="color:var(--muted);font-size:13px">— não entra nas semanas</span></div>`
    : `<div class="panel svc ok"><i class=ico-check></i><b>Serviço terminado</b>${o.concluida ? " em " + fmtDate(o.concluida) : ""}${(() => { const f = Object.values(S.ots).find(x => x.orcDe === id); return f ? `<div style="margin-top:6px;font-size:13.5px">Avaliação — pedido de orçamento: ${IS_ADMIN ? `<a href="#" onclick="openOt('${f.id}');return false">ordem ${esc(numOt(f))}</a> (${esc(ESTADOS[f.estado])})` : "enviado ao escritório"}</div>` : ""; })()}</div>`;
  const porTerminar = o.estado === "curso" && (nDias(o) > 0 || o.falta || Number(o.tempo) > 0);
  // um só botão para fechar: o "Concluir" do fundo (id btnConc); aqui só o que é diferente de terminar
  return `<div class="panel svc"><b>Não ficou terminado?</b>
    <div class="svcbtns"><button class="btn ${porTerminar ? "on" : ""}" onclick="naoTerminado('${id}')">Ainda vou terminar</button></div>
    <button type="button" class="linkbtn jt-l" onclick="jtAbrir()">Já estava feito antes — só fechar</button>
    <div id="jt_box" class="jt-box" style="display:none"><div style="font-size:13px;margin-bottom:6px">Para ordens que já tinham sido resolvidas há algum tempo e ninguém fechou. <b>Não entram</b> nos relatórios nem no resumo desta semana.</div>
      <label class="f" style="margin:0"><span>Quando foi feito? (opcional)</span><input type="date" id="jt_dia" max="${today()}"></label>
      <div style="font-size:12px;color:var(--muted);margin:2px 0 8px">Se puser a data, fica registada nesse dia. Em qualquer caso, não entra nas folhas da semana nem nos relatórios.</div>
      <div class="actions" style="margin:0"><span class="sp"></span><button class="btn" onclick="jtAbrir()">Cancelar</button><button class="btn pri" onclick="fecharTratada('${id}')">Fechar</button></div></div>
    ${o.orcDe ? "" : `<button type="button" class="linkbtn jt-l" style="display:block" onclick="avalAbrir()">Fiz a avaliação — precisa de orçamento</button>
    <div id="av_box" class="jt-box" style="display:none"><div style="font-size:13px;margin-bottom:6px">A visita fica <b>concluída hoje e é cobrada</b> (tempo e deslocação como num serviço normal). O escritório recebe um pedido de orçamento com o que escrever aqui.</div>
      <label class="f" style="margin:0"><span>O que é preciso fazer / orçamentar *</span><textarea id="av_nota" rows="3" placeholder="Ex.: motor do portão queimado — substituir motor e central"></textarea></label>
      <div class="actions" style="margin:8px 0 0"><span class="sp"></span><button class="btn" onclick="avalAbrir()">Cancelar</button><button class="btn pri" onclick="pedirOrc('${id}')">Fechar visita e pedir orçamento</button></div></div>`}
    <div id="svc_falta" style="${porTerminar ? "" : "display:none"}"><label class="f" style="margin:8px 0 0"><span>O que falta fazer</span><input id="t_falta" value="${esc(o.falta || "")}" placeholder="Ex.: falta pintar; volto quinta-feira com a peça" onchange="setFalta('${id}', this.value)"></label>
      <div style="font-size:12.5px;color:var(--muted);margin-top:4px">Fica <b>Em curso</b>. Quando voltar, acrescente o dia no tempo gasto e no fim carregue em "Concluir".</div></div>
  </div>`;
}
// escritório: fechar de uma vez várias ordens antigas que já estavam resolvidas
let FT_SEL = new Set(), FT_Q = "";
function ftLista(){ const velho = addDays(today(), -183); return ftBase().filter(o => !FT_F || (FT_F === "6m" ? (dataOt(o) || "") <= velho : (o.tecnico || "-") === FT_F)); }
function ftBase(){ return Object.values(S.ots).filter(o => ativa(o) && !isExt(o) && !isEntrega(o)).filter(o => !FT_Q || hit([numOt(o), o.numero, o.titulo, cName(condoOf(o)), o.descricao, nm(o.tecnico)].join(" "), FT_Q)).sort((a, b) => (dataOt(a) || "").localeCompare(dataOt(b) || "") || (a.numero || 0) - (b.numero || 0)); }
function openFecharTratadas(){
  if(!IS_ADMIN) return; return openFecharTratadasNovo();
}
function ftDesenhar(){
  if($("#ft_ch")) return ftDesenharNovo();
  const L = ftLista(), box = $("#ft_lista"); if(!box) return;
  box.innerHTML = !L.length ? `<div style="padding:12px;color:var(--muted)">Nenhuma ordem por fechar${FT_Q ? " com esta procura" : ""}.</div>`
    : `<div class="bsel-top"><b>${L.length} por fechar</b><span class="sp"></span><button type="button" class="btn sm" onclick="ftTodas(true)">Marcar todas</button><button type="button" class="btn sm" onclick="ftTodas(false)">Nenhuma</button></div>`
    + L.map(o => `<label class="bsel-o"><input type="checkbox" ${FT_SEL.has(o.id) ? "checked" : ""} onchange="ftUma('${o.id}', this.checked)"><span class="mono">${esc(numOt(o))}</span><span class="bsel-n">${esc(cName(condoOf(o)))} — ${esc(o.titulo || "")}${o.tecnico ? ` <span style="color:var(--muted)">· ${esc(nm(o.tecnico))}</span>` : ""}</span><small>${esc(fmtDate(dataOt(o)))}</small></label>`).join("");
  const b = $("#ft_btn"); if(b){ b.disabled = !FT_SEL.size; b.textContent = FT_SEL.size ? `Fechar ${FT_SEL.size} ${FT_SEL.size === 1 ? "ordem" : "ordens"}` : "Fechar"; }
}
function ftProcurar(v){ FT_Q = v || ""; ftDesenhar(); }
function ftUma(id, on){ on ? FT_SEL.add(id) : FT_SEL.delete(id); ftDesenhar(); }
function ftTodas(on){ for(const o of ftLista()) on ? FT_SEL.add(o.id) : FT_SEL.delete(o.id); ftDesenhar(); }
function ftFechar(){
  const dia = val("ft_dia"); if(dia && dia > today()){ toast("A data não pode ser depois de hoje."); return; }
  const ids = [...FT_SEL].filter(id => S.ots[id]); if(!ids.length) return;
  const b = $("#ft_btn"); if(b){ b.disabled = true; b.textContent = "A fechar…"; }
  for(const id of ids) updOt(id, { estado: "concluida", concluida: dia || today(), concluidaEm: nowIso(), concluidoPor: ME, jaTratada: true }, true);
  render(); closeSheet(); toast(`${ids.length} ${ids.length === 1 ? "ordem fechada" : "ordens fechadas"} — não entram nas semanas.`);
}
function avalAbrir(){ const b = $("#av_box"); if(b){ b.style.display = b.style.display === "none" ? "" : "none"; if(b.style.display === "") $("#av_nota").focus(); } }
// técnico avaliou e precisa de orçamento: fecha a visita (cobrada) e cria a ordem "Aguarda orçamento" para o escritório
async function pedirOrc(id){
  const o = S.ots[id]; if(!o) return; const nota = val("av_nota").trim();
  if(!nota){ toast("Escreva o que é preciso fazer."); $("#av_nota").focus(); return; }
  const tn = document.getElementById("t_notas"); const notas = (tn ? tn.value : (o.notas || "")).trim();
  const patch = { estado: "concluida", concluida: today(), concluidaEm: nowIso(), concluidoPor: ME, notas: (notas ? notas + "\n" : "") + "Avaliação — precisa de orçamento: " + nota };
  const pend = pendingPart(); if(pend){ patch.pecas = [...(o.pecas || []), pend]; clearPart(); }
  if(document.getElementById("t_h")) patch.tempo = (parseInt(val("t_h")) || 0) * 60 + (parseInt(val("t_m")) || 0);
  clearTimeout(notesTimer); await updOt(id, patch); readNotifsForOrder(id);
  const { error, fila } = await gravarOuFila({ k: "ots/" + id, rpc: "pedir_orcamento", args: { vid: id, nota } });
  if(error){ writeErr(error); return; }
  if(fila){ toast("Visita fechada. O pedido de orçamento segue quando houver rede."); return; }
  flushPush(); toast("Visita fechada — pedido de orçamento enviado ao escritório.");
  if(IS_ADMIN) refreshQuiet();
}
function orcPanel(o, id){
  const dias = o.criada ? diffDays(today(), o.criada) : 0; const orig = o.orcDe && S.ots[o.orcDe];
  return `<div class="panel svc" style="background:var(--amber-bg);border-color:var(--kb-f0d9a8,#f0d9a8)"><b>Aguarda aprovação do orçamento</b> <span style="font-size:13px;color:var(--muted)">· há ${dias} dia${dias === 1 ? "" : "s"}</span>
    ${o.orcNota ? `<div style="margin:6px 0;font-size:14px">${esc(o.orcNota)}</div>` : ""}
    ${orig ? `<div style="font-size:13px;color:var(--muted)">Avaliação feita por ${esc(nm(orig.tecnico))} em ${fmtDate(orig.concluida)} — <a href="#" onclick="openOt('${orig.id}');return false">ver visita ${esc(numOt(orig))}</a></div>` : ""}
    <div class="grid2" style="margin-top:8px"><label class="f" style="margin:0"><span>Orçamento enviado em</span><input type="date" value="${esc(o.orcEnviado || "")}" onchange="setOrc('${id}','orcEnviado',this.value)"></label>
      <label class="f" style="margin:0"><span>Valor (€)</span><input type="number" step="0.01" inputmode="decimal" value="${o.orcValor ?? ""}" onchange="setOrc('${id}','orcValor',this.value)"></label></div>
    <label class="f" style="margin:6px 0 0"><span>Empresa / quem orçamentou</span><input value="${esc(o.orcEmpresa || "")}" placeholder="Ex.: Valportas, nós próprios…" onchange="setOrc('${id}','orcEmpresa',this.value)"></label>
    <div class="svcbtns" style="margin-top:10px"><button class="btn pri" onclick="orcAprovar('${id}')"><i class=ico-check></i>Orçamento aprovado</button><button class="btn" onclick="orcRecusarAbrir()">Não avança</button></div>
    <div id="orc_rec" class="jt-box" style="display:none"><label class="f" style="margin:0"><span>Motivo (opcional)</span><input id="orc_mot" placeholder="Ex.: assembleia não aprovou; condómino resolveu por conta própria"></label>
      <div class="actions" style="margin:8px 0 0"><span class="sp"></span><button class="btn" onclick="orcRecusarAbrir()">Cancelar</button><button class="btn danger" onclick="orcRecusar('${id}')">Fechar — não avança</button></div></div>
  </div>`;
}
function setOrc(id, k, v){ const o = S.ots[id]; if(!o) return; updOt(id, { [k]: k === "orcValor" ? (v === "" ? null : Number(String(v).replace(",", "."))) : v }, true); }
function orcAprovar(id){ const o = S.ots[id]; if(!o) return; updOt(id, { estado: "aberta", data: today(), notas: ((o.notas || "") ? o.notas + "\n" : "") + "Orçamento aprovado em " + fmtDate(today()) + (o.orcValor ? " (" + eur(o.orcValor) + ")" : "") + "." }); toast("Orçamento aprovado — a ordem está aberta. Atribua-a ao técnico ou à empresa."); }
function orcRecusarAbrir(){ const b = $("#orc_rec"); if(b) b.style.display = b.style.display === "none" ? "" : "none"; }
function orcRecusar(id){ const o = S.ots[id]; if(!o) return; const m = val("orc_mot").trim();
  updOt(id, { estado: "concluida", concluida: today(), concluidaEm: nowIso(), concluidoPor: ME, jaTratada: true, notas: ((o.notas || "") ? o.notas + "\n" : "") + "Orçamento não avançou" + (m ? ": " + m : "") + "." }); toast("Fechada — o orçamento não avançou."); }
// "já estava feito antes": o botão grande do fundo passa a fechar sem pedir descrição nem horas
function jtAbrir(){ const b = $("#jt_box"); if(!b) return; const on = b.style.display === "none"; b.style.display = on ? "" : "none";
  const c = document.getElementById("btnConc"); if(!c) return;
  if(on){ if(c.dataset.orig == null) c.dataset.orig = c.innerHTML; c.innerHTML = "<i class=ico-check></i>Fechar — já estava feito"; b.scrollIntoView({behavior:"smooth", block:"center"}); }
  else if(c.dataset.orig != null){ c.innerHTML = c.dataset.orig; delete c.dataset.orig; } }
// fechar sem contar para a semana: com data → concluída nesse dia; sem data → marcada "já tratada" (fora de todas as semanas)
function fecharTratada(id){
  const o = S.ots[id]; if(!o) return; const dia = val("jt_dia");
  if(dia && dia > today()){ toast("A data não pode ser depois de hoje."); return; }
  updOt(id, { estado: "concluida", concluida: dia || concDia(o), concluidaEm: nowIso(), concluidoPor: ME, jaTratada: true }); delete CONC_DIA[id]; readNotifsForOrder(id);
  toast("Fechada" + (dia ? " com a data de " + fmtDate(dia) : "") + " — não entra nas semanas.");
}
function naoTerminado(id){
  const o = S.ots[id]; if(!o) return;
  if(o.estado !== "curso") updOt(id, { estado: "curso" }, true);
  const w = $("#svc_falta"); if(w) w.style.display = ""; const f = $("#t_falta"); if(f) f.focus();
  document.querySelectorAll(".svcbtns .btn:not(.pri)").forEach(b => b.classList.add("on"));
  toast("Fica em curso — pode voltar a esta ordem quando continuar.");
}
function setFalta(id, v){
  if(!S.faltaCol){ toast("Falta preparar a base de dados (ficheiro FALTA)."); return; }
  if(S.ots[id] && (S.ots[id].falta || "") !== v) updOt(id, { falta: v }, true);
}
/* ---------- ordem reaberta: manter a data de conclusão que tinha ----------
   Ao reabrir, a data fica em concluidaAntes; ao voltar a fechar propõe-se essa data (ou hoje, se entretanto se registou trabalho depois dela). */
let CONC_DIA = {};
function concDia(o){
  const a = o.concluidaAntes; if(!a) return today();
  if(CONC_DIA[o.id]) return CONC_DIA[o.id];
  return (o.dias || []).some(x => (x.d || "") > a) ? today() : a;
}
function concDiaHtml(o){
  if(!o.concluidaAntes || o.concluidaAntes === today()) return "";
  return `<div class="panel" id="conc_box"><b>Ordem reaberta — data de conclusão</b><div style="font-size:13px;color:var(--muted);margin:2px 0 8px">Ao concluir, fica com a data escolhida aqui.</div>
    ${dChips("conc_dia", concDia(o), { ops: [[o.concluidaAntes, "Manter " + fmtDate(o.concluidaAntes)], [today(), "Hoje"]], max: today(), onch: `concEscolhe('${o.id}', this.value)` })}</div>`;
}
function concEscolhe(id, d){ if(d && d <= today()) CONC_DIA[id] = d; else delete CONC_DIA[id]; }
// escritório: corrigir a data de uma ordem fechada sem a reabrir
function concMudar(id, d){
  const o = S.ots[id]; if(!o || !IS_ADMIN || o.estado !== "concluida" || !d || d === o.concluida) return;
  if(d > today()){ toast("A data não pode ser depois de hoje."); return; }
  updOt(id, { concluida: d }); toast("Data de conclusão mudada para " + fmtDate(d) + ".");
}
function setEstado(id, estado, fromTop){
  const o = S.ots[id]; if(!o) return;
  if(estado === "concluida"){
    { const jb = document.getElementById("jt_box"); if(jb && jb.style.display !== "none") return fecharTratada(id); }   // "já estava feito antes": não pede nada
    const ck = o.checklist || []; const falta = ck.filter(c => !c.ok).length;
    const btn = document.getElementById("btnConc");
    if(falta && btn && !btn.classList.contains("arm")){ btn.classList.add("arm","danger"); btn.textContent = `Faltam ${falta} verificações — concluir mesmo assim?`; btn.scrollIntoView({behavior:"smooth", block:"center"}); toast(`Faltam ${falta} verificações. Confirme em baixo.`); return; }
    // não deixar concluir sem horas (exceto: só material, técnicos de folha de horas, resolvidas por empresa externa;
    // as "fechadas como já feitas" seguem outro caminho e também não pedem horas)
    { const el = document.getElementById("t_dias");
      const min = el ? lerDias("t_dias").reduce((a, x) => a + (x.m || 0), 0) : (Number(o.tempo) || 0);
      const isento = isExt(o) || o.soMaterial === true || o.semCusto === true || smOt(o);
      if(!isento && Math.max(min, Number(o.tempo) || 0) <= 0){
        toast("Indique o tempo do trabalho antes de concluir.");
        if(el){ el.scrollIntoView({behavior:"smooth", block:"center"}); el.classList.add("falta"); const i = el.querySelector("input:not([type=date])"); if(i) i.focus(); }
        return;
      } }
    // não deixar concluir sem a descrição do que foi feito (notas do técnico ou notas por dia; no acompanhamento sem custo, o que foi indicado à empresa)
    if(!(isExt(o) || o.soMaterial === true || smOt(o) || (rondaLivre(o) && !temPendente()))){
      const limpa = t => String(t || "").replace(/^Responsável no Gecond:.*$/gm, "").replace(/^\[.*\]$/gm, "").trim();
      let ok, alvo;
      if(o.semCusto === true){ const ta = document.querySelector("textarea[placeholder^='Ex.: substituir']"); ok = limpa(ta ? ta.value : o.acompNota).length >= 5; alvo = ta; }
      else { const tn = document.getElementById("t_notas"); const porDia = lerDias("t_dias").map(x => x.n || "").join(" ");
        ok = (limpa(tn ? tn.value : o.notas) + " " + limpa(porDia)).trim().length >= 5; alvo = tn; }
      if(!ok){
        toast(o.semCusto === true ? "Escreva o que foi indicado à empresa antes de concluir." : "Escreva o que foi feito antes de concluir.");
        if(alvo){ alvo.scrollIntoView({behavior:"smooth", block:"center"}); alvo.classList.add("falta"); alvo.focus(); }
        return;
      }
    }
    const patch = {estado, concluida: concDia(o), concluidaEm: nowIso(), concluidoPor: ME}; delete CONC_DIA[id];
    const pend = pendingPart(); const pn = !!pend; if(pend) patch.pecas = [...(o.pecas||[]), pend];
    const tn = document.getElementById("t_notas"); if(tn && tn.value !== (o.notas||"")){ clearTimeout(notesTimer); patch.notas = tn.value; }
    const th = parseInt(val("t_h"))||0, tm = parseInt(val("t_m"))||0; if(document.getElementById("t_h")) patch.tempo = th*60+tm;
    if(pn) clearPart();
    updOt(id, patch).then(() => smsOrdem(id)); readNotifsForOrder(id);
    toast(!navigator.onLine && OFF_ON() ? "Ordem concluída. Segue para o escritório quando houver rede." : IS_ADMIN ? "Ordem concluída." : "Ordem concluída — o escritório foi avisado.");
  } else {
    delete CONC_DIA[id];
    updOt(id, {estado, concluida: "", concluidaAntes: o.concluida || o.concluidaAntes || "", concluidaEm: "", concluidoPor: "", jaTratada: false});
  }
}
function toggleCk(id, i){ const o = S.ots[id]; const ck = (o.checklist||[]).map((c,j) => j===i ? {...c, ok:!c.ok} : c); updOt(id, {checklist: ck}); }
function addPart(id){
  const part = pendingPart(); if(!part){ toast("Escolha um material ou escreva o nome."); return; }
  clearPart(); updOt(id, {pecas: [...(S.ots[id].pecas||[]), part]});
}
function rmPart(id, i){ updOt(id, {pecas: (S.ots[id].pecas||[]).filter((_,j)=>j!==i)}); }
let notesTimer = null;
/* ---------- sugestões automáticas (sem IA, por palavras) ---------- */
const GRUPOS_OC = [
  { g: "Infiltrações e águas", re: /infiltr|humid|bolor|água|agua|chuva|caleir|ralo|entup|esgoto|saneamento|tubo de queda|verte|goteira/i, svc: 3, mat: /silicone|veda|desentup/i },
  { g: "Videoporteiros, campainhas e portas", re: /campainh|intercom|video ?porteiro|videop|botoneir|trinco|fechadura|canh[aã]o|n[aã]o abre|porta (de )?entrada|mola/i, svc: 1, mat: /campainh|botoneir|fechadur|canh|trinco/i },
  { g: "Ventilação e exaustão", re: /exaust|extrator|extra[cç][aã]o d[eo]s? (ar|fumos?)|ventila[cç]|ventilador|ventoinha|rolament/i, svc: 7, mat: /rolament|correia|ventil|exaust/i },
  { g: "Portões e garagem", re: /port[aã]o|comando|garagem|motor (do |de )?port/i, svc: 2, mat: /comando|lubrific|massa/i },
  { g: "Iluminação", re: /l[aâ]mpad|luz|luzes|ilumin|sensor|temporizador|foco|apag/i, svc: 0, mat: /l[aâ]mpad|foco|led|sensor/i },
  { g: "Eletricidade", re: /quadro el|disjunt|diferencial|tomada|curto|eletric/i, svc: 4, mat: /tomada|disjunt/i },
  { g: "Placas e sinalização", re: /placa|sinal[eé]tica|sinaliza|pinos/i, svc: 5, mat: /placa|quadro/i },
  { g: "Elevadores", re: /elevador/i, svc: -1, mat: null },
];
const textoOt = o => (o.titulo || "") + " " + (o.descricao || "");
const grupoOc = o => { const t = textoOt(o); const x = GRUPOS_OC.find(g => g.re.test(t)); return x ? x.g : "Outros"; };
const dataOt = o => o.criada || o.data || "";
function sugestoesPanel(o, id, mine, locked, sm){
  return "";  // sugestões desligadas para todos (pedido do Daniel, 03/12/2026)
  if(isExt(o) || locked || isEntrega(o)) return "";
  const t = textoOt(o); const grs = GRUPOS_OC.filter(g => g.re.test(t) && g.svc >= 0);
  const cid = condoOf(o); const blocos = [];
  if(mine && !sm && grs.length){
    const notas = o.notas || ""; const ja = x => notas.split("\n").some(l => l.replace(/^[•\-]\s*/, "").trim() === x);
    const pal = (t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]{5,}/g) || []).map(w => w.slice(0, 6));
    const pontos = x => { const n = x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); return pal.filter(w => n.includes(w)).length; };
    const svcs = [...new Set(grs.flatMap(g => SERVICOS[g.svc][1]))].filter(x => !ja(x)).map((x, i) => [x, pontos(x), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(a => a[0]).slice(0, 5);
    if(svcs.length) blocos.push(`<div class="muted">Serviços prováveis <span>(toque para pôr nas notas)</span></div>${svcs.map(x => `<button type="button" class="schip" onclick="poeServico('t_notas', this)"><span class="t">${esc(x)}</span></button>`).join("")}`);
  }
  if(mine && grs.length){
    const tem = new Set((o.pecas || []).map(x => x.c));
    const mats = matList().filter(m => !tem.has(m.codigo) && grs[0].mat && grs[0].mat.test(m.nome + " " + m.codigo)).slice(0, 4);
    if(mats.length) blocos.push(`<div class="muted">Material habitual neste tipo de serviço</div>${mats.map(m => `<button type="button" class="schip" onclick="sugMat('${id}','${esc(m.codigo)}')">+ ${esc(m.nome)}</button>`).join("")}`);
  }
  const linhas = [];
  if(grs.length && cid){
    const desde = addDays(today(), -90); const g0 = grupoOc(o);
    const iguais = Object.values(S.ots).filter(x => x.id !== id && condoOf(x) === cid && dataOt(x) >= desde && grupoOc(x) === g0).length;
    if(iguais) linhas.push(`<div class="srow"><span>${iguais} ${iguais === 1 ? "ocorrência" : "ocorrências"} de ${esc(g0.toLowerCase())} neste prédio nos últimos 90 dias</span><button type="button" class="btn sm" onclick="verPredio('${cid}')">Ver</button></div>`);
  }
  if(cid){
    const dig = (o.descricao || "").replace(/\D/g, " ");
    const cd = Object.values(S.cdm).find(k => k.condoId === cid && ((k.telefone && splitTels(k.telefone).some(tl => tl.replace(/\D/g, "").length >= 9 && dig.includes(tl.replace(/\D/g, "")))) || (k.nome && k.nome.length > 4 && (o.descricao || "").toLowerCase().includes(k.nome.toLowerCase()))));
    if(cd && cd.telefone) linhas.push(`<div class="srow"><span>Condómino registado: ${esc(cd.nome)}${cd.fracao ? " (" + esc(cd.fracao) + ")" : ""}</span><a class="btn sm" href="tel:${esc(splitTels(cd.telefone)[0] || cd.telefone)}">Ligar</a></div>`);
  }
  if(linhas.length) blocos.push(`<div class="muted">Também neste prédio</div>${linhas.join("")}`);
  const adm = [];
  if(IS_ADMIN && !o.tecnico){ const r = respZona(cid); if(r) adm.push(`<div class="srow"><span>Técnico da zona ${esc(localidade(S.condos[cid]))}: <b>${esc(nm(r))}</b></span><button type="button" class="btn sm pri" onclick="assignOt('${id}','${r}')">Atribuir</button></div>`); }
  if(IS_ADMIN && !isUrg(o)){
    const desde = addDays(today(), -90); const rep = cid && Object.values(S.ots).filter(x => x.id !== id && condoOf(x) === cid && dataOt(x) >= desde && grupoOc(x) === grupoOc(o) && grupoOc(o) !== "Outros").length;
    const urg = /urgent|n[aã]o abre|n[aã]o fecha|cai [aá]gua|inunda|sem luz|perigo|fuga/i.test(t);
    const inf = grupoOc(o) === "Infiltrações e águas";
    if(urg || (inf && rep)) adm.push(`<div class="srow"><span>Urgência sugerida: <b>Urgente</b> <span class="muted">(${urg ? "pela descrição" : "infiltração repetida"})</span></span><button type="button" class="btn sm" onclick="updOt('${id}',{prioridade:'alta'});toast('Marcada como urgente.')">Aplicar</button></div>`);
  }
  if(adm.length) blocos.push(`<div class="muted">Para o escritório</div>${adm.join("")}`);
  if(!blocos.length) return "";
  return `<div class="panel sugp"><div class="sh"><i class=ico-check></i>Sugestões para esta ordem <span>— pela descrição</span></div>${blocos.join("")}</div>`;
}
function sugMat(id, codigo){ const o = S.ots[id], m = S.mat[codigo]; if(!o || !m) return; updOt(id, { pecas: [...(o.pecas || []), { n: m.nome, c: m.codigo, q: 1 }] }); toast(m.nome + " acrescentado (1). Ajuste a quantidade se for preciso."); }
function verPredio(cid){ closeSheet(); condoF = cid; otFilter = "todas"; q = ""; go("ordens"); }

/* ---------- resumos (só escritório) ---------- */
let resPer = "mes";
function periodoRes(k){
  const t = today(), y = +t.slice(0, 4), m = +t.slice(5, 7);
  const pad = n => String(n).padStart(2, "0");
  if(k === "mes") return [`${y}-${pad(m)}-01`, t, "Este mês"];
  if(k === "ant"){ const yy = m === 1 ? y - 1 : y, mm = m === 1 ? 12 : m - 1; const fim = iso(new Date(y, m - 1, 0)); return [`${yy}-${pad(mm)}-01`, fim, "Mês passado"]; }
  if(k === "90") return [addDays(t, -90), t, "Últimos 90 dias"];
  return [`${y}-01-01`, t, "Este ano"];
}
function openResumos(k){
  if(!IS_ADMIN) return; if(k) resPer = k;
  const [ini, fim] = periodoRes(resPer); const dentro = d => d && d >= ini && d <= fim;
  const all = Object.values(S.ots).filter(o => !isEntrega(o));
  const fech = all.filter(o => o.estado === "concluida" && !o.jaTratada && dentro(o.concluida));
  const dias = fech.map(o => { const a = dataOt(o); return a ? (Date.parse(o.concluida) - Date.parse(a)) / 86400e3 : null; }).filter(x => x !== null && x >= 0);
  const media = dias.length ? (dias.reduce((a, b) => a + b, 0) / dias.length) : null;
  const velhas = all.filter(o => ativa(o) && !isExt(o) && dataOt(o) && dataOt(o) <= addDays(today(), -30)).length;
  const unid = fech.reduce((a, o) => a + (o.pecas || []).reduce((b, x) => b + (Number(x.q) || 0), 0), 0);
  const conta = (arr, f) => { const m = {}; for(const o of arr){ const k = f(o); if(k) m[k] = (m[k] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const porTec = conta(fech, o => o.tecnico); const maxT = porTec.length ? porTec[0][1] : 1;
  const criadas = all.filter(o => dentro(dataOt(o)));
  const porTipo = conta(criadas, grupoOc);
  const porPredio = conta(criadas, condoOf).slice(0, 8);
  let cars = "";
  if(VE_STOCK() && S.stk && S.stk.ok){
    const m = {}; for(const mv of S.stk.mov){ if(mv.tipo !== "servico" || !dentro(mv.data)) continue; const l = mv.origem; const v = vendaMov(mv); (m[l] = m[l] || { q: 0, e: 0 }); m[l].q += Number(mv.qtd) || 0; m[l].e += v.venda || 0; }
    const rows = Object.entries(m).sort((a, b) => b[1].e - a[1].e);
    cars = `<h3>Material aplicado por local <span class="muted" style="text-transform:none;letter-spacing:0">(só para si)</span></h3><div class="panel">${rows.map(([l, v]) => `<div class="srow"><span>${esc(locNome(l))}</span><span class="mono">${String(v.q).replace(".", ",")} un · ${eur(v.e)}</span></div>`).join("") || '<div class="muted">Sem material aplicado neste período.</div>'}</div>`;
  }
  const lin = (rows, f, clique) => rows.length ? rows.map(([k, n]) => `<div class="srow" ${clique ? `style="cursor:pointer" onclick="${clique(k)}"` : ""}><span>${f(k)}${clique ? ' <span style="color:var(--muted)">›</span>' : ""}</span><span class="mono">${n}</span></div><div class="rbar"><i style="width:${Math.round(n / rows[0][1] * 100)}%"></i></div>`).join("") : '<div class="muted">Sem dados neste período.</div>';
  openSheet("Resumos", `
    <div class="seg" style="margin-bottom:12px">${[["mes","Este mês"],["ant","Mês passado"],["90","90 dias"],["ano","Ano"]].map(([k, l]) => `<button class="${resPer === k ? "on" : ""}" onclick="openResumos('${k}')">${l}</button>`).join("")}</div>
    <div class="stats">
      <div class="stat"><b>${fech.length}</b><span>Ordens fechadas</span></div>
      <div class="stat"><b>${media === null ? "—" : media.toFixed(1).replace(".", ",") + " dias"}</b><span>Tempo médio até fechar</span></div>
      <div class="stat"><b style="${velhas ? "color:var(--red)" : ""}">${velhas}</b><span>Abertas há +30 dias</span></div>
      <div class="stat"><b>${String(unid).replace(".", ",")}</b><span>Unidades de material</span></div>
    </div>
    <h3>Ordens fechadas por técnico</h3><div class="panel">${porTec.length ? porTec.map(([k, n]) => `<div class="srow" style="cursor:pointer" onclick="closeSheet();techF='${k}';otFilter='todas';go('ordens')"><span>${esc(nm(k))}</span><span class="mono">${n}</span></div><div class="rbar"><i style="width:${Math.round(n / maxT * 100)}%"></i></div>`).join("") : '<div class="muted">Nenhuma ordem fechada neste período.</div>'}</div>
    <h3>Tipo de ocorrência <span class="muted" style="text-transform:none;letter-spacing:0">(abertas no período)</span></h3><div class="panel">${lin(porTipo, esc)}</div>
    <h3>Prédios com mais ocorrências</h3><div class="panel">${lin(porPredio, k => esc(cName(k)), k => `verPredio('${k}')`)}</div>
    ${cars}
    <div class="muted" style="margin-top:6px">Toque num técnico ou num prédio para ver essas ordens.</div>
    <div class="actions"><span class="sp"></span><button class="btn" onclick="closeSheet()">Fechar</button></div>`);
}
/* ---------- Resumo anual por prédio (para as assembleias; só o dono) ---------- */
function openResumoAno(cid){
  if(!VE_STOCK()) return;
  const a0 = +today().slice(0, 4); const anos = [a0, a0 - 1, a0 - 2];
  const c = S.condos[cid];
  openSheet("Resumo do ano", `<div class="muted" style="margin-bottom:10px">${c ? esc(cLabel(c)) : "Todos os prédios com trabalho no ano"}</div>
    <label class="f"><span>Ano</span><select id="ra_ano">${anos.map(a => `<option value="${a}" ${a === (+today().slice(5, 7) <= 3 ? a0 - 1 : a0) ? "selected" : ""}>${a}</option>`).join("")}</select></label>
    ${c ? `<label class="chk" style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="ra_fotos"> Juntar fotografias no fim (uma por intervenção)</label>` : ""}
    <div class="muted" style="font-size:12.5px">Contam as ordens fechadas no ano. Ficam de fora, numa linha à parte, as de empresas externas (elevadores) e as sem custo.</div>
    <div class="actions"><button class="btn" onclick="closeSheet()">Cancelar</button>${c ? `<button class="btn" onclick="raImprimir('')">Todos os prédios</button>` : ""}<button class="btn pri" onclick="raImprimir('${c ? esc(cid) : ""}')"><i class=ico-print></i>Imprimir / PDF</button></div>`);
}
function raDados(cid, a){
  const ini = a + "-01-01", fim = a + "-12-31";
  const os = Object.values(S.ots).filter(o => condoOf(o) === cid && o.estado === "concluida" && o.concluida && o.concluida >= ini && o.concluida <= fim && !isEntrega(o)).sort((x, y) => x.concluida.localeCompare(y.concluida));
  const fora = os.filter(o => isExt(o) || o.semCusto === true), conta = os.filter(o => !fora.includes(o));
  const linhas = conta.map(o => { const v = valores(o); return { o, v, custo: r2(v.mo + v.desl + v.ex + v.mat) }; });
  const tot = r2(linhas.reduce((s, l) => s + l.custo, 0)); const tipos = {}; for(const o of os) tipos[tipoNome(o.tipo) || "Outro"] = (tipos[tipoNome(o.tipo) || "Outro"] || 0) + 1;
  return { os, fora, linhas, tot, tipos };
}
function raPagina(cid, a, fotos){
  const c = S.condos[cid] || {}; const D = raDados(cid, a), B = raDados(cid, a - 1);
  const pct = B.tot ? fatPct(D.tot, B.tot) : "";
  const tabela = D.linhas.length ? `<table class="prh-t ra-t"><thead><tr><th>Data</th><th>Nº</th><th>Intervenção</th><th>Técnico</th><th class="c">Tempo</th><th class="r">Custo</th></tr></thead><tbody>
    ${D.linhas.map(({ o, v, custo }) => `<tr><td>${fmtDate(o.concluida)}</td><td class="mono">${esc(numOt(o))}</td><td>${esc(o.titulo || "")}<br><small>${esc(tipoNome(o.tipo))}${v.jt ? " · já tratada" : ""}</small></td><td>${esc(o.tecnico ? nm(o.tecnico) : "")}</td><td class="c">${Number(o.tempo) > 0 ? fatTempo(Number(o.tempo)) : "—"}</td><td class="r">${custo ? eur(custo) : "—"}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td colspan="5">Total do ano</td><td class="r">${eur(D.tot)}</td></tr></tfoot></table>` : `<p>Sem intervenções com custo neste ano.</p>`;
  const fotosHtml = fotos ? D.linhas.filter(l => (l.o.fotos || []).length && URLS[l.o.fotos[0]]).map(l => `<figure class="ra-f"><img src="${esc(URLS[l.o.fotos[0]])}" alt=""><figcaption>${fmtDate(l.o.concluida)} · ${esc(l.o.titulo || "")}</figcaption></figure>`).join("") : "";
  return `<div class="pr prh ra">${prhCab("Resumo do ano " + a, esc(cLabel(c)), esc(casoNormal(moradaCurta(c)) || ""))}
    <div class="prh-res"><div><b>${D.os.length}</b><span>Intervenções</span></div><div><b>${eur(D.tot)}</b><span>Custo total</span></div><div><b>${B.os.length ? eur(B.tot) : "—"}</b><span>Em ${a - 1}${pct ? " · " + pct : ""}</span></div></div>
    ${Object.keys(D.tipos).length ? `<div class="ra-tp">${Object.entries(D.tipos).sort((x, y) => y[1] - x[1]).map(([k, n]) => `<span>${esc(k)} <b>${n}</b></span>`).join("")}</div>` : ""}
    ${tabela}
    ${D.fora.length ? `<p class="ra-nota">Mais ${D.fora.length} intervenç${D.fora.length === 1 ? "ão" : "ões"} sem custo para o condomínio (empresas externas, como elevadores, ou acompanhamento).</p>` : ""}
    ${fotosHtml ? `<h2 class="prh-h ra-fh">Fotografias</h2><div class="ra-fs">${fotosHtml}</div>` : ""}
    <div class="ft">Impresso em ${fmtDate(today())} ${prMarca()}</div></div>`;
}
// botões da janela: lê o ano e as fotos aqui (val() não existe nos onclick, que correm fora do módulo)
const raImprimir = cid => printResumoAno(cid, +val("ra_ano") || +today().slice(0, 4), !!cid && !!(document.getElementById("ra_fotos") || {}).checked);
async function printResumoAno(cid, a, fotos){
  if(!VE_STOCK()) return;
  let ids = cid ? [cid] : [...new Set(Object.values(S.ots).filter(o => o.estado === "concluida" && (o.concluida || "").startsWith(a + "-")).map(o => condoOf(o)).filter(Boolean))].sort((x, y) => cLabel(S.condos[x] || {}).localeCompare(cLabel(S.condos[y] || {}), "pt", { numeric: true }));
  if(!ids.length){ toast("Não há ordens fechadas em " + a + "."); return; }
  if(fotos && cid){ const ps = raDados(cid, a).linhas.map(l => (l.o.fotos || [])[0]).filter(Boolean); if(ps.length){ toast("A preparar as fotografias…"); try{ await ensureUrls(ps); }catch(_){} } }
  // no iPhone, fechar a janela antes de imprimir faz um "voltar atrás" que cancela a impressão: fecha-se depois
  await printHtml(ids.map(id => raPagina(id, a, fotos && !!cid)).join("")); closeSheet();
}
/* ---------- Painel do mês (só o dono): números do trabalho da equipa ---------- */
let pnMes = "";
const pnGecond = o => (o.descricao || "").startsWith("Ocorrência Gecond");
function pnPasso(d){ let [y, m] = pnMes.split("-").map(Number); m += d; if(m < 1){ m = 12; y--; } if(m > 12){ m = 1; y++; } pnMes = y + "-" + pad(m); render(); }
function pnDados(ym){
  const [y, m] = ym.split("-").map(Number); const ini = ym + "-01", fim = iso(new Date(y, m, 0));
  const ots = Object.values(S.ots).filter(o => !isEntrega(o));
  const fech = ots.filter(o => o.estado === "concluida" && o.concluida && o.concluida >= ini && o.concluida <= fim);
  // tempo entre abrir e fechar: só as que nasceram na app (as do Gecond trazem datas antigas)
  const dias = fech.filter(o => !pnGecond(o) && o.criada).map(o => Math.max(0, diffDays(o.concluida, o.criada)));
  const semTempo = fech.filter(o => !isExt(o) && !o.jaTratada && o.semCusto !== true && !o.soMaterial && !smOt(o) && !(Number(o.tempo) > 0));
  const novas = ots.filter(o => o.criada && o.criada >= ini && o.criada <= fim);
  return { ini, fim, fech, med: dias.length ? dias.reduce((a, b) => a + b, 0) / dias.length : null, semTempo, novas };
}
function viewPainel(){
  if(!VE_STOCK()) return emptyBox("Sem acesso.");
  if(!pnMes) pnMes = today().slice(0, 7); fatCarregarHist();
  const [y, m] = pnMes.split("-").map(Number); const ant = (m === 1 ? (y - 1) + "-12" : y + "-" + pad(m - 1));
  const A = pnDados(pnMes), B = pnDados(ant); const t = today();
  const reg = (key, label, sub, items) => { TILES[key] = { label, sub, ids: items.map(o => o.id), extra: "" }; return `openTile('${key}')`; };
  const abertas = Object.values(S.ots).filter(o => ativa(o));
  const fat = (() => { try{ return fatDados(A.ini, A.fim).T.tot; }catch(_){ return null; } })();
  const dif = (a, b, inv) => b === null || b === undefined || a === null ? "" : (() => { const d = a - b; if(Math.abs(d) < 0.05) return `<small class="muted">igual ao mês anterior</small>`; const bom = inv ? d < 0 : d > 0; return `<small style="color:${bom ? "var(--green)" : "var(--red)"}">${d > 0 ? "▲" : "▼"} ${numTxt(Math.abs(Math.round(d * 10) / 10))} vs ${MESES_C[(m + 10) % 12].toLowerCase()}</small>`; })();
  const kpi = (n, l, sub, onc) => `<button class="pn-k" onclick="${onc || ""}"><b>${n}</b><span>${l}</span>${sub || ""}</button>`;
  const tecs = tecnicos().filter(x => x.papel === "tec" && x.ativo !== false);
  const linhas = tecs.map(x => {
    const ab = abertas.filter(o => o.tecnico === x.id); const velha = ab.filter(o => !pnGecond(o) && o.criada).map(o => diffDays(t, o.criada)).sort((a, b) => b - a)[0];
    const fe = A.fech.filter(o => o.tecnico === x.id), st = A.semTempo.filter(o => o.tecnico === x.id);
    return `<tr><td>${esc(x.nome)}</td><td class="lk" onclick="${reg("pn:ab:" + x.id, "Abertas · " + esc(x.nome), "", ab)}">${ab.length}</td><td>${velha !== undefined ? velha + " d" : "—"}</td><td class="lk" onclick="${reg("pn:fe:" + x.id, "Fechadas em " + MESES[m - 1] + " · " + esc(x.nome), "", fe)}">${fe.length}</td><td class="lk${st.length ? " rd" : ""}" onclick="${reg("pn:st:" + x.id, "Fechadas sem tempo · " + esc(x.nome), "valem 0 € na faturação", st)}">${st.length || ""}</td></tr>`; }).join("");
  const porPredio = {}; for(const o of A.novas){ const c = condoOf(o); if(c) (porPredio[c] = porPredio[c] || []).push(o); }
  const top = Object.entries(porPredio).sort((a, b) => b[1].length - a[1].length).slice(0, 10); const mx = Math.max(1, ...top.map(([, l]) => l.length));
  return `<div class="pnov fx pn"><h2>Painel do mês <span class="muted" style="font-size:12.5px;font-weight:500">só você vê</span></h2>
    <div class="fx-per"><div class="fx-step" style="margin-left:0"><button onclick="pnPasso(-1)" aria-label="Anterior">‹</button><b>${MESES[m - 1].charAt(0).toUpperCase() + MESES[m - 1].slice(1)} ${y}</b><button onclick="pnPasso(1)" aria-label="Seguinte">›</button></div></div>
    <div class="pn-ks">
      ${kpi(abertas.length, "Ordens abertas agora", "", reg("pn:ab", "Ordens abertas", "", abertas))}
      ${kpi(A.fech.length, "Fechadas no mês", dif(A.fech.length, B.fech.length), reg("pn:fe", "Fechadas em " + MESES[m - 1], "", A.fech))}
      ${kpi(A.med === null ? "—" : numTxt(Math.round(A.med * 10) / 10) + " d", "Tempo médio até fechar", dif(A.med, B.med, true))}
      ${kpi(A.semTempo.length, "Fechadas sem tempo", `<small class="muted">valem 0 € na faturação</small>`, reg("pn:st", "Fechadas sem tempo", "valem 0 € na faturação", A.semTempo))}
      ${kpi(A.novas.length, "Ocorrências novas", dif(A.novas.length, B.novas.length, true), reg("pn:nv", "Novas em " + MESES[m - 1], "", A.novas))}
      ${kpi(fat === null ? "—" : eur(fat), "Faturado no mês", "", "go('fat')")}
    </div>
    <h3>Por técnico</h3>
    <div class="fx-tab"><table><thead><tr><th></th><th>Abertas</th><th>Mais antiga</th><th>Fechadas</th><th>Sem tempo</th></tr></thead><tbody>${linhas || `<tr><td colspan="5">Sem técnicos.</td></tr>`}</tbody></table></div>
    <h3>Prédios com mais ocorrências novas</h3>
    <div class="panel">${top.map(([c, l]) => `<div class="srow pn-p" onclick="${reg("pn:pr:" + c, "Ocorrências em " + MESES[m - 1] + " · " + esc(cName(c)), "", l)}"><span>${esc(cName(c))}</span><span class="pn-b"><i style="width:${l.length / mx * 100}%"></i></span><b class="mono">${l.length}</b></div>`).join("") || '<div class="muted">Sem ocorrências novas neste mês.</div>'}</div>
    <div class="muted" style="font-size:12.5px;margin-top:12px">Toque num número para ver as ordens. O tempo até fechar conta só as ordens criadas na app (as importadas do Gecond trazem datas antigas). «Sem tempo»: ordens fechadas sem tempo registado, que não sejam externas, sem custo, já tratadas ou só material.</div></div>`;
}
/* ---------- Faturação por técnico (só para quem vê o Stock = o Daniel) ----------
   Até ao fim de 2026 os números vêm do Excel do Daniel (tabelas fat_hist e fat_hist_mes, só valor total por ocorrência).
   A partir de FAT_CORTE vêm das ordens fechadas na app, com horas e material à parte.
   Antes do corte, o botão "Ver cálculo da app" mostra o que a app calcula (para testar). */
const FAT_CORTE = "2027-01-01";
const MESES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const MESES_C = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
let fatModo = "mes", fatMes = "", fatAno = 0, fatTeste = false;
const fatHoje = () => { const t = today(); if(!fatMes) fatMes = t.slice(0, 7); if(!fatAno) fatAno = +t.slice(0, 4); };
function fatPeriodo(){
  fatHoje();
  if(fatModo === "ano"){ const a = fatAno; return [a + "-01-01", a + "-12-31", "Ano " + a]; }
  const [y, m] = fatMes.split("-").map(Number); const fim = iso(new Date(y, m, 0));
  return [fatMes + "-01", fim, MESES[m - 1].charAt(0).toUpperCase() + MESES[m - 1].slice(1) + " " + y];
}
function fatPasso(d){
  fatHoje();
  if(fatModo === "ano") fatAno += d;
  else { let [y, m] = fatMes.split("-").map(Number); m += d; if(m < 1){ m = 12; y--; } if(m > 12){ m = 1; y++; } fatMes = y + "-" + pad(m); }
  render();
}
// histórico do Excel
let FAT_HIST = { ok: false, erro: false, a: false, linhas: [], mes: {} };
async function fatCarregarHist(){
  if(FAT_HIST.a) return; FAT_HIST.a = true;
  try{
    // o Supabase devolve no máximo 1000 linhas por pedido: ler aos bocados
    const linhas = [];
    for(let i = 0; ; i += 1000){ const r = await sb.from("fat_hist").select("*").order("id").range(i, i + 999); if(r.error) throw r.error; linhas.push(...(r.data || [])); if(!r.data || r.data.length < 1000) break; }
    const l = { data: linhas }, m = await sb.from("fat_hist_mes").select("*");
    const mes = {}; for(const r of m.data || []) (mes[r.ano] = mes[r.ano] || {})[r.mes] = Number(r.total) || 0;
    FAT_HIST = { ok: true, a: true, linhas: (l.data || []).map(r => ({ ano: r.ano, mes: r.mes, tec: r.tecnico_id || "h:" + r.tecnico, predio: r.predio || "", v: Number(r.valor) || 0 })), mes };
  }catch(e){ console.warn("fat hist", e); FAT_HIST = { ok: false, erro: true, a: true, linhas: [], mes: {} }; }
  if(tab === "fat" || tab === "painel") render();
}
// volta a ler o Excel (ex.: depois de carregar o Excel final do mês), a folha de horas e as ordens, sem fechar a app
async function fatAtualizar(){
  const b = document.getElementById("fat_atu"); if(b){ b.disabled = true; b.textContent = "A atualizar…"; }
  FAT_HIST = { ok: false, erro: false, a: false, linhas: [], mes: {} }; FAT_FH = {}; FAT_FV = null; FAT_CORES = null;
  try{ await refreshQuiet(); await fatCarregarHist(); }catch(e){ console.warn("fat atualizar", e); }
  render(); toast(FAT_HIST.erro ? "Não foi possível atualizar. Tente de novo." : "Faturação atualizada.");
}
const fatNome = t => !t ? "Sem técnico" : t.startsWith("h:") ? t.slice(2) : (nm(t) || "—");
const fatIni = t => fatNome(t).split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join("").toUpperCase() || "—";
const FAT_COR = ["#e8892b","#2c6aa0","#2f7d4f","#7a4fb3","#c8412f","#0f8b8d","#d0458a","#5c6670"];
// uma cor fixa por técnico (pela ordem dos nomes), igual em todas as vistas
let FAT_CORES = null, FAT_CORES_N = -1;
const fatCor = t => {
  const n = FAT_HIST.linhas.length + Object.keys(S.equipa).length;
  if(!FAT_CORES || FAT_CORES_N !== n){ const tot = {}; for(const l of FAT_HIST.linhas) tot[l.tec] = (tot[l.tec] || 0) + l.v;
    const ks = [...new Set([...Object.keys(tot).sort((a, b) => tot[b] - tot[a]), ...Object.entries(S.equipa).filter(([, e]) => e.papel === "tec" && e.ativo !== false).map(([id]) => id).sort((a, b) => fatNome(a).localeCompare(fatNome(b)))])]; FAT_CORES = Object.fromEntries(ks.map((k, i) => [k, FAT_COR[i % FAT_COR.length]])); FAT_CORES_N = n; }
  return FAT_CORES[t] || "#8a9096"; };
// a fonte de um período: app (ordens) ou Excel
const fatFonte = (ini, fim) => ini >= FAT_CORTE ? "app" : (fim < FAT_CORTE && !fatTeste) ? "hist" : fim < FAT_CORTE ? "app" : "misto";
// ordens fechadas no período que contam para faturação (sem externas, sem custo, já tratadas)
function fatOrdens(ini, fim){
  return Object.values(S.ots).filter(o => o.estado === "concluida" && o.concluida && o.concluida >= ini && o.concluida <= fim && !isExt(o) && !o.jaTratada && o.semCusto !== true);
}
function fatSoma(os){
  const a = { n: 0, min: 0, mo: 0, mat: 0, nd: 0, desl: 0, ex: 0, tot: 0, so: 0 };
  // tot = o que se fatura de serviço (horas + deslocações + extras), como no Excel; o material fica à parte (mat)
  for(const o of os){ const v = valores(o); const sv = v.mo + v.desl + v.ex; if(sv > 0) a.n++; a.mo += v.mo; a.mat += v.mat; a.nd += v.nd; a.desl += v.desl; a.ex += v.ex; a.tot += sv; if(v.so) a.so++; else a.min += Number(o.tempo) || 0; }
  for(const k of ["mo", "mat", "desl", "ex", "tot"]) a[k] = r2(a[k]); return a;
}
const fatTempo = m => Math.floor(m / 60) + " h" + (m % 60 ? " " + pad(m % 60) : "");
const fatHorasFolha = t => { const e = S.equipa[t] || {}; return !!(e.folhaHoras || e.soRegistaMaterial); };
// horas da folha de horas (ex.: Jorge Meireles): faturado ao prédio à tarifa normal; recebe ao valor da declaração (folha_valor)
// minutos da folha por técnico e mês, guardados por ano (função fat_folha: o dono e os administrativos com acesso)
let FAT_FH = {}, FAT_FV = null;
async function fatCarregarFolhaAno(a){
  if(FAT_FH[a]) return; FAT_FH[a] = { ok: false, min: {} };
  const min = {}, soma = (t, m, v) => { v = Number(v) || 0; if(v) (min[t] = min[t] || Array(13).fill(0))[m] += v; };
  try{
    const r = await sb.rpc("fat_folha", { p_ini: a + "-01-01", p_fim: a + "-12-31" });
    if(!r.error) for(const x of r.data || []) soma(x.tecnico, +x.mes, x.minutos);
    else if(VE_STOCK()){ // sem a função na base de dados: o dono lê a folha diretamente
      const tecs = Object.entries(S.equipa).filter(([, e]) => e.folhaHoras).map(([id]) => id);
      const h = tecs.length ? await sb.from("horas").select("tecnico,dia,minutos").in("tecnico", tecs).gte("dia", a + "-01-01").lte("dia", a + "-12-31") : { data: [] };
      for(const x of h.data || []) soma(x.tecnico, +String(x.dia).slice(5, 7), x.minutos);
    }
    // o que o técnico recebe (folha_valor) só aparece ao dono
    if(VE_STOCK() && !FAT_FV){ const fv = await sb.from("folha_valor").select("user_id,valor"); FAT_FV = Object.fromEntries((fv.data || []).map(x => [x.user_id, Number(x.valor) || 0])); }
  }catch(e){ console.warn("fat folha", e); }
  FAT_FH[a] = { ok: true, min }; if(tab === "fat" || tab === "painel") render(); if(sheetRefresh) sheetRefresh();
}
const fatFolhaOk = a => !!(FAT_FH[a] && FAT_FH[a].ok);
// folha de um período (mês ou ano): { tec: { min, v (faturado à tarifa normal) [, vh, rec, dif só para o dono] } }
function fatFolha(ini, fim){
  const a = +ini.slice(0, 4); fatCarregarFolhaAno(a); if(!fatFolhaOk(a)) return {};
  const m0 = +ini.slice(5, 7), m1 = +fim.slice(0, 4) > a ? 12 : +fim.slice(5, 7), tar = Number(S.tarifas.hora) || 0, por = {};
  for(const [t, arr] of Object.entries(FAT_FH[a].min)){
    let min = 0; for(let m = m0; m <= m1; m++) min += arr[m] || 0; if(!min) continue;
    const x = por[t] = { min, v: r2(min / 60 * tar) };
    if(VE_STOCK()){ x.vh = (FAT_FV || {})[t] || 0; x.rec = r2(min / 60 * x.vh); x.dif = r2(x.v - x.rec); }
  }
  return por;
}
const fatFolhaTot = (ini, fim) => r2(Object.values(fatFolha(ini, fim)).reduce((s, f) => s + f.v, 0));
// dados de um período, por técnico: { app, rows: [[tec, s]], T }
function fatDados(ini, fim){
  if(fatFonte(ini, fim) === "hist"){
    const [a0, m0] = [+ini.slice(0, 4), +ini.slice(5, 7)], [a1, m1] = [+fim.slice(0, 4), +fim.slice(5, 7)];
    const dentro = l => { const k = l.ano * 100 + l.mes; return k >= a0 * 100 + m0 && k <= a1 * 100 + m1; };
    const por = {}; const T = { n: 0, tot: 0 };
    for(const l of FAT_HIST.linhas){ if(!dentro(l)) continue; const s = por[l.tec] = por[l.tec] || { n: 0, tot: 0 }; s.n++; s.tot += l.v; T.n++; T.tot += l.v; }
    // anos só com o total por mês (2023–2025)
    if(!T.n) for(let a = a0; a <= a1; a++) for(const [m, v] of Object.entries(FAT_HIST.mes[a] || {})){ const k = a * 100 + +m; if(k >= a0 * 100 + m0 && k <= a1 * 100 + m1) T.tot += v; }
    for(const s of [...Object.values(por), T]) s.tot = r2(s.tot);
    return { app: false, rows: Object.entries(por).sort((a, b) => b[1].tot - a[1].tot), T };
  }
  const os = fatOrdens(ini, fim);
  const FH = fatFolha(ini, fim);
  const por = {}; for(const o of os){ const t = o.tecnico || ""; (por[t] = por[t] || []).push(o); }
  for(const t of Object.keys(FH)) por[t] = por[t] || [];
  const comFolha = (t, s) => { const f = FH[t]; if(f){ s.fmin = f.min; s.fv = f.v; s.fvh = f.vh; s.frec = f.rec; s.fdif = f.dif; s.mo = r2(s.mo + f.v); s.min += f.min; s.tot = r2(s.tot + f.v); } return s; };
  const rows = Object.entries(por).map(([t, l]) => [t, comFolha(t, fatSoma(l))]).sort((a, b) => b[1].tot - a[1].tot);
  const T = fatSoma(os); for(const f of Object.values(FH)){ T.mo = r2(T.mo + f.v); T.min += f.min; T.tot = r2(T.tot + f.v); }
  return { app: true, rows, T };
}
// total de um mês (para comparar com o ano anterior): Excel até ao corte (linhas de 2026, totais de 2023–2025), app depois
function fatTotalMes(a, m){
  const ini = a + "-" + pad(m) + "-01";
  if(ini >= FAT_CORTE){ const fim = iso(new Date(a, m, 0)); return r2(fatSoma(fatOrdens(ini, fim)).tot + fatFolhaTot(ini, fim)); }
  if(FAT_HIST.mes[a] && FAT_HIST.mes[a][m] !== undefined) return FAT_HIST.mes[a][m];
  const l = FAT_HIST.linhas.filter(x => x.ano === a && x.mes === m); return l.length ? r2(l.reduce((s, x) => s + x.v, 0)) : null;
}
const fatPct = (a, b) => (a === null || b === null || !b) ? "" : (a >= b ? "▲ " : "▼ ") + Math.abs(Math.round((a / b - 1) * 100)) + "%";
// mês a mês de um ano: valor por técnico, total e ano anterior
function fatMeses(ano){
  const cel = {}; const totM = []; const antM = [];
  for(let m = 1; m <= 12; m++){
    const a = ano + "-" + pad(m) + "-01", b = iso(new Date(ano, m, 0));
    const d = fatDados(a, b);
    cel[m] = Object.fromEntries(d.rows.map(([t, s]) => [t, s.tot])); totM[m] = d.T.tot || (d.rows.length ? 0 : fatTotalMes(ano, m) || 0); antM[m] = fatTotalMes(ano - 1, m);
  }
  return { cel, totM, antM };
}
// impressão (A4): resumo, tabela por técnico e, no ano, o mês a mês
async function printFat(){
  if(!VE_FAT()) return;
  const [ini, fim, lbl] = fatPeriodo(); const D = fatDados(ini, fim); const ano = +ini.slice(0, 4);
  const fonteTxt = fatFonte(ini, fim) === "hist" ? "Números do Excel" : ini < FAT_CORTE ? "Cálculo da app (teste)" : "Ordens fechadas na app";
  const T = D.T; const media = T.n ? T.tot / T.n : 0;
  const n1 = v => v ? eur(v) : "—";
  const linhas = D.rows.map(([t, s]) => D.app
    ? `<tr><td>${esc(fatNome(t))}</td><td class="c">${s.n}</td><td class="c">${s.fmin || s.min ? fatTempo(s.min) : "—"}</td><td class="r">${n1(s.mo)}</td><td class="r">${n1(s.desl + s.ex)}</td><td class="r"><b>${eur(s.tot)}</b></td><td class="r">${n1(s.mat)}</td></tr>`
    : `<tr><td>${esc(fatNome(t))}</td><td class="c">${s.n}</td><td class="r">${eur(s.n ? s.tot / s.n : 0)}</td><td class="c">${T.tot ? Math.round(s.tot / T.tot * 100) : 0}%</td><td class="r"><b>${eur(s.tot)}</b></td></tr>`).join("");
  const cab = D.app ? `<th>Técnico</th><th class="c">Ocorr.</th><th class="c">Tempo</th><th class="r">Horas</th><th class="r">Desl. e extras</th><th class="r">Total faturado</th><th class="r">Material (à parte)</th>`
    : `<th>Técnico</th><th class="c">Ocorrências</th><th class="r">Média / ocorrência</th><th class="c">% do total</th><th class="r">Total faturado</th>`;
  const rodape = D.app ? `<td>Total</td><td class="c">${T.n}</td><td class="c">${fatTempo(T.min)}</td><td class="r">${eur(T.mo)}</td><td class="r">${eur(T.desl + T.ex)}</td><td class="r">${eur(T.tot)}</td><td class="r">${eur(T.mat)}</td>`
    : `<td>Total</td><td class="c">${T.n}</td><td class="r">${eur(media)}</td><td class="c">100%</td><td class="r">${eur(T.tot)}</td>`;
  const folha = D.app && VE_STOCK() ? D.rows.filter(([, s]) => s.fmin).map(([t, s]) => `<div class="prf-nota"><b>${esc(fatNome(t))}</b> (folha de horas, ${fatTempo(s.fmin)}): faturado ${eur(s.fv)} · recebe ${eur(s.frec)} · margem ${eur(s.fdif)}</div>`).join("") : "";
  let mesHtml = "";
  if(fatModo === "ano"){
    const tecs = D.rows.map(([t]) => t); const { cel, totM, antM } = fatMeses(ano);
    mesHtml = `<h2 class="prf-h">Mês a mês</h2><table class="prh-t prf-t"><thead><tr><th>Mês</th>${tecs.map(t => `<th class="r">${esc(fatNome(t).split(" ")[0])}</th>`).join("")}<th class="r">Total</th><th class="r">${ano - 1}</th><th class="c">Var.</th></tr></thead><tbody>
      ${Array.from({ length: 12 }, (_, i) => i + 1).map(m => `<tr><td>${MESES[m - 1].charAt(0).toUpperCase() + MESES[m - 1].slice(1)}</td>${tecs.map(t => `<td class="r">${cel[m][t] ? eur(cel[m][t]) : ""}</td>`).join("")}<td class="r"><b>${totM[m] ? eur(totM[m]) : ""}</b></td><td class="r">${antM[m] !== null ? eur(antM[m]) : ""}</td><td class="c">${totM[m] ? fatPct(totM[m], antM[m]) : ""}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Total</td>${tecs.map(t => `<td class="r">${eur(D.rows.find(r => r[0] === t)[1].tot)}</td>`).join("")}<td class="r">${eur(T.tot)}</td><td class="r">${eur(antM.slice(1).reduce((a, b) => a + (b || 0), 0))}</td><td></td></tr></tfoot></table>`;
  }
  await printHtml(`<div class="pr prh prf${fatModo === "ano" ? " deitado fit1" : ""}">${prhCab("Faturação por técnico", esc(lbl), fonteTxt + " · impresso a " + fmtDate(today()))}
    <div class="prh-res"><div><b>${eur(T.tot)}</b><span>Total faturado</span></div><div><b>${T.n}</b><span>Ocorrências</span></div><div><b>${eur(media)}</b><span>Média por ocorrência</span></div>${D.app ? `<div><b>${eur(T.mat)}</b><span>Material (à parte)</span></div>` : ""}</div>
    <table class="prh-t prf-t"><thead><tr>${cab}</tr></thead><tbody>${linhas || `<tr><td colspan="7" class="c">Sem faturação neste período.</td></tr>`}</tbody><tfoot><tr>${rodape}</tr></tfoot></table>
    ${folha}${mesHtml}</div>`);
}
function viewFat(){
  if(!VE_FAT()) return emptyBox("Sem acesso.");
  fatCarregarHist(); fatHoje();
  const [ini, fim, lbl] = fatPeriodo(); const fonte = fatFonte(ini, fim); const D = fatDados(ini, fim);
  const antesCorte = ini < FAT_CORTE;
  // comparação com o mesmo período do ano anterior
  const ano = +ini.slice(0, 4), m0 = +ini.slice(5, 7);
  const ateMes = fatModo === "ano" ? (ano === +today().slice(0, 4) ? +today().slice(5, 7) : 12) : m0;
  const meses = fatModo === "ano" ? Array.from({ length: ateMes }, (_, i) => i + 1) : [m0];
  const somaAno = a => { let s = 0, ok = false; for(const m of meses){ const v = fatTotalMes(a, m); if(v !== null){ s += v; ok = true; } } return ok ? r2(s) : null; };
  const antes = somaAno(ano - 1); const agora = D.T.tot;
  const pct = fatPct(agora, antes); const emCurso = today() >= ini && today() <= fim;
  const max = Math.max(1, ...D.rows.map(([, s]) => s.tot));
  // painel de cima
  const legApp = `<div class="fx-bar"><i style="width:${D.T.tot ? D.T.mo / D.T.tot * 100 : 0}%;background:var(--accent)"></i><i style="width:${D.T.tot ? (D.T.desl + D.T.ex) / D.T.tot * 100 : 0}%;background:#9aa3a8"></i></div>
    <div class="fx-leg"><div><span class="dot" style="background:var(--accent)"></span>Horas<b>${eur(D.T.mo)}</b></div><div><span class="dot" style="background:#9aa3a8"></span>Desl. e extras<b>${eur(D.T.desl + D.T.ex)}</b></div><div class="mat"><span class="dot" style="background:#5fa3e0"></span>Material (à parte)<b>${eur(D.T.mat)}</b></div></div>`;
  const legHist = `<div class="fx-bar">${D.rows.map(([t, s]) => `<i style="width:${D.T.tot ? s.tot / D.T.tot * 100 : 0}%;background:${fatCor(t)}"></i>`).join("")}</div>
    <div class="fx-leg">${D.rows.slice(0, 6).map(([t, s]) => `<div><span class="dot" style="background:${fatCor(t)}"></span>${esc(fatNome(t).split(" ")[0])}<b>${D.T.tot ? Math.round(s.tot / D.T.tot * 100) : 0}%</b></div>`).join("")}</div>`;
  const hero = `<div class="fx-hero"><div><div class="l">Total faturado · ${esc(lbl)}</div><div class="big">${eur(agora)}</div>
      <div class="sub">${D.T.n} ocorrências${D.T.n ? " · média " + eur(agora / D.T.n) : ""}${D.app && D.T.min ? " · " + fatTempo(D.T.min) : ""}</div>
      ${antes !== null ? `<div class="cmp ${agora >= antes ? "up" : "down"}">${pct} <span>vs ${eur(antes)} em ${fatModo === "ano" ? (ano - 1) + (ateMes < 12 ? " (jan–" + MESES_C[ateMes - 1].toLowerCase() + ")" : "") : MESES[m0 - 1] + " " + (ano - 1)}${emCurso ? " · " + (fatModo === "ano" ? "dezembro" : "mês") + " ainda a decorrer" : ""}</span></div>` : ""}</div>
    <div>${D.app ? legApp : legHist}</div></div>`;
  const card = ([t, s]) => {
    const folha = D.app && fatHorasFolha(t) && !s.mo && !s.fmin;
    const chips = D.app
      ? `<div class="fx-chips"><div class="co"><span>Horas</span><b>${folha ? "—" : eur(s.mo)}</b><small>${folha ? (fatFolhaOk(ano) ? "sem horas na folha" : "a ler a folha…") : fatTempo(s.min) + (s.fmin ? " · folha" : "")}</small></div><div class="cb"><span>Material · à parte</span><b>${eur(s.mat)}</b><small>${s.so ? s.so + " só material" : "não entra no total"}</small></div></div>
        ${s.fmin && VE_STOCK() ? `<div class="fx-mg"><span>Faturado <b>${eur(s.fv)}</b></span><span>Recebe <b>${eur(s.frec)}</b></span><span>Margem <b class="g">${eur(s.fdif)}</b></span></div>` : ""}
        ${s.nd || s.ex ? `<div class="fx-ex">+ ${[s.nd ? s.nd + " deslocaç" + (s.nd === 1 ? "ão" : "ões") + " " + eur(s.desl) : "", s.ex ? "extras " + eur(s.ex) : ""].filter(Boolean).join(" · ")}</div>` : ""}`
      : `<div class="fx-chips"><div class="co"><span>Ocorrências</span><b>${s.n}</b><small>${fatModo === "ano" ? (s.n / meses.length).toFixed(1).replace(".", ",") + " por mês" : "&nbsp;"}</small></div><div class="cb"><span>Média por ocorrência</span><b>${eur(s.n ? s.tot / s.n : 0)}</b><small>${D.T.tot ? Math.round(s.tot / D.T.tot * 100) : 0}% do total</small></div></div>`;
    return `<div class="fx-tc" onclick="openFatTec('${esc(t)}')"><div class="top"><div class="av" style="background:${fatCor(t)}">${esc(fatIni(t))}</div><div class="nm"><b>${esc(fatNome(t))}</b><span>${[s.n || !s.fmin ? s.n + " ocorrência" + (s.n === 1 ? "" : "s") : "", s.fmin ? "folha de horas" : ""].filter(Boolean).join(" · ")}</span></div><div class="tt">${eur(s.tot)}</div></div>
      <div class="fx-tbar">${D.app ? `<i style="width:${s.mo / max * 100}%;background:var(--accent)"></i><i style="width:${(s.desl + s.ex) / max * 100}%;background:#9aa3a8"></i>` : `<i style="width:${s.tot / max * 100}%;background:${fatCor(t)}"></i>`}</div>${chips}</div>`; };
  // vista ano: mês a mês (gráfico + tabela como a Overview do Excel)
  let anoHtml = "";
  if(fatModo === "ano"){
    const tecs = D.rows.map(([t]) => t); const { cel, totM, antM } = fatMeses(ano);
    const mx = Math.max(1, ...totM.slice(1), ...antM.slice(1).map(x => x || 0));
    const comDados = totM.slice(1).filter(x => x > 0);
    anoHtml = `<h3>Mês a mês <span class="muted" style="text-transform:none;letter-spacing:0">· barra cinzenta = ${ano - 1}</span></h3>
      <div class="fx-graf">${Array.from({ length: 12 }, (_, i) => i + 1).map(m => `<div class="c" onclick="fatModo='mes';fatMes='${ano}-${pad(m)}';render()"><div class="b"><i class="ant" style="height:${(antM[m] || 0) / mx * 100}%"></i><i class="cur" style="height:${totM[m] / mx * 100}%">${tecs.map(t => `<s style="flex:${cel[m][t] || 0};background:${fatCor(t)}"></s>`).join("") || (totM[m] ? '<s style="flex:1;background:var(--accent)"></s>' : "")}</i></div><span>${MESES_C[m - 1]}</span></div>`).join("")}</div>
      <div class="fx-tab"><table><thead><tr><th></th>${tecs.map(t => `<th><span class="dot" style="background:${fatCor(t)}"></span>${esc(fatNome(t).split(" ")[0])}</th>`).join("")}<th>Total</th><th>${ano - 1}</th><th>Var.</th></tr></thead><tbody>
      ${Array.from({ length: 12 }, (_, i) => i + 1).map(m => `<tr><td>${MESES_C[m - 1]}</td>${tecs.map(t => `<td>${cel[m][t] ? eur(cel[m][t]) : ""}</td>`).join("")}<td><b>${totM[m] ? eur(totM[m]) : ""}</b></td><td class="mu">${antM[m] !== null ? eur(antM[m]) : ""}</td><td class="${totM[m] >= (antM[m] || 0) ? "up" : "down"}">${totM[m] ? fatPct(totM[m], antM[m]) : ""}</td></tr>`).join("")}
      </tbody><tfoot><tr><td>Total</td>${tecs.map(t => `<td>${eur(D.rows.find(r => r[0] === t)[1].tot)}</td>`).join("")}<td><b>${eur(D.T.tot)}</b></td><td class="mu">${antes !== null ? eur(antes) : ""}</td><td>${pct}</td></tr>
      <tr><td>Média</td>${tecs.map(t => { const v = Object.values(cel).map(c => c[t] || 0).filter(Boolean); return `<td>${v.length ? eur(v.reduce((a, b) => a + b, 0) / v.length) : ""}</td>`; }).join("")}<td><b>${comDados.length ? eur(comDados.reduce((a, b) => a + b, 0) / comDados.length) : ""}</b></td><td></td><td></td></tr></tfoot></table></div>`;
  }
  const aviso = !FAT_HIST.ok && fonte === "hist" ? `<div class="note">${FAT_HIST.erro ? "Não foi possível ler o histórico do Excel." : "A ler o histórico do Excel…"}</div>`
    : antesCorte ? `<div class="fx-src"><span>${fonte === "hist" ? "📊 Números do Excel (só o total de cada ocorrência)." : "🧪 Teste: números calculados pela app a partir das ordens. Contam a sério a partir de janeiro de 2027."}</span><button class="btn sm" onclick="fatTeste=!fatTeste;render()">${fatTeste ? "Ver o Excel" : "Ver cálculo da app"}</button></div>` : "";
  return `<div class="pnov fx"><h2>Faturação</h2>
    <div class="fx-per"><div class="seg2">${[["mes","Mês"],["ano","Ano"]].map(([k, l]) => `<button class="${fatModo === k ? "on" : ""}" onclick="fatModo='${k}';render()">${l}</button>`).join("")}</div>
      <div class="fx-step"><button onclick="fatPasso(-1)" aria-label="Anterior">‹</button><b>${esc(lbl)}</b><button onclick="fatPasso(1)" aria-label="Seguinte">›</button></div>
      <button class="btn sm fx-print" id="fat_atu" onclick="fatAtualizar()">↻ Atualizar</button><button class="btn sm fx-print" onclick="printFat()"><i class=ico-print></i>Imprimir</button></div>
    ${aviso}${hero}
    ${D.rows.length ? `<div class="fx-grid">${D.rows.map(card).join("")}</div>` : `<div class="list">${emptyBox("Sem faturação neste período.")}</div>`}
    ${anoHtml}
    <div class="muted" style="font-size:12.5px;margin-top:12px">${antesCorte && fonte === "hist" ? "Até dezembro de 2026 os números vêm do Excel. " : ""}Na app contam as ordens fechadas no período: o total faturado é horas + deslocações + extras, como no Excel; o material aparece à parte e não entra no total (sem externas, sem custo e já tratadas). ${VE_STOCK() ? "Quem tem folha de horas (Jorge Meireles) conta as horas da folha à tarifa normal, com o que recebe e a margem. Pode partilhar este separador com um administrativo em Equipa → pessoa → Acesso." : ""}</div></div>`;
}
function openFatTec(t){
  if(!VE_FAT()) return;
  const [ini, fim, lbl] = fatPeriodo();
  if(fatFonte(ini, fim) === "hist"){
    const [a0, m0, a1, m1] = [+ini.slice(0, 4), +ini.slice(5, 7), +fim.slice(0, 4), +fim.slice(5, 7)];
    const L = FAT_HIST.linhas.filter(l => l.tec === t && l.ano * 100 + l.mes >= a0 * 100 + m0 && l.ano * 100 + l.mes <= a1 * 100 + m1);
    const por = {}; for(const l of L){ const p = por[l.predio] = por[l.predio] || { n: 0, v: 0 }; p.n++; p.v += l.v; }
    const tot = L.reduce((s, l) => s + l.v, 0);
    openSheet("Faturação — " + esc(fatNome(t)), `<div class="muted" style="margin-bottom:10px">${esc(lbl)} · números do Excel</div>
      <div class="stats"><div class="stat"><b>${eur(tot)}</b><span>Total</span></div><div class="stat"><b>${L.length}</b><span>Ocorrências</span></div><div class="stat"><b>${eur(L.length ? tot / L.length : 0)}</b><span>Média por ocorrência</span></div><div class="stat"><b>${Object.keys(por).length}</b><span>Prédios</span></div></div>
      <h3>Por prédio</h3><div class="panel">${Object.entries(por).sort((a, b) => b[1].v - a[1].v).map(([p, x]) => `<div class="srow"><span>${esc(p)} <small class="muted">· ${x.n}×</small></span><span class="mono">${eur(x.v)}</span></div>`).join("") || '<div class="muted">Sem linhas.</div>'}</div>
      <div class="actions"><span class="sp"></span><button class="btn" onclick="closeSheet()">Fechar</button></div>`);
    return;
  }
  const os = fatOrdens(ini, fim).filter(o => (o.tecnico || "") === t).sort((a, b) => b.concluida.localeCompare(a.concluida));
  const s = fatSoma(os); const f = fatFolha(ini, fim)[t] || null;
  if(f){ s.mo = r2(s.mo + f.v); s.min += f.min; s.tot = r2(s.tot + f.v); }
  const folha = fatHorasFolha(t) && !s.mo && !f;
  openSheet("Faturação — " + esc(fatNome(t)), `
    <div class="muted" style="margin-bottom:10px">${esc(lbl)} · ${fmtDate(ini)} a ${fmtDate(fim)}</div>
    <div class="stats">
      <div class="stat"><b>${folha ? "—" : eur(s.mo)}</b><span>Horas · ${folha ? "na folha" : fatTempo(s.min)}</span></div>
      <div class="stat"><b>${eur(s.desl + s.ex)}</b><span>Deslocações e extras</span></div>
      <div class="stat"><b>${eur(s.tot)}</b><span>Total faturado · ${s.n} ordens</span></div>
      <div class="stat"><b>${eur(s.mat)}</b><span>Material (à parte)</span></div>
    </div>
    ${f ? `<h3>Folha de horas</h3><div class="panel">${VE_STOCK() ? `<div class="srow" style="cursor:pointer" onclick="closeSheet();abrirFolha('${esc(t)}')"><span>${fatTempo(f.min)} na folha</span><span class="muted">abrir ›</span></div>` : `<div class="srow"><span>${fatTempo(f.min)} na folha</span></div>`}
      <div class="srow"><span>Faturado ao prédio <small class="muted">(${eur(S.tarifas.hora)}/h)</small></span><span class="mono">${eur(f.v)}</span></div>
      ${VE_STOCK() ? `<div class="srow"><span>Ele recebe <small class="muted">(${eur(f.vh)}/h)</small></span><span class="mono">${eur(f.rec)}</span></div>
      <div class="srow"><b>Diferença</b><b class="mono" style="${f.dif < 0 ? "color:var(--red)" : ""}">${eur(f.dif)}</b></div>` : ""}</div>` : ""}
    <h3>Ordens</h3><div class="panel">${os.map(o => { const v = valores(o); return `<div class="srow fat-o" style="cursor:pointer" onclick="closeSheet();openOt('${o.id}')"><span><b class="mono">${esc(numOt(o))}</b> ${fmtDate(o.concluida).slice(0, 5)} · ${esc(cName(condoOf(o)))}<br><small class="muted">${esc(o.titulo || "")}</small></span><span class="mono fat-v"><span>${v.so ? "só material" : "Horas " + eur(v.mo)}</span><span>Mat. ${eur(v.mat)}</span>${v.desl + v.ex ? `<span class="muted">+ ${eur(v.desl + v.ex)}</span>` : ""}</span></div>`; }).join("") || '<div class="muted">Sem ordens neste período.</div>'}</div>
    <div class="actions"><span class="sp"></span><button class="btn" onclick="closeSheet()">Fechar</button></div>`);
}
/* ---------- serviços pré-definidos (toca e o texto vai para as notas) ---------- */
const SERVICOS = [
  ["Iluminação", ["Reparação ou substituição de sensor de movimento / temporizador", "Reparação ou substituição de interruptor", "Verificação de iluminação de emergência"]],
  ["Campainhas e porta de entrada", ["Reparação de campainha / intercomunicador / videoporteiro", "Ajuste ou substituição de botoneira", "Reparação do trinco elétrico (a porta não abre)", "Afinação de mola / fecho da porta de entrada", "Substituição de fechadura ou canhão"]],
  ["Portões e garagem", ["Reparação ou afinação de portão de garagem", "Programação de comandos", "Verificação do motor e dos fins de curso", "Lubrificação de calhas e dobradiças"]],
  ["Infiltrações e águas", ["Verificação de infiltração", "Limpeza de caleiros", "Desentupimento de ralos", "Desentupimento de tubos de queda", "Aplicação de silicone / veda-juntas em janelas ou terraços", "Verificação da cobertura / telhado"]],
  ["Eletricidade", ["Verificação do quadro elétrico das zonas comuns", "Rearme de disjuntor / diferencial", "Substituição de tomada"]],
  ["Limpeza e conservação", ["Aplicação de placas (animais, estacionamento) e quadros acrílicos", "Colocação de pinos ou sinalização no estacionamento", "Limpeza de garagem / arrumos comuns"]],
  ["Visitas", ["Acompanhamento de empresa externa", "Visita para orçamento / avaliação"]],
  ["Ventilação e exaustão", ["Substituição de rolamentos do motor de exaustão", "Verificação do motor de exaustão / ventilador", "Substituição de correia do ventilador", "Limpeza de grelhas e condutas de ventilação"]],
];
const svcTabSel = {};
function svcTab(btn, i){ const w = btn.closest(".svcpick2"); svcTabSel[w.dataset.alvo] = i; w.querySelectorAll(".sptabs button").forEach(b => b.classList.toggle("on", b === btn)); w.querySelectorAll(".splist").forEach(l => l.style.display = l.dataset.i == i ? "" : "none"); }
function poeServico(alvo, btn){
  const ta = document.getElementById(alvo); if(!ta) return; const t = (btn.querySelector(".t") || btn).textContent.trim();
  const linhas = ta.value.split("\n"); if(linhas.some(l => l.replace(/^[•\-]\s*/, "").trim() === t)){ toast("Já está nas notas."); return; }
  ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, "") + "\n" : "") + "• " + t;
  ta.dispatchEvent(new Event("input")); btn.classList.add("on");
}
function onNotes(id, v){ clearTimeout(notesTimer); notesTimer = setTimeout(() => { if(S.ots[id] && S.ots[id].notas !== v) updOt(id, {notas: v}, true); }, 900); }
function setExtra(id, k){ updOt(id, { extra: k }); toast(k ? exNome(k) + " registada." : "Sem manutenção extra."); }
function saveClose(id){
  const o = S.ots[id]; if(!o){ closeSheet(); return; }
  clearTimeout(notesTimer);
  const patch = {};
  const tn = document.getElementById("t_notas"); if(tn && tn.value !== (o.notas || "")) patch.notas = tn.value;
  { const t = tn && twTitulo(o, tn.value, o.dias); if(t) patch.titulo = t; }
  if(document.getElementById("t_h")){ const t = (parseInt(val("t_h"))||0)*60 + (parseInt(val("t_m"))||0); if(t !== (o.tempo||0)) patch.tempo = t; }
  if(isExt(o)){
    const sel = val("x_emp"); const emp = sel === "__outra" ? val("x_emp2") : sel;
    if(document.getElementById("x_emp") && emp !== (o.empresa || "")) patch.empresa = emp;
    const ct = val("x_cont"); if(document.getElementById("x_cont") && ct !== (o.contactada || "")) patch.contactada = ct;
    const rf = val("x_ref"); if(document.getElementById("x_ref") && rf !== (o.refExterna || "")) patch.refExterna = rf;
    if((patch.contactada || o.contactada) && o.estado === "aberta") patch.estado = "curso";
  }
  const pend = pendingPart(); if(pend && o.estado !== "concluida"){ patch.pecas = [...(o.pecas||[]), pend]; clearPart(); }
  if(Object.keys(patch).length) updOt(id, patch, true);
  closeSheet();
  toast(o.estado === "concluida" ? "Guardado." : "Guardado — a ordem continua por fechar.");
}
function diasRows(lista, onch, semData, comX){
  const x_ = onch.replace(/"/g, "&quot;");
  return lista.map(x => `<div class="drow" data-onch="${x_}"${x.sa ? ' data-sa="1"' : ""}>
    <div class="dl1">${semData ? "" : `<input type="date" class="dd" value="${esc(x.d || today())}" onchange="${onch}">`}<input type="number" min="0" class="dh" value="${Math.floor((x.m || 0) / 60)}" onchange="limparHoras(this);${onch}"><span class="dlab">h</span><input type="number" min="0" max="59" step="5" class="dm" value="${(x.m || 0) % 60}" onchange="limparHoras(this);${onch}"><span class="dlab">min</span>${!semData && (comX || lista.length > 1) ? `<button type="button" class="btn sm" onclick="tirarDia(this)" aria-label="Tirar dia">✕</button>` : ""}</div>
    <div class="dl2"><span class="dlab">ou das</span><input type="time" required class="di" value="${esc(x.i || "")}" onchange="horaDia(this)"><span class="dlab">às</span><input type="time" required class="df" value="${esc(x.f || "")}" onchange="horaDia(this)"></div><div class="dalm">${almTxt(x)}</div><div class="dl3"><input class="dn" maxlength="200" placeholder="O que fez neste dia" value="${esc(x.n || "")}" onchange="${onch}"></div></div>`).join("");
}
// Hora de almoço: só se desconta 1 h quando um único período apanha todo o intervalo das 12h00 às 14h00
// (almoçou algures lá dentro, à hora que for). Quem parte o dia em dois períodos (ex.: 9–13 e 14–18) não tem desconto.
// Em cada linha pode-se dizer "não almoçou" (fica guardado como sa = sem almoço).
const ALM_INI = 12 * 60, ALM_FIM = 14 * 60, ALM_MIN = 60;
const minsHora = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const apanhaAlmoco = (i, f) => { if(!i || !f) return false; const a = minsHora(i); let b = minsHora(f); if(b < a) b += 1440; return a <= ALM_INI && b >= ALM_FIM && b - a > ALM_MIN; };
const almHtml = (i, f, sa) => !apanhaAlmoco(i, f) ? "" : sa
  ? `Sem desconto de almoço · <a href="#" onclick="event.preventDefault();togAlmoco(this)">descontar 1 h de almoço</a>`
  : `1 h de almoço descontada · <a href="#" onclick="event.preventDefault();togAlmoco(this)">não almoçou</a>`;
const almTxt = x => almHtml(x.i, x.f, x.sa);
// Das X às Y → calcula as horas e minutos dessa linha
function horaDia(el){
  const r = el.closest(".drow"); const a = r.querySelector(".di").value, b = r.querySelector(".df").value;
  let nota = "";
  if(a && b){ const [h1, m1] = a.split(":").map(Number), [h2, m2] = b.split(":").map(Number); const ini = h1 * 60 + m1; let fim = h2 * 60 + m2; if(fim < ini) fim += 24 * 60;
    let t = fim - ini; const sa = r.dataset.sa === "1";
    if(apanhaAlmoco(a, b) && !sa) t -= ALM_MIN;
    nota = t ? almHtml(a, b, sa) : "As duas horas são iguais: dá 0 minutos.";
    r.querySelector(".dh").value = Math.floor(t / 60); r.querySelector(".dm").value = t % 60; }
  let n = r.querySelector(".dalm"); if(!n){ n = document.createElement("div"); n.className = "dalm"; r.appendChild(n); } n.innerHTML = nota;
  correrOnch(r);
}
function togAlmoco(a){ const r = a.closest(".drow"); r.dataset.sa = r.dataset.sa === "1" ? "" : "1"; horaDia(r.querySelector(".df")); }
function limparHoras(el){ const r = el.closest(".drow"); r.querySelector(".di").value = ""; r.querySelector(".df").value = ""; const n = r.querySelector(".dalm"); if(n) n.textContent = ""; }
function tirarDia(btn){ const r = btn.closest(".drow"); const box = r.parentNode; const f = r.dataset.onch; r.remove(); if(box.querySelectorAll(".drow").length === 1){ const b = box.querySelector(".drow button"); if(b) b.remove(); } if(f) (new Function(f.replace(/&quot;/g, '"')))(); }
function correrOnch(r){ const f = r.dataset.onch; if(f) (new Function(f.replace(/&quot;/g, '"')))(); }
function lerDias(elId){ const el = document.getElementById(elId); if(!el) return [];
  return [...el.querySelectorAll(".drow")].map(r => { const o = { d: (r.querySelector(".dd") || {}).value || "", m: (parseInt(r.querySelector(".dh").value) || 0) * 60 + (parseInt(r.querySelector(".dm").value) || 0) };
    const a = r.querySelector(".di").value, b = r.querySelector(".df").value; if(a && b){ o.i = a; o.f = b; if(r.dataset.sa === "1" && apanhaAlmoco(a, b)) o.sa = true; } const n = r.querySelector(".dn"); if(n && n.value.trim()) o.n = n.value.trim(); return o; }); }
// a nota de cada dia só aparece quando há mais de um dia diferente
function diasMulti(box){ if(!box) return; const ds = new Set([...box.querySelectorAll(".drow .dd")].map(i => i.value)); box.classList.toggle("multi", ds.size > 1); }
document.addEventListener("change", e => { const b = e.target.closest && e.target.closest(".drow"); if(b) diasMulti(b.parentNode); }, true);
new MutationObserver(() => document.querySelectorAll("#t_dias, #tw_dias").forEach(diasMulti)).observe(document.documentElement, { childList: true, subtree: true });
function maisDia(elId, mesmo){
  const el = document.getElementById(elId); if(!el) return; const rows = el.querySelectorAll(".drow"); const ult = rows.length ? (rows[rows.length - 1].querySelector(".dd") || {}).value : "";
  let nd = today(); if(mesmo && ult) nd = ult; else if(ult && ult >= today()){ const t = new Date(ult + "T12:00:00"); t.setDate(t.getDate() + 1); nd = iso(t); }
  const onch = rows.length ? (rows[0].dataset.onch || "").replace(/&quot;/g, '"') : "";
  el.insertAdjacentHTML("beforeend", diasRows([{ d: nd, m: 0 }], onch, false, true));
  if(rows.length === 1 && !rows[0].querySelector("button")) rows[0].querySelector(".dl1").insertAdjacentHTML("beforeend", `<button type="button" class="btn sm" onclick="tirarDia(this)" aria-label="Tirar dia">✕</button>`);
  if(onch) (new Function(onch))();
  const novo = el.querySelector(".drow:last-child .di"); if(novo) novo.focus();
}
// rascunho das linhas de dias que ainda não têm horas (para não desaparecerem quando o ecrã se redesenha)
let DIAS_RASC = {};
const normDias = a => JSON.stringify((a || []).map(x => [x.d || "", Number(x.m) || 0, x.i || "", x.f || "", !!x.sa, x.n || ""]));
function diasParaMostrar(o, id){
  const base = o.dias && o.dias.length ? o.dias : [{ d: o.concluida || today(), m: Number(o.tempo) || 0 }];   // por fechar: o dia de hoje (não a data prevista)
  const r = DIAS_RASC[id]; if(!r) return base;
  const guardados = o.dias && o.dias.length ? o.dias : null;
  const cheios = r.filter(x => x.m > 0);
  const bate = guardados ? normDias(cheios) === normDias(guardados) : cheios.reduce((a, x) => a + x.m, 0) === (Number(o.tempo) || 0);
  return bate ? r : base;
}
function onTempo(id){
  const o = S.ots[id]; if(!o) return;
  const dias = lerDias("t_dias"); DIAS_RASC[id] = dias; const t = dias.reduce((a, x) => a + x.m, 0);
  const patch = {};
  if(o.tempo !== t) patch.tempo = t;
  if(S.diasCol){ const limpos = dias.filter(x => x.m > 0); const novo = limpos.length > 1 || limpos.some(x => x.i) ? limpos : [];
    if(normDias(o.dias) !== normDias(novo)) patch.dias = novo;
    const nd = new Set(limpos.map(x => x.d || "")).size; if(nd > 1 && nDesloc(o) < nd) patch.deslocacoes = nd; }
  if(Object.keys(patch).length) updOt(id, patch, true);
}

/* ---------- Comecei / Pausa / Terminei e tempos rápidos (ficha da ordem) ----------
   "Comecei" guarda neste telemóvel a hora de início; "Pausa"/"Retomar" guardam as paragens (ex.: almoço);
   "Terminei" põe "das … às …" na linha do dia e grava. Sem pausas fica uma linha (com o desconto de almoço de sempre);
   com pausas fica uma linha por período trabalhado, e o almoço já não se desconta outra vez (a pausa é o almoço). */
const ccKey = id => "cc:" + ME + ":" + id;
function ccLer(id){ const c = lsGet(ccKey(id)); if(c && c.d !== today()){ try{ localStorage.removeItem(ccKey(id)); }catch(_){} return null; } return c; }
const ccPausas = c => (c && c.p) || [];
const ccPausado = c => { const p = ccPausas(c); return p.length > 0 && !p[p.length - 1].f; };
// períodos trabalhados: do início à 1.ª pausa, entre pausas, e da última retoma ao fim
function ccPeriodos(c, fim){ const r = []; let ini = c.i; for(const p of ccPausas(c)){ if(minEntre(ini, p.i) >= 1) r.push([ini, p.i]); ini = p.f || fim; } if(minEntre(ini, fim) >= 1) r.push([ini, fim]); return r; }
function ccHtml(id){
  const c = ccLer(id); const ps = ccPausas(c).filter(p => p.f);
  const pTxt = ps.length ? ` Pausa${ps.length > 1 ? "s" : ""}: ${ps.map(p => esc(p.i) + "–" + esc(p.f)).join(", ")}.` : "";
  if(c && c.f) return `<div class="cc"><button type="button" class="btn ok" disabled>✓ Comecei ${esc(c.i)}</button><button type="button" class="btn ok" disabled>✓ Terminei ${esc(c.f)}</button></div><div class="cc-t">Ficou <b>${ccPeriodos(c, c.f).map(x => "das " + esc(x[0]) + " às " + esc(x[1])).join(" e ")}</b>. Pode corrigir em baixo.</div>`;
  if(c && ccPausado(c)) return `<div class="cc"><button type="button" class="btn pri" onclick="ccRetomar('${id}')">▶ Retomar</button><button type="button" class="btn" onclick="ccTerminei('${id}')">■ Terminei</button></div><div class="cc-t cc-pausa">⏸ <b>Em pausa desde as ${esc(ccPausas(c).slice(-1)[0].i)}.</b> O tempo não está a contar. Carregue em <b>Retomar</b> quando voltar.</div>`;
  if(c) return `<div class="cc"><button type="button" class="btn ok" onclick="ccComecei('${id}')">✓ ${esc(c.i)}</button><button type="button" class="btn" onclick="ccPausa('${id}')">⏸ Pausa</button><button type="button" class="btn pri" onclick="ccTerminei('${id}')">■ Terminei</button></div><div class="cc-t">Começou às <b>${esc(c.i)}</b>.${pTxt} Para almoçar carregue em <b>Pausa</b>; no fim, em <b>Terminei</b>.</div>`;
  return `<div class="cc"><button type="button" class="btn pri" onclick="ccComecei('${id}')">▶ Comecei</button><button type="button" class="btn" disabled>■ Terminei</button></div><div class="cc-t">Carregue em <b>Comecei</b> quando começar e em <b>Terminei</b> no fim: a app põe as horas sozinha.</div>`;
}
function ccRedesenhar(id){ const b = document.getElementById("cc_box"); if(b) b.innerHTML = ccHtml(id); }
function ccComecei(id){
  const c = ccLer(id);
  if(c && !c.f){ toast("Já tinha começado às " + c.i + "."); return; }
  lsSet(ccKey(id), { d: today(), i: horaAgora() });
  const o = S.ots[id]; if(o && o.estado === "aberta") updOt(id, { estado: "curso" }, true);
  ccRedesenhar(id); toast("Começou às " + horaAgora() + ".");
}
function ccPausa(id){
  const c = ccLer(id); if(!c || c.f || ccPausado(c)){ ccRedesenhar(id); return; }
  const h = horaAgora(); lsSet(ccKey(id), { ...c, p: [...ccPausas(c), { i: h }] });
  ccRedesenhar(id); toast("Em pausa desde as " + h + ". Carregue em Retomar quando voltar.");
}
function ccRetomar(id){
  const c = ccLer(id); if(!c || !ccPausado(c)){ ccRedesenhar(id); return; }
  const h = horaAgora(); const p = ccPausas(c).slice(); p[p.length - 1] = { ...p[p.length - 1], f: h };
  lsSet(ccKey(id), { ...c, p }); ccRedesenhar(id); toast("Retomou às " + h + ".");
}
function ccTerminei(id){
  let c = ccLer(id); if(!c){ ccRedesenhar(id); return; }
  const f = horaAgora();
  if(ccPausado(c)){ const p = ccPausas(c).slice(); p[p.length - 1] = { ...p[p.length - 1], f }; c = { ...c, p }; }   // terminou sem retomar: a pausa acaba no fim
  const per = ccPeriodos(c, f);
  if(!per.length){ toast("Ainda não passou nenhum minuto a trabalhar."); return; }
  const box = document.getElementById("t_dias"); if(!box) return;
  const vazia = () => [...box.querySelectorAll(".drow")].find(x => { const dd = x.querySelector(".dd"); return (!dd || dd.value === c.d) && !x.querySelector(".di").value && !(parseInt(x.querySelector(".dh").value) || 0) && !(parseInt(x.querySelector(".dm").value) || 0); });
  const comPausa = ccPausas(c).length > 0;
  for(const [a, b] of per){
    let r = vazia();
    if(!r){ maisDia("t_dias", true); r = box.querySelector(".drow:last-child"); const dd = r.querySelector(".dd"); if(dd) dd.value = c.d; }
    if(comPausa) r.dataset.sa = "1";   // com pausas o almoço já está tirado: não se desconta outra vez
    r.querySelector(".di").value = a; r.querySelector(".df").value = b; horaDia(r.querySelector(".df"));
  }
  if(document.activeElement && box.contains(document.activeElement)) document.activeElement.blur();   // não abrir o teclado na linha nova
  lsSet(ccKey(id), { ...c, f }); ccRedesenhar(id);
  ccFim(id, per);
}
/* Depois do Terminei: pergunta logo se o trabalho ficou acabado (concluir) ou se se volta depois; antes só parava o tempo e parecia que nada acontecia */
function ccFim(id, per){
  const o = S.ots[id]; if(!o) return; ccFimFechar();
  const min = per.reduce((a, x) => a + minEntre(x[0], x[1]), 0); const n = (o.pecas || []).length; const tn = document.getElementById("t_notas");
  const e = document.createElement("div"); e.id = "cc_fim"; e.className = "ccf"; e.setAttribute("role", "dialog"); e.setAttribute("aria-modal", "true");
  e.innerHTML = `<div class="ccf-c"><div class="ccf-t"><i class=ico-check></i><div><b>Tempo registado: ${fmtTempo(min)}</b><small>${per.map(x => "das " + esc(x[0]) + " às " + esc(x[1])).join(" e ")}</small></div></div>
    <h3>O trabalho ficou acabado?</h3>
    ${tn ? `<label class="f"><span>O que foi feito</span><textarea id="ccf_n" rows="3" placeholder="Ex.: substituída a lâmpada do hall">${esc(tn.value)}</textarea></label><div class="ccf-e" id="ccf_e" style="display:none">Escreva o que foi feito antes de concluir.</div>` : ""}
    <button type="button" class="ccf-m" onclick="ccFimMat()"><span>Material: <b>${n ? n + (n === 1 ? " registado" : " registados") : "nenhum"}</b></span><span class="lk">Acrescentar</span></button>
    <button type="button" class="btn pri" onclick="ccFimSim('${id}')"><i class=ico-check></i>Sim, concluir a ordem</button>
    <button type="button" class="btn" onclick="ccFimNao('${id}')">Não, volto depois</button>
    <button type="button" class="linkbtn" onclick="ccFimFechar()">Voltar à ordem</button></div>`;
  document.body.appendChild(e);
  const t = e.querySelector("#ccf_n"); if(t) t.addEventListener("input", () => { t.classList.remove("falta"); document.getElementById("ccf_e").style.display = "none"; ccFimNotas(); });
}
function ccFimFechar(){ const e = document.getElementById("cc_fim"); if(e) e.remove(); }
// o que se escreve aqui vai para "O que foi feito" da ordem
function ccFimNotas(){ const t = document.getElementById("ccf_n"), n = document.getElementById("t_notas"); if(t && n && n.value !== t.value){ n.value = t.value; n.dispatchEvent(new Event("input", { bubbles: true })); } }
function ccFimMat(){ ccFimNotas(); ccFimFechar(); const d = document.querySelector("#sheet details.osec[ontoggle*=\"'mat'\"]"); if(d){ d.open = true; d.scrollIntoView({ block: "center" }); } toast("Acrescente o material e carregue em Concluir, em baixo."); }
function ccFimSim(id){
  const o = S.ots[id], t = document.getElementById("ccf_n"); if(!o){ ccFimFechar(); return; }
  if(t && !t.value.trim() && !(o.soMaterial === true || o.semCusto === true || rondaLivre(o)) && !lerDias("t_dias").some(x => x.n)){ t.classList.add("falta"); t.focus(); document.getElementById("ccf_e").style.display = ""; return; }
  ccFimNotas(); ccFimFechar(); setEstado(id, "concluida");
}
function ccFimNao(id){
  const o = S.ots[id]; ccFimNotas(); ccFimFechar(); if(!o) return;
  if(o.estado === "aberta") updOt(id, { estado: "curso" }, true);
  saveClose(id);
}
const TEMPOS_RAP = [["30 min", 30], ["1 h", 60], ["1 h 30", 90], ["2 h", 120], ["Meio dia", 240]];
// põe o tempo na última linha (apaga o "das … às …" dessa linha)
function tempoRapido(m, id){
  const box = document.getElementById("t_dias"); if(!box) return; const r = box.querySelector(".drow:last-child"); if(!r) return;
  r.querySelector(".dh").value = Math.floor(m / 60); r.querySelector(".dm").value = m % 60; limparHoras(r.querySelector(".dh")); correrOnch(r);
  box.classList.remove("falta");
  const c = id && ccLer(id); if(c && c.f){ try{ localStorage.removeItem(ccKey(id)); }catch(_){} ccRedesenhar(id); }   // o "das … às …" do Terminei deixou de valer
}
/* ---------- fotografias ---------- */
const URLS = {}; const URL_EXP = {};
async function ensureUrls(paths){
  // fotografias ainda por enviar: mostram-se a partir do telemóvel
  let locais = false;
  for(const p of paths) if(!URLS[p] && FILA.some(f => f.foto === p)){ const b = await fotoLer(p).catch(() => null); if(b && !URLS[p]){ URLS[p] = URL.createObjectURL(b); URL_EXP[p] = Infinity; locais = true; } }
  const need = paths.filter(p => !URLS[p] || URL_EXP[p] < Date.now());
  if(!need.length || !navigator.onLine) return locais;
  const { data } = await sb.storage.from("fotos").createSignedUrls(need, 3600);
  for(const d of data || []) if(d.signedUrl){ URLS[d.path] = d.signedUrl; URL_EXP[d.path] = Date.now() + 3500 * 1000; }
  return true;
}
function compress(file){
  return new Promise((res, rej) => {
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => {
      const max = 1280; let { width: w, height: h } = img; const k = Math.min(1, max / Math.max(w, h)); w = Math.round(w*k); h = Math.round(h*k);
      const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error("imagem")), "image/jpeg", 0.7);
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error("Formato de imagem não suportado.")); };
    img.src = u;
  });
}
async function addFotos(id, input){
  const files = [...input.files]; input.value = ""; if(!files.length) return;
  toast(`A enviar ${files.length} foto${files.length>1?"s":""}…`);
  const novos = []; let semRede = OFF_ON() && !navigator.onLine;
  for(const f of files){
    try{
      const blob = await compress(f); const path = `${id}/${Date.now()}-${Math.random().toString(36).slice(2,6)}.jpg`;
      const envio = () => sb.storage.from("fotos").upload(path, blob, { contentType: "image/jpeg" });
      const { error } = semRede ? { error: PRAZO_ERR } : OFF_ON() ? await comPrazo(envio(), 25000) : await envio();
      if(error && OFF_ON() && semRedeErr(error)){
        // sem rede (ou rede tão fraca que não passa): fica guardada no telemóvel e segue depois; aparece já na ordem
        semRede = true; await fotoGuardar(path, blob); filaJuntar({ foto: path }); URLS[path] = URL.createObjectURL(blob); URL_EXP[path] = Infinity; novos.push(path); continue;
      }
      if(error) throw error; novos.push(path);
    }catch(e){ console.error(e); toast("Falhou o envio de uma foto: " + e.message); }
  }
  if(novos.length){ await updOt(id, {fotos: [...(S.ots[id].fotos||[]), ...novos]}); toast(semRede ? "Fotos guardadas no telemóvel. Seguem quando houver rede." : "Fotos guardadas."); }
}
function rmFoto(id, path){
  updOt(id, {fotos: (S.ots[id].fotos||[]).filter(p => p !== path)});
  const i = FILA.findIndex(f => f.foto === path && f !== filaAtual); if(i >= 0){ FILA.splice(i, 1); filaGravar(); fotoApagar(path).catch(() => {}); return; }   // ainda nem tinha sido enviada
  sb.storage.from("fotos").remove([path]).then(() => {});
}
function viewFoto(path){ if(URLS[path]) window.open(URLS[path], "_blank", "noopener"); }

/* ---------- avarias tratadas por empresa externa (ex.: elevadores) ---------- */
const EMPRESAS_ELEV = ["Kone","Nogueira e Macedo","Schindler","Enor","Caroldi","Orona","Otis","Schmitt","Pinto & Cruz","TK Elevadores","Elevcom","Grupo Nor","Liftirso","Nova Elevadores"];
const empresasConhecidas = () => [...new Set([...EMPRESAS_ELEV, ...Object.values(S.equip).map(e => e.empresa), ...Object.values(S.ots).map(o => o.empresa)].map(x => (x || "").trim()).filter(Boolean))].sort((a,b) => a.localeCompare(b, "pt"));
function extPanel(o, id, can){
  const eqEmp = (S.equip[o.equipId] || {}).empresa || "";
  const inp = (k, v, attrs) => `<input ${attrs} value="${esc(v || "")}" ${can ? "" : "disabled"} onchange="setExt('${id}','${k}',this.value)" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:8px;background:var(--kb-ffffff,#fff)">`;
  const dias = o.contactada && o.concluida ? diasEntre(o.contactada, o.concluida) : null;
  return `<div class="panel" style="background:var(--blue-bg)"><b>Acompanhamento — empresa externa</b>
    <div style="font-size:13px;color:var(--muted);margin:2px 0 8px">Sem horas, deslocações nem materiais: regista-se o contacto com a empresa e quando ficou resolvido.</div>
    <label class="f" style="margin:0 0 8px"><span>Empresa contactada</span>${(() => { const cur = o.empresa || eqEmp; const lst = empresasConhecidas(); const outra = cur && !lst.includes(cur);
      return `<select id="x_emp" ${can ? "" : "disabled"} onchange="if(this.value==='__outra'){document.getElementById('x_emp2').style.display='';document.getElementById('x_emp2').focus();}else{document.getElementById('x_emp2').style.display='none';setExt('${id}','empresa',this.value)}" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:8px;background:var(--kb-ffffff,#fff)"><option value="">— Escolher empresa —</option>${lst.map(e => `<option value="${esc(e)}" ${e===cur?"selected":""}>${esc(e)}</option>`).join("")}<option value="__outra" ${outra?"selected":""}>Outra (escrever)…</option></select>
      <input id="x_emp2" value="${esc(outra ? cur : "")}" placeholder="Nome da empresa" ${can ? "" : "disabled"} onchange="setExt('${id}','empresa',this.value)" style="${outra?"":"display:none;"}width:100%;margin-top:6px;border:1px solid var(--line);border-radius:10px;padding:8px;background:var(--kb-ffffff,#fff)">`; })()}</label>
    <div class="grid2"><label class="f" style="margin:0"><span>Contactada em</span>${inp("contactada", o.contactada, 'id="x_cont" type="date"')}</label>
    <label class="f" style="margin:0"><span>Nº / referência do pedido</span>${inp("refExterna", o.refExterna, 'id="x_ref" placeholder="Opcional"')}</label></div>
    ${can && !o.contactada ? `<button class="btn sm" style="margin-top:8px" onclick="setExt('${id}','contactada','${today()}')"><i class=ico-phone></i>Contactei hoje</button>` : ""}
    ${o.concluida ? `<div style="margin-top:8px;font-size:14px"><i class=ico-check></i>Resolvida pela empresa em <b>${fmtDate(o.concluida)}</b>${dias !== null ? ` · ${dias} ${dias === 1 ? "dia" : "dias"} após o contacto` : ""}</div>` : ""}</div>`;
}
const diasEntre = (a, b) => Math.max(0, Math.round((new Date(String(b).slice(0,10)) - new Date(String(a).slice(0,10))) / 864e5));
function setExt(id, k, v){
  const o = S.ots[id]; if(!o) return;
  const patch = { [k]: (v || "").trim() };
  if(k === "contactada" && v && o.estado === "aberta") patch.estado = "curso";
  updOt(id, patch, k !== "contactada");
  if(k === "contactada") toast(v ? "Contacto registado — ordem em curso." : "Data de contacto apagada.");
}
// secções da ficha que abrem e fecham (ficam abertas ou fechadas como a pessoa as deixou)
const OT_SEC = new Set();
function otSecToggle(k, open){ if(open) OT_SEC.add(k); else OT_SEC.delete(k); }
const otSec = (k, ic, cor, tit, sub, corpo) => `<details class="osec" ${OT_SEC.has(k) ? "open" : ""} ontoggle="otSecToggle('${k}', this.open)"><summary><span class="ic ${cor}"><i class=${ic}></i></span><span class=t><b>${tit}</b><small>${sub}</small></span></summary><div class="in">${corpo}</div></details>`;
const EST_CLS = { curso: "b-blue", concluida: "b-green", orcamento: "b-amber" };
function openOt(id){
  if(!S.ots[id]) return;
  if(isEntrega(S.ots[id])) return openEntrega(id);
  if(rondaVisita(S.ots[id]) && !RV_COMPLETA) return openRondaVisita(id);
  if(RV_COMPLETA) nvTrab = id; else if(nvTrab !== id) nvTrab = "";
  RV_COMPLETA = false;
  if(nvDoca()) nvGuardarNotas(id);
  readNotifsForOrder(id);
  const draw = () => {
    const o = S.ots[id]; if(!o) return "";
    if(nvTrab === id && nvTrabAb && o.estado === "concluida") nvTrab = "";
    if(nvConsulta(o)) return nvFicha(o);
    const p = PRIOR[o.prioridade] || PRIOR.media; const ck = o.checklist || []; const done = ck.filter(c=>c.ok).length;
    const c = S.condos[condoOf(o)] || {};
    const locked = o.estado === "concluida";
    const mine = IS_ADMIN || o.tecnico === ME;
    const sm = smOt(o);   // técnico que só regista material
    const fotos = o.fotos || [];
    if(fotos.length) ensureUrls(fotos).then(ch => { if(ch && sheetRefresh) sheetRefresh(); });
    const maps = rotaUrl(c) ? ` <a href="${rotaUrl(c)}" target="_blank" rel="noopener" style="color:var(--blue);font-size:13px;white-space:nowrap"><i class=ico-pin></i>como chegar ↗</a>` : "";
    const segE = `<div class="seg" style="margin-bottom:12px">${Object.entries(ESTADOS).map(([k,l]) => k==="concluida"
        ? `<button class="${o.estado===k?"on":""}" data-e="${k}" onclick="${o.estado===k||!mine?"":`setEstado('${id}','concluida',true)`}">${l}</button>`
        : `<button class="${o.estado===k?"on":""}" data-e="${k}" onclick="setEstado('${id}','${k}')">${k === "orcamento" ? "Orçamento" : l}</button>`).join("")}</div>`;
    return `${NV() && IS_ADMIN && o.tecnico !== ME ? `<button class="nv-volta" onclick="nvVoltar('${id}')">‹ Voltar à ordem</button>` : ""}${rondaPainel(o, id, locked)}${IS_ADMIN || !VIS27() ? segE : ""}
      ${IS_ADMIN?`<div class="panel"><label class="f" style="margin:0"><span>${isExt(o) ? "Responsável" : "Atribuída a"}</span><select onchange="assignOt('${id}', this.value)">${techOptions(o.tecnico)}</select></label>
        ${o.tecnico && o.tecnico !== ME && !locked && phoneOf(o.tecnico) ? `<div style="margin-top:10px">${waBtn(phoneOf(o.tecnico), waOrdem(o), "Enviar também por WhatsApp")}</div>` : ""}</div>`:""}
${VIS27() ? `
      <div class="panel otop">
        <div class="otop-tg"><span class="badge ${EST_CLS[o.estado] || ""}">${ESTADOS[o.estado] || esc(o.estado || "")}</span><span class="badge ${p[1]}">${p[0]}</span><span class="badge">${esc(tipoNome(o.tipo))}</span><span class="otop-dt">${o.data ? (ativa(o) && o.data < today() ? `<span class="warnTxt" style="font-weight:600">${fmtCurta(o.data)} · em atraso</span>` : "prevista " + fmtCurta(o.data)) : ""}</span></div>
        <a href="#" class="otop-nm" onclick="event.preventDefault();openCondo('${condoOf(o)}')">${esc(cName(condoOf(o)))}</a>
        ${c.morada ? `<div class="otop-mr">${esc(c.morada)}</div>` : ""}
        ${(() => { const cid = condoOf(o); const temCdm = Object.values(S.cdm).some(x => x.condoId === cid); const bt = [];
          if(rotaUrl(c)) bt.push(`<a class="otop-b" href="${rotaUrl(c)}" target="_blank" rel="noopener"><i class=ico-pin></i>Ir</a>`);
          if(cid) bt.push(temCdm ? `<button class="otop-b" onclick="openCondo('${cid}','cdm')"><i class=ico-users></i>Condóminos</button>` : `<button class="otop-b" onclick="editCdm(null,'${cid}','${id}')"><i class=ico-users></i>+ Condómino</button>`);
          if(!isExt(o) && !sm) bt.push(`<label class="otop-b upl"><i class=ico-camera></i>Foto<input type="file" accept="image/*" multiple onchange="addFotos('${id}', this)"></label>`);
          return bt.length ? `<div class="otop-bs">${bt.join("")}</div>` : ""; })()}
        ${o.descricao?`<div style="margin-top:12px;white-space:pre-wrap;font-size:14px">${esc(o.descricao)}</div>`:""}
        ${c.notas?`<details style="margin-top:10px;font-size:14px"><summary style="cursor:pointer;color:var(--muted)">Acessos do condomínio</summary><div style="white-space:pre-wrap;margin-top:4px">${esc(c.notas)}</div></details>`:""}
        ${(() => { const kv = `${o.equipId && S.equip[o.equipId]?`<dt>Equipamento</dt><dd><a href="#" onclick="event.preventDefault();openEquip('${o.equipId}')" style="color:inherit">${esc(eqName(o.equipId))}</a></dd>`:""}${o.zona?`<dt>Zona</dt><dd>${esc(o.zona)}</dd>`:""}${o.solicitante?`<dt>Pedido por</dt><dd>${esc(o.solicitante)}</dd>`:""}${!IS_ADMIN && o.criadoPor && o.criadoPor !== ME?`<dt>Criada por</dt><dd>${esc(nm(o.criadoPor))}</dd>`:""}${agPodeMarcar(o) ? `<dt>No plano</dt><dd>${o.agendaDia ? fmtDate(o.agendaDia) + (o.agendaFixa ? " 📌" : "") : "—"} <button class="btn sm" style="margin-left:6px" onclick="agMarcar('${id}')">${o.agendaDia ? "Mudar dia" : "+ Pôr no plano"}</button></dd>` : ""}${o.concluida?`<dt>Concluída</dt><dd>${fmtDate(o.concluida)}${o.concluidoPor && IS_ADMIN?" por "+esc(nm(o.concluidoPor)):""}</dd>`:""}${condoOf(o) && Object.values(S.cdm).some(x => x.condoId === condoOf(o)) ? `<dt>Condóminos</dt><dd><a href="#" onclick="event.preventDefault();editCdm(null,'${condoOf(o)}','${id}')" style="color:var(--blue)">+ condómino</a></dd>` : ""}`;
          return !IS_ADMIN || kv.trim() ? `<details class="otop-mais" ${window.otMais ? "open" : ""} ontoggle="window.otMais=this.open"><summary>Mais detalhes</summary>${IS_ADMIN ? "" : segE}${kv.trim() ? `<dl class="kv">${kv}</dl>` : ""}</details>` : ""; })()}
      </div>
` : `
      <div class="panel"><dl class="kv">
        <dt>Condomínio</dt><dd><a href="#" onclick="event.preventDefault();openCondo('${condoOf(o)}')" style="color:inherit">${esc(cName(condoOf(o)))}</a>${Object.values(S.cdm).some(x => x.condoId === condoOf(o)) ? ` <a href="#" onclick="event.preventDefault();openCondo('${condoOf(o)}','cdm')" style="color:var(--blue);font-size:13px;white-space:nowrap"><i class=ico-users></i>condóminos</a>` : ""}${condoOf(o) ? ` <a href="#" onclick="event.preventDefault();editCdm(null,'${condoOf(o)}','${id}')" style="color:var(--blue);font-size:13px;white-space:nowrap">+ condómino</a>` : ""}</dd>
        ${c.morada?`<dt>Morada</dt><dd>${esc(c.morada)}${maps}</dd>`:""}
        ${o.equipId && S.equip[o.equipId]?`<dt>Equipamento</dt><dd><a href="#" onclick="event.preventDefault();openEquip('${o.equipId}')" style="color:inherit">${esc(eqName(o.equipId))}</a></dd>`:""}
        ${o.zona?`<dt>Zona</dt><dd>${esc(o.zona)}</dd>`:""}
        <dt>Tipo</dt><dd>${esc(tipoNome(o.tipo))}</dd><dt>Urgência</dt><dd><span class="badge ${p[1]}">${p[0]}</span></dd>
        ${o.solicitante?`<dt>Pedido por</dt><dd>${esc(o.solicitante)}</dd>`:""}
        ${!IS_ADMIN && o.criadoPor && o.criadoPor !== ME?`<dt>Criada por</dt><dd>${esc(nm(o.criadoPor))}</dd>`:""}
        <dt>Prevista</dt><dd>${o.data ? (ativa(o) && o.data < today() ? `<span class="warnTxt" style="font-weight:600">${fmtCurta(o.data)} · em atraso</span>` : fmtCurta(o.data)) : "—"}</dd>${agPodeMarcar(o) ? `<dt>No plano</dt><dd>${o.agendaDia ? fmtDate(o.agendaDia) + (o.agendaFixa ? " 📌" : "") : "—"} <button class="btn sm" style="margin-left:6px" onclick="agMarcar('${id}')">${o.agendaDia ? "Mudar dia" : "+ Pôr no plano"}</button></dd>` : ""}${o.concluida?`<dt>Concluída</dt><dd>${fmtDate(o.concluida)}${o.concluidoPor && IS_ADMIN?" por "+esc(nm(o.concluidoPor)):""}</dd>`:""}
      </dl>${o.descricao?`<div style="margin-top:10px;white-space:pre-wrap;font-size:14px">${esc(o.descricao)}</div>`:""}
      ${c.notas?`<details style="margin-top:10px;font-size:14px"><summary style="cursor:pointer;color:var(--muted)">Acessos do condomínio</summary><div style="white-space:pre-wrap;margin-top:4px">${esc(c.notas)}</div></details>`:""}</div>
`}
      ${isExt(o) ? extPanel(o, id, mine && !locked) : ""}
      ${sugestoesPanel(o, id, mine, locked, sm)}
      ${ck.length?`<div class="panel"><div style="display:flex;justify-content:space-between"><b>Checklist</b><span class="mono" style="color:var(--muted)">${done}/${ck.length}</span></div>
        <div class="progress"><i style="width:${done/ck.length*100}%"></i></div>
        ${ck.map((x,i)=>`<div class="chk ${x.ok?"ok":""}" onclick="toggleCk('${id}',${i})"><span class="box">${x.ok?"✓":""}</span><span class="lbl">${esc(x.t)}</span></div>`).join("")}</div>`:""}
      ${isExt(o) || sm ? "" : `<div class="panel"><div style="display:flex;justify-content:space-between;align-items:center"><b>Fotografias</b>
        <label class="btn sm upl"><i class=ico-camera></i>Adicionar<input type="file" accept="image/*" multiple onchange="addFotos('${id}', this)"></label></div>
        ${fotos.length ? `<div class="fotos">${fotos.map(ph => `<div class="ph" onclick="viewFoto('${esc(ph)}')">${URLS[ph]?`<img src="${esc(URLS[ph])}" alt="" loading="lazy">`:""}${mine?`<button onclick="event.stopPropagation();rmFoto('${id}','${esc(ph)}')" aria-label="Remover">✕</button>`:""}</div>`).join("")}</div>` : '<div style="color:var(--muted);font-size:14px;margin-top:4px">Sem fotografias. Tire fotos do antes e do depois.</div>'}</div>`}
      ${isExt(o) ? "" : `${otSec("mat", "ico-box", "c-amber", "Material usado", (o.pecas||[]).length ? `${(o.pecas||[]).length} ${(o.pecas||[]).length === 1 ? "material" : "materiais"}${IS_ADMIN ? " · " + eur(partsTotal(o.pecas||[])) : ""}` : "nenhum registado", `<div class="panel">
        <div class="parts" style="margin-top:0">${(o.pecas||[]).map((x,i)=>`<div class="part"><span class="n">${esc(x.n)}${x.c?` <span class="mono" style="color:var(--muted);font-size:12px">${esc(x.c)}</span>`:""} ${fatTag(x)}</span><span class="mono">× ${esc(x.q)}</span>${IS_ADMIN?`<input inputmode="decimal" title="Preço unitário" value="${unitPrice(x)!==null?String(unitPrice(x)).replace(".", ","):""}" placeholder="€/un" onchange="setPartPrice('${id}',${i},this.value)" style="width:70px;text-align:right;border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--kb-ffffff,#fff)"><span class="mono" style="min-width:64px;text-align:right">${lineTotal(x)!==null?eur(lineTotal(x)):"—"}</span>`:""}<button class="btn sm" onclick="rmPart('${id}',${i})" aria-label="Remover">✕</button></div>`).join("") || '<span style="color:var(--muted);font-size:14px">Nenhuma peça registada.</span>'}${IS_ADMIN && (o.pecas||[]).length ? `<div class="part" style="border-top:1px solid var(--line);padding-top:6px;font-weight:600"><span class="n">Total materiais</span><span class="mono">${eur(partsTotal(o.pecas||[]))}</span></div>` : ""}</div>
        ${matList().length ? matPicker("p_sel", "onPartSel(this.value)", true) : ""}
        <div class="addpart"><input id="p_nome" placeholder="Nome do material" style="${matList().length?"display:none":""}" onkeydown="if(event.key==='Enter')addPart('${id}')"><input id="p_qtd" type="number" min="0" step="any" placeholder="Qtd" onkeydown="if(event.key==='Enter')addPart('${id}')"><button class="btn sm" onclick="addPart('${id}')">Adicionar</button></div>${fatCampos("p")}</div>`)}
      ${pmBloco(o, o.tecnico === ME, locked)}
      ${sm ? (IS_ADMIN ? `<div class="panel" style="background:var(--kb-fbf8f2,#fbf8f2)"><b>Valores</b> <span style="font-size:12px;color:var(--muted)">(só material — mão de obra noutra folha)</span><div class="parts" style="margin-top:6px"><div class="part"><span class="n">Materiais</span><span class="mono">${eur(valores(o).mat)}</span></div></div></div>` : "") : `
      <h3 style="margin:16px 2px 8px">Opções</h3><div class="panel" style="padding:0">
      <label class="otog"><span class=t><b>Só aplicação de material</b><small>Só aplicou material, sem mão de obra.</small></span><input type="checkbox" ${o.soMaterial===true?"checked":""} onchange="setSoMaterial('${id}', this.checked)"></label>
      <label class="otog"${o.semCusto===true?' style="background:var(--blue-bg)"':""}><span class=t><b>Acompanhamento sem custo</b><small>Foi só indicar a uma empresa externa o que tem de fazer. Não se cobra ao condomínio.</small></span><input type="checkbox" ${o.semCusto===true?"checked":""} ${mine && !locked ? `onchange="setSemCusto('${id}', this.checked)"` : "disabled"}></label>
        ${o.semCusto===true ? `<div style="padding:0 14px 14px;background:var(--blue-bg)"><label class="f" style="margin-top:0"><span>Empresa</span><input value="${esc(o.empresa||"")}" placeholder="Nome da empresa" ${mine && !locked ? `onchange="setAcomp('${id}','empresa',this.value)"` : "disabled"}></label>
        <label class="f" style="margin-top:8px"><span>O que lhe foi indicado para fazer</span><textarea rows="3" placeholder="Ex.: substituir o motor do portão da garagem" ${mine && !locked ? `onchange="setAcomp('${id}','acompNota',this.value)"` : "disabled"}>${esc(o.acompNota||"")}</textarea></label></div>` : ""}</div>
      ${!("extra" in o) ? "" : otSec("ext", "ico-wrench", "c-green", "Manutenção extra", o.extra ? exNome(o.extra) : "nenhuma", `<div class="${segCls(o.extra||"")}">${exOpcoes(o.extra||"").map(([k,l]) => `<button class="${(o.extra||"")===k?"on":""}" ${mine && !locked ? `onclick="setExtra('${id}','${k}')"` : "disabled"}>${l}${IS_ADMIN && k ? ` <span style="font-weight:400">${eur(extraVal(k))}</span>` : ""}</button>`).join("")}</div>`)}
      <div class="panel"><b>Tempo gasto</b>${nDias(o) > 1 ? ` <span style="color:var(--muted);font-size:13px">· total ${tempoTxt(o)}</span>` : ""}
        ${mine && !locked && S.diasCol ? `<div id="cc_box">${ccHtml(id)}</div>` : ""}
        <div id="t_dias" style="margin-top:6px">${diasRows(S.diasCol ? diasParaMostrar(o, id) : [{ d: "", m: Number(o.tempo) || 0 }], `onTempo('${id}')`, !S.diasCol)}</div>
        ${mine && !locked ? `<div class="tq-lab">Ou toque no tempo:</div><div class="tq">${TEMPOS_RAP.map(([l, m]) => `<button type="button" onclick="tempoRapido(${m}, '${id}')">${l}</button>`).join("")}</div>` : ""}
        ${S.diasCol ? `<button class="btn sm" style="margin-top:6px" onclick="maisDia('t_dias', true)">+ Mais horas no mesmo dia</button> <button class="btn sm" style="margin-top:6px" onclick="maisDia('t_dias')">+ Mais um dia</button>` : ""}</div>
      ${IS_ADMIN && !o.jaTratada ? (() => { const v = valores(o); return otSec("val", "ico-clip", "c-grey", "Valores", `total ${eur(v.total)} · só administrativos`, `<div class="panel">
        <div class="parts" style="margin-top:0">
          <div class="part"><span class="n">Materiais</span><span class="mono">${eur(v.mat)}</span></div>
          ${v.so ? `<div class="part"><span class="n" style="color:var(--muted)">Só aplicação de material</span></div>` : `<div class="part"><span class="n">Mão de obra <span style="color:var(--muted);font-size:13px">${moTxt(o, v)}</span></span><span class="mono">${eur(v.mo)}</span></div>
          ${v.tt ? `<div class="part"><span class="n">Deslocação <span style="color:var(--muted);font-size:13px">incluída na tarifa do técnico</span></span><span class="mono">${eur(0)}</span></div>` : `<div class="part"><span class="n">Deslocação <span style="color:var(--muted);font-size:13px">× ${eur(S.tarifas.deslocacao)}</span></span><input type="number" min="0" step="1" value="${v.nd}" onchange="setDesloc('${id}', this.value)" style="width:56px;text-align:center;border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--kb-ffffff,#fff)"><span class="mono" style="min-width:70px;text-align:right">${eur(v.desl)}</span></div>`}`}
          ${v.ex ? `<div class="part"><span class="n">${exNome(v.exTipo)}</span><span class="mono">${eur(v.ex)}</span></div>` : ""}
          <div class="part" style="border-top:1px solid var(--line);padding-top:6px;font-weight:700"><span class="n">Total</span><span class="mono">${eur(v.total)}</span></div>
        </div></div>`); })() : ""}`}
      `}
      ${sm ? "" : `<label class="f"><span>${isExt(o) ? "Ponto de situação / notas" : "O que foi feito"}</span><textarea id="t_notas" oninput="onNotes('${id}',this.value)" placeholder="${isExt(o) ? "Ex.: liguei à empresa, técnico vem amanhã de manhã…" : "O que foi encontrado, o que foi feito, o que fica por fazer…"}">${esc(o.notas)}</textarea></label>`}
      ${mine && !locked && o.estado !== "orcamento" ? concDiaHtml(o) : ""}
      ${smsPanel(o, id)}
      ${o.estado === "orcamento" ? (IS_ADMIN ? orcPanel(o, id) : "") : isExt(o) || !mine ? "" : sm ? (locked ? svcPanel(o, id, true) : `<div class="panel svc"><button class="btn pri" id="btnConc" style="width:100%;justify-content:center" onclick="setEstado('${id}','concluida')"><i class=ico-check></i>Concluir — material registado</button></div>`) : svcPanel(o, id, locked)}
      ${IS_ADMIN && locked && !isEntrega(o) ? `<div class="fchips" style="margin:-4px 0 12px"><button type="button" class="linkbtn jt-l" style="padding:0" onclick="event.stopPropagation();dcAbrir(document.getElementById('conc_nova'), this)">Alterar data de conclusão</button><input type="date" class="dcin" id="conc_nova" value="${esc(o.concluida || "")}" max="${today()}" tabindex="-1" aria-hidden="true" onchange="concMudar('${id}', this.value)"></div>` : ""}
      ${!IS_ADMIN && locked ? (() => { const to = o.atribuidoPor || o.criadoPor; const tel = phoneOf(to); return tel && to !== ME ? `<div class="panel" style="background:var(--green-bg);border-color:var(--kb-bfe0cb,#bfe0cb);font-size:14px"><i class=ico-check></i>Concluída. O escritório já recebeu uma notificação. ${waBtn(tel, waConcl(o), "Avisar também por WhatsApp")}</div>` : ""; })() : ""}
      ${canEditOt(o) || IS_ADMIN || (mine && locked) ? `<div class="actions">${canEditOt(o)?`<button class="btn" onclick="editOt('${id}')">Editar</button>`:""}${IS_ADMIN?`<button class="btn" onclick="showReport('${id}')">Relatório</button>`:""}${IS_ADMIN && !isExt(o)?`<button class="btn${isEntrega(o)?" pri":""}" onclick="printOt('${id}')"><i class=ico-print></i>Imprimir${isEntrega(o)?" guia":""}</button>`:""}<span class="sp"></span>
      ${mine && locked ? `<button class="btn" onclick="setEstado('${id}','curso')">Reabrir</button>` : ""}</div>` : ""}
      ${elimOk(o) ? elimBt(id) : ""}
      ${mine && !locked ? `<div class="ofoot"><button class="btn" onclick="saveClose('${id}')"><i class=ico-save></i>Guardar e sair</button>${isExt(o) ? `<button class="btn pri" id="btnConc" onclick="setEstado('${id}','concluida')">Resolvida pela empresa</button>` : o.estado !== "orcamento" ? (sm ? `<button class="btn pri" onclick="const b=document.getElementById('btnConc');if(b)b.click()"><i class=ico-check></i>Concluir</button>` : `<button class="btn pri" id="btnConc" onclick="setEstado('${id}','concluida')"><i class=ico-check></i>Concluir</button>`) : ""}</div>` : ""}`;
  };
  openSheet((numOt(S.ots[id]) ? `<span class="mono" style="color:var(--muted);font-weight:500">${numOt(S.ots[id])}</span> ` : "") + esc(S.ots[id].titulo), draw(), () => {
    const b = $("#sheet .body"); if(!b) return; if(!S.ots[id]){ closeSheet(); return; }
    const a = document.activeElement;
    if(a && b.contains(a) && a.tagName === "SELECT") return;
    const keep = a && b.contains(a) && a.id ? {id:a.id, v:a.value, s:a.selectionStart} : null;
    const pn = val("p_nome"), pq = val("p_qtd"), ps = val("p_sel"); const st = $("#sheet").scrollTop;
    b.innerHTML = draw();
    if(ps && $("#p_sel")){ $("#p_sel").value = ps; onPartSel(ps); }
    if(pn) $("#p_nome").value = pn; if(pq) $("#p_qtd").value = pq;
    if(keep){ const el = document.getElementById(keep.id); if(el && "value" in el){ el.value = keep.v; el.focus(); try{ el.setSelectionRange(keep.s, keep.s); }catch(e){} } }
    $("#sheet").scrollTop = st;
  });
  if(PEDE_MAT() && navigator.onLine){ const antes = JSON.stringify(S.pedMat); loadPed().then(() => { if(sheetOrdem === id && sheetRefresh && JSON.stringify(S.pedMat) !== antes) sheetRefresh(); }); }   // estado dos pedidos sempre atual ao abrir a ordem
  sheetOrdem = id; nvPredio = ""; nvDocar(true); delete SMSF[id]; smsOrdem(id);
  if(!nvConsulta(S.ots[id])) setTimeout(() => preTempoVisita(id), 50);
  // vai buscar a versão atual da ordem (o aparelho pode ter ficado desatualizado em segundo plano)
  sb.from("ordens").select("*").eq("id", id).maybeSingle().then(({ data }) => { if(!data || !S.ots[id]) return; const f = fromRow(data); if(JSON.stringify(f) !== JSON.stringify({ ...S.ots[id], ...f })) { S.ots[id] = { ...S.ots[id], ...f }; render(); } }).catch(() => {});
}


/* ---------- relatório ---------- */
function reportText(id){
  const o = S.ots[id]; const e = S.equip[o.equipId]; const c = S.condos[condoOf(o)] || {};
  const L = [];
  L.push("RELATÓRIO DE INTERVENÇÃO", "========================");
  L.push("Condomínio: " + (c.nome ? cLabel(c) : "—"));
  if(c.morada) L.push("Morada: " + c.morada);
  if(c.nif) L.push("NIF: " + c.nif);
  L.push("", "Ordem " + numLabel(o) + ": " + o.titulo, "Estado: " + ESTADOS[o.estado], "Tipo: " + (tipoNome(o.tipo)) + "   Urgência: " + (PRIOR[o.prioridade]||PRIOR.media)[0]);
  if(o.solicitante) L.push("Pedido por: " + o.solicitante);
  if(o.tecnico) L.push((isExt(o) ? "Responsável: " : "Técnico: ") + nm(o.tecnico));
  L.push("Data prevista: " + fmtDate(o.data) + (o.concluida ? "   Concluída: " + fmtDate(o.concluida) : ""));
  if(e || o.zona){ L.push(""); if(e) L.push("Equipamento: " + e.nome + (e.local ? " (" + e.local + ")" : "") + ([e.marca,e.modelo].filter(Boolean).length ? " — " + [e.marca,e.modelo].filter(Boolean).join(" ") : "")); if(o.zona) L.push("Zona: " + o.zona); }
  if(o.descricao) L.push("", "DESCRIÇÃO", o.descricao);
  if(isExt(o)){ const em = o.empresa || (e && e.empresa) || ""; L.push("", "ACOMPANHAMENTO (empresa externa)", "Empresa: " + (em || "—"), "Contactada em: " + (o.contactada ? fmtDate(o.contactada) : "—")); if(o.refExterna) L.push("Referência: " + o.refExterna); L.push("Resolvida em: " + (o.concluida ? fmtDate(o.concluida) : "por resolver")); if(o.notas) L.push("", "PONTO DE SITUAÇÃO", o.notas); return L.join("\n"); }
  if((o.checklist||[]).length){ L.push("", "VERIFICAÇÕES"); o.checklist.forEach(x => L.push((x.ok ? "[x] " : "[ ] ") + x.t)); }
  if((o.pecas||[]).length){ L.push("", "PEÇAS / MATERIAIS"); o.pecas.forEach(x => L.push("- " + partLabel(x) + " × " + x.q + (IS_ADMIN && lineTotal(x) !== null ? "  " + eur(unitPrice(x)) + "/un = " + eur(lineTotal(x)) : ""))); if(IS_ADMIN) L.push("Total materiais: " + eur(partsTotal(o.pecas))); }
  if(o.soMaterial === true) L.push("", "Só aplicação de material.");
  if(o.semCusto === true) L.push("", "ACOMPANHAMENTO DE EMPRESA EXTERNA — SEM CUSTO", "Empresa: " + (o.empresa || "—"), "Indicado: " + (o.acompNota || "—"));
  if(o.extra && o.soMaterial !== true) L.push("", "Manutenção extra: " + exNome(o.extra));
  if(o.tempo) L.push("", "Tempo gasto: " + tempoTxt(o) + (diasTxt(o) ? " (" + diasTxt(o) + ")" : ""));
  if(notasDias(o).length) L.push("", "Trabalho por dia:", ...notasDias(o));
  if(!isExt(o)) L.push("Serviço: " + (o.estado === "concluida" ? "terminado" : "por terminar" + (o.falta ? " — falta: " + o.falta : "")));
  if(IS_ADMIN){ const v = valores(o); L.push("", "VALORES", "Materiais: " + eur(v.mat)); if(v.so) L.push("Só aplicação de material", "TOTAL: " + eur(v.total)); else L.push("Mão de obra (" + moTxtFora(o) + "): " + eur(v.mo), "Deslocação (" + deslTxtFora(v) + "): " + eur(v.desl), ...(v.ex ? [exNome(v.exTipo) + ": " + eur(v.ex)] : []), "TOTAL: " + eur(v.total)); }
  if((o.fotos||[]).length) L.push("", "Fotografias registadas: " + o.fotos.length);
  if(o.notas) L.push("", "TRABALHO REALIZADO / NOTAS", o.notas);
  return L.join("\n");
}
function showReport(id){
  return showReportNovo(id);
}
function shareReport(id){ navigator.share({ title: "Relatório — " + S.ots[id].titulo, text: reportText(id) }).catch(() => {}); }

/* ---------- impressão (folha A4) ---------- */
function extReportHtml(o, withPhotos){
  const e = S.equip[o.equipId]; const c = S.condos[condoOf(o)] || {};
  const fotos = o.fotos || [];
  const row = (k, v) => v ? `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>` : "";
  const emp = o.empresa || (e && e.empresa) || "";
  const dias = o.contactada && o.concluida ? diasEntre(o.contactada, o.concluida) : null;
  const sg = o.tecnico && (S.equipa[o.tecnico] || {}).assinatura;
  return `<div class="pr${withPhotos && (o.fotos || []).length ? "" : " fit1"}">
    <div class="hd"><div class="lg">${prLogo()}<div><h1>Ficha de Acompanhamento de Avaria</h1><div>${esc(o.titulo)}</div></div></div>
      <div class="meta">Ordem nº <b>${esc(numOt(o) || "—")}</b><br>Estado: <b>${o.estado === "concluida" ? "Resolvida" : esc(ESTADOS[o.estado])}</b>${o.concluida?`<br>Resolvida: ${fmtDate(o.concluida)}`:""}${gecondBox()}</div></div>
    <h2>Condomínio</h2>
    <table class="prkv">${row("Condomínio", c.nome ? cLabel(c) : "—")}${row("Morada", c.morada)}${row("NIF", c.nif)}</table>
    <h2>Avaria</h2>
    <table class="prkv">${row("Urgência", (PRIOR[o.prioridade]||PRIOR.media)[0])}${row("Pedido por", o.solicitante)}
      ${row("Equipamento", e ? e.nome + (e.local ? " (" + e.local + ")" : "") : "")}${row("Zona / fração", o.zona)}${row("Reportada em", fmtDate(o.criada || o.data))}${row("Responsável", o.tecnico ? nm(o.tecnico) : "")}</table>
    ${o.descricao?`<h2>Descrição da avaria</h2><div class="txt">${esc(o.descricao)}</div>`:""}
    <h2>Acompanhamento</h2>
    <table class="prkv">${row("Empresa contactada", emp || "—")}${row("Contactada em", o.contactada ? fmtDate(o.contactada) : "—")}${row("Nº / referência do pedido", o.refExterna)}${row("Resolvida em", o.concluida ? fmtDate(o.concluida) : "Por resolver")}${row("Tempo de resolução", dias !== null ? dias + (dias === 1 ? " dia" : " dias") + " após o contacto" : "")}</table>
    <h2>Ponto de situação / observações</h2><div class="txt">${esc(o.notas || "")}</div>
    ${fotos.length && withPhotos?`<h2>Fotografias</h2><div class="ph">${fotos.filter(p => URLS[p]).map(p => `<img src="${esc(URLS[p])}" alt="">`).join("")}</div>`:""}
    <div class="sig${sg ? " has" : ""}"><div>${sg ? `<img class="sgimg" src="${esc(sg)}" alt="">` : ""}<span>O Responsável${o.tecnico ? "<br>" + esc(nm(o.tecnico)) : ""}</span></div><div><span>A Empresa / O Condomínio<br>&nbsp;</span></div></div>
    <div class="ft">Impresso em ${fmtDate(today())} ${prMarca()}</div></div>`;
}
function reportHtml(o, withPhotos = true){
  if(isExt(o)) return extReportHtml(o, withPhotos);
  const e = S.equip[o.equipId]; const c = S.condos[condoOf(o)] || {};
  const fotos = o.fotos || [];
  const row = (k, v) => v ? `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>` : "";
  const ck = o.checklist || [], pc = o.pecas || [];
  const tempo = o.tempo ? tempoTxt(o) + (diasTxt(o) ? " — " + diasTxt(o) : "") : "";
  return `<div class="pr${withPhotos && fotos.length ? "" : " fit1"}">
    <div class="hd"><div class="lg">${prLogo()}<div><h1>Relatório de Intervenção</h1><div>${esc(o.titulo)}</div></div></div>
      <div class="meta">Ordem nº <b>${esc(numOt(o) || "—")}</b><br>Estado: <b>${esc(ESTADOS[o.estado])}</b>${o.concluida?`<br>Concluída: ${fmtDate(o.concluida)}`:""}${gecondBox()}</div></div>
    <h2>Condomínio</h2>
    <table class="prkv">${row("Condomínio", c.nome ? cLabel(c) : "—")}${row("Morada", c.morada)}${row("NIF", c.nif)}${row("Administração", c.admin)}</table>
    <h2>Intervenção</h2>
    <table class="prkv">${row("Tipo", tipoNome(o.tipo))}${row("Urgência", (PRIOR[o.prioridade]||PRIOR.media)[0])}${row("Pedido por", o.solicitante)}
      ${row("Equipamento", e ? e.nome + (e.local ? " (" + e.local + ")" : "") + ([e.marca,e.modelo].filter(Boolean).length ? " — " + [e.marca,e.modelo].filter(Boolean).join(" ") : "") : "")}${row("Zona / fração", o.zona)}
      ${row("Técnico", o.tecnico ? nm(o.tecnico) : "")}${row("Data prevista", o.data ? fmtDate(o.data) : "")}${row("Data de conclusão", o.concluida ? fmtDate(o.concluida) : "")}${row("Tempo gasto", tempo)}${row("Trabalho por dia", notasDias(o).join(" · "))}${row("Serviço", o.estado === "concluida" ? "Terminado" : "Por terminar" + (o.falta ? " — falta: " + o.falta : ""))}${o.soMaterial===true?row("Observação", "Só aplicação de material"):""}${o.extra && o.soMaterial!==true?row("Manutenção extra", exNome(o.extra)):""}</table>
    ${o.descricao?`<h2>Descrição da avaria / pedido</h2><div class="txt">${esc(o.descricao)}</div>`:""}
    ${ck.length?`<h2>Verificações</h2><table>${ck.map(x => `<tr><td style="width:34px;text-align:center">${x.ok?"✔":"✘"}</td><td>${esc(x.t)}</td></tr>`).join("")}</table>`:""}
    ${pc.length ? (IS_ADMIN
      ? `<h2>Peças / materiais</h2><table><tr><th style="width:auto">Descrição</th><th style="width:130px">Código</th>${pc.some(fornLinha) ? '<th style="width:120px">Fornecedor</th>' : ""}<th style="width:45px;text-align:right">Qtd</th><th style="width:80px;text-align:right">Preço un.</th><th style="width:85px;text-align:right">Total</th></tr>${pc.map(x => `<tr><td>${esc(x.n + fatTxtCurto(x))}</td><td>${esc(x.c||"")}</td>${pc.some(fornLinha) ? `<td>${esc(fornLinha(x))}</td>` : ""}<td style="text-align:right">${esc(x.q)}</td><td style="text-align:right">${unitPrice(x)!==null?eur(unitPrice(x)):"—"}</td><td style="text-align:right">${lineTotal(x)!==null?eur(lineTotal(x)):"—"}</td></tr>`).join("")}<tr><th colspan="${pc.some(fornLinha) ? 5 : 4}" style="text-align:right;background:var(--kb-eeeeee,#eee)">Total materiais</th><th style="text-align:right;background:var(--kb-eeeeee,#eee)">${eur(partsTotal(pc))}</th></tr></table>`
      : `<h2>Peças / materiais</h2><table><tr><th style="width:auto">Descrição</th><th style="width:150px">Código</th>${pc.some(fornLinha) ? '<th style="width:130px">Fornecedor</th>' : ""}<th style="width:60px">Qtd</th></tr>${pc.map(x => `<tr><td>${esc(x.n + fatTxtCurto(x))}</td><td>${esc(x.c||"")}</td>${pc.some(fornLinha) ? `<td>${esc(fornLinha(x))}</td>` : ""}<td>${esc(x.q)}</td></tr>`).join("")}</table>`) : ""}
    ${IS_ADMIN ? (() => { const v = valores(o); return `<h2>Valores</h2><table>
      <tr><td>Materiais</td><td style="width:110px;text-align:right">${eur(v.mat)}</td></tr>
      ${v.so ? `<tr><td colspan="2">Só aplicação de material</td></tr>` : `<tr><td>Mão de obra — ${moTxtFora(o)}</td><td style="text-align:right">${eur(v.mo)}</td></tr>
      <tr><td>Deslocação — ${deslTxtFora(v)}</td><td style="text-align:right">${eur(v.desl)}</td></tr>${v.ex ? `<tr><td>${exNome(v.exTipo)}</td><td style="text-align:right">${eur(v.ex)}</td></tr>` : ""}`}
      <tr><th style="text-align:right">Total</th><th style="text-align:right">${eur(v.total)}</th></tr></table>`; })() : ""}
    <h2>Trabalho realizado / observações</h2><div class="txt">${esc(o.notas || "")}</div>
    ${fotos.length && withPhotos?`<h2>Fotografias</h2><div class="ph">${fotos.filter(p => URLS[p]).map(p => `<img src="${esc(URLS[p])}" alt="">`).join("")}</div>`:""}
    ${(() => { const sg = o.tecnico && (S.equipa[o.tecnico] || {}).assinatura; return `<div class="sig${sg ? " has" : ""}"><div>${sg ? `<img class="sgimg" src="${esc(sg)}" alt="">` : ""}<span>O Técnico${o.tecnico ? "<br>" + esc(nm(o.tecnico)) : ""}</span></div><div><span>O Responsável do Condomínio<br>&nbsp;</span></div></div>`; })()}
    <div class="ft">Impresso em ${fmtDate(today())} ${prMarca()}</div></div>`;
}
// assinaturas já guardadas: endireitam-se na hora de imprimir (as novas já são guardadas direitas)
const SIG_DIR = {};
async function sigDireita(src){
  if(SIG_DIR[src]) return SIG_DIR[src];
  try{ const img = new Image(); img.src = src; await img.decode(); const c = document.createElement("canvas"); c.width = img.width + 40; c.height = img.height + 40; c.getContext("2d").drawImage(img, 20, 20); SIG_DIR[src] = sigTrim(c) || src; }catch(_){ SIG_DIR[src] = src; }
  return SIG_DIR[src];
}
async function printHtml(html){
  let pa = document.getElementById("printArea");
  if(!pa){ pa = document.createElement("div"); pa.id = "printArea"; document.body.appendChild(pa); }
  pa.innerHTML = html;
  for(const im of pa.querySelectorAll("img.sgimg")) if(im.src.startsWith("data:")) im.src = await sigDireita(im.src);
  const imgs = [...pa.querySelectorAll("img")];
  await Promise.race([
    Promise.all(imgs.map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))),
    new Promise(r => setTimeout(r, 12000)),
  ]);
  // documentos que têm de caber numa só folha A4 (ex.: declaração): reduz o tamanho até caber
  const fits = pa.querySelectorAll(".fit1");
  if(fits.length){
    // mede com as mesmas medidas da impressão (letra e margens da folha)
    const antes = pa.style.cssText; const mm = 96 / 25.4;
    for(const el of fits){
      const deitado = el.classList.contains("deitado"), a5 = el.classList.contains("a5"); const maxH = (a5 ? 148 : deitado ? 210 : 297) * mm;
      pa.style.cssText = `display:block;position:absolute;left:-10000px;top:0;width:${a5 ? 210 : deitado ? 297 : 210}mm;visibility:hidden;font:11pt/1.4 "IBM Plex Sans",Arial,sans-serif`; el.style.zoom = ""; el.style.padding = a5 ? "44mm 12mm 12mm" : "14mm"; el.style.boxSizing = "border-box"; const h = el.offsetHeight; el.style.padding = ""; el.style.boxSizing = ""; const lim = isIOS ? 0.84 : 0.95; /* o iPhone junta margens e cabeçalho próprios */ if(h > maxH * (lim + 0.02)){
        if(a5){ // papel timbrado: o zoom não pode encolher a margem de cima (o texto subia para cima do timbre/selo); encolhe só o conteúdo
          const pad = 56 * mm, z = Math.max(0.4, (maxH * lim - pad) / (h - pad)); el.style.zoom = z.toFixed(3); el.style.padding = `${(44 / z).toFixed(1)}mm ${(12 / z).toFixed(1)}mm ${(12 / z).toFixed(1)}mm`;
        } else el.style.zoom = Math.max(0.4, (maxH * lim / h)).toFixed(3);
      } }
    pa.style.cssText = antes;
  }
  try{ window.print(); }catch(_){ toast("Este dispositivo não permite imprimir daqui. Use o computador."); }
}
/* ---------- guia de entrega de material ---------- */
const isEntrega = o => o.soMaterial === true && o.titulo === "Entrega de material";
const DIA_MS = 24 * 3600 * 1000;
const entregaAberta = o => !!o.criadaEm && Date.now() - Date.parse(o.criadaEm) < DIA_MS;
const entregaLimite = o => { const t = new Date(Date.parse(o.criadaEm) + DIA_MS); return fmtDate(iso(t)) + " às " + t.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }); };
function openEntrega(id){
  const o = S.ots[id]; if(!o) return;
  const c = S.condos[condoOf(o)] || {}; const aberta = entregaAberta(o) && IS_ADMIN;
  openSheet("<i class=ico-box></i>Entrega nº " + (numOt(o) || "—"), `
    <div class="panel"><dl class="kv"><dt>Prédio</dt><dd>${esc(c.nome ? cLabel(c) : "—")}</dd><dt>Data</dt><dd>${fmtDate(o.data || o.criada)}</dd>
      <dt>Levou</dt><dd>${esc(entregaQuem(o))}</dd><dt>Entregou</dt><dd>${esc(nm(o.criadoPor))}</dd></dl></div>
    <div class="panel"><b>Material</b><div class="parts" style="margin-top:6px">${(o.pecas || []).map(p => `<div class="part"><span class="n">${esc(p.n)}</span><span class="mono">${esc(p.q)}</span></div>`).join("")}</div></div>
    ${entregaObs(o) ? `<div class="panel" style="white-space:pre-wrap;font-size:14px">${esc(entregaObs(o))}</div>` : ""}
    ${aberta ? `<div class="note" style="font-size:13px">Se houver algum engano, pode corrigir ou apagar até <b>${esc(entregaLimite(o))}</b>. Depois fica só para consulta.</div>`
             : `<div class="note" style="font-size:13px"><i class=ico-lock></i>Registo fechado — passaram mais de 24 horas. Só para consulta e impressão.</div>`}
    <div class="actions">${aberta ? `<button class="btn danger ico" onclick="confirmarApagarEntrega('${id}')">${ICONS.apagar}Apagar</button><button class="btn ico" onclick="openSaidaDireta('${id}')">${ICONS.editar}Corrigir</button>` : ""}<span class="sp"></span><button class="btn" onclick="closeSheet()">Fechar</button><button class="btn pri" onclick="printOt('${id}')"><i class=ico-print></i>Imprimir guia</button></div>`);
}
function confirmarApagarEntrega(id){
  const o = S.ots[id]; if(!o) return;
  if(!entregaAberta(o)){ toast("Passaram mais de 24 horas — já não é possível apagar."); return; }
  openSheet("Apagar entrega nº " + (numOt(o) || ""), `
    <p style="margin-top:0">Vai apagar a entrega de <b>${esc(entregaQuem(o))}</b> para <b>${esc(cName(condoOf(o)))}</b>:</p>
    <div class="panel"><div class="parts">${(o.pecas || []).map(p => `<div class="part"><span class="n">${esc(p.n)}</span><span class="mono">${esc(p.q)}</span></div>`).join("")}</div></div>
    <p style="font-size:13px;color:var(--muted)">${VE_STOCK() ? "O material volta ao stock. " : ""}Isto não se pode desfazer.</p>
    <div class="actions"><button class="btn" onclick="openEntrega('${id}')">Não, voltar</button><span class="sp"></span><button class="btn pri" style="background:var(--red);border-color:var(--red)" onclick="apagarEntrega('${id}')">Sim, apagar</button></div>`);
}
async function apagarEntrega(id){
  const o = S.ots[id]; if(!o) return;
  if(!entregaAberta(o)){ toast("Passaram mais de 24 horas — já não é possível apagar."); return; }
  closeSheet(); await del("ots", id); toast(VE_STOCK() ? "Entrega apagada — o material voltou ao stock." : "Entrega apagada.");
  if(VE_STOCK()) setTimeout(() => stockChanged(), 1500);
}
/* Eliminar um trabalho feito por engano: só o Daniel, na ficha da ordem. As entregas de material têm o seu próprio "Apagar" */
const elimOk = o => ME === DANIEL_ID && IS_ADMIN && !!o && !isEntrega(o);
const elimBt = id => `<button type="button" class="cdel elim" onclick="elimAbrir('${id}')">Eliminar ordem</button>`;
function elimAbrir(id){
  const o = S.ots[id]; if(!elimOk(o)) return;
  const min = Number(o.tempo) || 0, stock = o.estado === "concluida" && (o.pecas || []).some(p => p.c && S.mat[p.c] && !p.f && Number(p.q) > 0);
  const enc = Object.values(S.enc || {}).filter(e => e.ordemId === id).length, nf = (o.fotos || []).length;
  const l = [min ? `As horas (${tempoTxt(o)}) deixam de contar${o.tecnico ? " para " + esc(nm(o.tecnico)) : ""}.` : "", stock ? "O material volta ao stock." : "", nf ? `${nf === 1 ? "A fotografia deixa" : `As ${nf} fotografias deixam`} de se ver.` : "",
    enc ? `${enc === 1 ? "A encomenda de material ligada fica" : `As ${enc} encomendas de material ligadas ficam`} em Encomendas, sem ordem.` : ""].filter(Boolean);
  openSheet("Eliminar ordem", `<p style="margin-top:0">Vai eliminar <b>${numOt(o) ? "n.º " + esc(numOt(o)) + " · " : ""}${esc(o.titulo)}</b>, em <b>${esc(cName(condoOf(o)))}</b>${o.tecnico ? ", de " + esc(nm(o.tecnico)) : ""}.</p>
    ${l.length ? `<ul class="elim-l">${l.map(x => `<li>${x}</li>`).join("")}</ul>` : ""}<p><b>Não dá para recuperar.</b></p>
    <div class="actions"><button class="btn" onclick="openOt('${id}')">Não, voltar</button><span class="sp"></span><button class="btn pri" id="elim_sim" style="background:#b42318;border-color:#b42318;color:#fff" onclick="elimSim('${id}')">Sim, eliminar</button></div>`);
}
async function elimSim(id){
  const o = S.ots[id], b = document.getElementById("elim_sim"); if(!elimOk(o) || (b && b.disabled)) return;
  // com alterações desta ordem ainda por enviar, a fila voltava a criá-la depois de apagada
  if(!navigator.onLine || [...VOO, ...FILA].some(f => f.col === "ots" && f.id === id)){ toast(navigator.onLine ? "Esta ordem ainda está a ser enviada. Tente daqui a pouco." : "Sem rede: só dá para eliminar com ligação."); return; }
  if(b){ b.disabled = true; b.textContent = "A eliminar…"; }
  clearTimeout(notesTimer); closeSheet(); if(!await del("ots", id)) return;
  try{ localStorage.removeItem(ccKey(id)); }catch(_){}
  for(const e of Object.values(S.enc || {})) if(e.ordemId === id) e.ordemId = "";
  render(); toast("Ordem eliminada."); if(VE_STOCK()) stockChanged();
}
function entregaQuem(o){ const m = /levantado no escritório por (.+?)\.(\n|$)/.exec(o.descricao || ""); return o.solicitante || (m ? m[1] : ""); }
function entregaObs(o){ return (o.notas || "").trim(); }
function guiaPronta(id){
  const o = S.ots[id]; if(!o) return;
  openSheet("<i class=ico-box></i>Entrega registada", `
    <p style="margin:0 0 10px">Guia nº <b class="mono">${esc(numOt(o) || "—")}</b> · ${esc(cName(condoOf(o)))}<br>Levou: <b>${esc(entregaQuem(o))}</b> · Entregou: <b>${esc(nm(o.criadoPor))}</b></p>
    <div class="panel"><div class="parts">${(o.pecas || []).map(p => `<div class="part"><span class="n">${esc(p.n)}</span><span class="mono">${esc(p.q)}</span></div>`).join("")}</div></div>
    <p style="font-size:13px;color:var(--muted)">Imprima agora e assine a guia. A guia fica guardada em <b>Ordens → <i class=ico-box></i>Entregas</b>, para voltar a consultar ou imprimir.</p>
    <div class="actions"><button class="btn" onclick="closeSheet()">Fechar</button><span class="sp"></span><button class="btn pri" onclick="printOt('${id}')"><i class=ico-print></i>Imprimir guia</button></div>`);
}
function guiaHtml(o){
  const c = S.condos[condoOf(o)] || {}; const pc = o.pecas || [];
  const row = (k, v) => v ? `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>` : "";
  const quem = entregaQuem(o), por = nm(o.criadoPor);
  const hora = o.criadaEm ? new Date(o.criadaEm).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }) : "";
  const via = v => `<div class="pr">
    <div class="hd"><div class="lg">${prLogo()}<div><h1>Guia de Entrega de Material</h1></div></div>
      <div class="meta">Guia nº <b>${esc(numOt(o) || "—")}</b><br>Data: <b>${fmtDate(o.data || o.criada)}</b>${hora ? " · " + hora : ""}${gecondBox()}</div></div>
    <h2>Destino</h2>
    <table class="prkv">${row("Condomínio", c.nome ? cLabel(c) : "—")}${row("Morada", c.morada)}</table>
    <h2>Entrega</h2>
    <table class="prkv">${row(o.origemStock && o.origemStock !== "principal" && o.origemStock !== "c5arm" ? "Técnico" : "Levantado por", quem)}${row("Entregue por", por)}${row("Local", o.origemStock && o.origemStock !== "principal" && S.stk.locais[o.origemStock] ? S.stk.locais[o.origemStock].nome.replace(/ —.*$/, "") : "Escritório")}</table>
    <h2>Material</h2>
    <table><tr><th style="width:auto">Descrição</th><th style="width:120px">Código</th>${pc.some(fornLinha) ? '<th style="width:120px">Fornecedor</th>' : ""}<th style="width:45px;text-align:right">Qtd</th><th style="width:80px;text-align:right">Preço un.</th><th style="width:85px;text-align:right">Total</th></tr>${pc.map(x => `<tr><td>${esc(x.n + fatTxtCurto(x))}</td><td>${esc(x.c || "")}</td>${pc.some(fornLinha) ? `<td>${esc(fornLinha(x))}</td>` : ""}<td style="text-align:right">${esc(x.q)}</td><td style="text-align:right">${unitPrice(x) !== null ? eur(unitPrice(x)) : "—"}</td><td style="text-align:right">${lineTotal(x) !== null ? eur(lineTotal(x)) : "—"}</td></tr>`).join("")}<tr><th colspan="${pc.some(fornLinha) ? 5 : 4}" style="text-align:right;background:var(--kb-eeeeee,#eee)">Total</th><th style="text-align:right;background:var(--kb-eeeeee,#eee)">${eur(partsTotal(pc))}</th></tr></table>
    ${entregaObs(o) ? `<h2>Observações</h2><div class="txt">${esc(entregaObs(o))}</div>` : ""}
    ${(() => { const sg = o.criadoPor && (S.equipa[o.criadoPor] || {}).assinatura; return `<div class="sig${sg ? " has" : ""}"><div>${sg ? `<img class="sgimg" src="${esc(sg)}" alt="">` : ""}<span>Entregue por<br>${esc(por)}</span></div></div>`; })()}
    <div class="ft">Impresso em ${fmtDate(today())} ${prMarca()}</div></div>`;
  return via("Via do escritório");
}
async function printOt(id, fotos){
  const o = S.ots[id]; if(!o) return;
  if(isEntrega(o)){ await printHtml(guiaHtml(o)); return; }
  const n = (o.fotos || []).length;
  if(n && fotos === undefined){
    openSheet("Imprimir ficha", `<p style="margin-top:0">Esta ordem tem ${n} ${n === 1 ? "fotografia" : "fotografias"}. Quer imprimi-las na ficha?</p>
      <div class="actions"><button class="btn" onclick="openOt('${id}')">Cancelar</button><span class="sp"></span><button class="btn" onclick="printOt('${id}', false)"><i class=ico-print></i>Sem fotografias</button><button class="btn pri" onclick="printOt('${id}', true)"><i class=ico-print></i>Com fotografias</button></div>`);
    return;
  }
  if(n && fotos){ toast("A preparar fotografias…"); try{ await ensureUrls(o.fotos); }catch(_){} }
  await printHtml(reportHtml(o, n ? !!fotos : true));
  if(n) openOt(id);
}

/* ---------- impressão por período (semana), agrupada por técnico ---------- */
function weekRange(offset){ // offset 0 = esta semana, -1 = semana passada
  const d = new Date(); const dow = (d.getDay() + 6) % 7; // 0 = segunda
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow + offset * 7);
  return [iso(mon), addDays(iso(mon), 6)];
}
function batchList(){
  const de = val("b_de"), ate = val("b_ate"), tec = val("b_tec");
  return Object.values(S.ots).filter(o => !isExt(o) && !o.jaTratada && o.estado === "concluida" && o.concluida && o.concluida >= de && o.concluida <= ate && (!tec || (tec === "-" ? !o.tecnico : o.tecnico === tec)))
    .sort((a,b) => nm(a.tecnico).localeCompare(nm(b.tecnico), "pt") || (a.concluida||"").localeCompare(b.concluida||"") || (a.numero||0) - (b.numero||0));
}
// ordens que o utilizador desmarcou na lista (não saem na impressão)
let B_FORA = new Set();
const batchSel = () => batchList().filter(o => !B_FORA.has(o.id));
function batchCount(){
  const todas = batchList(), n = todas.filter(o => !B_FORA.has(o.id)).length;
  if($("#b_per")){ $("#b_per").textContent = `Concluídas de ${fmtDate(val("b_de"))} a ${fmtDate(val("b_ate"))}`; const c = $("#b_count"); if(c) c.textContent = !todas.length ? "Nenhuma ordem concluída" : n === todas.length ? `${n} ${n === 1 ? "ordem" : "ordens"} — todas escolhidas` : `${n} de ${todas.length} ordens escolhidas`; const bb = $("#b_btn"); if(bb){ bb.disabled = !n; bb.innerHTML = `<i class=ico-print></i>Imprimir${n ? " " + n : ""}`; } }
  else { const el = $("#b_count"); if(el) el.textContent = !todas.length ? "Nenhuma ordem concluída neste período" : n === todas.length ? `${n} ${n===1?"ordem concluída":"ordens concluídas"} neste período — todas selecionadas` : `${n} de ${todas.length} ordens selecionadas para imprimir`; }
  const b = $("#b_btn"); if(b) b.disabled = !n;
  const box = $("#b_lista"); if(!box) return;
  if(!todas.length){ box.innerHTML = ""; return; }
  const grupos = {}; for(const o of todas){ (grupos[o.tecnico || ""] ||= []).push(o); }
  box.innerHTML = `<div class="bsel-top"><b>Escolher o que imprimir</b><span class="sp"></span><button type="button" class="btn sm" onclick="batchTodas(true)">Todas</button><button type="button" class="btn sm" onclick="batchTodas(false)">Nenhuma</button></div>`
    + Object.entries(grupos).map(([t, os]) => `<div class="bsel-g"><label class="bsel-t"><input type="checkbox" ${os.every(o => !B_FORA.has(o.id)) ? "checked" : ""} onchange="batchGrupo('${t}', this.checked)"> ${esc(t ? nm(t) : "Sem técnico")} <small>(${os.filter(o => !B_FORA.has(o.id)).length}/${os.length})</small></label>`
      + os.map(o => `<label class="bsel-o"><input type="checkbox" ${B_FORA.has(o.id) ? "" : "checked"} onchange="batchUma('${o.id}', this.checked)"><span class="mono">${esc(numOt(o))}</span><span class="bsel-n">${esc(cName(condoOf(o)))} — ${esc(o.titulo || "")}</span><small>${esc(fmtDate(o.concluida).slice(0,5))}</small></label>`).join("") + `</div>`).join("");
}
function batchUma(id, on){ on ? B_FORA.delete(id) : B_FORA.add(id); batchCount(); }
function batchGrupo(t, on){ for(const o of batchList()) if((o.tecnico || "") === t) on ? B_FORA.delete(o.id) : B_FORA.add(o.id); batchCount(); }
function batchTodas(on){ for(const o of batchList()) on ? B_FORA.delete(o.id) : B_FORA.add(o.id); batchCount(); }
function setWeek(off){ const [a,b] = weekRange(off); $("#b_de").value = a; $("#b_ate").value = b; batchCount(); }
function openBatchPrint(){
  if(!IS_ADMIN) return; return openBatchPrintNovo();
}
async function doBatchPrint(){
  const list = batchSel(); if(!list.length){ toast("Não há nenhuma ordem selecionada."); return; }
  const de = val("b_de"), ate = val("b_ate");
  const withSum = $("#b_res").checked, withRep = $("#b_rel").checked, withPh = $("#b_fot").checked;
  if(!withSum && !withRep){ toast("Escolha pelo menos o resumo ou os relatórios."); return; }
  const btn = $("#b_btn"); btn.disabled = true; btn.textContent = "A preparar…";
  if(withRep && withPh){ const all = list.flatMap(o => o.fotos || []); if(all.length){ try{ await ensureUrls(all); }catch(_){} } }
  const parts = [];
  if(withSum){
    const groups = {}; for(const o of list){ const k = o.tecnico || ""; (groups[k] ||= []).push(o); }
    const aggMats = os => { const m = {}; for(const o of os) for(const x of (o.pecas || [])){ const k = x.c || x.n; if(!m[k]) m[k] = { n: x.n, c: x.c, q: 0, v: 0 }; m[k].q += Number(x.q) || 0; m[k].v += lineTotal(x) || 0; } return Object.values(m).sort((a,b) => a.n.localeCompare(b.n, "pt")); };
    // materiais seguidos, separados por vírgulas (ocupa muito menos altura); horas só em "1h30"
    const matsTxt = arr => arr.map(x => `<span style="white-space:nowrap">${String(x.q).replace(".", ",")}×</span> ${esc(x.n + fatTxt(x))}`).join(", ");
    const hrs = min => `<span style="white-space:nowrap">${Math.floor(min/60)}h${pad(min%60)}</span>`;
    let grand = 0, gMin = 0, gDesl = 0;
    const secs = Object.entries(groups).map(([t, os]) => {
      const sum = os.reduce((a, o) => { const v = valores(o); a.tot += v.total; a.mo += v.mo; a.desl += v.desl; a.nd += v.nd; a.mat += v.mat; a.ex += v.ex; a.min += v.so ? 0 : (Number(o.tempo) || 0); return a; }, { tot: 0, mo: 0, desl: 0, nd: 0, mat: 0, ex: 0, min: 0 });
      grand += sum.tot; gMin += sum.min; gDesl += sum.nd;
      const byCondo = {}; for(const o of os){ const k = condoOf(o); (byCondo[k] ||= []).push(o); }
      const condoRows = Object.entries(byCondo).sort((a,b) => cName(a[0]).localeCompare(cName(b[0]), "pt", {numeric:true})).map(([cid, cos]) => {
        const r = cos.reduce((a, o) => { const v = valores(o); a.mo += v.mo; a.desl += v.desl; a.nd += v.nd; a.mat += v.mat; a.ex += v.ex; a.tot += v.total; a.min += v.so ? 0 : (Number(o.tempo) || 0); return a; }, { mo: 0, desl: 0, nd: 0, mat: 0, ex: 0, tot: 0, min: 0 });
        return `<tr><td>${esc(cName(cid))}</td><td style="text-align:center">${cos.length}</td><td>${hrs(r.min)}</td><td style="text-align:center">${r.nd}</td><td>${matsTxt(aggMats(cos)) || "—"}</td><td style="text-align:right">${eur(r.mo)}</td><td style="text-align:right">${eur(r.desl)}</td><td style="text-align:right">${r.ex ? eur(r.ex) : "—"}</td><td style="text-align:right">${eur(r.mat)}</td><td style="text-align:right"><b>${eur(r.tot)}</b></td></tr>`;
      }).join("");
      return `<h2>${esc(nm(t))} <span style="font-weight:400;text-transform:none;letter-spacing:0">— ${os.length} ${os.length===1?"ordem":"ordens"} · ${Math.floor(sum.min/60)}h${pad(sum.min%60)} · ${sum.nd} ${sum.nd===1?"deslocação":"deslocações"}</span></h2>
        <table class="sm"><tr><th style="width:44px">Nº</th><th style="width:66px">Data</th><th style="width:auto">Condomínio</th><th style="width:auto">Trabalho</th><th style="width:auto">Materiais</th><th style="width:62px">Horas</th><th style="width:40px;text-align:center">Desl.</th><th style="width:70px;text-align:right">Valor</th></tr>
        ${os.map(o => { const v = valores(o); return `<tr><td>${esc(numOt(o))}</td><td>${fmtDate(o.concluida)}</td><td>${esc(cName(condoOf(o)))}</td><td>${esc(o.titulo)}${v.sc?" <i>(acompanhamento — sem custo)</i>":v.rl?" <i>(ronda semanal — sem custo)</i>":""}${v.so?" <i>(só material)</i>":""}${v.ext?` <i>(empresa externa${o.empresa?": "+esc(o.empresa):""})</i>`:""}${v.ex?` <b>+ ${exNome(v.exTipo)}</b>`:""}</td><td>${matsTxt(aggMats([o])) || "—"}</td><td>${v.so ? "—" : Math.floor((o.tempo||0)/60) + "h" + pad((o.tempo||0)%60)}</td><td style="text-align:center">${v.nd}</td><td style="text-align:right">${eur(v.total)}</td></tr>`; }).join("")}</table>
        <h3 class="sub">Resumo por prédio — ${esc(nm(t))}</h3>
        <table class="sm"><tr><th style="width:auto">Condomínio</th><th style="width:44px;text-align:center">Ordens</th><th style="width:96px">Horas</th><th style="width:44px;text-align:center">Desl.</th><th style="width:auto">Materiais</th><th style="width:72px;text-align:right">Mão de obra</th><th style="width:72px;text-align:right">Deslocação</th><th style="width:62px;text-align:right">Extra A/E</th><th style="width:72px;text-align:right">Materiais</th><th style="width:78px;text-align:right">Total</th></tr>
        ${condoRows}
        <tr><th colspan="2" style="text-align:right">Total ${esc(nm(t))}</th><th>${hrs(sum.min)}</th><th style="text-align:center">${sum.nd}</th><th>${matsTxt(aggMats(os)) || "—"}</th><th style="text-align:right">${eur(sum.mo)}</th><th style="text-align:right">${eur(sum.desl)}</th><th style="text-align:right">${sum.ex ? eur(sum.ex) : "—"}</th><th style="text-align:right">${eur(sum.mat)}</th><th style="text-align:right">${eur(sum.tot)}</th></tr></table>`;
    }).join("");
    parts.push(`<div class="pr sumpage"><div class="hd"><div class="lg">${prLogo()}<div><h1>Resumo de intervenções</h1><div>${fmtDate(de)} a ${fmtDate(ate)}</div></div></div>
      <div class="meta">${list.length} ${list.length===1?"ordem concluída":"ordens concluídas"} · ${Math.floor(gMin/60)}h${pad(gMin%60)} · ${gDesl} desl.<br>Total: <b>${eur(grand)}</b></div></div>
      ${secs}
      <table style="margin-top:14px"><tr><th style="text-align:right">Total geral</th><th style="width:110px;text-align:right">${eur(grand)}</th></tr></table>
      <div class="ft">Impresso em ${fmtDate(today())} ${prMarca()}</div></div>`);
  }
  if(withRep) for(const o of list) parts.push(reportHtml(o, withPh));
  btn.disabled = false; btn.innerHTML = "<i class=ico-print></i>Imprimir";
  await printHtml(parts.map((h, i) => i ? `<div class="pb">${h}</div>` : h).join(""));
}

/* ---------- Excel para o Gecond (lançamento das ocorrências) ---------- */
const _crcT = (() => { const t = new Uint32Array(256); for(let n = 0; n < 256; n++){ let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const _crc = b => { let c = 0xFFFFFFFF; for(let i = 0; i < b.length; i++) c = _crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files){ // files: [[nome, texto]] — zip sem compressão
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for(const [name, txt] of files){
    const nb = enc.encode(name), db = enc.encode(txt), crc = _crc(db);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint32(14, crc, true); h.setUint32(18, db.length, true); h.setUint32(22, db.length, true); h.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(h.buffer), nb, db);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint32(16, crc, true); c.setUint32(20, db.length, true); c.setUint32(24, db.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), nb); off += 30 + nb.length + db.length;
  }
  const cs = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
// sheets: [{nome, linhas: [[valor|{v, s}]], larg: [n]}] — s: 1 negrito, 2 amarelo, 3 € , 4 € amarelo, 5 negrito €
function xlsxBlob(sheets){
  const x = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const col = i => { let s = ""; i++; while(i){ const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const sh = ({ linhas, larg }) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${(larg || []).map((w, i) => `<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${linhas.map((l, r) => `<row r="${r+1}">${l.map((c, i) => { const o = c && typeof c === "object" ? c : { v: c }; if(o.v === null || o.v === undefined || o.v === "") return o.s ? `<c r="${col(i)}${r+1}" s="${o.s}"/>` : ""; const ref = `${col(i)}${r+1}"${o.s ? ` s="${o.s}"` : ""}`; return typeof o.v === "number" ? `<c r="${ref}><v>${o.v}</v></c>` : `<c r="${ref} t="inlineStr"><is><t xml:space="preserve">${x(o.v)}</t></is></c>`; }).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00 &quot;€&quot;"/></numFmts><fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf/><xf fontId="1" applyFont="1"/><xf fillId="2" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="164" fillId="2" applyNumberFormat="1" applyFill="1"/><xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>`;
  const files = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.nome)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", styles],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i+1}.xml`, sh(s)])
  ];
  return zipStore(files);
}
const descServico = t => { let d = String(t || "").replace(/\*[^*]*\*/g, " ").replace(/([!?.])\1+/g, "$1").replace(/([^.!?;:\s])\s*\n+\s*/g, "$1. ").replace(/\b(com\s+)?desloca[çc](ão|ões|ao|oes)\b/ig, " ").replace(/\s+/g, " ").trim().replace(/^(e\s+|[,\-—+]\s*)/i, "").replace(/(\s+e|\s*[,\-—+])$/i, "").trim(); if(!d) d = "Serviço de manutenção"; return abreviarDesc(d.charAt(0).toUpperCase() + d.slice(1)); };
/* Descrições muito grandes: limpa e abrevia para caber numa linha do Gecond */
const DESC_MAX = 100;
const ABREV_DESC = [[/\bcaixas? de escadas?\b/gi, "cx. escadas"], [/\bsubstitui[çc][ãa]o\b/gi, "subst."], [/\brepara[çc][ãa]o\b/gi, "rep."], [/\bverifica[çc][ãa]o\b/gi, "verif."],
  [/\bmanuten[çc][ãa]o\b/gi, "manut."], [/\binstala[çc][ãa]o\b/gi, "instal."], [/\bilumina[çc][ãa]o\b/gi, "ilum."], [/\bentrada\b/gi, "ent."], [/\bdireito\b/gi, "dto."],
  [/\besquerdo\b/gi, "esq."], [/\bfrente\b/gi, "frt."], [/\bapartamento\b/gi, "apt."], [/\bcondómin[oa]s?\b/gi, "cond."], [/\bfornecimento\b/gi, "forn."],
  [/\bcomunica[çc][ãa]o\b/gi, "comunic."], [/\binfiltra[çc][ãa]o\b/gi, "infiltr."], [/\bel[eé]tric[oa]\b/gi, "elét."], [/\bautom[aá]tico\b/gi, "autom."], [/\bvideo ?porteiro\b/gi, "videoporteiro"]];
function abreviarDesc(d){
  d = String(d || "").replace(/\*[^*]*\*/g, " ")                 // notas internas entre asteriscos
    .replace(/\b(?:\+?351\s*)?9\d(?:\s?\d){7}\b/g, " ")           // telefones
    .replace(/([!?.])\1+/g, "$1").replace(/\s*\n+\s*/g, ". ").replace(/\s+/g, " ").replace(/\s+([,.;!?])/g, "$1").replace(/[.,;\s]+$/, "").trim();
  if(d.length <= DESC_MAX) return d;
  d = d.replace(/[.,;]?\s*\b(ficou tudo resolvido|ficou resolvido|ficou a funcionar)\b[.!]?/gi, "").replace(/\b(aparentemente|provavelmente)\s+/gi, "");
  for(const [re, r] of ABREV_DESC){ if(d.length <= DESC_MAX) break; d = d.replace(re, r); }
  d = d.replace(/\s+/g, " ").trim(); d = d.charAt(0).toUpperCase() + d.slice(1);
  if(d.length <= DESC_MAX) return d;
  const frases = d.split(/(?<=[!?;]|\.(?=\s+[A-ZÁÉÍÓÚ]))\s+/); let out = "";
  for(const f of frases){ if((out + " " + f).trim().length > DESC_MAX) break; out = (out + " " + f).trim(); }
  if(out.length >= 30) return out.replace(/[.,;\s]+$/, "");
  const corte = d.slice(0, DESC_MAX - 1); const v = corte.lastIndexOf(","); 
  return (v >= 40 ? corte.slice(0, v) : corte.slice(0, Math.max(corte.lastIndexOf(" "), 40))).replace(/\s+(e|de|do|da|dos|das|no|na|com|para|a|o)$/i, "").replace(/[.,;\s]+$/, "") + "…";
}
const MESES_PT = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const RUB_MANUT = "Manutenção Geral;Manutenção;Manutenção Habitacional;Manutenção Interior";
const fornServico = tec => { const n = nm(tec) || ""; return /duarte/i.test(n) ? "Acolhedor & Pratico (Vídeos-porteiros)" : /meireles/i.test(n) ? "Jorge Meireles" : "Acolhedor & Pratico - Unipessoal Lda"; };
function matDestino(x){ // para onde vai cada material no Gecond
  if(x.f) return { compra: true, forn: x.fo || "", desc: x.n || "material" };   // comprado com fatura própria: nunca se lança aqui
  const m = S.mat[x.c] || { codigo: x.c || "", nome: x.n || "" }; const g = grupoMat(m); const t = ((x.c || "") + " " + (x.n || "")).toUpperCase();
  if(g === "Limpeza") return { forn: "Ibéria Higiene", rub: "Produtos de limpeza;Produtos Limpeza;Limpeza;" + RUB_MANUT, desc: "Produtos de limpeza" };
  if(/FOCO|FOCUS/.test(t)) return { forn: "Bifase", rub: RUB_MANUT, desc: "Fornecimento de Focus Led" };
  if(g === "Iluminação") return { forn: "Castro Electrónica", rub: RUB_MANUT, desc: "Fornecimento de lâmpadas" };
  return { compra: true, forn: m.fornecedor || "", desc: x.n || "material" };   // material comprado: vem com fatura própria, não se lança aqui
}
function gecondExcel(){
  const list = batchSel(); if(!list.length){ toast("Não há nenhuma ordem selecionada."); return; }
  const de = val("b_de"), ate = val("b_ate");
  const L = [["Condominio","Rubrica","Descricao","Fornecedor","Numero","Valor","Pagamento","Data","Zonas","Resultado","Lancamento","Nota"]];
  const res = {}; let nl = 0; const compras = [], fora = [];   // fora: ordens escolhidas que não dão nenhuma linha na 1.ª folha
  const semLinha = (o, motivo) => fora.push([((S.condos[condoOf(o)] || {}).codigo || "").toUpperCase(), numOt(o), fmtDate(o.concluida), [nm(o.tecnico) || "Sem técnico", o.titulo, motivo, (o.pecas || []).map(x => `${String(x.q).replace(".", ",")}× ${x.n}`).join(", ")].filter(Boolean).join(" — ")]);
  const linha = (o, rub, desc, forn, valor, nota, duvida) => {
    const c = S.condos[condoOf(o)] || {}; const cod = (c.codigo || "").toUpperCase();
    const y = duvida || !cod || !forn || valor === null; const st = y ? 2 : 0;
    const mes = MESES_PT[Number((o.concluida || today()).slice(5, 7)) - 1];
    L.push([{ v: cod, s: st }, { v: rub, s: st }, { v: desc, s: st }, { v: forn, s: st }, { v: mes, s: st }, { v: valor === null ? "" : r2(valor), s: y ? 4 : 3 }, { v: "Numerário", s: st }, { v: "", s: st }, { v: "", s: st }, { v: "", s: st }, { v: "", s: st },
      { v: [nota, !cod ? "FALTA o código do prédio" : "", !forn ? "FALTA o fornecedor" : "", valor === null ? "FALTA o preço de algum material" : ""].filter(Boolean).join(" — "), s: st }]); nl++;
  };
  for(const o of list){
    if(isExt(o)) continue;
    if(o.semCusto === true){ semLinha(o, "Acompanhamento sem custo"); continue; }   // não se lança
    const antes = nl, v = valores(o), tec = o.tecnico || "", nome = nm(tec) || "Sem técnico";
    const ref = `Ocorrência ${numOt(o)} · ${nome} · ${fmtDate(o.concluida)}`;
    const r = (res[nome] ||= { n: 0, min: 0, nd: 0, mo: 0, desl: 0, ex: 0, mat: 0, tot: 0 });
    r.n++; r.min += v.so ? 0 : (Number(o.tempo) || 0); r.nd += v.nd; r.mo += v.mo; r.desl += v.desl; r.ex += v.ex; r.mat += v.mat; r.tot += v.total;
    const serv = r2(v.mo + v.desl + v.ex);
    const matLanca = (o.pecas || []).some(x => !matDestino(x).compra);
    let dsc = (o.notas || notasDias(o).map(t => t.replace(/^\d\d\/\d\d — /, "")).join("; ") || "").replace(/^Responsável no Gecond:.*$/gm, "").replace(/^Orçamento não avançou.*$/gm, "").trim();
    if(matLanca) dsc = dsc.replace(/\s*[,;]?\s*(e\s+)?(a\s+|o\s+)?(entrega|fornecimento)\s+(de|do|da|dos|das)\s+[^,.;!\n]*/gi, "").replace(/\s+([,.;!])/g, "$1").replace(/([.!])[.,;]+/g, "$1").replace(/^[,;\s]+|[,;\s]+$/g, "").trim();   // o material vai numa linha própria
    if(serv > 0) linha(o, RUB_MANUT, descServico(dsc || o.titulo), fornServico(tec), serv, ref + (v.tt ? " (tarifa própria)" : ""));
    if((o.pecas || []).length){
      const grp = {};
      for(const x of o.pecas){ const d = matDestino(x); const k = d.forn + "|" + d.desc; const g = (grp[k] ||= { ...d, v: 0, falta: false, itens: [] }); const t = lineTotal(x); if(t === null) g.falta = true; else g.v += t; g.itens.push(`${String(x.q).replace(".", ",")}× ${x.n}`); if(d.duvida) g.duvida = true; }
      for(const g of Object.values(grp)){ if(g.compra){ compras.push([{ v: (S.condos[condoOf(o)] || {}).codigo || "" }, numOt(o), nome, g.itens.join(", ")]); continue; } linha(o, g.rub, g.desc, g.forn, g.falta ? null : g.v, ref + " — " + g.itens.join(", "), g.duvida); }
    }
    if(nl === antes) semLinha(o, (v.rl ? "Visita da ronda semanal, sem serviço" : v.so ? "Só aplicação de material, sem mão de obra" : !(Number(o.tempo) > 0) ? "Sem horas registadas" : "Sem valor de mão de obra")
      + (!(o.pecas || []).length ? "" : "; o material vem com fatura própria"));
  }
  if(nl === 0){ toast("As ordens escolhidas não têm valores para lançar."); return; }
  const hm = m => `${Math.floor(m/60)}h${pad(m%60)}`;
  const R = [["Técnico","Ocorrências","Horas","Deslocações","Mão de obra","Deslocações (€)","Extras","Material","Total"]];
  const tot = { n: 0, min: 0, nd: 0, mo: 0, desl: 0, ex: 0, mat: 0, tot: 0 };
  for(const [n, r] of Object.entries(res).sort((a, b) => a[0].localeCompare(b[0], "pt"))){ R.push([n, r.n, hm(r.min), r.nd, { v: r2(r.mo), s: 3 }, { v: r2(r.desl), s: 3 }, { v: r2(r.ex), s: 3 }, { v: r2(r.mat), s: 3 }, { v: r2(r.tot), s: 3 }]); for(const k in tot) tot[k] += r[k]; }
  R.push([{ v: "TOTAL", s: 1 }, tot.n, hm(tot.min), tot.nd, { v: r2(tot.mo), s: 5 }, { v: r2(tot.desl), s: 5 }, { v: r2(tot.ex), s: 5 }, { v: r2(tot.mat), s: 5 }, { v: r2(tot.tot), s: 5 }]);
  R.push([]); R.push([`Período: ${fmtDate(de)} a ${fmtDate(ate)}.`]);
  if(fora.length){ R.push([]); R.push([{ v: "Ordens sem linha na 1.ª folha (nada para lançar)", s: 1 }]); R.push(["Prédio", "Ocorrência", "Concluída", "Trabalho e motivo"].map(v => ({ v, s: 1 }))); for(const l of fora) R.push(l); }
  if(compras.length){ R.push([]); R.push([{ v: "Material comprado (não lançado — vem com fatura própria)", s: 1 }]); R.push(["Prédio", "Ocorrência", "Técnico", "Material"].map(v => ({ v, s: 1 }))); for(const l of compras) R.push(l); }
  const blob = xlsxBlob([{ nome: "Lançamentos", linhas: L.map((l, i) => i ? l : l.map(v => ({ v, s: 1 }))), larg: [10, 28, 34, 34, 11, 11, 13, 11, 8, 14, 12, 60] }, { nome: "Resumo por técnico", linhas: R.map((l, i) => i ? l : l.map(v => ({ v, s: 1 }))), larg: [26, 12, 10, 12, 13, 15, 11, 12, 13] }]);
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `lancamentos_ocorrencias_${de}_a_${ate}.xlsx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`Excel criado: ${nl} ${nl === 1 ? "linha" : "linhas"} para lançar.` + (fora.length ? ` ${fora.length} ${fora.length === 1 ? "ordem" : "ordens"} sem valor: veja a 2.ª folha.` : ""));
}

/* ---------- Excel para o Gecond a partir da folha de horas (ex.: Jorge Meireles), só o dono ----------
   Uma linha por registo feito num prédio. As horas sem prédio (reunião, enfeites…) vão para a 2.ª folha, que não é lançada. */
const RUB_DESENT = "Desentupimentos;Desentupimento;Saneamento;" + RUB_MANUT;
const RUB_GARAGEM = "Manutenção Garagem;Manutenção - Garagem;Garagem;Manutenção Geral;Manutenção;Manutenção Habitacional";
// texto curto do técnico → descrição do serviço ("Compor luz das escadas" → "Reparação da luz das escadas")
function descFolha(t){
  let d = String(t || "").replace(/\s+/g, " ").trim().replace(/[.,;]+$/, ""); if(!d) return "";
  d = d.replace(/(\d+)\s?[⁰ºª°]\s*/g, "$1.º ").replace(/\besquerdo\b/gi, "Esq.").replace(/\bdireito\b/gi, "Dto.").replace(/(\S+) (\d+\.º (?:Esq|Dto)\.)/gi, (m, a, b) => /^(no|ao|do|e)$/i.test(a) ? m : a + " no " + b);
  const art = x => { // "luz das escadas" → "da luz das escadas"
    const m = /^(os?|as?)\s+(.*)$/i.exec(x); if(m) return "d" + m[1].toLowerCase() + " " + m[2];
    const w = x.split(" ")[0].toLowerCase();
    return (/(as|ões|zes)$/.test(w) ? "das " : /s$/.test(w) ? "dos " : /ista$/.test(w) ? "do " : /(a|ão|luz|ade|agem)$/.test(w) ? "da " : "do ") + x; };
  const de = x => "de " + x.replace(/^(os?|as?)\s+/i, "");
  const V = [[/^(compor|arranjar|reparar|consertar)\s+/i, "Reparação", art], [/^(desentupir|desobstruir)\s+/i, "Desentupimento", art], [/^(desligar|desativar)\s+/i, "Desativação", art],
    [/^(mudar|trocar|substituir)\s+/i, "Substituição", art], [/^(verificar|ver)\s+/i, "Verificação", art], [/^limpar\s+/i, "Limpeza", art], [/^afinar\s+/i, "Afinação", art],
    [/^(meter|colocar|p[ôo]r|montar)\s+/i, "Colocação", de], [/^(deixar|levar|entregar)\s+/i, "Entrega", de]];
  if(/^com\s.*\bandaimes\b/i.test(d)) return "Acompanhamento da montagem de andaimes";
  if(/^com\s+/i.test(d)) return "Acompanhamento " + art(d.replace(/^com\s+/i, ""));
  for(const [re, n, f] of V) if(re.test(d)){ d = n + " " + f(d.replace(re, "")); break; }
  d = d.replace(/^(Verificação) d[ea] luz(?= n[ao]s?\b|$)/i, "$1 da iluminação").replace(/iluminação n([ao]s?) /i, "iluminação d$1 ").replace(/^(Verificação) de (elevador|telhado|quadro)\b/i, "$1 do $2").replace(/^(Verificação) de (grelhas|bombas|luzes)\b/i, "$1 das $2");
  return d.charAt(0).toUpperCase() + d.slice(1);
}
const rubFolha = d => /desentup|desobstru/i.test(d) ? RUB_DESENT : /garage/i.test(d) ? RUB_GARAGEM : RUB_MANUT;
// linhas do Excel para um período: { L (1.ª folha), P (horas sem prédio, 2.ª folha), n, duv, semMin }
function folhaLinhas(tec, l){
  const tar = Number(S.tarifas.hora) || 0, forn = fornServico(tec), num = x => String(x).replace(".", ","), h2 = m => num(r2(m / 60));
  const dm = d => fmtDate(d).slice(0, 5), mes = d => MESES_PT[Number(d.slice(5, 7)) - 1], val = m => r2(m / 60 * tar), eu = num(tar.toFixed(2)) + " €";
  const L = [["Condominio","Rubrica","Descricao","Fornecedor","Numero","Valor","Pagamento","Data","Zonas","Resultado","Lancamento","Nota"].map(v => ({ v, s: 1 }))];
  const P = [["Dia","Tarefa","Descricao","Entrada","Saida","Horas","Valor"].map(v => ({ v, s: 1 }))]; let n = 0, duv = 0, semMin = 0;
  l.forEach((h, i) => {
    if(!h.condoId){ P.push([dm(h.dia), h.local || "", h.descricao || "", h.entrada || "", h.saida || "", r2(h.minutos / 60), val(h.minutos)]); semMin += h.minutos; return; }
    const cod = ((S.condos[h.condoId] || {}).codigo || "").toUpperCase(), desc = descFolha(h.descricao), q = [];
    const seg = l[i + 1];   // já vêm por dia e hora de entrada
    if(seg && seg.dia === h.dia && h.saida && seg.entrada && seg.entrada < h.saida) q.push(`na app está das ${h.entrada} às ${h.saida}, mas a linha seguinte (${seg.condoId ? ((S.condos[seg.condoId] || {}).codigo || localH(seg)) : localH(seg)}) começa às ${seg.entrada} — ${minEntre(seg.entrada, h.saida)} min sobrepostos; confirmar as horas`);
    if(!cod) q.push("falta o código do prédio"); if(!desc) q.push("falta a descrição do serviço"); if(!h.minutos) q.push("faltam as horas");
    const s = q.length ? 2 : 0; if(s) duv++; n++;
    L.push([cod, rubFolha(desc), desc, forn, mes(h.dia), val(h.minutos), "Numerário", "", "", "", "", `${h2(h.minutos)} h × ${eu} (horas feitas no prédio, ${dm(h.dia)})${q.length ? " — DÚVIDA: " + q.join("; ") : ""}`].map(v => ({ v, s })));
  });
  if(semMin) P.push([{ v: "TOTAL", s: 1 }, "", "", "", "", { v: r2(semMin / 60), s: 1 }, { v: val(semMin), s: 1 }], [], ["Estas horas não têm prédio na folha e não são lançadas. Para lançar alguma, copie-a para a 1.ª folha com o prédio certo."]);
  return { L, P, n, duv, semMin };
}
async function folhaExcel(tec, ini, fim){
  if(!VE_STOCK()) return;
  if(!ini || !fim || fim < ini){ toast("Escolha as datas."); return; }
  if(!Array.isArray(await carregarHoras(tec, ini, fim))) return;
  const l = horasDe(tec, ini, fim); if(!l.length){ toast("Sem horas registadas neste período."); return; }
  const { L, P, n, duv, semMin } = folhaLinhas(tec, l);
  const folhas = [{ nome: "Lançamentos", linhas: L, larg: [10, 45, 60, 16, 11, 9, 12, 8, 7, 10, 11, 90] }];
  if(semMin) folhas.push({ nome: "Horas sem prédio", linhas: P, larg: [9, 26, 50, 9, 9, 8, 10] });
  const ult = l[l.length - 1].dia, ate = ult.slice(0, 7) === ini.slice(0, 7) ? ult.slice(8) : ult, nome = (nm(tec) || "tecnico").trim().split(/\s+/).pop().toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  const a = document.createElement("a"); a.href = URL.createObjectURL(xlsxBlob(folhas)); a.download = `lancamentos_${nome}_${ini}_a_${ate}.xlsx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`Excel criado: ${n} ${n === 1 ? "linha" : "linhas"}` + (duv ? `, ${duv} com dúvida` : "") + (semMin ? `. ${hm(semMin)} sem prédio na 2.ª folha.` : "."));
}
function folhaExcelSemana(tec){ const i = fhIni || segDe(today()); return folhaExcel(tec, i, addDays(i, 6)); }
function folhaExcelPeriodo(tec){ return folhaExcel(tec, val("fp_de"), val("fp_ate")); }

/* ---------- impressão das ordens por fechar, uma folha por técnico ---------- */
const gecResp = o => { const m = /Responsável no Gecond:\s*([^\n]+)/.exec(o.notas || ""); return m ? m[1].trim() : ""; };
const gecNum = o => { const m = /Gecond nº\s*(\d+)/.exec(o.descricao || ""); return m ? m[1] : ""; };
// Técnico atribuído na app; se ainda não houver, o responsável indicado no Gecond.
const pendKey = o => o.tecnico ? nm(o.tecnico) : (gecResp(o) || "Por atribuir");
const diasDesde = s => s ? Math.max(0, Math.round((new Date(today()) - new Date(String(s).slice(0,10))) / 864e5)) : 0;
function pendList(){
  const tec = val("p_tec"), so = val("p_est");
  return Object.values(S.ots).filter(o => !isExt(o) && ativa(o) && (!so || o.estado === so) && (!tec || pendKey(o) === tec))
    .sort((a,b) => pendKey(a).localeCompare(pendKey(b), "pt") || (a.data||a.criada||"").localeCompare(b.data||b.criada||"") || (a.numero||0) - (b.numero||0));
}
function pendCount(){ const n = pendList().length; const el = $("#p_count"); if(el) el.textContent = n ? `${n} ${n===1?"ordem por fechar":"ordens por fechar"}` : "Não há ordens por fechar com estes filtros"; const b = $("#p_btn"); if(b){ b.disabled = !n; if($("#p_est_cs")) b.innerHTML = `<i class=ico-print></i>Imprimir${n ? " " + n : ""}`; } }
function openPendPrint(tec){
  if(!IS_ADMIN) return;
  return openPendPrintNovo(tec);
}
async function doPendPrint(){
  const list = pendList(); if(!list.length) return;
  const groups = {}; for(const o of list) (groups[pendKey(o)] ||= []).push(o);
  const pages = Object.entries(groups).map(([t, os]) => {
    const urg = os.filter(o => isUrg(o)).length, curso = os.filter(o => o.estado === "curso").length;
    const semApp = os.filter(o => !o.tecnico).length;
    const rows = os.map(o => { const d = o.data || o.criada; const z = whereTxt(o); const g = gecNum(o);
      return `<tr><td>${esc(numOt(o))}</td><td>${fmtDate(d)}</td><td style="text-align:center">${diasDesde(d)}</td><td>${esc(cName(condoOf(o)))}</td><td>${isUrg(o)?"<b>⚠ </b>":""}${esc(o.titulo)}${z && z !== "—" ? `<br><span style="color:var(--kt-555555,#555)">${esc(z)}</span>` : ""}${isExt(o) ? `<br><span style="color:var(--kt-555555,#555)">Empresa: ${esc(o.empresa || (S.equip[o.equipId]||{}).empresa || "por contactar")}${o.contactada ? " · contactada " + fmtDate(o.contactada) : ""}</span>` : ""}</td><td>${o.estado==="curso"?"Em curso":"Aberta"}</td><td>${esc(g || "—")}</td><td style="width:60px"></td></tr>`; }).join("");
    return `<div class="pr"><div class="hd"><div class="lg">${prLogo()}<div><h1>Ordens por fechar</h1><div><b>${esc(t)}</b></div></div></div>
      <div class="meta">${os.length} ${os.length===1?"ordem":"ordens"}${curso?` · ${curso} em curso`:""}${urg?`<br><b>${urg} urgente${urg===1?"":"s"}</b>`:""}<br>Situação a ${fmtDate(today())}</div></div>
      ${semApp ? `<div style="font-size:9pt;color:var(--kt-555555,#555);margin:0 0 6px">${semApp===os.length?"Ainda não atribuídas na app — responsável segundo o Gecond.":`${semApp} ainda não atribuída${semApp===1?"":"s"} na app (responsável segundo o Gecond).`}</div>` : ""}
      <table class="sm"><tr><th style="width:40px">Nº</th><th style="width:64px">Data</th><th style="width:36px;text-align:center">Dias</th><th style="width:auto">Condomínio</th><th style="width:auto">Trabalho</th><th style="width:52px">Estado</th><th style="width:44px">Gecond</th><th style="width:60px">Feito / obs.</th></tr>${rows}</table>
      <div class="ft">Impresso em ${fmtDate(today())} ${prMarca()}</div></div>`;
  });
  await printHtml(pages.map((h, i) => i ? `<div class="pb">${h}</div>` : h).join(""));
}

/* =====================================================================
   STOCK — só para quem tem acesso (perfis.ve_stock)
   ===================================================================== */
const VE_STOCK = () => IS_ADMIN && !!(S.equipa[ME] || {}).veStock;
// Faturação: o dono (ve_stock) e os administrativos a quem a partilhou (ve_fat)
const VE_FAT = () => VE_STOCK() || (IS_ADMIN && !!(S.equipa[ME] || {}).veFat);
const TIPOS_MOV = { inicial:"Stock inicial", compra:"Compra", carga:"Carga p/ carrinha", devolucao:"Devolução", transferencia:"Transferência", ajuste:"Ajuste", servico:"Aplicado em obra" };
let stkLoc = "", stkMovF = "", stkPer = "mes", stkTipo = "servico";
const GRUPOS_MOV = [["servico","Saídas p/ obra",["servico"]],["carga","Cargas",["carga"]],["compra","Compras",["compra","inicial"]],["mov","Devoluções e transferências",["devolucao","transferencia"]],["ajuste","Ajustes",["ajuste"]],["","Todos",null]];
// Venda e margem de cada saída para obra: preço da linha na ordem (ou preço atual) e custo médio do artigo.
function vendaMov(m){
  const o = m.ordemId ? S.ots[m.ordemId] : null; const ln = o && (o.pecas || []).find(x => x.c === m.codigo);
  const pu = ln ? unitPrice(ln) : (m.preco !== "" && m.preco != null) ? Number(m.preco) : (S.precos[m.codigo] !== undefined ? S.precos[m.codigo] : null);
  const cu = Number((S.stk.art[m.codigo] || {}).custo) || 0; const q = Number(m.qtd) || 0;
  const venda = pu === null ? 0 : pu * q, custo = cu * q;
  return { pu, venda, custo, margem: venda - custo, q };
}
function vendasPeriodo(per, codigo){
  const ini = per === "mes" ? today().slice(0, 7) : "";
  return S.stk.mov.filter(m => m.tipo === "servico" && (!codigo || m.codigo === codigo) && (!ini || (m.data || "").slice(0, 7) === ini))
    .reduce((a, m) => { const v = vendaMov(m); a.q += v.q; a.venda += v.venda; a.custo += v.custo; a.margem += v.margem; a.semPreco += v.pu === null ? 1 : 0; return a; }, { q: 0, venda: 0, custo: 0, margem: 0, semPreco: 0 });
}
async function loadStock(){
  if(!VE_STOCK()) return;
  try{
    const [{ data: l, error: e1 }, { data: a, error: e2 }] = await Promise.all([sb.from("stock_locais").select("*").order("ordem"), sb.from("stock_artigos").select("*")]);
    if(e1 || e2) throw (e1 || e2);
    const mov = []; let from = 0;
    for(;;){ const { data, error } = await sb.from("stock_mov").select("*").order("id").range(from, from + 999); if(error) throw error; mov.push(...data); if(data.length < 1000) break; from += 1000; }
    S.stk = { locais: Object.fromEntries((l || []).map(x => [x.id, fromRow(x)])), art: Object.fromEntries((a || []).map(x => [x.codigo, fromRow(x)])), mov: mov.map(fromRow), ok: true };
  }catch(e){ console.warn("stock", e); S.stk = { locais:{}, art:{}, mov:[], ok:false }; }
}
let stockTimer = null;
function stockChanged(){ clearTimeout(stockTimer); stockTimer = setTimeout(async () => { await loadStock(); if(tab === "stock") render(); if(sheetRefresh) sheetRefresh(); }, 400); }
const locaisList = () => Object.values(S.stk.locais).filter(l => l.ativo !== false).sort((a,b) => a.ordem - b.ordem);
const locNome = id => (S.stk.locais[id] || {}).nome || "—";
const locCurto = l => l.tipo === "carrinha" ? l.nome.replace(/^Carrinha (\d+).*/, "C$1") : l.id === "principal" ? "Armazém" : l.nome.replace("Armazém ", "Arm. ");
function stockQty(){
  const q = {};
  for(const m of S.stk.mov){
    const n = Number(m.qtd) || 0;
    if(m.destino){ ((q[m.destino] ||= {})[m.codigo] = (q[m.destino][m.codigo] || 0) + n); }
    if(m.origem){ ((q[m.origem] ||= {})[m.codigo] = (q[m.origem][m.codigo] || 0) - n); }
  }
  return q;
}
const stkArtigos = () => matList().map(m => ({ ...m, ...(S.stk.art[m.codigo] || {}), codigo: m.codigo, nome: m.nome }));
const numTxt = n => { const r = Math.round(n * 100) / 100; return String(r).replace(".", ","); };
function viewStock(){
  if(!VE_STOCK()) return emptyBox("Sem acesso.");
  if(!S.stk.ok) return `<h2>Stock</h2>${emptyBox("Não foi possível carregar o stock. Confirme que o ficheiro do stock foi corrido no Supabase.")}`;
  const Q = stockQty(); const locs = locaisList(); const arts = stkArtigos();
  const tot = c => locs.reduce((s, l) => s + ((Q[l.id] || {})[c] || 0), 0);
  const baixos = arts.filter(a => ((Q.principal || {})[a.codigo] || 0) < (Number(a.minimo) || 0));
  const negs = []; for(const l of locs) for(const a of arts){ const v = (Q[l.id] || {})[a.codigo] || 0; if(v < 0) negs.push(`${a.nome} em ${l.nome} (${numTxt(v)})`); }
  const uni = id => Object.values(Q[id] || {}).reduce((s, v) => s + v, 0);
  const valor = arts.reduce((s, a) => s + tot(a.codigo) * (Number(a.custo) || 0), 0);
  const carr = locs.filter(l => l.tipo === "carrinha").reduce((s, l) => s + uni(l.id), 0);
  const shown = stkLoc ? locs.filter(l => l.id === stkLoc) : locs;
  const fMov = m => !stkMovF || m.codigo === stkMovF || m.origem === stkMovF || m.destino === stkMovF || (stkMovF.startsWith("ed:") && m.condoId === stkMovF.slice(3));
  const movsAll = S.stk.mov.filter(fMov);
  const grp = GRUPOS_MOV.find(g => g[0] === stkTipo) || GRUPOS_MOV[0];
  const movsTipo = grp[2] ? movsAll.filter(m => grp[2].includes(m.tipo)) : movsAll;
  const movs = movsTipo.slice().sort((a,b) => (b.data||"").localeCompare(a.data||"") || b.id - a.id).slice(0, stkMovN);
  const v = vendasPeriodo(stkPer);
  const pil = (n, l, st) => `<div class="agp"><b${st ? ` style="${st}"` : ""}>${n}</b><span>${l}</span></div>`;
  const act = (cl, ic, t, sub) => `<button class="mvb tile" onclick="${cl}"><i class="ico-${ic}"></i><span><b>${t}</b><small>${sub}</small></span></button>`;
  const novo = `<h2>Stock <button class="btn sm" onclick="stockExport()"><i class=ico-down></i>Excel</button></h2>
  <section class="psec"><h3>Unidades em stock</h3><div class="stpil">${pil(numTxt(uni("principal")), "armazém")}${pil(numTxt(uni("c5arm")), "arm. C5")}${pil(numTxt(carr), "carrinhas")}${pil(numTxt(uni("principal") + uni("c5arm") + carr), `total · ${eur(valor)}`)}</div></section>
  <section class="psec"><h3>Vendas <span class="stper"><button class="${stkPer==="mes"?"on":""}" onclick="stkPer='mes';render()">Este mês</button><button class="${stkPer==="tudo"?"on":""}" onclick="stkPer='tudo';render()">Desde o início</button></span></h3>
    <div class="stpil">${pil(numTxt(v.q), "aplicadas")}${pil(eur(v.venda), "vendido")}${pil(eur(v.custo), "custo")}${pil(eur(v.margem), "margem", `color:${v.margem < 0 ? "var(--red)" : "var(--green)"}`)}</div>
    ${v.semPreco ? `<div style="font-size:12.5px;color:var(--muted);margin-top:4px">${v.semPreco} saída(s) sem preço de venda — defina o preço em Equipa → Tarifas e preços.</div>` : ""}</section>
  <div class="pgrid" style="margin-top:4px">
  <section class="psec"><h3>Entradas e saídas</h3><div class="mvg">${act("openMov('compra')", "down", "+ Compra", "do fornecedor")}${act("openMov('carga')", "van", "Carga", "para carrinha")}${act("openMov('transferencia')", "swap", "Arm. C5", "carregar / transferir")}${act("openMov('devolucao')", "undo", "Devolução", "da carrinha")}${act("openSaidaDireta()", "box", "Entrega", "de material")}${act("openMov('ajuste')", "check", "± Ajuste", "corrigir stock")}</div></section>
  <section class="psec"><h3>Semanal e contagens</h3><div class="mvg">${act("openRequisicao()", "clip", "Requisição", "semanal")}${act("openContagem()", "print", "Folha", "de contagem")}${act("openRegContagem()", "check", "Registar", "contagem")}</div></section>
  </div>
`;
  return `<div class="pnov stk">${novo}</div>
  ${baixos.length ? `<div class="note" style="background:var(--red-bg,var(--kb-fdecea,#fdecea));color:var(--red,var(--kt-b42318,#b42318))"><i class=ico-alert></i><b>Repor no armazém:</b> ${baixos.map(a => `${esc(a.nome)} (${numTxt((Q.principal || {})[a.codigo] || 0)} / mín. ${numTxt(Number(a.minimo)||0)})`).join(" · ")}</div>` : ""}
  ${negs.length ? `<div class="note">Stock negativo — falta registar uma carga ou corrigir com um ajuste: ${esc(negs.join(" · "))}</div>` : ""}
  <h3>Stock por local</h3>
  <div class="mvg">${locs.map(l => { const q = Q[l.id] || {}; const neg = arts.filter(a => (q[a.codigo] || 0) < 0).length; const bx = l.id === "principal" ? baixos.length : 0;
      const lot = l.lotacao || {}; const falta = l.tipo === "carrinha" ? Object.entries(lot).filter(([c, n]) => (q[c] || 0) < Number(n)).length : 0;
      return `<button class="mvb" onclick="openLocStock('${l.id}')"><i class="${l.tipo === "carrinha" ? "ico-van" : "ico-box"}"></i><span><b>${esc(l.tipo === "carrinha" ? locCurto(l) + " · " + (l.nome.split(/—\s*/)[1] || "") : l.nome)}</b><small>${numTxt(uni(l.id))} un.</small>${neg ? `<small class="mvneg">${neg} negativo(s)</small>` : ""}${bx ? `<small class="mvneg">${bx} abaixo do mínimo</small>` : ""}${falta ? `<small class="mvfal">${falta} abaixo da lotação</small>` : ""}</span></button>`; }).join("")}
    <button class="mvb" onclick="openStockTudo()"><i class="ico-clip"></i><span><b>Tudo junto</b><small>tabela completa</small></span></button></div>
  <h3>Movimentos <span class="mono" style="font-weight:500">${S.stk.mov.length}</span></h3>
  <div class="mvg">${GRUPOS_MOV.map(([k, l, ts]) => { const lst = ts ? S.stk.mov.filter(m => ts.includes(m.tipo)) : S.stk.mov; const hoje = lst.filter(m => m.data === today()).length;
    return `<button class="mvb" onclick="openMovs('${k}')"><i class="${MV_ICO[k] || "ico-box"}"></i><span><b>${esc(l)}</b><small>${lst.length}${hoje ? ` · ${hoje} hoje` : ""}</small></span></button>`; }).join("")}</div>`;
}
const MV_ICO = { servico: "ico-box", carga: "ico-van", compra: "ico-down", mov: "ico-swap", ajuste: "ico-check", "": "ico-clip" };
let mvK = "servico", mvArt = "", mvLoc = "", mvEd = "", mvMes = "", mvN = 50;
function openMovs(k){ if(k !== undefined && k !== mvK){ mvK = k; mvArt = mvLoc = mvEd = ""; mvMes = today().slice(0, 7); mvN = 50; } if(k !== undefined && !mvMes && mvMes !== "*") mvMes = today().slice(0, 7); drawMovs(); }
function mvSet(campo, v){ if(campo === "art") mvArt = v; else if(campo === "loc") mvLoc = v; else if(campo === "ed") mvEd = v; else if(campo === "mes") mvMes = v; mvN = 50; drawMovs(); }
function mvMais(){ mvN += 100; drawMovs(); }
function drawMovs(){
  const grp = GRUPOS_MOV.find(g => g[0] === mvK) || GRUPOS_MOV[0];
  const base = grp[2] ? S.stk.mov.filter(m => grp[2].includes(m.tipo)) : S.stk.mov;
  const lst = base.filter(m => (!mvArt || m.codigo === mvArt) && (!mvLoc || m.origem === mvLoc || m.destino === mvLoc) && (!mvEd || m.condoId === mvEd) && (mvMes === "*" || !mvMes || (m.data || "").slice(0, 7) === mvMes))
    .sort((a, b) => (b.data || "").localeCompare(a.data || "") || b.id - a.id);
  const meses = [...new Set([today().slice(0, 7), ...base.map(m => (m.data || "").slice(0, 7)).filter(Boolean)])].sort().reverse();
  const MN = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  const mesNome = m => MN[Number(m.slice(5, 7)) - 1] + " " + m.slice(0, 4);
  const eds = [...new Set(base.filter(m => m.condoId).map(m => m.condoId))].sort((a, b) => cName(a).localeCompare(cName(b), "pt", { numeric: true }));
  const sel = (campo, cur, opts, todos) => `<select class="fc${cur ? " on" : ""}" onchange="mvSet('${campo}', this.value)"><option value="">${todos}</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  let tot = "";
  if(lst.length){
    const un = lst.reduce((a, m) => a + Number(m.qtd || 0), 0);
    if(mvK === "servico"){ const t = lst.reduce((a, m) => { const v = vendaMov(m); a.venda += v.venda; a.margem += v.margem; return a; }, { venda: 0, margem: 0 }); tot = `${numTxt(un)} un. aplicadas · vendido ${eur(t.venda)} · margem ${eur(t.margem)}`; }
    else if(mvK === "compra"){ tot = `${numTxt(un)} un. · total comprado ${eur(lst.reduce((a, m) => a + (Number(m.qtd) || 0) * (Number(m.preco) || 0), 0))}`; }
    else tot = `${lst.length} movimento(s) · ${numTxt(un)} un.`;
  }
  const vis = lst.slice(0, mvN);
  openSheet(`${esc(grp[1])} <span class="mono" style="font-weight:500;color:var(--muted)">${lst.length}</span>`, `
    <div class="fchips">${sel("art", mvArt, stkArtigos().map(a => [a.codigo, a.nome]), "Todos os artigos")}${sel("loc", mvLoc, locaisList().map(l => [l.id, l.nome]), "Todos os locais")}${eds.length ? sel("ed", mvEd, eds.map(c => [c, cName(c)]), "Todos os prédios") : ""}
      <select class="fc${mvMes && mvMes !== "*" ? " on" : ""}" onchange="mvSet('mes', this.value)"><option value="*" ${mvMes === "*" ? "selected" : ""}>Todos os meses</option>${meses.map(m => `<option value="${m}" ${m === mvMes ? "selected" : ""}>${mesNome(m)}</option>`).join("")}</select></div>
    ${tot ? `<div class="mvtot">${tot}</div>` : ""}
    <div>${vis.map(movLinha).join("") || emptyBox("Sem movimentos com estes filtros.")}</div>
    ${lst.length > vis.length ? `<div class="actions" style="justify-content:center"><button class="btn sm" onclick="mvMais()">Mostrar mais (${lst.length - vis.length})</button></div>` : ""}`, drawMovs);
}
function movLinha(m){
  const o = m.ordemId ? S.ots[m.ordemId] : null;
  const sinal = m.tipo === "ajuste" ? (m.destino ? "+" : "−") : "";
  const rota = [m.origem ? LOC_ABR(m.origem) : "", m.destino ? LOC_ABR(m.destino) : ""].filter(Boolean).join(" → ");
  const obra = m.condoId ? ((S.condos[m.condoId] || {}).codigo || cName(m.condoId)) : "";
  const extra = [m.tipo !== "servico" && mvK === "" ? TIPOS_MOV[m.tipo] : "", rota, o ? `Ordem ${numOt(o)}` : "", obra, m.fornecedor, m.documento, m.preco ? eur(Number(m.preco)) + "/un" : "", m.obs].filter(Boolean);
  return `<div class="mvl"><span class="q">${sinal}${numTxt(Number(m.qtd))}</span><span class="tx"><span class="n">${esc((S.mat[m.codigo] || {}).nome || m.codigo)}</span> <span class="mt">· ${extra.map(x => o && x === `Ordem ${numOt(o)}` ? `<a href="#" onclick="event.preventDefault();closeSheet();openOt('${o.id}')">${esc(x)}</a>` : esc(x)).join(" · ")}</span></span><span class="dt">${fmtDate(m.data).slice(0, 5)}</span>${MOV_FOLHA.includes(m.tipo) ? `<button class="mvx mvp" onclick="event.stopPropagation();printMovFolha(${m.id})" aria-label="Imprimir folha para assinar" title="Imprimir folha para assinar"><i class=ico-print></i></button>` : ""}${m.tipo !== "servico" ? `<button class="mvx" data-label="✕" onclick="event.stopPropagation();armDelete(this,()=>delMov(${m.id}).then(drawMovs))" aria-label="Apagar">✕</button>` : `<span style="width:22px"></span>`}</div>`;
}
let stkMovN = 60;
const LOC_ABR = id => { const l = S.stk.locais[id]; return l ? locCurto(l) : id; };
async function delMov(id){ const { error } = await sb.from("stock_mov").delete().eq("id", id); if(error) return writeErr(error); S.stk.mov = S.stk.mov.filter(m => m.id !== id); render(); toast("Movimento apagado."); }
async function setCarTec(loc, tec){
  const { error } = await sb.from("stock_locais").update({ tecnico: tec || null }).eq("id", loc); if(error) return writeErr(error);
  S.stk.locais[loc] = { ...S.stk.locais[loc], tecnico: tec }; toast(tec ? locNome(loc) + " → " + nm(tec) : "Carrinha sem técnico.");
}
/* ---------- formulário de movimento ---------- */
let movLines = [], MV_NEG_OK = "";
function openMov(tipo, codigo){
  return openMovNovo(tipo, codigo);
}
function drawMovLines(){ const el = $("#mv_lines"); if(!el) return; if(MV_NOVO) return drawMovLinesNovo(el); el.innerHTML = movLines.map((x, i) => `<div class="part"><span class="n">${esc((S.mat[x.c] || {}).nome || x.c)}</span><span class="mono">× ${numTxt(x.q)}${x.p != null ? " · " + eur(x.p) + "/un" : ""}</span><button class="btn sm" onclick="movLines.splice(${i},1);drawMovLines()">✕</button></div>`).join("") || '<span style="color:var(--muted);font-size:14px">Escolha o artigo, a quantidade e carregue em Adicionar.</span>'; }
function addMovLine(tipo){
  const c = val("mv_art"), q = parseFloat(String(val("mv_qtd")).replace(",", "."));
  if(!c){ toast("Escolha o material."); return; }
  if(!(q > 0)){ toast("Indique a quantidade."); return; }
  let p = null; if(tipo === "compra" && val("mv_preco")){ p = parsePrice(val("mv_preco")); if(p === null){ toast("Preço inválido."); return; } }
  movLines.push({ c, q, p }); $("#mv_qtd").value = ""; if($("#mv_preco")) $("#mv_preco").value = ""; $("#mv_art").value = ""; mpkSync(); drawMovLines();
}
async function saveMov(tipo, imprimir){
  if(val("mv_qtd")) addMovLine(tipo);
  if(!movLines.length){ toast("Acrescente pelo menos um artigo."); return; }
  let origem = null, destino = null;
  if(tipo === "compra") destino = val("mv_dest");
  else if(tipo === "ajuste"){ if(val("mv_sinal") === "+") destino = val("mv_loc"); else origem = val("mv_loc"); }
  else { origem = val("mv_orig"); destino = val("mv_dest"); }
  if(origem && origem === destino){ toast("Origem e destino têm de ser diferentes."); return; }
  if(tipo === "ajuste" && !val("mv_obs")){ toast("Indique o motivo do ajuste."); return; }
  // antes de gravar: se o local de onde sai ficar abaixo de zero, avisa e pede um segundo toque (não bloqueia)
  if(origem){
    const Q0 = stockQty(), sai = {}; for(const x of movLines) sai[x.c] = (sai[x.c] || 0) + x.q;
    const falta = Object.entries(sai).filter(([c, q]) => ((Q0[origem] || {})[c] || 0) - q < 0);
    const chave = origem + "|" + JSON.stringify(sai);
    if(falta.length && MV_NEG_OK !== chave){
      MV_NEG_OK = chave; const btn = $(MOV_FOLHA.includes(tipo) && !imprimir ? "#mv_so" : "#mv_btn"); if(btn) btn.textContent = "Guardar na mesma";
      const av = $("#mv_neg") || (() => { const d = document.createElement("div"); d.id = "mv_neg"; d.className = "note"; d.style.marginTop = "10px"; const f = $(".ofoot"); if(f) f.before(d); return d; })();
      av.innerHTML = "<b>Atenção:</b> " + falta.map(([c, q]) => `só há ${numTxt((Q0[origem] || {})[c] || 0)} de ${esc((S.mat[c] || {}).nome || c)} em ${esc(locNome(origem))} (sai ${numTxt(q)})`).join("; ") + ". Se o material existe, falta registar a entrada. Toque em «Guardar na mesma» para continuar.";
      return;
    }
  }
  MV_NEG_OK = "";
  const quem = MOV_FOLHA.includes(tipo) ? val("mv_quem") : "";
  const base = { tipo, data: val("mv_data") || today(), origem, destino, fornecedor: val("mv_forn"), documento: quem ? MOV_LEVA + quem : val("mv_doc"), obs: val("mv_obs") };
  const rows = movLines.map(x => ({ ...base, codigo: x.c, qtd: x.q, preco: x.p }));
  const bts = document.querySelectorAll("#mv_btn,#mv_so"); bts.forEach(b => b.disabled = true);   // um segundo toque não regista duas vezes
  const { data, error } = await sb.from("stock_mov").insert(rows).select(); if(error){ bts.forEach(b => b.disabled = false); return writeErr(error); }
  S.stk.mov.push(...(data || []).map(fromRow));
  if(origem){ const Q = stockQty(); const neg = movLines.filter(x => ((Q[origem] || {})[x.c] || 0) < 0); if(neg.length) toast("Atenção: " + locNome(origem) + " ficou com stock negativo em " + neg.map(x => (S.mat[x.c] || {}).nome).join(", ")); else toast("Guardado."); } else toast("Guardado.");
  closeSheet(); render();
  if(imprimir) await printHtml(movFolhaHtml(rows.map(x => fromRow({ ...x, criado_por: ME }))));
}
/* ---------- folha para assinar: o material que alguém leva (carga ou transferência) ---------- */
const MOV_FOLHA = ["carga", "transferencia"], MOV_LEVA = "Leva: ";   // o nome de quem leva fica no campo documento do movimento
// sugere o técnico da carrinha de destino (o Armazém C5 é o da Carrinha 5); não mexe num nome já escolhido à mão
function mvQuemAuto(){
  const q = $("#mv_quem"); if(!q || (q.value && q.value !== q.dataset.auto)) return;
  const d = val("mv_dest"); const l = S.stk.locais[d === "c5arm" ? "car5" : d];
  q.value = q.dataset.auto = l && l.tecnico ? nm(l.tecnico) : "";
}
function movFolhaHtml(L){
  const m = L[0]; const quem = [...new Set(L.map(x => x.documento || "").filter(d => d.startsWith(MOV_LEVA)).map(d => d.slice(MOV_LEVA.length)))].join(", ");
  const obs = [...new Set(L.map(x => x.obs).filter(Boolean))].join(" · ");
  return `<div class="pr a5 fit1"><div class="rq-tit">ENTREGA DE MATERIAL</div><div class="rq-sub">${fmtDate(m.data)}</div>
    <table class="rq-kv"><tr><td class="k">Sai de</td><td>${esc(locNome(m.origem))}</td><td class="k">Para</td><td>${esc(locNome(m.destino))}</td></tr></table>
    <table class="rq-t"><thead><tr><th class="l">Cód. artigo</th><th class="l">Descrição</th><th>Quantidade</th></tr></thead>
      <tbody>${L.map(x => `<tr><td class="l cod">${esc(x.codigo)}</td><td class="l">${esc((S.mat[x.codigo] || {}).nome || x.codigo)}</td><td class="b">${numTxt(Number(x.qtd))}</td></tr>`).join("")}</tbody></table>
    ${obs ? `<div class="rq-obs"><b>Observações:</b> ${esc(obs)}</div>` : ""}
    <div class="rq-ass" style="margin-top:16mm"><div>Quem entregou${m.criadoPor ? "<br>" + esc(nm(m.criadoPor)) : ""}</div><div>Quem recebeu${quem ? "<br>" + esc(quem) : ""}</div></div></div>`;
}
// reimprimir: junta o que foi registado para o mesmo sítio com menos de 30 minutos de diferença (às vezes a mesma entrega é registada em duas vezes)
async function printMovFolha(id){
  const m = S.stk.mov.find(x => x.id === id); if(!m) return;
  const L = S.stk.mov.filter(x => Math.abs(new Date(x.criadoEm) - new Date(m.criadoEm)) < 18e5 && x.tipo === m.tipo && x.origem === m.origem && x.destino === m.destino && x.data === m.data).sort((a, b) => a.id - b.id);
  await printHtml(movFolhaHtml(L));
}
/* ---------- Requisição semanal de material: o que cada carrinha gastou na semana, para repor à segunda ---------- */
let rqIni = "", rqCar = "", rqEnt = {};
const rqNum = (ini, car) => { const d = new Date(ini + "T12:00:00"); const j = new Date(d.getFullYear(), 0, 4); const w = 1 + Math.round(((d - j) / 864e5 - 3 + (j.getDay() + 6) % 7) / 7); return `${d.getFullYear()}-S${String(w).padStart(2, "0")}-${locCurto(S.stk.locais[car] || { nome: car, tipo: "" })}`; };
const rqOrigem = car => car === "car5" && S.stk.locais.c5arm ? "c5arm" : "principal";
function rqGasto(car, ini){
  const fim = addDays(ini, 6); const g = {};
  for(const m of S.stk.mov) if(m.tipo === "servico" && m.origem === car && m.data >= ini && m.data <= fim) g[m.codigo] = (g[m.codigo] || 0) + Number(m.qtd || 0);
  return g;
}
const rqJaEntregue = (car, ini) => S.stk.mov.filter(m => m.tipo === "carga" && m.destino === car && (m.obs || "").includes("Requisição " + rqNum(ini, car)));
// a devolver: o que a carrinha tem acima da lotação (o que não está na lotação conta como 0); só quando há lotação definida
function devLinhas(lot, tem){
  lot = lot || {}; tem = tem || {}; if(!Object.keys(lot).length) return [];
  return Object.keys(tem).map(c => ({ c, nome: (S.mat[c] || {}).nome || c, lot: Number(lot[c]) || 0, tem: Number(tem[c]) || 0 })).filter(x => x.tem > x.lot).map(x => ({ ...x, q: x.tem - x.lot }))
    .sort((a, b) => ((S.mat[a.c] || {}).ordem ?? 999) - ((S.mat[b.c] || {}).ordem ?? 999));
}
const rqDev = car => devLinhas((S.stk.locais[car] || {}).lotacao, stockQty()[car]);
// gasto depois do fim da semana escolhida: não conta nesta requisição, fica para a seguinte
function rqDepois(car, ini){
  const fim = addDays(ini, 6); const g = {};
  for(const m of S.stk.mov) if(m.tipo === "servico" && m.origem === car && m.data > fim) g[m.codigo] = (g[m.codigo] || 0) + Number(m.qtd || 0);
  return g;
}
// linhas da requisição: lotação fixa da carrinha (o que tem de ter todas as semanas) − o que tem, sem descontar o gasto depois da semana; nunca passa a lotação
function rqLinhas(car, ini){
  const g = rqGasto(car, ini); const lot = (S.stk.locais[car] || {}).lotacao || {}; const temLot = Object.keys(lot).length > 0;
  const Q = stockQty(); const tem = Q[car] || {}; const dep = rqDepois(car, ini);
  // cargas extra (feitas à mão, fora da requisição) nesta semana: o que se gastar delas não volta a ser pedido
  const ex = {}; const fimX = addDays(ini, 6); for(const m of S.stk.mov) if(m.tipo === "carga" && m.destino === car && m.data >= ini && m.data <= fimX && !(m.obs || "").startsWith("Requisição ")) ex[m.codigo] = (ex[m.codigo] || 0) + Number(m.qtd || 0);
  const cods = new Set([...Object.keys(lot), ...Object.keys(g)]);
  return stkArtigos().filter(a => cods.has(a.codigo)).map(a => {
    const L = temLot ? (Number(lot[a.codigo]) || 0) : null; const dp = dep[a.codigo] || 0; const t = (tem[a.codigo] || 0) + dp; const gs = g[a.codigo] || 0;
    const pedir = L == null ? Math.max(0, gs - (ex[a.codigo] || 0)) : Math.max(0, L - t);
    return { c: a.codigo, nome: a.nome, lot: L, tem: t, gasto: gs, dep: dp, pedir };
  }).filter(x => x.gasto || x.pedir || x.lot);
}
function openRequisicao(ini, car){
  if(!VE_STOCK()) return;
  return openRequisicaoNovo(ini, car);
}
function openLotacao(car){
  return openLotacaoNovo(car);
}
async function guardarLotacao(car){
  const lot = {}; for(const i of document.querySelectorAll(".lotq")){ const v = Number(i.value); if(i.value !== "" && v > 0) lot[i.dataset.c] = v; }
  const { error } = await sb.from("stock_locais").update({ lotacao: lot }).eq("id", car); if(error) return writeErr(error);
  S.stk.locais[car] = { ...S.stk.locais[car], lotacao: lot }; rqEnt = {}; toast("Lotação guardada."); openRequisicao(rqIni, car);
}
function rqVoltar(){ openRequisicao(rqIni, rqCar); }
function rqMudar(car){ rqEnt = {}; openRequisicao(rqIni, car); }
function rqSemana(d){ rqEnt = {}; openRequisicao(addDays(rqIni, d), rqCar); }
function rqSet(c, inp){ let v = inp.value === "" ? 0 : Number(inp.value); if(inp.max !== "" && v > Number(inp.max)){ v = Number(inp.max); inp.value = v; toast("Não pode passar a lotação da carrinha."); } rqEnt[c] = v; }
/* técnico: consulta a requisição da sua carrinha (só quantidades, sem preços) */
let mrIni = "", mrDados = null;
function mrLinhas(){
  const g = mrDados.gasto || {}, lot = mrDados.lotacao || {}, st = mrDados.stock || {}, dep = mrDados.depois || {}; const temLot = Object.keys(lot).length > 0;
  const cods = [...new Set([...Object.keys(lot), ...Object.keys(g)])].sort((a, b) => ((S.mat[a] || {}).ordem ?? 999) - ((S.mat[b] || {}).ordem ?? 999));
  return cods.map(c => { const L = temLot ? (Number(lot[c]) || 0) : null; const t = (Number(st[c]) || 0) + (Number(dep[c]) || 0); const gs = Number(g[c]) || 0; return { c, nome: (S.mat[c] || {}).nome || c, lot: L, tem: t, gasto: gs, pedir: L == null ? Math.max(0, gs - (Number((mrDados.extra || {})[c]) || 0)) : Math.max(0, L - t) }; }).filter(x => x.gasto || x.pedir);
}
async function openMinhaReq(ini){
  mrIni = ini || mrIni || addDays(segDe(today()), -7);
  const { data, error } = await sb.rpc("minha_requisicao", { ini: mrIni }); if(error) return writeErr(error);
  mrDados = data || {};
  if(!mrDados.carrinha){ openSheet("Requisição de material", `<div class="list">${emptyBox("Não tem nenhuma carrinha atribuída. Fale com o escritório.")}</div>`); return; }
  const num = rqNumNome(mrIni, mrDados.nome); const L = mrLinhas();
  const ent = (mrDados.entregue || []).filter(e => (e.obs || "").includes("Requisição " + num));
  const fim = addDays(mrIni, 6);
  openSheet("A minha requisição de material", `
    <div class="fh-nav"><button class="btn sm" onclick="mrSemana(-7)">‹</button><div><b>Semana ${fmtDate(mrIni).slice(0, 5)} a ${fmtDate(fim).slice(0, 5)}</b><span>${esc(mrDados.nome)}</span></div><button class="btn sm" onclick="mrSemana(7)">›</button></div>
    <div style="font-size:13px;color:var(--muted);margin:4px 0 10px">Nº <b class="mono">${esc(num)}</b> · A app preenche sozinha com o material registado nas suas ordens. Recebe o que falta para a carrinha ficar com a quantidade de todas as semanas — nunca mais do que isso.</div>
    ${ent.length ? `<div class="note"><i class=ico-check></i> Entregue a ${fmtDate(ent[0].d)}: ${ent.map(e => `${numTxt(e.q)}× ${esc((S.mat[e.c] || {}).nome || e.c)}`).join(" · ")}</div>` : L.some(x => x.pedir) ? `<div class="note">Por entregar — entregue esta folha no escritório.</div>` : ""}
    ${L.length ? `<div class="panel"><div class="parts"><div class="part" style="font-size:12px;color:var(--muted)"><span class="n">Material</span><span class="mono">gastou · tem · recebe</span></div>${L.map(x => `<div class="part"><span class="n">${esc(x.nome)}</span><span class="mono">${numTxt(x.gasto)} · ${numTxt(x.tem)} · <b>${numTxt(x.pedir)}</b></span></div>`).join("")}</div></div>` : `<div class="list">${emptyBox("Não precisa de material esta semana.")}</div>`}
    ${devBloco(devLinhas(mrDados.lotacao, mrDados.stock))}
    <div class="actions"><span class="sp"></span>${L.length || devLinhas(mrDados.lotacao, mrDados.stock).length ? `<button class="btn pri" onclick="printMinhaReq()"><i class=ico-print></i>Imprimir</button>` : ""}</div>`);
}
const rqNumNome = (ini, nome) => { const d = new Date(ini + "T12:00:00"); const j = new Date(d.getFullYear(), 0, 4); const w = 1 + Math.round(((d - j) / 864e5 - 3 + (j.getDay() + 6) % 7) / 7); return `${d.getFullYear()}-S${String(w).padStart(2, "0")}-${String(nome || "").replace(/^Carrinha (\d+).*/, "C$1")}`; };
function mrSemana(d){ openMinhaReq(addDays(mrIni, d)); }
async function printMinhaReq(){
  if(!mrDados || !mrDados.carrinha) return;
  const num = rqNumNome(mrIni, mrDados.nome);
  const ent = {}; for(const e of (mrDados.entregue || []).filter(e => (e.obs || "").includes("Requisição " + num))) ent[e.c] = (ent[e.c] || 0) + Number(e.q);
  const mrD = devLinhas(mrDados.lotacao, mrDados.stock); const mrDev = new Set(mrD.map(x => x.c));
  await printHtml(reqDocHtml({ num, ini: mrIni, estado: Object.keys(ent).length ? "Entregue" : "Por entregar", destino: mrDados.nome, quem: nm(ME), linhas: mrLinhas().filter(x => x.pedir > 0 || ent[x.c] || !mrDev.has(x.c)), ent, obs: "", dev: mrD }));
}
async function entregarRequisicao(){
  if(rqJaEntregue(rqCar, rqIni).length){ toast("Esta requisição já foi entregue."); return; }
  const L = rqLinhas(rqCar, rqIni); const orig = rqOrigem(rqCar); const n = rqNum(rqIni, rqCar); const obs = ("Requisição " + n + " " + (val("rq_obs") || "")).trim();
  const rows = L.map(x => { let q = Number(rqEnt[x.c] ?? x.pedir) || 0; if(x.lot != null) q = Math.min(q, Math.max(0, x.lot - x.tem)); return { tipo: "carga", data: today(), origem: orig, destino: rqCar, codigo: x.c, qtd: q, obs }; }).filter(r => r.qtd > 0);
  if(!rows.length){ toast("Não há quantidades para entregar."); return; }
  const { data, error } = await sb.from("stock_mov").insert(rows).select(); if(error) return writeErr(error);
  S.stk.mov.push(...(data || []).map(fromRow)); toast("Entrega registada: " + rows.length + " artigo(s) passaram para " + locNome(rqCar) + ".");
  render(); openRequisicao(rqIni, rqCar);
}
/* folha da requisição (A5, papel timbrado) */
function reqDocHtml(o){
  // depois de entregue, o stock da carrinha já subiu: a quantidade pedida foi a que faltava antes da entrega
  o.linhas = o.linhas.map(x => o.ent[x.c] != null ? { ...x, pedir: x.pedir + Number(o.ent[x.c]) } : x);
  const temLot = o.linhas.some(x => x.lot != null) || (o.dev || []).length > 0;
  const tr = o.linhas.reduce((s, x) => s + x.pedir, 0), te = o.linhas.reduce((s, x) => s + (o.ent[x.c] != null ? Number(o.ent[x.c]) : 0), 0), temEnt = o.linhas.some(x => o.ent[x.c] != null);
  return `<div class="pr a5 fit1"><div class="rq-tit">REQUISIÇÃO DE MATERIAL</div><div class="rq-sub">Nº ${esc(o.num)} · material gasto de ${fmtDate(o.ini)} a ${fmtDate(addDays(o.ini, 6))}</div>
    <table class="rq-kv"><tr><td class="k">Data do pedido</td><td>${fmtDate(today())}</td><td class="k">Destino / local</td><td>${esc(o.destino)}</td><td class="k">Estado</td><td>${esc(o.estado)}</td></tr>
      <tr><td class="k">Quem solicita</td><td colspan="3">${esc(o.quem)}</td><td class="k">Valida / autoriza</td><td style="min-width:30mm"></td></tr></table>
    <table class="rq-t"><thead><tr><th class="l">Cód. artigo</th><th class="l">Descrição</th>${temLot ? "<th>Lotação</th><th>Tem</th>" : ""}<th>Gastou</th><th>Qtd. requis.</th><th>Qtd. entreg.</th><th>Em falta</th></tr></thead>
      <tbody>${o.linhas.map(x => { const e = o.ent[x.c]; return `<tr><td class="l cod">${esc(x.c)}</td><td class="l">${esc(x.nome)}</td>${temLot ? `<td>${x.lot != null ? numTxt(x.lot) : ""}</td><td>${numTxt(x.tem)}</td>` : ""}<td>${numTxt(x.gasto)}</td><td class="b">${numTxt(x.pedir)}</td><td>${e != null ? numTxt(e) : ""}</td><td>${e != null && x.pedir - e > 0 ? numTxt(x.pedir - e) : ""}</td></tr>`; }).join("") || `<tr><td colspan="8">Nada a repor.</td></tr>`}
      <tr class="tot"><td class="l" colspan="${temLot ? 5 : 3}">TOTAL</td><td>${numTxt(tr)}</td><td>${temEnt ? numTxt(te) : ""}</td><td>${temEnt && tr - te > 0 ? numTxt(tr - te) : ""}</td></tr>
      ${(o.dev || []).length ? `<tr><th class="l" colspan="2" style="border-top:2px solid #555">A DEVOLVER AO ARMAZÉM (acima da lotação)</th><th style="border-top:2px solid #555">Lotação</th><th style="border-top:2px solid #555">Tem</th><th style="border-top:2px solid #555"></th><th style="border-top:2px solid #555">Devolve</th><th style="border-top:2px solid #555">Devolvido</th><th style="border-top:2px solid #555"></th></tr>${o.dev.map(x => `<tr><td class="l cod">${esc(x.c)}</td><td class="l">${esc(x.nome)}</td><td>${numTxt(x.lot)}</td><td>${numTxt(x.tem)}</td><td></td><td class="b">${numTxt(x.q)}</td><td></td><td></td></tr>`).join("")}<tr class="tot"><td class="l" colspan="5">TOTAL A DEVOLVER</td><td>${numTxt(o.dev.reduce((t, x) => t + x.q, 0))}</td><td></td><td></td></tr>` : ""}</tbody></table>
    <div class="rq-obs"><b>Observações:</b> ${esc(o.obs || "")}<div></div><div></div></div>
    <div class="rq-ass"><div>O técnico</div><div>Quem entregou</div></div></div>`;
}
async function printRequisicao(){
  const loc = S.stk.locais[rqCar] || {}; const feito = rqJaEntregue(rqCar, rqIni);
  const ent = {}; if(feito.length) for(const m of feito) ent[m.codigo] = (ent[m.codigo] || 0) + Number(m.qtd);
  const dev = rqDev(rqCar); const devC = new Set(dev.map(x => x.c));
  const linhas = rqLinhas(rqCar, rqIni).filter(x => x.pedir > 0 || ent[x.c] || (x.gasto > 0 && !devC.has(x.c)));
  await printHtml(reqDocHtml({ num: rqNum(rqIni, rqCar), ini: rqIni, estado: feito.length ? "Entregue a " + fmtDate(feito[0].data) : "Por entregar", destino: loc.nome || "", quem: loc.tecnico ? nm(loc.tecnico) : "", linhas, ent, obs: val("rq_obs"), dev }));
}
function openLocStock(id){
  const l = S.stk.locais[id]; if(!l) return;
  const q = stockQty()[id] || {}; const lot = l.lotacao || {}; const temLot = l.tipo === "carrinha" && Object.keys(lot).length;
  const arts = stkArtigos();
  const linhas = arts.map(a => ({ a, v: q[a.codigo] || 0, lot: lot[a.codigo] != null ? Number(lot[a.codigo]) : null, min: id === "principal" ? Number(a.minimo) || 0 : null }));
  openSheet(`${esc(l.nome)} <span class="mono" style="font-weight:500;color:var(--muted)">${numTxt(linhas.reduce((s, x) => s + x.v, 0))} un.</span>`, `
    ${l.tipo === "carrinha" ? `<div class="part" style="gap:8px;margin-bottom:8px"><span class="n">Técnico <span class="mono" style="color:var(--muted);font-size:12px">${esc(l.matricula || "")}</span></span><select onchange="setCarTec('${l.id}', this.value)" style="max-width:60%;border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--kb-ffffff,#fff)"><option value="">— Sem técnico —</option>${pessoasAgrupadas(l.tecnico)}</select></div>
      <div style="font-size:12.5px;color:var(--muted);margin:-4px 0 8px">O material das ordens concluídas sai da carrinha do técnico atribuído.</div>` : ""}
    <div class="fchips"><button type="button" class="fc on" onclick="zVer(0,this,'.lsz')">Com stock</button><button type="button" class="fc" onclick="zVer(1,this,'.lsz')">Todos <small>${linhas.length}</small></button></div>
    <table class="stk rc"><thead><tr><th>Material</th><th>Tem</th>${temLot ? "<th>Lotação</th><th>Falta</th>" : ""}${id === "principal" ? "<th>Mín.</th>" : ""}</tr></thead><tbody>
    ${linhas.map(x => { const falta = x.lot != null ? Math.max(0, x.lot - x.v) : 0; const red = x.v < 0 || (x.min != null && x.v < x.min);
      const z = !x.v && !falta && !red;
      return `<tr onclick="openStockArt('${esc(x.a.codigo)}')" style="cursor:pointer${z ? ";display:none" : ""}"${z ? ' class="lsz"' : ""}><td>${esc(x.a.nome)}</td><td class="mono" style="font-weight:700;${red ? "color:var(--kt-b42318,#b42318)" : x.v ? "" : "color:#bbb;font-weight:400"}">${numTxt(x.v)}</td>${temLot ? `<td class="mono" style="color:var(--muted)">${x.lot != null ? numTxt(x.lot) : ""}</td><td class="mono" style="${falta ? "color:var(--amber);font-weight:700" + (";background:var(--amber-bg)") : "color:#bbb"}">${falta ? numTxt(falta) : ""}</td>` : ""}${id === "principal" ? `<td class="mono" style="color:var(--muted)">${numTxt(x.min)}</td>` : ""}</tr>`; }).join("")}
    </tbody></table>
    <div class="actions"><button class="btn" onclick="openRegContagem('${id}')"><i class=ico-check></i>Registar contagem</button><button class="btn" onclick="ctPrintLoc('${id}')"><i class=ico-print></i>Folha de contagem</button></div>`);
}
function openStockTudo(){
  const Q = stockQty(); const locs = locaisList(); const arts = stkArtigos(); const shown = locs; const stkLoc = "";
  const tot = c => locs.reduce((s, l) => s + ((Q[l.id] || {})[c] || 0), 0);
  openSheet("Stock — todos os locais", `<div class="fchips"><button type="button" class="fc on" onclick="zVer(0,this,'.lsz')">Com stock</button><button type="button" class="fc" onclick="zVer(1,this,'.lsz')">Todos <small>${arts.length}</small></button></div>  <div style="overflow-x:auto"><table class="stk"><thead><tr><th style="text-align:left">Artigo</th>${shown.map(l => `<th title="${esc(l.nome)}">${esc(locCurto(l))}</th>`).join("")}${stkLoc ? "" : "<th>Total</th>"}<th>Mín.</th></tr></thead><tbody>
    ${arts.map(a => { const arm = (Q.principal || {})[a.codigo] || 0; const low = arm < (Number(a.minimo) || 0); const z = !low && locs.every(l => !((Q[l.id] || {})[a.codigo] || 0));
      return `<tr onclick="openStockArt('${esc(a.codigo)}')" style="cursor:pointer${z ? ";display:none" : ""}"${z ? ' class="lsz"' : ""}><td style="text-align:left">${esc(a.nome)}<div class="mono" style="font-size:11px;color:var(--muted)">${esc(a.codigo)}</div></td>${shown.map(l => { const v = (Q[l.id] || {})[a.codigo] || 0; return `<td class="mono" style="${v < 0 ? "color:var(--kt-b42318,#b42318);font-weight:700" : l.id === "principal" && low ? "color:var(--kt-b42318,#b42318);font-weight:700" : v ? "" : "color:#bbb"}">${numTxt(v)}</td>`; }).join("")}${stkLoc ? "" : `<td class="mono" style="font-weight:700">${numTxt(tot(a.codigo))}</td>`}<td class="mono" style="color:var(--muted)">${numTxt(Number(a.minimo) || 0)}</td></tr>`; }).join("")}
  </tbody></table></div>
`);
}
/* ---------- Folha de contagem: imprime o stock da app de um ou mais locais, com coluna em branco para o que se contar ---------- */
let ctLocs = ["principal", "c5arm"];
function openContagem(){
  if(!VE_STOCK()) return;
  const locs = locaisList(); ctLocs = ctLocs.filter(id => S.stk.locais[id]);
  openSheet("Folha de contagem", `
    <div style="font-size:13px;color:var(--muted);margin-bottom:10px">Escolha os locais a contar. A folha sai com o que a app diz agora e uma coluna em branco para a quantidade contada.</div>
    <div class="chips" style="flex-wrap:wrap">${locs.map(l => `<button class="chip ${ctLocs.includes(l.id) ? "on" : ""}" onclick="ctTog('${l.id}')">${esc(l.nome)}</button>`).join("")}</div>
    <div class="chips" style="margin-top:6px"><button class="chip" onclick="ctSet('arm')">Só armazéns</button><button class="chip" onclick="ctSet('car')">Todas as carrinhas</button></div>
    <div class="actions"><button class="btn pri" onclick="printContagem()" ${ctLocs.length ? "" : "disabled"}><i class=ico-print></i>Imprimir</button></div>`);
}
function ctPrintLoc(id){ ctLocs = [id]; printContagem(); }
function ctTog(id){ ctLocs = ctLocs.includes(id) ? ctLocs.filter(x => x !== id) : [...ctLocs, id]; openContagem(); }
function ctSet(k){ ctLocs = locaisList().filter(l => k === "car" ? l.tipo === "carrinha" : l.tipo !== "carrinha").map(l => l.id); openContagem(); }
function contagemDocHtml(locs){
  const Q = stockQty(); const arts = stkArtigos(); const agora = new Date();
  const hora = String(agora.getHours()).padStart(2, "0") + "h" + String(agora.getMinutes()).padStart(2, "0");
  return `<div class="pr ct"><div class="rq-tit">CONTAGEM DE STOCK</div><div class="rq-sub">${esc(locs.map(l => l.nome).join(" · "))} — valores da app a ${fmtDate(today())}, ${hora}</div>
    <div class="ct-cab"><span>Data da contagem: ____/____/______</span><span>Contado por: ______________________________</span></div>
    <table class="rq-t ct-t"><thead><tr><th class="l">Código</th><th class="l">Material</th>${locs.map(l => `<th class="lc" colspan="2">${esc(locCurto(l))}</th>`).join("")}</tr>
      <tr class="sub"><th></th><th></th>${locs.map(() => "<th>App</th><th>Contado</th>").join("")}</tr></thead>
      <tbody>${arts.map(a => `<tr><td class="l cod">${esc(a.codigo)}</td><td class="l">${esc(a.nome)}</td>${locs.map(l => { const v = (Q[l.id] || {})[a.codigo] || 0; return `<td class="${v < 0 ? "neg" : ""}">${numTxt(v)}</td><td class="cnt"></td>`; }).join("")}</tr>`).join("")}</tbody></table>
    <div class="rq-obs"><b>Observações:</b><div></div><div></div></div>
    ${locs.some(l => arts.some(a => ((Q[l.id] || {})[a.codigo] || 0) < 0)) ? `<div class="ct-nota">Os valores a vermelho estão negativos na app: falta registar uma carga ou corrigir com um ajuste.</div>` : ""}
    <div class="rq-ass"><div>Quem contou</div><div>Validado por</div></div></div>`;
}
async function printContagem(){
  const locs = locaisList().filter(l => ctLocs.includes(l.id)); if(!locs.length) return;
  // no máximo 4 locais por folha, para as colunas caberem
  const pags = []; for(let i = 0; i < locs.length; i += 4) pags.push(contagemDocHtml(locs.slice(i, i + 4)));
  await printHtml(pags.join('<div class="pb"></div>'));
}
/* ---------- Registar contagem: escreve-se o que se contou e a app faz os ajustes da diferença ---------- */
let rcLoc = "principal", rcVal = {}, rcData = "";
function rcDifs(){
  const Q = (stockQty()[rcLoc]) || {};
  return stkArtigos().filter(a => rcVal[a.codigo] !== undefined && rcVal[a.codigo] !== "").map(a => { const app = Q[a.codigo] || 0, cont = Number(String(rcVal[a.codigo]).replace(",", ".")); return { c: a.codigo, nome: a.nome, app, cont, d: Math.round((cont - app) * 100) / 100 }; });
}
function openRegContagem(loc){
  if(!VE_STOCK()) return;
  return openRegContagemNovo(loc);
}
function rcSet(c, v, app){
  rcVal[c] = v.trim(); const el = document.getElementById("rcd_" + c); if(!el) return;
  if(rcVal[c] === "" || isNaN(Number(rcVal[c].replace(",", ".")))){ el.textContent = ""; return; }
  const d = Math.round((Number(rcVal[c].replace(",", ".")) - app) * 100) / 100;
  if(el.classList.contains("dif")){ el.textContent = d === 0 ? "certo" : (d > 0 ? "+" : "") + numTxt(d); el.className = "dif " + (d === 0 ? "z" : d > 0 ? "p" : "n"); return; }
  el.textContent = (d > 0 ? "+" : "") + numTxt(d); el.style.color = d === 0 ? "var(--muted)" : d > 0 ? "var(--green)" : "#b42318";
}
function rcRever(){
  const L = rcDifs(); if(L.some(x => isNaN(x.cont) || x.cont < 0)){ toast("Há quantidades inválidas."); return; }
  if(!L.length){ toast("Escreva pelo menos uma quantidade contada."); return; }
  const mud = L.filter(x => x.d !== 0);
  openSheet("Confirmar contagem", `
    <div style="font-size:14px;margin-bottom:8px"><b>${esc(locNome(rcLoc))}</b> · contagem de ${fmtDate(rcData)} · ${L.length} material(ais) contado(s)</div>
    ${mud.length ? `<table class="stk rc"><thead><tr><th style="text-align:left">Material</th><th>App</th><th>Contado</th><th>Ajuste</th></tr></thead><tbody>
      ${mud.map(x => `<tr><td style="text-align:left">${esc(x.nome)}</td><td class="mono">${numTxt(x.app)}</td><td class="mono">${numTxt(x.cont)}</td><td class="mono" style="font-weight:700;color:${x.d > 0 ? "var(--green)" : "#b42318"}">${x.d > 0 ? "+" : ""}${numTxt(x.d)}</td></tr>`).join("")}</tbody></table>`
      : `<div class="note"><i class=ico-check></i> Tudo certo: o que contou é igual ao que a app tem. Não há nada a ajustar.</div>`}
    ${L.length > mud.length && mud.length ? `<div style="font-size:13px;color:var(--muted);margin-top:6px">${L.length - mud.length} material(ais) já estavam certos.</div>` : ""}
    <div class="actions"><button class="btn" onclick="openRegContagem()">‹ Voltar</button>${mud.length ? `<button class="btn pri" onclick="rcGuardar()">Confirmar ajustes</button>` : ""}</div>`);
}
async function rcGuardar(){
  const mud = rcDifs().filter(x => x.d !== 0); if(!mud.length) return;
  const obs = "Contagem " + fmtDate(rcData);
  const rows = mud.map(x => ({ tipo: "ajuste", data: rcData, codigo: x.c, qtd: Math.abs(x.d), origem: x.d < 0 ? rcLoc : null, destino: x.d > 0 ? rcLoc : null, obs }));
  const { data, error } = await sb.from("stock_mov").insert(rows).select(); if(error) return writeErr(error);
  S.stk.mov.push(...(data || []).map(fromRow));
  toast(`${locNome(rcLoc)}: ${mud.length} ajuste(s) feitos.`); rcVal = {}; closeSheet(); render();
}
/* ---------- novo trabalho feito no local (formulário único) ---------- */
let twLines = [], twFotos = [];
/* ---------- "Estou neste prédio": escolhe o prédio pela localização do telemóvel ---------- */
// A posição só serve para escolher o prédio; não fica guardada nada sobre a pessoa.
// Se o prédio ainda não tinha a posição confirmada no local, o telemóvel ensina-a (fica no prédio, não na pessoa).
let POS_AQUI = null;
const distM = (a, b, c, d) => { const k = Math.PI / 180, x = (d - b) * k * Math.cos((a + c) / 2 * k), y = (c - a) * k; return Math.sqrt(x * x + y * y) * 6371000; };
const LIM_GEO = { local: 200, morada: 300, rua: 500 };
function aquiBox(){ return `<div id="aquiBox" class="aqui"><button type="button" class="btn sm" onclick="detetarPredio()"><i class=ico-pin></i>Estou neste prédio</button><span class="muted" id="aquiTxt">Escolhe o prédio pela localização do telemóvel.</span></div>`; }
function detetarPredio(auto){
  const t = document.getElementById("aquiTxt"); if(!t) return;
  if(!navigator.geolocation){ t.textContent = "Este aparelho não dá a localização."; return; }
  t.textContent = "A ver onde está…";
  navigator.geolocation.getCurrentPosition(p => {
    const t2 = document.getElementById("aquiTxt"); if(!t2) return;
    const la = p.coords.latitude, lo = p.coords.longitude, ac = p.coords.accuracy || 999;
    POS_AQUI = { la, lo, ac };
    const perto = Object.values(S.condos).filter(c => temGeo(c)).map(c => ({ c, d: distM(la, lo, c.lat, c.lon) })).sort((a, b) => a.d - b.d);
    if(!perto.length){ t2.textContent = "Os prédios ainda não têm localização. Procure pelo nome."; return; }
    const m = x => x.d < 1000 ? Math.round(x.d / 10) * 10 + " m" : (x.d / 1000).toFixed(1).replace(".", ",") + " km";
    const p0 = perto[0], lim = (LIM_GEO[p0.c.geoFonte] || 0) + Math.min(ac, 150);
    const segundo = perto[1] && perto[1].d - p0.d < 40 && perto[1].d < lim;
    if(p0.d <= lim && !segundo){
      escolherCondo(p0.c.id);
      t2.innerHTML = `<b>${esc(p0.c.codigo || "")} ${esc(p0.c.nome)}</b> · a ${m(p0)}. Se não for este, procure abaixo.`;
      return;
    }
    const opc = perto.slice(0, 4).filter(x => x.d < 3000);
    if(!opc.length){ t2.textContent = "Não há nenhum prédio perto daqui. Procure pelo nome."; return; }
    t2.innerHTML = `Mais perto daqui:` + opc.map(x => `<button type="button" class="schip" onclick="escolherCondo('${x.c.id}');document.getElementById('aquiTxt').innerHTML='<b>'+this.dataset.n+'</b>'" data-n="${esc((x.c.codigo || "") + " " + x.c.nome)}">${esc(x.c.codigo || "")} ${esc(x.c.nome)} <span class="muted">· ${m(x)}</span></button>`).join("");
  }, e => { const t2 = document.getElementById("aquiTxt"); if(t2) t2.textContent = e && e.code === 1 ? "A localização está bloqueada para a app. Ative-a nas definições do telemóvel, ou procure pelo nome." : "Não foi possível saber a localização. Procure pelo nome."; },
  { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}
function autoDetetar(){
  POS_AQUI = null;
  try{ if(navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "geolocation" }).then(r => { if(r.state === "granted") detetarPredio(true); }).catch(() => {}); }catch(_){}
}
async function ensinarPosicao(cid){
  const c = S.condos[cid]; if(!POS_AQUI || !c || c.geoFonte === "local" || POS_AQUI.ac > 60) return;
  { const h = horaAgora(); if(h >= "12:00" && h < "14:30") return; }   // à hora de almoço o técnico pode estar a registar do restaurante
  if(temGeo(c) && distM(POS_AQUI.la, POS_AQUI.lo, c.lat, c.lon) > 2000) return; // longe demais da morada: provavelmente não está no prédio
  // se este ponto já é a posição de outro prédio com outro código postal, o técnico não está aqui (ex.: registou vários prédios do mesmo sítio)
  { const cp = x => ((x.morada || "").match(/\d{4}\s*-\s*\d{3}/) || [""])[0].replace(/\s/g, "");
    const meu = cp(c);
    if(Object.values(S.condos).some(o => o.id !== cid && o.geoFonte === "local" && temGeo(o) && distM(POS_AQUI.la, POS_AQUI.lo, o.lat, o.lon) < 150 && (!meu || cp(o) !== meu))) return; }
  try{ await sb.rpc("guardar_posicao_condo", { cid, la: POS_AQUI.la, lo: POS_AQUI.lo }); flushPush(); S.condos[cid] = { ...c, lat: +POS_AQUI.la.toFixed(5), lon: +POS_AQUI.lo.toFixed(5), geoFonte: "local" }; }catch(_){}
}
function openTrabalho(cid){
  return openTrabalhoNovo(cid);
}
function drawTwLines(){ const el = $("#tw_lines"); if(!el) return; el.innerHTML = twLines.map((x, i) => `<div class="part"><span class="n">${esc(x.n)} ${fatTag(x)}</span><span class="mono">× ${numTxt(x.q)}</span><button class="btn sm" onclick="twLines.splice(${i},1);drawTwLines()">✕</button></div>`).join(""); }
function addTwLine(){
  const sel = val("tw_sel"); const q = parseFloat(String(val("tw_qtd")).replace(",", ".")) || 1;
  const fat = lerFat("tw");
  if(sel && sel !== "__outro"){ const m = S.mat[sel]; if(m) twLines.push({ c: m.codigo, n: m.nome, q, ...fat }); }
  else { const n = val("tw_nome"); if(!n){ toast("Escolha o material."); return; } twLines.push({ n, q, ...fat }); $("#tw_nome").value = ""; }
  if($("#tw_sel")) $("#tw_sel").value = ""; if($("#tw_nome") && matList().length) $("#tw_nome").style.display = "none"; $("#tw_qtd").value = ""; drawTwLines(); mpkSync();
}
function twDiasMud(){ const n = lerDias("tw_dias").filter(x => x.m > 0).length; const d = $("#tw_d"); if(d && n > 1 && (parseInt(d.value) || 0) < n) d.value = n; }
// título curto a partir da descrição: primeira frase, até ~60 letras (a descrição completa vai para "Trabalho realizado")
function tituloDe(t){
  t = (t || "").replace(/^[•\-\s]+/, "").trim(); if(!t) return "";
  let f = t.split(/\n|(?<=[.!?])\s/)[0].replace(/^[•\-\s]+/, "").trim().replace(/[.;:,]+$/, "");
  if(f.length > 60){ f = f.slice(0, 60); const k = f.lastIndexOf(" "); if(k > 30) f = f.slice(0, k); f += "…"; }
  return f.charAt(0).toUpperCase() + f.slice(1);
}
/* Comecei no "Novo trabalho": cria logo a ordem em curso e abre-a, já com Pausa e Terminei. O título provisório passa ao que foi feito quando se escreve */
const TW_TIT = "Novo trabalho"; let twFeito = false;
const twTitulo = (o, notas, dias) => o.titulo !== TW_TIT ? "" : tituloDe(notas) || tituloDe((dias || []).map(x => x.n).filter(Boolean)[0]);
async function saveTrabalho(modo){
  if(twFeito) return;   // dois toques seguidos não criam duas ordens
  const concluir = modo === true, comecar = modo === "comecar";
  const smMe = !IS_ADMIN && !!(S.equipa[ME] || {}).soRegistaMaterial;
  const cid = val("f_condo"), desc = val("tw_notas");
  const tit = smMe ? (val("tw_tit") || "Material aplicado") : tituloDe(desc) || (comecar ? TW_TIT : "");
  if(comecar && !cid){ toast("Escolha primeiro o prédio."); return; }
  if(!cid || !tit){ toast("Escolha o prédio e escreva o que foi feito."); return; }
  if(comecar && !desc && !twLines.length && !twFotos.length){ const ja = Object.values(S.ots).find(o => { const c = o.tecnico === ME && o.titulo === TW_TIT && condoOf(o) === cid && ativa(o) && ccLer(o.id); return c && !c.f; }); if(ja){ openOt(ja.id); toast("Já tinha começado um trabalho neste prédio."); return; } }
  ensinarPosicao(cid);
  if(val("tw_qtd") || (val("tw_sel") && val("tw_sel") !== "__outro") || val("tw_nome")) addTwLine();
  const so = !!($("#tw_so") || {}).checked;
  const twDias = so ? [] : lerDias("tw_dias").filter(x => x.m > 0);
  const tempo = twDias.reduce((a, x) => a + x.m, 0);
  if(concluir && !so && !tempo && !twLines.length){ toast("Indique o tempo gasto ou o material usado."); return; }
  const exBtn = document.querySelector("#tw_extra button.on"); const extra = so || !exBtn ? "" : exBtn.dataset.k;
  const t = today(), now = nowIso();
  const o = { id: newId(), titulo: tit, condoId: cid, equipId: "", zona: val("tw_zona"), tecnico: ME, tipo: "corretiva", prioridade: "media", estado: concluir ? "concluida" : "curso",
    data: t, descricao: "", solicitante: "", checklist: [], pecas: twLines.slice(), fotos: [], notas: val("tw_notas"), tempo, ...(S.diasCol && (twDias.length > 1 || twDias.some(x => x.i)) ? { dias: twDias } : {}),
    deslocacoes: so ? 0 : Math.max(0, parseInt(val("tw_d")) || 0), soMaterial: so, criada: t, criadaEm: now, criadoPor: ME, atribuida: t, atribuidaEm: now, atribuidoPor: ME,
    ...(concluir ? { concluida: t, concluidaEm: now, concluidoPor: ME } : {}), ...(Object.values(S.ots).some(x => "extra" in x) || extra ? { extra } : {}) };
  const fotos = twFotos.slice();
  twFeito = true; put("ots", o);
  if(comecar){ ccComecei(o.id); closeSheet(); render(); openOt(o.id); const b = document.getElementById("cc_box"); if(b) b.scrollIntoView({ block: "center" }); } else closeSheet();
  if(!comecar) toast(concluir ? "Trabalho concluído e registado." : "Trabalho guardado — pode acabá-lo depois.");
  if(fotos.length){ await new Promise(r => setTimeout(r, 800)); await addFotos(o.id, { files: fotos, set value(v){} }); }
}
/* ---------- saída direta do armazém para um prédio ---------- */
// Cria uma ordem concluída "Entrega de material" (só material) atribuída a quem regista;
// sem carrinha associada, o material sai do armazém principal e entra nos relatórios do prédio.
function openSaidaDireta(editId){
  return openSaidaDiretaNovo(editId);
}
function origemEntrega(v){
  const car = v && v !== "principal" && v !== "c5arm"; const l = $("#mv_quem_l"); if(l) l.textContent = car ? "Técnico *" : "Quem levou *";
  const q = $("#mv_quem"); if(q){ q.placeholder = car ? "Técnico que aplicou o material (folha em papel)" : "Nome de quem levantou o material";
    const loc = S.stk.locais[v]; if(car && loc && !q.value){ const t = loc.tecnico ? nm(loc.tecnico) : (loc.nome.split("—")[1] || "").trim(); if(t && t !== "—") q.value = t; } }
}
async function saveSaidaDireta(editId){
  const ed = editId ? S.ots[editId] : null;
  if(editId && (!ed || !entregaAberta(ed))){ toast("Passaram mais de 24 horas — já não é possível corrigir."); closeSheet(); return; }
  const cid = val("f_condo"); if(!cid){ toast("Escolha o prédio."); return; }
  if(val("mv_qtd")) addMovLine("saida");
  if(!movLines.length){ toast("Acrescente pelo menos um artigo."); return; }
  if(!val("mv_quem")){ toast("Indique quem levou o material."); $("#mv_quem").focus(); return; }
  const d = val("mv_data") || today(); const obs = val("mv_obs");
  const pecas = movLines.map(x => ({ c: x.c, n: (S.mat[x.c] || {}).nome || x.c, q: x.q }));
  const quemEntregou = ed ? ed.criadoPor : ME;
  const origem = VE_STOCK() && $("#mv_origem") ? val("mv_origem") : ((ed && ed.origemStock) || "");
  const daCarrinha = origem && origem !== "principal" && origem !== "c5arm";
  const locN = origem ? (S.stk.locais[origem] || {}).nome || "" : "";
  const o = { id: ed ? ed.id : newId(), titulo: "Entrega de material", condoId: cid, equipId: "", zona: "", tecnico: ME, tipo: "corretiva", prioridade: "media", estado: "concluida",
    data: d, descricao: daCarrinha ? "Material aplicado por " + val("mv_quem") + " a partir da " + locN.replace(/ —.*$/, "") + " (folha em papel).\nRegistado por " + nm(quemEntregou) + "." + (obs ? "\n" + obs : "")
      : "Material levantado no escritório por " + val("mv_quem") + ".\nEntregue por " + nm(quemEntregou) + "." + (obs ? "\n" + obs : ""), solicitante: val("mv_quem"), checklist: [], pecas, fotos: [], notas: obs, tempo: 0,
    deslocacoes: 0, soMaterial: true, criada: today(), criadaEm: nowIso(), criadoPor: ME, atribuida: today(), atribuidaEm: nowIso(), atribuidoPor: ME,
    concluida: d, concluidaEm: nowIso(), concluidoPor: ME };
  if(origem && origem !== "principal") o.origemStock = origem; else if(ed && ed.origemStock) o.origemStock = "";
  if(ed){ Object.assign(o, { numero: ed.numero, tecnico: ed.tecnico, criada: ed.criada, criadaEm: ed.criadaEm, criadoPor: ed.criadoPor, atribuida: ed.atribuida, atribuidaEm: ed.atribuidaEm, atribuidoPor: ed.atribuidoPor });
    const ant = (ed.notas || "").match(/\[Corrigida por[^\]]*\]/g) || [];
    o.notas = [obs, ...ant, "[Corrigida por " + nm(ME) + " em " + fmtDate(today()) + " às " + new Date().toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }) + "]"].filter(Boolean).join("\n"); }
  closeSheet(); toast(ed ? "A guardar a correção…" : "A registar a entrega…");
  await put("ots", o);
  if(VE_STOCK()) setTimeout(() => stockChanged(), 1500);
  guiaPronta(o.id);
}
/* ---------- ficha do artigo ---------- */
function openStockArt(c){
  const a = stkArtigos().find(x => x.codigo === c); if(!a) return;
  const Q = stockQty(); const locs = locaisList();
  const usado = S.stk.mov.filter(m => m.codigo === c && m.tipo === "servico");
  const porPredio = {}; for(const m of usado){ porPredio[m.condoId] = (porPredio[m.condoId] || 0) + Number(m.qtd); }
  openSheet(esc(a.nome), `
    <div class="panel"><div class="parts">${locs.map(l => `<div class="part"><span class="n">${esc(l.nome)}</span><span class="mono">${numTxt((Q[l.id] || {})[c] || 0)}</span></div>`).join("")}
      <div class="part" style="border-top:1px solid var(--line);padding-top:6px;font-weight:700"><span class="n">Total</span><span class="mono">${numTxt(locs.reduce((s, l) => s + ((Q[l.id] || {})[c] || 0), 0))}</span></div></div></div>
    <div class="grid2"><label class="f"><span>Stock mínimo no armazém</span><input id="sa_min" inputmode="decimal" value="${numTxt(Number(a.minimo) || 0)}"></label>
    <label class="f"><span>Custo médio (€)</span><input id="sa_custo" inputmode="decimal" value="${a.custo !== "" && a.custo != null ? String(Math.round(Number(a.custo) * 100) / 100).replace(".", ",") : ""}"></label></div>
    ${""}
    ${(() => { const v = vendasPeriodo("tudo", c); return v.q ? `<div class="panel"><div class="parts"><div class="part"><span class="n">Aplicado em obra</span><span class="mono">${numTxt(v.q)}</span></div><div class="part"><span class="n">Total vendido</span><span class="mono">${eur(v.venda)}</span></div><div class="part"><span class="n">Custo estimado</span><span class="mono">${eur(v.custo)}</span></div><div class="part" style="font-weight:700"><span class="n">Margem estimada</span><span class="mono">${eur(v.margem)}</span></div></div></div>` : ""; })()}
    ${Object.keys(porPredio).length ? `<h3>Aplicado por prédio (pela app)</h3><div class="panel"><div class="parts">${Object.entries(porPredio).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<div class="part"><span class="n">${esc(cName(k))}</span><span class="mono">${numTxt(v)}</span></div>`).join("")}</div></div>` : ""}
    <div class="ofoot"><button class="btn" onclick="closeSheet();openMov('compra','${esc(c)}')">+ Compra</button><button class="btn" onclick="closeSheet();openMov('carga','${esc(c)}')"><i class=ico-van></i>Carga</button><button class="btn pri" onclick="saveStockArt('${esc(c)}')">Guardar</button></div>`);
}
async function saveStockArt(c){
  const minimo = parsePrice(val("sa_min")); const custo = val("sa_custo") ? parsePrice(val("sa_custo")) : null;
  if(minimo === null){ toast("Mínimo inválido."); return; }
  const { error } = await sb.from("stock_artigos").upsert({ codigo: c, minimo, custo }); if(error) return writeErr(error);
  S.stk.art[c] = { ...(S.stk.art[c] || {}), codigo: c, minimo, custo }; closeSheet(); render(); toast("Guardado.");
}
/* ---------- exportar ---------- */
function stockExport(){
  const cell = v => `"${String(v ?? "").replace(/"/g, '""')}"`; const n = v => String(Math.round((Number(v) || 0) * 100) / 100).replace(".", ",");
  const Q = stockQty(); const locs = locaisList(); const arts = stkArtigos();
  const head = ["Código", "Descrição", ...locs.map(l => l.nome), "Total", "Stock mínimo", "Estado", "Custo médio (€)", "Valor a custo (€)"];
  const rows = arts.map(a => { const t = locs.reduce((s, l) => s + ((Q[l.id] || {})[a.codigo] || 0), 0); const arm = (Q.principal || {})[a.codigo] || 0;
    return [a.codigo, a.nome, ...locs.map(l => n((Q[l.id] || {})[a.codigo] || 0)), n(t), n(a.minimo), arm < (Number(a.minimo) || 0) ? "REPOR" : "OK", a.custo !== "" && a.custo != null ? n(a.custo) : "", a.custo !== "" && a.custo != null ? n(t * Number(a.custo)) : ""].map(cell).join(";"); });
  const mh = ["Data", "Tipo", "Código", "Descrição", "Quantidade", "De", "Para", "Ordem", "Edifício", "Fornecedor", "Documento", "Preço compra unit. (€)", "Preço venda unit. (€)", "Total vendido (€)", "Custo estimado (€)", "Margem estimada (€)", "Observações", "Registado por"];
  const mr = S.stk.mov.slice().sort((a,b) => (a.data||"").localeCompare(b.data||"") || a.id - b.id).map(m => [fmtDate(m.data), TIPOS_MOV[m.tipo] || m.tipo, m.codigo, (S.mat[m.codigo] || {}).nome || "", n(m.qtd), m.origem ? locNome(m.origem) : "", m.destino ? locNome(m.destino) : "", m.ordemId && S.ots[m.ordemId] ? numOt(S.ots[m.ordemId]) : "", m.condoId ? cName(m.condoId) : "", m.fornecedor, m.documento, m.preco ? n(m.preco) : "", ...(m.tipo === "servico" ? (v => [v.pu === null ? "" : n(v.pu), n(v.venda), n(v.custo), n(v.margem)])(vendaMov(m)) : ["", "", "", ""]), m.obs, m.criadoPor ? nm(m.criadoPor) : ""].map(cell).join(";"));
  const tm = vendasPeriodo("mes"), tt = vendasPeriodo("tudo");
  download(`stock-${today()}.csv`, "﻿" + ["STOCK A " + fmtDate(today()), head.map(cell).join(";"), ...rows, "", "VENDAS", [cell(""), cell("Unidades aplicadas"), cell("Total vendido (€)"), cell("Custo estimado (€)"), cell("Margem estimada (€)")].join(";"), [cell("Este mês"), cell(n(tm.q)), cell(n(tm.venda)), cell(n(tm.custo)), cell(n(tm.margem))].join(";"), [cell("Desde o início"), cell(n(tt.q)), cell(n(tt.venda)), cell(n(tt.custo)), cell(n(tt.margem))].join(";"), "", "MOVIMENTOS", mh.map(cell).join(";"), ...mr].join("\r\n"), "text/csv;charset=utf-8");
}

/* ---------- expor funções usadas no HTML ---------- */
Object.defineProperty(window, 'stkLoc', { get: () => stkLoc, set: v => { stkLoc = v; } }); for(const [k, g, st] of [['matQ', () => matQ, v => { matQ = v; }], ['matSel', () => matSel, v => { matSel = v; }], ['otOrig', () => otOrig, v => { otOrig = v; }], ['condoPend', () => condoPend, v => { condoPend = v; }], ['listMax', () => listMax, v => { listMax = v; }], ['prevF', () => prevF, v => { prevF = v; }], ['prevTec', () => prevTec, v => { prevTec = v; }], ['prevQ', () => prevQ, v => { prevQ = v; }], ['prevOpen', () => prevOpen, v => { prevOpen = v; }]]) Object.defineProperty(window, k, { get: g, set: st });
Object.defineProperty(window, 'czSel', { get: () => czSel, set: v => { czSel = v; } }); Object.defineProperty(window, 'otGrp', { get: () => otGrp, set: v => { otGrp = v; } }); Object.defineProperty(window, 'rcData', { get: () => rcData, set: v => { rcData = v; } }); Object.defineProperty(window, 'stkMovN', { get: () => stkMovN, set: v => { stkMovN = v; } }); Object.defineProperty(window, 'stkTipo', { get: () => stkTipo, set: v => { stkTipo = v; } }); Object.defineProperty(window, 'stkPer', { get: () => stkPer, set: v => { stkPer = v; } }); Object.defineProperty(window, 'stkMovF', { get: () => stkMovF, set: v => { stkMovF = v; } }); Object.defineProperty(window, 'movLines', { get: () => movLines }); Object.defineProperty(window, 'twLines', { get: () => twLines }); Object.defineProperty(window, 'twFotos', { get: () => twFotos });
/* ---------- planeamento semanal (agenda) — em teste: só contas com "ve_plano" ---------- */
const VE_PLANO = () => !!(S.equipa[ME] || {}).vePlano;
const AG_MAX = 3, AG_CAP = 360, AG_MIN = 60, AG_MESMO = 30;
const AG_VIZINHAS = {
  "Freamunde": ["Paços de Ferreira", "Lousada", "Paredes"], "Paços de Ferreira": ["Freamunde", "Paredes", "Lousada"],
  "Paredes": ["Paços de Ferreira", "Freamunde", "Penafiel"], "Penafiel": ["Paredes", "Marco de Canaveses", "Lousada"],
  "Lousada": ["Freamunde", "Paços de Ferreira", "Felgueiras", "Penafiel"], "Felgueiras": ["Lousada", "Vizela"],
  "Vizela": ["Felgueiras"], "Marco de Canaveses": ["Penafiel"], "Porto": [], "Outras": []
};
const AG_MOTIVOS = ["Falta peça / material", "Sem acesso ao local", "Precisa de orçamento", "Não houve tempo", "Outro"];
let AG_SEM = "", AG_SEL = "", AG_TEC = "";
const agSegunda = d => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(y, m - 1, dd); const w = (x.getDay() + 6) % 7; return addDays(d, -w); };
const agDias = s => [0, 1, 2, 3, 4].map(i => addDays(s, i));
const agProxUtil = d => { let x = addDays(d, 1); for(let i = 0; i < 7; i++){ const w = new Date(x + "T12:00").getDay(); if(w !== 0 && w !== 6) return x; x = addDays(x, 1); } return x; };
const agIdade = o => { const c = o.criada || (o.criadaEm || "").slice(0, 10); if(!c) return 0; return Math.max(0, Math.round((new Date(today() + "T12:00") - new Date(c + "T12:00")) / 864e5)); };
const agZona = o => { const c = S.condos[condoOf(o)]; return c ? localidade(c) : "Outras"; };
const agCod = o => { const c = S.condos[condoOf(o)]; return c ? (c.codigo || "") : ""; };
const agPool = tec => Object.values(S.ots).filter(o => o.tecnico === tec && ativa(o) && !o.jaTratada && !isExt(o) && !isEntrega(o));
const agUrg = o => isUrg(o);
const agCmp = (a, b) => (agUrg(b) - agUrg(a)) || (agIdade(b) - agIdade(a));
function agOrdenarDia(lst){
  const porCondo = {}; for(const o of lst){ const k = condoOf(o); (porCondo[k] = porCondo[k] || []).push(o); }
  let grupos = Object.values(porCondo).map(g => g.sort(agCmp));
  const ini = { lat: 41.2888, lon: -8.3405 };
  const out = []; let pos = ini;
  while(grupos.length){
    let best = 0, bd = Infinity;
    grupos.forEach((g, i) => { const c = S.condos[condoOf(g[0])]; const d = temGeo(c) && pos ? distM(pos.lat, pos.lon, +c.lat, +c.lon) : 5e7 - agIdade(g[0]); if(d < bd){ bd = d; best = i; } });
    const g = grupos.splice(best, 1)[0]; out.push(...g);
    const c = S.condos[condoOf(g[0])]; if(temGeo(c)) pos = { lat: +c.lat, lon: +c.lon };
  }
  return out;
}
function agSugerir(){
  if(!(IS_ADMIN && VE_PLANO())) return;
  const sem = AG_SEM || agSegunda(today()); const dias = agDias(sem).filter(d => d >= today());
  if(!dias.length){ toast("Esta semana já passou."); return; }
  let n = 0;
  for(const t of tecsOnly()){
    const fixas = agPool(t.id).filter(o => o.agendaFixa);
    const pool = agPool(t.id).filter(o => !o.agendaFixa && !(o.agendaDia && o.agendaDia < sem));
    const resto = pool.slice().sort(agCmp); const plano = {};
    dias.forEach((d, di) => {
      if(!resto.length) return;
      // zona do dia: a da ocorrência mais antiga (no 1.º dia, a da urgente mais antiga, se houver)
      const chefe = resto.slice().sort((a, b) => agIdade(b) - agIdade(a))[0];
      const zona = agZona(chefe);
      const ordemZonas = [zona, ...(AG_VIZINHAS[zona] || [])];
      let cap = AG_CAP; const dia = []; const condosDia = new Set(); const max = Math.max(0, AG_MAX - fixas.filter(o => o.agendaDia === d).length);
      for(const z of ordemZonas){
        const daZona = resto.filter(o => agZona(o) === z && !dia.includes(o)).sort((a, b) => agIdade(b) - agIdade(a));
        for(const o of daZona){ if(dia.length >= max) break; dia.push(o); condosDia.add(condoOf(o)); }
        if(dia.length >= max) break;
      }
      for(const o of dia) resto.splice(resto.indexOf(o), 1);
      plano[d] = agOrdenarDia(dia);
    });
    const novo = {}; for(const [d, lst] of Object.entries(plano)) lst.forEach((o, i) => { novo[o.id] = [d, i + 1]; });
    for(const o of pool){
      const nv = novo[o.id];
      if(nv){ if(o.agendaDia !== nv[0] || Number(o.agendaOrdem) !== nv[1]){ updOt(o.id, { agendaDia: nv[0], agendaOrdem: nv[1] }, true); n++; } }
      else if(o.agendaDia && o.agendaDia >= dias[0]){ updOt(o.id, { agendaDia: "", agendaOrdem: "" }, true); n++; }
    }
  }
  render(); toast(n ? "Plano sugerido. Ajuste o que quiser." : "O plano já estava assim.");
}
// "Limpar semana" pede um segundo toque (tira as tarefas de todos os técnicos)
function agLimparArm(b){
  if(b.dataset.arm){ agLimpar(); return; }
  b.dataset.arm = "1"; b.textContent = "Tirar todas desta semana? Toque outra vez para confirmar";
  setTimeout(() => { if(b.isConnected){ delete b.dataset.arm; b.textContent = "Limpar semana"; } }, 4000);
}
function agLimpar(){
  const sem = AG_SEM || agSegunda(today()); const dias = agDias(sem);
  let n = 0, f = 0; for(const o of Object.values(S.ots)) if(ativa(o) && dias.includes(o.agendaDia)){ if(o.agendaFixa){ f++; continue; } updOt(o.id, { agendaDia: "", agendaOrdem: "" }, true); n++; }
  render(); toast(n + " retiradas do plano desta semana." + (f ? " " + f + " marcadas pelos técnicos ficaram." : ""));
}
function agSemana(delta){ AG_SEM = addDays(AG_SEM || agSegunda(today()), 7 * delta); AG_SEL = ""; render(); }
function agTec(t){ AG_TEC = t; render(); }
function agSel(id){ AG_SEL = AG_SEL === id ? "" : id; render(); }
function agPor(id, tec, dia){
  const o = S.ots[id]; if(!o) return;
  const lst = Object.values(S.ots).filter(x => x.id !== id && x.tecnico === tec && x.agendaDia === dia).sort((a, b) => (a.agendaOrdem || 0) - (b.agendaOrdem || 0));
  const patch = { agendaDia: dia, agendaOrdem: lst.length + 1 }; if(o.agendaFixa && dia !== o.agendaDia) patch.agendaFixa = false;
  if(o.tecnico !== tec){ Object.assign(patch, { tecnico: tec, atribuida: today(), atribuidaEm: nowIso(), atribuidoPor: ME }); }
  updOt(id, patch, true); AG_SEL = ""; render();
  toast(o.tecnico !== tec ? "Passou para " + nm(tec) + " — " + fmtDate(dia) : "Marcada para " + fmtDate(dia));
}
function agCelula(tec, dia){ if(AG_SEL) agPor(AG_SEL, tec, dia); }
function agTirar(id){ updOt(id, { agendaDia: "", agendaOrdem: "", ...(S.ots[id] && S.ots[id].agendaFixa ? { agendaFixa: false } : {}) }, true); AG_SEL = ""; render(); toast("Retirada do plano."); }
function agDrop(ev, tec, dia){ ev.preventDefault(); const id = ev.dataTransfer.getData("text/plain"); if(id) agPor(id, tec, dia); }
function agChip(o, sel){
  const idade = agIdade(o); const cls = agUrg(o) ? "ag-u" : idade > 30 ? "ag-a" : "";
  const adi = Number(o.agendaAdiada) > 0 ? ` <span class="ag-adi" title="${esc(o.agendaMotivo || "")}">adiada ${o.agendaAdiada}x</span>` : "";
  const feita = o.estado === "concluida" ? " ag-ok" : "";
  const pin = o.agendaFixa ? `<span class="ag-pin" title="Marcada pelo técnico">📌</span>` : "";
  return `<div class="ag-chip ${cls}${feita}${sel === o.id ? " ag-sel" : ""}" draggable="true" ondragstart="event.dataTransfer.setData('text/plain','${o.id}')" onclick="event.stopPropagation();agSel('${o.id}')" title="${esc(cName(condoOf(o)))} · ${idade} dias${o.agendaFixa ? " · marcada pelo técnico" : ""}">${pin}${esc(agCod(o))} ${esc(o.titulo || "")}${idade > 30 && !agUrg(o) ? ` · ${idade} d` : ""}${adi}</div>`;
}
function viewPlano(){
  if(!(IS_ADMIN && VE_PLANO())) return "";
  const sem = AG_SEM || (AG_SEM = agSegunda(today())); const dias = agDias(sem);
  const DS = ["Seg", "Ter", "Qua", "Qui", "Sex"];
  const tecs = tecsOnly();
  const naSemana = Object.values(S.ots).filter(o => dias.includes(o.agendaDia));
  const fechadas = naSemana.filter(o => o.estado === "concluida").length;
  const adiadas = Object.values(S.ots).filter(o => ativa(o) && Number(o.agendaAdiada) >= 2).length;
  const porPlanear = tecs.reduce((a, t) => a + agPool(t.id).filter(o => !dias.includes(o.agendaDia)).length, 0);
  const sel = AG_SEL && S.ots[AG_SEL];
  const doDia = (tid, d) => Object.values(S.ots).filter(o => o.tecnico === tid && o.agendaDia === d).sort((a, b) => (a.agendaOrdem || 0) - (b.agendaOrdem || 0));
  const resto = tid => agPool(tid).filter(o => !dias.includes(o.agendaDia)).length;
  const linhas = tecs.map(t => {
    const cel = dias.map(d => {
      const lst = doDia(t.id, d);
      const zonas = [...new Set(lst.map(agZona))].join(", ");
      return `<div class="ag-cel${sel ? " ag-alvo" : ""}${d === today() ? " ag-hoje" : ""}" ondragover="event.preventDefault()" ondrop="agDrop(event,'${t.id}','${d}')" onclick="agCelula('${t.id}','${d}')">
        <div class="ag-z">${esc(zonas) || "&nbsp;"}${lst.length ? ` <span>${lst.length}/${AG_MAX}</span>` : ""}</div>${lst.map(o => agChip(o, AG_SEL)).join("")}</div>`;
    }).join("");
    return `<div class="ag-tec"><b>${esc(t.nome)}</b><small>${resto(t.id)} por planear</small></div>${cel}`;
  }).join("");
  /* Telemóvel: escolhe-se o técnico e vê-se a semana dele, um dia por linha */
  const tecM = tecs.find(t => t.id === AG_TEC) || tecs[0];
  const livresDe = tid => agPool(tid).filter(o => !dias.includes(o.agendaDia)).sort((a, b) => agIdade(b) - agIdade(a));
  const mob = !tecM ? "" : `<div class="ag-mob">
    <div class="ag-tecs">${tecs.map(t => `<button class="ag-tb${t.id === tecM.id ? " on" : ""}" onclick="agTec('${t.id}')">${esc(t.nome)}<small>${resto(t.id)}</small></button>`).join("")}</div>
    <div class="ag-sem">${dias.map((d, i) => { const lst = doDia(tecM.id, d); const zonas = [...new Set(lst.map(agZona))].join(", "); const hoje = d === today();
      return `<div class="ag-row${hoje ? " ag-hoje" : ""}${sel ? " ag-alvo" : ""}" onclick="agCelula('${tecM.id}','${d}')"><div class="ag-rd"><span>${hoje ? "Hoje" : DS[i]}</span><b>${d.slice(8)}/${d.slice(5, 7)}</b></div><div>${lst.length
        ? `<div class="ag-z"><span>${esc(zonas)}</span><span>${lst.length}/${AG_MAX}</span></div>${lst.map(o => agChip(o, AG_SEL)).join("")}`
        : `<div class="ag-vazio">${sel ? "Toque para pôr aqui" : "Livre"}</div>`}</div></div>`; }).join("")}</div>
    <h3>Por planear · ${esc(tecM.nome)}</h3>${(l => l.length ? `<div class="ag-livre">${l.slice(0, 60).map(o => agChip(o, AG_SEL)).join("")}${l.length > 60 ? `<div class="ag-z">+ ${l.length - 60}</div>` : ""}</div>` : `<div class="list">${emptyBox("Está tudo planeado.")}</div>`)(livresDe(tecM.id))}
  </div>`;
  const livres = tecs.map(t => { const l = agPool(t.id).filter(o => !dias.includes(o.agendaDia)).sort((a, b) => agIdade(b) - agIdade(a)); return l.length ? `<div class="ag-livre"><div class="ag-z">${esc(t.nome)} · ${l.length}</div>${l.slice(0, 40).map(o => agChip(o, AG_SEL)).join("")}${l.length > 40 ? `<div class="ag-z">+ ${l.length - 40}</div>` : ""}</div>` : ""; }).join("");
  {
    const tl = tecs.map(t => [t, livresDe(t.id)]).filter(([, l]) => l.length);
    const tSel = (tl.find(([t]) => t.id === AG_TEC) || tl[0] || [])[0];
    const lSel = tSel ? livresDe(tSel.id) : [];
    const pil = (n, l) => `<div class="agp"><b>${n}</b><span>${l}</span></div>`;
    return `<div class="pnov plan"><h2>Planeamento <span class="pill" style="font-size:12px">em teste</span></h2>
  <div class="actions" style="margin:2px 0 8px;flex-wrap:wrap"><button class="btn sm" onclick="agSemana(-1)">‹</button><b style="align-self:center">Semana de ${fmtDate(dias[0])} a ${fmtDate(dias[4])}</b><button class="btn sm" onclick="agSemana(1)">›</button>
    <span style="display:flex;gap:6px;margin-left:10px">${pil(naSemana.length, "planeadas")}${pil(fechadas, "fechadas")}${pil(adiadas, "adiadas 2+")}${pil(porPlanear, "por planear")}</span>
    <span class="sp"></span><button class="btn sm dark" onclick="agSugerir()">Sugerir plano</button></div>
  ${sel ? `<div class="note ag-barra"><span>Selecionada: <b>${esc(agCod(sel))} ${esc(sel.titulo || "")}</b> — toque num dia para a mudar${sel.agendaFixa ? `<br><small>📌 Marcada por ${esc(nm(sel.tecnico))}. O «Sugerir plano» e o «Limpar semana» não lhe mexem.</small>` : ""}${sel.agendaMotivo ? `<br><small>${/^Combinado:/.test(sel.agendaMotivo) ? "" : "Último motivo: "}${esc(sel.agendaMotivo)}</small>` : ""}</span><span><button class="btn sm" onclick="openOt('${sel.id}')">Abrir</button>${sel.agendaDia ? `<button class="btn sm" onclick="agTirar('${sel.id}')">Tirar do plano</button>` : ""}<button class="btn sm" onclick="agSel('')">Cancelar</button></span></div>` : ""}
  ${naSemana.some(o => o.agendaFixa) ? `<div class="muted" style="font-size:12.5px;margin:-2px 0 8px">📌 marcada pelo técnico (combinada com o cliente). O «Sugerir plano» e o «Limpar semana» não lhe mexem.</div>` : ""}
  ${mob}
  <div class="ag-scroll"><div class="ag-grid"><div></div>${dias.map((d, i) => `<div class="ag-h${d === today() ? " ag-hoje" : ""}">${DS[i]} ${d.slice(8)}/${d.slice(5, 7)}</div>`).join("")}${linhas}</div></div>
  <div class="ag-limpar"><button type="button" class="linkbtn" style="color:var(--red)" onclick="agLimparArm(this)">Limpar semana</button></div>
  <div class="ag-desk"><section class="psec" style="margin-top:6px"><h3>Por planear</h3>${tl.length ? `<div class="mvg gtip">${tl.map(([t, l]) => `<button class="mvb tile ${tSel && t.id === tSel.id ? "on" : ""}" onclick="agTec('${t.id}')"><span><b>${esc(t.nome)}</b><small>${l.length}</small></span></button>`).join("")}</div>
    <div class="ag-livre">${lSel.slice(0, 80).map(o => agChip(o, AG_SEL)).join("")}${lSel.length > 80 ? `<div class="ag-z">+ ${lSel.length - 80}</div>` : ""}</div>` : `<div class="list">${emptyBox("Está tudo planeado.")}</div>`}</section></div></div>`;
  }
}
function meuDiaBloco(){
  if(IS_ADMIN || !VE_PLANO()) return "";
  const t = today();
  const doDia = Object.values(S.ots).filter(o => o.tecnico === ME && o.agendaDia === t).sort((a, b) => (a.agendaOrdem || 0) - (b.agendaOrdem || 0));
  const atras = Object.values(S.ots).filter(o => o.tecnico === ME && ativa(o) && o.agendaDia && o.agendaDia < t).sort((a, b) => a.agendaDia.localeCompare(b.agendaDia));
  const abertas = doDia.filter(ativa);
  const proxD = Object.values(S.ots).filter(o => o.tecnico === ME && ativa(o) && o.agendaDia && o.agendaDia > t).sort((a, b) => a.agendaDia.localeCompare(b.agendaDia) || (a.agendaOrdem || 0) - (b.agendaOrdem || 0));
  const extra = `${proxD.length ? `<div class="md-prox"><div class="muted">Próximos dias</div>${proxD.slice(0, 12).map(o => `<div class="md-px" onclick="openOt('${o.id}')"><span>${agDiaCurto(o.agendaDia)}</span><b>${o.agendaFixa ? "📌 " : ""}${esc(agCod(o))} ${esc(o.titulo || "")}</b></div>`).join("")}${proxD.length > 12 ? `<div class="muted" style="font-size:12px">+ ${proxD.length - 12}</div>` : ""}</div>` : ""}
    <button class="btn md-add" onclick="agMarcar()">+ Pôr no plano</button>`;
  if(!doDia.length && !atras.length) return `<div class="panel md2" style="font-size:14px"><b>O meu dia</b><br><span class="muted">Ainda não tem nada planeado para hoje.</span>${extra}</div>`;
  const paragens = [...atras, ...abertas].map(o => S.condos[condoOf(o)]).filter(Boolean);
  const vistos = new Set(); const pts = [];
  for(const c of paragens){ if(vistos.has(c.id)) continue; vistos.add(c.id); const p = temGeo(c) ? c.lat + "," + c.lon : c.morada; if(p) pts.push(p); }
  const rota = pts.length ? `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(pts[pts.length - 1])}${pts.length > 1 ? "&waypoints=" + encodeURIComponent(pts.slice(0, -1).slice(0, 9).join("|")) : ""}` : "";
  if(TEC_NOVO()){
    const pend = [...atras, ...abertas]; const feitas = doDia.filter(o => o.estado === "concluida"); const tot = doDia.length + atras.length;
    const info = o => { const c = S.condos[condoOf(o)]; const id = agIdade(o); return `${esc(c ? (c.codigo ? c.codigo + " " : "") + c.nome.replace(/^(Edif[ií]cio|Ed\.|Condom[ií]nio)\s+/i, "") : "")}${o.agendaDia < t ? ` · <span style="color:var(--red)">de ${fmtDate(o.agendaDia).slice(0, 5)}</span>` : ""}${id > 30 ? ` · <span style="color:var(--amber)">${id} dias</span>` : ""}${agUrg(o) ? ` · <span style="color:var(--red)">urgente</span>` : ""}`; };
    const prox = pend[0]; const cp = prox ? S.condos[condoOf(prox)] : null;
    const num = (o, n) => `<span class="md2-n${o.estado === "concluida" ? " ok" : o.agendaDia < t ? " at" : ""}">${o.estado === "concluida" ? "✓" : n}</span>`;
    const pos = o => doDia.indexOf(o) >= 0 ? doDia.indexOf(o) + 1 : "!";
    return `<div class="panel md2"><div class="md2-h"><b>O meu dia</b><span>${feitas.length} de ${tot} feitas</span></div>
      <div class="md2-p"><i style="width:${tot ? Math.round(feitas.length * 100 / tot) : 0}%"></i></div>
      ${rota ? `<a class="btn dark md2-map" href="${rota}" target="_blank" rel="noopener">Abrir percurso no mapa</a>` : ""}
      ${prox ? `<div class="md2-cur"><div class="md2-t">${num(prox, pos(prox))}<b>${esc(prox.titulo || "")}</b></div><small>${info(prox)} · a seguir</small>
        <div class="md2-b"><button class="btn sm pri" onclick="openOt('${prox.id}')">Abrir</button>${rotaUrl(cp) ? `<a class="btn sm" href="${rotaUrl(cp)}" target="_blank" rel="noopener">Ir</a>` : `<span></span>`}<button class="btn sm" onclick="agNaoAbrir('${prox.id}')">Não consegui</button></div></div>` : `<div class="note" style="margin:6px 0"><i class=ico-check></i> Fez tudo o que estava planeado para hoje.</div>`}
      ${pend.length > 1 || feitas.length ? `<div class="md2-l">${pend.slice(1).map(o => `<div class="md2-r" onclick="openOt('${o.id}')">${num(o, pos(o))}<div><b>${esc(o.titulo || "")}</b><small>${info(o)}</small></div></div>`).join("")}${feitas.map(o => `<div class="md2-r ok" onclick="openOt('${o.id}')">${num(o)}<div><b>${esc(o.titulo || "")}</b><small>${info(o)}</small></div></div>`).join("")}</div>` : ""}${extra}</div>`;
  }
  const item = (o, i) => { const c = S.condos[condoOf(o)]; const feita = o.estado === "concluida"; const id = agIdade(o);
    return `<div class="md-it${feita ? " md-ok" : ""}"><div class="md-n">${feita ? "✓" : i}</div><div style="flex:1;min-width:0">
      <div style="font-weight:600">${esc(agCod(o))} · ${esc(o.titulo || "")}</div>
      <div class="muted" style="font-size:12.5px">${esc(c ? c.nome : "")}${id > 30 ? ` · <span style="color:var(--amber)">aberta há ${id} dias</span>` : ""}${agUrg(o) ? ` · <span style="color:var(--red)">urgente</span>` : ""}</div>
      ${feita ? "" : `<div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap"><button class="btn sm pri" onclick="openOt('${o.id}')">Abrir</button>${rotaUrl(c) ? `<a class="btn sm" href="${rotaUrl(c)}" target="_blank" rel="noopener">Ir</a>` : ""}<button class="btn sm" onclick="agNaoAbrir('${o.id}')">Não consegui</button></div>`}</div></div>`; };
  return `<div class="panel md"><div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:16px">O meu dia</b><span class="muted" style="font-size:13px">${doDia.filter(o => o.estado === "concluida").length} de ${doDia.length} feitas</span></div>
    ${rota ? `<a class="btn" style="width:100%;margin:10px 0 4px;justify-content:center" href="${rota}" target="_blank" rel="noopener">Abrir percurso no mapa</a>` : ""}
    ${atras.length ? `<div class="muted" style="font-size:12.5px;margin-top:8px">De dias anteriores</div>${atras.map((o, i) => item(o, "!")).join("")}` : ""}
    ${doDia.length ? `${atras.length ? `<div class="muted" style="font-size:12.5px;margin-top:8px">Hoje</div>` : ""}${doDia.map((o, i) => item(o, i + 1)).join("")}` : ""}${extra}</div>`;
}
/* técnico com o Plano: põe no plano o que já combinou (ordem dele ou tarefa nova) — fica com 📌 */
const agDiaCurto = d => diaCurto(d);
const agPodeMarcar = o => !IS_ADMIN && VE_PLANO() && o && o.tecnico === ME && ativa(o) && !isExt(o) && !isEntrega(o);
function agMarcar(id){
  if(IS_ADMIN || !VE_PLANO()) return;
  return agMarcarNovo(id);
}
function agMarcarTipo(n){ $("#am_t1").classList.toggle("on", n === 1); $("#am_t2").classList.toggle("on", n === 2); $("#am_w1").hidden = n !== 1; $("#am_w2").hidden = n !== 2; }
function agMarcarGuardar(){
  const dia = val("am_dia"); if(!dia){ toast("Escolha o dia."); return; }
  if(dia < today()){ toast("Escolha hoje ou um dia a seguir."); return; }
  const nota = val("am_nota");
  const ordem = lst => lst.filter(x => x.tecnico === ME && x.agendaDia === dia).length + 1;
  const nova = $("#am_w2") && !$("#am_w2").hidden;
  let id;
  if(nova){
    const titulo = val("f_tit"), condoId = val("f_condo");
    if(!titulo || !condoId){ toast("Escreva o que vai fazer e escolha o prédio."); return; }
    id = newId();
    put("ots", { id, titulo, condoId, equipId: "", tecnico: ME, zona: "", tipo: "corretiva", prioridade: "media", estado: "aberta", data: dia, solicitante: "", descricao: nota, checklist: [], pecas: [], fotos: [], notas: "", tempo: 0, criada: today(), criadaEm: nowIso(), criadoPor: ME, agendaDia: dia, agendaOrdem: ordem(Object.values(S.ots)), agendaFixa: true }, true);
  } else {
    id = val("am_ot"); const o = S.ots[id]; if(!o){ toast("Escolha a ordem."); return; }
    const patch = { agendaDia: dia, agendaOrdem: o.agendaDia === dia ? o.agendaOrdem : ordem(Object.values(S.ots).filter(x => x.id !== id)), agendaFixa: true };
    if(nota) patch.agendaMotivo = "Combinado: " + nota;
    updOt(id, patch, true);
  }
  closeSheet(); render(); toast("Ficou no plano para " + agDiaCurto(dia) + ".");
}
function agMarcarTirar(id){ updOt(id, { agendaDia: "", agendaOrdem: "", agendaFixa: false }, true); closeSheet(); render(); toast("Saiu do plano."); }
function agNaoAbrir(id){
  return agNaoAbrirNovo(id);
}
function agNaoGuardar(id){
  const o = S.ots[id]; if(!o) return;
  const r = document.querySelector("input[name=ag_mot]:checked"); const nota = val("ag_nota");
  const motivo = (r ? r.value : "Outro") + (nota ? " — " + nota : "") + " (" + fmtDate(today()) + ")";
  const dia = agProxUtil(today());
  updOt(id, { agendaDia: dia, agendaOrdem: 99, agendaAdiada: (Number(o.agendaAdiada) || 0) + 1, agendaMotivo: motivo });
  closeSheet(); toast("Passou para " + fmtDate(dia) + ".");
}

/* =====================================================================
   v264 — submenus redesenhados (design novo para todos desde 17/12/2026;
   o design antigo foi apagado na v283).
   ===================================================================== */
// texto todo em maiúsculas (vem assim do Gecond) passa a letra normal
const casoNormal = s => { s = String(s || ""); if(!/[A-ZÁÉÍÓÚ]/.test(s) || s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s,(\-\/])([a-záéíóúâêôãõç])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Da|Do|Das|Dos|E|Em|A|O|Na|No)\b/g, (m, w, i) => i ? w.toLowerCase() : w); };
// botões de data (Hoje / Ontem / Outra data); o valor fica no campo de data escondido com este id
function dChips(id, v, opt = {}){
  const t = today(); const ops = opt.ops || (opt.futuro ? [[t, "Hoje"], [addDays(t, 1), "Amanhã"]] : [[t, "Hoje"], [addDays(t, -1), "Ontem"]]);
  const on = ops.some(x => x[0] === v);
  return `<div class="fchips" id="${id}_dc">${ops.map(([d, l]) => `<button type="button" class="fc${v === d ? " on" : ""}" data-d="${d}" onclick="dcSet('${id}','${d}')">${esc(l)}</button>`).join("")}<button type="button" class="fc dd${!on && v ? " on" : ""}" data-d="" onclick="event.stopPropagation();dcOutra('${id}',this)">${!on && v ? esc(fmtCurta(v)) : "Outra data"}</button><input type="date" class="dcin" id="${id}" value="${esc(v || "")}"${opt.min ? ` min="${opt.min}"` : ""}${opt.max ? ` max="${opt.max}"` : ""} tabindex="-1" aria-hidden="true" onchange="dcMud('${id}');${opt.onch || ""}"></div>
    <div class="dcvis" id="${id}_vis" hidden></div>`;
}
function dcMud(id){
  const i = document.getElementById(id), w = document.getElementById(id + "_dc"); if(!i || !w) return; const v = i.value; let achou = false;
  for(const b of w.querySelectorAll("button[data-d]")){ if(b.dataset.d){ const s = b.dataset.d === v; b.classList.toggle("on", s); if(s) achou = true; } }
  const dd = w.querySelector("button[data-d='']"); if(dd){ dd.classList.toggle("on", !achou && !!v); dd.textContent = !achou && v ? fmtCurta(v) : "Outra data"; }
}
function dcSet(id, d){ const i = document.getElementById(id); if(!i) return; i.value = d; i.dispatchEvent(new Event("change")); }
// "Outra data": calendário da própria app (o do navegador no PC às vezes nem abre e destoa)
let DC_MES = "";
function dcOutra(id, btn){ const i = document.getElementById(id); if(i) dcAbrir(i, btn || document.querySelector(`#${id}_dc button[data-d='']`)); }
function dcAbrir(i, anc){
  const era = SPK_AB && SPK_AB.__s === i; spkFechar(); if(era) return;
  DC_MES = (i.value || today()).slice(0, 7);
  const p = document.createElement("div"); p.className = "spkp dcal"; p.__s = i; p.__b = anc || i;
  p.onclick = e => { e.stopPropagation(); const x = e.target.closest("button[data-m],button[data-v]"); if(!x) return;
    if(x.dataset.m){ DC_MES = x.dataset.m; dcDesenha(p); return; }
    spkFechar(); i.value = x.dataset.v; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); };
  document.body.appendChild(p); SPK_AB = p; dcDesenha(p); }
function dcDesenha(p){ const i = p.__s, [y, m] = DC_MES.split("-").map(Number);
  const pad = n => String(n).padStart(2, "0"), ym = (yy, mm) => mm < 1 ? `${yy - 1}-12` : mm > 12 ? `${yy + 1}-01` : `${yy}-${pad(mm)}`;
  const min = i.getAttribute("min") || "", max = i.getAttribute("max") || "", t = today();
  const nomes = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  const ini = (new Date(y, m - 1, 1).getDay() + 6) % 7, dias = new Date(y, m, 0).getDate();
  let g = ""; for(let k = 0; k < ini; k++) g += "<i></i>";
  for(let d = 1; d <= dias; d++){ const v = `${y}-${pad(m)}-${pad(d)}`; const off = (min && v < min) || (max && v > max);
    g += `<button type="button" data-v="${v}" class="${v === i.value ? "on " : ""}${v === t ? "hj" : ""}"${off ? " disabled" : ""}>${d}</button>`; }
  const ant = ym(y, m - 1), seg = ym(y, m + 1);
  p.innerHTML = `<div class="dch"><button type="button" data-m="${ant}" aria-label="Mês anterior"${min && ant < min.slice(0, 7) ? " disabled" : ""}>‹</button><b>${nomes[m - 1]} ${y}</b><button type="button" data-m="${seg}" aria-label="Mês seguinte"${max && seg > max.slice(0, 7) ? " disabled" : ""}>›</button></div>
    <div class="dcg">${["S","T","Q","Q","S","S","D"].map(x => `<span>${x}</span>`).join("")}${g}</div>`;
  spkPos(p, p.__b || i); }
// quantidade com − / +
const qtyIn = (attrs, v, base, txt) => `<span class="qty${Number(v) ? "" : " z"}"><button type="button" onclick="qStep(this,-1)" aria-label="Menos">−</button><input ${txt ? 'type="text"' : 'type="number" step="any"'} inputmode="decimal" ${attrs} value="${esc(String(v ?? ""))}"${base != null ? ` data-base="${base}"` : ""}><button type="button" onclick="qStep(this,1)" aria-label="Mais">+</button></span>`;
function qStep(b, d){
  const i = b.parentNode.querySelector("input"); if(!i || i.disabled) return;
  let v = i.value === "" ? Number(i.dataset.base || 0) : Number(String(i.value).replace(",", ".")) || 0;
  v = Math.max(0, Math.round((v + d) * 100) / 100);
  if(i.getAttribute("max") != null && i.getAttribute("max") !== "" && v > Number(i.getAttribute("max"))){ v = Number(i.getAttribute("max")); toast("Não pode passar a lotação da carrinha."); }
  i.value = String(v).replace(".", i.type === "text" ? "," : "."); i.parentNode.classList.toggle("z", !v); i.dispatchEvent(new Event("input", { bubbles: true }));
}
// botões de escolha (urgência, tipo, estado…) que escrevem num campo escondido
const chipSel = (hid, ops, sel, onch) => `<div class="fchips fcwrap" id="${hid}_cs">${ops.map(([k, l]) => `<button type="button" class="fc${k === sel ? " on" : ""}" onclick="chipPick('${hid}','${esc(k)}',this)">${esc(l)}</button>`).join("")}</div><input type="hidden" id="${hid}" value="${esc(sel)}"${onch ? ` onchange="${onch}"` : ""}>`;
function chipPick(hid, k, b){ const i = document.getElementById(hid); if(!i) return; i.value = k; for(const x of b.parentNode.children) x.classList.toggle("on", x === b); i.dispatchEvent(new Event("change")); }
function zVer(on, btn, sel){ for(const x of btn.parentNode.children) x.classList.toggle("on", x === btn); document.querySelectorAll(sel).forEach(r => { r.style.display = on ? "" : "none"; }); }
const secAb = (ic, cor, t, sub, corpo, aberto, subId) => `<details class="osec"${aberto ? " open" : ""}><summary><span class="ic ${cor}"><i class=${ic}></i></span><span class=t><b>${t}</b>${sub != null ? `<small${subId ? ` id="${subId}"` : ""}>${sub}</small>` : ""}</span></summary><div class="in">${corpo}</div></details>`;

/* ---------- 1–4: entrega de material, compra, carga, devolução, transferência, ajuste ---------- */
let MV_NOVO = false, MV_TIPO = "";
const mvLocAtual = () => val("mv_origem") || val("mv_orig") || val("mv_loc") || val("mv_dest") || "principal";
function mvJuntar(){
  const s = document.getElementById("mv_art"); const c = s ? s.value : ""; if(!c || c === "__outro") return;
  const x = movLines.find(l => l.c === c); if(x) x.q = Math.round((Number(x.q) + 1) * 100) / 100; else movLines.push({ c, q: 1, p: null });
  s.value = ""; setTimeout(mpkSync); drawMovLines();
}
function mvQ(i, d){ const x = movLines[i]; if(!x) return; const q = Math.round((Number(x.q) + d) * 100) / 100; if(q <= 0) movLines.splice(i, 1); else x.q = q; drawMovLines(); }
function mvQset(i, v){ const x = movLines[i]; if(!x) return; const q = parseFloat(String(v).replace(",", ".")); if(!(q > 0)) movLines.splice(i, 1); else x.q = q; drawMovLines(); }
function mvPreco(i, v){ const x = movLines[i]; if(!x) return; if(!String(v).trim()){ x.p = null; return; } const p = parsePrice(v); if(p === null){ toast("Preço inválido."); return; } x.p = p; }
function drawMovLinesNovo(el){
  const temQ = VE_STOCK() && S.stk && S.stk.ok; const Q = temQ ? stockQty() : null; const loc = mvLocAtual(); const L = S.stk && S.stk.locais ? S.stk.locais[loc] : null;
  el.innerHTML = movLines.length ? `<div class="pf-list">${movLines.map((x, i) => { const m = S.mat[x.c] || {};
    const st = Q ? `${numTxt((Q[loc] || {})[x.c] || 0)} ${MV_TIPO === "compra" ? "já" : ""} em ${esc(L ? locCurto(L) : loc)}` : "";
    return `<div class="pf-row"><span class=t><b style="white-space:normal">${esc(m.nome || x.c)}</b><span>${esc(x.c)}${st ? " · " + st : ""}</span>${MV_TIPO === "compra" ? `<input inputmode="decimal" placeholder="€/un (opcional)" value="${x.p != null ? String(x.p).replace(".", ",") : ""}" onchange="mvPreco(${i},this.value)" style="margin-top:6px;max-width:150px;padding:6px 8px;font-size:16px">` : ""}</span>
      <span class="qty"><button type="button" onclick="mvQ(${i},-1)" aria-label="Menos">−</button><input type="number" step="any" inputmode="decimal" value="${x.q}" onchange="mvQset(${i},this.value)"><button type="button" onclick="mvQ(${i},1)" aria-label="Mais">+</button></span></div>`; }).join("")}</div>`
    : `<div class="mini" style="margin-top:6px">Escolha o material acima: entra logo na lista com 1 unidade. Depois acerte com − / +.</div>`;
  const b = $("#mv_btn"); if(b){ const n = movLines.length; b.textContent = b.dataset.l + (n ? ` · ${n} ${n === 1 ? "artigo" : "artigos"}` : ""); }
}
function openSaidaDiretaNovo(editId){
  const ed = editId ? S.ots[editId] : null;
  if(ed && !entregaAberta(ed)){ toast("Passaram mais de 24 horas — esta entrega já só pode ser consultada."); return; }
  movLines = ed ? (ed.pecas || []).map(p => ({ c: p.c, q: Number(p.q) })) : []; MV_NOVO = true; MV_TIPO = "saida";
  const orig = (ed && ed.origemStock) || "principal"; const car = orig !== "principal" && orig !== "c5arm";
  openSheet(ed ? "Corrigir entrega nº " + (numOt(ed) || "") : "Entrega de material", `
    ${ed ? `<div class="note" style="font-size:13px;margin-top:0">Pode corrigir até ${esc(entregaLimite(ed))}. Depois disso fica só para consulta.</div>` : ""}
    ${condoPicker(ed ? condoOf(ed) : "")}
    <div class="ft"><div class="box"><small>Sai de</small>${VE_STOCK() ? `<select id="mv_origem" onchange="origemEntrega(this.value);drawMovLines()">${locaisList().filter(l => l.ativo !== false).map(l => `<option value="${l.id}" ${l.id === orig ? "selected" : ""}>${esc(l.nome)}</option>`).join("")}</select>` : `<b>Escritório</b>`}</div><span class="arr">→</span>
      <div class="box"><small id="mv_quem_l">${ed && car ? "Técnico *" : "Quem levou *"}</small><input id="mv_quem" list="dl_quem" data-ext="1" placeholder="Escolher nome" value="${ed ? esc(entregaQuem(ed)) : ""}">${dlQuem()}</div></div>
    ${dChips("mv_data", ed ? ed.data || today() : today(), { max: today() })}
    <h3 class="sech">Material</h3>
    ${matPicker("mv_art", "mvJuntar()", true, { semOutro: true })}
    <div id="mv_lines" style="margin-top:8px"></div>
    ${VE_STOCK() && !ed ? `<div class="mini" style="margin-top:8px">Fica como ordem concluída de entrega de material neste prédio (só o valor do material, sem horas nem deslocação).</div>` : ""}
    <label class="f" style="margin-top:10px"><span>Observações</span><input id="mv_obs" placeholder="Opcional" value="${ed ? esc((ed.notas || "").replace(/\n?\[Corrigida por[^\]]*\]/g, "").trim()) : ""}"></label>
    <div class="ofoot"><button class="btn" onclick="closeSheet()">Cancelar</button><button class="btn pri" id="mv_btn" data-l="${ed ? "Guardar correção" : "Registar saída"}" onclick="saveSaidaDireta(${ed ? `'${esc(editId)}'` : ""})">${ed ? "Guardar correção" : "Registar saída"}</button></div>`);
  drawMovLines();
}
function openMovNovo(tipo, codigo){
  const locs = locaisList(); const arm = locs.filter(l => l.tipo === "armazem"), car = locs.filter(l => l.tipo === "carrinha");
  const opts = (list, sel) => list.map(l => `<option value="${l.id}" ${l.id === sel ? "selected" : ""}>${esc(l.nome)}</option>`).join("");
  movLines = codigo && S.mat[codigo] ? [{ c: codigo, q: 1, p: null }] : []; MV_NEG_OK = ""; MV_NOVO = true; MV_TIPO = tipo;
  const box = (lab, inner) => `<div class="box"><small>${lab}</small>${inner}</div>`;
  const ft = (a, b) => `<div class="ft">${a}<span class="arr">→</span>${b}</div>`;
  let topo = "";
  if(tipo === "compra") topo = ft(box("Fornecedor", `<input id="mv_forn" list="dl_forn" placeholder="Opcional">${dlFornMov()}`), box("Entra em", `<select id="mv_dest" onchange="drawMovLines()">${opts(arm, "principal")}</select>`))
    + `<label class="f"><span>Documento / fatura</span><input id="mv_doc" placeholder="Opcional"></label>`;
  if(tipo === "carga") topo = ft(box("Sai de", `<select id="mv_orig" onchange="drawMovLines()">${opts(arm, "principal")}</select>`), box("Para a carrinha", `<select id="mv_dest" onchange="if(this.value==='car5')document.getElementById('mv_orig').value='c5arm'; else if(document.getElementById('mv_orig').value==='c5arm')document.getElementById('mv_orig').value='principal';mvQuemAuto();drawMovLines()">${opts(car)}</select>`))
    + `<div class="mini" style="margin-top:-4px">A Carrinha 5 abastece-se a partir do Armazém C5.</div>`;
  if(tipo === "devolucao") topo = ft(box("Da carrinha", `<select id="mv_orig" onchange="drawMovLines()">${opts(car)}</select>`), box("Volta para", `<select id="mv_dest">${opts(arm, "principal")}</select>`));
  if(tipo === "transferencia") topo = ft(box("De", `<select id="mv_orig" onchange="drawMovLines()">${opts(locs, "principal")}</select>`), box("Para", `<select id="mv_dest" onchange="mvQuemAuto()">${opts(locs, "c5arm")}</select>`));
  const folha = MOV_FOLHA.includes(tipo);
  if(folha) topo += `<label class="f"><span>Quem leva (assina a folha)</span><input id="mv_quem" list="dl_quem" data-ext="1" placeholder="Opcional">${dlQuem()}</label>`;
  if(tipo === "ajuste") topo = `<div class="ft">${box("Local", `<select id="mv_loc" onchange="drawMovLines()">${opts(locs, "principal")}</select>`)}${box("Ajuste", `<select id="mv_sinal"><option value="+">+ Acrescentar</option><option value="-">− Retirar</option></select>`)}</div>`;
  const tit = { compra: "Compra / entrada", carga: "Carga para carrinha", devolucao: "Devolução ao armazém", transferencia: "Transferência", ajuste: "Ajuste de stock" }[tipo];
  const lab = { compra: "Registar compra", carga: "Registar carga", devolucao: "Registar devolução", transferencia: "Registar transferência", ajuste: "Registar ajuste" }[tipo];
  openSheet(tit, `${topo}
    ${dChips("mv_data", today())}
    <h3 class="sech">Artigos</h3>
    ${matPicker("mv_art", "mvJuntar()", true, { semOutro: true })}
    <div id="mv_lines" style="margin-top:8px"></div>
    <label class="f" style="margin-top:10px"><span>Observações</span><input id="mv_obs" placeholder="${tipo === "ajuste" ? "Motivo (ex.: contagem, partido) *" : "Opcional"}"></label>
    <div class="ofoot">${folha ? `<button class="btn" id="mv_so" onclick="saveMov('${tipo}')">Só registar</button><button class="btn pri" id="mv_btn" data-l="Registar e imprimir" onclick="saveMov('${tipo}',true)">Registar e imprimir</button>` : `<button class="btn" onclick="closeSheet()">Cancelar</button><button class="btn pri" id="mv_btn" data-l="${lab}" onclick="saveMov('${tipo}')">${lab}</button>`}</div>`);
  if(folha) mvQuemAuto();
  drawMovLines();
}

/* ---------- 5–7: fechar ordens já tratadas ---------- */
let FT_F = "";
function ftFiltro(v){ FT_F = v || ""; ftDesenhar(); }
function openFecharTratadasNovo(){
  FT_SEL = new Set(); FT_Q = ""; FT_F = "";
  openSheet("Fechar ordens já tratadas", `
    <input id="ft_q" class="search" placeholder="Procurar nº, prédio, técnico…" oninput="ftProcurar(this.value)" autocomplete="off">
    <div id="ft_ch"></div><div id="ft_lista"></div>
    <div class="mini" style="margin-top:10px">Ficam concluídas mas <b>não entram</b> nos relatórios nem nos resumos das semanas.</div>
    <label class="f"><span>Quando foram feitas? (opcional)</span><input type="date" id="ft_dia" max="${today()}"></label>
    <div class="ofoot"><button class="btn" id="ft_tod" onclick="ftTodas(this.dataset.on==='1')" data-on="1">Marcar todas</button><button class="btn pri" id="ft_btn" onclick="ftFechar()" disabled>Fechar</button></div>`);
  ftDesenhar();
}
function ftDesenharNovo(){
  const base = ftBase(), L = ftLista(); const velho = addDays(today(), -183);
  const n6 = base.filter(o => (dataOt(o) || "") <= velho).length;
  const tecs = {}; for(const o of base){ const k = o.tecnico || "-"; tecs[k] = (tecs[k] || 0) + 1; }
  const tecOn = FT_F && FT_F !== "6m";
  $("#ft_ch").innerHTML = `<div class="fchips"><button type="button" class="fc${!FT_F ? " on" : ""}" onclick="ftFiltro('')">Todas <small>${base.length}</small></button><button type="button" class="fc${FT_F === "6m" ? " on" : ""}" onclick="ftFiltro('6m')">Mais de 6 meses <small>${n6}</small></button>
    <select class="fc${tecOn ? " on" : ""}" onchange="ftFiltro(this.value)"><option value="">Técnico</option>${Object.entries(tecs).sort((a, b) => (a[0] === "-" ? "~" : nm(a[0])).localeCompare(b[0] === "-" ? "~" : nm(b[0]), "pt")).map(([k, n]) => `<option value="${k}" ${FT_F === k ? "selected" : ""}>${esc(k === "-" ? "Por atribuir" : nm(k))} (${n})</option>`).join("")}</select></div>`;
  const box = $("#ft_lista");
  box.innerHTML = !L.length ? `<div class="pf-list"><div class="pf-row"><span class=t><span>Nenhuma ordem por fechar${FT_Q || FT_F ? " com estes filtros" : ""}.</span></span></div></div>`
    : `<div class="pf-list">${L.map(o => { const on = FT_SEL.has(o.id); return `<button type="button" class="pf-row wrap" onclick="ftUma('${o.id}', ${!on})"><span class="ck${on ? " on" : ""}">${on ? "✓" : ""}</span><span class=t><b><span class="ocn">${esc(numOt(o))}</span>${esc(o.titulo || "")}</b><span>${esc(cName(condoOf(o)))} · ${esc(o.tecnico ? nm(o.tecnico) : "Por atribuir")} · ${esc(fmtCurta(dataOt(o)))}</span></span></button>`; }).join("")}</div>`;
  const todas = L.length && L.every(o => FT_SEL.has(o.id)); const t = $("#ft_tod"); if(t){ t.textContent = todas ? "Nenhuma" : "Marcar todas"; t.dataset.on = todas ? "0" : "1"; t.disabled = !L.length; }
  const b = $("#ft_btn"); if(b){ b.disabled = !FT_SEL.size; b.textContent = FT_SEL.size ? `Fechar ${FT_SEL.size} ${FT_SEL.size === 1 ? "ordem" : "ordens"}` : "Fechar"; }
}

/* ---------- 8–9 e 24: requisição semanal e lotação ---------- */
function openRequisicaoNovo(ini, car){
  const cars = locaisList().filter(l => l.tipo === "carrinha");
  if(!ini && !car) rqEnt = {};
  rqIni = ini || rqIni || addDays(segDe(today()), -7); rqCar = car || rqCar || (cars[0] || {}).id || "";
  const fim = addDays(rqIni, 6); const feito = rqJaEntregue(rqCar, rqIni);
  const loc = S.stk.locais[rqCar] || {}; const tec = loc.tecnico ? nm(loc.tecnico) : "";
  const L = rqLinhas(rqCar, rqIni); const temLot = L.some(x => x.lot != null);
  for(const x of L) if(rqEnt[x.c] == null) rqEnt[x.c] = x.pedir;
  const Q = stockQty(); const orig = rqOrigem(rqCar); const oc = esc(locCurto(S.stk.locais[orig] || { nome: orig, tipo: "" }));
  const nPed = L.filter(x => (rqEnt[x.c] || 0) > 0).length;
  openSheet("Requisição de material", `
    <div class="ft"><div class="box"><small>Carrinha</small><select onchange="rqMudar(this.value)">${cars.map(l => `<option value="${l.id}" ${l.id === rqCar ? "selected" : ""}>${esc(l.nome)}</option>`).join("")}</select></div>
      <div class="box" style="flex:0 0 auto"><small>Semana</small><span style="display:flex;align-items:center;gap:6px"><button class="btn sm" onclick="rqSemana(-7)" aria-label="Semana anterior">‹</button><b style="width:auto">${fmtDate(rqIni).slice(0, 5)} a ${fmtDate(fim).slice(0, 5)}</b><button class="btn sm" onclick="rqSemana(7)" aria-label="Semana seguinte">›</button></span></div></div>
    <div class="mini">Nº <b class="mono">${esc(rqNum(rqIni, rqCar))}</b>${tec ? " · " + esc(tec) : ""} · sai de ${esc(locNome(orig))}. ${temLot ? "Repõe até à lotação da carrinha, nunca mais." : "Sem lotação definida: propõe o que gastou."}</div>
    ${feito.length ? secAb("ico-check", "c-green", "Já entregue esta semana", `${esc(fmtCurta(feito[0].data))} · ${feito.length} ${feito.length === 1 ? "artigo" : "artigos"}`, `<div class="pf-list">${feito.map(m => `<div class="pf-row"><span class=t><b>${esc((S.mat[m.codigo] || {}).nome || m.codigo)}</b></span><span class="mono">${numTxt(m.qtd)}</span></div>`).join("")}</div>`) : ""}
    ${L.length ? `<div class="sum3" id="rq_sum"></div>
    <div class="fchips"><button type="button" class="fc on" id="rq_c1" onclick="rqVer(0,this)">A entregar <small id="rq_n1">${nPed}</small></button><button type="button" class="fc" onclick="rqVer(1,this)">Todos <small>${L.length}</small></button></div>
    <div class="pf-list" id="rq_lista">${L.map(x => { const disp = (Q[orig] || {})[x.c] || 0; const max = x.lot != null ? Math.max(0, x.lot - x.tem) : ""; const ent = rqEnt[x.c] || 0;
      return `<div class="pf-row" data-c="${esc(x.c)}"${ent > 0 ? "" : ' style="display:none"'}><span class=t><b style="white-space:normal">${esc(x.nome)}</b><span>${x.lot != null ? `tem ${numTxt(x.tem)} de ${numTxt(x.lot)}` : `tem ${numTxt(x.tem)}`}${x.gasto ? ` · gastou ${numTxt(x.gasto)}` : ""}${x.dep ? ` · mais ${numTxt(x.dep)} depois de ${fmtDate(fim).slice(0, 5)}` : ""} · <span class="rqd" data-d="${disp}" style="${disp < ent ? "color:var(--red);font-weight:700" : ""}">${oc} ${numTxt(disp)}</span></span></span>
        ${qtyIn(`min="0" ${max !== "" ? `max="${max}"` : ""} ${feito.length ? "disabled" : ""} oninput="rqSet('${esc(x.c)}',this);rqResumo()"`, rqEnt[x.c])}</div>`; }).join("")}</div>` : `<div class="list">${emptyBox("Nada a repor nesta carrinha.")}</div>`}
    ${devBloco(rqDev(rqCar), `<button class="btn" onclick="armDelete(this,()=>devolverExcesso())"><i class=ico-undo></i>Registar devolução</button>`)}
    <label class="f" style="margin-top:12px"><span>Observações</span><input id="rq_obs" placeholder="Opcional"></label>
    <div class="pf-list"><button type="button" class="pf-row" onclick="openLotacao('${rqCar}')"><span class="ic c-grey"><i class=ico-van></i></span><span class=t><b>Lotação da carrinha</b><span>o que tem de ter todas as semanas</span></span><span class="chev">›</span></button></div>
    <div class="ofoot"><button class="btn" onclick="printRequisicao()"><i class=ico-print></i>Imprimir</button>${L.some(x => x.pedir > 0) && !feito.length ? `<button class="btn pri" onclick="armDelete(this,()=>entregarRequisicao())">Registar entrega</button>` : ""}</div>`);
  rqResumo();
}
function rqResumo(){
  const s = $("#rq_sum"); if(!s) return; const L = rqLinhas(rqCar, rqIni); const Q = stockQty(); const orig = rqOrigem(rqCar);
  const ped = L.filter(x => (rqEnt[x.c] || 0) > 0); const un = ped.reduce((a, x) => a + (Number(rqEnt[x.c]) || 0), 0);
  const falta = ped.filter(x => ((Q[orig] || {})[x.c] || 0) < (rqEnt[x.c] || 0));
  s.innerHTML = `<div><b>${ped.length}</b><span>a entregar</span></div><div><b>${numTxt(un)}</b><span>unidades</span></div><div><b style="color:${falta.length ? "var(--red)" : "var(--green)"}">${falta.length ? falta.length : "✓"}</b><span>${falta.length ? "faltam no armazém" : "armazém chega"}</span></div>`;
  const n1 = $("#rq_n1"); if(n1) n1.textContent = ped.length;
  for(const r of document.querySelectorAll("#rq_lista .pf-row")){ const d = r.querySelector(".rqd"); if(d){ const bad = Number(d.dataset.d) < (rqEnt[r.dataset.c] || 0); d.style.color = bad ? "var(--red)" : ""; d.style.fontWeight = bad ? "700" : ""; } }
}
const devBloco = (D, botao) => !D.length ? "" : `<div class="panel" style="margin-top:12px;border-color:var(--amber)"><div class="parts"><div class="part"><span class="n"><b>A devolver ao armazém</b><br><small style="color:var(--muted)">tem mais do que a lotação</small></span><span class="mono"><b>${numTxt(D.reduce((t, x) => t + x.q, 0))} un.</b></span></div>${D.map(x => `<div class="part"><span class="n">${esc(x.nome)}<br><small style="color:var(--muted)">tem ${numTxt(x.tem)} · lotação ${numTxt(x.lot)}</small></span><span class="mono"><b>${numTxt(x.q)}</b></span></div>`).join("")}</div>${botao ? `<div style="padding:4px 12px 12px;display:flex;justify-content:flex-end">${botao}</div>` : ""}</div>`;
async function devolverExcesso(){
  const D = rqDev(rqCar); if(!D.length){ toast("Nada a devolver."); return; }
  const dest = rqOrigem(rqCar); const rows = D.map(x => ({ tipo: "devolucao", data: today(), origem: rqCar, destino: dest, codigo: x.c, qtd: x.q, obs: "Acima da lotação" }));
  const { data, error } = await sb.from("stock_mov").insert(rows).select(); if(error) return writeErr(error);
  S.stk.mov.push(...(data || []).map(fromRow)); toast("Devolução registada: " + rows.length + " artigo(s) voltaram para " + locNome(dest) + ".");
  render(); openRequisicao(rqIni, rqCar);
}
function rqVer(todos, btn){ for(const x of btn.parentNode.children) x.classList.toggle("on", x === btn); for(const r of document.querySelectorAll("#rq_lista .pf-row")) r.style.display = todos || (rqEnt[r.dataset.c] || 0) > 0 ? "" : "none"; }
function openLotacaoNovo(car){
  const loc = S.stk.locais[car] || {}; const lot = loc.lotacao || {};
  openSheet("Lotação — " + esc(loc.nome || car), `<div class="mini" style="margin-top:0">Quantidade de cada material que esta carrinha tem de ter todas as semanas. A requisição repõe até este número. Deixe a 0 o que não leva.</div>
    <div class="pf-list">${stkArtigos().map(a => `<div class="pf-row"><span class=t><b style="white-space:normal">${esc(a.nome)}</b><span class="mono">${esc(a.codigo)}</span></span>${qtyIn(`class="lotq" data-c="${esc(a.codigo)}" min="0" step="1"`, lot[a.codigo] ?? "")}</div>`).join("")}</div>
    <div class="ofoot"><button class="btn" onclick="rqVoltar()">Voltar</button><button class="btn pri" onclick="guardarLotacao('${car}')">Guardar</button></div>`);
}

/* ---------- 10–11: imprimir relatórios por período ---------- */
function openBatchPrintNovo(){
  B_FORA = new Set(); const [de, ate] = weekRange(-1);
  openSheet("Imprimir relatórios", `
    <div class="fchips" id="b_dc"><button type="button" class="fc on" onclick="bSemana(-1,this)">Semana passada</button><button type="button" class="fc" onclick="bSemana(0,this)">Esta semana</button><button type="button" class="fc dd" onclick="bSemana('x',this)">Outras datas</button></div>
    <div class="grid2" id="b_datas" style="display:none"><label class="f"><span>De (data de conclusão)</span><input type="date" id="b_de" value="${de}" onchange="batchCount()"></label><label class="f"><span>Até</span><input type="date" id="b_ate" value="${ate}" onchange="batchCount()"></label></div>
    <div class="mini" id="b_per"></div>
    <div class="fchips"><select id="b_tec" class="fc" onchange="this.classList.toggle('on',!!this.value);batchCount()"><option value="">Todas as pessoas</option>${pessoasAgrupadas("")}</select></div>
    <div class="pf-list" style="margin-bottom:12px">
      <label class="otog"><span class=t><b>Página de resumo por técnico</b></span><input type="checkbox" id="b_res" checked></label>
      <label class="otog"><span class=t><b>Relatórios completos</b><small>um por página</small></span><input type="checkbox" id="b_rel" checked></label>
      <label class="otog"><span class=t><b>Incluir fotografias</b></span><input type="checkbox" id="b_fot" checked></label></div>
    ${secAb("ico-clip", "c-blue", `<span id="b_count"></span>`, "toque para tirar alguma", `<div id="b_lista" class="bsel" style="margin:0"></div>`)}
    <div class="ofoot">${VE_STOCK() ? `<button class="btn" onclick="gecondExcel()">Excel para o Gecond</button>` : ""}<button class="btn pri" id="b_btn" onclick="doBatchPrint()"><i class=ico-print></i>Imprimir</button></div>`);
  batchCount();
}
function bSemana(w, btn){ for(const x of btn.parentNode.children) x.classList.toggle("on", x === btn); const d = $("#b_datas"); if(w === "x"){ if(d) d.style.display = ""; } else { if(d) d.style.display = "none"; setWeek(w); } }

/* ---------- 14: imprimir ordens em aberto ---------- */
function openPendPrintNovo(tec){
  const abertas = Object.values(S.ots).filter(o => !isExt(o) && ativa(o));
  const cnt = {}; for(const o of abertas){ const k = pendKey(o); cnt[k] = (cnt[k] || 0) + 1; }
  const nomes = Object.keys(cnt).sort((a, b) => a.localeCompare(b, "pt"));
  openSheet("Imprimir ordens em aberto", `
    <label class="f"><span>Técnico</span><select id="p_tec" onchange="pendCount()"><option value="">Todos (uma folha por técnico)</option>${nomes.map(n => `<option value="${esc(n)}"${tec && n === tec ? " selected" : ""}>${esc(n)} (${cnt[n]})</option>`).join("")}</select></label>
    <div class="f"><span>Estado</span>${chipSel("p_est", [["", "Abertas e em curso"], ["aberta", "Só abertas"], ["curso", "Só em curso"]], "", "pendCount()")}</div>
    <div class="mini">Quando a ordem ainda não está atribuída na app, conta para o responsável indicado no Gecond. As avarias com empresa externa (elevadores) não entram.</div>
    <div class="mini" id="p_count" style="font-weight:600;color:var(--blue)"></div>
    <div class="ofoot"><button class="btn" onclick="closeSheet()">Cancelar</button><button class="btn pri" id="p_btn" onclick="doPendPrint()"><i class=ico-print></i>Imprimir</button></div>`);
  pendCount();
}

/* ---------- 16: nova ocorrência / editar ordem ---------- */
function editOtNovo(id, condoId, equipId){
  const o = id ? S.ots[id] : {tipo:"corretiva", prioridade:"media", data: today(), condoId: condoId || condoF || "", equipId: equipId||"", tecnico: IS_ADMIN ? (techF && techF !== "-" ? techF : "") : ME};
  if(id && !canEditOt(o)) return;
  if(id && isEntrega(o)) return openSaidaDireta(id);
  const cid = condoOf(o); const t = today();
  const w = new Date(t + "T12:00").getDay(); const sexta = w >= 1 && w <= 4 ? addDays(t, 5 - w) : "";
  const dOps = [[t, "Hoje"], [addDays(t, 1), "Amanhã"], ...(sexta && sexta !== addDays(t, 1) ? [[sexta, "Esta semana"]] : [])];
  const tipos = Object.entries({...TIPOS_OT, ...(TIPOS_OT_ANTIGOS[o.tipo] ? {[o.tipo]: TIPOS_OT_ANTIGOS[o.tipo]} : {})});
  const cdmSel = (rot, mais) => `<label class="f" id="f_cdm_w"${cdmOpts(cid) ? "" : " hidden"}><span>${rot}</span><select id="f_cdm" onchange="cdmPor(this.value)${mais}">${cdmOpts(cid, o.cdmId)}</select></label>`;
  const temDet = !!(o.zona || o.solicitante || (o.checklist || []).length || o.equipId);
  openSheet(id ? "Editar ordem" : (IS_ADMIN ? "Nova ocorrência" : "Novo trabalho"), `
    ${IS_ADMIN ? "" : '<p class="mini" style="margin-top:0">Para um trabalho feito sem ordem do escritório. Depois de guardar, acrescente o material, as horas e as fotos e carregue em <b>Concluir</b>. O escritório é avisado.</p>'}
    ${condoPicker(cid, true)}
    ${!id && IS_ADMIN ? '<div id="rep_box"></div>' : ""}
    <label class="f"><span>O que é *</span><input id="f_tit" ${!id ? `oninput="repDesenhar()"` : ""} value="${esc(o.titulo)}" placeholder="Ex.: Lâmpada fundida no hall do 3.º"></label>
    <label class="f"><span>Descrição da avaria / pedido</span><textarea id="f_desc" rows="3" ${!id ? `oninput="repDesenhar()"` : ""}>${esc(o.descricao)}</textarea></label>
    ${IS_ADMIN ? cdmSel("Quem reportou", `;smsInfo(this.value,true,'${id || ""}')`) + '<div id="f_sms"></div>' : ""}
    <div class="f"><span>Urgência</span>${chipSel("f_pri", Object.entries(PRIOR).map(([k, v]) => [k, v[0]]), PRIOR[o.prioridade] ? o.prioridade : "media")}</div>
    <div class="f"><span>Tipo</span>${chipSel("f_tipo", tipos, o.tipo || "corretiva")}</div>
    <div class="f"><span>Data prevista</span>${dChips("f_data", o.data || "", { ops: dOps })}</div>
    ${IS_ADMIN ? `<label class="f"><span>Atribuir a</span><select id="f_tec" onchange="this.dataset.auto='0'">${techOptions(o.tecnico || (!id ? respZona(cid) : ""))}</select><small id="f_tec_h" style="color:var(--muted)">${!id && !o.tecnico && respZona(cid) ? "Responsável da zona " + esc(localidade(S.condos[cid])) + "." : ""}</small></label>` : ""}
    ${IS_ADMIN && !id && S.folhaCol ? `<div class="pf-list" style="margin-bottom:12px"><label class="otog"><span class=t><b>Serviço já feito</b><small>estou a passar a folha do técnico (não é avisado)</small></span><input type="checkbox" id="f_folha"></label></div>` : ""}
    ${secAb("ico-clip", "c-grey", "Mais detalhes", IS_ADMIN ? "zona, pedido por, checklist" : "zona, pedido por, condómino, checklist", `
      ${o.equipId ? `<label class="f"><span>Equipamento (opcional)</span><select id="f_eq">${equipOptions(cid, o.equipId)}</select></label>` : `<select id="f_eq" hidden><option value=""></option></select>${IS_ADMIN ? "" : cdmSel("Condómino (opcional)", "")}`}
      <label class="f"><span>Zona / fração</span><input id="f_zona" value="${esc(o.zona)}" placeholder="Ex.: Hall do 3º esq., garagem -1"></label>
      <label class="f"><span>Pedido por</span><input id="f_sol" value="${esc(o.solicitante)}" placeholder="Administração, condómino 2º dto…"></label>
      <label class="f" style="margin-bottom:0"><span>Checklist (uma verificação por linha)</span><textarea id="f_ck">${esc((o.checklist||[]).map(c=>c.t).join("\n"))}</textarea></label>`, temDet)}
    ${id && elimOk(o) ? elimBt(id) : id && IS_ADMIN ? `<button class="cdel" onclick="armDelete(this,()=>{del('ots','${id}');closeSheet();toast('Ordem eliminada.')})">Eliminar ordem</button>` : ""}
    <div id="rep_conf"></div>
    <div class="ofoot"><button class="btn" onclick="${id ? `openOt('${id}')` : "closeSheet()"}">Cancelar</button><button class="btn pri" onclick="saveOt('${id || ""}')">${id ? "Guardar" : IS_ADMIN ? "Criar ordem" : "Criar trabalho"}</button></div>`);
  REP_OK = false; repDesenhar(); if(o.cdmId) smsInfo(o.cdmId, o.smsAvisar, id);
}

/* ---------- 17: relatório formatado ---------- */
function repFmt(t){
  const out = []; let kv = [], lst = [];
  const flush = () => { if(kv.length){ out.push(`<div class="kv2">${kv.join("")}</div>`); kv = []; } if(lst.length){ out.push(`<table>${lst.join("")}</table>`); lst = []; } };
  for(const raw of String(t).split("\n")){
    const l = raw.replace(/\s+$/, "");
    if(!l.trim()){ flush(); continue; }
    if(/^=+$/.test(l) || l === "RELATÓRIO DE INTERVENÇÃO") continue;
    if(l.length > 3 && /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ /()\-—]+$/.test(l)){ flush(); out.push(`<h4>${esc(l)}</h4>`); continue; }
    if(/^- /.test(l)){ if(kv.length){ out.push(`<div class="kv2">${kv.join("")}</div>`); kv = []; } const m = l.slice(2).split(/ {2,}/); lst.push(`<tr><td>${esc(m[0])}</td><td class="mono">${esc(m.slice(1).join(" "))}</td></tr>`); continue; }
    if(/^\[[x ]\] /.test(l)){ flush(); out.push(`<div>${l[1] === "x" ? "✓" : "○"} ${esc(l.slice(4))}</div>`); continue; }
    const parts = l.split(/ {3,}/);
    if(parts.every(p => /^[^:]{1,40}: \S/.test(p))){ if(lst.length){ out.push(`<table>${lst.join("")}</table>`); lst = []; } for(const p of parts){ const i = p.indexOf(": "); kv.push(`<span>${esc(p.slice(0, i))}</span><b style="font-weight:600">${esc(p.slice(i + 2))}</b>`); } continue; }
    flush(); out.push(`<div style="white-space:pre-wrap">${esc(l)}</div>`);
  }
  flush(); return out.join("");
}
function showReportNovo(id){
  const txt = reportText(id);
  openSheet("Relatório", `<button type="button" class="linkbtn" style="border:0;background:none;color:var(--blue);font:inherit;font-weight:600;padding:0 0 10px;cursor:pointer" onclick="openOt('${id}')">‹ Voltar à ordem</button>
    <div class="rep-sheet">${repFmt(txt)}</div>
    <div class="mini" style="margin-top:8px">Copie ou partilhe para um e-mail ou mensagem para a administração do condomínio.</div>
    <div class="ofoot">${isExt(S.ots[id]) ? "" : `<button class="btn" onclick="printOt('${id}')"><i class=ico-print></i>Imprimir</button>`}${navigator.share ? `<button class="btn" onclick="shareReport('${id}')">Partilhar</button>` : ""}<button class="btn pri" onclick="copyText(${esc(JSON.stringify(txt))})">Copiar texto</button></div>`);
}

/* ---------- 18: notificações por dia ---------- */
function openNotifsNovo(){
  const L = S.notifs; const t = today(), on = addDays(t, -1);
  const dia = n => { try{ return iso(new Date(n.criadaEm)); }catch(_){ return ""; } };
  const g = [["Hoje", L.filter(n => dia(n) === t)], ["Ontem", L.filter(n => dia(n) === on)], ["Antes", L.filter(n => dia(n) < on || !dia(n))]].filter(x => x[1].length);
  const hora = n => { const d = dia(n); return d === t || d === on ? new Date(n.criadaEm).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }) : fmtCurta(d); };
  const row = n => { const clk = n.ordemId && S.ots[n.ordemId] ? `markNotifsRead([${Number(n.id)}]);openOt('${esc(n.ordemId)}')` : n.condoId && S.condos[n.condoId] ? `markNotifsRead([${Number(n.id)}]);openCondo('${esc(n.condoId)}')` : `markNotifsRead([${Number(n.id)}]);openNotifs()`;
    return `<button type="button" class="pf-row" onclick="${clk}"><span class="ic ${n.lida ? "c-grey" : n.tipo === "concl" ? "c-green" : "c-amber"}"><i class=${n.tipo === "concl" ? "ico-check" : "ico-bell"}></i></span><span class=t><b style="white-space:normal;${n.lida ? "font-weight:500" : ""}">${esc(n.titulo)}</b><span style="white-space:normal">${esc(n.corpo)}</span></span><span style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;font-size:12px;color:var(--muted);white-space:nowrap">${esc(hora(n))}${n.lida ? "" : '<span class="cnt a">Nova</span>'}</span></button>`; };
  const nov = L.filter(n => !n.lida).length;
  openSheet("Notificações", L.length ? `${nov ? `<div style="text-align:right;margin:-4px 0 8px"><button type="button" class="btn sm" onclick="notifsTodasLidas()"><i class=ico-check></i>Marcar todas como lidas (${nov})</button></div>` : ""}
    ${g.map(([k, ns]) => `<h3 class="sech">${k}</h3><div class="pf-list">${ns.map(row).join("")}</div>`).join("")}`
    : emptyBox(IS_ADMIN ? "Ainda sem notificações. Vai ser avisado quando um técnico concluir uma ordem ou registar uma ocorrência." : "Ainda sem notificações. Vai ser avisado quando lhe atribuírem uma ordem."));
}
function notifsTodasLidas(){
  S.notifs = S.notifs.map(n => ({ ...n, lida: true })); renderWho();
  sb.from("notificacoes").update({ lida: true }).eq("user_id", ME).eq("lida", false).then(() => {});
  openNotifs(); toast("Todas lidas.");
}

/* ---------- 19: editar prédio em 3 blocos ---------- */
function editCondoNovo(id){
  const c = id ? S.condos[id] : {};
  openSheet(id ? "Editar condomínio" : "Novo condomínio", `
    <h3 class="sech" style="margin-top:0">Identificação</h3>
    <div class="panel">
      <label class="f"><span>Nome *</span><input id="c_nome" value="${esc(c.nome)}" placeholder="Ex.: Edifício Santa Cruz B4"></label>
      <div class="grid2"><label class="f"><span>Código</span><input id="c_cod" value="${esc(c.codigo)}" placeholder="Ex.: FR02"></label><label class="f"><span>NIF</span><input id="c_nif" inputmode="numeric" value="${esc(c.nif)}"></label></div>
      <div class="grid2"><label class="f"><span>Administração</span><input id="c_admin" value="${esc(c.admin)}" placeholder="Empresa ou administrador"></label><label class="f"><span>Contacto</span><input id="c_contacto" value="${esc(c.contacto)}" placeholder="Telefone / e-mail"></label></div>
      <label class="f" style="margin-bottom:0"><span>Nº de frações</span><input id="c_fracoes" type="number" min="0" value="${esc(c.fracoes)}" style="max-width:140px"></label></div>
    <h3 class="sech">Morada e GPS</h3>
    <div class="panel">
      <label class="f"><span>Morada</span><input id="c_morada" value="${esc(c.morada)}" placeholder="Rua, nº, código postal, localidade"></label>
      <div class="f" style="margin-bottom:0"><span>Coordenadas (GPS)</span><input id="c_geo" value="${temGeo(c) ? c.lat + ", " + c.lon : ""}" placeholder="Ex.: 41.24123, -8.52901 — ou cole o link do Google Maps" oninput="geoInfo()">
        <button type="button" class="btn sm" style="margin-top:6px" onclick="geoAqui()"><i class=ico-pin></i>Usar a minha localização</button>
        <div class="muted" id="c_geoinfo" style="font-size:12.5px;margin-top:4px">${temGeo(c) ? (c.geoFonte === "local" ? "Confirmada no local." : "Aproximada (pela morada).") : "Serve para os técnicos escolherem o prédio pela localização."}</div></div></div>
    <h3 class="sech">Acessos</h3>
    <div class="panel"><label class="f" style="margin-bottom:0"><span>Acessos e notas (os técnicos veem)</span><textarea id="c_notas" placeholder="Onde estão as chaves, horários, contacto do porteiro, localização dos contadores…">${esc(c.notas)}</textarea></label></div>
    ${id && VE_STOCK() ? `<button class="cdel" onclick="perdaPredio('${id}')">Perdemos este prédio — apagar toda a informação…</button>` : ""}
    ${id ? `<button class="cdel" style="padding-top:6px" onclick="armDelete(this,()=>{delCondo('${id}')})">Eliminar condomínio</button>` : ""}
    <div class="ofoot"><button class="btn" onclick="${id ? `openCondo('${id}')` : "closeSheet()"}">Cancelar</button><button class="btn pri" onclick="saveCondo('${id || ""}')">Guardar</button></div>`);
}

/* ---------- 20: condómino numa linha, com ligar e WhatsApp ---------- */
const WA_ICO = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z"/></svg>`;
function cdmItemNovo(x, lab){
  const ns = x.telefone ? splitTels(x.telefone) : []; const n = ns[0];
  const wa = n && waNum(n).length >= 11 && /^(\+?351)?9/.test(n.replace(/^00/, "+"));
  const sub = [n ? fmtTel(n) + (ns.length > 1 ? ` (+${ns.length - 1})` : "") : (x.telefone || ""), x.email, (x.notas || "").split("\n")[0]].filter(Boolean).join(" · ");
  return `<div class="pf-row" onclick="editCdm('${x.id}')" style="cursor:pointer"><span class=t><b style="white-space:normal">${lab ? `<span class="ocn" style="color:var(--accent)">${esc(lab)}</span>` : ""}${esc(x.nome)}</b>${sub ? `<span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</span>` : ""}</span>
    ${n ? `<a class="ichip" href="tel:${esc(n)}" onclick="event.stopPropagation()" aria-label="Ligar"><i class=ico-phone style="margin:0"></i></a>` : ""}${wa ? `<a class="ichip wa" href="https://wa.me/${waNum(n)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" aria-label="WhatsApp">${WA_ICO}</a>` : ""}${!n && x.email ? `<a class="ichip" href="mailto:${esc(x.email)}" onclick="event.stopPropagation()" aria-label="E-mail"><i class=ico-mail style="margin:0"></i></a>` : ""}</div>`;
}

/* ---------- 22: registar contagem com − / + ---------- */
function openRegContagemNovo(loc){
  if(loc && loc !== rcLoc){ rcLoc = loc; rcVal = {}; }
  if(!rcData) rcData = today();
  const Q = (stockQty()[rcLoc]) || {};
  openSheet("Registar contagem", `
    <div class="ft"><div class="box"><small>Local</small><select onchange="openRegContagem(this.value)">${locaisList().map(l => `<option value="${l.id}" ${l.id === rcLoc ? "selected" : ""}>${esc(l.nome)}</option>`).join("")}</select></div></div>
    ${dChips("rc_dia", rcData, { max: today(), onch: "rcData=this.value" })}
    <div class="mini">Use − / + a partir do valor da app, ou escreva o que contou. O que ficar em branco não mexe.</div>
    <div class="fchips"><button type="button" class="fc on" onclick="zVer(0,this,'#rc_lista .rcz')">Com stock</button><button type="button" class="fc" onclick="zVer(1,this,'#rc_lista .rcz')">Todos <small>${stkArtigos().length}</small></button></div>
    <div class="pf-list" id="rc_lista">${stkArtigos().map(a => { const app = Q[a.codigo] || 0; const v = rcVal[a.codigo] ?? ""; const d = v === "" ? "" : Math.round((Number(String(v).replace(",", ".")) - app) * 100) / 100; const z = !app && v === "";
      return `<div class="pf-row${z ? " rcz" : ""}"${z ? ' style="display:none"' : ""}><span class=t><b style="white-space:normal">${esc(a.nome)}</b><span>App: <b class="mono" style="display:inline;font-size:13px;${app < 0 ? "color:var(--red)" : ""}">${numTxt(app)}</b> <span class="dif ${d === "" || d === 0 ? "z" : d > 0 ? "p" : "n"}" id="rcd_${esc(a.codigo)}">${d === "" ? "" : d === 0 ? "certo" : (d > 0 ? "+" : "") + numTxt(d)}</span></span></span>
        ${qtyIn(`placeholder="—" oninput="rcSet('${esc(a.codigo)}', this.value, ${app});rcConta()"`, v, app, true)}</div>`; }).join("")}</div>
    <div class="ofoot"><button class="btn pri" id="rc_btn" onclick="rcRever()">Ver diferenças</button></div>`);
  rcConta();
}
function rcConta(){ const b = $("#rc_btn"); if(!b) return; const L = rcDifs().filter(x => !isNaN(x.d)); const n = L.filter(x => x.d !== 0).length; b.textContent = !L.length ? "Ver diferenças" : n ? `Ver ${n} ${n === 1 ? "diferença" : "diferenças"}` : `Ver contagem (${L.length} certos)`; }

/* ---------- 27: registar horas ---------- */
function openHoraNovo(id, tec){
  const h = id ? S.horas[id] : null; tec = tec || (h && h.tecnico) || ME;
  const dia = h ? h.dia : (window.__fhUltDia || today());
  openSheet(h ? "Corrigir horas" : "Registar horas" + (tec !== ME ? " — " + esc(nm(tec)) : ""), `
    ${dChips("h_dia", dia, { max: today() })}
    ${condoPicker(h ? h.condoId || "" : "")}
    <label class="f"><span>Ou outra tarefa (sem prédio)</span><input id="h_local" value="${esc(h && !h.condoId ? h.local : "")}" placeholder="Ex.: Reunião de manutenção, armazém…"></label>
    <div class="hchips">${tarefasRapidas(tec).map(t => `<button type="button" class="schip" onclick="tarefaRapida(this.textContent)">${esc(t)}</button>`).join("")}</div>
    <div class="grid2"><label class="f"><span>Entrada</span><input id="h_ent" type="time" value="${esc(h ? h.entrada : "")}" oninput="hTot()"></label>
      <div class="f"><span>Saída</span><div style="display:flex;gap:6px"><input id="h_sai" type="time" value="${esc(h ? h.saida : "")}" oninput="hTot()" style="flex:1;min-width:0;border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:var(--kb-ffffff,#fff)"><button type="button" class="btn sm" onclick="hAgora()">Agora</button></div></div></div>
    <div id="h_tot" class="mono" style="font-weight:700;font-size:20px;margin:-4px 0 10px;color:var(--head-t,var(--head))">${h ? "Total: " + hm(h.minutos) : ""}</div>
    <label class="f"><span>Descrição do serviço</span><textarea id="h_desc" rows="2" placeholder="Ex.: Limpeza das escadas e hall">${esc(h ? h.descricao : "")}</textarea></label>
    ${h ? `<button class="cdel" onclick="armDelete(this,()=>apagarHora('${h.id}'))">Apagar este registo</button>` : ""}
    <div class="ofoot">${h ? `<button class="btn" onclick="${fhTec ? `openFolha('${fhTec}')` : "closeSheet()"}">Cancelar</button>` : `<button class="btn" onclick="guardarHora(null,'${tec}',true)">Guardar e outra</button>`}<button class="btn pri" onclick="guardarHora(${h ? `'${h.id}'` : "null"},'${tec}',false)">Guardar</button></div>`);
}
function hAgora(){ const d = new Date(); const m = Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5; const i = $("#h_sai"); if(!i) return; i.value = pad(Math.floor(m / 60) % 24) + ":" + pad(m % 60); hTot(); }

/* ---------- 28: novo trabalho (técnico) ---------- */
function openTrabalhoNovo(cid){
  twLines = []; twFotos = []; twFeito = false;
  const smMe = !IS_ADMIN && !!(S.equipa[ME] || {}).soRegistaMaterial;
  const temExtra = !Object.keys(S.ots).length || Object.values(S.ots).some(o => "extra" in o);
  const mat = `<div id="tw_lines" class="parts"></div>
      ${matList().length ? matPicker("tw_sel", "document.getElementById('tw_nome').style.display=this.value==='__outro'?'':'none'") : ""}
      <div class="addpart"><input id="tw_nome" placeholder="Nome do material" style="${matList().length ? "display:none" : ""}"><input id="tw_qtd" type="number" min="0" step="any" placeholder="Qtd" onkeydown="if(event.key==='Enter')addTwLine()"><button class="btn sm" onclick="addTwLine()">Adicionar</button></div>${fatCampos("tw")}`;
  openSheet("Novo trabalho", `
    ${cid ? "" : aquiBox()}
    ${condoPicker(cid || "")}
    ${smMe || !S.diasCol ? "" : `<div id="tw_cc"><div class="cc"><button type="button" class="btn pri" onclick="saveTrabalho('comecar')">▶ Comecei</button><button type="button" class="btn" disabled>■ Terminei</button></div><div class="cc-t">Vai começar agora? Carregue em <b>Comecei</b> e a app conta o tempo. Se já fez o trabalho, escreva as horas em baixo.</div></div>`}
    ${smMe ? `<label class="f"><span>O que foi feito</span><input id="tw_tit" placeholder="Opcional — ex.: material aplicado no hall"></label>`
      : `<label class="f"><span>O que foi feito *</span><textarea id="tw_notas" rows="4" placeholder="Descreva o serviço: o que estava avariado, o que fez, o que ficou por fazer…"></textarea></label>`}
    <label class="f"><span>Zona / fração</span><input id="tw_zona" placeholder="Ex.: escadas, garagem -1, 2º esq."></label>
    ${secAb("ico-box", "c-amber", "Material usado", "escolha e carregue em Adicionar", mat, true)}
    ${smMe ? "" : `<div class="pf-list" style="margin-bottom:12px"><label class="otog"><span class=t><b>Só aplicação de material</b><small>sem horas nem deslocação</small></span><input type="checkbox" id="tw_so" onchange="for(const k of ['tw_tempo','tw_cc']){const e=document.getElementById(k);if(e)e.style.display=this.checked?'none':''}"></label></div>
    <div id="tw_tempo">${secAb("ico-cal", "c-blue", "Tempo gasto", "horas e deslocações", `<div id="tw_dias">${diasRows([{ d: today(), m: 0 }], "twDiasMud()", !S.diasCol)}</div>
        <div style="display:flex;gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap">${S.diasCol ? `<button type="button" class="btn sm" onclick="maisDia('tw_dias', true)">+ Mais horas no mesmo dia</button><button type="button" class="btn sm" onclick="maisDia('tw_dias')">+ Mais um dia</button>` : ""}
        <span class="tw-desl" style="display:flex;gap:6px;align-items:center;margin-left:auto">Deslocações <input id="tw_d" type="number" min="0" value="1" style="width:56px;border:1px solid var(--line);border-radius:10px;padding:8px"></span></div>
        ${temExtra ? `<div style="margin-top:10px"><b style="font-size:14px">Manutenção extra</b><div class="${segCls()}" id="tw_extra" style="margin-top:6px">${exOpcoes().map(([k,l]) => `<button type="button" data-k="${k}" class="${k===""?"on":""}" onclick="[...this.parentNode.children].forEach(b=>b.classList.toggle('on', b===this))">${l}</button>`).join("")}</div></div>` : ""}`, true)}</div>
    ${secAb("ico-camera", "c-grey", "Fotografias", "nenhuma", `<label class="btn sm" style="cursor:pointer"><i class=ico-camera></i>Juntar fotos<input type="file" accept="image/*" multiple style="display:none" onchange="twFotos.push(...this.files);this.value='';document.getElementById('tw_nf').textContent=twFotos.length+' foto(s)'"></label>`, false, "tw_nf")}`}
    <div class="ofoot"><button class="btn" onclick="saveTrabalho(false)">Acabar depois</button><button class="btn pri" onclick="saveTrabalho(true)"><i class=ico-check></i>Concluir</button></div>`);
  drawTwLines(); if(!cid) autoDetetar();
}

/* ---------- 29–30: plano do técnico ---------- */
function agNaoAbrirNovo(id){
  const o = S.ots[id]; if(!o) return;
  openSheet("Não consegui fazer", `<p style="margin-top:0"><b>${esc(agCod(o))} · ${esc(o.titulo || "")}</b></p>
    <div class="f"><span>Porquê?</span><div>${AG_MOTIVOS.map((m, i) => `<label class="rbtn${i === 0 ? " on" : ""}"><input type="radio" name="ag_mot" value="${esc(m)}" ${i === 0 ? "checked" : ""} style="display:none" onchange="for(const x of this.closest('div').children)x.classList.toggle('on',x===this.parentNode)">${esc(m)}</label>`).join("")}</div></div>
    <label class="f"><span>Nota (opcional)</span><input id="ag_nota" placeholder="Ex.: falta o motor do portão"></label>
    <div class="mini">Passa para o próximo dia útil. O escritório vê o motivo.</div>
    <div class="ofoot"><button class="btn" onclick="closeSheet()">Cancelar</button><button class="btn pri" onclick="agNaoGuardar('${id}')">Guardar</button></div>`);
}
function agMarcarNovo(id){
  const o = id ? S.ots[id] : null;
  const minhas = Object.values(S.ots).filter(agPodeMarcar).sort((a, b) => (a.agendaDia || "9").localeCompare(b.agendaDia || "9") || agIdade(b) - agIdade(a));
  const dia = o && o.agendaDia && o.agendaDia >= today() ? o.agendaDia : agProxUtil(today());
  const uteis = []; let d = today(); for(let i = 0; uteis.length < 5 && i < 10; i++){ const w = new Date(d + "T12:00").getDay(); if(w !== 0 && w !== 6) uteis.push(d); d = addDays(d, 1); }
  const lab = x => { const k = diffDays(x, today()); return k === 0 ? "Hoje" : k === 1 ? "Amanhã" : DSEM[new Date(x + "T12:00").getDay()] + " " + Number(x.slice(8)); };
  const opt = x => `<option value="${x.id}" ${o && x.id === o.id ? "selected" : ""}>${esc(agCod(x))} ${esc(x.titulo || "")}${x.agendaDia ? " · " + agDiaCurto(x.agendaDia) : ""}</option>`;
  openSheet("Pôr no plano", `
    <p class="mini" style="margin-top:0">Para o que já combinou com o cliente. Fica marcado com 📌 e o escritório vê-o no Plano.</p>
    ${o ? `<p style="margin:0 0 10px"><b>${esc(agCod(o))} · ${esc(o.titulo || "")}</b></p><input type="hidden" id="am_ot" value="${o.id}">` : `
    <div class="seg" style="margin-bottom:12px"><button id="am_t1" class="on" onclick="agMarcarTipo(1)">Uma das minhas ordens</button><button id="am_t2" onclick="agMarcarTipo(2)">Tarefa nova</button></div>
    <div id="am_w1"><label class="f"><span>Ordem</span><select id="am_ot">${minhas.length ? minhas.map(opt).join("") : `<option value="">Não tem ordens abertas</option>`}</select></label></div>
    <div id="am_w2" hidden><label class="f"><span>O que vai fazer *</span><input id="f_tit" placeholder="Ex.: Ver infiltração no 2.º esq."></label>${condoPicker("")}</div>`}
    <div class="f"><span>Dia *</span>${dChips("am_dia", dia, { ops: uteis.map(x => [x, lab(x)]), min: today() })}</div>
    <label class="f"><span>Nota (opcional)</span><input id="am_nota" placeholder="Ex.: às 10h, com o 3.º dto."></label>
    ${o && o.agendaDia && o.agendaFixa ? `<button class="cdel" onclick="agMarcarTirar('${o.id}')">Tirar do plano</button>` : ""}
    <div class="ofoot"><button class="btn" onclick="${o ? `openOt('${o.id}')` : "closeSheet()"}">Cancelar</button><button class="btn pri" onclick="agMarcarGuardar()">Pôr no plano</button></div>`);
}

/* ---------- v265: listas de escolha da própria app (no PC e no Android a lista nativa destoa) ----------
   Os <select> do cabeçalho "de → para" (.ft) e os filtros em botão (select.fc) passam a abrir uma lista
   com o aspeto da app. O <select> fica escondido e continua a ser ele a guardar o valor. No iPhone fica a nativa. */
let SPK_AB = null;
function spkTodos(){
  document.body.classList.add("dn");
  // sugestões (ex.: fornecedor) com o aspeto da app em vez da lista nativa do navegador
  for(const i of document.querySelectorAll("#sheet input[list]:not([data-pk])")){
    const dl = document.getElementById(i.getAttribute("list")); i.dataset.pk = "1";
    const vals = dl ? [...dl.options].map(o => o.value).filter(Boolean) : []; i.removeAttribute("list"); i.autocomplete = "off";
    const mostrar = () => { spkFechar(); if(i.dataset.extOn) return; const q = i.value.trim(); const L = vals.filter(v => !q || hit(v, q)).slice(0, 30); const ext = i.dataset.ext && !vals.includes(i.value);
      if(!ext && (!L.length || (L.length === 1 && L[0] === i.value))) return;
      const p = document.createElement("div"); p.className = "spkp"; p.__s = i;
      p.innerHTML = L.map(v => `<button type="button" class="${v === i.value ? "on" : ""}" data-v="${esc(v)}"><span>${esc(v)}</span></button>`).join("")
        + (ext ? `<button type="button" class="spkx" data-x="1"><span>＋ Pessoa externa (escrever)</span></button>` : "");
      p.onmousedown = e => e.preventDefault();
      p.onclick = e => { e.stopPropagation(); const x = e.target.closest("button[data-v],button[data-x]"); if(!x) return; spkFechar();
        if(x.dataset.x){ i.value = ""; i.dataset.extOn = "1"; i.placeholder = "Nome da pessoa externa"; i.focus(); return; }
        i.value = x.dataset.v; i.dispatchEvent(new Event("change", { bubbles: true })); };
      document.body.appendChild(p); SPK_AB = p; spkPos(p, i); };
    i.addEventListener("focus", mostrar); i.addEventListener("input", mostrar); i.addEventListener("click", e => e.stopPropagation());
    i.addEventListener("blur", () => setTimeout(() => { if(document.activeElement !== i) delete i.dataset.extOn; if(SPK_AB && SPK_AB.__s === i) spkFechar(); }, 300));
  }
  // caixas de data (De/Até, dia…): no PC e no Android abrem o calendário da app em vez do do navegador
  if(!isIOS) for(const i of document.querySelectorAll('#sheet input[type="date"]:not(.dcin):not([data-pk]), #app input[type="date"]:not([data-pk])')){
    if(tab === "equipa" && !i.closest("#sheet")) continue; i.dataset.pk = "1";
    i.addEventListener("mousedown", e => e.preventDefault());
    i.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); if(!i.disabled && !i.readOnly) dcAbrir(i, i); });
    i.addEventListener("keydown", e => { if(e.key === " " || e.key === "Enter"){ e.preventDefault(); dcAbrir(i, i); } });
  }
  if(isIOS) return;
  // todas as listas das janelas e da página (menos a Equipa, que fica como está, e as escondidas)
  for(const s of document.querySelectorAll("#sheet select:not([data-pk]), #app select:not([data-pk])")){
    if(s.multiple || s.hidden || s.style.display === "none" || (tab === "equipa" && !s.closest("#sheet") && !s.classList.contains("fc"))) continue;
    s.dataset.pk = "1"; const b = document.createElement("button"); b.type = "button";
    const tipo = s.classList.contains("fc") ? "fc" : s.closest(".ft") ? "ft" : "f";
    b.className = tipo === "fc" ? s.className + " dd spkb" : tipo === "ft" ? "ftb spkb" : "spkf spkb" + (s.classList.contains("search") ? " srch" : "");
    if(tipo === "f" && s.getAttribute("style")) b.style.cssText = s.getAttribute("style"); b.innerHTML = "<span></span>";
    if(s.getAttribute("onclick")) b.setAttribute("onclick", s.getAttribute("onclick"));
    b.addEventListener("click", e => { e.stopPropagation(); if(!s.disabled) spkAbrir(s, b); });
    s.style.display = "none"; s.after(b); s.__pkb = b;
    // valor mudado pelo código (ex.: técnico da zona ao escolher o prédio): o botão acompanha
    const dv = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value"), di = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "selectedIndex");
    Object.defineProperty(s, "value", { get(){ return dv.get.call(this); }, set(v){ dv.set.call(this, v); spkSync(this); }, configurable: true });
    Object.defineProperty(s, "selectedIndex", { get(){ return di.get.call(this); }, set(v){ di.set.call(this, v); spkSync(this); }, configurable: true });
    spkSync(s);
  }
  for(const s of document.querySelectorAll("select[data-pk]")) if(s.__pkb) spkSync(s);
}
function spkPos(p, b){
  const r = b.getBoundingClientRect(); const W = Math.min(p.classList.contains("dcal") ? 300 : Math.max(r.width + 24, 240), innerWidth - 16); p.style.width = W + "px";
  p.style.left = Math.max(8, Math.min(r.left - 12, innerWidth - W - 8)) + "px";
  const vv = window.visualViewport, H = vv ? Math.min(innerHeight, vv.height + vv.offsetTop) : innerHeight;
  const abaixo = H - r.bottom - 12, cal = p.classList.contains("dcal"), h = Math.min(p.scrollHeight + 2, cal ? 380 : 340);   // o calendário tem de caber inteiro: senão abre para cima
  if(abaixo >= (cal ? h : Math.min(h, 220)) || abaixo >= r.top){ p.style.top = (r.bottom + 6) + "px"; p.style.maxHeight = Math.max(160, Math.min(cal ? 380 : 340, abaixo)) + "px"; }
  else { p.style.maxHeight = Math.min(cal ? 380 : 340, r.top - 14) + "px"; p.style.top = (r.top - 6 - Math.min(h, r.top - 14)) + "px"; }
}
function spkSync(s){ const b = s.__pkb; if(!b) return; const o = s.options[s.selectedIndex]; const t = o ? o.textContent : ""; if(b.firstChild.textContent !== t) b.firstChild.textContent = t;
  b.disabled = s.disabled; if(s.classList.contains("fc")){ const c = s.className + " dd spkb"; if(b.className !== c) b.className = c; } }
function spkFechar(){ if(SPK_AB){ SPK_AB.remove(); SPK_AB = null; } }
function spkAbrir(s, b){
  const era = SPK_AB && SPK_AB.__s === s; spkFechar(); if(era) return;
  const p = document.createElement("div"); p.className = "spkp"; p.__s = s;
  const op = o => `<button type="button" class="${o.selected ? "on" : ""}" data-v="${esc(o.value)}"><span>${esc(o.textContent)}</span>${o.selected ? "<b>✓</b>" : ""}</button>`;
  p.innerHTML = [...s.children].map(c => c.tagName === "OPTGROUP" ? `<div class="spkg">${esc(c.label)}</div>` + [...c.children].map(op).join("") : op(c)).join("");
  p.onclick = e => { e.stopPropagation(); const x = e.target.closest("button[data-v]"); if(!x) return; spkFechar();
    if(s.value !== x.dataset.v){ s.value = x.dataset.v; s.dispatchEvent(new Event("change", { bubbles: true })); }
    for(const o of document.querySelectorAll("select[data-pk]")) spkSync(o); };
  document.body.appendChild(p); SPK_AB = p;
  spkPos(p, b);
  const on = p.querySelector("button.on"); if(on) on.scrollIntoView({ block: "nearest" });
}
document.addEventListener("click", e => { spkFechar();
  // lista de material aberta por baixo do campo (PC): fecha ao clicar fora
  if(document.body.classList.contains("dn") && innerWidth >= 900) for(const p of document.querySelectorAll(".mpk-p")) if(p.style.display !== "none" && !p.closest(".mpk").contains(e.target)) p.style.display = "none"; }); document.addEventListener("keydown", e => { if(e.key === "Escape") spkFechar(); });
// com o teclado aberto (telemóvel) a página mexe-se: as sugestões do campo em que se escreve acompanham em vez de fechar
const spkEscrever = () => SPK_AB && SPK_AB.__s && SPK_AB.__s.tagName === "INPUT" && document.activeElement === SPK_AB.__s;
const spkMexeu = () => { if(spkEscrever()) spkPos(SPK_AB, SPK_AB.__s); else spkFechar(); };
addEventListener("resize", spkMexeu); document.addEventListener("scroll", e => { if(SPK_AB && !SPK_AB.contains(e.target)) spkMexeu(); }, true);
if(window.visualViewport){ visualViewport.addEventListener("resize", () => { if(spkEscrever()) spkPos(SPK_AB, SPK_AB.__s); }); visualViewport.addEventListener("scroll", () => { if(spkEscrever()) spkPos(SPK_AB, SPK_AB.__s); }); }
{ let t = 0; new MutationObserver(() => { if(!t) t = requestAnimationFrame(() => { t = 0; spkTodos(); }); }).observe(document.body, { childList: true, subtree: true }); }

/* ---------- v267: janelas da Equipa (ficha da pessoa, acessos, tarifas, empresa, dados) ---------- */
async function pTog(f, id, v){ await window[f](id, v); if(S.equipa[id]) openPessoa(id); }
const iniciaisDe = n => { const p = String(n || "?").trim().split(/\s+/); return ((p[0] || "?")[0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase(); };
function openPessoaNovo(id){
  const x = S.equipa[id]; if(!x) return; const self = id === ME; const tec = x.papel === "tec" && VE_STOCK(); const tt = S.tarTec[id];
  const tog = (f, v, t, sub) => `<label class="otog"><span class=t><b>${t}</b>${sub ? `<small>${sub}</small>` : ""}</span><input type="checkbox" ${v ? "checked" : ""} onchange="pTog('${f}','${id}',this.checked)"></label>`;
  openSheet(esc(x.nome), `
    <div class="panel" style="display:flex;align-items:center;gap:12px;padding:14px"><span class="av" style="width:44px;height:44px;font-size:16px">${esc(iniciaisDe(x.nome))}</span><span style="min-width:0"><b style="display:block;font-size:17px">${esc(x.nome)}</b><span style="font-size:13px;color:var(--muted)">${esc(x.email || "")}${x.ativo ? "" : " · conta desativada"}</span></span></div>
    <h3 class="sech">Dados</h3>
    <div class="panel"><label class="f"><span>Nome</span><input id="e_nome" value="${esc(x.nome)}"></label>
      <label class="f"><span>Telemóvel</span><input id="e_tel" type="tel" value="${esc(x.telefone)}"></label>
      <div class="f" style="margin-bottom:0"><span>Perfil</span>${self ? `<div style="font-size:14px;padding:4px 0">${x.papel === "admin" ? "Administrativo" : "Técnico"} <span style="color:var(--muted)">· não pode mudar o seu próprio perfil</span></div><input type="hidden" id="e_papel" value="${esc(x.papel)}">` : chipSel("e_papel", [["tec", "Técnico"], ["admin", "Administrativo"]], x.papel === "admin" ? "admin" : "tec")}</div></div>
    ${tec ? `<h3 class="sech">Trabalho</h3>
    ${secAb("ico-wrench", "c-amber", "Tarifa de mão de obra", tt ? `${eur(tt.hora1)} a 1.ª hora + ${eur(tt.hora)}/h` : `tarifa normal (${eur(S.tarifas.hora)}/h)`, `<div class="mini" style="margin-top:0">Deixe em branco para usar a tarifa normal.</div>
      <div class="grid2"><label class="f" style="margin:0"><span>1.ª hora (€)</span><input id="tt_h1" inputmode="decimal" value="${tt ? String(tt.hora1).replace(".", ",") : ""}" placeholder="Ex.: 40"></label>
      <label class="f" style="margin:0"><span>Horas seguintes (€/h)</span><input id="tt_h" inputmode="decimal" value="${tt ? String(tt.hora).replace(".", ",") : ""}" placeholder="Ex.: 20"></label></div>
      <button class="btn" style="width:100%;justify-content:center;margin-top:10px" onclick="setTarTec('${id}').then(()=>openPessoa('${id}'))">Guardar tarifa</button>`)}
    <div class="pf-list" style="margin-bottom:12px"><button type="button" class="pf-row" onclick="openRonda('${id}')"><span class="ic c-green"><i class=ico-clip></i></span><span class=t><b>Ronda semanal</b><span>${rondaLista(id).length ? rondaLista(id).length + " prédios todas as semanas" : "sem lista de prédios"}</span></span><span class="chev">›</span></button>${tog("setRondaOn", x.rondaOn, "Ronda semanal ativa", rondaLista(id).length ? "o técnico vê a ronda no Hoje" : "ponha primeiro a lista de prédios")}</div>
    <div class="pf-list" style="margin-bottom:12px">${tog("setFolhaHoras", x.folhaHoras, "Folha de horas", "só para si")}
      ${x.folhaHoras ? tog("setFolhaVer", x.folhaVer, "O técnico vê a folha", "da semana, sem valores") + `<button type="button" class="pf-row" onclick="abrirFolha('${id}')"><span class="ic c-blue"><i class=ico-clip></i></span><span class=t><b>Ver folha de horas e declaração</b></span><span class="chev">›</span></button>` : ""}</div>` : ""}
    <h3 class="sech">Acesso</h3>
    <div class="pf-list" style="margin-bottom:12px">
      <div class="pf-row"><span class=t><span>E-mail de entrada</span><b>${esc(x.email || "")}</b></span></div>
      <button type="button" class="pf-row" onclick="resetPw('${id}')"><span class="ic c-grey"><i class=ico-lock></i></span><span class=t><b>Repor palavra-passe</b></span><span class="chev">›</span></button>
      ${!self && VE_STOCK() && x.papel !== "admin" ? tog("setSoRegMat", x.soRegistaMaterial, "Só regista material", "sem tempo, notas nem fotos") : ""}
      ${!self && VE_STOCK() ? tog("setVePlano", x.vePlano, "Partilhar o Plano", x.papel === "admin" ? "vê o separador Plano" : "vê «O meu dia» no Início") : ""}
      ${!self && VE_STOCK() ? tog("setVePrev", x.vePrev, "Partilhar a Preventiva", x.papel === "admin" ? "vê o separador Preventiva" : "vê os seus planos preventivos") : ""}
      ${!self && VE_STOCK() && x.papel !== "admin" ? tog("setPedeMat", x.pedeMat, "Pode pedir material", "botão «Preciso de material» na ordem") : ""}
      ${!self && VE_STOCK() && x.papel !== "admin" ? tog("setVisualNovo", x.visualNovo, "Visual novo", "o aspeto novo da app, com modo escuro") : ""}
      ${!self && VE_STOCK() && x.papel === "admin" ? tog("setVeFat", x.veFat, "Partilhar a Faturação", "vê o separador Faturação (sem o que o Jorge Meireles recebe)") : ""}
      ${!self && VE_STOCK() ? tog("setOculto", x.oculto, "Conta de teste", "só eu vejo esta pessoa") : ""}</div>
    ${self ? "" : `<button class="cdel" ${x.ativo ? "" : 'style="color:var(--green)"'} data-label="${x.ativo ? "Desativar conta" : "Reativar conta"}" onclick="${x.ativo ? `openDesativar('${id}')` : `armDelete(this,()=>setAtivo('${id}',true))`}">${x.ativo ? "Desativar conta" : "Reativar conta"}</button>`}
    <div class="ofoot"><button class="btn" onclick="closeSheet()">Cancelar</button><button class="btn pri" onclick="savePessoa('${id}')">Guardar</button></div>`);
}
function abrirAcessosNovo(filtro){
  const lista = acessos || []; const sete = Date.now() - 7 * 86400e3; const porPessoa = {};
  for(const a of lista){ const p = porPessoa[a.user_id] || (porPessoa[a.user_id] = { ult: a, n7: 0, n30: 0 }); p.n30++; if(Date.parse(a.quando) >= sete) p.n7++; }
  const fh = d => { const t = new Date(d); return fmtCurta(iso(t)) + " " + t.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }); };
  const ps = pessoas().filter(p => p.ativo).sort((a, b) => ((porPessoa[b.id] || {}).ult || {}).quando > ((porPessoa[a.id] || {}).ult || {}).quando ? 1 : -1);
  const mostrar = filtro ? lista.filter(a => a.user_id === filtro) : lista;
  openSheet("Acessos à app", `<div class="mini" style="margin-top:0">Últimos 30 dias. Conta uma entrada sempre que alguém abre a app (no máximo uma a cada 30 minutos por aparelho). Só a sua conta vê isto.</div>
    <div class="pf-list">${ps.map(p => { const x = porPessoa[p.id]; return `<button type="button" class="pf-row" style="${filtro === p.id ? "background:var(--kb-fff6ec,#fff6ec)" : ""}" onclick="abrirAcessos(${filtro === p.id ? "" : `'${p.id}'`})"><span class="av">${esc(iniciaisDe(p.nome))}</span><span class=t><b>${esc(p.nome)}</b><span>${x ? fh(x.ult.quando) + " · " + esc(x.ult.aparelho || "") : "Nunca acedeu"}</span></span><span style="text-align:right;white-space:nowrap"><b class="mono" style="font-size:17px">${x ? x.n7 : 0}</b><span style="display:block;font-size:11.5px;color:var(--muted)">7 dias · ${x ? x.n30 : 0} em 30</span></span></button>`; }).join("")}</div>
    <div style="margin-top:12px">${secAb("ico-clip", "c-grey", filtro ? "Acessos de " + esc(nm(filtro)) : "Todos os acessos", `${mostrar.length} ${mostrar.length === 1 ? "entrada" : "entradas"}`, `<div class="pf-list" style="max-height:340px;overflow:auto">${mostrar.slice(0, 200).map(a => `<div class="pf-row" style="min-height:0;padding:9px 12px"><span class=t><b style="font-size:14px">${esc(nm(a.user_id))}</b><span>${esc(a.aparelho || "")}</span></span><span class="mono" style="font-size:13px;white-space:nowrap">${fh(a.quando)}</span></div>`).join("") || '<div class="pf-row"><span class=t><span>Ainda sem acessos registados.</span></span></div>'}</div>`, !!filtro)}</div>`);
}
function empresaPanelNovo(){
  const e = S.empresa || {};
  return `<div class="mini" style="margin-top:0">Nome e logótipo que aparecem no topo e no rodapé dos relatórios, guias e resumos. Pode mudar ou apagar quando quiser.</div>
    <div class="panel"><label class="f"><span>Nome</span><input id="em_nome" value="${esc(e.nome || "")}" placeholder="Ex.: Nome da empresa"></label>
      <label class="f" style="margin-bottom:0"><span>Frase (opcional)</span><input id="em_sub" value="${esc(e.subtitulo || "")}" placeholder="Ex.: Gestão de condomínios"></label></div>
    <h3 class="sech">Logótipo</h3>
    <div class="panel" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
      ${e.logo ? `<img src="${esc(e.logo)}" alt="" style="height:64px;max-width:240px;object-fit:contain;background:var(--kb-ffffff,#fff);border:1px solid var(--line);border-radius:10px;padding:6px">` : `<span style="font-size:14px;color:var(--muted)">Sem logótipo</span>`}
      <span style="display:flex;flex-direction:column;gap:6px;margin-left:auto"><label class="btn sm" style="cursor:pointer;justify-content:center">${e.logo ? "Trocar" : "Escolher logótipo"}<input type="file" accept="image/*" style="display:none" onchange="empresaLogo(this)"></label>
      ${e.logo ? `<button class="btn sm" style="color:var(--red);justify-content:center" onclick="empresaGuardar({logo:''})">Tirar</button>` : ""}</span></div>
    <div class="ofoot"><button class="btn" onclick="closeSheet()">Fechar</button><button class="btn pri" onclick="empresaTexto()">Guardar</button></div>`;
}
function dadosPanelNovo(){
  if(!VE_STOCK()) return `<div class="pf-list"><button type="button" class="pf-row" onclick="exportCSV()"><span class="ic c-blue"><i class=ico-down></i></span><span class=t><b>Exportar ordens</b><span>para abrir no Excel (CSV)</span></span><span class="chev">›</span></button></div>`;
  const u = ultimaCopia(); const dias = u ? diffDays(today(), String(u).slice(0, 10)) : null; const cor = dias == null || dias > 10 ? "c-red" : dias > 7 ? "c-amber" : "c-green";
  const nf = Object.values(S.ots).reduce((a, o) => a + (o.fotos || []).length, 0); const mb = Math.round(nf * 0.18);
  return `<div class="pf-list" style="margin-bottom:12px"><div class="pf-row"><span class="ic ${cor}"><i class=ico-save></i></span><span class=t><b>${u ? `Última cópia ${dias === 0 ? "hoje" : dias === 1 ? "ontem" : `há ${dias} dias`}` : "Ainda não há cópias"}</b><span>${u ? fmtDate(String(u).slice(0, 10)) + " · " : ""}faça uma por semana</span></span></div></div>
    <button class="btn pri bigbtn" onclick="backupCompleto(this)"><i class=ico-save></i>Fazer cópia de segurança</button>
    <div class="mini">Guarde o ficheiro fora do computador (pen, Google Drive, OneDrive ou e-mail para si próprio). O plano gratuito do Supabase <b>não faz cópias</b>; se um dia for preciso, os dados repõem-se a partir deste ficheiro.</div>
    <div class="pf-list" style="margin:12px 0"><button type="button" class="pf-row" onclick="exportCSV()"><span class="ic c-blue"><i class=ico-down></i></span><span class=t><b>Exportar ordens</b><span>para abrir no Excel (CSV)</span></span><span class="chev">›</span></button>
      <div class="pf-row"><span class="ic c-grey"><i class=ico-camera></i></span><span class=t><b>Fotografias: ${nf}</b><span>cerca de ${mb} MB de 1 000 MB gratuitos</span><div class="bar"><i style="width:${Math.min(100, Math.max(1, mb / 10))}%"></i></div></span></div></div>
    <div class="mini">O Supabase suspende projetos gratuitos sem uso durante uma semana — em férias, abra a app pelo menos uma vez por semana.</div>`;
}

/* =====================================================================
   Visual "Claro Grafite" (por agora só para o Daniel, ver NV): topo, Início por prioridades,
   Ordens por urgência com a ordem aberta ao lado no PC, e cartão grande do técnico.
   ===================================================================== */
const NV_SIMB = `<span class="nv-simb"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M2 21h20M8 8h3M8 12h3"/><path d="M8.5 16.5l2.5-2.5"/><circle cx="12" cy="13" r="1.6"/></svg></span>`;
function nvAplicar(){
  const on = NV() || nvEntrada(), h = document.documentElement;
  if(mode === "ok" && ME && NV() !== (lsGet("nv") === 1)) lsSet("nv", NV() ? 1 : 0);
  h.classList.toggle("nv", on);
  h.classList.toggle("nv-ord", NV() && mode === "ok" && (tab === "ordens" || tab === "condos" || tab === "enc"));
  h.classList.toggle("nv-eq", tab === "equipa");
  const h1 = document.querySelector("header h1"); const f = h1 && h1.querySelector(".nv-flat");
  if(h1 && on && !f) h1.insertAdjacentHTML("beforeend", `<img class="nv-flat" src="flat-logo.png" alt="FLAT Condomínios">`);
  if(!on && f) f.remove();
  // ícone branco: o iPhone usa o que estiver aqui no momento de "Adicionar ao ecrã principal"
  for(const [sel, n] of [['link[rel="apple-touch-icon"]', 180], ['link[rel="icon"]', 192]]){ const l = document.querySelector(sel), u = `icone${on ? 3 : 2}-${n}.png`; if(l && l.getAttribute("href") !== u) l.setAttribute("href", u); }
}
// PC, separador Ordens: a janela da ordem fica encostada à direita da lista em vez de abrir por cima
const nvMQ = window.matchMedia ? matchMedia("(min-width:1100px)") : { matches: false };
const nvDoca = () => document.documentElement.classList.contains("nv-doca") && $("#scrim").classList.contains("open");
function nvDocar(on){
  on = !!on && NV() && (tab === "ordens" || tab === "condos" || tab === "enc") && nvMQ.matches; if(!on) nvPredio = "";
  document.documentElement.classList.toggle("nv-doca", on); nvMarcar();
}
function nvMarcar(){ const on = nvDoca(); document.querySelectorAll("#lst .nvo").forEach(e => e.classList.toggle("sel", on && (e.dataset.en ? e.dataset.en === enSel : e.dataset.co ? e.dataset.co === nvPredio : !nvPredio && e.dataset.ot === String(sheetOrdem)))); }
let nvPredio = "";
// ao saltar de uma ordem para outra, grava já as notas que ainda estavam à espera
function nvGuardarNotas(nova){
  const a = sheetOrdem, tn = document.getElementById("t_notas");
  if(!a || a === nova || !S.ots[a] || !tn || tn.disabled || tn.readOnly) return;
  clearTimeout(notesTimer); if(tn.value !== (S.ots[a].notas || "")) updOt(a, { notas: tn.value }, true);
}
const nvAtraso = o => ativa(o) && !!o.data && o.data < today();
const nvPlural = (n, a, b) => n === 1 ? a : b;
const nvIniciais = n => { const x = String(n || "?").trim().split(/\s+/); return ((x[0] || "?")[0] + (x.length > 1 ? x[x.length - 1][0] : "")).toUpperCase(); };
const nvEtiqueta = o => o.estado === "concluida" ? '<span class="nve feito">Concluída</span>' : o.estado === "curso" ? '<span class="nve curso">Em curso</span>' : o.estado === "orcamento" ? '<span class="nve">Orçamento</span>' : nvAtraso(o) ? '<span class="nve atraso">Em atraso</span>' : '<span class="nve">Aberta</span>';
// linha de ordem: dia, prédio em destaque, o que é, pessoa e número
function nvCard(o, semCondo, semTec){
  const c = S.condos[condoOf(o)] || {}; const d = String((o.estado === "concluida" ? o.concluida : o.data) || "").slice(0, 10);
  const [y, m, dd] = d.split("-"); const nf = (o.fotos || []).length;
  const tit = `${o.agendaFixa ? "📌 " : ""}${isTrab(o) ? "<i class=ico-wrench></i>" : ""}${esc(o.titulo)}${isExt(o) ? " <i class=ico-lift></i>" : ""}`;
  const pess = !IS_ADMIN || semTec ? "" : o.tecnico ? esc(nm(o.tecnico)) : `<span class="nvw">Por atribuir</span>${gecResp(o) ? " (Gecond: " + esc(gecResp(o)) + ")" : ""}`;
  const urg = ativa(o) && isUrg(o) ? `<span class="nvw">${o.prioridade === "muito" ? "Muito urgente" : "Urgente"}</span>` : "";
  const pe = [urg, pess, numOt(o) ? "n.º&nbsp;" + esc(numOt(o)) : "", nf ? `<i class=ico-camera></i>${nf}` : ""].filter(Boolean).join(" · ");
  const pred = semCondo ? "" : c.nome ? `${esc(c.nome)}${c.codigo ? ` <span class="cod">${esc(c.codigo)}</span>` : ""}` : "Sem condomínio";
  return `<div class="nvo${nvAtraso(o) ? " atraso" : ""}${nvDoca() && sheetOrdem === o.id ? " sel" : ""}" data-ot="${o.id}" onclick="openOt('${o.id}')"><span class="dia">${d ? `${+dd}<small>${MES_CURTO[+m - 1]}${y !== today().slice(0, 4) ? " " + y.slice(2) : ""}</small>` : "<small>sem data</small>"}</span><span class="tx">${pred ? `<b>${pred}</b><span class="oq">${tit}</span>` : `<b>${tit}</b>`}<span class="qm">${pe}</span></span>${nvEtiqueta(o)}</div>`;
}
const nvLista = (l, a, b) => `<div class="ocl">${l.map(o => nvCard(o, a, b)).join("")}</div>`;
const nvPri = o => ({ muito: 0, alta: 1 })[o.prioridade] ?? 2;
// No escritório a ordem abre para ver e gerir. Horas, material e concluir só depois de "Registar trabalho" (nvTrab = ordem em registo)
let nvTrab = "", nvTrabAb = false;   // nvTrabAb: estava por fechar; ao concluir volta à consulta
const nvConsulta = o => NV() && IS_ADMIN && !!o && nvTrab !== o.id && o.tecnico !== ME;
function nvRegistar(id){ nvTrab = id; nvTrabAb = S.ots[id].estado !== "concluida"; openOt(id); }
function nvReabrir(id){ nvTrab = id; nvTrabAb = false; setEstado(id, "curso"); nvTrabAb = true; if(sheetRefresh) sheetRefresh(); }
function nvVoltar(id){ nvGuardarNotas(null); nvTrab = ""; openOt(id); }
function nvFicha(o){
  const id = o.id, c = S.condos[condoOf(o)] || {}, cid = condoOf(o), p = PRIOR[o.prioridade] || PRIOR.media, fechada = o.estado === "concluida", ext = isExt(o);
  const fotos = o.fotos || []; if(fotos.length) ensureUrls(fotos).then(ch => { if(ch && sheetRefresh) sheetRefresh(); });
  const tel = o.tecnico ? phoneOf(o.tecnico) : "", temCdm = cid && Object.values(S.cdm).some(x => x.condoId === cid);
  const notas = String(o.notas || "").trim(), dias = (Array.isArray(o.dias) ? o.dias : []).filter(x => Number(x.m) > 0 || x.n), pecas = o.pecas || [], ck = o.checklist || [];
  const dl = l => l.filter(x => x[1]).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("");
  const bt = [];
  if(cid) bt.push(temCdm ? `<button class="otop-b" onclick="openCondo('${cid}','cdm')"><i class=ico-users></i>Condóminos</button>` : `<button class="otop-b" onclick="editCdm(null,'${cid}','${id}')"><i class=ico-users></i>+ Condómino</button>`);
  if(tel) bt.push(`<a class="otop-b" href="tel:${esc(tel.replace(/[^+\d]/g, ""))}"><i class=ico-phone></i>Ligar</a>`, `<a class="otop-b" href="${esc(waLink(tel, waOrdem(o)))}" target="_blank" rel="noopener"><i class=ico-mobile></i>WhatsApp</a>`);
  if(rotaUrl(c)) bt.push(`<a class="otop-b" href="${rotaUrl(c)}" target="_blank" rel="noopener"><i class=ico-pin></i>Mapa</a>`);
  const feito = dl([["Concluída", fechada && o.concluida ? fmtDate(o.concluida) + (o.concluidoPor ? " por " + esc(nm(o.concluidoPor)) : "") : ""], ["Empresa", ext || o.semCusto ? esc(o.empresa || "") : ""], ["Contactada em", ext && o.contactada ? fmtDate(o.contactada) : ""], ["Referência", ext ? esc(o.refExterna || "") : ""],
    ["Tempo", !ext && Number(o.tempo) > 0 ? tempoTxt(o) : ""], ["Material", pecas.map(x => `${esc(x.n)} × ${esc(x.q)}`).join("<br>")], ["Extra", o.extra ? exNome(o.extra) : ""], ["Falta fazer", esc(o.falta || "")], ["Verificações", ck.length ? `${ck.filter(x => x.ok).length} de ${ck.length}` : ""], ["Valor", fechada && !ext && !o.jaTratada && !smOt(o) ? eur(valores(o).total) : ""]]);
  const txt = [notas && esc(notas), ...dias.filter(x => x.n).map(x => `${x.d ? "<b>" + fmtCurta(x.d) + "</b> " : ""}${esc(x.n)}`)].filter(Boolean).join("\n");
  return `<div class="nvf"><div class="otop">
    <div class="otop-tg"><span class="nve${o.estado === "curso" ? " curso" : fechada ? " feito" : ""}">${ESTADOS[o.estado] || esc(o.estado || "")}</span>${isUrg(o) ? `<span class="nve atraso">${p[0]}</span>` : ""}<span class="nve">${esc(tipoNome(o.tipo))}</span><span class="otop-dt">${o.data && !fechada ? `Prevista ${fmtCurta(o.data)} · ${nvHa(o)}` : ""}</span></div>
    <a href="#" class="otop-nm" onclick="event.preventDefault();openCondo('${cid}')">${esc(cName(cid))}</a>${c.morada ? `<div class="otop-mr">${esc(c.morada)}</div>` : ""}
    ${o.descricao ? `<div class="nvf-d">${esc(o.descricao)}</div>` : ""}
    ${(() => { const l = dl([["Pedido por", esc(o.solicitante || "")], ["Zona", esc(o.zona || "")], ["Equipamento", o.equipId && S.equip[o.equipId] ? esc(eqName(o.equipId)) : ""], ["No plano", o.agendaDia ? fmtDate(o.agendaDia) : ""], ["Acessos", c.notas ? `<span style="white-space:pre-wrap">${esc(c.notas)}</span>` : ""]]); return l ? `<dl class="kv">${l}</dl>` : ""; })()}
    ${bt.length ? `<div class="otop-bs">${bt.join("")}</div>` : ""}</div>
  <h3>Gestão</h3><div class="nvf-g"><label class="f"><span>${ext ? "Responsável" : "Atribuída a"}</span><select onchange="assignOt('${id}', this.value)">${techOptions(o.tecnico)}</select></label>
    ${fechada ? "" : `<label class="f"><span>Estado</span><select onchange="setEstado('${id}', this.value)">${["aberta", "curso", "orcamento"].map(k => `<option value="${k}"${o.estado === k ? " selected" : ""}>${k === "orcamento" ? "Orçamento" : ESTADOS[k]}</option>`).join("")}</select></label>`}</div>
  ${o.estado === "orcamento" ? orcPanel(o, id) : ""}
  <h3>O que já foi feito</h3>${feito || txt ? `${feito ? `<dl class="kv">${feito}</dl>` : ""}${txt ? `<div class="nvf-d">${txt}</div>` : ""}` : `<p class="nvf-0">Ainda não há nada registado.</p>`}
  ${enOrdemBloco(o)}
  <h3>Fotografias${fotos.length ? ` <span>${fotos.length}</span>` : ""}</h3>${fotos.length ? `<div class="fotos">${fotos.map(ph => `<div class="ph" onclick="viewFoto('${esc(ph)}')">${URLS[ph] ? `<img src="${esc(URLS[ph])}" alt="" loading="lazy">` : ""}</div>`).join("")}</div>` : `<p class="nvf-0">Sem fotografias.</p>`}
  ${fechada ? `<div style="margin-top:14px"><button type="button" class="linkbtn jt-l" style="padding:0" onclick="event.stopPropagation();dcAbrir(document.getElementById('conc_nova'), this)">Alterar data de conclusão</button><input type="date" class="dcin" id="conc_nova" value="${esc(o.concluida || "")}" max="${today()}" tabindex="-1" aria-hidden="true" onchange="concMudar('${id}', this.value)"></div>${smsPanel(o, id)}` : ""}
  <div class="actions"><button class="btn" onclick="showReport('${id}')">Relatório</button>${ext ? "" : `<button class="btn" onclick="printOt('${id}')"><i class=ico-print></i>Imprimir</button>`}${fechada ? `<button class="btn" onclick="nvRegistar('${id}')">Corrigir registo</button>` : ""}</div>
  ${elimOk(o) ? elimBt(id) : ""}
  <div class="ofoot">${canEditOt(o) ? `<button class="btn" onclick="editOt('${id}')">Editar ordem</button>` : ""}<button class="btn" onclick="${fechada ? `nvReabrir('${id}')` : `nvRegistar('${id}')`}">${fechada ? "Reabrir" : ext ? "Registar contacto" : "Registar trabalho"}</button></div></div>`;
}
// linha da lista de Ordens. No PC largo fica em colunas; o vermelho é só para as urgentes, porque quase todas têm data passada (vem do Gecond)
const nvHa = o => { if(o.estado === "concluida" || !o.data) return ""; const t = today(); if(o.data === t) return "hoje"; if(o.data > t){ const n = diasEntre(t, o.data); return n === 1 ? "amanhã" : `daqui a ${n} dias`; } const n = diasEntre(o.data, t); return n === 1 ? "ontem" : `há ${n} dias`; };
function nvLinha(o, semCondo, semTec){
  const c = S.condos[condoOf(o)] || {}, d = String((o.estado === "concluida" ? o.concluida : o.data) || "").slice(0, 10), [y, m, dd] = d.split("-"), nf = (o.fotos || []).length;
  const tit = `${o.agendaFixa ? "📌 " : ""}${isTrab(o) ? "<i class=ico-wrench></i>" : ""}${esc(o.titulo)}${isExt(o) ? " <i class=ico-lift></i>" : ""}`;
  const pess = !IS_ADMIN || semTec ? "" : o.tecnico ? esc(nm(o.tecnico)) : `<span class="nvw">Por atribuir</span>${gecResp(o) ? " (Gecond: " + esc(gecResp(o)) + ")" : ""}`;
  const urg = ativa(o) && isUrg(o) ? `<span class="nvw">${o.prioridade === "muito" ? "Muito urgente" : "Urgente"}</span>` : "", ha = nvHa(o);
  const pred = semCondo ? "" : c.nome ? `${esc(c.nome)}${c.codigo ? ` <span class="cod">${esc(c.codigo)}</span>` : ""}` : "Sem condomínio";
  const est = o.estado === "aberta" ? "" : nvEtiqueta(o);
  return `<div class="nvo nvl${nvDoca() && sheetOrdem === o.id ? " sel" : ""}" data-ot="${o.id}" onclick="openOt('${o.id}')"><span class="dia">${d ? `${+dd}<small>${MES_CURTO[+m - 1]}${y !== today().slice(0, 4) ? " " + y.slice(2) : ""}</small>` : "<small>sem data</small>"}</span><span class="tx">${pred ? `<b>${pred}</b><span class="oq">${tit}</span>` : `<b>${tit}</b>`}</span><span class="qm">${[urg && `<span class="c-u">${urg}</span>`, pess && `<span class="c-p">${pess}</span>`, ha && `<span class="c-h">${ha}</span>`, `<span class="c-n">${numOt(o) ? "n.º&nbsp;" + esc(numOt(o)) : ""}${nf ? ` <i class=ico-camera></i>${nf}` : ""}</span>`].filter(Boolean).join("")}</span>${est}</div>`;
}
// grupos: urgentes, hoje, próximos dias e o que já passou da data, sempre do mais recente para o mais antigo
const NV_ANT = 8;
function nvGrupos(lista, semCondo, semTec, curto){
  const t = today(), lim = addDays(t, -30), k = o => (o.estado === "concluida" ? o.concluida : o.data) || "";
  const rec = (a, b) => k(b).localeCompare(k(a)), cresc = (a, b) => k(a).localeCompare(k(b));
  const at = lista.filter(ativa), urg = at.filter(isUrg).sort(rec), r = at.filter(o => !isUrg(o) && o.estado !== "curso"), g = [];
  const mais = curto && nvAntTodas !== otFilter;
  g.push(["Urgentes", urg], ["Em curso", at.filter(o => !isUrg(o) && o.estado === "curso").sort(rec)], ["Hoje", r.filter(o => o.data === t)], ["Próximos dias", r.filter(o => o.data > t).sort(cresc)],
    ["Últimos 30 dias", r.filter(o => o.data && o.data < t && o.data >= lim).sort(rec)], ["Há mais de 30 dias", r.filter(o => o.data && o.data < lim).sort(rec), mais ? NV_ANT : 0],
    ["Sem data", r.filter(o => !o.data)], ["À espera de orçamento", lista.filter(o => o.estado === "orcamento").sort(rec)], ["Concluídas", lista.filter(o => o.estado === "concluida").sort(rec)]);
  let resta = listMax, h = "", falta = 0;
  for(const [tit, l, max] of g){
    if(!l.length) continue;
    const n = Math.min(l.length, max || l.length, Math.max(0, resta)); resta -= n;
    if(n) h += `<h3>${tit} <span>${l.length}</span></h3><div class="ocl">${l.slice(0, n).map(o => nvLinha(o, semCondo, semTec)).join("")}</div>`;
    if(max && l.length > n && n) h += `<button class="nv-mais" onclick="nvVerAntigas()">Ver as ${l.length} com mais de 30 dias</button>`;
    else falta += l.length - n;
  }
  return h + (falta ? `<div class="actions" style="justify-content:center;margin:12px 0"><button class="btn" onclick="listMax+=100;renderListOnly()">Mostrar mais (${falta} restantes)</button></div>` : "");
}
let nvAntTodas = "";
function nvVerAntigas(){ nvAntTodas = otFilter; listMax = Math.max(listMax, 300); renderListOnly(); }
function nvInicio({ t, ots, porAtribuir, tecs, tl, L, linha }){
  const atr = ots.filter(nvAtraso), orc = ots.filter(o => o.estado === "orcamento").sort((a, b) => (a.criada || "").localeCompare(b.criada || "")), cur = sortOts(ots.filter(o => o.estado === "curso"));
  window.__nvPA = L.filter(x => x.includes("openTile('pa:"));
  const resto = L.filter(x => !x.includes("openTile('pa:") && !x.includes("openTile('orc:todos')"));
  const num = (n, tit, sub, onc, red) => `<button class="nvp" onclick="${onc}"><span class="n${red && n ? " r" : ""}">${n}</span><span class="t"><b>${tit}</b><small>${sub}</small></span><span class="chev">›</span></button>`;
  const urgPA = porAtribuir.filter(isUrg).length, a30 = atr.filter(o => o.data < addDays(t, -30)).length, dOrc = orc.length && orc[0].criada ? diffDays(t, orc[0].criada) : 0;
  const pri = num(porAtribuir.length, "Por atribuir", porAtribuir.length ? (urgPA ? `${urgPA} ${nvPlural(urgPA, "urgente", "urgentes")}` : "Toque para atribuir") : "Está tudo atribuído", porAtribuir.length ? "openNvAtribuir()" : "techF='-';otFilter='ativas';otOrig='';go('ordens')", true)
    + num(atr.length, "Em atraso", atr.length ? (a30 ? `${a30} há mais de 30 dias` : "Todas dos últimos 30 dias") : "Nada em atraso", "techF='';otOrig='';condoF='';otFilter='atraso';go('ordens')", true)
    + num(orc.length, nvPlural(orc.length, "Orçamento por aprovar", "Orçamentos por aprovar"), orc.length ? (dOrc > 1 ? `O mais antigo há ${dOrc} dias` : "Toque para ver") : "Nenhum à espera", orc.length ? "openTile('orc:todos')" : "techF='';otOrig='';otFilter='orcamento';go('ordens')")
    + enInicio(num);
  const curso = cur.slice(0, 5).map(o => { const c = S.condos[condoOf(o)] || {}; return `<button class="nvp" onclick="openOt('${o.id}')"><span class="av">${esc(o.tecnico ? nvIniciais(nm(o.tecnico)) : "?")}</span><span class="t"><b>${esc(c.nome || "Sem condomínio")}</b><small>${esc(o.tecnico ? nm(o.tecnico) : "Por atribuir")} · ${esc(o.titulo)}</small></span><span class="nve${nvAtraso(o) ? " atraso" : ""}">${fmtCurta(o.data)}</span></button>`; }).join("");
  const nome = ((S.equipa[ME] || {}).nome || "").split(" ")[0];
  return `<div class="pnov nvi"><h2><span>Olá${nome ? ", " + esc(nome) : ""}<small>${dataLonga(t)}</small></span><button class="btn pri" onclick="editOt()">+ Nova<span class="so-pc">&nbsp;ocorrência</span></button></h2>${avisosEquipa()}${installBanner()}${pushBanner()}${copiaBanner()}${smsAviso()}${folhaOcBanner()}${meteoAviso()}
  <div class="pdash"><div><h3>Precisa de si</h3><div class="nvl">${pri}</div>
    ${cur.length ? `<h3>Em curso <span>${cur.length}</span></h3><div class="nvl">${curso}</div>${cur.length > 5 ? `<button class="nv-mais" onclick="techF='';otOrig='';otFilter='curso';go('ordens')">Ver as ${cur.length} em curso</button>` : ""}` : ""}${visitasAdmBloco()}</div>
  <div><h3>Técnicos</h3>${tecs.length ? `<div class="pf-list">${tl}</div>` : emptyBox("Ainda não há técnicos. Crie as contas no separador <b>Equipa</b>.")}
    ${resto.length ? `<h3>Acompanhar</h3><div class="pf-list">${resto.join("")}</div>` : ""}
    <h3>Imprimir e registar</h3><div class="nv-imp"><button onclick="openBatchPrint()">Relatórios da semana</button><button onclick="openPendPrint()">Em aberto por técnico</button><button onclick="openSaidaDireta()">Entrega de material</button><button onclick="openResumos()">Resumos</button></div></div></div></div>`;
}
function openNvAtribuir(){ openSheet("Por atribuir", `<div class="pf-list">${(window.__nvPA || []).join("")}</div>`); }
function nvOrdens(c, { estC, filtros, gs, ks, semTec }){
  const lista = otGrp ? gs[otGrp] : c.list;
  return `<div class="pnov ordn"><h2>Ordens <span style="display:flex;gap:6px"><button class="btn sm" onclick="openOrdensMais()" aria-label="Mais ações">•••</button><button class="btn pri sm" onclick="editOt()">+ Nova</button></span></h2>
  <input class="search" placeholder="Procurar por nº, título, prédio, zona…" value="${esc(q)}" oninput="q=this.value;renderListOnly()">
  ${otOrig === "entr" ? "" : `<div class="fchips">${estC.map(([k, l, n]) => fChip(otFilter === k, `otFilter='${k}';listMax=50;render()`, l, n)).join("")}</div>`}
  ${filtros}
  <div id="lst">${lista && lista.length ? nvGrupos(lista, !!condoF, semTec, !q) : emptyBox(c.any ? "Nenhuma ordem corresponde ao filtro." : "Ainda não há ordens de trabalho.")}</div></div>`;
}
/* ---------- condomínios: lista por zona e ficha do prédio ---------- */
// Condomínios por zonas: um cartão por zona; dentro da zona, os prédios com trabalho primeiro. A pesquisa procura em todas.
let nvZonaY = 0;
function nvCondos(){
  const pendOf = {}, urgOf = {}; for(const o of myOts()) if(ativa(o)){ const c = condoOf(o); pendOf[c] = (pendOf[c] || 0) + 1; if(isUrg(o)) urgOf[c] = (urgOf[c] || 0) + 1; }
  const porZona = {}; for(const c of condosSorted()) (porZona[localidade(c)] ||= []).push(c);
  const zonas = Object.entries(porZona).sort((a, b) => a[0] === "Outras" ? 1 : b[0] === "Outras" ? -1 : b[1].length - a[1].length);
  if(czSel && !porZona[czSel]) czSel = "";
  const nomeOrd = c => semAcento(c.nome).replace(/^(condominio\s+)?(edificio|edficio|ed\.|urb\.?|urbanizacao)\s*/i, "").replace(/^[\s\-–—.]+/, "");
  const porNome = (a, b) => nomeOrd(a).localeCompare(nomeOrd(b), "pt", { numeric: true }), n = c => pendOf[c.id] || 0, u = c => urgOf[c.id] || 0;
  const linha = comZona => c => `<div class="nvo nvc${nvDoca() && nvPredio === c.id ? " sel" : ""}" data-co="${c.id}" onclick="openCondo('${c.id}')"><span class="tx"><b>${esc(c.nome)} <span class="cod">${esc(c.codigo || "")}</span></b><span class="qm">${esc(casoNormal(moradaCurta(c)) || "Sem morada")}${comZona ? " · " + esc(localidade(c)) : ""}</span></span>${n(c) ? `<span class="nvc-n${u(c) ? " u" : ""}" title="${n(c)} ${nvPlural(n(c), "ordem pendente", "ordens pendentes")}${u(c) ? ", " + u(c) + " " + nvPlural(u(c), "urgente", "urgentes") : ""}">${n(c)}</span>` : ""}</div>`;
  const grupo = (t, l, z) => l.length ? `<h3>${t} <span>${l.length}</span></h3><div class="nvcs">${l.map(linha(z)).join("")}</div>` : "";
  const resp = z => (S.zonas || {})[z] ? nm(S.zonas[z]) : "";
  let corpo;
  if(q.trim()){ const l = procCondos(q, c => [c.admin]).sort(porNome); corpo = grupo("Resultados", l, true) || emptyBox("Nenhum condomínio encontrado."); }
  else if(czSel){ const l = [...porZona[czSel]];
    corpo = `<button class="nv-volta" onclick="nvZona('')">‹ Todas as zonas</button><div class="nvz-t">${esc(czSel)}</div><div class="nvz-s">${l.length} ${nvPlural(l.length, "prédio", "prédios")}${resp(czSel) ? " · responsável " + esc(resp(czSel)) : ""}</div>
      ${grupo("Com trabalho pendente", l.filter(n).sort((a, b) => u(b) - u(a) || n(b) - n(a) || porNome(a, b)))}${grupo("Sem nada pendente", l.filter(c => !n(c)).sort(porNome))}`; }
  else corpo = zonas.length ? `<div class="nvzs">${zonas.map(([z, l]) => { const p = l.reduce((a, c) => a + n(c), 0), ur = l.reduce((a, c) => a + u(c), 0);
    return `<button class="nvz" onclick="nvZona('${esc(z).replace(/'/g, "\\'")}')"><b>${esc(z)}</b><small>${l.length} ${nvPlural(l.length, "prédio", "prédios")}<br>${esc(resp(z)) || "&nbsp;"}</small><strong${p ? "" : ' class="z"'}>${p}<i>${nvPlural(p, "pendente", "pendentes")}</i></strong><span>${ur ? `${ur} ${nvPlural(ur, "urgente", "urgentes")}` : ""}</span></button>`; }).join("")}</div>` : emptyBox("Ainda não há condomínios.");
  return `<div class="pnov ordn"><h2>Condomínios <span style="display:flex;gap:6px">${VE_STOCK() ? '<button class="btn sm" onclick="openCondosMais()" aria-label="Mais ações">•••</button>' : ""}${IS_ADMIN ? '<button class="btn pri sm" onclick="editCondo()">+ Novo</button>' : ""}</span></h2>
  <input class="search" placeholder="Procurar em todos: nome, rua, código ou NIF…" value="${esc(q)}" oninput="q=this.value;renderListOnly()">
  <div id="lst">${corpo}</div></div>`;
}
// entrar numa zona conta como um passo: o "voltar" do telemóvel regressa às zonas
function nvZona(z){ if(nvDoca()) hideSheet(); if(z) nvZonaY = scroller().scrollTop; czSel = z; histAcerta(); render(); scroller().scrollTop = z ? 0 : nvZonaY; }
function openCondosMais(){
  const todos = condosSorted(), tot = todos.length, imp = new Set(Object.values(S.cdm).filter(k => /^(Propriet|Inquilin|Usufrut|Comproprie)/i.test(k.notas || "")).map(k => k.condoId));
  const zs = zonasLista(), nZr = zs.filter(([z]) => respZona(Object.values(S.condos).find(c => localidade(c) === z)?.id)).length;
  const row = (t, sub, onc) => `<button class="pf-row" onclick="${onc}"><span class=t><b>${t}</b><span>${sub}</span></span><span class=chev>›</span></button>`;
  openSheet("Mais ações", `<div class="pf-list">${row("Atualizar condóminos", "com as listas do Gecond", "openAtualizarCdm()")}</div>
    <h3>Por completar</h3><div class="pf-list">${row("Listas de condóminos", `${todos.filter(c => imp.has(c.id)).length} de ${tot} prédios`, "openPainelCondo('cdm')")}${row("Localização", `${todos.filter(c => temGeo(c)).length} de ${tot} prédios`, "openPainelCondo('loc')")}${row("Responsáveis por zona", `${nZr} de ${zs.length} zonas`, "openPainelCondo('zr')")}</div>`);
}
function nvPredioTopo(c, id, pend){
  const resp = respZona(id), b = [IS_ADMIN ? `<button class="otop-b" onclick="editOt(null,'${id}')"><i class=ico-clip></i>Nova ordem</button>` : `<button class="otop-b" onclick="openTrabalho('${id}')"><i class=ico-wrench></i>Novo trabalho</button>`];
  if(rotaUrl(c)) b.push(`<a class="otop-b" href="${rotaUrl(c)}" target="_blank" rel="noopener"><i class=ico-pin></i>Como chegar</a>`);
  if(VE_STOCK()) b.push(`<button class="otop-b" onclick="openResumoAno('${id}')"><i class=ico-print></i>Resumo do ano</button>`);
  if(IS_ADMIN) b.push(`<button class="otop-b" onclick="editCondo('${id}')"><i class=ico-sign></i>Editar</button>`);
  const urg = pend.filter(isUrg).length;
  return `<div class="nvf nvp-t"><div class="nvp-m">${esc(casoNormal(moradaCurta(c)) || "Sem morada")}</div>
    <div class="otop-mr">${[localidade(c) !== "Outras" ? esc(localidade(c)) : "", c.fracoes ? esc(c.fracoes) + " frações" : "", c.nif ? "NIF " + esc(c.nif) : "", resp ? "Responsável: " + esc(nm(resp)) : ""].filter(Boolean).join(" · ")}</div>${c.admin || c.contacto ? `<div class="otop-mr">${esc([c.admin, c.contacto].filter(Boolean).join(" · "))}</div>` : ""}
    ${urg ? `<div style="margin-top:10px"><span class="nve atraso">${urg} ${nvPlural(urg, "urgente", "urgentes")}</span></div>` : ""}
    ${c.notas ? `<div class="nvf-d"><b>Acessos:</b> ${esc(c.notas)}</div>` : ""}<div class="otop-bs">${b.join("")}</div>
    ${c.geoFonte === "local" ? "" : `<button type="button" class="nv-mais" onclick="guardarAqui('${id}')">Estou no prédio: guardar a localização</button>`}</div>`;
}
function nvGrPredio(ots){
  const k = o => (o.estado === "concluida" ? o.concluida : o.data) || "", rec = (a, b) => k(b).localeCompare(k(a));
  return [["Pendentes", ots.filter(ativa).sort((a, b) => nvPri(a) - nvPri(b) || rec(a, b))], ["À espera de orçamento", ots.filter(o => o.estado === "orcamento").sort(rec)], ["Concluídas", ots.filter(o => o.estado === "concluida").sort(rec)]]
    .filter(x => x[1].length).map(([t, l]) => `<h3 class="nvg-t">${t} <span>${l.length}</span></h3><div class="nvgp">${l.map(o => nvLinha(o, true, false)).join("")}</div>`).join("");
}
/* ---------- Encomendas de material extra (só o Daniel) ---------- */
// Não mexe no stock: o que chega fica na ordem como «Comprado com fatura» (f, fn, fo), marcado com a entrega (ee) para se poder corrigir.
// linhas: [{ n, q }]; entregas: [{ id, d, fn, v, l: [[índice da linha, quantidade]] }]
const ENC = () => ME === DANIEL_ID && VE_STOCK();
let enTab = 0, enSel = "", enVolta = "", encTimer = null;
const EN_POR = ["Email", "Telefone", "Site", "Loja"];
async function loadEnc(){
  if(!ENC()) return loadPed();
  const l = []; for(let de = 0; ; de += 1000){ const { data, error } = await sb.from("encomendas").select("*").order("id").range(de, de + 999); if(error){ console.warn("encomendas", error); return; } l.push(...(data || [])); if((data || []).length < 1000) break; }
  S.enc = Object.fromEntries(l.map(r => [r.id, fromRow(r)]));
  const f = await sb.from("fornecedores").select("*").range(0, 999); if(!f.error) S.enf = (f.data || []).map(x => x.nome);
}
/* técnico a pedir material (perfis.pede_mat, só o dono liga): nunca lê a tabela, só o estado dos seus pedidos, sem preços nem fornecedores */
const PEDE_MAT = () => !IS_ADMIN && !!(S.equipa[ME] || {}).pedeMat;
let pmF = null, pmEnvia = false;   // formulário aberto { id da ordem, n, q }
async function loadPed(){
  if(!PEDE_MAT()){ S.pedMat = []; return; }
  try{ const { data, error } = await sb.rpc("meus_pedidos_material"); if(!error && Array.isArray(data)) S.pedMat = data.map(fromRow); }catch(_){}
}
function pmBloco(o, mine, locked){
  if(!PEDE_MAT() || !mine) return "";
  const fila = [...VOO, ...FILA].filter(f => f.rpc === "pedir_material" && filaMinha(f) && f.args.vid === o.id), ids = new Set(fila.map(f => f.args.pid));
  const l = [...(S.pedMat || []).filter(e => e.ordemId === o.id && !ids.has(e.id)).map(e => [enMat(e), e.estado === 1 ? "Encomendado" + (e.prevista ? ", deve chegar a " + fmtCurta(e.prevista) : "") : ["Pedido, por encomendar", "", "Já chegou", "Já não vem", "Chegou uma parte, o resto já não vem"][e.estado]]),
    ...fila.map(f => [`${numTxt(f.args.qtd)} × ${esc(f.args.material)}`, "Por enviar"])];
  if(!l.length && locked) return ""; const ab = !locked && pmF && pmF.id === o.id;
  return `<div class="panel" id="pm_box"><b>Material a encomendar</b>${l.map(([m, e]) => `<div class="part" style="margin-top:8px"><span class="n">${m}</span><span style="color:var(--muted);font-size:13px;text-align:right">${e}</span></div>`).join("")}
    ${ab ? `<label class="f" style="margin-top:10px"><span>O que é preciso</span><input id="pm_n" maxlength="200" placeholder="Ex.: fechadura elétrica" value="${esc(pmF.n)}" oninput="pmLer()"></label>
      <label class="f"><span>Quantidade</span><input id="pm_q" inputmode="decimal" value="${esc(pmF.q)}" oninput="pmLer()"></label>
      <div style="display:flex;gap:8px"><button type="button" class="btn pri" onclick="pmPedir(this,'${o.id}')">Pedir material</button><button type="button" class="btn" onclick="pmAbrir('')">Cancelar</button></div>`
    : locked ? "" : `<button type="button" class="btn" style="width:100%;justify-content:center;margin-top:10px" onclick="pmAbrir('${o.id}')">Preciso de material</button>`}</div>`;
}
function pmAbrir(id){ pmF = id ? { id, n: "", q: "1" } : null; if(sheetRefresh) sheetRefresh(); if(id && $("#pm_n")) $("#pm_n").focus(); }
function pmLer(){ if(pmF){ pmF.n = $("#pm_n").value; pmF.q = $("#pm_q").value; } }
async function pmPedir(b, id){
  if(pmEnvia) return; const material = val("pm_n"), qtd = parsePrice(val("pm_q"));
  if(!material){ toast("Escreva o que é preciso."); $("#pm_n").focus(); return; }
  if(!(qtd > 0 && qtd < 10000)){ toast("Quantidade inválida."); $("#pm_q").focus(); return; }
  pmEnvia = true; b.disabled = true; const pid = newId();
  try{
    const { error, fila } = await gravarOuFila({ k: "pm/" + pid, rpc: "pedir_material", args: { pid, vid: id, material, qtd } });
    if(error){ b.disabled = false; writeErr(error); return; }
    pmF = null;
    if(!fila){ (S.pedMat ||= []).push({ id: pid, ordemId: id, linhas: [{ n: material, q: qtd }], estado: 0 }); flushPush(); }
    if(sheetOrdem === id && sheetRefresh) sheetRefresh();
    toast(fila ? "Guardado. O pedido segue quando houver rede." : "Material pedido ao escritório.");
  } finally { pmEnvia = false; }
}
function encMudou(){ clearTimeout(encTimer); encTimer = setTimeout(async () => { await loadEnc(); renderDepois(); }, 400); }
const enRec = (e, i) => (e.entregas || []).reduce((s, x) => s + (x.l || []).reduce((a, [k, q]) => a + (k === i ? Number(q) || 0 : 0), 0), 0);
const enFalta = e => (e.linhas || []).reduce((s, l, i) => s + Math.max(0, l.q - enRec(e, i)), 0);
const enEst = e => !e.pedida ? 0 : !e.fechada && enFalta(e) > 0 ? 1 : 2;
const enSemFat = e => (e.entregas || []).some(x => !x.fn);
const enAtras = e => enEst(e) === 1 && !!e.prevista && e.prevista < today();
const enUlt = e => (e.entregas || []).reduce((m, x) => x.d > m ? x.d : m, "");
const enMat = e => (e.linhas || []).map(l => `${numTxt(l.q)} × ${esc(l.n)}`).join(", ");
const enOnde = e => { const o = e.ordemId && S.ots[e.ordemId]; return esc(e.condoId ? (S.condos[e.condoId] || {}).nome || "Prédio removido" : "Sem prédio") + (o ? ", ordem " + esc(numOt(o)) : ""); };
const enQuando = e => { if(!e.prevista) return "Sem data"; const k = diffDays(e.prevista, today()); return k < 0 ? `<span class="nvw">Atrasada ${-k} ${nvPlural(-k, "dia", "dias")}</span>` : k === 0 ? "Chega hoje" : k === 1 ? "Chega amanhã" : "Chega a " + fmtCurta(e.prevista); };
const enLista = () => Object.values(S.enc || {});
// cada fornecedor uma só vez: nas compras antigas o nome traz o tipo de material colado («Pakril — Quadros e placas») ou outros acentos
const enFNome = f => String(f || "").split(/\s+—\s+/)[0].replace(/\s+/g, " ").trim(), enFKey = f => semAcento(enFNome(f)).toLowerCase();
const enForn = () => { const m = new Map(); for(const f of [...(S.enf || []), ...Object.values(S.mat).map(x => x.fornecedor), ...enLista().map(e => e.fornecedor), ...S.stk.mov.map(x => x.fornecedor)]){ const k = enFKey(f); if(k && !m.has(k)) m.set(k, enFNome(f)); } return [...m.values()].sort((a, b) => a.localeCompare(b, "pt")); };
async function enFornNovo(){
  const i = $("#en_forn"), n = enFNome(i.value); if(!n){ toast("Escreva o nome do fornecedor e toque em Gravar."); i.focus(); return; }
  const ja = enForn().find(f => enFKey(f) === enFKey(n)); if(ja){ i.value = ja; toast(ja + " já está na lista."); return; }
  const { error } = await sb.from("fornecedores").insert({ nome: n }); if(error) return writeErr(error);
  S.enf = [...(S.enf || []), n]; i.value = n; const d = $("#dl_enf"); if(d) d.innerHTML = enForn().map(f => `<option value="${esc(f)}">`).join(""); toast(n + " ficou gravado na lista.");
}
// pagamento: os nomes são os do Gecond
const EN_PAG = ["Transferência", "Numerário", "Multibanco", "Débito directo"];
const enPagF = v => `<label class="f"><span>Método de pagamento</span><select id="en_pag"><option value="">Escolher</option>${[...EN_PAG, ...(v && !EN_PAG.includes(v) ? [v] : [])].map(p => `<option${p === v ? " selected" : ""}>${p}</option>`).join("")}</select></label>`;
async function enGravar(e){
  const n = v => v === "" || v === undefined ? null : v;
  const { error } = await sb.from("encomendas").upsert({ id: e.id, condo_id: n(e.condoId), ordem_id: n(e.ordemId), pediu: e.pediu || "", linhas: e.linhas, nota: e.nota || "", fornecedor: e.fornecedor || "", por: e.por || "", preco: n(e.preco), pagamento: e.pagamento || "", pedida: n(e.pedida), prevista: n(e.prevista), entregas: e.entregas || [], fechada: !!e.fechada });
  if(error){ writeErr(error); return false; }
  (S.enc ||= {})[e.id] = e; render(); return true;
}
// muda o material da ordem a partir do que está guardado agora no servidor (o técnico pode ter mexido entretanto)
async function enNaOrdem(e, fn){
  if(!e.ordemId || !S.ots[e.ordemId]) return true;
  const { data, error } = await sb.from("ordens").select("pecas").eq("id", e.ordemId).maybeSingle();
  if(error || !data){ toast("Guardado, mas não consegui mudar o material da ordem."); return false; }
  const pecas = fn(data.pecas || []); const r = await sb.from("ordens").update({ pecas }).eq("id", e.ordemId);
  if(r.error){ toast("Guardado, mas não consegui mudar o material da ordem."); return false; }
  S.ots[e.ordemId] = { ...S.ots[e.ordemId], pecas }; render(); return true;
}
const enBloq = b => { if(b){ if(b.disabled) return false; b.disabled = true; } return true; };   // um segundo toque não grava duas vezes
function viewEnc(){
  if(!ENC()) return emptyBox("Sem acesso.");
  const cab = `<h2>Encomendas <button class="btn pri sm" onclick="enNova()">+ Material</button></h2>`, nx = S.enc ? enEntregas().filter(y => !y.x.gx).length : 0;
  if(!S.enc) return `<div class="pnov ordn">${cab}${emptyBox("Não foi possível carregar as encomendas. Confirme a ligação à internet.", `<button class="btn" onclick="loadEnc().then(render)">Tentar de novo</button>`)}</div>`;
  const g = [[], [], []]; for(const e of enLista()) g[enEst(e)].push(e);
  g[0].sort((a, b) => String(b.criadaEm).localeCompare(String(a.criadaEm))); g[1].sort((a, b) => (a.prevista || "9").localeCompare(b.prevista || "9"));
  g[2].sort((a, b) => enSemFat(b) - enSemFat(a) || enUlt(b).localeCompare(enUlt(a)));
  const linha = e => { const est = enEst(e), val = (e.entregas || []).reduce((s, x) => s + (Number(x.v) || 0), 0), f = enFalta(e);
    const dir = est === 1 ? `<b>${enQuando(e)}</b>${(e.entregas || []).length ? `<small>Chegou parte, ${nvPlural(f, "falta", "faltam")} ${numTxt(f)}</small>` : ""}${enSemFat(e) ? `<small class="nvw">Falta a fatura</small>` : ""}`
      : `<b>${enSemFat(e) ? '<span class="nvw">Falta a fatura</span>' : val ? eur(val) : "Fatura " + esc(((e.entregas || []).slice(-1)[0] || {}).fn || "")}</b><small>chegou ${fmtCurta(enUlt(e)).toLowerCase()}</small>`;
    return `<div class="nvo nven" data-en="${e.id}" onclick="openEnc('${e.id}')"><span class="tx"><b>${enMat(e)}</b><span class="qm">${enOnde(e)}</span><span class="qm">${est ? esc(e.fornecedor) : e.pediu ? "Pediu " + esc(e.pediu) + ", " + fmtCurta(iso(new Date(e.criadaEm))).toLowerCase() : "Junto " + fmtCurta(iso(new Date(e.criadaEm))).toLowerCase()}</span></span>${est ? `<span class="enr">${dir}</span>` : `<button class="btn sm" onclick="event.stopPropagation();enPedir('${e.id}')">Encomendar</button>`}</div>`; };
  const vazio = ["Nada por encomendar. Junte o que os técnicos pedirem em «+ Material».", "Nada à espera de chegar.", "Ainda não chegou nenhuma encomenda."][enTab];
  return `<div class="pnov ordn">${cab}<div class="nv-tabs ent">${["Por encomendar", "À espera", "Recebido"].map((t, i) => `<button class="${enTab === i ? "on" : ""}" onclick="enVer(${i})">${t} <small>${g[i].length}</small></button>`).join("")}</div>
  ${enTab === 2 && g[2].length + g[1].length ? `<button class="btn" style="margin:12px 0 4px" onclick="enExcel()"><i class=ico-down></i>Excel para o Gecond${nx ? ` (${nx} por lançar)` : ""}</button>` : ""}<div id="lst">${g[enTab].map(linha).join("") || emptyBox(vazio)}</div></div>`;
}
function enIr(i){ enTab = i; go('enc'); }
function enVer(i){ if(nvDoca()) hideSheet(); enTab = i; histAcerta(); render(); }
function enAbre(titulo, html, id, refresh){ openSheet(titulo, html, refresh); enSel = id || ""; nvDocar(true); }
function openEnc(id){
  const e = (S.enc || {})[id]; if(!e){ closeSheet(); return; }
  const est = enEst(e), ent = e.entregas || [], o = e.ordemId && S.ots[e.ordemId], kv = l => l.filter(x => x[1]).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("");
  const html = `<div class="nvf">
    ${est === 1 ? `<div class="enq${enAtras(e) ? " at" : ""}">${enAtras(e) ? "Devia ter chegado a " + fmtCurta(e.prevista).toLowerCase() : enQuando(e)}${ent.length ? ". Já chegou uma parte." : ""}</div>` : ""}${enSemFat(e) ? `<div class="enq at">Material recebido sem fatura</div>` : ""}
    <dl class="kv">${kv([["Prédio", e.condoId ? esc(cName(e.condoId)) : "Sem prédio"], ["Ordem", o ? `<a href="#" onclick="event.preventDefault();openOt('${o.id}')">${esc(numOt(o))} · ${esc(o.titulo)}</a>` : ""], ["Quem pediu", esc(e.pediu)], ["Fornecedor", est ? esc(e.fornecedor) : ""], ["Encomendada", est ? fmtDate(e.pedida) + (e.por ? " · " + esc(e.por.toLowerCase()) : "") : ""], ["Preço combinado", est && e.preco !== "" && e.preco != null ? eur(e.preco) : ""], ["Pagamento", est ? esc(e.pagamento || "") : ""], ["Nota", esc(e.nota)]])}</dl>
    <h3>Material</h3><div>${e.linhas.map((l, i) => { const r = enRec(e, i), f = l.q - r; return `<div class="enl"><b>${esc(l.n)}</b><span>${est ? `<b>${numTxt(r)} de ${numTxt(l.q)}</b><small${f > 0 && ent.length && !e.fechada ? ' class="nvw"' : ""}>${f <= 0 ? "chegou tudo" : e.fechada ? "o resto não vem" : nvPlural(f, "falta ", "faltam ") + numTxt(f)}</small>` : `<b>${numTxt(l.q)}</b>`}</span></div>`; }).join("")}</div>
    ${ent.length ? `<h3>Entregas</h3>${ent.map(x => `<div class="enl"><span class="t"><b>${fmtDate(x.d)}</b><small>${(x.l || []).map(([i, q]) => numTxt(q) + " × " + esc((e.linhas[i] || {}).n || "")).join(", ")}</small></span><span><b>${x.fn ? "Fatura " + esc(x.fn) : '<span class="nvw">Sem fatura</span>'}</b>${x.v ? `<small>${eur(x.v)}${x.pg ? " · " + esc(x.pg) : ""}</small>` : ""}${x.gx ? `<small>no Excel de ${fmtCurta(x.gx).toLowerCase()}</small>` : ""}<button class="nv-mais" onclick="enFatura('${id}','${x.id}')">${enFaltas(x) ? "Completar fatura" : "Corrigir"}</button></span></div>`).join("")}` : ""}
    <div class="actions">${est === 0 ? `<button class="btn" onclick="enNova('${id}')">Alterar</button>` : est === 1 ? `<button class="btn" onclick="enPedir('${id}')">Alterar</button>${ent.length ? `<button class="btn" onclick="enFechar('${id}',true)">O resto já não vem</button>` : ""}` : e.fechada && enFalta(e) > 0 ? `<button class="btn" onclick="enFechar('${id}',false)">Afinal ainda vem</button>` : ""}<span class="sp"></span>${ent.length ? "" : `<button class="btn" onclick="armDelete(this,()=>enApagar('${id}'))">Apagar</button>`}</div>
    ${est === 0 ? `<div class="ofoot"><button class="btn pri" onclick="enPedir('${id}')">Encomendar</button></div>` : est === 1 ? `<div class="ofoot"><button class="btn pri" onclick="enChegou('${id}')">Chegou material</button></div>` : ""}</div>`;
  enAbre("Encomenda", html, id, () => { const y = enSel; openEnc(id); enSel = y || id; });
}
/* juntar ou alterar o que falta encomendar */
const enLinha = (l = {}) => `<div class="enf"><input class="en-n" placeholder="Ex.: fechadura elétrica" value="${esc(l.n || "")}" aria-label="Material"><input class="en-q" inputmode="decimal" value="${l.q ? numTxt(l.q) : "1"}" aria-label="Quantidade"><button type="button" onclick="enTira(this)" aria-label="Tirar">✕</button></div>`;
function enMais(){ $("#en_ls").insertAdjacentHTML("beforeend", enLinha()); const l = document.querySelectorAll("#en_ls .en-n"); l[l.length - 1].focus(); }
function enTira(b){ if(document.querySelectorAll("#en_ls .enf").length > 1) b.closest(".enf").remove(); else for(const i of b.closest(".enf").querySelectorAll("input")) i.value = i.classList.contains("en-q") ? "1" : ""; }
function enOrdens(cid, sel){
  const l = sortOts(Object.values(S.ots).filter(o => cid && condoOf(o) === cid && (ativa(o) || o.estado === "orcamento" || o.id === sel)));
  return `<option value="">${!cid ? "Escolha primeiro o prédio" : l.length ? "Nenhuma" : "Sem ordens em aberto neste prédio"}</option>` + l.map(o => `<option value="${o.id}"${o.id === sel ? " selected" : ""}>${esc(numOt(o))} · ${esc(o.titulo)}</option>`).join("");
}
// ao escolher a ordem, sugere o técnico dela como quem pediu (não mexe num nome escrito à mão)
function enOrdemMud(){ const o = S.ots[val("en_ot")], q = $("#en_quem"); if(!q || (q.value && q.value !== q.dataset.auto)) return; q.value = q.dataset.auto = o && o.tecnico ? nm(o.tecnico) : ""; }
function enNova(id, ordemId){
  const e = id ? S.enc[id] : null, o = ordemId && S.ots[ordemId]; enVolta = ordemId || "";
  const cid = e ? e.condoId : o ? condoOf(o) : "", ot = e ? e.ordemId : ordemId || "", quem = e ? e.pediu : o && o.tecnico ? nm(o.tecnico) : "";
  enAbre(e ? "Alterar pedido" : "Material por encomendar", `
    <div class="f"><span>Material *</span><div id="en_ls">${(e ? e.linhas : [{}]).map(enLinha).join("")}</div><button type="button" class="nv-mais" onclick="enMais()">+ Outro material</button></div>
    ${condoPicker(cid)}
    <label class="f"><span>Ordem</span><select id="en_ot" onchange="enOrdemMud()">${enOrdens(cid, ot)}</select></label>
    <label class="f"><span>Quem pediu</span><input id="en_quem" list="dl_enq" autocomplete="off" placeholder="Escolher ou escrever o nome" value="${esc(quem)}" data-auto="${o ? esc(quem) : ""}"><datalist id="dl_enq">${tecnicos().filter(p => p.id !== ME).sort((a, b) => (a.papel === "admin") - (b.papel === "admin") || a.nome.localeCompare(b.nome, "pt")).map(p => `<option value="${esc(p.nome)}">`).join("")}</datalist></label>
    <label class="f"><span>Nota</span><input id="en_nota" placeholder="Opcional: medida, marca, referência" value="${e ? esc(e.nota) : ""}"></label>
    <div class="ofoot"><button class="btn" onclick="${id ? `openEnc('${id}')` : ordemId ? `openOt('${ordemId}')` : "closeSheet()"}">Cancelar</button><button class="btn pri" onclick="enGuardar(this,'${id || ""}')">${e ? "Guardar" : "Juntar à lista"}</button></div>`, id);
  const s = $("#f_condo"); if(s) s.onchange = () => { $("#en_ot").innerHTML = enOrdens(s.value, ""); enOrdemMud(); };
}
async function enGuardar(b, id){
  const linhas = []; for(const x of document.querySelectorAll("#en_ls .enf")){ const n = x.querySelector(".en-n").value.trim(), q = parsePrice(x.querySelector(".en-q").value); if(!n) continue; if(!(q > 0)){ toast("Quantidade inválida em " + n + "."); return; } linhas.push({ n, q }); }
  if(!linhas.length){ toast("Escreva o material."); return; }
  if(!val("f_condo")){ toast("Escolha o prédio."); return; }
  if(!enBloq(b)) return;
  const a = id ? S.enc[id] : { id: newId(), entregas: [], criadaEm: nowIso() }, volta = enVolta;
  const ok = await enGravar({ ...a, linhas, condoId: val("f_condo"), ordemId: val("en_ot"), pediu: val("en_quem"), nota: val("en_nota") });
  if(!ok){ b.disabled = false; return; }
  toast(id ? "Guardado." : "Ficou por encomendar."); if(id) openEnc(id); else if(volta) openOt(volta); else { closeSheet(); enVer(0); }
}
/* encomendar (ou corrigir uma encomenda feita) */
function enPedir(id){
  const e = S.enc[id]; if(!e) return; const ja = !!e.pedida, t = today(), prev = e.prevista || addDays(t, 3), fixo = (e.entregas || []).length > 0;
  enAbre(ja ? "Alterar encomenda" : "Encomendar", `
    <div class="mini" style="margin-top:0">Para ${enOnde(e)}${e.pediu ? " · pediu " + esc(e.pediu) : ""}</div>
    <div>${e.linhas.map((l, i) => `<div class="enl"><b>${esc(l.n)}</b>${fixo ? `<span><b>${numTxt(l.q)}</b></span>` : enQty(i, l.q)}</div>`).join("")}</div>
    <div class="grid2 enp" style="margin-top:14px"><div class="f"><span>Fornecedor *</span><div class="enfo"><input id="en_forn" list="dl_enf" autocomplete="off" placeholder="Escolher ou escrever" value="${esc(e.fornecedor)}"><datalist id="dl_enf">${enForn().map(f => `<option value="${esc(f)}">`).join("")}</datalist><button type="button" class="btn" onclick="enFornNovo()">+ Gravar</button></div></div>
      <label class="f"><span>Preço combinado (€)</span><input id="en_preco" inputmode="decimal" placeholder="Opcional" value="${e.preco !== "" && e.preco != null ? String(e.preco).replace(".", ",") : ""}"></label>${enPagF(e.pagamento)}</div>
    <div class="f"><span>Como encomendou</span><input type="hidden" id="en_por" value="${esc(e.por || "")}"><div class="fchips" id="en_pc">${EN_POR.map(p => `<button type="button" class="fc${e.por === p ? " on" : ""}" onclick="enPor('${p}')">${p}</button>`).join("")}</div></div>
    <div class="f"><span>Quando deve chegar</span>${dChips("en_prev", prev, { ops: [[addDays(t, 1), "Amanhã"], [addDays(t, 3), "3 dias"], [addDays(t, 7), "1 semana"]] })}</div>
    <button type="button" class="nv-mais" onclick="enCopiar('${id}')">Copiar o pedido para o email ou WhatsApp</button>
    <div class="ofoot"><button class="btn" onclick="openEnc('${id}')">Cancelar</button><button class="btn pri" onclick="enPedida(this,'${id}')">${ja ? "Guardar" : "Já encomendei"}</button></div>`, id);
}
const enQty = (i, q, max) => `<span class="qty"><button type="button" onclick="enQ(${i},-1)" aria-label="Menos">−</button><input id="en_q${i}" inputmode="decimal" value="${numTxt(q)}"${max !== undefined ? ` data-max="${max}"` : ""} aria-label="Quantidade"><button type="button" onclick="enQ(${i},1)" aria-label="Mais">+</button></span>`;
function enQ(i, d){ const x = $("#en_q" + i); const m = x.dataset.max; let q = Math.max(m !== undefined ? 0 : 1, (parsePrice(x.value) || 0) + d); if(m !== undefined) q = Math.min(Number(m), q); x.value = numTxt(q); }
function enPor(p){ $("#en_por").value = p; for(const b of document.querySelectorAll("#en_pc .fc")) b.classList.toggle("on", b.textContent === p); }
// quantidades do ecrã; null se alguma for inválida
function enLerQ(e, min){ const r = []; for(let i = 0; i < e.linhas.length; i++){ const x = $("#en_q" + i); if(!x){ r.push(null); continue; } const q = x.value.trim() ? parsePrice(x.value) : 0; if(q === null || q < 0 || (min && !(q > 0))){ toast("Quantidade inválida em " + e.linhas[i].n + "."); return null; } r.push(q); } return r; }
function enCopiar(id){
  const e = S.enc[id], qs = enLerQ(e, true); if(!qs) return;
  const t = "Bom dia,\n\nPretendemos encomendar:\n" + e.linhas.map((l, i) => `- ${numTxt(qs[i] ?? l.q)} x ${l.n}`).join("\n") + (e.nota ? "\n" + e.nota : "") + (e.condoId ? "\n\nPara: " + ((S.condos[e.condoId] || {}).nome || "") : "") + "\n\nObrigado,\n" + nm(ME) + "\nFLAT Condomínios";
  navigator.clipboard.writeText(t).then(() => toast("Pedido copiado."), () => toast("O telemóvel não deixou copiar."));
}
async function enPedida(b, id){
  const e = S.enc[id], fornecedor = enFNome(val("en_forn")); if(!fornecedor){ toast("Falta dizer o fornecedor."); $("#en_forn").focus(); return; }
  const qs = enLerQ(e, true); if(!qs) return;
  const pv = val("en_preco"), preco = pv ? parsePrice(pv) : ""; if(preco === null || preco < 0){ toast("Preço inválido."); return; }
  if(preco > 0 && !val("en_pag")){ toast("Escolha o método de pagamento."); return; }
  if(!enBloq(b)) return; const nova = !e.pedida, mudou = e.fornecedor !== fornecedor && (e.entregas || []).length;
  const n = { ...e, linhas: e.linhas.map((l, i) => qs[i] === null ? l : { ...l, q: qs[i] }), fornecedor, preco, pagamento: val("en_pag"), por: val("en_por"), prevista: val("en_prev"), pedida: e.pedida || today() };
  if(!(await enGravar(n))){ b.disabled = false; return; }
  toast(nova ? "Encomenda registada." : "Guardado."); if(nova){ enTab = 1; render(); } openEnc(id);
  if(mudou) await enNaOrdem(n, L => L.map(p => p.ee && n.entregas.some(x => x.id === p.ee) ? { ...p, fo: fornecedor } : p));
}
/* chegou material */
const enFatF = x => `<div class="grid2" style="margin-top:14px"><label class="f"><span>N.º da fatura</span><input id="en_fn" autocomplete="off" placeholder="Pode juntar depois" value="${esc(x.fn || "")}"></label><label class="f"><span>Valor da fatura com IVA (€)</span><input id="en_fv" inputmode="decimal" placeholder="Pode juntar depois" value="${x.v ? String(x.v).replace(".", ",") : ""}"></label></div>${enPagF(x.pg)}`;
function enLerFat(){ const s = val("en_fv"), v = s ? parsePrice(s) : 0; if(v === null || v < 0){ toast("Valor da fatura inválido."); return null; } if(v > 0 && !val("en_pag")){ toast("Escolha o método de pagamento."); return null; } return { fn: val("en_fn"), v, pg: val("en_pag") }; }
function enChegou(id){
  const e = S.enc[id]; if(!e) return; const o = e.ordemId && S.ots[e.ordemId];
  enAbre("O que chegou", `<div class="mini" style="margin-top:0">${esc(e.fornecedor)}, para ${enOnde(e)}</div>
    <div>${e.linhas.map((l, i) => { const f = Math.round((l.q - enRec(e, i)) * 100) / 100; return f > 0 ? `<div class="enl"><span class="t"><b>${esc(l.n)}</b><small>${nvPlural(f, "Falta", "Faltam")} ${numTxt(f)}</small></span>${enQty(i, f, f)}</div>` : ""; }).join("")}</div>
    <div class="f" style="margin-top:14px"><span>Quando chegou</span>${dChips("en_dia", today(), { max: today() })}</div>${enFatF({ pg: e.pagamento })}
    <div class="mini">${o ? `Fica na ordem ${esc(numOt(o))} como «Comprado com fatura». ` : ""}Não mexe no stock.</div>
    <div class="ofoot"><button class="btn" onclick="openEnc('${id}')">Cancelar</button><button class="btn pri" onclick="enEntrou(this,'${id}')">Registar que chegou</button></div>`, id);
}
async function enEntrou(b, id){
  const e = S.enc[id], qs = enLerQ(e); if(!qs) return; const l = [];
  for(let i = 0; i < qs.length; i++) if(qs[i] > 0){ if(qs[i] > enF1(e, i)){ toast(`De ${e.linhas[i].n} só ${nvPlural(enF1(e, i), "falta", "faltam")} ${numTxt(enF1(e, i))}.`); return; } l.push([i, qs[i]]); }
  if(!l.length){ toast("Diga o que chegou."); return; }
  const f = enLerFat(); if(!f || !enBloq(b)) return;
  const x = { id: newId(), d: val("en_dia") || today(), ...f, l }, n = { ...e, entregas: [...(e.entregas || []), x] };
  if(!(await enGravar(n))){ b.disabled = false; return; }
  enTab = enEst(n); render(); openEnc(id); toast(enEst(n) === 1 ? "Registado. O resto continua à espera." : "Registado. Chegou tudo.");
  await enNaOrdem(n, L => [...L.filter(p => p.ee !== x.id), ...l.map(([i, q]) => ({ n: n.linhas[i].n, q, f: true, ...(x.fn ? { fn: x.fn } : {}), fo: n.fornecedor, ee: x.id }))]);
}
const enF1 = (e, i) => Math.round((e.linhas[i].q - enRec(e, i)) * 100) / 100;
function enFatura(id, eid){
  const e = S.enc[id], x = e && e.entregas.find(y => y.id === eid); if(!x) return;
  enAbre(enFaltas(x) ? "Completar fatura" : "Corrigir entrega", `<div class="mini" style="margin-top:0">${esc(e.fornecedor)}, entrega de ${fmtDate(x.d)}</div>${enFatF({ ...x, pg: x.pg || e.pagamento })}
    <button type="button" class="nv-mais" onclick="armDelete(this,()=>enTiraEnt('${id}','${eid}'))">Apagar esta entrega</button>
    <div class="ofoot"><button class="btn" onclick="openEnc('${id}')">Cancelar</button><button class="btn pri" onclick="enFatGuardar(this,'${id}','${eid}')">Guardar</button></div>`, id);
}
async function enFatGuardar(b, id, eid){
  const e = S.enc[id], f = enLerFat(); if(!f || !enBloq(b)) return;
  const n = { ...e, entregas: e.entregas.map(x => x.id === eid ? { ...x, ...f } : x) }; if(!(await enGravar(n))){ b.disabled = false; return; }
  toast("Guardado."); openEnc(id);
  await enNaOrdem(n, L => L.map(p => { if(p.ee !== eid) return p; const { fn, ...r } = p; return f.fn ? { ...r, fn: f.fn } : r; }));
}
/* Excel para o Gecond: uma linha por fatura, nas 12 colunas do Lancar Gecond. Como nos outros fornecedores, o Numero é o mês e o n.º da fatura vai na Nota.
   A entrega fica marcada (gx) quando vai para o Excel, para não se lançar duas vezes. */
const enFaltas = x => [!x.fn && "o n.º da fatura", !(Number(x.v) > 0) && "o valor", !x.pg && "o pagamento"].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " e $1");
const enEntregas = () => enLista().flatMap(e => (e.entregas || []).map(x => ({ e, x }))).sort((a, b) => a.x.d.localeCompare(b.x.d) || a.x.id.localeCompare(b.x.id));
const enItens = (e, x) => (x.l || []).map(([i, q]) => ({ n: (e.linhas[i] || {}).n || "", q }));
const RUB_PORTAO = "Manutenção Portão;Portão;Portões;Automatismos;" + RUB_MANUT;
function enGecLinha({ e, x }, todas){
  const c = S.condos[e.condoId] || {}, o = e.ordemId && S.ots[e.ordemId], it = enItens(e, x), t = it.map(y => y.n).join(" ") + " " + (o ? o.titulo : "");
  const rub = /garage/i.test(t) ? RUB_GARAGEM : /port[ãõ][oe]/i.test(t) ? RUB_PORTAO : RUB_MANUT, cod = (c.codigo || "").toUpperCase();
  const q = [!cod && "falta o código do prédio", todas.some(y => y.x !== x && enFKey(y.e.fornecedor) === enFKey(e.fornecedor) && semAcento(y.x.fn).toLowerCase() === semAcento(x.fn).toLowerCase()) && "esta fatura está em mais do que uma entrega; confirmar se o valor não está repetido"].filter(Boolean), s = q.length ? 2 : 0;
  const mat = it.map(y => y.n.charAt(0).toLowerCase() + y.n.slice(1)).join(", ");
  return [cod, rub, abreviarDesc("Fornecimento de " + mat), e.fornecedor, MESES_PT[Number(x.d.slice(5, 7)) - 1], { v: r2(Number(x.v)), s: s ? 4 : 3 }, x.pg, "", "", "", "",
    [`Fatura ${x.fn}`, o ? "Ocorrência " + numOt(o) : "", "recebido a " + fmtDate(x.d), it.map(y => `${numTxt(y.q)}× ${y.n}`).join(", ")].filter(Boolean).join(" · ") + (q.length ? " — DÚVIDA: " + q.join("; ") : "")].map(v => v && typeof v === "object" ? v : { v, s });
}
function enExcel(){
  const l = enEntregas(), falta = l.filter(y => enFaltas(y.x)), por = l.filter(y => !enFaltas(y.x) && !y.x.gx), ja = l.filter(y => !enFaltas(y.x) && y.x.gx).reverse();
  const li = on => ({ e, x }) => `<label class="enl"><input type="checkbox" class="en-x" value="${e.id}|${x.id}"${on ? " checked" : ""} onchange="enExcelN()"><span class="t"><b>${enItens(e, x).map(y => `${numTxt(y.q)} × ${esc(y.n)}`).join(", ")}</b><small>${esc((S.condos[e.condoId] || {}).nome || "Sem prédio")}</small><small>${esc(e.fornecedor)}, fatura ${esc(x.fn)}${x.gx ? " · já saiu a " + fmtDate(x.gx) : ""}</small></span><span><b>${eur(x.v)}</b><small>${esc(x.pg)}</small></span></label>`;
  const sec = (tit, l, on, k) => l.length ? `<section class="en-xs"><h3>${tit} <span>${l.length}</span>${l.length > 1 ? `<button type="button" class="en-xt" onclick="enExcelTodas(this)">${on ? "Desmarcar todas" : "Marcar todas"}</button>` : ""}</h3>${l.slice(0, k).map(li(on)).join("")}${l.length > k ? `<details><summary class="nv-mais" style="line-height:44px">Ver mais ${l.length - k}</summary>${l.slice(k).map(li(on)).join("")}</details>` : ""}</section>` : "";
  enAbre("Excel para o Gecond", `<p class="mini" style="margin-top:0">Marque as encomendas que quer no Excel.</p>
    ${sec("Por lançar", por, true, por.length)}
    ${falta.length ? `<h3>Falta completar <span>${falta.length}</span></h3>${falta.map(({ e, x }) => `<div class="enl" style="cursor:pointer" onclick="enFatura('${e.id}','${x.id}')"><span class="t"><b>${esc(e.fornecedor)}</b><small>${enItens(e, x).map(y => esc(y.n)).join(", ")}</small></span><span><small class="nvw">Falta ${enFaltas(x)}</small></span></div>`).join("")}` : ""}
    ${sec("Já saíram num Excel", ja, false, 10)}
    ${por.length + ja.length + falta.length ? "" : `<p class="nvf-0">Ainda não há faturas para lançar.</p>`}
    <div class="ofoot"><button class="btn pri" id="en_xb" onclick="enExcelTirar(this)">Descarregar Excel</button></div>`);
  enExcelN();
}
const enExcelSel = () => { const s = new Set([...document.querySelectorAll(".en-x:checked")].map(c => c.value)); return enEntregas().filter(y => s.has(y.e.id + "|" + y.x.id)); };
// marca ou desmarca a secção inteira (também as que estão em «Ver mais»)
function enExcelTodas(b){ const c = [...b.closest(".en-xs").querySelectorAll(".en-x")], v = c.some(x => !x.checked); c.forEach(x => { x.checked = v; }); enExcelN(); }
function enExcelN(){ for(const s of document.querySelectorAll(".en-xs")){ const t = s.querySelector(".en-xt"); if(t) t.textContent = [...s.querySelectorAll(".en-x")].some(x => !x.checked) ? "Marcar todas" : "Desmarcar todas"; }
  const l = enExcelSel(), b = $("#en_xb"); if(!b) return; b.disabled = !l.length; b.textContent = l.length ? `Descarregar Excel · ${l.length} ${nvPlural(l.length, "fatura", "faturas")}, ${eur(l.reduce((a, y) => a + Number(y.x.v), 0))}` : "Descarregar Excel"; }
async function enExcelTirar(b){
  const l = enExcelSel(); if(!l.length || !enBloq(b)) return; const todas = enEntregas(), t = today();
  const L = [["Condominio","Rubrica","Descricao","Fornecedor","Numero","Valor","Pagamento","Data","Zonas","Resultado","Lancamento","Nota"].map(v => ({ v, s: 1 })), ...l.map(y => enGecLinha(y, todas))];
  const a = document.createElement("a"); a.href = URL.createObjectURL(xlsxBlob([{ nome: "Lançamentos", linhas: L, larg: [10, 45, 50, 28, 11, 11, 15, 8, 7, 10, 11, 80] }])); a.download = `lancamentos_material_${t}.xlsx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  const ids = new Set(l.map(y => y.x.id)); let ok = true;
  for(const id of new Set(l.map(y => y.e.id))){ const e = S.enc[id]; ok = await enGravar({ ...e, entregas: e.entregas.map(x => ids.has(x.id) ? { ...x, gx: t } : x) }) && ok; }
  if(ok) toast(`Excel criado: ${l.length} ${nvPlural(l.length, "linha", "linhas")} para lançar.`); enExcel();
}
async function enTiraEnt(id, eid){
  const e = S.enc[id], n = { ...e, entregas: e.entregas.filter(x => x.id !== eid), fechada: false }; if(!(await enGravar(n))) return;
  enTab = enEst(n); render(); openEnc(id); toast("Entrega apagada."); await enNaOrdem(n, L => L.filter(p => p.ee !== eid));
}
async function enFechar(id, v){ const n = { ...S.enc[id], fechada: v }; if(!(await enGravar(n))) return; enTab = enEst(n); render(); openEnc(id); toast(v ? "Fechada com o que chegou." : "Voltou a ficar à espera."); }
async function enApagar(id){ const { error } = await sb.from("encomendas").delete().eq("id", id); if(error) return writeErr(error); delete S.enc[id]; closeSheet(); render(); toast("Apagada."); }
// linha do Início: o número é o que precisa de atenção (por encomendar, atrasadas e sem fatura)
function enInicio(num){
  if(!ENC() || !S.enc) return ""; const l = enLista(), a = l.filter(e => !e.pedida).length, b = l.filter(enAtras).length, c = l.filter(enSemFat).length, esp = l.filter(e => enEst(e) === 1).length;
  const t = [a ? `${a} por encomendar` : "", b ? `${b} ${nvPlural(b, "atrasada", "atrasadas")}` : "", c ? `${c} sem fatura` : ""].filter(Boolean).join(", ") || (esp ? `${esp} à espera de chegar` : "Nada por encomendar");
  return num(new Set(l.filter(e => !e.pedida || enAtras(e) || enSemFat(e)).map(e => e.id)).size, "Encomendas de material", t, `enIr(${a ? 0 : b ? 1 : c ? (l.some(e => enSemFat(e) && enEst(e) === 2) ? 2 : 1) : esp ? 1 : 0})`, b > 0);
}
// na ficha da ordem: o que está encomendado para ela
function enOrdemBloco(o){
  if(!ENC() || !S.enc) return ""; const l = enLista().filter(e => e.ordemId === o.id);
  return `<h3>Encomendas de material${l.length ? ` <span>${l.length}</span>` : ""}</h3>${l.map(e => `<div class="enl" style="cursor:pointer" onclick="openEnc('${e.id}')"><b>${enMat(e)}</b><span><b>${["Por encomendar", enQuando(e), "Recebido"][enEst(e)]}</b></span></div>`).join("")}<button type="button" class="nv-mais" onclick="enNova('','${o.id}')">Encomendar material para esta ordem</button>`;
}
/* ---------- folha de horas: imprimir e Excel com um só período ---------- */
function nvFolhaSaidas(tec, ini, fim){
  const t = today(), m1 = t.slice(0, 8) + "01", mf = addDays(m1, -1), mi = mf.slice(0, 8) + "01";
  const p = (l, a, b, on) => `<button type="button" class="fc${on ? " on" : ""}" onclick="nvPer(this,'${a}','${b}')">${l}</button>`;
  return `<section class="nvs"><h3>Imprimir e Excel</h3><div class="fchips">${p("Semana aberta", ini, fim, true)}${p("Este mês", m1, t)}${p("Mês passado", mi, mf)}</div>
    <div class="grid2"><label class="f" style="margin:0"><span>De</span><input id="fp_de" type="date" value="${esc(ini)}" onchange="nvPerLer()"></label><label class="f" style="margin:0"><span>Até</span><input id="fp_ate" type="date" value="${esc(fim)}" onchange="nvPerLer()"></label></div>
    <div class="nvs-b"><button class="btn pri" onclick="printPeriodo('${tec}')"><i class=ico-print></i>Imprimir folha</button><button class="btn" onclick="folhaExcelPeriodo('${tec}')"><i class=ico-down></i>Excel para o Gecond</button></div>
    <button type="button" class="nvs-l" onclick="openDeclaracao('${tec}')"><span><b>Declaração para assinar</b><small>resumo por prédio, com o valor a receber</small></span><span class="chev">›</span></button></section>`;
}
function nvPer(b, de, ate){ $("#fp_de").value = de; $("#fp_ate").value = ate; b.parentElement.querySelectorAll(".fc").forEach(x => x.classList.toggle("on", x === b)); }
function nvPerLer(){ const d = val("fp_de"), a = val("fp_ate"); document.querySelectorAll(".nvs .fchips .fc").forEach(x => x.classList.toggle("on", x.getAttribute("onclick").includes(`'${d}','${a}'`))); }
/* ---------- técnico: trabalho seguinte num cartão grande ---------- */
const ccDe = (id, tec) => tec === ME ? ccLer(id) : null;
function nvTecBloco(tec, ver){
  const t = today(), minhas = Object.values(S.ots).filter(o => o.tecnico === tec && !isEntrega(o) && !rondaVisita(o));
  const plano = !!(S.equipa[tec] || {}).vePlano && minhas.some(o => ativa(o) && o.agendaDia && o.agendaDia <= t);
  const pend = plano ? minhas.filter(o => ativa(o) && o.agendaDia && o.agendaDia <= t).sort((a, b) => a.agendaDia.localeCompare(b.agendaDia) || (a.agendaOrdem || 0) - (b.agendaOrdem || 0))
    : minhas.filter(o => ativa(o) && (!o.data || o.data <= t)).sort((a, b) => nvPri(a) - nvPri(b) || (a.data || "9999").localeCompare(b.data || "9999"));
  const feitas = minhas.filter(o => o.estado === "concluida" && o.concluida === t);
  const aberto = pend.find(o => { const c = ccDe(o.id, tec); return c && !c.f; }) || minhas.find(o => { const c = ativa(o) && ccDe(o.id, tec); return c && !c.f; });
  const o = aberto || pend[0]; const cc = o && ccDe(o.id, tec); const anda = cc && !cc.f, pausa = anda && ccPausado(cc);
  const act = js => ver ? "nvSoVer()" : js; const c = o ? S.condos[condoOf(o)] || {} : {};
  const depois = pend.filter(x => x !== o);
  const h = o ? `<div class="nvh${anda ? " curso" : ""}"><div class="q"><span>${pausa ? "Em pausa desde as " + esc(ccPausas(cc).slice(-1)[0].i) : anda ? "A trabalhar desde as " + esc(cc.i) : "A seguir"}</span>${!anda && nvAtraso(o) ? '<span class="nve atraso">Em atraso</span>' : ""}</div>
    <div class="p">${esc(c.nome || "Sem condomínio")}</div>${c.morada ? `<div class="m">${esc(c.morada)}</div>` : ""}<div class="o">${esc(o.titulo)}</div>
    ${anda ? `<button class="btn ok" onclick="${act(`nvTerminei('${o.id}')`)}"><i class=ico-check></i>Terminei</button><div class="par"><button class="btn" onclick="${act(`${pausa ? "ccRetomar" : "ccPausa"}('${o.id}');render()`)}">${pausa ? "Retomar" : "Pausa"}</button><button class="btn" onclick="${act(`openOt('${o.id}')`)}">Ver ordem</button></div>`
      : `${smOt(o) || isExt(o) ? "" : `<button class="btn pri" onclick="${act(`ccComecei('${o.id}');render()`)}">Comecei</button>`}<div class="par">${rotaUrl(c) ? `<a class="btn" href="${rotaUrl(c)}" target="_blank" rel="noopener"><i class=ico-pin></i>Ir</a>` : ""}<button class="btn" onclick="${act(`openOt('${o.id}')`)}">Ver ordem</button></div>`}
    ${plano && !anda ? `<button class="nao" onclick="${act(`agNaoAbrir('${o.id}')`)}">Não consegui</button>` : ""}</div>` : `<div class="nvh"><div class="p" style="margin:0">Nada para hoje</div><div class="o" style="margin-bottom:0">${feitas.length ? `Hoje já ${nvPlural(feitas.length, "fechou 1 ordem", "fechou " + feitas.length + " ordens")}.` : "Não tem ordens para hoje nem em atraso."}</div></div>`;
  const li = l => ver ? nvLista(l, false, true).replace(/onclick="openOt\([^"]*"/g, 'onclick="nvSoVer()"') : nvLista(l, false, true);
  const fora = plano ? minhas.filter(o => ativa(o) && !pend.includes(o) && (!o.data || o.data <= t)).length : 0;
  return `${h}${depois.length ? `<h3>Depois <span>${depois.length}</span></h3>${li(depois.slice(0, 8))}${depois.length > 8 ? `<button class="nv-mais" onclick="${act("otFilter='hoje';go('ordens')")}">Ver as ${depois.length}</button>` : ""}` : ""}${fora ? `<button class="nv-mais" onclick="${act("otFilter='hoje';go('ordens')")}">${nvPlural(fora, "Mais 1 ordem fora do plano", "Mais " + fora + " ordens fora do plano")}</button>` : ""}${feitas.length ? `<h3>Feitas hoje <span>${feitas.length}</span></h3>${li(feitas)}` : ""}`;
}
function nvSoVer(){ toast("Isto é só para ver: não mexe nas ordens."); }
// Terminei: abre a ordem, põe as horas e fica pronta para escrever o que foi feito e concluir
function nvTerminei(id){ openOt(id); setTimeout(() => { ccTerminei(id); const n = document.getElementById("t_notas"); if(n) n.scrollIntoView({ block: "center" }); }, 120); }
function nvTecInicio(){
  const t = today(), nome = ((S.equipa[ME] || {}).nome || "").split(" ")[0];
  const prox = otsSorted().filter(o => ativa(o) && o.data && o.data > t);
  return `<div class="pnov nvi tecn"><h2><span>Olá${nome ? ", " + esc(nome) : ""}<small>${dataLonga(t)}</small></span><button class="btn" onclick="openTrabalho()">+ Registar</button></h2>${avisosEquipa()}${meteoAviso()}${avisosTec()}${visitaBloco()}${rondaBloco()}${nvTecBloco(ME, false)}
    ${prox.length ? `<h3>Próximos dias <span>${prox.length}</span></h3>${nvLista(prox.slice(0, 8), false, true)}${prox.length > 8 ? `<button class="nv-mais" onclick="otFilter='proximas';go('ordens')">Ver as ${prox.length}</button>` : ""}` : ""}
    ${folhaBloco()}<h3>Material</h3><div class="nv-imp"><button onclick="openMinhaReq()">Requisição da semana</button>${VE_PLANO() ? `<button onclick="agMarcar()">Pôr no plano</button>` : ""}</div></div>`;
}
let nvTecSel = "";
function openNvTec(id){
  const l = tecnicos().filter(x => x.papel === "tec"); if(!l.length){ toast("Ainda não há técnicos."); return; }
  if(id) nvTecSel = id; if(!l.some(x => x.id === nvTecSel)) nvTecSel = l.map(x => [Object.values(S.ots).filter(o => o.tecnico === x.id && ativa(o)).length, x.id]).sort((a, b) => b[0] - a[0])[0][1];
  openSheet("Ecrã do técnico", `<div class="fchips">${l.map(x => fChip(x.id === nvTecSel, `openNvTec('${x.id}')`, esc((x.nome || "").split(" ").slice(0, 2).join(" ")))).join("")}</div><p class="mini">Com as ordens verdadeiras, mas só para ver. Só vê este ecrã quem tiver o «Visual novo» ligado em Equipa.</p><div class="nvi">${nvTecBloco(nvTecSel, true)}</div>`);
}

Object.assign(window, { elimAbrir, elimSim, refreshQuiet, setPedeMat, setVisualNovo, pmAbrir, pmLer, pmPedir, enFornNovo, enExcel, enExcelN, enExcelTodas, enExcelTirar, loadEnc, enIr, enVer, openEnc, enNova, enMais, enTira, enOrdemMud, enGuardar, enPedir, enQ, enPor, enCopiar, enPedida, enChegou, enEntrou, enFatura, enFatGuardar, enTiraEnt, enFechar, enApagar, openPrevArranque, prevArranqueVer, prevComecar, filaRepetir, filaLimpar, ccFimFechar, ccFimMat, ccFimSim, ccFimNao, nvReabrir, nvZona, openCondosMais, nvPer, nvPerLer, nvVerAntigas, nvRegistar, nvVoltar, openNvAtribuir, openNvTec, nvSoVer, nvTerminei, openAtualizarCdm, acLer, acMarca, acApagar, acEsconder, acRepor, acGravar, smsLer, smsInfo, smsTel, cdmNovo, smsCancelar, openSms, smsLigar, smsTeste, smsChave, avisoFechar, mvQuemAuto, printMovFolha, repDesenhar, repJuntar, repOutra, concEscolhe, concMudar, folhaExcelSemana, folhaExcelPeriodo, descFolha, setRondaOn, rvAgora, rvAddPart, rvTirar, rvGuardar, rvServico, rvCompleta, openRondas, rondaAbrir, rondaServico, openRonda, rondaMarca, rondaFiltrar, rondaGuardar, rondaImprimir, devolverExcesso, openAvisos, setTema, setVePrev, raImprimir, openResumoAno, printResumoAno, pnPasso, ccComecei, ccPausa, ccRetomar, ccTerminei, tempoRapido, openFatTec, fatPasso, fatAtualizar, setVeFat, printFat, pTog, dcSet, dcOutra, dcAbrir, dcMud, qStep, chipPick, zVer, mvJuntar, mvQ, mvQset, mvPreco, ftFiltro, rqResumo, rqVer, bSemana, notifsTodasLidas, rcConta, hAgora, openCondoFiltro, cf2Lista, openOrdensMais, openPrintMenu, otSecToggle, agLimparArm, openOt, openFolhaOc, focFechar, focNaoE, setSemCusto, setAcomp, openEqSec, openPainelCondo, openTile, updOt, ctPrintLoc, openLocStock, openStockTudo, openMovs, mvSet, mvMais, openRegContagem, rcSet, rcRever, rcGuardar, openContagem, ctTog, ctSet, printContagem, rqVoltar, openLotacao, guardarLotacao, mrSemana, openMinhaReq, printMinhaReq, openRequisicao, entregarRequisicao, printRequisicao, rqMudar, rqSemana, rqSet, cdmPor, agTec, agSugerir, agLimpar, agSemana, agSel, agPor, agCelula, agTirar, agDrop, agNaoAbrir, agNaoGuardar, agMarcar, agMarcarTipo, agMarcarGuardar, agMarcarTirar, condoSync, condoAbrir, avalAbrir, pedirOrc, setOrc, orcAprovar, orcRecusarAbrir, orcRecusar, fhModo, fhTog, fhDia, fhApagarSel, ftProcurar, jtAbrir, fecharTratada, openFecharTratadas, ftDesenhar, ftUma, ftTodas, ftFechar, markNotifsRead, batchUma, batchGrupo, batchTodas, go, tarefaRapida, setFolhaVer, printSemana, printPeriodo, fecharFolha, abrirFolha, openHora, hTot, guardarHora, apagarHora, openFolha, printFolha, openDeclaracao, printDeclaracao, setFolhaHoras, fhMover, mpkAbrir, mpkLista, mpkEscolher, geoInfo, geoAqui, guardarAqui, detetarPredio, mudarLocalMeteo, procLocalMeteo, escolherLocalMeteo, usarLocalizacaoMeteo, togAlmoco, mudarForn, procCondoF, sugMat, verPredio, openResumos, svcTab, setSoRegMat, poeServico, cdmVoltar, naoTerminado, setFalta, horaDia, limparHoras, tirarDia, maisDia, twDiasMud, onTempo, ajudaNotificacoes, origemEntrega, verAcessos, abrirAcessos, escolherCondo, setOculto, openDesativar, desativarPassar, setZonaResp, passarZona, atribuirPorZona, armMat, togMat, onGrpSel, mudarGrupo, empresaTexto, empresaGuardar, empresaLogo, openEntrega, apagarEntrega, confirmarApagarEntrega, guiaPronta, render, renderListOnly, openSheet, closeSheet, armDelete, filterCondoSel, onCondoChange,
  doLogin, logout, enablePush, openPerfil, openPerfilDados, openPerfilAss, openPerfilPw, savePerfil, changePw, newUser, createUser, openPessoa, savePessoa, resetPw, setAtivo, copyText,
  exportJSON, exportCSV, openNotifs, editCondo, saveCondo, delCondo, openCondo, editEquip, saveEquip, delEquip, openEquip,
  editPlan, savePlan, openPlan, genFromPlan, editOt, saveOt, assignOt, setEstado, toggleCk, addPart, rmPart, onNotes, onTempo,
  addFotos, rmFoto, viewFoto, openOt, showReport, shareReport, printOt, del, toast, onPartSel, addMat, rmMat, setPreco, setPartPrice, setTarifa, setDesloc, setSoMaterial, editCdm, saveCdm, openBatchPrint, doBatchPrint, gecondExcel, perdaPredio, perdaCopia, perdaApagar, respVisita, perguntaVisita, setWeek, batchCount, openPendPrint, doPendPrint, pendCount, setExt, saveClose, instalarApp, openTrabalho, addTwLine, drawTwLines, saveTrabalho, openSaidaDireta, saveSaidaDireta, openMeteo, loadMeteo, backupCompleto, prevToggle, genPlans, grpToggle, assignMany, setExtra, setExtraPreco, setTipoNome, novoTipo, armTipo, reporTipo, setTarTec, openMov, addMovLine, saveMov, drawMovLines, delMov, setCarTec, setVePlano, openStockArt, saveStockArt, stockExport, sigClear, sigSave, sigRemove });
Object.defineProperty(window, "otFilter", { get: () => otFilter, set: v => { otFilter = v; } });
Object.defineProperty(window, "condoF", { get: () => condoF, set: v => { condoF = v; } });
Object.defineProperty(window, "techF", { get: () => techF, set: v => { techF = v; } });
Object.defineProperty(window, "q", { get: () => q, set: v => { q = v; } });

start();
for(const [k, g, st] of [["fatModo", () => fatModo, v => { fatModo = v; }], ["fatMes", () => fatMes, v => { fatMes = v; }], ["fatAno", () => fatAno, v => { fatAno = v; }], ["fatTeste", () => fatTeste, v => { fatTeste = v; }]]) Object.defineProperty(window, k, { get: g, set: st });
