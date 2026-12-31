// Cancionero - Vientos. Funciona sin internet. Vive en /vientos/ y comparte el sitio con el cancionero principal:
// por eso solo toca sus propias copias (las que empiezan con "vientos-").
// Con internet siempre se abre lo mas nuevo; sin internet (o si tarda mucho) se abre la copia guardada.
var VERSION = 'vientos-v24';
var SHELL = ['./', 'index.html', '../app.css', '../app.js', '../calentar.js','manifest.webmanifest', '../icons/icon-180.png', '../icons/icon-192.png', '../icons/icon-512.png'];
var WAIT = 700;   // milisegundos que se espera a internet antes de abrir la copia guardada (con mala señal la app abre al instante y se actualiza detrás para la próxima)

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('vientos-') === 0 && k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function keep(req, res) {
  if (res && res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
  return res;
}
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // las listas del equipo y los cantos: primero internet (sin cache del navegador) y, sin conexion, lo ultimo guardado
  if (/((listas|cantos\.cifrado)\.json|\/sw\.js)$/.test(url.pathname)) {
    e.respondWith(fetch(new Request(req, { cache: 'no-cache' })).then(function (res) { return keep(req, res); }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));
    return;
  }
  // los iconos casi nunca cambian: primero la copia guardada
  if (/\/icons\//.test(url.pathname)) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || fetch(req).then(function (res) { return keep(req, res); }); }));
    return;
  }
  // la app (pagina, codigo y estilos): primero internet, revisando que no haya algo mas nuevo; si no hay o tarda, la copia guardada
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
    var net = fetch(new Request(req.url, { cache: 'no-cache' })).then(function (res) { return keep(req, res); });
    try { e.waitUntil(net.catch(function () {})); } catch (x) {}
    if (!hit) return net.catch(function () { return caches.match('index.html'); });
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; resolve(hit); } }, WAIT);
      net.then(function (res) { if (done) return; done = true; clearTimeout(t); resolve(res && res.ok ? res : hit); }, function () { if (done) return; done = true; clearTimeout(t); resolve(hit); });
    });
  }));
});
