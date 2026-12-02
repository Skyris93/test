'use strict';

/* ---------- Daten & Speicherung ---------- */

const STORAGE_KEY = 'dienstplan.v2';
const NONE = '_'; // Zeile "Sonstiges" für Dienste ohne Einrichtung
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli',
  'August', 'September', 'Oktober', 'November', 'Dezember'];

const uid = () => Math.random().toString(36).slice(2, 10);

function defaultState() {
  return {
    version: 2,
    facilities: [],
    shifts: [
      { id: uid(), name: 'Frei', short: '–', start: '', end: '', pause: 0, color: '#8a93a6', facilityIds: [] },
      { id: uid(), name: 'Urlaub', short: 'U', start: '', end: '', pause: 0, color: '#1f8fbf', facilityIds: [] },
      { id: uid(), name: 'Krank', short: 'K', start: '', end: '', pause: 0, color: '#d14b4b', facilityIds: [] },
    ],
    // Schlüssel: "<einrichtungId|_>|<YYYY-MM-DD>" -> dienstId
    entries: {},
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* Standard verwenden */ }
  return defaultState();
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { alert('Speichern fehlgeschlagen: ' + e.message); }
}

let state = load();
let current = new Date(); current.setDate(1);
let activeFac = null;   // null = alle, NONE = Sonstiges, sonst Einrichtungs-ID
let brush = null;       // Dienst-ID, 'erase' oder null
let editingShift = null;

/* ---------- Hilfsfunktionen ---------- */

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const key = (facId, date) => `${facId}|${date}`;
const shiftById = (id) => state.shifts.find((s) => s.id === id);
const facById = (id) => state.facilities.find((f) => f.id === id);
const fmtH = (h) => (Math.round(h * 100) / 100).toLocaleString('de-DE');
const facName = (id) => (id === NONE ? 'Sonstiges' : facById(id)?.name ?? '?');

function shiftHours(s) {
  if (!s || !s.start || !s.end) return 0;
  const [sh, sm] = s.start.split(':').map(Number);
  const [eh, em] = s.end.split(':').map(Number);
  let mins = (eh * 60 + em) - (sh * 60 + sm);
  if (mins <= 0) mins += 24 * 60; // über Mitternacht
  return Math.max(0, mins - (Number(s.pause) || 0)) / 60;
}

// Gehört der Dienst zu dieser Zeile (Einrichtung oder Sonstiges)?
function shiftFits(s, facId) {
  if (!s) return false;
  return facId === NONE ? s.facilityIds.length === 0 : s.facilityIds.includes(facId);
}

function rows() {
  const r = state.facilities.map((f) => f.id);
  if (state.shifts.some((s) => s.facilityIds.length === 0)) r.push(NONE);
  return r;
}

