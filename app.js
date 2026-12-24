'use strict';

const $ = (id) => document.getElementById(id);

// ---------- Данные ----------

const CATEGORIES = [
  { id: 'food', name: 'Продукты' },
  { id: 'clothes', name: 'Одежда' },
  { id: 'transport', name: 'Транспорт' },
  { id: 'fun', name: 'Развлечения' },
  { id: 'other', name: 'Прочее' },
];

// Под этим именем данные лежат в памяти браузера (localStorage).
const STORAGE_KEY = 'budget-data';

const isAmount = (n) => Number.isSafeInteger(n) && n >= 0;

const isExpense = (e) => Boolean(e) && typeof e.id === 'string' && isAmount(e.amount) && e.amount > 0
  && CATEGORIES.some((c) => c.id === e.category)
  && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && typeof e.note === 'string';

const isDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text);
const isDay = (n) => Number.isInteger(n) && n >= 1 && n <= 31;

const isDebt = (d) => Boolean(d) && typeof d.id === 'string' && typeof d.name === 'string'
  && isAmount(d.payment) && d.payment > 0 && isAmount(d.balance) && isDay(d.day)
  && /^\d{4}-(0[1-9]|1[0-2])$/.test(d.since);

const isPayment = (x) => Boolean(x) && typeof x.id === 'string' && typeof x.debtId === 'string'
  && typeof x.name === 'string' && isAmount(x.amount) && isAmount(x.reduced)
  && isDate(x.date) && /^\d{4}-\d{2}$/.test(x.month);

// Берёт только правильные значения, чтобы испорченные данные не сломали приложение.
function cleanData(source) {
  const saved = source || {};
  const data = { total: 0, startDay: 29, limits: {}, expenses: [], debts: [], payments: [] };
  if (isAmount(saved.total)) data.total = saved.total;
  if (isDay(saved.startDay)) data.startDay = saved.startDay;
  CATEGORIES.forEach((c) => {
    const limit = saved.limits && saved.limits[c.id];
    data.limits[c.id] = isAmount(limit) ? limit : 0;
  });
  if (Array.isArray(saved.expenses)) data.expenses = saved.expenses.filter(isExpense);
  if (Array.isArray(saved.debts)) data.debts = saved.debts.filter(isDebt);
  if (Array.isArray(saved.payments)) data.payments = saved.payments.filter(isPayment);
  return data;
}

function loadData() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    return cleanData(JSON.parse(raw));
  } catch (e) {
    // Нечитаемые данные откладываем в сторону, чтобы новая запись их не стёрла.
    try { if (raw) localStorage.setItem(`${STORAGE_KEY}-broken`, raw); } catch (err) { /* память недоступна */ }
    $('storage-error').textContent = 'Не удалось прочитать сохранённые данные. Возможно, в браузере включён частный доступ.';
    $('storage-error').hidden = false;
    return cleanData(null);
  }
}

let data = loadData();

// Записывает данные в память телефона. Если не вышло, вернёт false и ничего не изменит.
function saveData(updated) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch (e) {
    return false;
  }
  data = updated;
  return true;
}

const SAVE_ERROR = 'Не удалось сохранить. Проверьте, что в Safari выключен частный доступ.';

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// 13 и больше цифр подряд похожи на номер карты: такое не сохраняем.
const looksLikeCard = (text) => /\d(?:[\s-]?\d){12,}/.test(text);

// ---------- Деньги ----------

// 400000 превращает в «400 000». Пробел неразрывный, чтобы число не переносилось.
const formatNumber = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00A0');
const formatMoney = (n) => `${n < 0 ? '−' : ''}${formatNumber(Math.abs(n))}\u00A0₸`;

// «400 000» превращает в 400000. Пустое поле — это 0. Если написано не число, вернёт null.
function parseMoney(text) {
  const clean = text.replace(/[\s₸]/g, '');
  if (clean === '') return 0;
  return /^\d{1,12}$/.test(clean) ? Number(clean) : null;
}

const sumLimits = (limits) => CATEGORIES.reduce((sum, c) => sum + limits[c.id], 0);

function freeText(total, limits) {
  const free = total - sumLimits(limits);
  return free < 0
    ? `Лимиты больше суммы на месяц на ${formatMoney(-free)}.`
    : `Вне лимитов остаётся ${formatMoney(free)}: на платежи и запас.`;
}

// ---------- Месяц ----------

// Дата начала месяца. Если такого числа нет (например, 29 февраля),
// берём последний день этого месяца.
function periodStart(year, month) {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(data.startDay, lastDay));
}

// Находит текущий месяц бюджета: начало, конец и сколько дней осталось.
function getPeriod(now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let start = periodStart(today.getFullYear(), today.getMonth());
  if (today < start) start = periodStart(today.getFullYear(), today.getMonth() - 1);
  const next = periodStart(start.getFullYear(), start.getMonth() + 1);
  const end = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1);
  // Сегодняшний день тоже считаем: деньги нужны и на него.
  const daysLeft = Math.round((next - today) / 86400000);
  return { start, end, next, daysLeft };
}

// Правильное слово: 1 день, 2 дня, 5 дней.
function daysWord(n) {
  if (n % 100 >= 11 && n % 100 <= 14) return 'дней';
  if (n % 10 === 1) return 'день';
  if (n % 10 >= 2 && n % 10 <= 4) return 'дня';
  return 'дней';
}

