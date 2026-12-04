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
    if (!s.textColor) s.textColor = '#ffffff';
    if (s.workdaysOnly === undefined) s.workdaysOnly = !s.start && /^urlaub$/i.test(s.name.trim());
  }
  st.settings ||= { state: '' };
  st.settings.firstUse ||= new Date().toISOString().slice(0, 10);
  for (const f of st.facilities) if (f.address === undefined) f.address = '';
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
// Schriftfarbe eines Dienstes; helle Schrift bekommt eine leichte dunkle Umrandung
function ink(s) {
  const c = s.textColor || '#ffffff';
  return `color:${c};--ts:${textOn(c) === '#1d2330' ? '0 0 1px rgba(0,0,0,.85), 0 0 2px rgba(0,0,0,.45)' : 'none'}`;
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

const monthKey = (y, m) => `${y}-${pad(m + 1)}`; // m: 0–11
const entriesOfMonth = (key) => state.entries.filter((e) => e.date.startsWith(key));
const target = () => Number(state.settings.target) || 0;
const fmtSigned = (h) => `${h > 0.004 ? '+' : h < -0.004 ? '−' : '±'}${fmtH(Math.abs(h))} h`;

// Stundenkonto: Summe (Ist − Soll) vom Startmonat bis einschließlich Monat `key`
function kontoUntil(key) {
  if (!target()) return null;
  const first = state.settings.kontoStart ||
    state.entries.reduce((min, e) => (e.date.slice(0, 7) < min ? e.date.slice(0, 7) : min), key);
  if (first > key) return null;
  let [y, m] = first.split('-').map(Number); m--;
  let sum = Number(state.settings.kontoSaldo) || 0;
  for (let k = monthKey(y, m); k <= key; m++, k = monthKey(y + Math.floor(m / 12), m % 12)) {
    sum += stats(entriesOfMonth(k)).hours - target();
  }
  return sum;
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

const mapsUrl = (addr) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addr)}`;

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
    ${target() ? (() => {
      const diff = total.hours - target(), konto = kontoUntil(monthPrefix());
      return `<div class="soll">
        <span>Soll ${fmtH(target())} h</span><span class="${diff < -0.004 ? 'neg' : 'pos'}">${fmtSigned(diff)}</span>
        ${konto != null ? `<span>Stundenkonto</span><span class="${konto < -0.004 ? 'neg' : 'pos'}"><b>${fmtSigned(konto)}</b></span>` : ''}
      </div>`;
    })() : ''}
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
      return `<span class="pill ${match ? '' : 'dim'}" style="--c:${s.color};--fc:${facColor(e.facilityId)};${ink(s)}"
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
  const route = document.getElementById('route-link');
  const addr = facById(activeFac)?.address;
  route.hidden = !addr;
  if (addr) route.href = mapsUrl(addr);
  document.getElementById('breakdown-title').textContent =
    activeFac ? `Dienste: ${keyName(activeFac)}` : 'Dienste: alle Einrichtungen';
  document.getElementById('breakdown-list').innerHTML = rows.map(({ s, count, hours }) => `
    <li>
      <span class="swatch sm" style="background:${s.color};${ink(s)}">${escapeHtml(s.short)}</span>
      <span class="bd-name">${escapeHtml(s.name)}${isWork(s) ? `<small>${s.start}–${s.end}</small>` : ''}</span>
      <span class="bd-count">${count}×</span>
      <span class="bd-hours"><b>${fmtH(hours)} h</b>${hmLine(hours)}</span>
    </li>`).join('') || '<li class="empty">Keine Dienste in diesem Monat.</li>';
}

function renderPlan() { renderSidebar(); renderBreakdown(); renderCalendar(); }

