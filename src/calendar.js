import { addDays, localNow, localToUtc } from './util.js';
import { createCaldav } from './caldav.js';
import { parseICS, expandEvents, buildEvent, patchEvent } from './ical.js';
import { safeFeedUrl } from './news.js';

export const GOOGLE_SCOPES = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/tasks';

/** Google Kalender. getState: liefert den App-Zustand; dort können Zugangsdaten unter state.google liegen (in der App eingetragen). */
function createGoogleCalendar(env, getState = () => ({})) {
  const creds = () => {
    const g = getState()?.google || {};
    // Google-App (Client-ID + Secret) immer als Paar: .env → selbst in der App eingetragen → die Google-App des Servers (für eingeladene Konten)
    const shared = typeof env.__googleClient === 'function' ? env.__googleClient() || {} : {};
    const pair = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET]
      : g.client_id && g.client_secret ? [g.client_id, g.client_secret]
        : [shared.id, shared.secret];
    // Das in der App verbundene Konto hat Vorrang vor GOOGLE_REFRESH_TOKEN aus der .env (sonst zeigt die App ein anderes Konto an, als man verbunden hat)
    const shared_app = !(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) && !(g.client_id && g.client_secret) && !!shared.id;
    return { id: pair[0], secret: pair[1], refresh: g.refresh_token || env.GOOGLE_REFRESH_TOKEN, shared_app };
  };
  const isConfigured = () => { const c = creds(); return !!(c.id && c.secret && c.refresh); };
  const calId = encodeURIComponent(env.GOOGLE_CALENDAR_ID || 'primary');
  let token = null, exp = 0, tokenFor = null;

  async function accessToken() {
    const c = creds();
    if (!c.refresh) throw new Error('Google ist nicht verbunden');
    if (token && tokenFor === c.refresh && Date.now() < exp - 60_000) return token;
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: c.id, client_secret: c.secret,
        refresh_token: c.refresh, grant_type: 'refresh_token',
      }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`Google-Token: ${j.error_description || j.error || r.status}`);
    token = j.access_token; exp = Date.now() + j.expires_in * 1000; tokenFor = c.refresh;
    return token;
  }

  async function api(path, opts = {}) {
    const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${calId}${path}`, {
      ...opts, headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Kalender: ${j.error?.message || r.status}`);
    return j;
  }

  /** Termine von fromDate (inkl.) bis toDate (exkl.), jeweils 'YYYY-MM-DD' in tz. */
  async function listEvents(fromDate, toDate, tz) {
    if (!isConfigured()) return { configured: false, events: [] };
    const q = new URLSearchParams({
      timeMin: localToUtc(fromDate, '00:00', tz).toISOString(), timeMax: localToUtc(toDate, '00:00', tz).toISOString(),
      singleEvents: 'true', orderBy: 'startTime', maxResults: '100',
    });
    const j = await api(`/events?${q}`);
    const events = (j.items || []).filter((e) => e.status !== 'cancelled').map((e) => {
      const allDay = !!e.start.date;
      const s = allDay ? null : localNow(tz, new Date(e.start.dateTime));
      const en = allDay ? null : localNow(tz, new Date(e.end.dateTime));
      return {
        id: e.id, title: e.summary || '(ohne Titel)', all_day: allDay,
        date: allDay ? e.start.date : s.date, start: s?.time ?? null, end: en?.time ?? null,
        location: e.location || null,
      };
    });
    return { configured: true, events };
  }

  async function createEvent({ title, date, start, end, all_day, description, location }, tz) {
    if (!isConfigured()) throw new Error('Google Kalender ist nicht verbunden');
    const body = { summary: title, description, location };
    if (all_day || !start) {
      body.start = { date }; body.end = { date: addDays(date, 1) };
    } else {
      const endT = end || `${String(Math.min(23, Number(start.slice(0, 2)) + 1)).padStart(2, '0')}:${start.slice(3)}`;
      body.start = { dateTime: `${date}T${start}:00`, timeZone: tz };
      body.end = { dateTime: `${date}T${endT}:00`, timeZone: tz };
    }
    const e = await api('/events', { method: 'POST', body: JSON.stringify(body) });
    return { id: e.id, link: e.htmlLink };
  }

  async function getRaw(id) { return api(`/events/${encodeURIComponent(id)}`); }

  async function updateEvent(id, ch, tz) {
    if (!isConfigured()) throw new Error('Google Kalender ist nicht verbunden');
    const e = await getRaw(id);
    const body = {};
    if (ch.title !== undefined) body.summary = ch.title;
    if (ch.location !== undefined) body.location = ch.location;
    if (ch.description !== undefined) body.description = ch.description;
    if (ch.date || ch.start || ch.end || ch.all_day !== undefined) {
      const wasAllDay = !!e.start.date;
      const oldS = wasAllDay ? null : localNow(tz, new Date(e.start.dateTime));
      const oldE = wasAllDay ? null : localNow(tz, new Date(e.end.dateTime));
      const date = ch.date || (wasAllDay ? e.start.date : oldS.date);
      const allDay = ch.all_day ?? (wasAllDay && !ch.start);
      if (allDay) { body.start = { date }; body.end = { date: addDays(date, 1) }; }
      else {
        const start = ch.start || oldS?.time || '09:00';
        let end = ch.end;
        if (!end) {
          const durMin = oldS && oldE ? (new Date(e.end.dateTime) - new Date(e.start.dateTime)) / 60000 : 60;
          const t = new Date(localToUtc(date, start, tz).getTime() + durMin * 60000);
          end = localNow(tz, t).time;
        }
        body.start = { dateTime: `${date}T${start}:00`, timeZone: tz };
        body.end = { dateTime: `${date}T${end}:00`, timeZone: tz };
      }
    }
    const r = await api(`/events/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) });
    return { id: r.id, title: r.summary };
  }

  async function deleteEvent(id) {
    if (!isConfigured()) throw new Error('Google Kalender ist nicht verbunden');
    const e = await getRaw(id);
    const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${calId}/events/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${await accessToken()}` } });
    if (!r.ok && r.status !== 410) throw new Error(`Kalender: Löschen fehlgeschlagen (${r.status})`);
    return { id, title: e.summary };
  }

  async function email() {
    try { return (await api('')).id || null; } catch { return null; }
  }
  return {
    get configured() { return isConfigured(); },
    creds, listEvents, createEvent, updateEvent, deleteEvent, accessToken, email,
    reset() { token = null; exp = 0; tokenFor = null; },
  };
}

