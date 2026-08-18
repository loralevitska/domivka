/**
 * Дефолтне наповнення нової домівки.
 *
 * Порожній екран — найгірший перший досвід у застосунку: людина не розуміє,
 * що робити далі. Тому нова домівка одразу має кімнати й категорії,
 * які можна перейменувати або видалити.
 */

export const DEFAULT_CATEGORIES = [
  { name: 'Продукти', slug: 'products', icon: '🥫' },
  { name: 'Консервація', slug: 'preserves', icon: '🍅' },
  { name: 'Крупи та бакалія', slug: 'grains', icon: '🌾' },
  { name: 'Заморозка', slug: 'frozen', icon: '🧊' },
  { name: 'Посуд', slug: 'dishes', icon: '🍽️' },
  { name: 'Побутова хімія', slug: 'household-chemicals', icon: '🧴' },
  { name: 'Інструменти', slug: 'tools', icon: '🔧' },
  { name: 'Канцелярія', slug: 'stationery', icon: '✂️' },
  { name: 'Ліки', slug: 'medicine', icon: '💊' },
  { name: 'Одяг', slug: 'clothes', icon: '🧦' },
  { name: 'Документи', slug: 'documents', icon: '📄' },
  { name: 'Інше', slug: 'other', icon: '📦' },
] as const;

export const DEFAULT_LOCATIONS = [
  { name: 'Кухня', icon: '🍳' },
  { name: 'Вітальня', icon: '🛋️' },
  { name: 'Спальня', icon: '🛏️' },
  { name: 'Ванна', icon: '🛁' },
  { name: 'Комора', icon: '🚪' },
  { name: 'Балкон', icon: '🪴' },
] as const;
