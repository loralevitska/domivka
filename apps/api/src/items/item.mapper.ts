import type { Category, Item, Location, Prisma, Purchase } from '@prisma/client';
import { publicUrl } from '../storage/storage.service';

type ItemWithRelations = Item & {
  category?: (Category & { parent: Category | null }) | null;
  location?: Location | null;
  purchases?: Purchase[];
};

const toNumber = (value: Prisma.Decimal | null): number | null =>
  value === null ? null : Number(value);

export function mapPurchase(purchase: Purchase) {
  return {
    id: purchase.id,
    shopName: purchase.shopName,
    url: purchase.url,
    price: toNumber(purchase.price),
    currency: purchase.currency,
    amount: toNumber(purchase.amount),
    unit: purchase.unit,
    purchasedAt: purchase.purchasedAt.toISOString(),
    note: purchase.note,
    pricePerUnit:
      purchase.price !== null && purchase.amount !== null && Number(purchase.amount) > 0
        ? Number((Number(purchase.price) / Number(purchase.amount)).toFixed(2))
        : null,
  };
}

export function mapPhoto(photoPath: string | null) {
  return {
    photoPath,
    photoUrl: publicUrl(photoPath),
    photoThumbUrl: photoPath ? publicUrl(photoPath.replace(/\.webp$/, '_thumb.webp')) : null,
  };
}

export function mapItem(item: ItemWithRelations) {
  const quantity = Number(item.quantity);
  const minQuantity = toNumber(item.minQuantity);

  return {
    id: item.id,
    name: item.name,
    description: item.description,
    quantity,
    unit: item.unit,
    minQuantity,
    isLow: minQuantity !== null && quantity <= minQuantity,
    ...mapPhoto(item.photoPath),
    notes: item.notes,
    version: item.version,
    category: item.category
      ? {
          id: item.category.id,
          name: item.category.name,
          slug: item.category.slug,
          icon: item.category.icon,
          parent: item.category.parent
            ? { id: item.category.parent.id, name: item.category.parent.name }
            : null,
        }
      : null,
    location: item.location
      ? { id: item.location.id, name: item.location.name, kind: item.location.kind, icon: item.location.icon }
      : null,
    purchases: item.purchases?.map(mapPurchase) ?? undefined,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export type ItemResponse = ReturnType<typeof mapItem>;
