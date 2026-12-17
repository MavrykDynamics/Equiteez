# Газ станція: план перенесення в MAV-4143

Гілка-джерело: `origin/MAV-4091-gas-station-v2` (`bcd81542`). Цільова гілка: `MAV-4143-gas-station-with-dynamic-wallet` (`c829a50d`). Дата: 2026-12-17.

Гілку **не мерджимо**. Нові файли беремо з неї точково (`git checkout <ref> -- <шлях>`), а зміни у спільних файлах пишемо руками поверх нашого коду.

## 1. Що отримаємо

Купівля, продаж, скасування і refund ордерів на вторинному ринку без MVRK, для Mavryk Wallet і email-гаманця (Dynamic):

1. Користувач підписує permit, а не транзакцію.
2. Застосунок надсилає permit у RWA API: `POST /wallets/{wallet}/relay/operations`.
3. Бекенд передає його Gas Station, яка платить газ.
4. Застосунок стежить за операцією до `confirmed`, `failed` або `rejected`.

Також додаємо **Gas Credits**: баланс, поповнення з USDT і поповнення в історії. Один Credit оплачує одне розміщення ордера, коли бекенд вмикає комісію.

Перша угода з токеном потребує двох підписів: постійний дозвіл (operator) для orderbook, потім сам ордер. Далі один підпис.

**Не входить у цей етап:**

| Що | Чому |
| --- | --- |
| Withdraw, primary purchase, bridge | Relay їх не підтримує. Вони й далі платять газ у MVRK |
| Refund All | Окрема фіча, газ станції не потрібна |
| Skeletons, `portfolio.profile`, старий `WalletDropdown`, редизайн Order Summary | Або вже є в нас, або замінено новим UI |

## 2. Що перевірено

| Перевірка | Результат |
| --- | --- |
| `GET /relay/config`, test і prod | `enabled: true`, `fee.enabled: false`, 8 orderbook. Для USDT зареєстровано лише `permitUpdateOperators`, без `permitTransfer` |
| `GET /app/config` | test: `["gasless","mvrk"]`, за замовчуванням `gasless`. **prod: лише `["mvrk"]`** |
| Ендпоінти relay і `payment-preference` | Існують на обох бекендах (без токена 401, неіснуючий шлях дає 404) |
| Пробне перенесення ядра в тимчасову копію | 4 нові помилки TypeScript, усі у двох провайдерах. Тести: 392 з 403 пройшли. 11 падінь в одному файлі, бо він рендерить старий `ConnectWallet` |
| Хеші токенів (USDT і всі RWA) | Збігаються із зашитими у v2 |
| **Хеші orderbook** | **Не збігаються в усіх 8** |
| Симуляція permit на живих контрактах (`run_code`, нічого не відправлено) | Підпис прийнято для buy, sell, cancel, refund і дозволу operator. Тестовий гаманець без KYC далі зупиняється на `ERROR_MEMBER_KYC_RECORD_NOT_FOUND`. З чужим counter відповідь `ERROR_PERMIT_MISSIGNED`, як і має бути |

Не перевірено: розміщення реального ордера через relay, підпис permit через Dynamic і Mavryk Wallet.

## 3. Що у v2 треба виправити при перенесенні

### 3.1. Блокер: orderbook передеплоїли

`permitGeneration.ts` зберігає хеші коду контрактів. Старі хеші orderbook уже не діють, тому v2 без змін відхилить кожну дію з помилкою `Unsupported permit contract generation`.

Схема `permitAndExecute` і всі permit-дії не змінилися. У записі валюти з'явилося поле `isPaused`, змінився і код лямбд. Нові значення, однакові для всіх 8 контрактів:

```
orderbook             d1a1355ffde165eae1fa3483b52144a573f6576f7825c5938c7188a25e381606
lambdaPermitAndExecute e017ba25b23b76938a1b0f3a9a92bfd8599a25dfab977a84ee5303c8e392a321
lambdaPlaceSellOrder   0c0e3f20182af286b4288556c7c131a7c383257f8e6df640eee1f8ed97333970
```

