/* ═════════════════════════════════════════════════════════════════════════════
 *  SERVICE WORKER — навмисно мінімальний
 *
 *  ⚠️ ГОЛОВНЕ ПРО SERVICE WORKER, ЩО ВАРТО ЗНАТИ:
 *  це проксі між застосунком і мережею, який живе в браузері користувача
 *  ПІСЛЯ того, як вкладку закрито. Неправильно написаний SW може «залипнути»
 *  й місяцями віддавати стару версію сайту людям, які вже нічого не можуть
 *  з цим зробити. Це найлегший спосіб зробити собі непофікшуваний баг у проді.
 *
 *  Тому тут свідомо мінімум:
 *
 *  1. Кешуємо ТІЛЬКИ /_next/static/* — ці файли мають хеш у назві й ніколи
 *     не змінюються за тим самим URL (immutable). Кешувати їх безпечно
 *     за визначенням.
 *
 *  2. /api/* НЕ кешуємо НІКОЛИ. Кількість банок компоту має бути справжня,
 *     а не «як було вчора». Плюс у відповідях є персональні дані — класти
 *     їх у спільний кеш браузера погана ідея.
 *
 *  3. HTML не кешуємо. Тоді новий деплой підхоплюється одразу.
 *
 *  Що це дає: іконка на головному екрані, запуск без адресного рядка
 *  й миттєве завантаження JS при повторних відкриттях.
 *  Чого це НЕ дає: повноцінного офлайну. Це свідомий вибір — офлайн
 *  із чергою змін і синхронізацією описаний у docs/ROADMAP.md, і це
 *  окрема серйозна задача, а не «додати SW».
 * ═════════════════════════════════════════════════════════════════════════════ */

const CACHE = 'domivka-static-v1';

self.addEventListener('install', (event) => {
  // skipWaiting: нова версія SW починає працювати одразу, не чекаючи,
  // поки закриються всі вкладки. Без цього оновлення доїжджає до людей
  // через дні.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Прибираємо кеші попередніх версій — інакше вони накопичуються
      // й займають місце на телефоні назавжди.
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      // Беремо контроль над уже відкритими вкладками.
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Тільки GET. POST/PATCH/DELETE кешувати не можна за визначенням —
  // це дії, а не дані.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Чужі домени (наприклад, фото з R2) не чіпаємо: хай працює звичайний
  // HTTP-кеш браузера, ми вже віддали для них Cache-Control immutable.
  if (url.origin !== self.location.origin) return;

  // API — завжди в мережу, без кешу й без офлайн-фолбеку.
  if (url.pathname.startsWith('/api/')) return;

  // Статика Next — cache-first, бо імена файлів містять хеш вмісту.
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;

        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE);
          // clone() обовʼязковий: тіло відповіді можна прочитати ОДИН раз.
          // Віддамо оригінал браузеру, а копію покладемо в кеш.
          cache.put(request, response.clone());
        }
        return response;
      })(),
    );
  }
});