function formatDate(date) {
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

// Дату храним текстом «2026-12-24»: такие строки можно сравнивать как даты.
function toISO(date) {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function fromISO(text) {
  const [year, month, day] = text.split('-').map(Number);
  return new Date(year, month - 1, day);
}

// Расходы одного месяца, новые сверху.
function expensesIn(period) {
  const from = toISO(period.start);
  const to = toISO(period.end);
  return data.expenses
    .filter((e) => e.date >= from && e.date <= to)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
}

const sumAmounts = (list) => list.reduce((sum, e) => sum + e.amount, 0);

// Создаёт элемент страницы. Текст вставляется как текст, а не как код.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------- Главный экран ----------

function categoryRow(category, expenses) {
  const limit = data.limits[category.id];
  const spent = sumAmounts(expenses.filter((e) => e.category === category.id));
  const left = limit - spent;
  const item = el('li', 'category');
  const row = el('div', 'row');
  row.append(el('span', '', category.name));
  if (!limit) {
    row.append(el('span', '', 'без лимита'));
    item.append(row, el('span', 'small', `Потрачено ${formatMoney(spent)}`));
    return item;
  }
  row.append(left < 0
    ? el('span', 'over', `Перерасход ${formatMoney(-left)}`)
    : el('span', '', formatMoney(left)));
  const bar = el('div', left < 0 ? 'bar full' : 'bar');
  const fill = el('span');
  fill.style.width = `${Math.min(100, (spent / limit) * 100)}%`;
  bar.append(fill);
  item.append(row, bar, el('span', 'small', `Потрачено ${formatMoney(spent)} из ${formatMoney(limit)}`));
  return item;
}

// Прогноз: хватит ли денег до конца месяца.
// free — деньги после вычета платежей, spent — расходы за этот месяц.
const MIN_DAYS = 3; // За меньшее число дней средний расход посчитать нельзя.

function getForecast(now, period, free, spent) {
  const perDay = Math.max(0, Math.floor(free / period.daysLeft));
  if (free < 0) return { kind: 'short', perDay };

  // Считаем дни с первого записанного расхода: если вы начали вести учёт
  // в середине месяца, пустые дни до этого не должны занижать средний расход.
  const today = toISO(now);
  const first = data.expenses.reduce((min, e) => (e.date < min ? e.date : min), today);
  const from = first > toISO(period.start) ? fromISO(first) : period.start;
  const days = Math.round((fromISO(today) - from) / 86400000) + 1;
  if (days < MIN_DAYS || spent === 0) return { kind: 'early', perDay };

  const average = spent / days;
  // Сегодняшние траты уже учтены, поэтому прибавляем только следующие дни.
  const rest = free - Math.round(average * (period.daysLeft - 1));
  return { kind: rest < 0 ? 'bad' : 'good', perDay, average: Math.round(average), rest };
}

function renderForecast(now, period, free, spent) {
  const f = getForecast(now, period, free, spent);
  const pace = `Если тратить как сейчас, около ${formatMoney(f.average || 0)} в день,`;
  const view = {
    short: ['Не хватит', `На обязательные платежи не хватает ${formatMoney(-free)}.`],
    early: ['Пока хватает', 'Денег на платежи достаточно. Точный прогноз появится, когда наберутся расходы хотя бы за 3 дня.'],
    good: ['Хватит', `${pace} к ${formatDate(period.end)} останется примерно ${formatMoney(f.rest || 0)}.`],
    bad: ['Не хватит', `${pace} до ${formatDate(period.end)} не хватит примерно ${formatMoney(-f.rest || 0)}.`],
  }[f.kind];
  $('forecast').className = f.kind === 'short' || f.kind === 'bad' ? 'forecast bad' : 'forecast';
  $('forecast-title').textContent = view[0];
  $('forecast-text').textContent = view[1];
  $('forecast-tip').textContent = f.perDay > 0
    ? `Чтобы хватило на всё, тратьте не больше ${formatMoney(f.perDay)} в день.`
    : 'Свободных денег на другие расходы нет.';
}

function renderHome() {
  const now = new Date();
  const p = getPeriod(now);
  $('period').textContent = `${formatDate(p.start)} – ${formatDate(p.end)}`;
  const expenses = expensesIn(p);
  const spent = sumAmounts(expenses);
  const paid = sumAmounts(paymentsIn(p));
  const available = data.total - spent - paid;
  const due = sumUnpaid(p);
  const free = available - due;
  $('home-available').textContent = formatMoney(available);
  $('home-spent').textContent = paid
    ? `Расходы ${formatMoney(spent)}, платежи ${formatMoney(paid)}`
    : `Потрачено ${formatMoney(spent)} из ${formatMoney(data.total)}`;
  $('home-due').textContent = formatMoney(due);
  $('home-free').textContent = formatMoney(free);
  $('home-free').className = free < 0 ? 'over' : '';
  renderForecast(now, p, free, spent);
  $('days-left').textContent = `До конца месяца ${p.daysLeft} ${daysWord(p.daysLeft)}, считая сегодня`;

  $('home-empty').hidden = data.total > 0;
  $('home-limits').hidden = data.total === 0;
  $('category-list').replaceChildren(...CATEGORIES.map((c) => categoryRow(c, expenses)));
}

// ---------- Расходы ----------

let viewDate = null; // День из просматриваемого месяца. null — текущий месяц.
let editingId = null; // Какой расход исправляем. null — добавляем новый.

function expenseRow(expense) {
  const category = CATEGORIES.find((c) => c.id === expense.category).name;
  const item = el('li');
  const button = el('button', 'expense');
  button.type = 'button';
  const row = el('span', 'row');
  row.append(el('span', '', expense.note || category), el('span', '', formatMoney(expense.amount)));
  const date = formatDate(fromISO(expense.date));
  button.append(row, el('span', 'small', expense.note ? `${category}, ${date}` : date));
  button.addEventListener('click', () => openExpenseForm(expense));
  item.append(button);
  return item;
}

function renderExpenses() {
  const now = new Date();
  const p = getPeriod(viewDate || now);
  const list = expensesIn(p);
  $('month-name').textContent = `${formatDate(p.start)} – ${formatDate(p.end)} ${p.end.getFullYear()}`;
  $('month-total').textContent = `Потрачено ${formatMoney(sumAmounts(list))}`;
  $('month-next').disabled = p.next > now;
  $('expense-list').replaceChildren(...list.map(expenseRow));
  $('expense-list').hidden = list.length === 0;
  $('expense-empty').hidden = list.length > 0;
}

function renderAll() {
  renderHome();
  renderExpenses();
  renderDebts();
}

function moveMonth(date) {
  viewDate = date;
  $('expense-status').textContent = '';
  renderExpenses();
}

$('month-prev').addEventListener('click', () => {
  const { start } = getPeriod(viewDate || new Date());
  moveMonth(new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1));
});
$('month-next').addEventListener('click', () => moveMonth(getPeriod(viewDate || new Date()).next));

function showExpenseView(name) {
  ['expense-list-view', 'expense-form', 'import-form'].forEach((id) => { $(id).hidden = id !== name; });
}

function openExpenseForm(expense) {
  editingId = expense ? expense.id : null;
  clearExpenseError();
  $('expense-form-title').textContent = expense ? 'Исправить расход' : 'Новый расход';
  $('expense-amount').value = expense ? formatNumber(expense.amount) : '';
  $('expense-category').value = expense ? expense.category : '';
  $('expense-date').max = toISO(new Date());
  $('expense-date').value = expense ? expense.date : toISO(new Date());
  $('expense-note').value = expense ? expense.note : '';
  $('expense-delete').hidden = !expense;
  $('expense-notice').hidden = true;
  showExpenseView('expense-form');
  showTab('expenses');
  if (!expense) $('expense-amount').focus();
}

function closeExpenseForm(message) {
  showExpenseView('expense-list-view');
  $('expense-status').textContent = message;
  renderAll();
  window.scrollTo(0, 0);
}

function clearExpenseError() {
  $('expense-error').hidden = true;
  $('expense-form').querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
}

function showExpenseError(text, input) {
  $('expense-error').textContent = text;
  $('expense-error').hidden = false;
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
}

CATEGORIES.forEach((c) => {
  const option = el('option', '', c.name);
  option.value = c.id;
  $('expense-category').append(option);
});

$('home-add').addEventListener('click', () => openExpenseForm(null));
$('expense-add').addEventListener('click', () => openExpenseForm(null));
$('expense-cancel').addEventListener('click', () => closeExpenseForm(''));
$('expense-form').addEventListener('input', clearExpenseError);
$('expense-amount').addEventListener('change', (e) => {
  const n = parseMoney(e.target.value);
  if (n) e.target.value = formatNumber(n);
});

$('expense-form').addEventListener('submit', (e) => {
  e.preventDefault();
  clearExpenseError();

  const amount = parseMoney($('expense-amount').value);
  if (!amount) return showExpenseError('Введите сумму целым числом, например 5 000.', $('expense-amount'));

  const category = $('expense-category').value;
  if (!category) return showExpenseError('Выберите категорию.', $('expense-category'));

  const date = $('expense-date').value;
  if (!date) return showExpenseError('Выберите дату.', $('expense-date'));
  if (date > toISO(new Date())) return showExpenseError('Дата не может быть позже сегодняшней.', $('expense-date'));

  const note = $('expense-note').value.trim();
  if (looksLikeCard(note)) {
    return showExpenseError('Похоже на номер карты. Уберите его из комментария.', $('expense-note'));
  }

  const isNew = editingId === null;
  const id = isNew ? newId() : editingId;
  const expense = { id, amount, category, date, note };
  const expenses = isNew
    ? [...data.expenses, expense]
    : data.expenses.map((x) => (x.id === id ? expense : x));
  if (!saveData({ ...data, expenses })) return showExpenseError(SAVE_ERROR);

  viewDate = fromISO(date); // Показываем месяц, в который попал расход.
  closeExpenseForm(isNew ? 'Расход добавлен.' : 'Расход исправлен.');
});

$('expense-delete').addEventListener('click', () => {
  if (!confirm('Удалить этот расход? Вернуть его будет нельзя.')) return;
  const expenses = data.expenses.filter((x) => x.id !== editingId);
  if (!saveData({ ...data, expenses })) return showExpenseError(SAVE_ERROR);
  closeExpenseForm('Расход удалён.');
});

// ---------- Импорт из уведомления ----------

// Слова из уведомлений банков. Латиницей банки часто пишут в SMS.
const BALANCE_WORDS = 'доступно|доступный|остаток|баланс|dostupno|dostupnyi|ostatok|balans|balance|available|бонус|кешб[еэ]к|кэшб[еэ]к|bonus|cashback|комиссия|komissiya';
const SERVICE_WORDS = 'успешная|успешно|безналичная|покупка|оплата|списание|плат[её]ж|операция|транзакция|сумма|дата|время|pokupka|oplata|spisanie|platezh|operaciya|summa|data|purchase|payment|amount|kaspi\\.kz|kaspi gold|kaspi bank|kaspi|каспи|bank centercredit|centercredit|центркредит|банк центркредит|bcc\\.kz|bcc|halyk bank|halyk|apple pay|wallet|товаров и услуг|товара|товаров';
const PLACE_WORDS = 'магазин|место|продавец|получатель|торговая точка|magazin|mesto|prodavec|poluchatel|merchant|shop';
const MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма[йя]', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];

const CATEGORY_HINTS = {
  food: /magnum|магнум|small|galmart|toimart|ramstore|супермаркет|минимаркет|продукт|wolt|glovo/i,
  transport: /yandex.?go|яндекс.?go|taxi|такси|indrive|onay|азс|qazaq ?oil|helios|sinooil/i,
  clothes: /zara|waikiki|h&m|defacto|adidas|nike|koton|одежд|обув/i,
  fun: /kino|кино|cinema|steam|netflix|spotify|playstation/i,
};

const NUMBER = '(\\d{1,3}(?:[ .,\']\\d{3})+(?!\\d)|\\d+)([.,]\\d{1,2}(?!\\d))?';
const TENGE = '(?:₸|(?:kzt|тенге|тнг|тг|tenge|tg|[tт])(?![\\p{L}\\d]))';

const FOREIGN = '(?:usd|eur|rub|cny|[$€₽])';
const NOT_PURCHASE = /пополнен|поступлен|зачислен|возврат|отмен[аеё]|отклон|отказ|недостаточно|popolnen|postuplen|zachislen|vozvrat|otkaz|otklon|refund|declined/i;

// «5 000,50» превращает в 5001: приложение считает в целых тенге.
const toTenge = (whole, cents) => Math.round(Number(`${whole.replace(/\D/g, '')}.${(cents || '').slice(1) || 0}`));

function findAmount(text) {
  const found = [];
  // Сначала число с валютой после него, затем с валютой перед ним.
  const after = new RegExp(`(^|[^\\d:.,])[-−–+]?${NUMBER}\\s*${TENGE}`, 'giu');
  const before = new RegExp(`(^|[^\\p{L}\\d])(?:₸|kzt)\\s*${NUMBER}`, 'giu');
  const plain = new RegExp(`(?:сумма|покупка|оплата|списание|summa|pokupka|oplata|spisanie|purchase)[\\s:]*()${NUMBER}(?!\\s*(?:${FOREIGN}|[.:/\\d]))`, 'giu');
  for (const pattern of [after, before, plain]) {
    for (const m of text.matchAll(pattern)) {
      // Остаток на счёте, бонусы и комиссия — это не сумма покупки.
      const lead = text.slice(Math.max(0, m.index - 30), m.index + m[1].length);
      const isBalance = new RegExp(`(?:${BALANCE_WORDS})[^\\d\\n]*$`, 'iu').test(lead);
      if (!isBalance) found.push(toTenge(m[2], m[3]));
    }
    if (found.length) break;
  }
  return found.find((n) => n > 0 && isAmount(n)) || null;
}

function makeDate(year, month, day, now) {
  const date = new Date(year, month - 1, day);
  const real = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return real && date <= now ? date : null;
}

function findDate(text, now) {
  const year = now.getFullYear();
  // Без года берём ближайшую прошедшую дату.
  const withoutYear = (month, day) => makeDate(year, month, day, now) || makeDate(year - 1, month, day, now);
  let m = text.match(/(?:^|\D)(20\d{2})-(\d{2})-(\d{2})(?!\d)/);
  if (m) return makeDate(+m[1], +m[2], +m[3], now);
  m = text.match(/(?:^|\D)(\d{1,2})[./-](\d{1,2})[./-](20\d{2}|\d{2})(?!\d)/);
  if (m) return makeDate(m[3].length === 2 ? 2000 + Number(m[3]) : +m[3], +m[2], +m[1], now);
  for (let i = 0; i < 12; i += 1) {
    m = text.match(new RegExp(`(?:^|\\D)(\\d{1,2})\\s+${MONTHS[i]}[а-я]*\\.?(?:\\s+(20\\d{2}))?`, 'i'));
    if (m) return m[2] ? makeDate(+m[2], i + 1, +m[1], now) : withoutYear(i + 1, +m[1]);
  }
  if (/вчера/i.test(text)) return new Date(year, now.getMonth(), now.getDate() - 1);
  if (/сегодня/i.test(text)) return now;
  m = text.match(/(?:^|[^\d.,])(\d{2})[./](\d{2})(?![\d.,]*\d)/);
  return m ? withoutYear(+m[2], +m[1]) : null;
}

function findPlace(text) {
  // Убираем всё, что не название: суммы, даты, время, номер карты.
  const clean = text
    .replace(/20\d{2}-\d{2}-\d{2}/g, ' ')
    .replace(/\d{1,2}[./-]\d{1,2}[./-](?:20\d{2}|\d{2})(?!\d)/g, ' ')
    .replace(new RegExp(`\\d{1,2}\\s+(?:${MONTHS.join('|')})[а-я]*\\.?(?:\\s+20\\d{2})?(?:\\s*г\\.?)?`, 'gi'), ' ')
    .replace(/\d{1,2}:\d{2}(?::\d{2})?/g, ' ')
    .replace(new RegExp(`[-−–+]?${NUMBER}\\s*(?:${TENGE}|${FOREIGN})`, 'giu'), ' ')
    .replace(new RegExp(`(^|[^\\p{L}\\d])(?:₸|kzt|${FOREIGN})\\s*${NUMBER}`, 'giu'), '$1 ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/(?:карт[аыеуо]й?|karta|kartoi|card|visa|mastercard)[\s:№]*(?:[*•·xх.\d]+[\s-]?)*\d{4}(?!\d)/giu, ' ')
    .replace(/[*•·]+\s*\d{4}(?!\d)/g, ' ')
    .replace(/(?:сегодня|вчера)(?:\s+в(?=\s|$))?/gi, ' ');

  const service = new RegExp(`^(?:(?:${SERVICE_WORDS})(?![\\p{L}\\d])[\\s:.–—-]*)+(?:(?:в|на|у|v|at|in)\\s+)?`, 'iu');
  const label = new RegExp(`^(?:${PLACE_WORDS})[\\s:–—-]+`, 'iu');
  const balance = new RegExp(`(^|[^\\p{L}])(?:${BALANCE_WORDS})(?!\\p{L}).*$`, 'iu');
  const parts = clean.split(/[\n,;|]+|\.\s+/).map((part) => {
    let s = part.replace(/\s+/g, ' ').trim().replace(balance, '').replace(/^[\s:.–—-]+/, '').replace(service, '');
    const labeled = label.test(s);
    s = s.replace(label, '').replace(/^(?:в|на|у|v|at)\s+/i, '').replace(/\s+kz$/i, '')
      .replace(/^[\s:.–—-]+|[\s:.–—-]+$/g, '').replace(/^[«"]([^«»"]*)[»"]$/, '$1');
    return { name: s, labeled };
  }).filter((x) => /\p{L}.*\p{L}/u.test(x.name) && !NOT_PURCHASE.test(x.name) && !looksLikeCard(x.name));
  const best = parts.find((x) => x.labeled) || parts[0];
  return best ? best.name.slice(0, 100) : '';
}

function guessCategory(place) {
  if (!place) return '';
  // Если вы уже записывали этот магазин, берём ту же категорию.
  const same = [...data.expenses].reverse().find((e) => e.note.toLowerCase() === place.toLowerCase());
  if (same) return same.category;
  return Object.keys(CATEGORY_HINTS).find((id) => CATEGORY_HINTS[id].test(place)) || '';
}

function parseNotification(source, now) {
  // Приводим разные пробелы к обычному.
  const text = source.replace(/[^\S\n]+/g, ' ').trim();
  const place = findPlace(text);
  return {
    amount: findAmount(text),
    date: findDate(text, now),
    place,
    category: guessCategory(place),
    notPurchase: NOT_PURCHASE.test(text),
  };
}

function importNotice(found) {
  const date = toISO(found.date || new Date());
  const lines = ['Проверьте данные и нажмите «Сохранить».'];
  if (found.notPurchase) lines.unshift('Внимание: похоже, это не покупка, а пополнение, возврат или отказ.');
  if (data.expenses.some((e) => e.amount === found.amount && e.date === date && e.note === found.place)) {
    lines.unshift('Внимание: такой расход уже записан.');
  }
  if (!found.amount) lines.push('Сумма в тенге не найдена, введите её сами.');
  if (!found.date) lines.push('Дата не найдена, стоит сегодняшняя.');
  if (!found.place) lines.push('Магазин не найден, можно вписать его самому.');
  lines.push(found.category ? 'Категория подобрана автоматически.' : 'Выберите категорию.');
  return lines.join('\n');
}

function openImport() {
  clearError($('import-form'));
  $('import-text').value = '';
  showExpenseView('import-form');
  showTab('expenses');
}

$('home-import').addEventListener('click', openImport);
$('expense-import').addEventListener('click', openImport);
$('import-cancel').addEventListener('click', () => closeExpenseForm(''));
$('import-form').addEventListener('input', () => clearError($('import-form')));

$('import-paste').addEventListener('click', async () => {
  clearError($('import-form'));
  try {
    $('import-text').value = await navigator.clipboard.readText();
  } catch (e) {
    showError($('import-form'), 'Не получилось вставить. Подержите палец на поле и выберите «Вставить».');
  }
});

$('import-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = $('import-form');
  clearError(form);
  if (!$('import-text').value.trim()) return showError(form, 'Вставьте текст уведомления.', $('import-text'));

  const found = parseNotification($('import-text').value, new Date());
  if (!found.amount && !found.place) {
    return showError(form, 'Не нашёл здесь ни суммы, ни магазина. Проверьте текст или добавьте расход вручную.', $('import-text'));
  }
  $('import-text').value = ''; // Текст уведомления больше не нужен.
  openExpenseForm(null);
  $('expense-amount').value = found.amount ? formatNumber(found.amount) : '';
  $('expense-category').value = found.category;
  $('expense-date').value = toISO(found.date || new Date());
  $('expense-note').value = found.place;
  $('expense-notice').textContent = importNotice(found);
  $('expense-notice').hidden = false;
  if (found.amount) $('expense-amount').blur();
});

// ---------- Кредиты и долги ----------

// Месяц платежа храним текстом «2026-12».
function dueDate(month, day) {
  const [year, m] = month.split('-').map(Number);
  const lastDay = new Date(year, m, 0).getDate();
  return new Date(year, m - 1, Math.min(day, lastDay));
}

function nextMonth(month) {
  const [year, m] = month.split('-').map(Number);
  return toISO(new Date(year, m, 1)).slice(0, 7);
}

const isPaid = (debt, month) => data.payments.some((x) => x.debtId === debt.id && x.month === month);

// Какие платежи надо сделать до указанной даты, включая пропущенные раньше.
function unpaidDues(debt, until) {
  const dues = [];
  let rest = debt.balance;
  for (let month = debt.since; rest > 0 && dueDate(month, debt.day) <= until; month = nextMonth(month)) {
    if (isPaid(debt, month)) continue;
    const amount = Math.min(debt.payment, rest); // Последний платёж может быть меньше обычного.
    dues.push({ month, date: dueDate(month, debt.day), amount });
    rest -= amount;
  }
  return dues;
}

function nextDueDate(debt) {
  let month = debt.since;
  while (isPaid(debt, month)) month = nextMonth(month);
  return dueDate(month, debt.day);
}

function paymentsIn(period) {
  const from = toISO(period.start);
  const to = toISO(period.end);
  return data.payments.filter((x) => x.date >= from && x.date <= to);
}

function sumUnpaid(period) {
  return data.debts.reduce((sum, d) => sum + sumAmounts(unpaidDues(d, period.end)), 0);
}

// Первый платёж нового долга: ближайший, который не раньше начала текущего месяца.
function firstDueMonth(day, period) {
  const month = toISO(period.start).slice(0, 7);
  return dueDate(month, day) < period.start ? nextMonth(month) : month;
}

let editingDebtId = null;
let payingDebtId = null;

const findDebt = (id) => data.debts.find((d) => d.id === id);

function showDebtView(name) {
  ['debt-list-view', 'debt-form', 'pay-form'].forEach((id) => { $(id).hidden = id !== name; });
  window.scrollTo(0, 0);
}

function closeDebtForm(message) {
  $('debt-status').textContent = message;
  renderAll();
  showDebtView('debt-list-view');
}

function clearError(form) {
  form.querySelector('.error').hidden = true;
  form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
}

function showError(form, text, input) {
  form.querySelector('.error').textContent = text;
  form.querySelector('.error').hidden = false;
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
}

function smallButton(text, className, label, onClick) {
  const button = el('button', className, text);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onClick);
  return button;
}

function debtRow({ debt, dues }, today) {
  const item = el('li', 'category');
  const row = el('div', 'row');
  row.append(el('span', '', debt.name), el('span', '', debt.balance ? formatMoney(dues.length ? sumAmounts(dues) : debt.payment) : ''));
  item.append(row);

  let status = 'Долг погашен';
  let late = false;
  if (dues.length) {
    const date = dues[0].date;
    late = date < today;
    if (late) status = `Срок прошёл: ${formatDate(date)}`;
    else if (+date === +today) status = 'Заплатить сегодня';
    else status = `Заплатить до ${formatDate(date)}`;
    if (dues.length > 1) status += `. Платежей к оплате: ${dues.length}`;
  } else if (debt.balance) {
    status = `Следующий платёж ${formatDate(nextDueDate(debt))}`;
  }
  item.append(el('span', late ? 'small over' : 'small', status));
  if (debt.balance) item.append(el('span', 'small', `Остаток долга ${formatMoney(debt.balance)}`));

  const actions = el('div', 'actions');
  if (dues.length) actions.append(smallButton('Оплачено', 'pay', `Оплачено: ${debt.name}`, () => openPayForm(debt)));
  actions.append(smallButton('Изменить', '', `Изменить: ${debt.name}`, () => openDebtForm(debt)));
  item.append(actions);
  return item;
}

function paidRow(payment) {
  const item = el('li', 'category row');
  const text = el('span', '', payment.name);
  text.append(el('span', 'small', `${formatMoney(payment.amount)}, ${formatDate(fromISO(payment.date))}`));
  item.append(text, smallButton('Отменить', 'undo', `Отменить оплату: ${payment.name}`, () => undoPayment(payment)));
  return item;
}

function renderDebts() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const period = getPeriod(now);
  // Сверху то, что надо оплатить раньше. Погашенные долги внизу.
  const rows = data.debts.map((debt) => {
    const dues = unpaidDues(debt, period.end);
    let order = Infinity;
    if (dues.length) order = +dues[0].date;
    else if (debt.balance) order = +nextDueDate(debt);
    return { debt, dues, order };
  }).sort((a, b) => (a.order === b.order ? 0 : a.order - b.order));

  $('debt-empty').hidden = data.debts.length > 0;
  $('debt-total').hidden = data.debts.length === 0;
  $('debt-total').textContent = `Всего долгов: ${formatMoney(data.debts.reduce((sum, d) => sum + d.balance, 0))}`;
  $('debt-list').hidden = data.debts.length === 0;
  $('debt-list').replaceChildren(...rows.map((r) => debtRow(r, today)));

  const paid = paymentsIn(period);
  $('paid-block').hidden = paid.length === 0;
  $('paid-list').replaceChildren(...paid.map(paidRow));
}

