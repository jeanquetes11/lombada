const V = "lombada-v1";
const SHELL = ["./", "./index.html", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (/supabase\.(co|in)|googleapis\.com\/books|openlibrary\.org\/search/.test(url.href)) return;

  if (url.origin === location.origin) {
    if (req.mode === "navigate") {
      e.respondWith(fetch(req).catch(() => caches.match("./index.html").then((r) => r || caches.match("./"))));
      return;
    }
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copia = res.clone();
      caches.open(V).then((c) => c.put(req, copia));
      return res;
    })));
    return;
  }

  if (/covers\.openlibrary\.org|cdn\.jsdelivr\.net/.test(url.href)) {
    e.respondWith(caches.match(req).then((hit) => {
      const rede = fetch(req).then((res) => {
        const copia = res.clone();
        caches.open(V).then((c) => c.put(req, copia));
        return res;
      }).catch(() => hit);
      return hit || rede;
    }));
  }
});