Рішення: зберігати **список поколінь** (`{ script, permitLambda, sellLambda }`), а не одне. Старе залишається, бо на ньому стоять тестові фікстури. Наступне можна додати до деплою контрактів. Хеші беремо з одного покоління, не змішуємо. Також додати перевірку `currency.isPaused`.

### 3.2. Підпис прив'язаний до Beacon

`permit.ts` викликає `getActiveAccount` і `requestSignPayload`. Email-гаманець так не працює. Натомість використовуємо наш `signAuthPayload(packedHex)`: він уже підписує PACK-байти (`05…`) обома гаманцями й відкидає підпис, якщо гаманець змінився. `DynamicMavrykSigner` не чіпаємо: він навмисно підписує лише операції `03`.

### 3.3. Orderbook може заблокуватися назавжди

Якщо `POST` не дав відповіді або 4 рази повернув 503, запис лишається у стані `blocked` чи `unknown`. Автоматичного виходу з нього немає (`relayLifecycle.ts`, `post()` і `resolveTopUps()`), а екран відновлення з v2 прибрали. У цьому браузері користувач більше не зможе торгувати на цьому orderbook, навіть за MVRK.

Рішення: зберігати `deadline` permit у записі та розширити звірку на звичайні операції:

- у повній історії є рівно одна операція з тим самим intent, створена не раніше за спробу → стежимо за нею;
- немає жодної і `deadline` + 2 хв минув → закриваємо спробу: permit уже не може виконатися;
- кілька збігів → лишаємо блокування;
- бекенд сам відмовив на кожну спробу, повторів більше не буде і в історії операції немає → закриваємо одразу, не чекаючи deadline. Відповіді шлюзу (502, 504, HTML-сторінка помилки) відмовою не вважаємо.

Поряд виправлено ще три речі:

- `401` під час відправлення: наступне читання оновлює сесію, і той самий permit надсилається ще раз;
- підписаний ордер повторюється автоматично лише протягом 60 секунд після кліку, а не коли користувач повернеться через кілька хвилин;
- ще не завершене поповнення з історії тепер звіряється з нашою спробою до того, як позначається «чужим».

### 3.4. Що залишаємо своє

| v2 | Беремо наше |
| --- | --- |
| `directOrderFee`, `useDirectOrderFee` | `nativeBudget` та оцінка комісії у формі |
| `sendDirectOrder`: завжди додає і знімає operator | `withOperatorGrant`: не чіпає наявний дозвіл. **Версія v2 знімала б постійний дозвіл, потрібний газ станції** |
| `relay.scope.ts` і зміни в `AuthProvider` | `identity.epoch`: змінюється при connect, sign out і зміні акаунта |
| Запит `chainId` у `GasPaymentProvider` | `identity.chainId` |
| `@stablelib/blake2b` | `blake2b256` з `~/lib/mavryk/keys` |

## 4. Файли

### 4.1. Переносимо з тестами

| Шлях | Зміни |
| --- | --- |
| `app/lib/apis/rwa/relay/` | без змін |
| `app/lib/apis/rwa/paymentPreference/` | метод `"credits"` → `"gasless"`, щоб збігався з нашим `PaymentMode` |
| `app/lib/relay/` (крім `relay.scope.ts`) | `relay.storage`: поле `deadline`. `relayFailure`: посилання на Portfolio → Wallet замість Profile settings |
| `app/contracts/permit.ts` | підпис через гаманець-нейтральний інтерфейс (3.2), покоління (3.1) |
| `app/contracts/permitCodec.ts` | наш `blake2b256` |
| `app/contracts/permitGeneration.ts` | список поколінь |
| `app/contracts/orderbookPermit.ts`, `orderbookPayload.ts`, `orderPlanValidation.ts` | без змін |
| `app/lib/utils/chainId.ts` | без змін |
| `app/hooks/useOrderbookExecution.tsx` | перевірки конфлікту з MVRK-операціями (5.4) |
| `app/providers/GasPaymentProvider/` | наш `WalletContext`, `paymentMethods` |
| `app/providers/RelayProvider/` | наш `WalletContext`, звірка (3.3) |
| `docs/fixtures/` (632 КБ) | потрібні тестам. Додати фікстуру нового покоління orderbook |
| `docs/gasless-trading-*.md` | документація API |

