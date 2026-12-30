// Supabase falso para capturas (dados inventados)
const DB = window.__MOCKDB;
const ME = window.__MOCKME;
class Q {
  constructor(t){ this.t = t; this.f = []; this.op = "select"; this.single = 0; this.lim = null; this.rng = null; this.ord = null; }
  select(){ this.sel = 1; return this; } insert(r){ this.op = "w"; if(window.__MOCK_DEVOLVE){ this.pl = r; this.ins = [].concat(r).map((x, i) => ({ id: 90000 + i, ...x })); } return this; } upsert(r){ this.op = "w"; this.pl = r; return this; } update(r){ this.op = "w"; this.up = 1; this.pl = r; return this; } delete(){ this.op = "w"; return this; }
  eq(k, v){ this.f.push(r => String(r[k]) === String(v)); return this; }
  neq(k, v){ this.f.push(r => String(r[k]) !== String(v)); return this; }
  in(k, a){ this.f.push(r => a.map(String).includes(String(r[k]))); return this; }
  gte(k, v){ this.f.push(r => r[k] >= v); return this; } lte(k, v){ this.f.push(r => r[k] <= v); return this; }
  gt(k, v){ this.f.push(r => r[k] > v); return this; } lt(k, v){ this.f.push(r => r[k] < v); return this; }
  is(k, v){ this.f.push(r => r[k] == v); return this; } not(){ return this; } or(){ return this; } filter(){ return this; } match(){ return this; } ilike(){ return this; } like(){ return this; }
  order(k, o){ this.ord = [k, !o || o.ascending !== false]; return this; }
  limit(n){ this.lim = n; return this; } range(a, b){ this.rng = [a, b]; return this; }
  maybeSingle(){ this.single = 1; return this; } single(){ this.single = 1; return this; }
  then(res, rej){
    let data;
    // sem rede (teste do trabalho sem rede): como o supabase-js, devolve um erro em vez de rebentar
    if(window.__MOCK_PENDURA) return new Promise(() => {});   // rede tão fraca que nunca responde
    if(!navigator.onLine) return Promise.resolve({ data: null, error: { message: "TypeError: Failed to fetch" } }).then(res, rej);
    if(this.op === "w") (window.__MOCK_WRITES = window.__MOCK_WRITES || []).push([this.t, this.pl]);
    if(this.op === "w"){
      data = this.ins && !this.single ? this.ins : this.single ? null : [];
      if(this.sel && !this.ins && this.pl && !window.__MOCK_RECUSA) data = this.up ? [{ id: "x" }] : [].concat(this.pl).map(r => ({ id: r.id }));
      if(this.sel && this.single) data = data && data[0] || null;
      if(window.__MOCK_GRAVA && DB[this.t]){   // grava mesmo nos dados inventados
        if(this.up) for(const r of DB[this.t]) { if(this.f.every(f => f(r))) Object.assign(r, this.pl); }
        else if(this.pl) for(const x of [].concat(this.pl)){ const r = DB[this.t].find(r => r.id === x.id); if(r) Object.assign(r, x); else DB[this.t].push({ ...x }); } }
    }
    else {
      if(!(this.t in DB)) return Promise.resolve({ data: null, error: { message: "no table" } }).then(res, rej);
      data = DB[this.t].filter(r => this.f.every(f => f(r)));
      if(this.ord){ const [k, asc] = this.ord; data = data.slice().sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (asc ? 1 : -1)); }
      if(this.rng) data = data.slice(this.rng[0], this.rng[1] + 1);
      if(this.lim != null) data = data.slice(0, this.lim);
      if(data.length > 1000) data = data.slice(0, 1000);   // como o Supabase (max rows)
      if(this.single) data = data[0] || null;
    }
    return Promise.resolve({ data, error: null }).then(res, rej);
  }
}
const ch = { on(){ return ch; }, subscribe(cb){ setTimeout(() => cb && cb("SUBSCRIBED"), 10); return ch; }, unsubscribe(){} };
export function createClient(){
  return {
    from: t => new Q(t),
    rpc: async (fn, a) => {
      if(!navigator.onLine) return { data: null, error: { message: "TypeError: Failed to fetch" } };
      (window.__MOCK_WRITES = window.__MOCK_WRITES || []).push(["rpc:" + fn, a]);
      if(fn === "minha_requisicao" && window.__MOCK_REQ) return { data: window.__MOCK_REQ, error: null };
      if(fn === "fat_folha"){   // como a função fat_folha (supabase/42_fat_folha.sql)
        if(window.__MOCK_SEM_FAT_FOLHA) return { data: null, error: { message: "function not found" } };
        const eu = DB.perfis.find(p => p.id === ME) || {}; if(!(eu.ve_stock || (eu.ve_fat && eu.papel === "admin"))) return { data: [], error: null };
        const fol = new Set(DB.perfis.filter(p => p.folha_horas).map(p => p.id)), g = {};
        for(const h of DB.horas) if(fol.has(h.tecnico) && h.dia >= a.p_ini && h.dia <= a.p_fim){ const k = h.tecnico + "|" + h.dia.slice(0, 7); g[k] = (g[k] || 0) + (h.minutos || 0); }
        return { data: Object.entries(g).map(([k, m]) => { const [t, ym] = k.split("|"); return { tecnico: t, ano: +ym.slice(0, 4), mes: +ym.slice(5, 7), minutos: m }; }), error: null };
      }
      if(fn === "pedir_material"){ (DB.encomendas ||= []).push({ id: a.pid, ordem_id: a.vid, pediu: "Técnico Um", linhas: [{ n: a.material, q: a.qtd }], entregas: [], criado_por: ME }); return { data: a.pid, error: null }; }
      if(fn === "meus_pedidos_material") return { data: (DB.encomendas || []).filter(e => e.criado_por === ME).map(e => ({ id: e.id, ordem_id: e.ordem_id, linhas: e.linhas, estado: e.pedida ? 1 : 0, prevista: e.pedida ? e.prevista : null })), error: null };
      if(fn === "prev_comecar"){ (window.__MOCK_WRITES ||= []).push(["prev_comecar", a.mapa]); return { data: a.mapa.length, error: null }; }
      return { data: null, error: null };
    },
    channel: () => ch, removeChannel(){},
    functions: { invoke: async () => ({ data: null, error: null }) },
    storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }), upload: async () => (navigator.onLine ? ((window.__MOCK_WRITES = window.__MOCK_WRITES || []).push("foto"), {}) : { error: { message: "Failed to fetch" } }), remove: async () => ({}) }) },
    auth: {
      getSession: async () => (window.__MOCK_SEM_SESSAO && !navigator.onLine) ? { data: { session: null }, error: { message: "Failed to fetch" } } : ({ data: { session: { user: { id: ME, email: "x@x.pt" } } } }),
      onAuthStateChange(){ return { data: { subscription: { unsubscribe(){} } } }; },
      signInWithPassword: async () => ({}), signOut: async () => ({}), updateUser: async () => ({}),
    },
  };
}
