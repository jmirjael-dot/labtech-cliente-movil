/* =========================================================
   LABTECH CLIENTE MÓVIL — Service Worker
   Estrategia: cache-first para el app shell, network-first
   para todo lo demás. Sube CACHE_VERSION al desplegar cambios
   (es la señal que usa el navegador para detectar una versión
   nueva del Service Worker y descartar la caché anterior).
   ========================================================= */

const CACHE_VERSION = 'labtech-cliente-v6'; // ⚠️ subir este número cada vez que cambie algo en APP_SHELL
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css?v=3',
  './js/data.js?v=3',
  './js/config.js?v=1',
  './js/api.js?v=1',
  './js/auth.js?v=4',
  './js/app.js?v=4',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/qr-yape-placeholder.png?v=2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting(); // activa la versión nueva sin esperar a que se cierren las demás pestañas
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim(); // toma control inmediato de las pestañas ya abiertas
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if(req.method !== 'GET') return;

  // La Cache API solo admite esquemas http/https. Si no se filtra esto,
  // peticiones de extensiones del navegador (chrome-extension://, moz-extension://)
  // que a veces pasan por el fetch de la página revientan `cache.put()`
  // con "Failed to execute 'put' on 'Cache': Request scheme ... is unsupported".
  // Estas se dejan pasar directo a la red sin intentar cachearlas.
  if(!req.url.startsWith('http://') && !req.url.startsWith('https://')){
    return;
  }

  // Fuentes de Google Fonts y CDN de Tailwind: network-first, sin bloquear la app si falla
  if(req.url.includes('fonts.googleapis.com') || req.url.includes('fonts.gstatic.com') || req.url.includes('cdn.tailwindcss.com')){
    event.respondWith(
      fetch(req).catch(() => caches.match(req))
    );
    return;
  }

  const isOwnOrigin = req.url.startsWith(self.location.origin);

  // Cualquier petición a OTRO origen que no sea de las fuentes ya manejadas
  // arriba (es decir: tu backend en Railway) — SIEMPRE red, nunca caché.
  // Antes esto caía sin querer en la regla de "cache-first" de más abajo,
  // así que la primera respuesta de /samples (justo después de registrarte,
  // cuando aún no tenías muestras) se quedaba guardada para siempre y la
  // app nunca volvía a preguntarle al servidor. Los datos de tu API son
  // dinámicos y no deben cachearse jamás.
  if(!isOwnOrigin){
    event.respondWith(fetch(req));
    return;
  }

  const isAppShellCode = /\.(?:html|js|css)(?:\?.*)?$/.test(req.url);

  if(isAppShellCode || req.mode === 'navigate'){
    // NETWORK-FIRST para el propio código de la app (html/js/css) y para
    // navegaciones. Prioriza siempre la versión más reciente del servidor;
    // el caché es solo el respaldo para cuando no hay conexión. Esto es lo
    // que evita que alguien se quede pegado a JS viejo tras un despliegue,
    // sin depender de que el usuario limpie el caché a mano.
    event.respondWith(
      fetch(req)
        .then((res) => {
          const resClone = res.clone();
          caches.open(CACHE_VERSION)
            .then((cache) => cache.put(req, resClone))
            .catch((err) => console.warn('[SW] No se pudo cachear', req.url, err));
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  // Resto de assets propios (íconos, imágenes): cache-first, cambian poco
  // y así se benefician al máximo del modo offline.
  event.respondWith(
    caches.match(req).then((cached) => {
      if(cached) return cached;
      return fetch(req).then((res) => {
        const resClone = res.clone();
        caches.open(CACHE_VERSION)
          .then((cache) => cache.put(req, resClone))
          .catch((err) => console.warn('[SW] No se pudo cachear', req.url, err));
        return res;
      }).catch(() => caches.match('./index.html'));
    })
  );
});