// iCalendar (RFC 5545) ohne Abhängigkeiten: lesen, Serientermine auflösen, schreiben.
// Genutzt für iCloud/CalDAV und für abonnierte .ics-Kalender.
import { addDays, localNow, localToUtc } from './util.js';

// ---------- Lesen ----------
export function unfold(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

function parseLine(line) {
  // NAME;PARAM=a;PARAM2="b:c":VALUE  (Doppelpunkte in Anführungszeichen gehören zum Parameter)
  let i = 0, inQ = false;
  for (; i < line.length; i++) { const c = line[i]; if (c === '"') inQ = !inQ; else if (c === ':' && !inQ) break; }
  const head = line.slice(0, i), value = line.slice(i + 1);
  const [name, ...ps] = head.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  const params = {};
  for (const p of ps) { const k = p.indexOf('='); if (k > 0) params[p.slice(0, k).toUpperCase()] = p.slice(k + 1).replace(/^"|"$/g, ''); }
  return { name: name.toUpperCase(), params, value };
}

export const unescapeText = (s) => String(s || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
export const escapeText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

// Häufige Windows-Zeitzonennamen (Outlook/Exchange) auf IANA abbilden
const WIN_TZ = {
  'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest', 'Central European Standard Time': 'Europe/Warsaw',
  'Romance Standard Time': 'Europe/Paris', 'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'GTB Standard Time': 'Europe/Athens', 'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Kiev',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles', 'E. South America Standard Time': 'America/Sao_Paulo', 'AUS Eastern Standard Time': 'Australia/Sydney',
  'New Zealand Standard Time': 'Pacific/Auckland', 'Azores Standard Time': 'Atlantic/Azores', 'UTC': 'UTC',
};
const validTz = (tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
export function normTz(tzid, fallback) {
  if (!tzid) return fallback;
  const t = String(tzid).replace(/^\/[^/]*\//, ''); // z. B. "/mozilla.org/20050126_1/Europe/Berlin"
  if (validTz(t)) return t;
  if (WIN_TZ[t]) return WIN_TZ[t];
  const m = t.match(/[A-Z][a-z]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?/);
  return m && validTz(m[0]) ? m[0] : fallback;
}

/** Datumswert → { date:'YYYY-MM-DD', time:'HH:MM'|null, zone:'UTC'|IANA|null (schwebend) } */
function parseDT(prop) {
  if (!prop) return null;
  const v = prop.value.trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4] || prop.params.VALUE === 'DATE') return { date, time: null, zone: null };
  return { date, time: `${m[4]}:${m[5]}`, zone: m[7] ? 'UTC' : prop.params.TZID || null };
}

function parseDuration(s) {
  const m = String(s || '').match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  const min = ((+m[2] || 0) * 7 * 1440) + ((+m[3] || 0) * 1440) + ((+m[4] || 0) * 60) + (+m[5] || 0) + Math.round((+m[6] || 0) / 60);
  return m[1] === '-' ? -min : min;
}

/** Alle VEVENTs einer .ics-Datei bzw. eines CalDAV-Objekts. */
export function parseICS(text) {
  const events = [];
  let cur = null, depth = 0;
  for (const raw of unfold(text)) {
    if (!raw.trim()) continue;
    const l = parseLine(raw);
    if (l.name === 'BEGIN') {
      if (l.value.toUpperCase() === 'VEVENT' && !cur) { cur = { props: {}, exdates: [] }; depth = 0; continue; }
      if (cur) depth++;
      continue;
    }
    if (l.name === 'END') {
      if (cur && depth > 0) { depth--; continue; }
      if (cur && l.value.toUpperCase() === 'VEVENT') {
        const p = cur.props;
        events.push({
          uid: p.UID?.value || null,
          summary: unescapeText(p.SUMMARY?.value) || '',
          location: unescapeText(p.LOCATION?.value) || null,
          description: unescapeText(p.DESCRIPTION?.value) || null,
          status: (p.STATUS?.value || '').toUpperCase(),
          start: parseDT(p.DTSTART), end: parseDT(p.DTEND), duration: parseDuration(p.DURATION?.value),
          rrule: p.RRULE?.value || null, recurrenceId: parseDT(p['RECURRENCE-ID']), exdates: cur.exdates,
          sequence: Number(p.SEQUENCE?.value || 0),
        });
        cur = null;
      }
      continue;
    }
    if (!cur || depth > 0) continue; // VALARM o. Ä. innerhalb des Termins überspringen
    if (l.name === 'EXDATE') { for (const v of l.value.split(',')) { const d = parseDT({ value: v, params: l.params }); if (d) cur.exdates.push(d); } continue; }
    cur.props[l.name] = l;
  }
  return events;
}

// ---------- Zeit ----------
const toUtcMs = (v, tz) => {
  if (!v) return null;
  if (!v.time) return localToUtc(v.date, '00:00', tz).getTime();
  if (v.zone === 'UTC') { const [y, m, d] = v.date.split('-').map(Number); const [h, mi] = v.time.split(':').map(Number); return Date.UTC(y, m - 1, d, h, mi); }
  return localToUtc(v.date, v.time, normTz(v.zone, tz)).getTime();
};
const keyOf = (v) => (v ? `${v.date}${v.time ? `T${v.time}` : ''}` : '');
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const dow = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** n-ter Wochentag im Monat (n = 1..5 oder -1..-5), sonst null */
function nthWeekday(y, m, wd, n) {
  const dim = daysInMonth(y, m);
  const all = [];
  for (let d = 1; d <= dim; d++) if (dow(ymd(y, m, d)) === wd) all.push(d);
  const d = n > 0 ? all[n - 1] : all[all.length + n];
  return d ? ymd(y, m, d) : null;
}

/** Termin-Datumsliste (Ortszeit des Termins) nach RRULE, bis spätestens untilDate. */
export function expandRRule(rule, startDate, untilDate, collectFrom = startDate, max = 1500) {
  const r = Object.fromEntries(String(rule).split(';').map((p) => p.split('=')).map(([k, v]) => [k.toUpperCase(), v]));
  const freq = r.FREQ, interval = Math.max(1, Number(r.INTERVAL || 1)), count = r.COUNT ? Number(r.COUNT) : Infinity;
  const until = r.UNTIL ? `${r.UNTIL.slice(0, 4)}-${r.UNTIL.slice(4, 6)}-${r.UNTIL.slice(6, 8)}` : null;
  const end = until && until < untilDate ? until : untilDate;
  const byday = r.BYDAY ? r.BYDAY.split(',').map((s) => { const m = s.match(/^([+-]?\d+)?([A-Z]{2})$/); return m ? { n: m[1] ? Number(m[1]) : null, wd: WD.indexOf(m[2]) } : null; }).filter(Boolean) : null;
  const bymonthday = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null;
  const bymonth = r.BYMONTH ? r.BYMONTH.split(',').map(Number) : null;
  const out = [];
  let n = 0;
  // n zählt alle Vorkommen ab Beginn (für COUNT), gesammelt werden nur die ab collectFrom
  const push = (d) => { if (d < startDate) return true; if (d > end || n >= count) return false; n++; if (d >= collectFrom) out.push(d); return out.length < max; };
  const [sy, sm, sd] = startDate.split('-').map(Number);

  if (freq === 'DAILY') {
    for (let d = startDate; d <= end && n < count && out.length < max; d = addDays(d, interval)) { // eslint-disable-line
      if (bymonth && !bymonth.includes(Number(d.slice(5, 7)))) continue;
      if (byday && !byday.some((b) => b.wd === dow(d))) continue;
      if (!push(d)) break;
    }
  } else if (freq === 'WEEKLY') {
    const days = byday ? byday.map((b) => b.wd) : [dow(startDate)];
    const weekStart = addDays(startDate, -((dow(startDate) + 6) % 7)); // Montag
    outer: for (let w = weekStart; w <= end; w = addDays(w, 7 * interval)) {
      for (let i = 0; i < 7; i++) {
        const d = addDays(w, i);
        if (!days.includes(dow(d))) continue;
        if (!push(d)) break outer;
      }
      if (out.length >= max) break;
    }
  } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
    const stepM = freq === 'MONTHLY' ? interval : 12 * interval;
    outer: for (let i = 0; i < 5000; i += stepM) {
      const y0 = sy + Math.floor((sm - 1 + i) / 12), m0 = ((sm - 1 + i) % 12) + 1;
      if (ymd(y0, m0, 1) > end) break;
      const months = freq === 'YEARLY' && bymonth ? bymonth.map((m) => [y0, m]) : [[y0, m0]];
      for (const [y, m] of months) {
        if (freq === 'MONTHLY' && bymonth && !bymonth.includes(m)) continue;
        let cands = [];
        if (byday && byday.some((b) => b.n)) cands = byday.map((b) => nthWeekday(y, m, b.wd, b.n || 1)).filter(Boolean);
        else if (byday) { for (let d = 1; d <= daysInMonth(y, m); d++) if (byday.some((b) => b.wd === dow(ymd(y, m, d)))) cands.push(ymd(y, m, d)); }
        else if (bymonthday) cands = bymonthday.map((d) => (d > 0 ? d : daysInMonth(y, m) + d + 1)).filter((d) => d >= 1 && d <= daysInMonth(y, m)).map((d) => ymd(y, m, d));
        else if (sd <= daysInMonth(y, m)) cands = [ymd(y, m, sd)];
        for (const d of cands.sort()) if (!push(d)) break outer;
      }
    }
  } else {
    push(startDate);
  }
  return out;
}

/**
 * Termine im Zeitraum [fromDate, toDate) als Einzeltermine in der Zeitzone tz.
 * Serien werden aufgelöst, Ausnahmen (EXDATE) und geänderte Einzeltermine (RECURRENCE-ID) berücksichtigt.
 */
export function expandEvents(events, fromDate, toDate, tz) {
  const fromMs = localToUtc(fromDate, '00:00', tz).getTime(), toMs = localToUtc(toDate, '00:00', tz).getTime();
  const overrides = new Map(); // uid -> Map(key -> event)
  for (const e of events) if (e.recurrenceId && e.uid) { if (!overrides.has(e.uid)) overrides.set(e.uid, new Map()); overrides.get(e.uid).set(keyOf(e.recurrenceId), e); }
  const out = [];
  const emit = (e, start, end, recKey) => {
    if (e.status === 'CANCELLED' || !start) return;
    const allDay = !start.time;
    if (allDay) {
      if (start.date >= toDate) return;
      const last = end && !end.time && end.date > start.date ? addDays(end.date, -1) : start.date;
      if (last < fromDate) return;
      out.push({ uid: e.uid, recurrence: recKey, title: e.summary || '(ohne Titel)', all_day: true, date: start.date < fromDate ? fromDate : start.date, start: null, end: null, location: e.location });
      return;
    }
    const s = toUtcMs(start, tz);
    let en = end ? toUtcMs(end, tz) : null;
    if (en == null || en < s) en = s + (e.duration != null ? e.duration : 60) * 60000;
    if (s >= toMs || en <= fromMs) return;
    const ls = localNow(tz, new Date(s)), le = localNow(tz, new Date(en));
    out.push({ uid: e.uid, recurrence: recKey, title: e.summary || '(ohne Titel)', all_day: false, date: ls.date, start: ls.time, end: le.date === ls.date ? le.time : '23:59', location: e.location });
  };
  for (const e of events) {
    if (e.recurrenceId) continue;
    if (!e.rrule) { emit(e, e.start, e.end, null); continue; }
    const startMs = toUtcMs(e.start, tz), endMs = e.end ? toUtcMs(e.end, tz) : null;
    const durMin = endMs != null ? Math.round((endMs - startMs) / 60000) : e.duration ?? (e.start.time ? 60 : 1440);
    const ex = new Set(e.exdates.map(keyOf).concat(e.exdates.map((x) => x.date)));
    const ov = overrides.get(e.uid) || new Map();
    for (const d of expandRRule(e.rrule, e.start.date, addDays(toDate, 1), addDays(fromDate, -Math.max(1, Math.ceil(durMin / 1440))))) {
      const st = { ...e.start, date: d };
      const k = keyOf(st);
      if (ex.has(k) || (!e.start.time && ex.has(d))) continue;
      const o = ov.get(k) || ov.get(d);
      if (o) { emit(o, o.start, o.end, k); continue; }
      let en;
      if (!st.time) en = { date: addDays(d, Math.max(1, Math.round(durMin / 1440))), time: null, zone: null };
      else {
        const s = toUtcMs(st, tz);
        const z = st.zone === 'UTC' ? 'UTC' : normTz(st.zone, tz);
        const l = localNow(z, new Date(s + durMin * 60000));
        en = { date: l.date, time: l.time, zone: st.zone };
      }
      emit(e, st, en, k);
    }
  }
  return out.sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
}

// ---------- Schreiben ----------
const fold = (line) => {
  const out = []; let cur = '';
  for (const ch of line) { if (Buffer.byteLength(cur + ch) > 74) { out.push(cur); cur = ` ${ch}`; } else cur += ch; }
  out.push(cur); return out.join('\r\n');
};
const stamp = (ms = Date.now()) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const dateVal = (d) => d.replace(/-/g, '');

/** DTSTART/DTEND-Zeilen: ganztägig als DATE, sonst in UTC (überall gültig, ohne VTIMEZONE). */
function timeLines({ date, start, end, all_day }, tz) {
  if (all_day || !start) return [`DTSTART;VALUE=DATE:${dateVal(date)}`, `DTEND;VALUE=DATE:${dateVal(addDays(date, 1))}`];
  const s = localToUtc(date, start, tz).getTime();
  let e = end ? localToUtc(date, end, tz).getTime() : s + 3600e3;
  if (e <= s) e = s + 3600e3;
  return [`DTSTART:${stamp(s)}`, `DTEND:${stamp(e)}`];
}

export function buildEvent({ uid, title, date, start, end, all_day, location, description }, tz) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mein Tag//DE', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${uid}`, `DTSTAMP:${stamp()}`, `CREATED:${stamp()}`, `LAST-MODIFIED:${stamp()}`, ...timeLines({ date, start, end, all_day }, tz),
    `SUMMARY:${escapeText(title)}`];
  if (location) lines.push(`LOCATION:${escapeText(location)}`);
  if (description) lines.push(`DESCRIPTION:${escapeText(description)}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/**
 * Einen bestehenden Termin ändern und den Rest der Datei (Erinnerungen, Teilnehmer …) unverändert lassen.
 * ch: { title?, location?, description?, date?, start?, end?, all_day? }; Zeiten in tz.
 */
export function patchEvent(text, ch, tz) {
  const lines = unfold(text).filter((l) => l !== '');
  const ev = parseICS(text).find((e) => !e.recurrenceId);
  if (!ev) throw new Error('Termin nicht gefunden');
  if (ev.rrule) throw new Error('Wiederkehrende Termine kann ich noch nicht ändern. Bitte in der Kalender-App ändern.');
  let i0 = lines.findIndex((l) => /^BEGIN:VEVENT$/i.test(l)), depth = 0, i1 = -1;
  for (let i = i0 + 1; i < lines.length; i++) {
    if (/^BEGIN:/i.test(lines[i])) depth++;
    else if (/^END:/i.test(lines[i])) { if (depth === 0) { i1 = i; break; } depth--; }
  }
  const body = lines.slice(i0 + 1, i1);
  const top = []; // nur Eigenschaften der obersten Ebene ersetzen
  depth = 0;
  for (const l of body) {
    if (/^BEGIN:/i.test(l)) depth++;
    const name = depth === 0 ? parseLine(l).name : null;
    if (/^END:/i.test(l)) depth--;
    top.push({ l, name });
  }
  const drop = new Set(['DTSTAMP', 'LAST-MODIFIED', 'SEQUENCE']);
  const set = [];
  if (ch.title !== undefined) { drop.add('SUMMARY'); set.push(`SUMMARY:${escapeText(ch.title)}`); }
  if (ch.location !== undefined) { drop.add('LOCATION'); if (ch.location) set.push(`LOCATION:${escapeText(ch.location)}`); }
  if (ch.description !== undefined) { drop.add('DESCRIPTION'); if (ch.description) set.push(`DESCRIPTION:${escapeText(ch.description)}`); }
  if (ch.date || ch.start || ch.end || ch.all_day !== undefined) {
    const wasAllDay = !ev.start.time;
    const oldS = wasAllDay ? null : localNow(tz, new Date(toUtcMs(ev.start, tz)));
    const oldEndMs = ev.end ? toUtcMs(ev.end, tz) : toUtcMs(ev.start, tz) + (ev.duration ?? 60) * 60000;
    const date = ch.date || (wasAllDay ? ev.start.date : oldS.date);
    const allDay = ch.all_day ?? (wasAllDay && !ch.start);
    let start = null, end = null;
    if (!allDay) {
      start = ch.start || oldS?.time || '09:00';
      end = ch.end;
      if (!end) {
        const dur = wasAllDay ? 60 : Math.round((oldEndMs - toUtcMs(ev.start, tz)) / 60000);
        end = localNow(tz, new Date(localToUtc(date, start, tz).getTime() + dur * 60000)).time;
      }
    }
    for (const k of ['DTSTART', 'DTEND', 'DURATION']) drop.add(k);
    set.push(...timeLines({ date, start, end, all_day: allDay }, tz));
  }
  set.push(`DTSTAMP:${stamp()}`, `LAST-MODIFIED:${stamp()}`, `SEQUENCE:${ev.sequence + 1}`);
  const kept = top.filter((x) => !(x.name && drop.has(x.name))).map((x) => x.l);
  const out = [...lines.slice(0, i0 + 1), ...set, ...kept, ...lines.slice(i1)];
  return { text: `${out.map(fold).join('\r\n')}\r\n`, before: ev };
}
