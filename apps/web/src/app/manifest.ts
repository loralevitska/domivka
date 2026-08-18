import type { MetadataRoute } from 'next';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  WEB APP MANIFEST — «Додати на головний екран»
 *
 *  Це файл, який перетворює сайт на щось, що на телефоні виглядає як
 *  застосунок: іконка на робочому столі, свій сплеш-екран, запуск без
 *  адресного рядка браузера.
 *
 *  Для цього проєкту це не прикраса, а частина сценарію: тато відкриває
 *  іконку біля холодильника, а не шукає вкладку в Safari.
 *
 *  Next віддає цей файл як /manifest.webmanifest автоматично — саме тому
 *  він у app/, а не в public/. Плюс: типізований, і `display` не можна
 *  написати з друкарською помилкою.
 *
 *  ── ЩО ТУТ ВАЖЛИВО ───────────────────────────────────────────────────────
 *  display: 'standalone' — без адресного рядка, як нативний застосунок.
 *  purpose: 'maskable'   — Android обріже іконку під форму свого лаунчера
 *                          (коло, сквіркл). Без maskable-версії система
 *                          сама вирізає квадрат і часто зрізає найважливіше.
 *  start_url: '/'        — куди веде іконка.
 *  theme_color           — колір системної панелі поверх застосунку.
 *
 *  ⚠️ Установка з домашнього екрана вимагає HTTPS (на localhost — виняток
 *  для розробки). Тому на проді це працює, а «просто по IP» — ні.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Домівка — що вдома і де воно лежить',
    short_name: 'Домівка',
    description:
      'Домашній інвентар: речі, продукти, місця зберігання, список покупок. Українською та англійською.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0F1611',
    theme_color: '#0F1611',
    orientation: 'portrait',
    lang: 'uk',
    categories: ['productivity', 'lifestyle', 'utilities'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Ярлики при довгому натисканні на іконку — як у нативних застосунків.
    shortcuts: [
      { name: 'Пошук', short_name: 'Пошук', url: '/search', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      { name: 'Список покупок', short_name: 'Покупки', url: '/shopping-list', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      { name: 'Додати річ', short_name: 'Додати', url: '/items/new', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
