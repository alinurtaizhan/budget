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

function loadData() {
  const data = { total: 0, startDay: 29, limits: {} };
  CATEGORIES.forEach((c) => { data.limits[c.id] = 0; });
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    // Берём только правильные значения, чтобы испорченные данные не сломали приложение.
    if (isAmount(saved.total)) data.total = saved.total;
    if (Number.isInteger(saved.startDay) && saved.startDay >= 1 && saved.startDay <= 31) data.startDay = saved.startDay;
    CATEGORIES.forEach((c) => {
      const limit = saved.limits && saved.limits[c.id];
      if (isAmount(limit)) data.limits[c.id] = limit;
    });
  } catch (e) {
    $('storage-error').textContent = 'Не удалось прочитать сохранённые данные. Возможно, в браузере включён частный доступ.';
    $('storage-error').hidden = false;
  }
  return data;
}

let data = loadData();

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

// ---------- Главный экран ----------

function renderHome() {
  const p = getPeriod(new Date());
  $('period').textContent = `${formatDate(p.start)} – ${formatDate(p.end)}`;
  $('home-total').textContent = formatMoney(data.total);
  $('days-left').textContent = `До конца месяца ${p.daysLeft} ${daysWord(p.daysLeft)}, считая сегодня`;

  $('home-empty').hidden = data.total > 0;
  $('home-limits').hidden = data.total === 0;
  $('limits-list').replaceChildren(...CATEGORIES.map((c) => {
    const row = document.createElement('div');
    const name = document.createElement('dt');
    const value = document.createElement('dd');
    name.textContent = c.name;
    value.textContent = data.limits[c.id] ? formatMoney(data.limits[c.id]) : 'не задан';
    row.append(name, value);
    return row;
  }));
  $('home-free').textContent = freeText(data.total, data.limits);
}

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

  const updated = { total, startDay, limits };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch (err) {
    return showFormError('Не удалось сохранить. Проверьте, что в Safari выключен частный доступ.');
  }
  data = updated;
  fillForm();
  renderHome();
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
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderHome(); });

buildLimitFields();
fillForm();
renderHome();
showTab('home');
