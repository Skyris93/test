'use strict';

/* ---------- Daten & Speicherung ---------- */

const STORAGE_KEY = 'dienstplan.v3';
const NONE = '_'; // "Frei / Urlaub / Krank" – Dienste ohne Einrichtung
const NONE_LABEL = 'Frei / Urlaub / Krank';
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli',
  'August', 'September', 'Oktober', 'November', 'Dezember'];

const uid = () => Math.random().toString(36).slice(2, 10);

function defaultState() {
  return {
    version: 3,
    facilities: [],
    shifts: [
      { id: uid(), name: 'Frei', short: '–', start: '', end: '', pause: 0, color: '#8a93a6', facilityIds: [] },
      { id: uid(), name: 'Urlaub', short: 'U', start: '', end: '', pause: 0, credit: 6, color: '#1f8fbf', facilityIds: [] },
      { id: uid(), name: 'Krank', short: 'K', start: '', end: '', pause: 0, credit: 6, color: '#d14b4b', facilityIds: [] },
    ],
    // { id, date: 'YYYY-MM-DD', facilityId: <id> | null, shiftId }
    entries: [],
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
    // Daten der Vorversion übernehmen
    const old = localStorage.getItem('dienstplan.v2');
    if (old) {
      const o = JSON.parse(old);
      return {
        version: 3, facilities: o.facilities, shifts: o.shifts,
        entries: Object.entries(o.entries || {}).map(([k, shiftId]) => {
          const [fac, date] = k.split('|');
          return { id: uid(), date, facilityId: fac === NONE ? null : fac, shiftId };
        }),
      };
    }
  } catch (e) { /* Standard verwenden */ }
  return defaultState();
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { toast('Speichern fehlgeschlagen: ' + e.message); }
}

let state = migrate(load());

// Ältere Daten: Urlaub/Krank ohne Gutschrift bekommen 6 Stunden
function migrate(st) {
  for (const s of st.shifts) {
    if (s.credit === undefined) s.credit = (!s.start && /^(urlaub|krank)$/i.test(s.name.trim())) ? 6 : 0;
    if (s.workdaysOnly === undefined) s.workdaysOnly = !s.start && /^urlaub$/i.test(s.name.trim());
  }
  st.settings ||= { state: '' };
  return st;
}
let current = new Date(); current.setDate(1);
let activeFac = null;      // in der Seitenleiste gewählte Zeile: Einrichtungs-ID oder 'abs:<DienstID>' (Urlaub, Krank …)
let editingShift = null;

/* ---------- Hilfsfunktionen ---------- */

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const shiftById = (id) => state.shifts.find((s) => s.id === id);
const facById = (id) => state.facilities.find((f) => f.id === id);
const facKey = (e) => e.facilityId ?? NONE;
const facName = (id) => (id === NONE || id == null ? NONE_LABEL : facById(id)?.name ?? '?');
const facColor = (id) => (id === NONE || id == null ? '#8a93a6' : facById(id)?.color ?? '#8a93a6');
// Seitenleiste: Abwesenheiten (Urlaub, Krank …) sind eigene Kategorien mit dem Schlüssel "abs:<DienstID>"
const ABS = 'abs:';
const isAbs = (k) => typeof k === 'string' && k.startsWith(ABS);
const matchesKey = (e, k) => (isAbs(k) ? e.facilityId == null && ABS + e.shiftId === k : e.facilityId === k);
const keyName = (k) => (isAbs(k) ? shiftById(k.slice(ABS.length))?.name ?? '?' : facName(k));
const keyColor = (k) => (isAbs(k) ? shiftById(k.slice(ABS.length))?.color ?? '#8a93a6' : facColor(k));
// Lesbare Schriftfarbe zur Hintergrundfarbe: dunkel auf hellen Farben, weiß auf dunklen
function textOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16 & 255) + 0.7152 * lin(n >> 8 & 255) + 0.0722 * lin(n & 255);
  // Weiß, solange es ausreichend Kontrast hat (≥ 3:1), sonst dunkle Schrift
  return 1.05 / (L + 0.05) >= 3 ? '#fff' : '#1d2330';
}
const fg = (hex) => `color:${textOn(hex)}`;
// Hintergrund für weiße Schrift: helle Farben so weit abdunkeln, bis Weiß gut lesbar ist (Kontrast ≥ 3:1)
function bgForWhite(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex;
  const n = parseInt(m[1], 16); let rgb = [n >> 16 & 255, n >> 8 & 255, n & 255];
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = (r) => 0.2126 * lin(r[0]) + 0.7152 * lin(r[1]) + 0.0722 * lin(r[2]);
  for (let f = 1; f > 0.2 && 1.05 / (lum(rgb) + 0.05) < 3; f -= 0.04) {
    rgb = [n >> 16 & 255, n >> 8 & 255, n & 255].map((c) => Math.round(c * f));
  }
  return '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');
}
const fmtH = (h) => (Math.round(h * 100) / 100).toLocaleString('de-DE');
// Stunden und Minuten, z. B. 8,25 → "8 Std. 15 Min."
function fmtHM(h) {
  const total = Math.round(h * 60), hh = Math.floor(total / 60), mm = total % 60;
  return mm ? `${hh} Std. ${mm} Min.` : `${hh} Std.`;
}
// Dezimal plus Stunden/Minuten, z. B. "8,25 h (8 Std. 15 Min.)"; bei vollen Stunden nur "8 h"
const fmtBoth = (h) => (Math.round(h * 60) % 60 ? `${fmtH(h)} h (${fmtHM(h)})` : `${fmtH(h)} h`);
const hmLine = (h) => (Math.round(h * 60) % 60 ? `<span class="hm">${fmtHM(h)}</span>` : '');
const monthPrefix = () => `${current.getFullYear()}-${pad(current.getMonth() + 1)}`;
const monthEntries = () => state.entries.filter((e) => e.date.startsWith(monthPrefix()));