Credits (шляхи v2 від `app/layouts/PageLayout/WalletDropdown/`, у нас кладемо в `app/lib/credits/` і `app/templates/AddCreditsModal/`):

| Файл v2 | Зміни |
| --- | --- |
| `CreditsWalletDropdown/credits.utils.ts` | без змін |
| `CreditsWalletDropdown/useCredits.ts` | `identity.epoch` замість `relay.scope` |
| `AddCreditsModal/useAddCredits.ts` | тексти: Portfolio → Wallet |
| `AddCreditsModal/AddCreditsModal.tsx`, `AddCreditsModal.module.css`, `info-message.svg` | **UI повністю з v2, без змін у вигляді** |
| `credits.test.tsx`, `useAddCredits.test.ts` | без тестів старого дропдауна |
| `GasCreditTopUpTableRow.tsx` (історія) | під нашу поточну таблицю |

`CreditsWalletDropdown`, `CreditsBalanceBadge` і SVG `gas-credit-*` не беремо: віджет гаманця у нас інший.

### 4.2. Змінюємо руками

| Файл | Що зробити |
| --- | --- |
| `package.json` | `taquito-michel-codec` і `taquito-michelson-encoder`, обидва `20.1.0` |
| `app/lib/apis/rwa/appConfig/appConfig.ts` | читати `paymentMethods` |
| `app/providers/WalletProvider/capabilities.ts` | матриця для режиму `gasless` |
| `app/providers/WalletProvider/useActionAvailability.ts` | параметр `mode` |
| `WalletCore.client.ts`, `dynamicToolkit.client.ts` | `withCachedChainId` |
| `app/providers/UserProvider/` | `refetchUserBalances` |
| `app/providers/NotificationsProvider/` | подія `RELAY_OPERATION_UPDATED`. Не показувати другий toast для `relay_*` |
| `app/root.tsx` | `GasPaymentProvider` під `UserProvider`, `RelayProvider` під `NotificationsProvider` |
| `app/contracts/orderbook.contract.ts` | винести побудову й валідацію ордера в `orderbookPayload.ts`. `withOperatorGrant` не змінювати |
| `app/lib/organisms/PriceSection/popups/index.tsx` | режим оплати у формі |
| `BuySellScreen.tsx`, `BuySellLimitScreen.tsx`, `FeesCard.tsx` | рядок газу, `mode` для доступності дії |
| `app/hooks/useOpenOrderAction.ts`, `CancelOrderPopup.tsx` | скасування і refund через relay, стан завантаження |
| `app/routes/portfolio.wallet/` | перемикач способу оплати |
| `WalletMenu/DynamicWalletMenu/HomeView.tsx`, `WalletMenu/MavrykWalletMenu.tsx` | блок Gas Credits: баланс і кнопка, що відкриває модалку. Модалку рендеримо поза випадним меню, щоб вона не закривалася разом із ним |
| `app/lib/apis/rwa/orders/` | тип `gas_credit_top_up` у наявному `TransactionHistorySchema` (поряд із `primary_buy`) |
| `TransactionHistoryTab` | рядок поповнення |

## 5. Ключові рішення

### 5.1. Інтерфейс підпису

```ts
export type PermitRuntime = {
  tezos: MavrykToolkit;
  getSigner: () => { address: string; publicKey: string } | null;
  signPacked: (packedHex: string) => Promise<{ publicKey: string; signature: string }>;
  getScope: () => PermitScope; // revision = identity.epoch
  refreshConfig: () => Promise<RelayConfig>;
};
```

`getSigner` читає `getIdentity()`, `signPacked` викликає `signAuthPayload`. `assertScope` звіряє адресу, ключ, epoch, RPC і chain id до й після підпису. Підпис перевіряється локально до `POST`. `getToolkit()` для Mavryk Wallet щоразу створює новий toolkit, тому в провайдері запам'ятовуємо його за `epoch`.

Dynamic не показує вікна підтвердження, тож підтвердженням є кнопка у формі або попапі.

### 5.2. Який режим діє

| Стан | Режим |
| --- | --- |
| `paymentMethods` без `gasless` (зараз prod) або поля немає | `mvrk`, вибір приховано, `payment-preference` не запитуємо |
| `gasless` дозволено | збережений вибір із `payment-preference` |
| Вибір ще не завантажився | кнопка чекає |
| Не завантажився `app/config` | збережений вибір із `payment-preference` |
| Не завантажився вибір | помилка і Retry |