function changeMonth(delta) {
  current.setMonth(current.getMonth() + delta); renderPlan();
  const cal = document.getElementById('calendar');
  cal.classList.remove('slide-l', 'slide-r'); void cal.offsetWidth;
  cal.classList.add(delta > 0 ? 'slide-l' : 'slide-r');
}
function showToday() {
  const t = document.querySelector('#calendar .day.today'); if (!t) return;
  const r = t.getBoundingClientRect();
  if (r.top < 0 || r.bottom > window.innerHeight) t.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
document.getElementById('prev-month').onclick = () => changeMonth(-1);
document.getElementById('next-month').onclick = () => changeMonth(1);
document.getElementById('today-btn').onclick = () => { current = new Date(); current.setDate(1); renderPlan(); showToday(); };
document.getElementById('print-btn').onclick = () => window.print();

// Wischen links/rechts wechselt den Monat (auf dem ganzen Kalender-Kasten)
(() => {
  const cal = document.querySelector('.cal-panel');
  let x0 = null, y0 = null;
  cal.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  cal.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) changeMonth(dx < 0 ? 1 : -1);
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
  document.getElementById('dlg-multi').checked = false;
  document.getElementById('dlg-range').hidden = true;
  document.getElementById('dlg-until').value = '';
  document.getElementById('dlg-until').min = date;
  document.getElementById('dlg-skip').checked = false;
  document.getElementById('dlg-save').textContent = 'Eintragen';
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
      <span class="swatch" style="background:${s.color};${ink(s)}">${escapeHtml(s.short)}</span>
      <span class="grow"><b>${escapeHtml(s.name)}</b><br>
        <span class="meta"><i class="dot" style="background:${facColor(e.facilityId)}"></i>${escapeHtml(facName(e.facilityId))}${times ? ' · ' + times : ''}</span>${
          facById(e.facilityId)?.address ? `<br><a class="route-link" href="${escapeHtml(mapsUrl(facById(e.facilityId).address))}" target="_blank" rel="noopener">📍 Route</a>` : ''}</span>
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
      return `<button class="brush ${dlgShift === s.id ? 'active' : ''}" data-shift="${s.id}" style="--c:${s.color};${ink(s)}">
        ${escapeHtml(s.short)} · ${escapeHtml(s.name)}${times}</button>`;
    }).join('') + '<button class="chip add" data-new-shift>+ Neuer Dienst</button>';
  }
  document.getElementById('dlg-save').disabled = !(dlgFac && dlgShift);
  updateRangeInfo();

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
    start: f.start.value, end: f.end.value, pause: Number(f.pause.value) || 0, credit: Number(f.credit.value) || 0, workdaysOnly: f.workdaysOnly.checked, color: f.color.value, textColor: f.textColor.value,
    facilityIds: dlgFac === NONE ? [] : [dlgFac],
  };
  state.shifts.push(s);
  save(); f.reset(); f.hidden = true;
  dlgShift = s.id;
  renderDialog();
  toast(`Dienst „${s.name}“ angelegt.`);
});

// Tage, die beim Eintragen betroffen sind (ein Tag oder ein Zeitraum)
function rangeDates() {
  const multi = document.getElementById('dlg-multi').checked;
  const until = document.getElementById('dlg-until').value;
  if (!multi || !until) return [dlgDate];
  if (until < dlgDate) return [];
  const skip = document.getElementById('dlg-skip').checked;
  const out = [];
  for (let d = parseIso(dlgDate); iso(d) <= until && out.length < 366; d.setDate(d.getDate() + 1)) {
    if (!skip || isWorkday(iso(d))) out.push(iso(d));
  }
  return out;
}
function updateRangeInfo() {
  const info = document.getElementById('dlg-range-info');
  if (document.getElementById('dlg-range').hidden) return;
  const until = document.getElementById('dlg-until').value;
  const n = rangeDates().length;
  info.textContent = !until ? 'Wähle das Enddatum.' : until < dlgDate ? 'Das Enddatum liegt vor dem Starttag.' : `${n} Tag${n === 1 ? '' : 'e'} werden eingetragen.`;
  document.getElementById('dlg-save').textContent = until && n > 1 ? `${n} Tage eintragen` : 'Eintragen';
}
document.getElementById('dlg-multi').addEventListener('change', (e) => {
  document.getElementById('dlg-range').hidden = !e.target.checked;
  // Urlaub & Co. zählen nur an Werktagen – dann Wochenenden gleich auslassen
  if (e.target.checked) document.getElementById('dlg-skip').checked = !!shiftById(dlgShift)?.workdaysOnly;
  else document.getElementById('dlg-save').textContent = 'Eintragen';
  updateRangeInfo();
});
document.getElementById('dlg-until').addEventListener('input', updateRangeInfo);
document.getElementById('dlg-skip').addEventListener('change', updateRangeInfo);

