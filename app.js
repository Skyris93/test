'use strict';

/* ---------- Daten & Speicherung ---------- */

const STORAGE_KEY = 'dienstplan.v1';
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli',
  'August', 'September', 'Oktober', 'November', 'Dezember'];

const uid = () => Math.random().toString(36).slice(2, 10);

function defaultState() {
  return {
    employees: [],
    shifts: [
      { id: uid(), name: 'Frühdienst', short: 'F', start: '06:00', end: '14:00', pause: 30, color: '#2f9e6b' },
      { id: uid(), name: 'Spätdienst', short: 'S', start: '14:00', end: '22:00', pause: 30, color: '#e08a1e' },
      { id: uid(), name: 'Nachtdienst', short: 'N', start: '22:00', end: '06:00', pause: 30, color: '#5b4bc4' },
      { id: uid(), name: 'Frei', short: '–', start: '', end: '', pause: 0, color: '#8a93a6' },
      { id: uid(), name: 'Urlaub', short: 'U', start: '', end: '', pause: 0, color: '#1f8fbf' },
      { id: uid(), name: 'Krank', short: 'K', start: '', end: '', pause: 0, color: '#d14b4b' },
    ],
    // Schlüssel: "<mitarbeiterId>|<YYYY-MM-DD>" -> schichtId
    assignments: {},
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* ignorieren, Standard verwenden */ }
  return defaultState();
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { alert('Speichern fehlgeschlagen: ' + e.message); }
}

let state = load();
let current = new Date(); current.setDate(1);
let brush = state.shifts[0]?.id ?? null; // null = Radierer

/* ---------- Hilfsfunktionen ---------- */

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const key = (empId, date) => `${empId}|${date}`;
const shiftById = (id) => state.shifts.find((s) => s.id === id);
const fmtH = (h) => (Math.round(h * 100) / 100).toLocaleString('de-DE');

function shiftHours(s) {
  if (!s || !s.start || !s.end) return 0;
  const [sh, sm] = s.start.split(':').map(Number);
  const [eh, em] = s.end.split(':').map(Number);
  let mins = (eh * 60 + em) - (sh * 60 + sm);
  if (mins <= 0) mins += 24 * 60; // über Mitternacht
  return Math.max(0, mins - (Number(s.pause) || 0)) / 60;
}

function daysInMonth(d) {
  const y = d.getFullYear(), m = d.getMonth();
  const n = new Date(y, m + 1, 0).getDate();
  return Array.from({ length: n }, (_, i) => new Date(y, m, i + 1));
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- Tabs ---------- */

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.view').forEach((v) =>
      v.classList.toggle('active', v.id === 'view-' + btn.dataset.view));
    render();
  });
});

/* ---------- Plan ---------- */

function renderBrushes() {
  const el = document.getElementById('brushes');
  if (brush && !shiftById(brush)) brush = state.shifts[0]?.id ?? null;
  el.innerHTML = state.shifts.map((s) =>
    `<button class="brush ${brush === s.id ? 'active' : ''}" data-id="${s.id}"
      style="background:${s.color};border-color:${s.color}" title="${escapeHtml(s.name)}">
      ${escapeHtml(s.short)} · ${escapeHtml(s.name)}</button>`).join('') +
    `<button class="brush eraser ${brush === null ? 'active' : ''}" data-id="">Leeren</button>`;
  el.querySelectorAll('.brush').forEach((b) =>
    b.addEventListener('click', () => { brush = b.dataset.id || null; renderBrushes(); }));
}