// Arbeitsdienst = Dienst mit Uhrzeiten (zählt als „Dienst“)
const isWork = (s) => !!(s && s.start && s.end);

// Stunden eines Dienstes: aus den Zeiten, sonst die Gutschrift (z. B. Urlaub/Krank = 6 h)
function shiftHours(s) {
  if (!s) return 0;
  if (!isWork(s)) return Number(s.credit) || 0;
  const [sh, sm] = s.start.split(':').map(Number);
  const [eh, em] = s.end.split(':').map(Number);
  let mins = (eh * 60 + em) - (sh * 60 + sm);
  if (mins <= 0) mins += 24 * 60; // über Mitternacht
  return Math.max(0, mins - (Number(s.pause) || 0)) / 60;
}

/* ---------- Feiertage ---------- */

const STATES = {
  '': 'nur bundesweite Feiertage', BW: 'Baden-Württemberg', BY: 'Bayern', BE: 'Berlin', BB: 'Brandenburg',
  HB: 'Bremen', HH: 'Hamburg', HE: 'Hessen', MV: 'Mecklenburg-Vorpommern', NI: 'Niedersachsen',
  NW: 'Nordrhein-Westfalen', RP: 'Rheinland-Pfalz', SL: 'Saarland', SN: 'Sachsen', ST: 'Sachsen-Anhalt',
  SH: 'Schleswig-Holstein', TH: 'Thüringen',
};

function easter(y) { // Gauß'sche Osterformel (gregorianisch)
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}

