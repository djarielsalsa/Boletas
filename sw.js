// Guarda la app para usarla sin internet. Cambiar VERSION en cada publicación.
const VERSION = 'buchhaltung-0.24.0'
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'lib/core.js', 'lib/store.js', 'lib/pdf.js', 'lib/pack.js', 'lib/bank.js', 'lib/drive.js', 'lib/sync.js', 'lib/gemini.js', 'lib/voice.js', 'vendor/pdf-lib.min.js', 'vendor/jspdf.umd.min.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png']
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('buchhaltung-') && k !== VERSION).map(k => caches.delete(k))))))
self.addEventListener('message', e => { if (e.data === 'actualizar') self.skipWaiting() })
self.addEventListener('fetch', e => {
  if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)))
})