function openDebtForm(debt) {
  editingDebtId = debt ? debt.id : null;
  clearError($('debt-form'));
  $('debt-form-title').textContent = debt ? 'Изменить' : 'Новый кредит или долг';
  $('debt-name').value = debt ? debt.name : '';
  $('debt-payment').value = debt ? formatNumber(debt.payment) : '';
  $('debt-day').value = debt ? debt.day : '';
  $('debt-balance').value = debt ? formatNumber(debt.balance) : '';
  $('debt-paid').checked = false;
  $('debt-paid-field').hidden = Boolean(debt);
  $('debt-delete').hidden = !debt;
  showDebtView('debt-form');
  if (!debt) $('debt-name').focus();
}

function openPayForm(debt) {
  const due = unpaidDues(debt, getPeriod(new Date()).end)[0];
  if (!due) return;
  payingDebtId = debt.id;
  clearError($('pay-form'));
  $('pay-title').textContent = debt.name;
  $('pay-info').textContent = `Платёж за ${formatDate(due.date)}. Остаток долга ${formatMoney(debt.balance)}.`;
  $('pay-amount').value = formatNumber(due.amount);
  $('pay-date').max = toISO(new Date());
  $('pay-date').value = toISO(new Date());
  showDebtView('pay-form');
}

function undoPayment(payment) {
  if (!confirm(`Отменить оплату «${payment.name}» на ${formatMoney(payment.amount)}?`)) return;
  const updated = {
    ...data,
    payments: data.payments.filter((x) => x.id !== payment.id),
    debts: data.debts.map((d) => (d.id === payment.debtId ? { ...d, balance: d.balance + payment.reduced } : d)),
  };
  closeDebtForm(saveData(updated) ? 'Оплата отменена.' : SAVE_ERROR);
}