Автоматично з gasless на MVRK **не перемикаємо**. Якщо relay недоступний, показуємо причину й посилання на налаштування.

Окремий env-прапорець не потрібен: фічу вмикає бекенд через `paymentMethods`. Раніше ми вирішили це поле ігнорувати, тепер воно потрібне.

### 5.3. Доступність дій

Для `gasless` обидва гаманці отримують buy, sell, cancel і refund; усе інше `unavailable`. `DYNAMIC_DIRECT_ENABLED` на gasless не впливає, бо стосується лише MVRK-операцій.

### 5.4. Gasless і MVRK не дублюють одне одного

Це різні механізми захисту від повтору, тому обидві версії одного ордера можуть виконатися. Перевірки в `useOrderbookExecution`:

- **перед MVRK:** немає незавершеного relay-запису для orderbook або токена (`assertNoStoredRelayLock`). Мережевого запиту немає, тож збій relay не заважає торгувати за MVRK;
- **перед gasless:** у `attemptStore` немає незавершеної дії `orderbook.*` цього акаунта;
- **дві вкладки:** перевірка перед gasless повторюється після підпису, просто перед відправленням. Два однакові permit мають один counter, тож виконатися може лише один.

### 5.5. Credits і вимкнена комісія

Стан визначає `/relay/config`, а не код фронтенду. Коли бекенд увімкне комісію, Credits з'являться без нашого релізу.

| Відповідь бекенду | Що робимо |
| --- | --- |
| `fee.enabled: false` (зараз) | Газ безкоштовний. Баланс не запитуємо, у блоці віджета `Gas sponsored`. Кнопка є, модалка показує свій стан «Top Up unavailable» з v2 |
| `fee.enabled: true` | Баланс, ціна ордера, попередження про низький і нульовий баланс, Add Credits |
| Комісія увімкнена, але `permitTransfer` немає для USDT | Баланс видно, Add Credits недоступна з поясненням |
| Помилка або 503 | «Недоступно». Не показуємо ні нуль, ні «безкоштовно» |

Правила поповнення:

- ціну, межі й токен беремо з конфігу, а не з коду. Перед підписом перечитуємо: якщо ціна змінилася, просимо переглянути суму ще раз;
- `POST` поповнення не має ключа ідемпотентності, тому **ніколи не повторюємо його автоматично**. Після втраченої відповіді шукаємо операцію в історії;
- баланс збільшуємо лише після `confirmed` і нового читання з бекенду;
- скасування, refund і дозвіл operator за тарифом безкоштовні, тому нульовий баланс їх не блокує.

Email-гаманець не показує власного підтвердження, тож модалка має чітко показати точну суму USDT і те, що Credits не виводяться.

## 6. Мінімальний UI

Модалка Add Credits береться з v2 повністю. Решта — лише наявні компоненти, без нових `R*`.

| Місце | Що показуємо |
| --- | --- |
| Віджет гаманця в хедері (email і Mavryk Wallet) | Блок Gas Credits: баланс і кнопка Add Credits, яка відкриває модалку. У режимі MVRK блок приховано |
| Portfolio → Wallet | Перемикач способу оплати: `Gas Credits` / `MVRK`, зберігається одразу. Помилка текстом під ним |
| Модалка Add Credits (UI з v2) | 5 / 20 / 50 Credits або своя сума, баланс USDT, точна сума списання, Cancel / Add Credits |
| Activity → Transaction History | Рядок Top Up: сума, hash, статус |
| Форма Buy/Sell, gasless | Рядок `Gas Fee`: `Sponsored`, коли комісії немає, або `1 Gas Credit`. При нестачі — попередження з Add Credits. Без оцінки MVRK і перевірки балансу MVRK |
| Форма Buy/Sell, MVRK | Як зараз |
| Кнопка | Наявні стани Pending і Confirming |
| Помилка relay | Наявний блок валідації + посилання на Portfolio → Wallet |
| Попап Cancel/Refund | Кнопка з loader, попап закривається після результату |
| Результат | Наявні toasts |

