// 네트워크 우선, 실패·5xx 시 캐시 (헬스장 지하 등 오프라인 대비). 배포 시 수정 사항이 바로 반영된다.
// Cloudflare Pages는 /index.html을 /로 리다이렉트하므로 정식 루트('./')만 프리캐시·폴백으로 쓴다.
const CACHE = 'ptlog-v19';
const FONT_CACHE = 'ptlog-fonts-98f6b84';
const FONT_PREFIX = 'https://cdn.jsdelivr.net/gh/Freesentation/freesentation@98f6b841fca55a23fbb0f9eb91acda0e16a676ea/woff2/';
const ASSETS = [
  './', './style.css', './theme-sky.css', './js/app.js', './js/core.js', './js/stats.js', './js/unzip.js',
  './manifest.webmanifest', './icon.svg', './icon-180.png', './icon-192.png', './icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith('ptlog-') && k !== CACHE && k !== FONT_CACHE)
          .map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

async function fallbackFromCache(request) {
  const c = await caches.open(CACHE);
  const direct = await c.match(request, { ignoreSearch: true });
  if (direct && !(request.mode === 'navigate' && direct.redirected)) return direct;
  // 화면(문서) 요청만 정식 루트('./')로 대신한다. CSS·JS 요청에 HTML을 주면 스타일·스크립트가 깨진다
  if (request.mode === 'navigate') {
    const shell = await c.match('./');
    if (shell && !shell.redirected) return shell;
  }
  return Response.error();
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  if (request.url.startsWith(FONT_PREFIX)) {
    // 고정 커밋 Freesentation WOFF2 폰트는 별도 캐시에 영구 보관해 앱 업데이트 때도 다시 받지 않는다
    e.respondWith(
      caches.open(FONT_CACHE).then((c) =>
        c.match(request).then((cached) => cached || fetch(request).then((res) => {
          if (res.ok && !res.redirected) {
            const copy = res.clone();
            e.waitUntil(c.put(request, copy).catch(() => {}));
          }
          return res;
        })),
      ),
    );
    return;
  }
  if (new URL(request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(request)
      .then(async (res) => {
        if (res.ok && !res.redirected) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {}));
          return res;
        }
        // 일시적 서버 오류(5xx)면 캐시 폴백을 시도한다
        if (res.status >= 500) {
          const cached = await fallbackFromCache(request);
          if (cached.type !== 'error') return cached;
        }
        return res;
      })
      .catch(() => fallbackFromCache(request)),
  );
});