function daysInMonth(d) {
  const y = d.getFullYear(), m = d.getMonth();
  const n = new Date(y, m + 1, 0).getDate();
  return Array.from({ length: n }, (_, i) => new Date(y, m, i + 1));
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

function cellHtml(s) {
  return s ? `<span style="background:${s.color}" title="${escapeHtml(s.name)}">${escapeHtml(s.short)}</span>` : '';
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

/* ---------- Auswahl: Einrichtung & Dienst ---------- */

function setActiveFac(facId) {
  activeFac = facId;
  // Passt der gewählte Dienst nicht zur Einrichtung, den ersten passenden wählen
  if (activeFac && brush !== 'erase' && !shiftFits(shiftById(brush), activeFac)) {
    brush = state.shifts.find((s) => shiftFits(s, activeFac))?.id ?? null;
  }
  renderPickers();
  renderPlan();
}

function renderPickers() {
  if (activeFac && !rows().includes(activeFac)) activeFac = null;
  if (brush && brush !== 'erase' && !shiftById(brush)) brush = null;

  const facEl = document.getElementById('fac-chips');
  facEl.innerHTML =
    `<button class="chip ${activeFac === null ? 'active' : ''}" data-fac="">Alle</button>` +
    rows().map((id) => {
      const f = facById(id);
      const color = f?.color ?? '#8a93a6';
      return `<button class="chip ${activeFac === id ? 'active' : ''}" data-fac="${id}">
        <i class="dot" style="background:${color}"></i>${escapeHtml(facName(id))}</button>`;
    }).join('');
  facEl.querySelectorAll('.chip').forEach((b) =>
    b.addEventListener('click', () => setActiveFac(b.dataset.fac || null)));

  document.body.classList.toggle('fac-selected', activeFac !== null);
  const brushEl = document.getElementById('brushes');
  brushEl.innerHTML = state.shifts.map((s) => {
    const lit = activeFac ? shiftFits(s, activeFac) : true;
    const times = s.start && s.end ? ` <small>${s.start}–${s.end}</small>` : '';
    return `<button class="brush ${brush === s.id ? 'active' : ''} ${lit ? 'lit' : 'dim'}"
      data-id="${s.id}" style="--c:${s.color}" ${lit ? '' : 'disabled'}
      title="${escapeHtml(s.name)}">${escapeHtml(s.short)} · ${escapeHtml(s.name)}${times}</button>`;
  }).join('') +
    `<button class="brush eraser ${brush === 'erase' ? 'active' : ''}" data-id="erase">Leeren</button>`;
  brushEl.querySelectorAll('.brush').forEach((b) =>
    b.addEventListener('click', () => { brush = b.dataset.id; renderPickers(); }));

  const hint = document.getElementById('plan-hint');
  const b = shiftById(brush);
  if (brush === 'erase') hint.textContent = 'Klicke auf einen Eintrag, um ihn zu entfernen.';
  else if (b) hint.textContent = `„${b.name}“ gewählt – klicke in der passenden Zeile auf die Tage.`;
  else hint.textContent = 'Wähle eine Einrichtung und einen Dienst, dann klicke auf die Tage.';
}

/* ---------- Plan ---------- */

function renderPlan() {
  const days = daysInMonth(current);
  const todayIso = iso(new Date());
  const rowIds = rows();
  document.getElementById('month-label').textContent = `${MONTHS[current.getMonth()]} ${current.getFullYear()}`;
  const empty = state.facilities.length === 0;
  document.getElementById('plan-empty').hidden = !empty;

  // Tage mit mehr als einem Arbeitsdienst markieren
  const workCount = {};
  for (const [k, sid] of Object.entries(state.entries)) {
    if (shiftHours(shiftById(sid)) > 0) {
      const date = k.split('|')[1];
      workCount[date] = (workCount[date] || 0) + 1;
    }
  }

  const dayClass = (d) => {
    const c = [];
    if (d.getDay() === 0 || d.getDay() === 6) c.push('weekend');
    if (iso(d) === todayIso) c.push('today');
    return c.join(' ');
  };

  let html = '<thead><tr><th class="name">Einrichtung</th>';
  for (const d of days) {
    const date = iso(d);
    const conflict = workCount[date] > 1;
    html += `<th class="day ${dayClass(d)} ${conflict ? 'conflict' : ''}"
      ${conflict ? 'title="Mehrere Dienste an diesem Tag"' : ''}>${d.getDate()}<small>${WEEKDAYS[d.getDay()]}</small></th>`;
  }
  html += '<th class="sum">Stunden</th></tr></thead><tbody>';

  let grand = 0, grandCount = 0;
  for (const facId of rowIds) {
    const f = facById(facId);
    let total = 0, count = 0;
    const rowCls = activeFac === null ? '' : activeFac === facId ? 'row-active' : 'row-dim';
    html += `<tr class="${rowCls}"><th class="name" data-fac="${facId}" scope="row">
      <i class="dot" style="background:${f?.color ?? '#8a93a6'}"></i>${escapeHtml(facName(facId))}</th>`;
    for (const d of days) {
      const date = iso(d);
      const s = shiftById(state.entries[key(facId, date)]);
      if (s) { total += shiftHours(s); if (shiftHours(s) > 0) count++; }
      html += `<td class="cell ${dayClass(d)}" data-fac="${facId}" data-date="${date}">${cellHtml(s)}</td>`;
    }
    grand += total; grandCount += count;
    html += `<td class="sum">${fmtH(total)} h${count ? ` <small>(${count})</small>` : ''}</td></tr>`;
  }
  html += '</tbody>';
  html += `<tfoot><tr><th class="name">Gesamt</th><td colspan="${days.length}"></td>
    <td class="sum"><b>${fmtH(grand)} h</b> <small>(${grandCount} Dienste)</small></td></tr></tfoot>`;

  document.getElementById('plan-table').innerHTML = empty && rowIds.length === 0 ? '' : html;
}

function paint(cell) {
  if (!cell || !cell.classList.contains('cell')) return false;
  const facId = cell.dataset.fac, date = cell.dataset.date;
  const k = key(facId, date);
  if (brush === 'erase') {
    delete state.entries[k];
  } else {
    const s = shiftById(brush);
    if (!s) { setActiveFac(facId); toast(`Wähle einen Dienst für ${facName(facId)}.`); return false; }
    if (!shiftFits(s, facId)) {
      toast(`„${s.name}“ ist ${facId === NONE ? 'einer Einrichtung zugeordnet' : `nicht für ${facName(facId)} angelegt`}.`);
      return false;
    }
    state.entries[k] = s.id;
  }
  cell.innerHTML = cellHtml(shiftById(state.entries[k]));
  return true;
}

// Klick oder Ziehen mit gedrückter Maus
const planTable = document.getElementById('plan-table');
let painting = false, changed = false;
planTable.addEventListener('mousedown', (e) => {
  const head = e.target.closest('th.name[data-fac]');
  if (head) { setActiveFac(activeFac === head.dataset.fac ? null : head.dataset.fac); return; }
  const cell = e.target.closest('td.cell');
  if (!cell) return;
  e.preventDefault();
  painting = true;
  changed = paint(cell) || changed;
});
planTable.addEventListener('mouseover', (e) => {
  if (painting) changed = paint(e.target.closest('td.cell')) || changed;
});
window.addEventListener('mouseup', () => {
  if (!painting) return;
  painting = false;
  if (changed) { save(); renderPlan(); }
  changed = false;
});
planTable.addEventListener('touchend', (e) => {
  const head = e.target.closest('th.name[data-fac]');
  if (head) { e.preventDefault(); setActiveFac(activeFac === head.dataset.fac ? null : head.dataset.fac); return; }
  const cell = e.target.closest('td.cell');
  if (!cell) return;
  e.preventDefault();
  if (paint(cell)) { save(); renderPlan(); }
});

document.getElementById('prev-month').onclick = () => { current.setMonth(current.getMonth() - 1); renderPlan(); };
document.getElementById('next-month').onclick = () => { current.setMonth(current.getMonth() + 1); renderPlan(); };
document.getElementById('today-btn').onclick = () => { current = new Date(); current.setDate(1); renderPlan(); };
document.getElementById('print-btn').onclick = () => window.print();

// CSV: chronologische Liste aller Dienste des Monats (gut als Stundennachweis)
document.getElementById('csv-btn').onclick = () => {
  const rowsOut = [['Datum', 'Tag', 'Einrichtung', 'Dienst', 'Beginn', 'Ende', 'Pause (min)', 'Stunden']];
  for (const d of daysInMonth(current)) {
    const date = iso(d);
    for (const facId of rows()) {
      const s = shiftById(state.entries[key(facId, date)]);
      if (!s) continue;
      rowsOut.push([d.toLocaleDateString('de-DE'), WEEKDAYS[d.getDay()], facName(facId), s.name,
        s.start, s.end, s.pause, fmtH(shiftHours(s))]);
    }
  }
  const csv = rowsOut.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  download(`dienste-${current.getFullYear()}-${pad(current.getMonth() + 1)}.csv`, '﻿' + csv, 'text/csv');
};

/* ---------- Dienste ---------- */

const shiftForm = document.getElementById('shift-form');

function renderShiftFacBoxes(selected = []) {
  const el = document.getElementById('shift-fac-boxes');
  el.innerHTML = state.facilities.length
    ? state.facilities.map((f) => `<label class="check">
        <input type="checkbox" value="${f.id}" ${selected.includes(f.id) ? 'checked' : ''}>
        <i class="dot" style="background:${f.color}"></i>${escapeHtml(f.name)}</label>`).join('')
    : '<span class="hint">Noch keine Einrichtungen angelegt.</span>';
}

function resetShiftForm() {
  editingShift = null;
  shiftForm.reset();
  document.getElementById('shift-form-title').textContent = 'Neuer Dienst';
  document.getElementById('shift-submit').textContent = 'Dienst anlegen';
  document.getElementById('shift-cancel').hidden = true;
  renderShiftFacBoxes(activeFac && activeFac !== NONE ? [activeFac] : []);
}

function renderShifts() {
  const list = document.getElementById('shift-list');
  list.innerHTML = state.shifts.map((s, i) => {
    const facs = s.facilityIds.map((id) => facById(id)).filter(Boolean);
    const tags = facs.length
      ? facs.map((f) => `<span class="tag"><i class="dot" style="background:${f.color}"></i>${escapeHtml(f.name)}</span>`).join('')
      : '<span class="tag muted">Sonstiges</span>';
    const times = s.start && s.end ? `${s.start}–${s.end}${s.pause ? `, ${s.pause} min Pause` : ''}` : 'ohne Uhrzeit';
    return `<li data-id="${s.id}" class="${editingShift === s.id ? 'editing' : ''}">
      <span class="swatch" style="background:${s.color}">${escapeHtml(s.short)}</span>
      <div class="grow">
        <b>${escapeHtml(s.name)}</b> <span class="meta">${times} · ${fmtH(shiftHours(s))} h</span>
        <div class="tags">${tags}</div>
      </div>
      <button class="icon" data-move="-1" title="Nach oben" ${i === 0 ? 'disabled' : ''}>▲</button>
      <button class="icon" data-move="1" title="Nach unten" ${i === state.shifts.length - 1 ? 'disabled' : ''}>▼</button>
      <button class="secondary small" data-edit>Bearbeiten</button>
      <button class="icon" data-del title="Löschen">✕</button>
    </li>`;
  }).join('') || '<li class="meta">Noch keine Dienste.</li>';
}

shiftForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = shiftForm;
  const facilityIds = [...document.querySelectorAll('#shift-fac-boxes input:checked')].map((c) => c.value);
  const data = {
    name: f.name.value.trim(), short: f.short.value.trim(),
    start: f.start.value, end: f.end.value, pause: Number(f.pause.value) || 0,
    color: f.color.value, facilityIds,
  };
  if (editingShift) {
    const s = shiftById(editingShift);
    // Einträge in Einrichtungen entfernen, zu denen der Dienst nicht mehr gehört
    const removed = Object.entries(state.entries).filter(([k, v]) => v === s.id && !shiftFits({ ...data }, k.split('|')[0]));
    if (removed.length && !confirm(`${removed.length} Eintrag/Einträge im Plan passen nicht mehr zu den gewählten Einrichtungen und werden entfernt. Fortfahren?`)) return;
    removed.forEach(([k]) => delete state.entries[k]);
    Object.assign(s, data);
    toast('Dienst gespeichert.');
  } else {
    state.shifts.push({ id: uid(), ...data });
    toast('Dienst angelegt.');
  }
  save(); resetShiftForm(); renderShifts();
});