Orderbook Fee для gasless у підсумок не додаємо, доки бекенд не підтвердить, хто її платить.

Обмеження, яке треба показати біля вибору: withdraw і primary purchase потребують MVRK навіть у режимі Gas Credits.

## 7. Кроки

Кожен крок — окремий коміт. Після кожного: `npm run typecheck`, тести, `npm run lint`. У typecheck уже є старі помилки, нових бути не повинно.

1. ✅ **API і чиста логіка.** Залежності, `relay`, `paymentPreference`, `lib/relay`, `chainId`, фікстури, `paymentMethods`. Поведінка застосунку не змінюється.
2. ✅ **Permit.** `orderbookPayload`, `permitCodec`, `permitGeneration` з новим поколінням, `permit` із новим інтерфейсом підпису, `orderbookPermit`, `orderPlanValidation`. Тести: підпис Dynamic і Beacon, зміна гаманця під час підпису, невідоме покоління, `isPaused`.
3. ✅ **Провайдери.** `GasPaymentProvider`, `RelayProvider`, звірка завислих спроб, сповіщення, `refetchUserBalances`, `root.tsx`. Тести: prod-конфіг дає лише MVRK без запиту preference; 4 × 503 розблоковується після deadline; операцію знайдено в історії.
4. ✅ **Вибір оплати** в Portfolio → Wallet. Тести: збереження, конфлікт версій, прихований вибір.
5. ✅ **Buy/Sell.** `capabilities`, `useOrderbookExecution`, форма, рядок газу. Тести: gasless не оцінює MVRK і не викликає `orderbookBuy`; MVRK працює як раніше; блокування в обидва боки.
6. ✅ **Cancel/Refund.** `useOpenOrderAction`, попап. Тести для обох режимів.
7. ✅ **Credits: баланс і поповнення.** `credits.utils`, `useCredits`, `useAddCredits`, модалка з v2, блок у віджеті гаманця, попередження у формі. Тести на фікстурі з `fee.enabled: true`: ціна змінилася, недостатньо USDT, втрачена відповідь без повторного `POST`, усі стани з 5.5.
8. ✅ **Credits: історія.** Тип `gas_credit_top_up` і рядок у Transaction History.
9. **Жива перевірка на test** (розділ 8), потім оновити `docs/dynamic-wallet-readiness.md`.

Кроки 1–3 можна мерджити окремо: без UI вони нічого не відправляють.

## 8. Жива перевірка на test

Для email-гаманця і Mavryk Wallet, по можливості з 0 MVRK:

1. Перша купівля: два підписи, ордер з'явився, MVRK не списано.
2. Друга купівля: один підпис. Market і limit.
3. Продаж, скасування, refund.
4. Перезавантаження під час `pending`: статус відновлюється, дубля немає.
5. Відхилення підпису (Mavryk Wallet) і sign out під час підпису: нічого не надіслано.
6. Перехід на MVRK: ордер проходить, постійний operator лишається, повернення на gasless не просить новий дозвіл.
7. Дві вкладки одночасно: одна операція.
8. Акаунт без KYC: зрозуміла відмова.
9. Prod-конфіг (`["mvrk"]`): вибору немає, усе як до змін.

Credits перевіряємо, коли бекенд увімкне комісію на test:

10. Поповнення на 5 Credits: один підпис, USDT списано рівно на показану суму, баланс оновився, рядок з'явився в історії.
11. Розміщення ордера списує 1 Credit. Скасування нічого не списує.
12. Нульовий баланс: ордер заблоковано з пропозицією Add Credits, скасування працює.
13. Перезавантаження під час поповнення: другого списання немає.

## 9. Питання до бекенду і контрактів

Роботу не блокують, крім перших двох: вони потрібні до кроку 9.

1. Чи хеші в 3.1 — фінальне покоління orderbook? Чи можна попереджати нас перед наступним деплоєм? Інакше gasless зупиниться знову.
2. Чи можна ввімкнути на test `fee` і зареєструвати `permitTransfer` для USDT? Без цього Credits перевіримо лише тестами, не наживо.
3. Коли prod поверне `gasless` у `paymentMethods`, і чи буде там комісія одразу?
4. Хто платить Orderbook Fee для gasless-ордера?
