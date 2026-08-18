/**
 * Типи відповідей API.
 *
 * ⚠️ Це РУЧНА копія контракту бекенду, і в цьому її слабкість: змінили
 * відповідь на сервері — тут нічого не зламається до рантайму.
 *
 * Як роблять по-дорослому (варто вміти назвати на співбесіді):
 *  • спільний пакет типів у монорепо (packages/shared), який імпортують обидва;
 *  • генерація з OpenAPI/Swagger — Nest уміє віддавати схему;
 *  • tRPC — типи «протікають» із сервера на клієнт автоматично;
 *  • ті самі Zod-схеми на обох боках і z.infer з них.
 *
 * Тут навмисно лишено простий варіант — щоб було видно, ЩО саме приходить,
 * без магії. Крок «винести у спільний пакет» описано в docs/ROADMAP.md.
 */

export interface UserResponse {
  id: string;
  email: string;
  name: string;
  locale: string;
  households: Array<{ id: string; name: string; role: 'owner' | 'member' }>;
}

export interface ItemSummary {
  id: string;
  name: string;
  description: string | null;
  quantity: number;
  unit: string;
  minQuantity: number | null;
  isLow: boolean;
  /** Ключ у сховищі ('photos/abc.webp'). Потрібен формі редагування. */
  photoPath: string | null;
  photoUrl: string | null;
  /** Мініатюра 400×400 — ~15 КБ замість ~200 КБ. Для списків беремо саме її. */
  photoThumbUrl: string | null;
  notes: string | null;
  version: number;
  category: { id: string; name: string; slug: string; icon: string | null } | null;
  location: { id: string; name: string; kind: string; icon: string | null } | null;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseResponse {
  id: string;
  shopName: string | null;
  url: string | null;
  price: number | null;
  currency: string;
  amount: number | null;
  unit: string | null;
  purchasedAt: string;
  note: string | null;
  pricePerUnit: number | null;
}

export interface ItemDetail extends ItemSummary {
  purchases?: PurchaseResponse[];
  locationPath: Array<{ id: string; name: string; kind: string; icon: string | null }>;
}

export interface ItemsPage {
  items: ItemSummary[];
  nextCursor: string | null;
}

export interface SearchResult {
  id: string;
  name: string;
  description: string | null;
  quantity: number;
  unit: string;
  photoUrl: string | null;
  photoThumbUrl: string | null;
  category: { name: string; icon: string | null } | null;
  location: { id: string; name: string | null; path: string } | null;
}

export interface LocationNode {
  id: string;
  name: string;
  kind: 'room' | 'furniture' | 'container';
  icon: string | null;
  sortOrder: number;
  itemsCount: number;
  children: LocationNode[];
}

export interface LocationContents {
  location: { id: string; name: string; kind: string; icon: string | null };
  path: Array<{ id: string; name: string; kind: string; icon: string | null }>;
  children: Array<{ id: string; name: string; kind: string; icon: string | null; itemsCount: number }>;
  items: ItemSummary[];
}

export interface CategorySummary {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  itemsCount: number;
}

export interface ShoppingList {
  id: string;
  name: string;
  items: Array<{
    id: string;
    itemId: string | null;
    name: string;
    quantity: number;
    unit: string;
    isDone: boolean;
    location: { id: string; name: string } | null;
    category: { name: string; icon: string | null } | null;
  }>;
}

export interface DashboardStats {
  itemsCount: number;
  locationsCount: number;
  lowStock: Array<{ id: string; name: string; quantity: number; unit: string }>;
  recent: ItemSummary[];
}

export interface HouseholdSummary {
  id: string;
  name: string;
  role: 'owner' | 'member';
  counts: { items: number; locations: number; members: number };
}

export interface HouseholdDetail {
  id: string;
  name: string;
  role: 'owner' | 'member';
  members: Array<{ id: string; name: string; email: string; role: 'owner' | 'member' }>;
  counts: { items: number; locations: number; categories: number };
}