document.getElementById('shift-cancel').onclick = () => { resetShiftForm(); renderShifts(); };

document.getElementById('shift-list').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-id]'); if (!li) return;
  const idx = state.shifts.findIndex((x) => x.id === li.dataset.id);
  const s = state.shifts[idx];
  const btn = e.target.closest('button'); if (!btn) return;
  if (btn.dataset.move) {
    const to = idx + Number(btn.dataset.move);
    [state.shifts[idx], state.shifts[to]] = [state.shifts[to], state.shifts[idx]];
  } else if ('edit' in btn.dataset) {
    editingShift = s.id;
    const f = shiftForm;
    f.name.value = s.name; f.short.value = s.short; f.start.value = s.start; f.end.value = s.end;
    f.pause.value = s.pause; f.color.value = s.color;
    renderShiftFacBoxes(s.facilityIds);
    document.getElementById('shift-form-title').textContent = `Dienst bearbeiten: ${s.name}`;
    document.getElementById('shift-submit').textContent = 'Speichern';
    document.getElementById('shift-cancel').hidden = false;
    renderShifts();
    f.scrollIntoView({ behavior: 'smooth' });
    return;
  } else if ('del' in btn.dataset) {
    const used = Object.values(state.entries).filter((v) => v === s.id).length;
    if (!confirm(`Dienst „${s.name}“ löschen?${used ? ` Er ist ${used}× im Plan eingetragen – diese Einträge werden entfernt.` : ''}`)) return;
    state.shifts.splice(idx, 1);
    for (const [k, v] of Object.entries(state.entries)) if (v === s.id) delete state.entries[k];
    if (editingShift === s.id) resetShiftForm();
  } else return;
  save(); renderShifts();
});

