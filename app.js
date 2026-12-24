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

function loadData() {
  const data = { total: 0, startDay: 29, limits: {}, expenses: [] };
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

function renderHome() {
  const p = getPeriod(new Date());
  $('period').textContent = `${formatDate(p.start)} – ${formatDate(p.end)}`;
  const expenses = expensesIn(p);
  const spent = sumAmounts(expenses);
  $('home-available').textContent = formatMoney(data.total - spent);
  $('home-spent').textContent = `Потрачено ${formatMoney(spent)} из ${formatMoney(data.total)}`;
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
  // 13 и больше цифр подряд похожи на номер карты: такое не сохраняем.
  if (/\d(?:[\s-]?\d){12,}/.test(note)) {
    return showExpenseError('Похоже на номер карты. Уберите его из комментария.', $('expense-note'));
  }

  const isNew = editingId === null;
  const id = isNew ? Date.now().toString(36) + Math.random().toString(36).slice(2, 8) : editingId;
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