function renderPlan() {
  const days = daysInMonth(current);
  const todayIso = iso(new Date());
  document.getElementById('month-label').textContent = `${MONTHS[current.getMonth()]} ${current.getFullYear()}`;
  document.getElementById('plan-empty').hidden = state.employees.length > 0;

  // Soll-Stunden im Monat: Wochenstunden / 5 * Werktage (Mo–Fr)
  const workdays = days.filter((d) => d.getDay() !== 0 && d.getDay() !== 6).length;

  const dayClass = (d) => {
    const c = [];
    if (d.getDay() === 0 || d.getDay() === 6) c.push('weekend');
    if (iso(d) === todayIso) c.push('today');
    return c.join(' ');
  };

  let html = '<thead><tr><th class="name">Mitarbeiter</th>';
  for (const d of days) {
    html += `<th class="day ${dayClass(d)}">${d.getDate()}<small>${WEEKDAYS[d.getDay()]}</small></th>`;
  }
  html += '<th class="sum">Ist / Soll</th></tr></thead><tbody>';

  for (const emp of state.employees) {
    let total = 0;
    html += `<tr><td class="name">${escapeHtml(emp.name)}</td>`;
    for (const d of days) {
      const date = iso(d);
      const s = shiftById(state.assignments[key(emp.id, date)]);
      total += shiftHours(s);
      const inner = s ? `<span style="background:${s.color}" title="${escapeHtml(s.name)}">${escapeHtml(s.short)}</span>` : '';
      html += `<td class="cell ${dayClass(d)}" data-emp="${emp.id}" data-date="${date}">${inner}</td>`;
    }
    const soll = (Number(emp.hours) || 0) / 5 * workdays;
    const cls = total > soll + 0.01 ? 'over' : total < soll - 0.01 ? 'under' : '';
    html += `<td class="sum ${cls}">${fmtH(total)} / ${fmtH(soll)} h</td></tr>`;
  }
  html += '</tbody>';

  // Besetzung pro Tag (nur Schichten mit Arbeitszeit)
  const working = state.shifts.filter((s) => shiftHours(s) > 0);
  if (state.employees.length && working.length) {
    html += '<tfoot>';
    for (const s of working) {
      html += `<tr><td class="name">${escapeHtml(s.short)} – ${escapeHtml(s.name)}</td>`;
      for (const d of days) {
        const date = iso(d);
        const n = state.employees.filter((e) => state.assignments[key(e.id, date)] === s.id).length;
        html += `<td class="${dayClass(d)}">${n || ''}</td>`;
      }
      html += '<td></td></tr>';
    }
    html += '</tfoot>';
  }

  const table = document.getElementById('plan-table');
  table.innerHTML = state.employees.length ? html : '';
}

// Klick (und Ziehen mit gedrückter Maus) auf Zellen setzt die gewählte Schicht
let painting = false;
function paint(cell) {
  if (!cell || !cell.classList.contains('cell')) return;
  const k = key(cell.dataset.emp, cell.dataset.date);
  if (brush) state.assignments[k] = brush; else delete state.assignments[k];
  const s = shiftById(brush);
  cell.innerHTML = s ? `<span style="background:${s.color}" title="${escapeHtml(s.name)}">${escapeHtml(s.short)}</span>` : '';
}
const planTable = document.getElementById('plan-table');
planTable.addEventListener('mousedown', (e) => {
  const cell = e.target.closest('td.cell');
  if (!cell) return;
  e.preventDefault();
  painting = true;
  paint(cell);
});
planTable.addEventListener('mouseover', (e) => { if (painting) paint(e.target.closest('td.cell')); });
window.addEventListener('mouseup', () => {
  if (painting) { painting = false; save(); renderPlan(); }
});
// Touch: einfacher Tipp
planTable.addEventListener('touchend', (e) => {
  const cell = e.target.closest('td.cell');
  if (!cell) return;
  e.preventDefault();
  paint(cell); save(); renderPlan();
});

document.getElementById('prev-month').onclick = () => { current.setMonth(current.getMonth() - 1); renderPlan(); };
document.getElementById('next-month').onclick = () => { current.setMonth(current.getMonth() + 1); renderPlan(); };
document.getElementById('today-btn').onclick = () => { current = new Date(); current.setDate(1); renderPlan(); };
document.getElementById('print-btn').onclick = () => window.print();

document.getElementById('csv-btn').onclick = () => {
  const days = daysInMonth(current);
  const rows = [['Mitarbeiter', ...days.map((d) => `${WEEKDAYS[d.getDay()]} ${d.getDate()}.`), 'Stunden']];
  for (const emp of state.employees) {
    let total = 0;
    const cells = days.map((d) => {
      const s = shiftById(state.assignments[key(emp.id, iso(d))]);
      total += shiftHours(s);
      return s ? s.short : '';
    });
    rows.push([emp.name, ...cells, fmtH(total)]);
  }
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  download(`dienstplan-${current.getFullYear()}-${pad(current.getMonth() + 1)}.csv`, '﻿' + csv, 'text/csv');
};

/* ---------- Mitarbeiter ---------- */

function renderEmployees() {
  const list = document.getElementById('emp-list');
  list.innerHTML = state.employees.map((e, i) => `
    <li data-id="${e.id}">
      <input class="grow" data-field="name" value="${escapeHtml(e.name)}">
      <label class="meta">Soll h/Woche <input class="short" type="number" min="0" step="0.5" data-field="hours" value="${e.hours}"></label>
      <button class="icon" data-move="-1" title="Nach oben" ${i === 0 ? 'disabled' : ''}>▲</button>
      <button class="icon" data-move="1" title="Nach unten" ${i === state.employees.length - 1 ? 'disabled' : ''}>▼</button>
      <button class="icon" data-del title="Löschen">✕</button>
    </li>`).join('') || '<li class="meta">Noch keine Mitarbeiter.</li>';
}

