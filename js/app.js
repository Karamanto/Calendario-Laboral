const FIRST_YEAR = 2027;
const BASE_HOURS = 1664;
const PERSONAL_COMPENSATORY = 6;

function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function shiftDate(date, days) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function holidaysForYear(year) {
  const easter = easterSunday(year);
  const dates = [
    [new Date(year, 0, 1), "Año Nuevo", "Nacional"],
    [new Date(year, 0, 6), "Epifanía del Señor", "Nacional"],
    [shiftDate(easter, -47), "Carnaval / Antroxu", "Local"],
    [shiftDate(easter, -3), "Jueves Santo", "Autonómico"],
    [shiftDate(easter, -2), "Viernes Santo", "Nacional"],
    [new Date(year, 4, 1), "Fiesta del Trabajo", "Nacional"],
    [new Date(year, 5, 29), "San Pedro", "Local"],
    [new Date(year, 7, 15), "Asunción de la Virgen", "Nacional"],
    [new Date(year, 8, 8), "Día de Asturias", "Autonómico"],
    [new Date(year, 9, 12), "Fiesta Nacional de España", "Nacional"],
    [new Date(year, 10, 1), "Todos los Santos", "Nacional"],
    [new Date(year, 11, 6), "Día de la Constitución", "Nacional"],
    [new Date(year, 11, 8), "Inmaculada Concepción", "Nacional"],
    [new Date(year, 11, 25), "Navidad", "Nacional"]
  ];
  return dates.map(([date, name, scope]) => [isoFromDate(date), name, scope]);
}
const STORAGE_KEY = "calendario-laboral-gijon-v2";
const LEGACY_STORAGE_KEY = "calendario-laboral-gijon-v1";
const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

const numberFormat = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
const longDate = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" });
const dayMonth = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long" });

const $ = (id) => document.getElementById(id);

let store;
let state;
let selected;

const annualHoursInput = $("annualHours");
const hoursPerDayInput = $("hoursPerDay");
const vacationAllowanceInput = $("vacationAllowance");

function hoursForNewYear(year) {
  for (let previous = year - 1; previous >= FIRST_YEAR; previous -= 1) {
    const saved = state.years[String(previous)];
    if (saved && saved.annualHours != null) return saved.annualHours;
  }
  return BASE_HOURS;
}

function defaultYear(year) {
  return {
    annualHours: hoursForNewYear(year),
    hoursPerDay: 8,
    vacationAllowance: 23,
    defaultShift: "morning",
    marks: {},
    removedHolidays: [],
    addedHolidays: []
  };
}

function defaultCalendarState() {
  const todayYear = new Date().getFullYear();
  return { year: Math.max(todayYear, FIRST_YEAR), years: {} };
}

function normalizeCalendar(calendar) {
  const fallback = defaultCalendarState();
  if (!calendar || typeof calendar !== "object") return fallback;
  const year = Number(calendar.year);
  calendar.year = year >= FIRST_YEAR ? year : fallback.year;
  calendar.years = calendar.years || {};
  return calendar;
}

function legacyCalendarState() {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.workers) return null;
    return normalizeCalendar(parsed);
  } catch {
    return null;
  }
}

function defaultStore() {
  const legacy = legacyCalendarState();
  const calendar = legacy || defaultCalendarState();
  return {
    activeId: "trabajador-1",
    workers: [{ id: "trabajador-1", name: legacy ? "Mi calendario" : "Trabajador 1", calendar }]
  };
}

function normalizeStore(parsed) {
  if (!parsed || !Array.isArray(parsed.workers) || !parsed.workers.length) return null;
  const workers = parsed.workers
    .filter((worker) => worker && worker.id && worker.name)
    .map((worker) => ({
      id: String(worker.id),
      name: String(worker.name).trim() || "Sin nombre",
      calendar: normalizeCalendar(worker.calendar)
    }));
  if (!workers.length) return null;
  let activeId = parsed.activeId;
  if (!workers.some((worker) => worker.id === activeId)) activeId = workers[0].id;
  return { activeId, workers };
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStore();
    return normalizeStore(JSON.parse(raw)) || defaultStore();
  } catch {
    return defaultStore();
  }
}

