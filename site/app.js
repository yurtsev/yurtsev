const el = id => document.getElementById(id);
const dayMs = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const dateText = day => day.split("-").reverse().join(".");
const months = "янв фев мар апр май июн июл авг сен окт ноя дек".split(" ");
const monthText = key => months[Number(key.slice(5)) - 1] + " " + key.slice(0, 4);
const number = n => n.toLocaleString("ru-RU");
const tip = el("tip");
let data, commits, periodCommits;

function node(parent, tag, text = "", cls = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = cls;
  parent.append(element);
  return element;
}

function hideTip() {
  tip.hidden = true;
}

function tooltip(target, text) {
  target.setAttribute("aria-label", text);
  function show() {
    tip.textContent = text;
    tip.hidden = false;
    const r = target.getBoundingClientRect();
    const x = r.left + (r.width - tip.offsetWidth) / 2;
    tip.style.left = `${Math.max(4, Math.min(x, innerWidth - tip.offsetWidth - 4))}px`;
    tip.style.top = `${r.top > tip.offsetHeight + 10 ? r.top - tip.offsetHeight - 8 : r.bottom + 8}px`;
  }
  target.onpointerenter = target.onfocus = show;
  target.onpointerleave = target.onblur = hideTip;
}

function closeDay() {
  el("grid").querySelector("[aria-current]")?.removeAttribute("aria-current");
  el("detail").hidden = true;
  hideTip();
}

function showDay(cell, day, title) {
  closeDay();
  cell.setAttribute("aria-current", "date");
  const box = el("day");
  box.replaceChildren();
  node(box, "strong", title);
  const items = periodCommits.filter(c => c.day === day);
  node(box, "p", items.length ? `Открытые коммиты: ${items.length} · время по Москве` : "Открытых коммитов за этот день нет.");
  for (const c of items) {
    const link = node(box, "a", `${c.time} ${c.repo} · ${c.hash}`);
    link.href = `https://github.com/${c.repo}/commit/${c.hash}`;
    node(box, "br");
  }
  el("detail").hidden = false;
}

function calendar(days) {
  closeDay();
  const grid = el("grid");
  grid.replaceChildren();
  const offset = (new Date(days[0]).getUTCDay() + 6) % 7;
  const columns = Math.ceil((days.length + offset) / 7);
  grid.style.gridTemplateColumns = `26px repeat(${columns},minmax(0,1fr))`;
  for (const [i, label] of ["пн", "ср", "пт", "вс"].entries()) {
    node(grid, "span", label).style.gridArea = `${2 + i * 2} / 1`;
  }
  const cells = [];
  let total = 0, active = 0, longest = 0, streak = 0;
  days.forEach((day, i) => {
    const n = data.days[day] ?? 0;
    total += n;
    active += Number(n > 0);
    if (n) streak++;
    else if (day !== data.through) streak = 0;
    longest = Math.max(longest, streak);
    const col = Math.floor((offset + i) / 7) + 2;
    if (day.endsWith("-01") && col <= columns) {
      node(grid, "span", months[Number(day.slice(5, 7)) - 1]).style.gridArea = `1 / ${col}`;
    }
    const b = node(grid, "button", "", "cell");
    b.style.gridArea = `${2 + (offset + i) % 7} / ${col}`;
    b.dataset.level = n === 0 ? 0 : n < 4 ? 1 : n < 9 ? 2 : n < 16 ? 3 : 4;
    const title = `${dateText(day)} · Контрибуции: ${n}`;
    tooltip(b, title);
    b.tabIndex = i === days.length - 1 ? 0 : -1;
    b.addEventListener("focus", () => {
      grid.querySelector('[tabindex="0"]').tabIndex = -1;
      b.tabIndex = 0;
    });
    b.onclick = () => showDay(b, day, title);
    b.onkeydown = event => {
      const step = {ArrowUp:-1, ArrowDown:1, ArrowLeft:-7, ArrowRight:7}[event.key];
      if (step) {
        event.preventDefault();
        cells[i + step]?.focus();
      }
    };
    cells.push(b);
  });
  grid.parentElement.scrollLeft = grid.scrollWidth;
  el("metrics").replaceChildren();
  const endLabel = days.at(-1) === data.through ? "Текущая серия, дней" : "Серия на конец года";
  for (const [text, value] of [["Контрибуции", total], ["Активные дни", active], [endLabel, streak], ["Рекорд, дней", longest]]) {
    node(node(el("metrics"), "div", text, "metric"), "strong", number(value));
  }
}