$('debt-add').addEventListener('click', () => openDebtForm(null));
$('debt-cancel').addEventListener('click', () => closeDebtForm(''));
$('pay-cancel').addEventListener('click', () => closeDebtForm(''));
[$('debt-form'), $('pay-form')].forEach((form) => form.addEventListener('input', () => clearError(form)));
['debt-payment', 'debt-balance', 'pay-amount'].forEach((id) => $(id).addEventListener('change', (e) => {
  const n = parseMoney(e.target.value);
  if (n) e.target.value = formatNumber(n);
}));

$('debt-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = $('debt-form');
  clearError(form);

  const name = $('debt-name').value.trim();
  if (!name) return showError(form, 'Введите название.', $('debt-name'));
  if (looksLikeCard(name)) return showError(form, 'Похоже на номер карты. Уберите его из названия.', $('debt-name'));

  const payment = parseMoney($('debt-payment').value);
  if (!payment) return showError(form, 'Введите сумму платежа целым числом, например 40 000.', $('debt-payment'));

  const dayText = $('debt-day').value.trim();
  const day = /^\d{1,2}$/.test(dayText) ? Number(dayText) : 0;
  if (!isDay(day)) return showError(form, 'Число месяца должно быть от 1 до 31.', $('debt-day'));

  const balance = parseMoney($('debt-balance').value);
  if (balance === null || $('debt-balance').value.trim() === '') {
    return showError(form, 'Введите остаток долга целым числом. Если долг погашен, введите 0.', $('debt-balance'));
  }

  const updated = { ...data };
  if (editingDebtId) {
    updated.debts = data.debts.map((d) => (d.id === editingDebtId ? { ...d, name, payment, day, balance } : d));
  } else {
    const now = new Date();
    const debt = { id: newId(), name, payment, day, balance, since: firstDueMonth(day, getPeriod(now)) };
    updated.debts = [...data.debts, debt];
    if ($('debt-paid').checked) {
      // Остаток указан уже после платежа, поэтому reduced = 0: долг не уменьшаем второй раз.
      const due = dueDate(debt.since, day);
      const date = toISO(due < now ? due : now);
      updated.payments = [...data.payments, { id: newId(), debtId: debt.id, name, month: debt.since, amount: payment, reduced: 0, date }];
    }
  }
  if (!saveData(updated)) return showError(form, SAVE_ERROR);
  closeDebtForm('Сохранено.');
});