const holidayCache = {};
function holidays(y) {
  const st = state.settings?.state || '';
  const ck = y + st;
  if (holidayCache[ck]) return holidayCache[ck];
  const E = easter(y);
  const off = (n) => iso(new Date(E.getFullYear(), E.getMonth(), E.getDate() + n));
  const fix = (m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const in_ = (...list) => list.includes(st);
  const h = {
    [fix(1, 1)]: 'Neujahr', [off(-2)]: 'Karfreitag', [off(1)]: 'Ostermontag', [fix(5, 1)]: 'Tag der Arbeit',
    [off(39)]: 'Christi Himmelfahrt', [off(50)]: 'Pfingstmontag', [fix(10, 3)]: 'Tag der Deutschen Einheit',
    [fix(12, 25)]: '1. Weihnachtstag', [fix(12, 26)]: '2. Weihnachtstag',
  };
  if (in_('BW', 'BY', 'ST')) h[fix(1, 6)] = 'Heilige Drei Könige';
  if (in_('BE', 'MV')) h[fix(3, 8)] = 'Internationaler Frauentag';
  if (in_('BW', 'BY', 'HE', 'NW', 'RP', 'SL')) h[off(60)] = 'Fronleichnam';
  if (in_('SL')) h[fix(8, 15)] = 'Mariä Himmelfahrt';
  if (in_('TH')) h[fix(9, 20)] = 'Weltkindertag';
  if (in_('BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH')) h[fix(10, 31)] = 'Reformationstag';
  if (in_('BW', 'BY', 'NW', 'RP', 'SL')) h[fix(11, 1)] = 'Allerheiligen';
  if (in_('SN')) { // Buß- und Bettag: Mittwoch vor dem 23. November
    const d = new Date(y, 10, 22); while (d.getDay() !== 3) d.setDate(d.getDate() - 1);
    h[iso(d)] = 'Buß- und Bettag';
  }
  return (holidayCache[ck] = h);
}
const holidayName = (date) => holidays(Number(date.slice(0, 4)))[date];
function isWorkday(date) {
  const wd = parseIso(date).getDay();
  return wd !== 0 && wd !== 6 && !holidayName(date);
}

// Stunden eines Eintrags: wie der Dienst, aber "nur Werktage"-Dienste (Urlaub) zählen am Wochenende/Feiertag 0 h
function entryHours(e) {
  const s = shiftById(e.shiftId);
  if (!s) return 0;
  if (!isWork(s) && s.workdaysOnly && !isWorkday(e.date)) return 0;
  return shiftHours(s);
}

function shiftFits(s, facId) {
  if (!s) return false;
  return facId === NONE ? s.facilityIds.length === 0 : s.facilityIds.includes(facId);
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

// Eigene Bestätigung (funktioniert auch dort, wo confirm() blockiert ist)
function askConfirm(message, okLabel = 'Löschen') {
  const d = document.getElementById('confirm-dialog');
  document.getElementById('confirm-text').textContent = message;
  const ok = document.getElementById('confirm-ok');
  ok.textContent = okLabel;
  return new Promise((resolve) => {
    const done = (v) => { d.close(); ok.onclick = null; d.onclose = null; resolve(v); };
    ok.onclick = () => done(true);
    document.getElementById('confirm-cancel').onclick = () => done(false);
    d.onclose = () => resolve(false);
    d.showModal();
  });
}

// Läuft die App eingebettet (z. B. als Seite auf claude.ai)? Dann sind Downloads und Drucken gesperrt.
const EMBEDDED = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();

async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch (e) { showText(text); }
}
function showText(text) {
  const ta = document.getElementById('backup-text');
  ta.value = text; ta.focus(); ta.select();
  toast('Text markiert – bitte kopieren.');
}

function stats(entries) {
  let hours = 0, count = 0;
  for (const e of entries) {
    const s = shiftById(e.shiftId);
    hours += entryHours(e); if (isWork(s)) count++;
  }
  return { hours, count };
}

// Einrichtungen: zuerst nach Anzahl Dienste im angezeigten Monat (absteigend), dann alphabetisch
function sortedFacilities() {
  const counts = {};
  for (const e of monthEntries()) {
    if (e.facilityId && isWork(shiftById(e.shiftId))) counts[e.facilityId] = (counts[e.facilityId] || 0) + 1;
  }
  return state.facilities.slice().sort((a, b) =>
    (counts[b.id] || 0) - (counts[a.id] || 0) ||
    a.name.localeCompare(b.name, 'de', { sensitivity: 'base', numeric: true }));
}

function sortEntries(list) {
  return list.slice().sort((a, b) =>
    (shiftById(a.shiftId)?.start || '99').localeCompare(shiftById(b.shiftId)?.start || '99'));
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

/* ---------- Seitenleiste: Einrichtungen ---------- */

function renderSidebar() {
  const entries = monthEntries();
  const ids = sortedFacilities().map((f) => f.id);
  // Urlaub, Krank usw. als eigene Zeilen – nur Abwesenheiten mit Stunden (Frei erscheint hier nicht)
  for (const s of state.shifts) {
    if (s.facilityIds.length === 0 && !isWork(s) && Number(s.credit) > 0 &&
        entries.some((e) => e.facilityId == null && e.shiftId === s.id)) ids.push(ABS + s.id);
  }
  if (activeFac && !ids.includes(activeFac)) activeFac = null;

  const list = document.getElementById('fac-side');
  list.innerHTML = ids.map((id) => {
    const mine = entries.filter((e) => matchesKey(e, id));
    const { hours, count } = stats(mine);
    const f = facById(id);
    const sub = isAbs(id)
      ? `${hours ? `<b>${fmtH(hours)} h</b> · ` : ''}${mine.length} Tag${mine.length === 1 ? '' : 'e'}${hmLine(hours)}`
      : `<b>${fmtH(hours)} h</b> · ${count} Dienst${count === 1 ? '' : 'e'}${hmLine(hours)}`;
    return `<li>
      <button class="fac-item ${activeFac === id ? 'active' : ''} ${activeFac && activeFac !== id ? 'faded' : ''}"
        data-fac="${id}" style="--fc:${keyColor(id)}">
        <i class="dot"></i>
        <span class="fac-text">
          <span class="fac-name">${escapeHtml(keyName(id))}</span>
          ${f?.note ? `<span class="fac-note">${escapeHtml(f.note)}</span>` : ''}
        </span>
        <span class="fac-stats">${sub}</span>
      </button></li>`;
  }).join('') || '<li class="empty">Noch keine Einrichtungen.<br>Tippe auf „+ Neu“.</li>';

  const total = stats(entries);
  const absence = stats(entries.filter((e) => !isWork(shiftById(e.shiftId)))).hours;
  const split = state.facilities.filter((f) => entries.some((e) => e.facilityId === f.id)).length;
  document.getElementById('fac-total').innerHTML = `
    <span>Gesamt ${MONTHS[current.getMonth()]}</span>
    <b>${fmtH(total.hours)} h</b>
    ${Math.round(total.hours * 60) % 60 ? `<small class="hm-total">= ${fmtHM(total.hours)}</small>` : ''}
    <small>${total.count} Dienst${total.count === 1 ? '' : 'e'}${split > 1 ? ` in ${split} Einrichtungen` : ''}${
      absence ? ` + ${fmtBoth(absence)} Urlaub/Krank` : ''}</small>
    ${activeFac ? '<button class="link" id="show-all">Alle anzeigen</button>' : ''}`;
  document.getElementById('show-all')?.addEventListener('click', () => { activeFac = null; renderPlan(); });
}

document.getElementById('fac-side').addEventListener('click', (e) => {
  const btn = e.target.closest('.fac-item'); if (!btn) return;
  activeFac = activeFac === btn.dataset.fac ? null : btn.dataset.fac;
  renderPlan();
});

/* ---------- Kalender ---------- */

function renderCalendar() {
  document.getElementById('month-label').textContent = `${MONTHS[current.getMonth()]} ${current.getFullYear()}`;
  const y = current.getFullYear(), m = current.getMonth();
  const n = new Date(y, m + 1, 0).getDate();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Montag = 0
  const todayIso = iso(new Date());

  const byDate = {};
  for (const e of monthEntries()) (byDate[e.date] ||= []).push(e);

  let html = '';
  for (let i = 0; i < lead; i++) html += '<div class="day blank"></div>';
  for (let d = 1; d <= n; d++) {
    const date = `${y}-${pad(m + 1)}-${pad(d)}`;
    const wd = new Date(y, m, d).getDay();
    const list = sortEntries(byDate[date] || []);
    const hit = activeFac && list.some((e) => matchesKey(e, activeFac));
    const working = list.filter((e) => isWork(shiftById(e.shiftId))).length;
    const cls = ['day'];
    const hol = holidayName(date);
    if (wd === 0 || wd === 6 || hol) cls.push('weekend');
    if (hol) cls.push('holiday');
    if (date === todayIso) cls.push('today');
    if (hit) cls.push('hit');
    if (activeFac && list.length && !hit) cls.push('faded');
    if (working > 1) cls.push('conflict');

    const pills = list.map((e) => {
      const s = shiftById(e.shiftId); if (!s) return '';
      const match = !activeFac || matchesKey(e, activeFac);
      const times = s.start && s.end ? `<span class="t">${s.start}–${s.end}</span>` : '';
      return `<span class="pill ${match ? '' : 'dim'}" style="--c:${s.color};--fc:${facColor(e.facilityId)};--cb:${bgForWhite(s.color)}"
        title="${escapeHtml(`${s.name} · ${facName(e.facilityId)}${e.wb ? ` · Wohnbereich ${e.wb}` : ''}`)}">
        <i class="fdot"></i><b>${escapeHtml(s.short)}</b>${e.wb ? `<span class="wb">${escapeHtml(e.wb)}</span>` : ''}${times}</span>`;
    }).join('');

    html += `<button class="${cls.join(' ')}" data-date="${date}" style="--fc:${keyColor(activeFac)}"
      ${working > 1 ? 'title="Mehrere Dienste an diesem Tag"' : ''}>
      <span class="num">${d}</span>${hol ? `<span class="hol" title="${escapeHtml(hol)}">${escapeHtml(hol)}</span>` : ''}<span class="pills">${pills}</span></button>`;
  }
  const trail = (7 - ((lead + n) % 7)) % 7;
  for (let i = 0; i < trail; i++) html += '<div class="day blank"></div>';
  document.getElementById('calendar').innerHTML = html;
}

document.getElementById('calendar').addEventListener('click', (e) => {
  const day = e.target.closest('button.day');
  if (day) openDay(day.dataset.date);
});

// Aufschlüsselung: welche Dienste wie oft und mit wie vielen Stunden – für die gewählte Zeile, sonst für alle
function renderBreakdown() {
  const entries = monthEntries().filter((e) => (activeFac ? matchesKey(e, activeFac) : true));
  const byShift = new Map();
  for (const e of entries) {
    const s = shiftById(e.shiftId); if (!s) continue;
    const row = byShift.get(s.id) || { s, count: 0, hours: 0 };
    row.count++; row.hours += entryHours(e);
    byShift.set(s.id, row);
  }
  const rows = [...byShift.values()]
    .filter((r) => r.hours > 0 || isWork(r.s))
    .sort((a, b) => b.count - a.count || a.s.name.localeCompare(b.s.name, 'de'));
  document.getElementById('breakdown-title').textContent =
    activeFac ? `Dienste: ${keyName(activeFac)}` : 'Dienste: alle Einrichtungen';
  document.getElementById('breakdown-list').innerHTML = rows.map(({ s, count, hours }) => `
    <li>
      <span class="swatch sm" style="background:${s.color};${fg(s.color)}">${escapeHtml(s.short)}</span>
      <span class="bd-name">${escapeHtml(s.name)}${isWork(s) ? `<small>${s.start}–${s.end}</small>` : ''}</span>
      <span class="bd-count">${count}×</span>
      <span class="bd-hours"><b>${fmtH(hours)} h</b>${hmLine(hours)}</span>
    </li>`).join('') || '<li class="empty">Keine Dienste in diesem Monat.</li>';
}

function renderPlan() { renderSidebar(); renderBreakdown(); renderCalendar(); }

document.getElementById('prev-month').onclick = () => { current.setMonth(current.getMonth() - 1); renderPlan(); };
document.getElementById('next-month').onclick = () => { current.setMonth(current.getMonth() + 1); renderPlan(); };
document.getElementById('today-btn').onclick = () => { current = new Date(); current.setDate(1); renderPlan(); };
document.getElementById('print-btn').onclick = () => window.print();

// Wischen links/rechts wechselt den Monat
(() => {
  const cal = document.getElementById('calendar');
  let x0 = null, y0 = null;
  cal.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  cal.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      current.setMonth(current.getMonth() + (dx < 0 ? 1 : -1)); renderPlan();
    }
    x0 = null;
  });
})();