/* ---------- Einrichtungen ---------- */

function renderFacilities() {
  const list = document.getElementById('fac-list');
  list.innerHTML = state.facilities.map((f, i) => {
    const n = state.shifts.filter((s) => s.facilityIds.includes(f.id)).length;
    return `<li data-id="${f.id}">
      <input type="color" data-field="color" value="${f.color}" aria-label="Farbe">
      <input class="grow" data-field="name" value="${escapeHtml(f.name)}">
      <input class="grow" data-field="note" value="${escapeHtml(f.note)}" placeholder="Station / Adresse">
      <span class="meta">${n} Dienst${n === 1 ? '' : 'e'}</span>
      <button class="icon" data-move="-1" title="Nach oben" ${i === 0 ? 'disabled' : ''}>▲</button>
      <button class="icon" data-move="1" title="Nach unten" ${i === state.facilities.length - 1 ? 'disabled' : ''}>▼</button>
      <button class="icon" data-del title="Löschen">✕</button>
    </li>`;
  }).join('') || '<li class="meta">Noch keine Einrichtungen.</li>';
}

document.getElementById('fac-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  state.facilities.push({ id: uid(), name: f.name.value.trim(), note: f.note.value.trim(), color: f.color.value });
  save(); f.name.value = ''; f.note.value = ''; f.name.focus(); renderFacilities();
});

