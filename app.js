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

function loadData() {
  const data = { total: 0, startDay: 29, limits: {}, expenses: [], debts: [], payments: [] };
  CATEGORIES.forEach((c) => { data.limits[c.id] = 0; });
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    const saved = JSON.parse(raw) || {};
    // Берём только правильные значения, чтобы испорченные данные не сломали приложение.
    if (isAmount(saved.total)) data.total = saved.total;
    if (Number.isInteger(saved.startDay) && saved.startDay >= 1 && saved.startDay <= 31) data.startDay = saved.startDay;
    CATEGORIES.forEach((c) => {
      const limit = saved.limits && saved.limits[c.id];
      if (isAmount(limit)) data.limits[c.id] = limit;
    });
    if (Array.isArray(saved.expenses)) data.expenses = saved.expenses.filter(isExpense);
    if (Array.isArray(saved.debts)) data.debts = saved.debts.filter(isDebt);
    if (Array.isArray(saved.payments)) data.payments = saved.payments.filter(isPayment);
  } catch (e) {
    // Нечитаемые данные откладываем в сторону, чтобы новая запись их не стёрла.
    try { if (raw) localStorage.setItem(`${STORAGE_KEY}-broken`, raw); } catch (err) { /* память недоступна */ }
    $('storage-error').textContent = 'Не удалось прочитать сохранённые данные. Возможно, в браузере включён частный доступ.';
    $('storage-error').hidden = false;
  }
  return data;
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
  $('expense-list-view').hidden = true;
  $('expense-form').hidden = false;
  showTab('expenses');
  if (!expense) $('expense-amount').focus();
}

function closeExpenseForm(message) {
  $('expense-form').hidden = true;
  $('expense-list-view').hidden = false;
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