$('debt-delete').addEventListener('click', () => {
  if (!confirm('Удалить этот долг? Уже записанные оплаты останутся в расчётах.')) return;
  const debts = data.debts.filter((d) => d.id !== editingDebtId);
  if (!saveData({ ...data, debts })) return showError($('debt-form'), SAVE_ERROR);
  closeDebtForm('Удалено.');
});

$('pay-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = $('pay-form');
  clearError(form);
  const debt = findDebt(payingDebtId);
  const due = debt && unpaidDues(debt, getPeriod(new Date()).end)[0];
  if (!due) return closeDebtForm('Этот платёж уже оплачен.');

  const amount = parseMoney($('pay-amount').value);
  if (!amount) return showError(form, 'Введите сумму целым числом, например 40 000.', $('pay-amount'));
  if (amount > debt.balance) return showError(form, `Это больше остатка долга: ${formatMoney(debt.balance)}.`, $('pay-amount'));

  const date = $('pay-date').value;
  if (!date) return showError(form, 'Выберите дату.', $('pay-date'));
  if (date > toISO(new Date())) return showError(form, 'Дата не может быть позже сегодняшней.', $('pay-date'));

  const payment = { id: newId(), debtId: debt.id, name: debt.name, month: due.month, amount, reduced: amount, date };
  const updated = {
    ...data,
    payments: [...data.payments, payment],
    debts: data.debts.map((d) => (d.id === debt.id ? { ...d, balance: d.balance - amount } : d)),
  };
  if (!saveData(updated)) return showError(form, SAVE_ERROR);
  closeDebtForm('Оплата записана.');
});