document.getElementById('dlg-save').onclick = () => {
  if (!dlgFac || !dlgShift) return;
  const facilityId = dlgFac === NONE ? null : dlgFac;
  const dates = rangeDates();
  if (!dates.length) { toast('Bitte ein gültiges Enddatum wählen.'); return; }
  const wb = facilityId ? document.getElementById('dlg-wb').value.trim() : '';
  let added = 0;
  for (const date of dates) {
    if (state.entries.some((e) => e.date === date && e.shiftId === dlgShift && e.facilityId === facilityId)) continue;
    state.entries.push({ id: uid(), date, facilityId, shiftId: dlgShift, ...(wb ? { wb } : {}) });
    added++;
  }
  if (!added) { toast(dates.length > 1 ? 'Diese Tage sind schon eingetragen.' : 'Dieser Dienst ist an dem Tag schon eingetragen.'); return; }
  save(); dlg.close(); renderPlan();
  toast(dates.length > 1 ? `Dienst an ${added} Tag${added === 1 ? '' : 'en'} eingetragen.` : 'Dienst eingetragen.');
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
      <span class="swatch" style="background:${s.color};${ink(s)}">${escapeHtml(s.short)}</span>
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
    color: f.color.value, textColor: f.textColor.value, facilityIds,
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
    f.pause.value = s.pause; f.credit.value = s.credit || 0; f.workdaysOnly.checked = !!s.workdaysOnly; f.color.value = s.color; f.textColor.value = s.textColor || '#ffffff';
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
      <input class="grow" data-field="note" value="${escapeHtml(f.note)}" placeholder="Station / Notiz">
      <input class="grow" data-field="address" value="${escapeHtml(f.address || '')}" placeholder="Adresse für Navigation">
      ${f.address ? `<a class="route-link" href="${escapeHtml(mapsUrl(f.address))}" target="_blank" rel="noopener" title="Route in Google Maps">📍</a>` : ''}
      <span class="meta">${n} Dienst${n === 1 ? '' : 'e'}</span>
      <button class="icon" data-del title="Löschen">✕</button>
    </li>`;
  }).join('') || '<li class="meta">Noch keine Einrichtungen.</li>';
}

document.getElementById('fac-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  state.facilities.push({ id: uid(), name: f.name.value.trim(), note: f.note.value.trim(), address: f.address.value.trim(), color: f.color.value });
  save(); f.name.value = ''; f.note.value = ''; f.address.value = ''; f.name.focus(); renderFacilities();
});

document.getElementById('fac-list').addEventListener('change', (e) => {
  const li = e.target.closest('li'); const field = e.target.dataset.field;
  const fac = facById(li?.dataset.id);
  if (!fac || !field) return;
  fac[field] = field === 'color' ? e.target.value : e.target.value.trim();
  save();
  if (field === 'address') renderFacilities();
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

function markBackup() {
  state.settings.lastBackup = iso(new Date()); delete state.settings.backupSnooze;
  save(); renderBackupInfo();
}
const backupName = () => `dienstplan-backup-${iso(new Date())}.json`;
document.getElementById('export-json').onclick = () => {
  download(backupName(), JSON.stringify(state, null, 2), 'application/json'); markBackup();
};
document.getElementById('copy-json').onclick = async () => {
  await copyText(JSON.stringify(state), 'Backup kopiert. Füge es z. B. in eine Notiz ein.'); markBackup();
};
document.getElementById('share-json').onclick = async () => {
  if (await shareFile(new File([JSON.stringify(state, null, 2)], backupName(), { type: 'application/json' }), 'Dienstplan-Backup')) markBackup();
};

// Teilen über das Handy-Menü (WhatsApp, Drive, Kalender …); false, wenn nicht möglich/abgebrochen
async function shareFile(file, title) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  if (EMBEDDED) { toast('Teilen geht nur in der installierten App.'); return false; }
  download(file.name, file, file.type); return true;
}

// Backup-Erinnerung
const daysSince = (d) => Math.floor((Date.now() - parseIso(d).getTime()) / 864e5);
function renderBackupInfo() {
  const st = state.settings, last = st.lastBackup;
  document.getElementById('last-backup').textContent = last
    ? `Letztes Backup: ${parseIso(last).toLocaleDateString('de-DE')} (vor ${daysSince(last)} Tag${daysSince(last) === 1 ? '' : 'en'}).`
    : 'Noch kein Backup gemacht.';
  const age = daysSince(last || st.firstUse);
  const due = state.entries.length > 0 && age >= 14 && !(st.backupSnooze && st.backupSnooze > iso(new Date()));
  document.getElementById('backup-banner').hidden = !due;
  if (due) document.getElementById('backup-banner-text').textContent = last
    ? `💾 Dein letztes Backup ist ${age} Tage alt.` : '💾 Du hast noch kein Backup deiner Dienste gemacht.';
}
document.getElementById('backup-now').onclick = () => {
  document.querySelector('.tab[data-view="daten"]').click();
  document.getElementById('export-json').closest('.data-actions').scrollIntoView({ behavior: 'smooth', block: 'center' });
};
document.getElementById('backup-later').onclick = () => {
  const d = new Date(); d.setDate(d.getDate() + 7);
  state.settings.backupSnooze = iso(d); save(); renderBackupInfo();
};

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

const themeSel = document.getElementById('theme-select');
function applyTheme() {
  const t = state.settings.theme || '';
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1c2029' : '#2f6fed');
}
themeSel.addEventListener('change', () => { state.settings.theme = themeSel.value; save(); applyTheme(); });

const settingInputs = { 'target-hours': 'target', 'konto-start': 'kontoStart', 'konto-saldo': 'kontoSaldo' };
for (const [id, key] of Object.entries(settingInputs)) {
  document.getElementById(id).addEventListener('change', (e) => {
    const v = e.target.value.trim();
    if (v === '') delete state.settings[key];
    else state.settings[key] = key === 'kontoStart' ? v : Number(v.replace(',', '.'));
    save(); renderPlan(); toast('Gespeichert.');
  });
}

/* ---------- Jahresübersicht ---------- */

const yearDlg = document.getElementById('year-dialog');
let yearShown = new Date().getFullYear();
function renderYear() {
  const y = yearShown;
  document.getElementById('year-title').textContent = `Jahr ${y}`;
  const all = state.entries.filter((e) => e.date.startsWith(y + '-'));
  const t = target();
  let rows = '', sumH = 0, sumC = 0;
  for (let m = 0; m < 12; m++) {
    const key = monthKey(y, m), list = entriesOfMonth(key);
    const { hours, count } = stats(list);
    sumH += hours; sumC += count;
    const diff = hours - t;
    rows += `<tr data-month="${key}" class="${key === monthPrefix() ? 'cur' : ''} ${list.length ? '' : 'empty'}">
      <td>${MONTHS[m]}</td><td class="num">${count || '–'}</td><td class="num"><b>${hours ? fmtH(hours) + ' h' : '–'}</b></td>
      ${t ? `<td class="num ${list.length ? (diff < -0.004 ? 'neg' : 'pos') : ''}">${list.length ? fmtSigned(diff) : ''}</td>` : ''}</tr>`;
  }
  const konto = t ? kontoUntil(monthKey(y, 11)) : null;
  const facRows = state.facilities.map((f) => ({ f, ...stats(all.filter((e) => e.facilityId === f.id)) }))
    .filter((r) => r.hours || r.count).sort((a, b) => b.hours - a.hours)
    .map(({ f, hours, count }) => `<tr><td><i class="dot" style="background:${f.color}"></i>${escapeHtml(f.name)}</td>
      <td class="num">${count} Dienst${count === 1 ? '' : 'e'}</td><td class="num"><b>${fmtH(hours)} h</b></td></tr>`).join('');
  const absRows = state.shifts.filter((s) => !isWork(s) && Number(s.credit) > 0).map((s) => {
    const list = all.filter((e) => e.shiftId === s.id);
    const days = list.filter((e) => entryHours(e) > 0).length;
    return list.length ? `<tr><td><span class="swatch sm" style="background:${s.color};${ink(s)}">${escapeHtml(s.short)}</span> ${escapeHtml(s.name)}</td>
      <td class="num">${days} Tag${days === 1 ? '' : 'e'}</td><td class="num"><b>${fmtH(stats(list).hours)} h</b></td></tr>` : '';
  }).join('');
  document.getElementById('year-body').innerHTML = `
    <table class="ytable months">
      <thead><tr><th>Monat</th><th class="num">Dienste</th><th class="num">Stunden</th>${t ? '<th class="num">± Soll</th>' : ''}</tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td>Gesamt</td><td class="num">${sumC}</td><td class="num"><b>${fmtH(sumH)} h</b></td>${t ? '<td></td>' : ''}</tr>
      ${konto != null ? `<tr><td colspan="3">Stundenkonto Ende ${y}</td><td class="num ${konto < -0.004 ? 'neg' : 'pos'}"><b>${fmtSigned(konto)}</b></td></tr>` : ''}</tfoot>
    </table>
    ${facRows ? `<h4>Einrichtungen</h4><table class="ytable"><tbody>${facRows}</tbody></table>` : ''}
    ${absRows ? `<h4>Urlaub &amp; Krank</h4><table class="ytable"><tbody>${absRows}</tbody></table>` : ''}
    <p class="hint">Tippe auf einen Monat, um ihn im Kalender zu öffnen.</p>`;
}
document.getElementById('year-btn').onclick = () => { yearShown = current.getFullYear(); renderYear(); yearDlg.showModal(); };
document.getElementById('year-prev').onclick = () => { yearShown--; renderYear(); };
document.getElementById('year-next').onclick = () => { yearShown++; renderYear(); };
document.getElementById('year-close').onclick = () => yearDlg.close();
yearDlg.addEventListener('click', (e) => {
  if (e.target === yearDlg) { yearDlg.close(); return; }
  const tr = e.target.closest('tr[data-month]'); if (!tr) return;
  const [y, m] = tr.dataset.month.split('-').map(Number);
  current = new Date(y, m - 1, 1); yearDlg.close(); renderPlan();
});

/* ---------- Teilen: Bild, Liste, Kalender (.ics) ---------- */

const shareDlg = document.getElementById('share-dialog');
document.getElementById('share-btn').onclick = () => {
  document.getElementById('share-title').textContent = `${MONTHS[current.getMonth()]} ${current.getFullYear()} teilen`;
  document.getElementById('share-hint').textContent = monthEntries().length ? '' : 'In diesem Monat ist noch nichts eingetragen.';
  shareDlg.showModal();
};
document.getElementById('share-close').onclick = () => shareDlg.close();
shareDlg.addEventListener('click', (e) => { if (e.target === shareDlg) shareDlg.close(); });

function monthListText() {
  const lines = [`Dienstplan ${MONTHS[current.getMonth()]} ${current.getFullYear()}`, ''];
  const list = monthEntries().sort((a, b) => a.date.localeCompare(b.date) ||
    (shiftById(a.shiftId)?.start || '').localeCompare(shiftById(b.shiftId)?.start || ''));
  for (const e of list) {
    const s = shiftById(e.shiftId); if (!s) continue;
    const d = parseIso(e.date);
    const where = e.facilityId ? ` – ${facName(e.facilityId)}${e.wb ? ` (WB ${e.wb})` : ''}` : '';
    lines.push(`${WEEKDAYS[d.getDay()]} ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.  ${s.name}${isWork(s) ? ` ${s.start}–${s.end}` : ''}${where}`);
  }
  const tot = stats(monthEntries());
  lines.push('', `Gesamt: ${fmtH(tot.hours)} h, ${tot.count} Dienste`);
  return lines.join('\n');
}
document.getElementById('share-text').onclick = async () => {
  const text = monthListText();
  if (navigator.share && !EMBEDDED) {
    try { await navigator.share({ text }); shareDlg.close(); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  shareDlg.close(); await copyText(text, 'Liste kopiert – z. B. in WhatsApp einfügen.');
};

const icsDate = (date, time) => date.replace(/-/g, '') + (time ? 'T' + time.replace(':', '') + '00' : '');
const icsEsc = (t) => String(t).replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
function monthIcs() {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const ev = [];
  for (const e of monthEntries()) {
    const s = shiftById(e.shiftId); if (!s) continue;
    if (!isWork(s) && !entryHours(e)) continue; // Frei usw. nicht in den Kalender
    const where = e.facilityId ? facName(e.facilityId) : '';
    const lines = ['BEGIN:VEVENT', `UID:${e.id}@mein-dienstplan`, `DTSTAMP:${stamp}`,
      `SUMMARY:${icsEsc(s.name + (where ? ' – ' + where : '') + (e.wb ? ` (WB ${e.wb})` : ''))}`];
    if (isWork(s)) {
      const end = parseIso(e.date); if (s.end <= s.start) end.setDate(end.getDate() + 1);
      lines.push(`DTSTART:${icsDate(e.date, s.start)}`, `DTEND:${icsDate(iso(end), s.end)}`);
      const addr = facById(e.facilityId)?.address;
      if (addr) lines.push(`LOCATION:${icsEsc(addr)}`);
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(s.name)}`, 'TRIGGER:-PT1H', 'END:VALARM');
    } else {
      const next = parseIso(e.date); next.setDate(next.getDate() + 1);
      lines.push(`DTSTART;VALUE=DATE:${icsDate(e.date)}`, `DTEND;VALUE=DATE:${icsDate(iso(next))}`, 'TRANSP:TRANSPARENT');
    }
    ev.push(...lines, 'END:VEVENT');
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mein Dienstplan//DE', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
}
document.getElementById('share-ics').onclick = async () => {
  if (!monthEntries().length) { toast('In diesem Monat ist nichts eingetragen.'); return; }
  const file = new File([monthIcs()], `dienste-${monthPrefix()}.ics`, { type: 'text/calendar' });
  if (await shareFile(file, 'Dienste')) {
    shareDlg.close();
    toast('Öffne die Datei mit deinem Kalender, um die Dienste zu übernehmen.');
  }
};

