import type { MetadataRoute } from 'next';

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
    shortcuts: [
      { name: 'Пошук', short_name: 'Пошук', url: '/search', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      { name: 'Список покупок', short_name: 'Покупки', url: '/shopping-list', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      { name: 'Додати річ', short_name: 'Додати', url: '/items/new', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
