'use strict';

// День, с которого начинается ваш месяц (день зарплаты).
const START_DAY = 29;

// Дата начала месяца. Если такого числа нет (например, 29 февраля),
// берём последний день этого месяца.
function periodStart(year, month) {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(START_DAY, lastDay));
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

function renderHome() {
  const p = getPeriod(new Date());
  document.getElementById('period').textContent = `${formatDate(p.start)} – ${formatDate(p.end)}`;
  document.getElementById('days-left').textContent = `${p.daysLeft} ${daysWord(p.daysLeft)}`;
  document.getElementById('next-start').textContent =
    `Считая сегодня. Новый месяц начнётся ${formatDate(p.next)}.`;
}

// Переключение разделов нижними кнопками.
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

// Если приложение вернули на экран на следующий день, обновляем даты.
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderHome(); });

renderHome();
showTab('home');