// CSV: chronologische Liste aller Dienste des Monats
document.getElementById('csv-btn').onclick = () => {
  const rows = [['Datum', 'Tag', 'Einrichtung', 'Dienst', 'Beginn', 'Ende', 'Pause (min)', 'Stunden', 'Std:Min', 'Wohnbereich']];
  const list = monthEntries().sort((a, b) => a.date.localeCompare(b.date));
  for (const e of list) {
    const s = shiftById(e.shiftId); if (!s) continue;
    const d = parseIso(e.date);
    rows.push([d.toLocaleDateString('de-DE'), WEEKDAYS[d.getDay()], facName(e.facilityId), s.name,
      s.start, s.end, s.pause, fmtH(entryHours(e)), (() => { const t = Math.round(entryHours(e) * 60); return `${Math.floor(t / 60)}:${pad(t % 60)}`; })(), e.wb || '']);
  }
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  if (EMBEDDED) copyText(csv, 'Dienstliste kopiert (CSV).');
  else download(`dienste-${monthPrefix()}.csv`, '﻿' + csv, 'text/csv');
};

/* ---------- Tag-Dialog ---------- */

const dlg = document.getElementById('day-dialog');
let dlgDate = null, dlgFac = null, dlgShift = null;

function openDay(date) {
  dlgDate = date;
  dlgFac = isAbs(activeFac) ? NONE : activeFac;
  dlgShift = isAbs(activeFac) ? activeFac.slice(ABS.length) : null;
  document.getElementById('dlg-wb').value = '';
  hideInlineForms();
  renderDialog();
  dlg.showModal();
}