document.getElementById('fac-list').addEventListener('change', (e) => {
  const li = e.target.closest('li'); const field = e.target.dataset.field;
  const fac = facById(li?.dataset.id);
  if (!fac || !field) return;
  fac[field] = field === 'color' ? e.target.value : e.target.value.trim();
  save();
});

document.getElementById('fac-list').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-id]'); if (!li) return;
  const btn = e.target.closest('button'); if (!btn) return;
  const idx = state.facilities.findIndex((x) => x.id === li.dataset.id);
  if (btn.dataset.move) {
    const to = idx + Number(btn.dataset.move);
    [state.facilities[idx], state.facilities[to]] = [state.facilities[to], state.facilities[idx]];
  } else if ('del' in btn.dataset) {
    const fac = state.facilities[idx];
    if (!confirm(`Einrichtung „${fac.name}“ löschen? Alle Plan-Einträge dort werden entfernt.`)) return;
    state.facilities.splice(idx, 1);
    for (const k of Object.keys(state.entries)) if (k.startsWith(fac.id + '|')) delete state.entries[k];
    for (const s of state.shifts) s.facilityIds = s.facilityIds.filter((id) => id !== fac.id);
  } else return;
  save(); renderFacilities();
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
    if (!Array.isArray(data.facilities) || !Array.isArray(data.shifts) || typeof data.entries !== 'object') {
      throw new Error('Unbekanntes Format');
    }
    if (!confirm('Aktuelle Daten durch das Backup ersetzen?')) return;
    state = data; save(); render();
    toast('Backup eingespielt.');
  } catch (err) {
    alert('Import fehlgeschlagen: ' + err.message);
  } finally { e.target.value = ''; }
});

document.getElementById('reset-all').onclick = () => {
  if (!confirm('Wirklich ALLE Daten löschen? Das kann nicht rückgängig gemacht werden.')) return;
  state = defaultState(); activeFac = null; brush = null; save(); render();
};

/* ---------- Start ---------- */

function render() {
  renderPickers();
  renderPlan();
  if (!editingShift) resetShiftForm();
  renderShifts();
  renderFacilities();
}
render();