// ---------- Настройки ----------

const limitInput = (id) => $(`limit-${id}`);

function buildLimitFields() {
  CATEGORIES.forEach((c) => {
    const label = document.createElement('label');
    label.htmlFor = `limit-${c.id}`;
    label.textContent = c.name;
    const input = document.createElement('input');
    input.id = `limit-${c.id}`;
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.placeholder = '0';
    $('limit-fields').append(label, input);
  });
}

function fillForm() {
  const show = (n) => (n ? formatNumber(n) : '');
  $('total').value = show(data.total);
  $('start-day').value = data.startDay;
  CATEGORIES.forEach((c) => { limitInput(c.id).value = show(data.limits[c.id]); });
  renderFormFree();
}

function readLimits() {
  const limits = {};
  CATEGORIES.forEach((c) => { limits[c.id] = parseMoney(limitInput(c.id).value); });
  return limits;
}

// Подсказка под лимитами пересчитывается сразу, пока вы вводите числа.
function renderFormFree() {
  const total = parseMoney($('total').value);
  const limits = readLimits();
  const ready = total && Object.values(limits).every((n) => n !== null);
  $('form-free').textContent = ready ? freeText(total, limits) : '';
}

function showFormError(text, input) {
  $('form-error').textContent = text;
  $('form-error').hidden = false;
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
}