function hideInlineForms() {
  document.getElementById('dlg-new-fac').hidden = true;
  document.getElementById('dlg-new-shift').hidden = true;
}

function renderDialog() {
  const d = parseIso(dlgDate);
  document.getElementById('dlg-title').textContent =
    `${WEEKDAYS_LONG[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}` +
    (holidayName(dlgDate) ? ` · ${holidayName(dlgDate)}` : '');

  // vorhandene Einträge
  const list = sortEntries(state.entries.filter((e) => e.date === dlgDate));
  document.getElementById('dlg-entries').innerHTML = list.map((e) => {
    const s = shiftById(e.shiftId); if (!s) return '';
    const times = isWork(s) ? `${s.start}–${s.end} · ${fmtBoth(shiftHours(s))}`
      : shiftHours(s) ? `${fmtBoth(entryHours(e))}${entryHours(e) !== shiftHours(s) ? ` (${holidayName(e.date) || 'Wochenende'})` : ''}` : '';
    return `<li>
      <span class="swatch" style="background:${s.color};${fg(s.color)}">${escapeHtml(s.short)}</span>
      <span class="grow"><b>${escapeHtml(s.name)}</b><br>
        <span class="meta"><i class="dot" style="background:${facColor(e.facilityId)}"></i>${escapeHtml(facName(e.facilityId))}${times ? ' · ' + times : ''}</span></span>
      ${e.facilityId ? `<label class="wb-mini" title="Wohnbereich">WB <input data-wb="${e.id}" value="${escapeHtml(e.wb)}" maxlength="12" list="wb-list" placeholder="–"></label>` : ''}
      <button class="icon" data-del="${e.id}" title="Eintrag löschen">🗑</button>
    </li>`;
  }).join('');
  document.getElementById('dlg-add-title').textContent = list.length ? 'Weiteren Dienst eintragen' : 'Dienst eintragen';

  // Einrichtungen
  const facIds = [...sortedFacilities().map((f) => f.id), NONE];
  document.getElementById('dlg-facs').innerHTML = facIds.map((id) =>
    `<button class="chip ${dlgFac === id ? 'active' : ''}" data-fac="${id}">
      <i class="dot" style="background:${facColor(id)}"></i>${escapeHtml(facName(id))}</button>`).join('') +
    '<button class="chip add" data-new-fac>+ Neue Einrichtung</button>';

  // Dienste der gewählten Einrichtung
  const shiftsEl = document.getElementById('dlg-shifts');
  if (!dlgFac) {
    shiftsEl.innerHTML = '<span class="hint">Wähle zuerst eine Einrichtung.</span>';
  } else {
    const fitting = state.shifts.filter((s) => shiftFits(s, dlgFac));
    if (dlgShift && !fitting.some((s) => s.id === dlgShift)) dlgShift = null;
    if (!dlgShift && fitting.length === 1) dlgShift = fitting[0].id;
    shiftsEl.innerHTML = fitting.map((s) => {
      const times = s.start && s.end ? ` <small>${s.start}–${s.end}</small>` : '';
      return `<button class="brush ${dlgShift === s.id ? 'active' : ''}" data-shift="${s.id}" style="--c:${s.color};${fg(s.color)}">
        ${escapeHtml(s.short)} · ${escapeHtml(s.name)}${times}</button>`;
    }).join('') + '<button class="chip add" data-new-shift>+ Neuer Dienst</button>';
  }
  document.getElementById('dlg-save').disabled = !(dlgFac && dlgShift);

  // Wohnbereich: nur bei Einrichtungen; Vorschläge aus bisherigen Einträgen
  document.getElementById('dlg-wb-field').hidden = !dlgFac || dlgFac === NONE;
  const wbs = [...new Set(state.entries
    .filter((e) => e.wb && (!dlgFac || dlgFac === NONE || e.facilityId === dlgFac)).map((e) => e.wb))]
    .sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
  document.getElementById('wb-list').innerHTML = wbs.map((w) => `<option value="${escapeHtml(w)}">`).join('');
}