// Monatskalender als Bild zeichnen
function monthImage() {
  const css = getComputedStyle(document.documentElement);
  const C = (v) => css.getPropertyValue(v).trim();
  const y = current.getFullYear(), m = current.getMonth(), n = new Date(y, m + 1, 0).getDate();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7, rows = Math.ceil((lead + n) / 7);
  const byDate = {}; for (const e of monthEntries()) (byDate[e.date] ||= []).push(e);
  const maxPills = Math.max(1, ...Object.values(byDate).map((l) => l.length));
  const S = 2, CW = 150, W = 7 * CW + 40, cellH = 46 + maxPills * 34, head = 110;
  const tot = stats(monthEntries());
  const H = head + rows * cellH + 70;
  const cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
  const g = cv.getContext('2d'); g.scale(S, S);
  const font = (w, px) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const box = (x, yy, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, yy, w, h, r); else g.rect(x, yy, w, h); };
  g.fillStyle = C('--bg'); g.fillRect(0, 0, W, H);
  g.fillStyle = C('--text'); g.font = font(700, 30); g.fillText(`${MONTHS[m]} ${y}`, 20, 52);
  ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].forEach((w, i) => {
    g.fillStyle = i > 4 ? C('--danger') : C('--muted'); g.font = font(600, 18);
    g.textAlign = 'center'; g.fillText(w, 20 + i * CW + CW / 2, head - 14); g.textAlign = 'left';
  });
  for (let d = 1; d <= n; d++) {
    const idx = lead + d - 1, x = 20 + (idx % 7) * CW, yy = head + Math.floor(idx / 7) * cellH;
    const date = `${y}-${pad(m + 1)}-${pad(d)}`, red = idx % 7 > 4 || holidayName(date);
    box(x + 2, yy + 2, CW - 4, cellH - 4, 10); g.fillStyle = red ? C('--weekend') : C('--panel'); g.fill();
    g.strokeStyle = C('--line'); g.lineWidth = 1; g.stroke();
    g.fillStyle = red ? C('--danger') : C('--text'); g.font = font(700, 18); g.fillText(String(d), x + 12, yy + 28);
    sortEntries(byDate[date] || []).forEach((e, i) => {
      const s = shiftById(e.shiftId); if (!s) return;
      const py = yy + 40 + i * 34;
      box(x + 8, py, CW - 16, 28, 6); g.fillStyle = s.color; g.fill();
      const tc = s.textColor || '#ffffff';
      g.fillStyle = tc; g.font = font(700, 16);
      const label = s.short + (e.wb ? ` · ${e.wb}` : '');
      if (textOn(tc) === '#1d2330') { // helle Schrift: leichte Umrandung wie im Kalender
        g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2.5; g.lineJoin = 'round';
        g.strokeText(label, x + 16, py + 20, CW - 32);
      }
      g.fillText(label, x + 16, py + 20, CW - 32);
    });
  }
  g.fillStyle = C('--text'); g.font = font(600, 20);
  g.fillText(`Gesamt: ${fmtH(tot.hours)} h · ${tot.count} Dienste`, 20, H - 28);
  return new Promise((res) => cv.toBlob(res, 'image/png'));
}
document.getElementById('share-image').onclick = async () => {
  const blob = await monthImage();
  if (await shareFile(new File([blob], `dienstplan-${monthPrefix()}.png`, { type: 'image/png' }), 'Dienstplan')) shareDlg.close();
};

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
document.getElementById('share-json').hidden = EMBEDDED || !navigator.canShare;

function render() {
  state = migrate(state);
  stateSel.value = state.settings.state || '';
  themeSel.value = state.settings.theme || '';
  document.getElementById('target-hours').value = state.settings.target ?? '';
  document.getElementById('konto-start').value = state.settings.kontoStart ?? '';
  document.getElementById('konto-saldo').value = state.settings.kontoSaldo ?? '';
  applyTheme();
  renderBackupInfo();
  renderPlan();
  if (!editingShift) resetShiftForm();
  renderShifts();
  renderFacilities();
}
render();
requestAnimationFrame(showToday);
