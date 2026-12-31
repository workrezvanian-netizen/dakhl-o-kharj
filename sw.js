const CACHE_NAME = "dakhl-o-kharj-v163";
const ASSETS_CACHE = "dakhl-o-kharj-assets-v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css?v=163",
  "./vital.css?v=163",
  "./glisse-glass.js?v=163",
  "./vital.js?v=163",
  "./script.js?v=163",
  "./installments.js?v=163",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/watermark-nelin.png",
  "./sounds/coin.mp3"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== ASSETS_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // Never cache dynamic API / AI / sync / shortcut requests
  if (
    url.pathname.startsWith("/data") ||
    url.pathname.startsWith("/analyze") ||
    url.pathname.startsWith("/quick-add") ||
    url.pathname.startsWith("/sms-add") ||
    url.pathname.startsWith("/sms-resolve") ||
    url.pathname.startsWith("/categories") ||
    url.hostname.includes("workers.dev") ||
    url.hostname.includes("openrouter.ai") ||
    url.hostname.includes("llm7.io")
  ) {
    return;
  }

  // Persistent Cache-First for CDN fonts (Vazirmatn) & Lucide SVG icons
  if (url.hostname.includes("jsdelivr.net")) {
    event.respondWith(
      caches.open(ASSETS_CACHE).then((cache) =>
        cache.match(event.request).then((cached) => {
          if (cached) return cached;
          return fetch(event.request).then((response) => {
            if (response && (response.status === 200 || response.type === "opaque")) {
              cache.put(event.request, response.clone());
            }
            return response;
          });
        })
      )
    );
    return;
  }

  // Only handle same-origin requests below
  if (url.origin !== self.location.origin) return;

  // Always check network for sw.js itself so updates install reliably
  if (url.pathname.endsWith("/sw.js")) return;

  // HTML navigations: Stale-While-Revalidate for instant cold open + background update
  const isHtml =
    event.request.mode === "navigate" ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith(".html");

  if (isHtml) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(event.request).then((cached) => {
          const networkPromise = fetch(event.request)
            .then((response) => {
              if (response && response.status === 200) {
                cache.put(event.request, response.clone());
              }
              return response;
            })
            .catch(() => cached);
          if (cached) {
            event.waitUntil(networkPromise);
            return cached;
          }
          return networkPromise;
        })
      )
    );
    return;
  }

  // Versioned CSS/JS (?v=...) & static media: Cache-First for ~2ms load
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request)
          .then((response) => {
            if (response && response.status === 200) {
              cache.put(event.request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
      })
    )
  );
});

self.addEventListener("push", (event) => {
  let data = { title: "یادآوری قسط", body: "یه قسط نزدیکه سررسیدشه." };
  try {
    if (event.data) data = event.data.json();
  } catch (e) {}

  const options = {
    body: data.body,
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    dir: "rtl",
    lang: "fa",
    data: { installmentId: data.installmentId || null },
    vibrate: [100, 50, 100],
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("./");
    })
  );
});