dlg.addEventListener('click', (e) => {
  if (e.target === dlg) { dlg.close(); return; } // Klick auf den Hintergrund
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.del) {
    state.entries = state.entries.filter((x) => x.id !== t.dataset.del);
    save(); renderDialog(); renderPlan();
  } else if (t.dataset.fac) {
    dlgFac = t.dataset.fac; dlgShift = null; hideInlineForms(); renderDialog();
  } else if ('newFac' in t.dataset) {
    const f = document.getElementById('dlg-new-fac');
    f.hidden = false; f.name.focus();
  } else if (t.dataset.shift) {
    dlgShift = t.dataset.shift; renderDialog();
  } else if ('newShift' in t.dataset) {
    const f = document.getElementById('dlg-new-shift');
    f.hidden = false; f.name.focus();
  } else if ('cancel' in t.dataset) {
    t.closest('form').hidden = true;
  }
});

document.getElementById('dlg-close').onclick = () => dlg.close();

document.getElementById('dlg-entries').addEventListener('change', (e) => {
  const id = e.target.dataset.wb; if (!id) return;
  const entry = state.entries.find((x) => x.id === id); if (!entry) return;
  const v = e.target.value.trim();
  if (v) entry.wb = v; else delete entry.wb;
  save(); renderPlan(); toast('Wohnbereich gespeichert.');
});

document.getElementById('dlg-new-fac').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  const fac = { id: uid(), name: f.name.value.trim(), note: '', color: f.color.value };
  state.facilities.push(fac);
  save(); f.reset(); f.hidden = true;
  dlgFac = fac.id; dlgShift = null;
  renderDialog(); renderPlan();
  toast(`Einrichtung „${fac.name}“ angelegt.`);
});

document.getElementById('dlg-new-shift').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  const s = {
    id: uid(), name: f.name.value.trim(), short: f.short.value.trim(),
    start: f.start.value, end: f.end.value, pause: Number(f.pause.value) || 0, credit: Number(f.credit.value) || 0, workdaysOnly: f.workdaysOnly.checked, color: f.color.value,
    facilityIds: dlgFac === NONE ? [] : [dlgFac],
  };
  state.shifts.push(s);
  save(); f.reset(); f.hidden = true;
  dlgShift = s.id;
  renderDialog();
  toast(`Dienst „${s.name}“ angelegt.`);
});

document.getElementById('dlg-save').onclick = () => {
  if (!dlgFac || !dlgShift) return;
  const facilityId = dlgFac === NONE ? null : dlgFac;
  if (state.entries.some((e) => e.date === dlgDate && e.shiftId === dlgShift && e.facilityId === facilityId)) {
    toast('Dieser Dienst ist an dem Tag schon eingetragen.'); return;
  }
  const wb = facilityId ? document.getElementById('dlg-wb').value.trim() : '';
  state.entries.push({ id: uid(), date: dlgDate, facilityId, shiftId: dlgShift, ...(wb ? { wb } : {}) });
  save(); dlg.close(); renderPlan();
  toast('Dienst eingetragen.');
};

