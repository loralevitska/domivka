# 📤 Як залити проєкт на GitHub

Покроково, з поясненням кожної команди. Робиться один раз, далі — тільки `add / commit / push`.

---

## 0. Перевір, що git узагалі є

```bash
git --version
```

Немає → `xcode-select --install` (на macOS це найпростіший шлях).

Перший раз на цьому компʼютері треба представитись:

```bash
git config --global user.name "Лора"
git config --global user.email "твоя@пошта"
```

> Ця пошта потрапить у кожен коміт і буде видна публічно. Якщо не хочеш світити основну — GitHub дає технічну адресу виду `12345+username@users.noreply.github.com` у **Settings → Emails → Keep my email addresses private**.

---

## 1. ⚠️ Спочатку перевір, що не полетять секрети

**Це найважливіший крок у всій інструкції.** Файл, який потрапив у git один раз, лишається в історії назавжди — навіть якщо ти його потім видалиш.

```bash
cd ~/Documents/projects/domivka
git init
git status
```

У списку **не має бути**:

- `apps/api/.env` — там `JWT_SECRET` і рядок підключення до бази
- `apps/web/.env.local`
- `node_modules/`
- `apps/api/uploads/*` — фото речей
- `.next/`, `dist/`

Якщо щось із цього видно — значить, `.gitignore` не підхопився. Перевір, що файл `.gitignore` лежить у корені `domivka/`, і повтори `git status`.

Швидка перевірка на всяк випадок:

```bash
git status --porcelain | grep -E "\.env|node_modules" || echo "✅ секретів у списку немає"
```

---

## 2. Перший коміт

```bash
git add .
git commit -m "Домівка: трекер речей у домі (Next.js + NestJS + Postgres)"
```

`git add .` додає все, крім того, що в `.gitignore`.
`git commit -m "…"` фіксує знімок із підписом.

Подивитись, що саме закомітилось:

```bash
git log --stat -1 | head -40
```

---

## 3. Створити репозиторій на GitHub

### Варіант А — через сайт (простіше)

1. https://github.com/new
2. **Repository name**: `domivka`
3. **Description**: `Трекер речей у домі. Навчальний проєкт: Next.js + NestJS + PostgreSQL`
4. **Public** або **Private** — обирай сама (див. розділ «Публічний чи приватний» нижче)
5. ⚠️ **НЕ став галочки** «Add a README», «Add .gitignore», «Choose a license» — вони створять коміт на GitHub, і твій push відхилиться з `rejected — fetch first`
6. **Create repository**

Далі GitHub покаже блок «…or push an existing repository». Виконай його команди:

```bash
git remote add origin https://github.com/ТВІЙ_ЛОГІН/domivka.git
git branch -M main
git push -u origin main
```

### Варіант Б — через `gh` (якщо стоїть GitHub CLI)

```bash
brew install gh          # якщо ще немає
gh auth login            # один раз: GitHub.com → HTTPS → браузер
gh repo create domivka --private --source=. --remote=origin --push
```

Одна команда замість трьох, і не питатиме пароль.

---

## 4. Автентифікація при `git push`

GitHub **не приймає пароль від акаунта** з 2021 року. Варіанти:

| Спосіб | Коли обрати |
|---|---|
| **GitHub CLI** (`gh auth login`) | найпростіше, все налаштує саме |
| **Personal Access Token** | якщо не ставиш `gh` |
| **SSH-ключ** | якщо часто працюєш з git |

### Personal Access Token, якщо `gh` немає

1. https://github.com/settings/tokens → **Generate new token (classic)**
2. Note: `domivka-mac`, Expiration: 90 днів, scope: **repo**
3. Скопіюй токен — його показують **один раз**
4. При `git push` встав його **замість пароля** (логін — твій нікнейм)

Щоб не вводити щоразу:

```bash
git config --global credential.helper osxkeychain
```

Токен збережеться в системному брелоку.

### SSH-ключ

```bash
ssh-keygen -t ed25519 -C "твоя@пошта"     # Enter, Enter, Enter
pbcopy < ~/.ssh/id_ed25519.pub            # ключ у буфері
```

Встав його в https://github.com/settings/keys → **New SSH key**. Потім:

```bash
git remote set-url origin git@github.com:ТВІЙ_ЛОГІН/domivka.git
ssh -T git@github.com     # має відповісти "Hi ЛОГІН!"
git push -u origin main
```

