// Offline shell for /pulse. Navigations: network first, cached shell when offline.
// Hashed build assets: cache first. Cross-origin requests (NEAR RPC) are never touched.
// BASE is the folder this file is served from: "/" normally, "/Will-wallet/app/" on GitHub Pages.
// Other sites can share this origin (every GitHub Pages project of an account does), so only our own caches are cleared.
const CACHE = "dmw-pulse-v1";
const BASE = new URL("./", self.location.href).pathname;
const SHELL = ["pulse", "manifest.webmanifest", "icons/seal-192.png", "icons/seal-512.png", "icons/seal.svg"].map((p) => BASE + p);

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("dmw-pulse-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && url.pathname.startsWith(BASE + "pulse")) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(BASE + "pulse", copy));
          }
          return res;
        })
        .catch(() => caches.match(BASE + "pulse").then((r) => r || caches.match(BASE))),
    );
    return;
  }

  if (url.pathname.startsWith(BASE + "assets/") || url.pathname.startsWith(BASE + "icons/")) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