document.getElementById('emp-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  state.employees.push({ id: uid(), name: f.name.value.trim(), hours: Number(f.hours.value) || 0 });
  save(); f.name.value = ''; f.name.focus(); renderEmployees();
});

document.getElementById('emp-list').addEventListener('change', (e) => {
  const li = e.target.closest('li'); const field = e.target.dataset.field;
  const emp = state.employees.find((x) => x.id === li?.dataset.id);
  if (!emp || !field) return;
  emp[field] = field === 'hours' ? Number(e.target.value) || 0 : e.target.value.trim();
  save();
});

document.getElementById('emp-list').addEventListener('click', (e) => {
  const li = e.target.closest('li'); if (!li) return;
  const idx = state.employees.findIndex((x) => x.id === li.dataset.id);
  if (idx < 0) return;
  if (e.target.dataset.move) {
    const to = idx + Number(e.target.dataset.move);
    [state.employees[idx], state.employees[to]] = [state.employees[to], state.employees[idx]];
  } else if ('del' in e.target.dataset) {
    const emp = state.employees[idx];
    if (!confirm(`„${emp.name}“ und alle eingetragenen Schichten löschen?`)) return;
    state.employees.splice(idx, 1);
    for (const k of Object.keys(state.assignments)) if (k.startsWith(emp.id + '|')) delete state.assignments[k];
  } else return;
  save(); renderEmployees();
});

/* ---------- Schichten ---------- */

function renderShifts() {
  const list = document.getElementById('shift-list');
  list.innerHTML = state.shifts.map((s) => `
    <li data-id="${s.id}">
      <span class="swatch" style="background:${s.color}">${escapeHtml(s.short)}</span>
      <input class="grow" data-field="name" value="${escapeHtml(s.name)}">
      <input class="short" data-field="short" maxlength="3" value="${escapeHtml(s.short)}">
      <input type="time" data-field="start" value="${s.start}">
      <input type="time" data-field="end" value="${s.end}">
      <label class="meta">Pause <input class="short" type="number" min="0" step="5" data-field="pause" value="${s.pause}"></label>
      <input type="color" data-field="color" value="${s.color}">
      <span class="meta">${fmtH(shiftHours(s))} h</span>
      <button class="icon" data-del title="Löschen">✕</button>
    </li>`).join('') || '<li class="meta">Noch keine Schichten.</li>';
}

document.getElementById('shift-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  state.shifts.push({
    id: uid(), name: f.name.value.trim(), short: f.short.value.trim(),
    start: f.start.value, end: f.end.value, pause: Number(f.pause.value) || 0, color: f.color.value,
  });
  save(); f.reset(); renderShifts();
});

document.getElementById('shift-list').addEventListener('change', (e) => {
  const li = e.target.closest('li'); const field = e.target.dataset.field;
  const s = shiftById(li?.dataset.id);
  if (!s || !field) return;
  s[field] = field === 'pause' ? Number(e.target.value) || 0 : e.target.value;
  save(); renderShifts();
});

document.getElementById('shift-list').addEventListener('click', (e) => {
  if (!('del' in e.target.dataset)) return;
  const id = e.target.closest('li').dataset.id;
  const s = shiftById(id);
  const used = Object.values(state.assignments).filter((v) => v === id).length;
  if (!confirm(`Schicht „${s.name}“ löschen?${used ? ` Sie ist ${used}× im Plan eingetragen – diese Einträge werden entfernt.` : ''}`)) return;
  state.shifts = state.shifts.filter((x) => x.id !== id);
  for (const [k, v] of Object.entries(state.assignments)) if (v === id) delete state.assignments[k];
  save(); renderShifts();
});

/* ---------- Daten ---------- */

function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

document.getElementById('export-json').onclick = () =>
  download(`dienstplan-backup-${iso(new Date())}.json`, JSON.stringify(state, null, 2), 'application/json');

document.getElementById('import-json').addEventListener('change', async (e) => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.employees) || !Array.isArray(data.shifts) || typeof data.assignments !== 'object') {
      throw new Error('Unbekanntes Format');
    }
    if (!confirm('Aktuelle Daten durch das Backup ersetzen?')) return;
    state = data; save(); render();
    alert('Backup eingespielt.');
  } catch (err) {
    alert('Import fehlgeschlagen: ' + err.message);
  } finally { e.target.value = ''; }
});

document.getElementById('reset-all').onclick = () => {
  if (!confirm('Wirklich ALLE Daten löschen? Das kann nicht rückgängig gemacht werden.')) return;
  state = defaultState(); save(); render();
};

/* ---------- Start ---------- */

function render() {
  renderBrushes();
  renderPlan();
  renderEmployees();
  renderShifts();
}
render();