---

## 5. Щоденна робота

```bash
git status                     # що змінилось
git diff                       # що саме змінилось усередині файлів
git add .                      # взяти все
git add apps/api/src/items/    # або точково
git commit -m "Додала фільтр за категорією"
git push
```

**Про повідомлення комітів.** Пиши, ЩО змінилось з точки зору продукту, а не «fix», «update», «asdf». Через три місяці ти читатимеш цю історію на співбесіді, коли розповідатимеш про проєкт.

Непогана звичка — конвенція, яку використовує більшість команд:

```
feat: пошук по нотатках
fix: не втрачати кількість при швидких кліках
docs: інструкція запуску бази
refactor: винести мапер речей в окремий файл
```

---

## 6. Гілки — коли робиш вправи

Щоб можна було спокійно **ламати** код у вправах і повертатись назад:

```bash
git checkout -b lab/lost-update    # нова гілка від поточної
# … ламаєш adjustQuantity, дивишся, як гине консистентність …
git checkout main                  # повернулась — усе ціле
git branch -D lab/lost-update      # гілку можна викинути
```

Це, до речі, готова відповідь на питання «як ти працюєш з гітом»: короткоживучі гілки під задачу, `main` завжди робочий.

---

## 7. Публічний чи приватний?

**Публічний** — плюс:

- посилання можна вкласти в резюме й у відповідь ейчарці;
- код із розгорнутими коментарями показує спосіб мислення, а не тільки результат;
- це той рідкісний пет-проєкт, який видно, що робився не «за туторіалом».

**Публічний** — що перевірити перед тим:

- у коді немає реальних паролів і токенів (у нас лише демо-дані — `domivka123`, і це нормально);
- в `apps/api/uploads/` немає особистих фото — вони в `.gitignore`, але переглянь `git status` ще раз;
- у демо-даних немає нічого, що не хочеться показувати.

**Приватний** — якщо просто хочеться зберігати код і не думати про це. Зробити публічним можна будь-коли: **Settings → General → Danger Zone → Change visibility**.

---

## 8. Якщо щось пішло не так

| Помилка | Що це означає й що робити |
|---|---|
| `remote origin already exists` | Remote уже додано: `git remote set-url origin <нова-адреса>` |
| `failed to push some refs` / `fetch first` | На GitHub є коміт, якого немає локально (створився README при створенні репо). `git pull --rebase origin main`, потім `git push` |
| `Authentication failed` | Пароль замість токена. Дивись розділ 4 |
| `src refspec main does not match any` | Немає жодного коміту. Спочатку `git add . && git commit -m "…"` |
| Випадково закомітила `.env` | Дивись нижче — це окремий випадок |
| `Updates were rejected because the tip of your current branch is behind` | Так само `git pull --rebase origin main` |

### Якщо `.env` таки потрапив у коміт

Якщо **ще не пушила**:

```bash
git rm --cached apps/api/.env
git commit --amend -m "Домівка: перший коміт"
```

Якщо **вже запушила** — вважай, що `JWT_SECRET` скомпрометовано:

1. **Зміни секрет** у `.env` на новий:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Прибери файл з подальшої історії:
   ```bash
   git rm --cached apps/api/.env
   git commit -m "chore: прибрати .env з репозиторію"
   git push
   ```
3. Памʼятай: у **старих комітах** він лишився. Для навчального проєкту з локальним секретом цього достатньо; у робочому — чистять історію через `git filter-repo` і **обовʼязково** ротують усі ключі.

> 💡 Це, до речі, готова відповідь на питання про безпеку на співбесіді: «секрет, який потрапив у git, вважається скомпрометованим — його не видаляють, його **ротують**».

---

## 9. Дрібниця, яка добре виглядає

Додай у налаштуваннях репозиторію (кнопка ⚙️ біля «About»):

- **Description**: `Трекер речей у домі: що є і де лежить. Next.js 15 + NestJS 11 + PostgreSQL`
- **Topics**: `nextjs`, `nestjs`, `typescript`, `postgresql`, `prisma`, `react-query`, `learning-project`

GitHub покаже README на головній сторінці репозиторію — а він у нас із інструкцією запуску, скриншотом структури й чесним списком «що зроблено по-дорослому, а що спрощено». Саме такий README відрізняє проєкт, який хочеться відкрити, від чергової папки з кодом.