// ---------- iCal: CalDAV-Konto (z. B. iCloud) und abonnierte .ics-Kalender ----------
const b64 = (s) => Buffer.from(s).toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString();
const icsCache = new Map(); // url -> { at, text }

async function fetchIcs(url, allowPrivate) {
  const u = String(url).trim().replace(/^webcals?:\/\//i, 'https://');
  const safe = allowPrivate ? new URL(u).toString() : safeFeedUrl(u);
  const c = icsCache.get(safe);
  if (c && Date.now() - c.at < 15 * 60_000) return c.text;
  const r = await fetch(safe, { signal: AbortSignal.timeout(20_000), headers: { Accept: 'text/calendar, */*' } });
  if (!r.ok) throw new Error(`Kalender-Abo antwortet ${r.status}`);
  if (Number(r.headers.get('content-length') || 0) > 5e6) throw new Error('Kalender-Abo ist zu groß');
  const text = await r.text();
  if (text.length > 5e6) throw new Error('Kalender-Abo ist zu groß');
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('Unter dieser Adresse liegt kein iCal-Kalender (.ics)');
  icsCache.set(safe, { at: Date.now(), text });
  if (icsCache.size > 200) icsCache.delete(icsCache.keys().next().value);
  return text;
}
export const testIcsUrl = (url, allowPrivate = false) => fetchIcs(url, allowPrivate).then((t) => parseICS(t).length);

/**
 * Alle Kalender einer Person zusammen: Google, ein CalDAV-Konto (iCloud …) und .ics-Abos.
 * Gleiche Schnittstelle wie bisher; Termin-IDs: Google unverändert, CalDAV „cd:…“, Abos „ics:…“ (nur lesbar).
 */
export function createCalendar(env, getState = () => ({})) {
  const google = createGoogleCalendar(env, getState);
  const allowPrivate = env.CALDAV_ALLOW_PRIVATE === '1';
  const st = () => getState() || {};
  const dav = () => { const c = st().caldav; return c?.username && c?.password ? c : null; };
  const client = () => { const c = dav(); return c ? createCaldav({ url: c.url, username: c.username, password: c.password, allowPrivate }) : null; };
  const feeds = () => (st().ics_feeds || []).filter((f) => f.url);
  const davCals = () => (dav()?.calendars || []).filter((c) => c.enabled !== false);
  let davCache = null; // { key, at, events }

  async function davEvents(fromDate, toDate, tz) {
    const key = `${fromDate}|${toDate}|${tz}|${davCals().map((c) => c.href).join(',')}`;
    if (davCache?.key === key && Date.now() - davCache.at < 60_000) return davCache.events;
    const cl = client();
    const fromMs = localToUtc(fromDate, '00:00', tz).getTime(), toMs = localToUtc(toDate, '00:00', tz).getTime();
    const out = [];
    for (const cal of davCals()) {
      const objs = await cl.query(cal.href, fromMs, toMs);
      for (const o of objs) {
        for (const e of expandEvents(parseICS(o.data), fromDate, toDate, tz)) {
          out.push({ id: `cd:${b64(o.href)}${e.recurrence ? `~${e.recurrence}` : ''}`, title: e.title, all_day: e.all_day, date: e.date, start: e.start, end: e.end, location: e.location || null, source: 'caldav', calendar: cal.name, readonly: !cal.writable || !!e.recurrence });
        }
      }
    }
    davCache = { key, at: Date.now(), events: out };
    return out;
  }
  async function feedEvents(fromDate, toDate, tz) {
    const out = [];
    for (const f of feeds()) {
      const text = await fetchIcs(f.url, allowPrivate);
      for (const e of expandEvents(parseICS(text), fromDate, toDate, tz)) out.push({ id: `ics:${f.id}:${b64(`${e.uid}|${e.recurrence || ''}`)}`, title: e.title, all_day: e.all_day, date: e.date, start: e.start, end: e.end, location: e.location || null, source: 'ics', calendar: f.name, readonly: true });
    }
    return out;
  }

  const anyConfigured = () => google.configured || !!dav() || feeds().length > 0;
  /** Wohin neue Termine kommen: 'google' oder die Adresse eines CalDAV-Kalenders. */
  function writeTarget() {
    const want = st().calendar_write;
    const writableDav = davCals().filter((c) => c.writable);
    if (want && want !== 'google' && writableDav.some((c) => c.href === want)) return want;
    if (want === 'google' && google.configured) return 'google';
    if (google.configured) return 'google';
    return writableDav.find((c) => c.href === dav()?.write_href)?.href || writableDav[0]?.href || null;
  }

  async function listEvents(fromDate, toDate, tz) {
    if (!anyConfigured()) return { configured: false, events: [] };
    const jobs = [];
    if (google.configured) jobs.push(google.listEvents(fromDate, toDate, tz).then((r) => r.events.map((e) => ({ ...e, source: 'google' }))));
    if (dav()) jobs.push(davEvents(fromDate, toDate, tz));
    if (feeds().length) jobs.push(feedEvents(fromDate, toDate, tz));
    const res = await Promise.allSettled(jobs);
    const ok = res.filter((r) => r.status === 'fulfilled');
    const errors = res.filter((r) => r.status === 'rejected').map((r) => r.reason?.message || String(r.reason));
    if (!ok.length) throw new Error(errors[0] || 'Kalender nicht erreichbar');
    const events = ok.flatMap((r) => r.value).sort((a, b) => (a.date + (a.all_day ? '' : a.start || '')).localeCompare(b.date + (b.all_day ? '' : b.start || '')));
    return { configured: true, events, errors };
  }

  function davRef(id) {
    const [h, rec] = String(id).slice(3).split('~');
    if (rec) throw new Error('Das ist ein Serientermin. Einzelne Termine einer Serie kann ich noch nicht ändern, bitte in der Kalender-App.');
    return unb64(h);
  }
  const readOnly = () => { throw new Error('Dieser Termin kommt aus einem abonnierten Kalender (.ics) und kann nur gelesen werden.'); };

  async function createEvent(input, tz) {
    const target = writeTarget();
    if (!target) throw new Error('Kein Kalender zum Eintragen verbunden (Google oder iCloud unter „Über dich → Verbunden“)');
    if (target === 'google') return { ...(await google.createEvent(input, tz)), calendar: 'Google' };
    const cl = client();
    const { uid, href } = cl.newHref(target);
    await cl.put(href, buildEvent({ uid, ...input }, tz), null);
    davCache = null;
    return { id: `cd:${b64(href)}`, calendar: davCals().find((c) => c.href === target)?.name || 'iCloud' };
  }
  async function updateEvent(id, ch, tz) {
    if (String(id).startsWith('ics:')) return readOnly();
    if (!String(id).startsWith('cd:')) return google.updateEvent(id, ch, tz);
    const href = davRef(id), cl = client();
    const cur = await cl.get(href);
    const { text, before } = patchEvent(cur.text, ch, tz);
    await cl.put(href, text, cur.etag);
    davCache = null;
    return { id, title: ch.title ?? before.summary };
  }
  async function deleteEvent(id) {
    if (String(id).startsWith('ics:')) return readOnly();
    if (!String(id).startsWith('cd:')) return google.deleteEvent(id);
    const href = davRef(id), cl = client();
    const cur = await cl.get(href);
    const ev = parseICS(cur.text).find((e) => !e.recurrenceId);
    if (ev?.rrule) throw new Error('Das ist ein Serientermin. Den lösche ich lieber nicht ganz, bitte in der Kalender-App.');
    await cl.remove(href, cur.etag);
    davCache = null;
    return { id, title: ev?.summary || '' };
  }

  return {
    get configured() { return anyConfigured(); },
    get googleConfigured() { return google.configured; },
    get caldavConfigured() { return !!dav(); },
    writeTarget, listEvents, createEvent, updateEvent, deleteEvent,
    creds: google.creds, accessToken: google.accessToken, email: google.email,
    discoverCaldav: async ({ url, username, password }) => createCaldav({ url, username, password, allowPrivate }).discover(),
    testIcs: (url) => testIcsUrl(url, allowPrivate),
    reset() { google.reset(); davCache = null; },
  };
}

export const fmtEvent = (e) => `${e.date} ${e.all_day ? 'ganztägig' : `${e.start}–${e.end}`} ${e.title}${e.location ? ` (${e.location})` : ''}`;