function clearFormError() {
  $('form-error').hidden = true;
  document.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
}

$('settings-form').addEventListener('input', () => {
  clearFormError();
  $('form-status').textContent = 'Изменения ещё не сохранены.';
  renderFormFree();
});

// Когда вы закончили ввод в поле, расставляем пробелы: 400000 → 400 000.
$('settings-form').addEventListener('change', (e) => {
  if (e.target.id === 'start-day') return;
  const n = parseMoney(e.target.value);
  if (n !== null) e.target.value = n ? formatNumber(n) : '';
});

$('settings-form').addEventListener('submit', (e) => {
  e.preventDefault();
  clearFormError();
  $('form-status').textContent = '';

  const total = parseMoney($('total').value);
  if (!total) return showFormError('Введите сумму на месяц целым числом, например 400 000.', $('total'));

  const dayText = $('start-day').value.trim();
  const startDay = /^\d{1,2}$/.test(dayText) ? Number(dayText) : 0;
  if (startDay < 1 || startDay > 31) return showFormError('День начала месяца должен быть от 1 до 31.', $('start-day'));

  const limits = readLimits();
  const wrong = CATEGORIES.find((c) => limits[c.id] === null);
  if (wrong) return showFormError(`Проверьте лимит «${wrong.name}»: нужно целое число.`, limitInput(wrong.id));

  if (!saveData({ ...data, total, startDay, limits })) return showFormError(SAVE_ERROR);
  fillForm();
  renderAll();
  $('form-status').textContent = 'Сохранено.';
});