function exportBackup() {
  syncActiveWorkerCalendar();
  const payload = { version: 2, exportedAt: new Date().toISOString(), ...store };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  const stamp = isoFromDate(new Date());
  link.href = URL.createObjectURL(blob);
  link.download = `calendario-laboral-${stamp}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function importBackupFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const next = normalizeStore(parsed);
      if (!next) throw new Error("el archivo no trae trabajadores válidos");
      const ok = confirm(
        "Se sustituyen todos los trabajadores y marcas de este navegador por los de la copia. ¿Continuar?"
      );
      if (!ok) return;
      store = next;
      state = activeWorker().calendar;
      selected = firstOpenDay(state.year);
      saveState();
      refresh();
    } catch (error) {
      alert(`No se pudo importar la copia: ${error.message || error}`);
    }
  };
  reader.readAsText(file, "UTF-8");
}

function activeWorker() {
  let worker = store.workers.find((item) => item.id === store.activeId);
  if (!worker) worker = store.workers[0];
  store.activeId = worker.id;
  worker.calendar = normalizeCalendar(worker.calendar);
  return worker;
}

function syncActiveWorkerCalendar() {
  const worker = store.workers.find((item) => item.id === store.activeId);
  if (worker) worker.calendar = state;
}

function saveState() {
  syncActiveWorkerCalendar();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function workerIdFromName(name) {
  const base = name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "trabajador";
  let id = base;
  let suffix = 2;
  while (store.workers.some((worker) => worker.id === id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  return id;
}

function isSecureContextForPwa() {
  return location.protocol === "https:"
    || location.hostname === "localhost"
    || location.hostname === "127.0.0.1";
}

function renderInstallHint() {
  const box = $("installHint");
  if (!box) return;
  const installed = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
  if (installed) {
    box.classList.add("hidden");
    return;
  }
  if (location.protocol === "file:") {
    box.textContent = "Para instalarla en el móvil sin Google Play, súbela a internet con HTTPS (GitHub Pages, Netlify, etc.), abre esa dirección en el teléfono y elige Instalar aplicación o Añadir a la pantalla de inicio.";
    box.classList.remove("hidden");
    return;
  }
  if (!isSecureContextForPwa()) {
    box.textContent = "Para instalarla en el móvil hace falta abrirla con https. Con la carpeta en el PC solo funciona como página web.";
    box.classList.remove("hidden");
    return;
  }
  box.textContent = "Android: menú de Chrome → Instalar aplicación. iPhone: Compartir → Añadir a la pantalla de inicio.";
  box.classList.remove("hidden");
}

function renderWorkerUi() {
  if (document.activeElement !== $("workerSelect")) {
    $("workerSelect").innerHTML = store.workers
      .map((worker) => `<option value="${esc(worker.id)}">${esc(worker.name)}</option>`)
      .join("");
    $("workerSelect").value = store.activeId;
  }
  $("workerDelete").disabled = store.workers.length <= 1;
  document.title = `Calendario laboral · ${activeWorker().name}`;
}

function switchWorker(id) {
  if (id === store.activeId) return;
  syncActiveWorkerCalendar();
  store.activeId = id;
  state = activeWorker().calendar;
  selected = firstOpenDay(state.year);
  saveState();
  refresh();
}

function addWorker(name) {
  const trimmed = name.trim();
  if (!trimmed) return;
  syncActiveWorkerCalendar();
  const worker = { id: workerIdFromName(trimmed), name: trimmed, calendar: defaultCalendarState() };
  store.workers.push(worker);
  store.activeId = worker.id;
  state = worker.calendar;
  selected = firstOpenDay(state.year);
  $("workerName").value = "";
  saveState();
  refresh();
}

function renameWorker(name) {
  const trimmed = name.trim();
  if (!trimmed) return;
  activeWorker().name = trimmed;
  saveState();
  renderWorkerUi();
}

function deleteWorker() {
  if (store.workers.length <= 1) return;
  const worker = activeWorker();
  const ok = confirm(`¿Quitar a ${worker.name}? Se borran sus marcas y su jornada de este navegador.`);
  if (!ok) return;
  store.workers = store.workers.filter((item) => item.id !== worker.id);
  store.activeId = store.workers[0].id;
  state = activeWorker().calendar;
  selected = firstOpenDay(state.year);
  saveState();
  refresh();
}

function yearData() {
  const key = String(state.year);
  if (!state.years[key]) state.years[key] = defaultYear(state.year);
  const data = state.years[key];
  if (!data.marks || typeof data.marks !== "object" || Array.isArray(data.marks)) data.marks = {};
  if (!Array.isArray(data.removedHolidays)) data.removedHolidays = [];
  if (!Array.isArray(data.addedHolidays)) data.addedHolidays = [];
  data.addedHolidays = data.addedHolidays.filter((item) => item && item.date);
  if (!["normal", "rotation", "shifts"].includes(data.schedule)) data.schedule = "normal";
  if (!data.defaultShift || data.defaultShift === "night") data.defaultShift = "morning";
  if (!data.hoursPerDay) data.hoursPerDay = 8;
  if (data.vacationAllowance == null) data.vacationAllowance = 23;
  if (data.annualHours == null) data.annualHours = hoursForNewYear(state.year);
  return data;
}

function isoFromDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function dateFromIso(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function todayIso() {
  return isoFromDate(new Date());
}

function weekdayMon0(iso) {
  const day = dateFromIso(iso).getDay();
  return day === 0 ? 6 : day - 1;
}

function isWeekend(iso) {
  const day = weekdayMon0(iso);
  return day >= 5;
}

const SHIFT_BLOCKS = [
  { days: 7, shift: "afternoon" },
  { days: 2, shift: null },
  { days: 7, shift: "morning" },
  { days: 3, shift: null },
  { days: 5, shift: "morning" },
  { days: 4, shift: null }
];
const SHIFT_LENGTH = SHIFT_BLOCKS.reduce((sum, block) => sum + block.days, 0);

function isShifts() {
  return yearData().schedule === "shifts";
}

function usesFlexiblePlan() {
  const schedule = yearData().schedule;
  return schedule === "shifts" || schedule === "rotation";
}

function firstMonday(year) {
  const date = new Date(year, 0, 1);
  const day = date.getDay();
  const add = day === 1 ? 0 : day === 0 ? 1 : 8 - day;
  date.setDate(1 + add);
  return isoFromDate(date);
}

function mondayOf(iso) {
  const date = dateFromIso(iso);
  date.setDate(date.getDate() - weekdayMon0(iso));
  return isoFromDate(date);
}

function dayNumber(iso) {
  const date = dateFromIso(iso);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

function daysBetween(from, to) {
  return Math.round(dayNumber(to) - dayNumber(from));
}

function cycleStartIso() {
  const saved = yearData().cycleStart;
  if (saved) return saved;
  return isShifts() ? `${state.year}-01-01` : firstMonday(state.year);
}

function rotationShift(iso) {
  const weeks = Math.floor(daysBetween(mondayOf(cycleStartIso()), iso) / 7);
  const mod = ((weeks % 3) + 3) % 3;
  return mod === 2 ? "afternoon" : "morning";
}

function cycleInfo(iso) {
  let index = daysBetween(cycleStartIso(), iso) % SHIFT_LENGTH;
  if (index < 0) index += SHIFT_LENGTH;
  for (const block of SHIFT_BLOCKS) {
    if (index < block.days) return block;
    index -= block.days;
  }
  return SHIFT_BLOCKS[0];
}

function baseScheduled(iso) {
  if (isShifts()) return cycleInfo(iso).shift !== null;
  return !isWeekend(iso);
}

function sameYearMonth(iso, monthIndex) {
  if (!iso || !iso.startsWith(`${state.year}-`)) return "";
  const date = dateFromIso(iso);
  return date.getMonth() === monthIndex ? iso : "";
}

function summerEndIso() {
  return sameYearMonth(yearData().summerEnd, 5);
}

function summerStartIso() {
  return sameYearMonth(yearData().summerStart, 8);
}

function rotationNaturalShift(iso) {
  const end = summerEndIso();
  const start = summerStartIso();
  const month = dateFromIso(iso).getMonth();
  const afterLastAfternoon = end ? iso > end : month > 5;
  const beforeFirstAfternoon = start ? iso < start : month < 8;
  if (afterLastAfternoon && beforeFirstAfternoon) return "morning";
  if (start && iso >= start) {
    const weeks = Math.floor(daysBetween(mondayOf(start), iso) / 7);
    const mod = ((weeks % 3) + 3) % 3;
    return mod === 0 ? "afternoon" : "morning";
  }
  if (end && iso === end) return "afternoon";
  return rotationShift(iso);
}

function naturalShift(iso) {
  const schedule = yearData().schedule;
  if (schedule === "rotation") return rotationNaturalShift(iso);
  if (schedule === "shifts") return cycleInfo(iso).shift || "morning";
  return "morning";
}

function resolvedShift(iso) {
  const mark = yearData().marks[iso];
  if (mark?.shift === "morning" || mark?.shift === "afternoon") return mark.shift;
  return naturalShift(iso);
}

function patternSaysWork(iso) {
  const mark = yearData().marks[iso];
  if (usesFlexiblePlan()) {
    if (mark?.plan === "rest") return false;
    if (mark?.plan === "work") return true;
  }
  return baseScheduled(iso);
}

function shiftLabel(shift) {
  return shift === "afternoon" ? "tarde" : "mañana";
}

function observeHolidays(entries) {
  const used = new Set();
  const placed = [];
  for (const [date, name, scope, custom] of entries) {
    let cursor = dateFromIso(date);
    const fromSunday = cursor.getDay() === 0;
    if (fromSunday) cursor.setDate(cursor.getDate() + 1);
    let iso = isoFromDate(cursor);
    while (used.has(iso)) {
      cursor.setDate(cursor.getDate() + 1);
      iso = isoFromDate(cursor);
    }
    used.add(iso);
    placed.push({
      date: iso,
      name,
      scope,
      custom: Boolean(custom),
      movedFrom: fromSunday ? date : null
    });
  }
  return placed;
}

function holidayMap() {
  const data = yearData();
  const official = observeHolidays(holidaysForYear(state.year));
  const map = new Map();
  for (const item of official) {
    const hidden = data.removedHolidays.includes(item.date) || data.removedHolidays.includes(item.movedFrom);
    if (!hidden) map.set(item.date, item);
  }
  const custom = observeHolidays(data.addedHolidays.map((item) => [item.date, item.name, "Propio", true]));
  for (const item of custom) map.set(item.date, item);
  return map;
}

function eachIso(year, fn) {
  const cursor = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);
  while (cursor <= end) {
    fn(isoFromDate(cursor), cursor);
    cursor.setDate(cursor.getDate() + 1);
  }
}

function isMandatoryExcess(iso, holidays = holidayMap()) {
  if (!iso.endsWith("-12-24")) return false;
  if (!patternSaysWork(iso)) return false;
  if (holidays.get(iso)) return false;
  return true;
}

function dayInfo(iso, holidays = holidayMap()) {
  const holiday = holidays.get(iso) || null;
  const scheduled = patternSaysWork(iso);
  const weekend = !scheduled;
  const mark = yearData().marks[iso] || null;
  const workedHoliday = Boolean(holiday && scheduled && mark?.holidayWorked);
  const holidayOnRest = Boolean(holiday && !scheduled);
  const fixedExcess = !holiday && scheduled && iso.endsWith("-12-24");
  let kind = "work";
  if (workedHoliday) kind = "holidayWorked";
  else if (holiday) kind = "holiday";
  else if (!scheduled) kind = "weekend";
  else if (fixedExcess) kind = "excess";
  else if (mark?.type === "vacation" || mark?.type === "excess" || mark?.type === "leave") kind = mark.type;
  const laborable = kind !== "holiday" && kind !== "weekend";
  const shift = resolvedShift(iso);
  const owner = kind === "excess" ? (fixedExcess || mark?.owner === "company" ? "company" : "mine") : null;
  return { iso, holiday, weekend, scheduled, mark, kind, laborable, shift, fixedExcess, owner, workedHoliday, holidayOnRest };
}

function ensureMandatoryExcess() {
  const iso = `${state.year}-12-24`;
  if (!isMandatoryExcess(iso)) return;
  const mark = yearData().marks[iso];
  if (mark?.type === "excess" && mark.owner === "company") return;
  const next = { type: "excess", owner: "company" };
  if (mark?.note) next.note = mark.note;
  yearData().marks[iso] = next;
  saveState();
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function formatNum(value) {
  return numberFormat.format(round2(value));
}

function compute(holidays = holidayMap()) {
  const data = yearData();
  let weekdays = 0;
  let holidayWeekday = 0;
  let holidayWeekend = 0;
  let holidayWorked = 0;
  const counts = { vacation: 0, excess: 0, excessMine: 0, excessCompany: 0, leave: 0, work: 0, morning: 0, afternoon: 0, night: 0 };
  eachIso(state.year, (iso) => {
    const info = dayInfo(iso, holidays);
    const scheduled = patternSaysWork(iso);
    if (scheduled) weekdays += 1;
    if (info.holidayOnRest) holidayWeekend += 1;
    if (info.holiday && scheduled && !info.workedHoliday) holidayWeekday += 1;
    if (!info.laborable) return;
    if (info.kind === "work" || info.kind === "holidayWorked") {
      counts.work += 1;
      counts[info.shift] += 1;
      if (info.workedHoliday) holidayWorked += 1;
    } else {
      counts[info.kind] += 1;
      if (info.kind === "excess") {
        if (info.owner === "company") counts.excessCompany += 1;
        else counts.excessMine += 1;
      }
    }
  });
  const laborables = weekdays - holidayWeekday;
  const hoursPerDay = Number(data.hoursPerDay) || 8;
  const allowance = Number(data.vacationAllowance) || 0;
  const annualHours = Number(data.annualHours) || 0;
  const theoretical = laborables * hoursPerDay;
  const afterVacation = theoretical - allowance * hoursPerDay;
  const excessHours = afterVacation - annualHours;
  const excessDays = excessHours / hoursPerDay;
  const baseExcess = Math.max(0, excessDays);
  const eveIso = `${state.year}-12-24`;
  const eveCount = isMandatoryExcess(eveIso, holidays) ? 1 : 0;
  const eveOnRest = !patternSaysWork(eveIso) && !holidays.get(eveIso) ? 1 : 0;
  const totalExcess = baseExcess + holidayWeekend + eveOnRest;
  const personalCap = Math.min(PERSONAL_COMPENSATORY, Math.max(0, baseExcess - eveCount));
  const companyQuota = Math.max(eveCount + holidayWeekend + eveOnRest, totalExcess - personalCap);
  const markedOff = counts.vacation + counts.excess + counts.leave;
  const plannedHours = (laborables - markedOff) * hoursPerDay;
  return {
    weekdays,
    holidayWeekday,
    holidayWeekend,
    holidayTotal: holidayWeekday + holidayWeekend,
    laborables,
    hoursPerDay,
    allowance,
    annualHours,
    theoretical,
    excessHours,
    excessDays,
    holidayOnRest: holidayWeekend,
    holidayWorked,
    eveCount,
    eveOnRest,
    totalExcess,
    personalCap,
    companyQuota,
    plannedHours,
    gap: plannedHours - annualHours,
    counts
  };
}

function cleanMark(mark, iso) {
  if (!mark) return null;
  const next = {};
  if (mark.plan === "work" || mark.plan === "rest") next.plan = mark.plan;
  if (next.plan !== "rest" && mark.type && mark.type !== "work") next.type = mark.type;
  if (next.type === "excess" && (mark.owner === "mine" || mark.owner === "company")) next.owner = mark.owner;
  if ((mark.shift === "morning" || mark.shift === "afternoon") && mark.shift !== naturalShift(iso)) next.shift = mark.shift;
  if (mark.holidayWorked) next.holidayWorked = true;
  if (mark.note) next.note = mark.note;
  return Object.keys(next).length ? next : null;
}

function mineCount(exceptIso) {
  const holidays = holidayMap();
  let count = 0;
  for (const [iso, mark] of Object.entries(yearData().marks)) {
    if (iso === exceptIso || mark.type !== "excess") continue;
    if (isMandatoryExcess(iso, holidays) || mark.owner === "company") continue;
    count += 1;
  }
  return count;
}

function setMark(iso, patch) {
  const fixed = isMandatoryExcess(iso);
  if (fixed && ((patch.type && patch.type !== "excess") || patch.owner === "mine")) return false;
  if (!fixed && patch.owner === "mine") {
    const current = yearData().marks[iso];
    const alreadyMine = current?.type === "excess" && current.owner !== "company";
    if (!alreadyMine && mineCount(iso) >= compute().personalCap) return false;
  }
  const prev = yearData().marks[iso] || {};
  const merged = { ...prev, ...patch };
  if (fixed) {
    merged.type = "excess";
    merged.owner = "company";
  }
  if (merged.type === "excess" && merged.owner !== "company") merged.owner = "mine";
  if (merged.type !== "excess") delete merged.owner;
  if (patch.type && patch.type !== "work") delete merged.shift;
  const cleaned = cleanMark(merged, iso);
  if (cleaned) yearData().marks[iso] = cleaned;
  else delete yearData().marks[iso];
  saveState();
  return true;
}

function setHolidayWorked(iso, worked) {
  const prev = yearData().marks[iso] || {};
  const merged = { ...prev };
  if (worked) merged.holidayWorked = true;
  else delete merged.holidayWorked;
  const cleaned = cleanMark(merged, iso);
  if (cleaned) yearData().marks[iso] = cleaned;
  else delete yearData().marks[iso];
  saveState();
}

function setPlan(iso, plan) {
  const prev = yearData().marks[iso] || {};
  const merged = { ...prev, plan };
  if (plan === "rest") {
    delete merged.type;
    delete merged.owner;
    delete merged.shift;
  }
  const matchesPattern = plan === "work" ? baseScheduled(iso) : !baseScheduled(iso);
  if (matchesPattern) delete merged.plan;
  const cleaned = cleanMark(merged, iso);
  if (cleaned) yearData().marks[iso] = cleaned;
  else delete yearData().marks[iso];
  saveState();
}

function applyRange(from, to, action) {
  if (from > to) [from, to] = [to, from];
  const holidays = holidayMap();
  let touched = 0;
  let keptEve = false;
  let skippedCap = 0;
  const changesType = action !== "morning" && action !== "afternoon";
  eachIso(state.year, (iso) => {
    if (iso < from || iso > to) return;
    if (action === "plan-work" || action === "plan-rest") {
      if (!usesFlexiblePlan() || holidays.get(iso)) return;
      setPlan(iso, action === "plan-work" ? "work" : "rest");
      touched += 1;
      return;
    }
    const info = dayInfo(iso, holidays);
    if (!info.laborable) return;
    if (action === "excess-mine" || action === "excess-company") {
      if (info.fixedExcess && action === "excess-mine") {
        keptEve = true;
        return;
      }
      const owner = action === "excess-company" || info.fixedExcess ? "company" : "mine";
      if (!setMark(iso, { type: "excess", owner })) {
        skippedCap += 1;
        return;
      }
      touched += 1;
      return;
    }
    if (info.fixedExcess && changesType) {
      keptEve = true;
      return;
    }
    if (action === "morning" || action === "afternoon") {
      if (info.kind !== "work") return;
      setMark(iso, { shift: action });
    } else {
      setMark(iso, { type: action });
    }
    touched += 1;
  });
  return { touched, keptEve, skippedCap };
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}

function syncConditionInputs() {
  const data = yearData();
  if (document.activeElement !== annualHoursInput) annualHoursInput.value = data.annualHours;
  if (document.activeElement !== hoursPerDayInput) hoursPerDayInput.value = data.hoursPerDay;
  if (document.activeElement !== vacationAllowanceInput) vacationAllowanceInput.value = data.vacationAllowance;
  $("yearLabel").textContent = String(state.year);
  $("prevYear").disabled = state.year <= FIRST_YEAR;
  renderScheduleUi();
  annualHoursInput.title = state.year === FIRST_YEAR
    ? "Jornada pactada para 2027"
    : "Parte de la jornada del año anterior. Cámbiala si se negocia otra.";
}

function renderStats() {
  const stats = compute();
  $("formula").textContent = formulaText(stats);
  $("mVacation").textContent = `${stats.counts.vacation}/${formatNum(stats.allowance)}`;
  $("mVacationSub").textContent = stats.counts.vacation > stats.allowance
    ? `Te pasas en ${formatNum(stats.counts.vacation - stats.allowance)}`
    : "días laborables";
  $("mExcess").textContent = `${stats.counts.excessMine}/${formatNum(stats.personalCap)}`;
  $("mExcessSub").textContent = "los eliges tú";
  $("mCompany").textContent = `${stats.counts.excessCompany}/${formatNum(stats.companyQuota)}`;
  $("mCompanySub").textContent = companySubtitle(stats);
  $("mLeave").textContent = String(stats.counts.leave);
  $("mHours").textContent = formatNum(stats.plannedHours);
  const gap = stats.gap;
  $("mHoursSub").textContent = Math.abs(gap) < 0.05
    ? "cuadran con la jornada"
    : gap > 0
      ? `${formatNum(gap)} h de más hasta marcar libres`
      : `${formatNum(Math.abs(gap))} h por debajo de la jornada`;
  $("mHours").parentElement.classList.toggle("warn", Math.abs(gap) >= 0.05);
  $("mShifts").textContent = String(stats.counts.work);
  $("mShiftsSub").textContent = `${stats.counts.morning} mañana · ${stats.counts.afternoon} tarde`;
  $("mVacation").parentElement.classList.toggle("warn", stats.counts.vacation > stats.allowance);
  $("mExcess").parentElement.classList.toggle("warn", stats.counts.excessMine > stats.personalCap + 0.01);
  $("mCompany").parentElement.classList.toggle("warn", stats.counts.excessCompany > stats.companyQuota + 0.01);
}

function formulaText(stats) {
  const year = state.year;
  const excess = stats.excessDays;
  const workIntro = isShifts()
    ? `En ${year} el ciclo marca ${stats.weekdays} días de trabajo. ${stats.holidayWeekday} festivos caen en uno de esos días, así que quedan ${stats.laborables} laborables`
    : `En ${year} hay ${stats.weekdays} lunes a viernes. ${stats.holidayWeekday} festivos caen entre semana, así que quedan ${stats.laborables} días laborables`;
  const base = `${workIntro} (${formatNum(stats.theoretical)} h a ${formatNum(stats.hoursPerDay)} h).${scheduleSentence()}${sundaySentence()}`;
  const eve = eveSentence();
  if (excess < -0.01 && stats.totalExcess <= 0) {
    return `${base} Con ${formatNum(stats.allowance)} días de vacaciones te quedas en ${formatNum(stats.theoretical - stats.allowance * stats.hoursPerDay)} h, por debajo de la jornada de ${formatNum(stats.annualHours)} h. No salen compensatorios de la jornada.${holidayGeneratedSentence(stats)}${eve}`;
  }
  const generated = holidayGeneratedSentence(stats);
  return `${base} Las ${formatNum(stats.allowance)} vacaciones restan ${formatNum(stats.allowance * stats.hoursPerDay)} h. Para no pasar de ${formatNum(stats.annualHours)} h salen ${formatNum(excess)} compensatorios.${generated} En total son ${formatNum(stats.totalExcess)}: ${formatNum(stats.personalCap)} los eliges tú y ${formatNum(stats.companyQuota)} los pone la empresa.${eve} Los permisos no gastan ese cupo.`;
}

function companySubtitle(stats) {
  const bits = [];
  if (stats.eveCount) bits.push("incluye el 24 de diciembre");
  if (stats.eveOnRest) bits.push("el 24 en descanso suma 1");
  if (stats.holidayOnRest) bits.push(`${formatNum(stats.holidayOnRest)} por festivo en descanso`);
  if (stats.holidayWorked) bits.push(`${formatNum(stats.holidayWorked)} por festivo trabajado`);
  return bits.length ? `los pone la empresa · ${bits.join(" · ")}` : "los pone la empresa";
}

function holidayGeneratedSentence(stats) {
  const parts = [];
  if (stats.holidayOnRest) {
    parts.push(`${formatNum(stats.holidayOnRest)} festivos caen en descanso: no cuentan como festivo librado y suman ${formatNum(stats.holidayOnRest)} compensatorios`);
  }
  if (stats.holidayWorked) {
    parts.push(`${formatNum(stats.holidayWorked)} festivos se trabajan y cada uno suma un compensatorio`);
  }
  return parts.length ? ` ${parts.join(". ")}.` : "";
}

function scheduleSentence() {
  const schedule = yearData().schedule;
  if (schedule === "rotation") {
    const end = summerEndIso();
    const start = summerStartIso();
    const endText = end ? ` El último día de tarde en junio es el ${dayMonth.format(dateFromIso(end))}.` : " En junio las tardes siguen el ciclo hasta el 30.";
    const startText = start ? ` Las tardes vuelven el ${dayMonth.format(dateFromIso(start))}.` : " En septiembre las tardes vuelven según el ciclo.";
    return ` De lunes a viernes: dos semanas de mañana y una de tarde. Julio y agosto son solo de mañana.${endText}${startText}`;
  }
  if (schedule === "shifts") return " Turno 7 tardes, 2 descansos, 7 mañanas, 3 descansos, 5 mañanas y 4 descansos.";
  return " Jornada de mañana, de lunes a viernes.";
}

function sundaySentence() {
  const moves = [...holidayMap().values()].filter((item) => item.movedFrom);
  if (!moves.length) return " En Asturias, si un festivo cae en domingo se pasa al lunes. Este año ninguno cae en domingo.";
  const names = moves.map((item) => item.name).join(" y ");
  return ` En Asturias, si un festivo cae en domingo se pasa al lunes: ${names}.`;
}

function eveSentence() {
  const iso = `${state.year}-12-24`;
  const weekday = longDate.format(dateFromIso(iso)).split(",")[0];
  if (!patternSaysWork(iso)) {
    const where = isShifts() ? "en un descanso del turno" : `en ${weekday}`;
    return ` El 24 de diciembre cae ${where}. No se libra ese día, pero suma un compensatorio de la empresa.`;
  }
  if (!isMandatoryExcess(iso)) return "";
  return ` El 24 de diciembre cae en ${weekday}: es compensatorio de la empresa y no cuenta entre los 6 que eliges tú.`;
}

function renderCalendar() {
  const holidays = holidayMap();
  const root = $("calendar");
  const chunks = [];
  for (let month = 0; month < 12; month += 1) {
    const first = new Date(state.year, month, 1);
    const lead = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(state.year, month + 1, 0).getDate();
    let laborableCount = 0;
    const cells = [];
    for (let i = 0; i < lead; i += 1) cells.push(`<span></span>`);
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${state.year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const info = dayInfo(iso, holidays);
      if (info.laborable) laborableCount += 1;
      cells.push(dayButton(info));
    }
    chunks.push(`
      <section class="month" data-month="${month}">
        <header>
          <h2>${MONTHS[month]}</h2>
          <span class="count">${laborableCount} laborables</span>
        </header>
        <div class="weekdays">${WEEKDAYS.map((label) => `<span>${label}</span>`).join("")}</div>
        <div class="days">${cells.join("")}</div>
      </section>
    `);
  }
  root.innerHTML = chunks.join("");
}

function dayButton(info) {
  const classes = ["day", info.kind];
  if (info.kind === "work") {
    classes.push(info.shift === "afternoon" ? "afternoon" : "morning");
  }
  if (info.kind === "excess") classes.push(info.owner === "company" ? "company" : "mine");
  if (info.fixedExcess) classes.push("fixed");
  if (info.iso === todayIso()) classes.push("today");
  const label = dayLabel(info);
  const mark = markHtml(info);
  const current = info.iso === selected ? ` aria-current="date"` : "";
  return `<button type="button" class="${classes.join(" ")}" data-date="${info.iso}"${current} title="${esc(label)}"><span class="n">${Number(info.iso.slice(-2))}</span>${mark}</button>`;
}

function markHtml(info) {
  if (info.kind === "vacation") return `<span class="mark">Vacaciones</span>`;
  if (info.kind === "excess") {
    const who = info.owner === "company" ? "Empresa" : "Mío";
    return `<span class="mark">Compensatorio</span><span class="owner">${who}</span>`;
  }
  if (info.kind === "leave") return `<span class="mark">Permiso</span>`;
  if (info.kind === "holidayWorked") return `<span class="mark">Festivo</span><span class="owner">Trabajado</span>`;
  if (info.kind === "holiday" && info.holidayOnRest) return `<span class="mark">Festivo</span><span class="owner">Exceso</span>`;
  if (info.kind === "holiday") return `<span class="mark">Festivo</span>`;
  if (info.kind === "work" && info.shift === "afternoon") return `<span class="mark">Tarde</span>`;
  if (info.kind === "work") return `<span class="mark">Mañana</span>`;
  return "";
}

function dayLabel(info) {
  const date = longDate.format(dateFromIso(info.iso));
  if (info.workedHoliday) {
    return `${date}. Festivo trabajado: ${info.holiday.name}. Genera un compensatorio de la empresa`;
  }
  if (info.holiday) {
    const moved = info.holiday.movedFrom ? `, pasado del domingo ${dayMonth.format(dateFromIso(info.holiday.movedFrom))}` : "";
    const effect = info.holidayOnRest
      ? ". Cae en descanso: no cuenta como festivo librado y genera un compensatorio"
      : ". Si lo libras, no genera otro exceso. Si lo trabajas, sí";
    return `${date}. Festivo: ${info.holiday.name} (${info.holiday.scope}${moved})${effect}`;
  }
  if (info.weekend) return `${date}. ${isShifts() ? "Descanso del turno" : "Fin de semana"}`;
  const names = {
    work: "Día de trabajo",
    vacation: "Vacaciones",
    excess: info.owner === "company" ? "Compensatorio de la empresa" : "Compensatorio a mi elección",
    leave: "Permiso retribuido"
  };
  const shift = info.kind === "work" ? `, turno de ${shiftLabel(info.shift)}` : "";
  const note = info.mark?.note ? `. ${info.mark.note}` : "";
  return `${date}. ${names[info.kind]}${shift}${note}`;
}

function renderEditor() {
  const info = dayInfo(selected);
  $("editorKicker").textContent = info.workedHoliday
    ? "Festivo trabajado"
    : info.laborable
      ? "Día laborable"
      : info.holiday
        ? "Festivo"
        : (isShifts() ? "Descanso" : "Fin de semana");
  $("editorTitle").textContent = longDate.format(dateFromIso(info.iso));
  $("editorStatus").textContent = info.fixedExcess
    ? (isShifts()
      ? "Compensatorio de la empresa. El 24 de diciembre te toca trabajar: lo pone la empresa y no cuenta entre los 6 que eliges tú."
      : "Compensatorio de la empresa. El 24 de diciembre cae entre semana: lo pone la empresa y no cuenta entre los 6 que eliges tú.")
    : (dayLabel(info).split(". ").slice(1).join(". ") || "Día laborable de trabajo.");
  const showWorkEditor = info.laborable && !info.workedHoliday;
  $("editorWork").classList.toggle("hidden", !showWorkEditor);
  $("editorLocked").classList.toggle("hidden", showWorkEditor);
  $("makeRest").classList.toggle("hidden", !usesFlexiblePlan() || !info.laborable);
  if (!info.laborable) {
    const restText = isShifts()
      ? "Día de descanso del ciclo. Si esa vuelta te toca trabajar, márcalo como día de trabajo."
      : "Sábado y domingo quedan fuera de la jornada.";
    const holidayText = info.workedHoliday
      ? "Este festivo se trabaja: entra en la jornada y genera un compensatorio de la empresa."
      : info.holidayOnRest
        ? "Este festivo cae en descanso. No cuenta como festivo librado y suma un compensatorio de la empresa."
        : "Festivo en día de trabajo. Si lo libras, ya cuenta como el descanso de ese festivo. Si lo trabajas, genera un compensatorio.";
    $("editorLocked").innerHTML = info.holiday || info.workedHoliday
      ? holidayText
      : `${restText}${usesFlexiblePlan() ? ' <button type="button" class="ghost" id="makeWork">Este día se trabaja</button>' : ""}`;
    if ($("makeWork")) {
      $("makeWork").addEventListener("click", () => {
        setPlan(selected, "work");
        refresh();
      });
    }
  }
  if (info.workedHoliday) {
    $("editorLocked").textContent = "Este festivo se trabaja: entra en la jornada y genera un compensatorio de la empresa.";
  }
  const stats = compute();
  const capFull = stats.counts.excessMine >= stats.personalCap && info.owner !== "mine";
  document.querySelectorAll(".choice").forEach((button) => {
    const pressed = button.dataset.type === "excess"
      ? info.kind === "excess" && button.dataset.owner === info.owner
      : button.dataset.type === info.kind;
    button.setAttribute("aria-pressed", String(pressed));
    const blockedMine = button.dataset.owner === "mine" && (info.fixedExcess || capFull);
    const blockedOther = info.fixedExcess && button.dataset.type !== "excess";
    button.disabled = blockedMine || blockedOther;
  });
  const showShift = info.kind === "work";
  $("shiftBlock").classList.toggle("hidden", !showShift);
  $("dayMorning").setAttribute("aria-pressed", String(info.shift === "morning"));
  $("dayAfternoon").setAttribute("aria-pressed", String(info.shift === "afternoon"));
  if (document.activeElement !== $("dayNote")) $("dayNote").value = info.mark?.note || "";
  $("rangeFrom").value = selected;
  if (!$("rangeTo").value || $("rangeTo").dataset.user !== "1") $("rangeTo").value = selected;
  renderHolidayTools(info);
  renderHolidayList();
}

function renderHolidayTools(info) {
  const box = $("holidayTools");
  if (info.fixedExcess) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  if (info.holiday || info.workedHoliday) {
    box.classList.remove("hidden");
    const workChoice = info.scheduled
      ? `<div class="seg" role="group" aria-label="Trabajar el festivo">
          <button type="button" class="seg-btn" id="restHoliday" aria-pressed="${!info.workedHoliday}">Lo libro</button>
          <button type="button" class="seg-btn" id="workHoliday" aria-pressed="${info.workedHoliday}">Lo trabajo</button>
        </div>`
      : "";
    box.innerHTML = `${workChoice}<button type="button" class="ghost" id="removeHoliday">Quitar este festivo</button>`;
    if ($("workHoliday")) {
      $("workHoliday").addEventListener("click", () => {
        setHolidayWorked(info.iso, true);
        refresh();
      });
      $("restHoliday").addEventListener("click", () => {
        setHolidayWorked(info.iso, false);
        refresh();
      });
    }
    $("removeHoliday").addEventListener("click", () => {
      const data = yearData();
      if (info.holiday.custom) {
        data.addedHolidays = data.addedHolidays.filter((item) => item.date !== info.iso);
      } else if (!data.removedHolidays.includes(info.iso)) {
        data.removedHolidays.push(info.iso);
      }
      if (data.marks[info.iso]) delete data.marks[info.iso].holidayWorked;
      saveState();
      refresh();
    });
    return;
  }
  if (!info.laborable && !info.weekend) {
    box.classList.add("hidden");
    return;
  }
  if (info.weekend || info.laborable) {
    box.classList.remove("hidden");
    box.innerHTML = `
      <p class="block-label">Festivo propio</p>
      <input id="customHolidayName" type="text" maxlength="60" placeholder="Nombre del festivo">
      <button type="button" class="ghost" id="addHoliday" style="margin-top:8px">Marcar este día como festivo</button>
    `;
    $("addHoliday").addEventListener("click", () => {
      const name = $("customHolidayName").value.trim();
      if (!name) return;
      const data = yearData();
      data.addedHolidays = data.addedHolidays.filter((item) => item.date !== info.iso);
      data.removedHolidays = data.removedHolidays.filter((date) => date !== info.iso);
      data.addedHolidays.push({ date: info.iso, name });
      delete data.marks[info.iso];
      saveState();
      refresh();
    });
  }
}

function renderHolidayList() {
  const holidays = [...holidayMap().entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const note = state.year > FIRST_YEAR
    ? `<li class="holiday-note"><span>Antroxu y San Pedro son los locales habituales de Gijón. Si el Ayuntamiento publica otros, quita el que no valga y añade el nuevo.</span></li>`
    : "";
  $("holidayList").innerHTML = note + holidays.map(([date, item]) => {
    const label = longDate.format(dateFromIso(date));
    const moved = item.movedFrom ? ` · pasado del domingo ${esc(dayMonth.format(dateFromIso(item.movedFrom)))}` : "";
    return `<li><span>${esc(label)} · ${esc(item.name)}${moved}</span><span>${esc(item.scope)}</span></li>`;
  }).join("");
}

function refresh() {
  ensureMandatoryExcess();
  renderWorkerUi();
  renderInstallHint();
  syncConditionInputs();
  renderStats();
  renderCalendar();
  renderEditor();
}

function readNumber(input, min, max, fallback) {
  const value = Number(input.value);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

store = loadStore();
state = activeWorker().calendar;
selected = firstOpenDay(state.year);

$("workerSelect").addEventListener("change", () => {
  switchWorker($("workerSelect").value);
});

$("workerAdd").addEventListener("click", () => {
  addWorker($("workerName").value);
});

$("workerName").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    addWorker($("workerName").value);
  }
});

$("workerRename").addEventListener("click", () => {
  const next = prompt("Nuevo nombre del trabajador", activeWorker().name);
  if (next != null) renameWorker(next);
});

$("workerDelete").addEventListener("click", () => {
  deleteWorker();
});

$("exportBackup").addEventListener("click", () => {
  exportBackup();
});

$("importBackup").addEventListener("click", () => {
  $("importBackupFile").value = "";
  $("importBackupFile").click();
});

$("importBackupFile").addEventListener("change", () => {
  const file = $("importBackupFile").files?.[0];
  importBackupFile(file);
});

annualHoursInput.addEventListener("input", () => {
  yearData().annualHours = readNumber(annualHoursInput, 1, 2500, yearData().annualHours);
  saveState();
  renderStats();
});

hoursPerDayInput.addEventListener("input", () => {
  yearData().hoursPerDay = readNumber(hoursPerDayInput, 1, 12, yearData().hoursPerDay);
  saveState();
  renderStats();
});

vacationAllowanceInput.addEventListener("input", () => {
  yearData().vacationAllowance = readNumber(vacationAllowanceInput, 0, 60, yearData().vacationAllowance);
  saveState();
  renderStats();
});

$("scheduleMode").addEventListener("change", () => {
  yearData().schedule = $("scheduleMode").value;
  if (!yearData().cycleStart) yearData().cycleStart = cycleStartIso();
  saveState();
  refresh();
});

$("cycleStart").addEventListener("change", () => {
  if (!$("cycleStart").value) return;
  yearData().cycleStart = $("cycleStart").value;
  saveState();
  refresh();
});

function setSummerDate(key, value, monthIndex) {
  yearData()[key] = sameYearMonth(value, monthIndex);
  saveState();
  refresh();
}

$("summerEnd").addEventListener("change", () => {
  setSummerDate("summerEnd", $("summerEnd").value, 5);
});

$("summerStart").addEventListener("change", () => {
  setSummerDate("summerStart", $("summerStart").value, 8);
});

$("makeRest").addEventListener("click", () => {
  if (!usesFlexiblePlan() || !dayInfo(selected).laborable) return;
  setPlan(selected, "rest");
  refresh();
});

function renderScheduleUi() {
  const schedule = yearData().schedule || "normal";
  const flexible = schedule !== "normal";
  if (document.activeElement !== $("scheduleMode")) $("scheduleMode").value = schedule;
  $("cycleStartField").classList.toggle("hidden", !flexible);
  $("summerEndField").classList.toggle("hidden", schedule !== "rotation");
  $("summerStartField").classList.toggle("hidden", schedule !== "rotation");
  $("cycleHint").classList.toggle("hidden", !flexible);
  $("legendRest").textContent = schedule === "shifts" ? "Descanso" : "Fin de semana";
  if (schedule === "rotation") {
    $("cycleStartLabel").textContent = "Primera semana de mañana";
    $("cycleHint").textContent = "Dos semanas de mañana y una de tarde, de lunes a viernes. Julio y agosto son solo de mañana. El último día de tarde de junio y el primero de septiembre marcan dónde se corta y dónde vuelven las tardes.";
    $("summerEnd").min = `${state.year}-06-01`;
    $("summerEnd").max = `${state.year}-06-30`;
    $("summerStart").min = `${state.year}-09-01`;
    $("summerStart").max = `${state.year}-09-30`;
    if (document.activeElement !== $("summerEnd")) $("summerEnd").value = summerEndIso();
    if (document.activeElement !== $("summerStart")) $("summerStart").value = summerStartIso();
  }
  if (schedule === "shifts") {
    $("cycleStartLabel").textContent = "Primer día de las 7 tardes";
    $("cycleHint").textContent = "Después: 2 descansos, 7 mañanas, 3 descansos, 5 mañanas y 4 descansos. Luego vuelve a empezar.";
  }
  if (document.activeElement !== $("cycleStart")) $("cycleStart").value = cycleStartIso();
  document.querySelectorAll(".plan-option").forEach((option) => {
    option.hidden = !flexible;
    option.disabled = !flexible;
  });
  if ($("rangeAction").selectedOptions[0]?.hidden) $("rangeAction").value = "vacation";
}

function firstOpenDay(year) {
  const today = todayIso();
  if (today.startsWith(String(year))) return today;
  let iso = `${year}-01-01`;
  while (!dayInfo(iso).laborable) {
    const next = dateFromIso(iso);
    next.setDate(next.getDate() + 1);
    iso = isoFromDate(next);
  }
  return iso;
}

function showYear(year) {
  state.year = year;
  selected = firstOpenDay(year);
  $("rangeTo").dataset.user = "";
  saveState();
  refresh();
}

$("prevYear").addEventListener("click", () => {
  if (state.year > FIRST_YEAR) showYear(state.year - 1);
});

$("nextYear").addEventListener("click", () => showYear(state.year + 1));

$("calendar").addEventListener("click", (event) => {
  const button = event.target.closest("[data-date]");
  if (!button) return;
  selected = button.dataset.date;
  $("rangeTo").dataset.user = "";
  renderCalendar();
  renderEditor();
  if (window.matchMedia("(max-width: 860px)").matches) {
    document.querySelector(".editor").scrollIntoView({ block: "nearest" });
  }
});

document.querySelector(".choice-grid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-type]");
  if (!button || button.disabled || !dayInfo(selected).laborable) return;
  const patch = { type: button.dataset.type };
  if (button.dataset.owner) patch.owner = button.dataset.owner;
  setMark(selected, patch);
  refresh();
});

$("dayMorning").addEventListener("click", () => {
  if (dayInfo(selected).kind !== "work") return;
  setMark(selected, { shift: "morning" });
  refresh();
});

$("dayAfternoon").addEventListener("click", () => {
  if (dayInfo(selected).kind !== "work") return;
  setMark(selected, { shift: "afternoon" });
  refresh();
});

$("dayNote").addEventListener("input", () => {
  if (!dayInfo(selected).laborable) return;
  setMark(selected, { note: $("dayNote").value.trim() });
  renderStats();
  renderCalendar();
});

$("rangeTo").addEventListener("input", () => {
  $("rangeTo").dataset.user = "1";
});

$("rangeForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const from = $("rangeFrom").value;
  const to = $("rangeTo").value;
  if (!from || !to) return;
  const { touched, keptEve, skippedCap } = applyRange(from, to, $("rangeAction").value);
  const eveNote = keptEve ? " El 24 de diciembre sigue siendo de la empresa." : "";
  const capNote = skippedCap
    ? ` ${skippedCap} ${skippedCap === 1 ? "día no cabe" : "días no caben"}: solo puedes elegir ${PERSONAL_COMPENSATORY}.`
    : "";
  $("rangeResult").textContent = touched
    ? `He aplicado el cambio en ${touched} día${touched === 1 ? "" : "s"} laborable${touched === 1 ? "" : "s"}.${eveNote}${capNote}`
    : `En ese tramo no hay días laborables a los que aplicar el cambio.${eveNote}${capNote}`;
  refresh();
});

$("clearMarks").addEventListener("click", () => {
  const ok = confirm(`Se borran vacaciones, compensatorios, permisos, notas y turnos concretos de ${state.year}. La jornada y los festivos se quedan. Si el 24 de diciembre cae entre semana, sigue como compensatorio de la empresa.`);
  if (!ok) return;
  yearData().marks = {};
  saveState();
  refresh();
});

$("goToday").addEventListener("click", () => {
  const today = todayIso();
  const year = Number(today.slice(0, 4));
  if (year >= FIRST_YEAR) {
    state.year = year;
    selected = today;
    saveState();
    refresh();
  }
  const node = document.querySelector(`[data-date="${today}"]`);
  if (node) node.scrollIntoView({ behavior: "smooth", block: "center" });
});

$("printBtn").addEventListener("click", () => window.print());

refresh();

if ("serviceWorker" in navigator && isSecureContextForPwa()) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
