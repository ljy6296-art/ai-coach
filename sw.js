// 한 번 받은 파일은 아이패드에 저장 → 다음부터 바로 켜지고, 인터넷이 약해도 동작
const C = 'aicoach-v33';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'fonts/coach-core.woff2', 'fonts/coach-rest.woff2', 'fonts/jual.woff2', 'fonts/round-core.woff2', 'fonts/round-rest.woff2', 'mp/pose_worker.js', 'mp/vision_bundle_cjs.js', 'mp/vision_bundle.mjs', 'mp/vision_wasm_internal.js', 'mp/vision_wasm_internal.wasm', 'mp/pose_full_model.js']).catch(() => {}))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const html = e.request.mode === 'navigate';
  e.respondWith(html
    ? fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
    : caches.match(e.request).then(r => r || fetch(e.request).then(res => { if (res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return res; })));
});
