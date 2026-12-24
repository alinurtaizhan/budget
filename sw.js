'use strict';

// Этот файл хранит копию приложения в телефоне, чтобы оно открывалось без интернета.
// Ваших сумм здесь нет: они лежат отдельно, в localStorage.
// При каждом обновлении приложения меняем номер версии здесь и в index.html.
const CACHE = 'budget-app-7';
const FILES = ['./', 'style.css?v=6', 'app.js?v=7', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('budget-app-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// Страницу берём из интернета, чтобы видеть обновления.
// Если связи нет или ответа нет 3 секунды, открываем сохранённую копию.
async function openPage(request) {
  const saved = await caches.match('./', { cacheName: CACHE });
  const online = fetch(request.url, { cache: 'no-cache' }).then((response) => {
    if (!response.ok) throw new Error('Страница недоступна');
    return response;
  });
  if (!saved) return online;
  const wait = new Promise((resolve) => { setTimeout(() => resolve(saved), 3000); });
  return Promise.race([online.catch(() => saved), wait]);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith(openPage(request));
  } else {
    event.respondWith(caches.match(request, { cacheName: CACHE }).then((saved) => saved || fetch(request)));
  }
});
