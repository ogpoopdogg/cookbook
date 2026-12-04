// Offline support shared by both versions (sw.js and melissa/sw.js load this).
// Our own files: try the network first so updates show up on the next open, and fall back to the
// copy saved on the phone when there's no signal. Other websites (recipe pages, TheMealDB, Firebase)
// are left alone.
function setupCookbookWorker(name, files) {
    const CACHE = "cookbook-" + name;
    self.addEventListener("install", e => {
        e.waitUntil(caches.open(CACHE).then(c => c.addAll(files)).then(() => self.skipWaiting()));
    });
    self.addEventListener("activate", e => {
        e.waitUntil(self.clients.claim());
    });
    self.addEventListener("fetch", e => {
        const req = e.request;
        if (req.method !== "GET") return;
        const url = new URL(req.url);
        const isFont = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
        if (url.origin !== location.origin && !isFont) return;
        e.respondWith((async () => {
            const cache = await caches.open(CACHE);
            if (isFont) {
                const hit = await cache.match(req);
                if (hit) return hit;
            }
            try {
                const res = await fetch(req);
                if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
                return res;
            } catch (err) {
                const hit = await cache.match(req, { ignoreSearch: req.mode === "navigate" });
                if (hit) return hit;
                if (req.mode === "navigate") {
                    const page = await cache.match("./");
                    if (page) return page;
                }
                throw err;
            }
        })());
    });
}