// ---------- Резервная копия ----------

const makeBackup = () => JSON.stringify({ app: 'budget', version: 1, savedAt: new Date().toISOString(), data }, null, 2);

$('backup-save').addEventListener('click', async () => {
  const file = new File([makeBackup()], `budget-${toISO(new Date())}.json`, { type: 'application/json' });
  $('backup-status').textContent = '';
  // На iPhone открываем меню «Поделиться», там есть «Сохранить в Файлы».
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      $('backup-status').textContent = 'Готово. Проверьте, что файл появился там, куда вы его сохранили.';
      return;
    } catch (e) {
      if (e.name === 'AbortError') return; // Меню закрыли без сохранения.
    }
  }
  // Если меню нет, скачиваем файл как обычно.
  const link = el('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  $('backup-status').textContent = 'Файл копии отправлен в загрузки.';
});

// Возвращает данные из текста копии. Если это не наша копия, вернёт null.
function readBackup(text) {
  try {
    const backup = JSON.parse(text);
    return backup.app === 'budget' && backup.version === 1 && backup.data ? cleanData(backup.data) : null;
  } catch (e) {
    return null;
  }
}

$('backup-open').addEventListener('click', () => $('backup-file').click());
$('backup-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  let restored = null;
  try { restored = readBackup(await file.text()); } catch (err) { /* файл не прочитался */ }
  e.target.value = ''; // Чтобы тот же файл можно было выбрать ещё раз.
  if (!restored) {
    $('backup-status').textContent = 'Это не копия из приложения «Бюджет». Данные не изменились.';
    return;
  }
  const question = `В копии: сумма ${formatMoney(restored.total)}, расходов: ${restored.expenses.length}, долгов: ${restored.debts.length}.\n\nЗаменить ею всё, что сейчас в приложении?`;
  if (!confirm(question)) return;
  if (!saveData(restored)) {
    $('backup-status').textContent = SAVE_ERROR;
    return;
  }
  viewDate = null;
  fillForm();
  renderAll();
  $('form-status').textContent = '';
  $('backup-status').textContent = 'Данные восстановлены.';
});

// ---------- Работа без интернета ----------

// sw.js хранит копию самого приложения, поэтому оно открывается и без связи.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
// Просим браузер не удалять данные, если на телефоне мало места.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- Разделы ----------

const tabs = document.querySelectorAll('nav button');

function showTab(name) {
  document.querySelectorAll('main > section').forEach((s) => { s.hidden = s.id !== name; });
  tabs.forEach((b) => {
    if (b.dataset.tab === name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
}

tabs.forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('go-settings').addEventListener('click', () => showTab('settings'));

// Если приложение вернули на экран на следующий день, обновляем даты.
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderAll(); });

// Если данные изменили в другой вкладке, берём свежие, чтобы не затереть их.
window.addEventListener('storage', () => {
  data = loadData();
  fillForm();
  renderAll();
});

buildLimitFields();
fillForm();
renderAll();
showTab('home');