function chart(id, values, labels, descriptions, choose) {
  const root = el(id);
  root.replaceChildren();
  const peak = Math.max(1, ...values);
  values.forEach((value, i) => {
    const bar = node(root, choose ? "button" : "div", "", "bar");
    node(bar, "i").style.height = `${value * 100 / peak}%`;
    node(bar, "span", labels[i]);
    tooltip(bar, `${descriptions[i]} · Коммиты: ${value}`);
    if (choose) bar.onclick = () => choose(i);
    else {
      bar.tabIndex = 0;
      bar.setAttribute("role", "img");
    }
  });
}

function ranking(id, subset, field) {
  const root = el(id);
  root.replaceChildren();
  const counts = new Map();
  for (const c of subset) counts.set(c[field], (counts.get(c[field]) ?? 0) + 1);
  if (!counts.size) node(root, "span", "За этот период открытых коммитов нет.");
  for (const [name, count] of [...counts].sort((a,b) => b[1] - a[1])) {
    const line = node(root, "div", "", "line");
    if (field === "repo") node(line, "a", name).href = `https://github.com/${name}`;
    else node(line, "div", name);
    const percent = 100 * count / subset.length;
    node(line, "span", `${count} · ${percent.toFixed(1)}%`);
    node(node(root, "div", "", "track"), "div").style.width = `${percent}%`;
  }
  return counts.size;
}

function filterMonth() {
  const select = el("month");
  const subset = periodCommits.filter(c => c.day.startsWith(select.value));
  [...el("monthly").children].forEach((bar, i) => {
    bar.classList.toggle("selected", i === select.selectedIndex - 1);
  });
  el("sum").textContent = `Всего: ${number(periodCommits.length)}`;
  const hours = Array.from({length:24}, (_,i) => String(i).padStart(2, "0"));
  chart("hourly", hours.map(h => subset.filter(c => c.time.startsWith(h)).length),
        hours.map((h,i) => i % 3 ? "" : h), hours.map(h => `${h}:00–${h}:59`));
  el("repo-count").textContent = `Всего: ${ranking("repos", subset, "repo")}`;
  ranking("languages", subset, "language");
}

function render(year) {
  for (const b of el("years").children) b.setAttribute("aria-pressed", b.value === year);
  const end = year ? `${year}-12-31` : data.through;
  const from = year ? `${year}-01-01` : iso(Date.parse(end) - 364 * dayMs);
  const days = Object.keys(data.days).filter(d => d >= from && d <= end).sort();
  el("period").textContent = `${dateText(days[0])} — ${dateText(days.at(-1))}`;
  periodCommits = commits.filter(c => c.day >= days[0] && c.day <= days.at(-1));
  calendar(days);
  const keys = [...new Set(days.map(day => day.slice(0,7)))];
  const select = el("month");
  select.replaceChildren(new Option("Все месяцы", ""));
  for (const key of keys) select.add(new Option(monthText(key), key));
  chart("monthly", keys.map(key => periodCommits.filter(c => c.day.startsWith(key)).length),
        keys.map(k => monthText(k).slice(0,3)), keys.map(monthText), i => {
          select.value = select.value === keys[i] ? "" : keys[i];
          filterMonth();
        });
  filterMonth();
}

async function load() {
  const res = await fetch("data.json", {cache:"no-cache"});
  if (!res.ok) throw Error(res.status);
  data = await res.json();
  commits = Object.entries(data.repos).flatMap(([repo, info]) =>
    info.commits.map(([stamp, hash]) => {
      const local = new Date(Date.parse(stamp) + 3 * 3600000).toISOString();
      return {repo, hash, language:info.language, day:local.slice(0,10), time:local.slice(11,16)};
    })).sort((a,b) => a.time.localeCompare(b.time));
  const years = [...new Set(Object.keys(data.days).map(day => day.slice(0,4)))].sort().reverse();
  for (const year of ["", ...years]) {
    const button = node(el("years"), "button", year || "365 дней");
    button.value = year;
    button.onclick = () => render(year);
  }
  el("close").onclick = closeDay;
  el("month").onchange = filterMonth;
  document.addEventListener("scroll", hideTip, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeDay(); });
  document.querySelector("main").hidden = false;
  render("");
  el("status").textContent = "Обновлено " + dateText(data.through);
}

load().catch(error => {
  console.error(error);
  el("status").textContent = "Не удалось загрузить данные. Обнови страницу.";
});
