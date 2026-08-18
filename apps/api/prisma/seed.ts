/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  СІД — демо-дані, щоб застосунок не зустрічав порожнім екраном.
 *
 *  Запуск:  npm run seed        (з кореня проєкту)
 *
 *  Сід ІДЕМПОТЕНТНИЙ: можна ганяти скільки завгодно разів, дублів не буде.
 *  Це не примха — сід, який падає з 23505 при другому запуску, дратує щодня.
 *  Прийом той самий, що і в застосунку: upsert по унікальному ключу.
 *
 *  ДАНІ ДЛЯ ВХОДУ:
 *     пошта:  lora@domivka.local
 *     пароль: domivka123
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { PrismaClient, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const DEMO_EMAIL = 'lora@domivka.local';
const DEMO_PASSWORD = 'domivka123';

async function main(): Promise<void> {
  console.log('🌱 Наповнюю базу демо-даними…');

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: {},
    create: { email: DEMO_EMAIL, passwordHash, name: 'Лора', locale: 'uk' },
  });

  // Партнер — щоб було на кому перевіряти спільний доступ і гонки.
  const partner = await prisma.user.upsert({
    where: { email: 'partner@domivka.local' },
    update: {},
    create: {
      email: 'partner@domivka.local',
      passwordHash,
      name: 'Партнер',
      locale: 'uk',
    },
  });

  // ── Домівка ───────────────────────────────────────────────────────────────
  let household = await prisma.household.findFirst({
    where: { ownerId: user.id, name: 'Наша квартира' },
  });

  if (!household) {
    household = await prisma.household.create({
      data: { name: 'Наша квартира', ownerId: user.id },
    });
  }

  await prisma.membership.upsert({
    where: { userId_householdId: { userId: user.id, householdId: household.id } },
    update: {},
    create: { userId: user.id, householdId: household.id, role: 'owner' },
  });

  await prisma.membership.upsert({
    where: { userId_householdId: { userId: partner.id, householdId: household.id } },
    update: {},
    create: { userId: partner.id, householdId: household.id, role: 'member' },
  });

  // Друга домівка — «дім батьків». Саме той сценарій-конструктор,
  // заради якого в схемі є Household і Membership.
  let parents = await prisma.household.findFirst({
    where: { ownerId: user.id, name: 'Дім батьків' },
  });
  if (!parents) {
    parents = await prisma.household.create({ data: { name: 'Дім батьків', ownerId: user.id } });
    await prisma.membership.create({
      data: { userId: user.id, householdId: parents.id, role: 'owner' },
    });
    await prisma.shoppingList.create({ data: { householdId: parents.id } });
  }

  // ── Категорії ─────────────────────────────────────────────────────────────
  const categoryData = [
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
  ];

  const categories = new Map<string, string>();
  for (const [index, category] of categoryData.entries()) {
    const created = await prisma.category.upsert({
      where: { householdId_slug: { householdId: household.id, slug: category.slug } },
      update: {},
      create: { ...category, householdId: household.id, sortOrder: index },
    });
    categories.set(category.slug, created.id);
  }

  // ── Дерево локацій ────────────────────────────────────────────────────────
  // Саме той сценарій із твого опису:
  //   Кухня → тумбочка права нижня → біла коробка → (у ній скотч)
  const locations = new Map<string, string>();

  async function upsertLocation(
    key: string,
    name: string,
    kind: string,
    parentKey: string | null,
    icon?: string,
  ): Promise<void> {
    const parentId = parentKey ? locations.get(parentKey)! : null;

    const existing = await prisma.location.findFirst({
      where: { householdId: household!.id, name, parentId },
    });

    const location =
      existing ??
      (await prisma.location.create({
        data: { householdId: household!.id, name, kind, parentId, icon: icon ?? null },
      }));

    locations.set(key, location.id);
  }

  await upsertLocation('kitchen', 'Кухня', 'room', null, '🍳');
  await upsertLocation('fridge', 'Холодильник', 'furniture', 'kitchen', '🧊');
  await upsertLocation('freezer', 'Морозилка', 'container', 'fridge', '❄️');
  await upsertLocation('fridge-door', 'Дверцята холодильника', 'container', 'fridge', '🚪');
  await upsertLocation('nightstand-right', 'Тумбочка права нижня', 'furniture', 'kitchen', '🗄️');
  await upsertLocation('white-box', 'Біла коробка', 'container', 'nightstand-right', '📦');
  await upsertLocation('upper-cabinet', 'Верхня шафка', 'furniture', 'kitchen', '🚪');
  await upsertLocation('pantry', 'Комора', 'room', null, '🚪');
  await upsertLocation('pantry-shelf-2', 'Полиця 2', 'container', 'pantry', '📚');
  await upsertLocation('bedroom', 'Спальня', 'room', null, '🛏️');
  await upsertLocation('wardrobe', 'Шафа', 'furniture', 'bedroom', '👕');
  await upsertLocation('socks-drawer', 'Верхня шухляда (шкарпетки)', 'container', 'wardrobe', '🧦');
  await upsertLocation('bathroom', 'Ванна', 'room', null, '🛁');
  await upsertLocation('under-sink', 'Під раковиною', 'container', 'bathroom', '🧴');

  // ── Речі ──────────────────────────────────────────────────────────────────
  const items: Array<{
    name: string;
    category: string;
    location: string;
    quantity: number;
    unit: string;
    minQuantity?: number;
    notes?: string;
    description?: string;
  }> = [
    // головний демо-сценарій: пошук «скотч»
    {
      name: 'Скотч',
      category: 'stationery',
      location: 'white-box',
      quantity: 2,
      unit: 'шт',
      minQuantity: 1,
      description: 'Широкий прозорий, 50 мм',
      notes: 'У білій коробці разом із канцелярією',
    },
    { name: 'Ножиці', category: 'stationery', location: 'white-box', quantity: 1, unit: 'шт' },
    { name: 'Ізолента', category: 'stationery', location: 'white-box', quantity: 3, unit: 'шт' },
    { name: 'Батарейки АА', category: 'other', location: 'white-box', quantity: 4, unit: 'шт', minQuantity: 4 },

    // консервація — сценарій «зайшла в категорію й бачу перелік»
    { name: 'Компот вишневий', category: 'preserves', location: 'pantry-shelf-2', quantity: 1, unit: 'банка', minQuantity: 2 },
    { name: 'Кукурудза консервована', category: 'preserves', location: 'pantry-shelf-2', quantity: 2, unit: 'банка' },
    { name: 'Аджика', category: 'preserves', location: 'pantry-shelf-2', quantity: 1, unit: 'банка' },
    { name: 'Огірки квашені', category: 'preserves', location: 'pantry-shelf-2', quantity: 3, unit: 'банка' },
    { name: 'Томатна паста', category: 'preserves', location: 'upper-cabinet', quantity: 2, unit: 'шт' },

    // холодильник — сценарій «він думає, що кетчупу немає»
    { name: 'Кетчуп', category: 'products', location: 'fridge-door', quantity: 1, unit: 'шт', notes: 'Стоїть у дверцятах, за молоком' },
    { name: 'Молоко', category: 'products', location: 'fridge', quantity: 2, unit: 'л', minQuantity: 1 },
    { name: 'Сир твердий', category: 'products', location: 'fridge', quantity: 0.4, unit: 'кг' },
    { name: 'Вареники з вишнею', category: 'frozen', location: 'freezer', quantity: 1, unit: 'упак' },
    { name: 'Ягоди заморожені', category: 'frozen', location: 'freezer', quantity: 2, unit: 'упак' },

    // крупи
    { name: 'Гречка', category: 'grains', location: 'upper-cabinet', quantity: 1.5, unit: 'кг', minQuantity: 1 },
    { name: 'Рис', category: 'grains', location: 'upper-cabinet', quantity: 0.8, unit: 'кг', minQuantity: 1 },
    { name: 'Макарони', category: 'grains', location: 'upper-cabinet', quantity: 3, unit: 'упак' },

    // побут
    { name: 'Пральний порошок', category: 'household-chemicals', location: 'under-sink', quantity: 1, unit: 'упак', minQuantity: 1 },
    { name: 'Засіб для миття посуду', category: 'household-chemicals', location: 'under-sink', quantity: 2, unit: 'шт' },
    { name: 'Губки для посуду', category: 'household-chemicals', location: 'under-sink', quantity: 5, unit: 'шт', minQuantity: 3 },

    // «його шкарпетки»
    { name: 'Шкарпетки чорні', category: 'clothes', location: 'socks-drawer', quantity: 8, unit: 'пар', notes: 'Верхня шухляда шафи, ліва половина' },
    { name: 'Шкарпетки спортивні', category: 'clothes', location: 'socks-drawer', quantity: 4, unit: 'пар' },

    { name: 'Парацетамол', category: 'medicine', location: 'under-sink', quantity: 1, unit: 'упак', minQuantity: 1 },
    { name: 'Викрутка хрестова', category: 'tools', location: 'nightstand-right', quantity: 1, unit: 'шт' },
  ];

  for (const item of items) {
    const existing = await prisma.item.findFirst({
      where: { householdId: household.id, name: item.name },
    });
    if (existing) continue;

    await prisma.item.create({
      data: {
        householdId: household.id,
        name: item.name,
        description: item.description ?? null,
        notes: item.notes ?? null,
        categoryId: categories.get(item.category) ?? null,
        locationId: locations.get(item.location) ?? null,
        quantity: new Prisma.Decimal(item.quantity),
        unit: item.unit,
        minQuantity: item.minQuantity === undefined ? null : new Prisma.Decimal(item.minQuantity),
      },
    });
  }

  // ── Історія покупок для скотча ────────────────────────────────────────────
  const tape = await prisma.item.findFirst({ where: { householdId: household.id, name: 'Скотч' } });
  if (tape) {
    const purchasesCount = await prisma.purchase.count({ where: { itemId: tape.id } });
    if (purchasesCount === 0) {
      await prisma.purchase.createMany({
        data: [
          {
            itemId: tape.id,
            shopName: 'Епіцентр',
            url: 'https://epicentrk.ua/',
            price: new Prisma.Decimal(62.5),
            currency: 'UAH',
            amount: new Prisma.Decimal(1),
            unit: 'шт',
            purchasedAt: new Date('2026-03-14T10:00:00Z'),
            note: 'Широкий, 50 мм × 60 м',
          },
          {
            itemId: tape.id,
            shopName: 'Rozetka',
            url: 'https://rozetka.com.ua/',
            price: new Prisma.Decimal(110),
            currency: 'UAH',
            amount: new Prisma.Decimal(2),
            unit: 'шт',
            purchasedAt: new Date('2026-06-02T10:00:00Z'),
            note: 'Набір з двох — вигідніше за штуку',
          },
        ],
      });
    }
  }

  // ── Список покупок ────────────────────────────────────────────────────────
  let list = await prisma.shoppingList.findFirst({
    where: { householdId: household.id, isArchived: false },
  });
  if (!list) {
    list = await prisma.shoppingList.create({ data: { householdId: household.id } });
  }

  const rice = await prisma.item.findFirst({ where: { householdId: household.id, name: 'Рис' } });
  if (rice) {
    await prisma.shoppingListItem.upsert({
      where: { listId_itemId: { listId: list.id, itemId: rice.id } },
      update: {},
      create: { listId: list.id, itemId: rice.id, quantity: new Prisma.Decimal(1), unit: 'кг' },
    });
  }

  const existingCustom = await prisma.shoppingListItem.findFirst({
    where: { listId: list.id, customName: 'Лампочка E27' },
  });
  if (!existingCustom) {
    await prisma.shoppingListItem.create({
      data: { listId: list.id, customName: 'Лампочка E27', quantity: new Prisma.Decimal(2), unit: 'шт' },
    });
  }

  console.log('✅ Готово.');
  console.log('');
  console.log('   Вхід:  ' + DEMO_EMAIL);
  console.log('   Пароль: ' + DEMO_PASSWORD);
  console.log('');
  console.log('   Другий акаунт (щоб перевірити спільний доступ і гонки):');
  console.log('   partner@domivka.local / ' + DEMO_PASSWORD);
  console.log('');
}

main()
  .catch((error) => {
    console.error('❌ Сід упав:', error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
