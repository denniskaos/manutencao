// Service worker: permite instalar a aplicação e receber notificações.
const CACHE = "manutencao-v335";
const SHELL = ["./", "./index.html", "./app.js?v=335", "./config.js?v=335", "./manifest.webmanifest", "./icone2-192.png", "./icone2-512.png", "./icone3-180.png", "./icone3-192.png", "./flat-logo.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(x => new Request(x, { cache: "reload" })))).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const ks = (await caches.keys()).filter(k => k !== CACHE);
    // a biblioteca do servidor (cdn) passa da versão anterior para a nova: sem ela a app não abria sem rede logo a seguir a uma atualização
    try{ const novo = await caches.open(CACHE);
      for(const k of ks){ const c = await caches.open(k); for(const r of await c.keys()) if(new URL(r.url).hostname === "cdn.jsdelivr.net" && !(await novo.match(r))){ const v = await c.match(r); if(v) await novo.put(r, v); } } }catch(_){}
    await Promise.all(ks.map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
// Ficheiros da aplicação: abre logo com a cópia guardada no telemóvel (rápido mesmo com rede fraca)
// e vai buscar a versão nova por trás — fica pronta para a próxima vez que a app abrir.
// A biblioteca de ligação ao servidor (cdn.jsdelivr.net) também fica guardada.
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if(e.request.method !== "GET") return;
  const cdn = u.hostname === "cdn.jsdelivr.net";
  if(u.origin !== location.origin && !cdn) return;
  const nav = e.request.mode === "navigate";
  if(nav && u.pathname.endsWith("/icone-branco.html")) return; // página à parte: não pode ficar guardada no lugar da app
  const chave = nav ? new URL("./", self.registration.scope).href : e.request;
  const rede = fetch(e.request, cdn ? {} : { cache: "no-cache" }).then(r => {
    if(r && (r.ok || r.type === "opaque")){ const copy = r.clone(); caches.open(CACHE).then(c => c.put(chave, copy)); }
    return r;
  });
  e.respondWith(caches.match(chave).then(guardada => {
    if(guardada){ e.waitUntil(rede.catch(() => {})); return guardada; }
    return rede.catch(() => caches.match(nav ? "./index.html" : chave).then(r => r || caches.match("./index.html")));
  }));
});

self.addEventListener("push", e => {
  let d = {};
  try{ d = e.data.json(); }catch(_){ d = { title: "Manutenção", body: e.data ? e.data.text() : "" }; }
  try{ if(typeof d.badge === "number" && self.navigator.setAppBadge) self.navigator.setAppBadge(d.badge); }catch(_){}
  e.waitUntil(self.registration.showNotification(d.title || "Manutenção", {
    body: d.body || "",
    tag: d.tag,
    renotify: true,
    icon: "icone2-192.png",
    badge: "icone2-badge.png",
    data: { url: d.url || "./" },
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for(const c of list){ if("focus" in c){ c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