/* ---------- Einrichtung aus der Seitenleiste anlegen ---------- */

const facDlg = document.getElementById('fac-dialog');
document.getElementById('side-add-fac').onclick = () => { document.getElementById('fac-quick').reset(); facDlg.showModal(); };
facDlg.querySelector('[data-cancel]').onclick = () => facDlg.close();
document.getElementById('fac-quick').addEventListener('submit', (e) => {
  const f = e.target;
  state.facilities.push({ id: uid(), name: f.name.value.trim(), note: '', color: f.color.value });
  save(); renderPlan();
});

/* ---------- Dienste (Verwaltung) ---------- */

const shiftForm = document.getElementById('shift-form');

function renderShiftFacBoxes(selected = []) {
  const el = document.getElementById('shift-fac-boxes');
  el.innerHTML = state.facilities.length
    ? sortedFacilities().map((f) => `<label class="check">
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
  renderShiftFacBoxes(facById(activeFac) ? [activeFac] : []);
}

function renderShifts() {
  const list = document.getElementById('shift-list');
  list.innerHTML = state.shifts.map((s, i) => {
    const facs = s.facilityIds.map((id) => facById(id)).filter(Boolean);
    const tags = facs.length
      ? facs.map((f) => `<span class="tag"><i class="dot" style="background:${f.color}"></i>${escapeHtml(f.name)}</span>`).join('')
      : `<span class="tag muted">${NONE_LABEL}</span>`;
    const times = isWork(s) ? `${s.start}–${s.end}${s.pause ? `, ${s.pause} min Pause` : ''}`
      : `ohne Uhrzeit${s.workdaysOnly && s.credit ? ', nur an Werktagen' : ''}`;
    return `<li data-id="${s.id}" class="${editingShift === s.id ? 'editing' : ''}">
      <span class="swatch" style="background:${s.color};${fg(s.color)}">${escapeHtml(s.short)}</span>
      <div class="grow">
        <b>${escapeHtml(s.name)}</b> <span class="meta">${times} · ${fmtBoth(shiftHours(s))}</span>
        <div class="tags">${tags}</div>
      </div>
      <button class="icon" data-move="-1" title="Nach oben" ${i === 0 ? 'disabled' : ''}>▲</button>
      <button class="icon" data-move="1" title="Nach unten" ${i === state.shifts.length - 1 ? 'disabled' : ''}>▼</button>
      <button class="secondary small" data-edit>Bearbeiten</button>
      <button class="icon" data-del title="Löschen">✕</button>
    </li>`;
  }).join('') || '<li class="meta">Noch keine Dienste.</li>';
}

shiftForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = shiftForm;
  const facilityIds = [...document.querySelectorAll('#shift-fac-boxes input:checked')].map((c) => c.value);
  const data = {
    name: f.name.value.trim(), short: f.short.value.trim(),
    start: f.start.value, end: f.end.value, pause: Number(f.pause.value) || 0, credit: Number(f.credit.value) || 0, workdaysOnly: f.workdaysOnly.checked,
    color: f.color.value, facilityIds,
  };
  if (editingShift) {
    const s = shiftById(editingShift);
    const orphaned = state.entries.filter((x) => x.shiftId === s.id && !shiftFits(data, facKey(x)));
    if (orphaned.length && !(await askConfirm(`${orphaned.length} Eintrag/Einträge im Kalender passen nicht mehr zu den gewählten Einrichtungen und werden entfernt.`, 'Trotzdem speichern'))) return;
    state.entries = state.entries.filter((x) => !orphaned.includes(x));
    Object.assign(s, data);
    toast('Dienst gespeichert.');
  } else {
    state.shifts.push({ id: uid(), ...data });
    toast('Dienst angelegt.');
  }
  save(); resetShiftForm(); renderShifts();
});

document.getElementById('shift-cancel').onclick = () => { resetShiftForm(); renderShifts(); };

document.getElementById('shift-list').addEventListener('click', async (e) => {
  const li = e.target.closest('li[data-id]'); if (!li) return;
  const btn = e.target.closest('button'); if (!btn) return;
  const idx = state.shifts.findIndex((x) => x.id === li.dataset.id);
  const s = state.shifts[idx];
  if (btn.dataset.move) {
    const to = idx + Number(btn.dataset.move);
    [state.shifts[idx], state.shifts[to]] = [state.shifts[to], state.shifts[idx]];
  } else if ('edit' in btn.dataset) {
    editingShift = s.id;
    const f = shiftForm;
    f.name.value = s.name; f.short.value = s.short; f.start.value = s.start; f.end.value = s.end;
    f.pause.value = s.pause; f.credit.value = s.credit || 0; f.workdaysOnly.checked = !!s.workdaysOnly; f.color.value = s.color;
    renderShiftFacBoxes(s.facilityIds);
    document.getElementById('shift-form-title').textContent = `Dienst bearbeiten: ${s.name}`;
    document.getElementById('shift-submit').textContent = 'Speichern';
    document.getElementById('shift-cancel').hidden = false;
    renderShifts();
    f.scrollIntoView({ behavior: 'smooth' });
    return;
  } else if ('del' in btn.dataset) {
    const used = state.entries.filter((x) => x.shiftId === s.id).length;
    if (!(await askConfirm(`Dienst „${s.name}“ löschen?${used ? ` Er ist ${used}× im Kalender eingetragen – diese Einträge werden entfernt.` : ''}`))) return;
    state.shifts.splice(idx, 1);
    state.entries = state.entries.filter((x) => x.shiftId !== s.id);
    if (editingShift === s.id) resetShiftForm();
  } else return;
  save(); renderShifts();
});

/* ---------- Einrichtungen (Verwaltung) ---------- */

function renderFacilities() {
  const list = document.getElementById('fac-list');
  list.innerHTML = sortedFacilities().map((f) => {
    const n = state.shifts.filter((s) => s.facilityIds.includes(f.id)).length;
    return `<li data-id="${f.id}">
      <input type="color" data-field="color" value="${f.color}" aria-label="Farbe">
      <input class="grow" data-field="name" value="${escapeHtml(f.name)}">
      <input class="grow" data-field="note" value="${escapeHtml(f.note)}" placeholder="Station / Adresse">
      <span class="meta">${n} Dienst${n === 1 ? '' : 'e'}</span>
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

document.getElementById('fac-list').addEventListener('click', async (e) => {
  const li = e.target.closest('li[data-id]'); if (!li) return;
  const btn = e.target.closest('button'); if (!btn) return;
  const idx = state.facilities.findIndex((x) => x.id === li.dataset.id);
  if ('del' in btn.dataset) {
    const fac = state.facilities[idx];
    if (!(await askConfirm(`Einrichtung „${fac.name}“ löschen? Alle Kalender-Einträge dort werden entfernt.`))) return;
    state.facilities.splice(idx, 1);
    state.entries = state.entries.filter((x) => x.facilityId !== fac.id);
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
document.getElementById('copy-json').onclick = () => copyText(JSON.stringify(state), 'Backup kopiert. Füge es z. B. in eine Notiz ein.');

async function importBackup(text) {
  try {
    const data = JSON.parse(text);
    if (!Array.isArray(data.facilities) || !Array.isArray(data.shifts) || !Array.isArray(data.entries)) {
      throw new Error('Das ist kein Dienstplan-Backup.');
    }
    if (!(await askConfirm('Aktuelle Daten durch das Backup ersetzen?', 'Ersetzen'))) return;
    state = migrate(data); save(); render();
    toast('Backup eingespielt.');
  } catch (err) {
    toast('Import fehlgeschlagen: ' + (err instanceof SyntaxError ? 'Text ist kein gültiges Backup.' : err.message));
  }
}
document.getElementById('import-json').addEventListener('change', async (e) => {
  const file = e.target.files[0]; if (!file) return;
  await importBackup(await file.text());
  e.target.value = '';
});
document.getElementById('import-text').onclick = () => {
  const t = document.getElementById('backup-text').value.trim();
  if (!t) { toast('Füge zuerst den Backup-Text ins Feld ein.'); return; }
  importBackup(t);
};

document.getElementById('reset-all').onclick = async () => {
  if (!(await askConfirm('Wirklich ALLE Daten löschen? Das kann nicht rückgängig gemacht werden.', 'Alles löschen'))) return;
  state = defaultState(); activeFac = null; save(); render();
};

/* ---------- Einstellungen ---------- */

const stateSel = document.getElementById('state-select');
stateSel.innerHTML = Object.entries(STATES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
stateSel.addEventListener('change', () => {
  state.settings.state = stateSel.value; save(); renderPlan();
  toast('Bundesland gespeichert.');
});

/* ---------- Installierbare App (PWA) ---------- */

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !EMBEDDED) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

/* ---------- Start ---------- */

if (EMBEDDED) {
  document.getElementById('print-btn').hidden = true;
  document.getElementById('export-json').hidden = true;
  document.getElementById('csv-btn').textContent = 'CSV kopieren';
}

function render() {
  state = migrate(state);
  stateSel.value = state.settings.state || '';
  renderPlan();
  if (!editingShift) resetShiftForm();
  renderShifts();
  renderFacilities();
}
render();
