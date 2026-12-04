// CalDAV-Client ohne Abhängigkeiten (iCloud, Fastmail, Nextcloud, mailbox.org …).
// Anmeldung per Benutzername + (app-spezifischem) Passwort; Termine lesen, anlegen, ändern, löschen.
import crypto from 'node:crypto';
import { safeFeedUrl } from './news.js';

export const ICLOUD_URL = 'https://caldav.icloud.com/';

// ---------- winziger XML-Leser (Namespaces werden weggelassen: <d:href> → href) ----------
export function parseXml(text) {
  const root = { name: '#root', children: [], text: '' };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/)?([A-Za-z_][\w.:-]*)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/)?>|([^<]+)/g;
  const ent = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
  let m;
  while ((m = re.exec(text))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) { top.text += m[1]; continue; }
    if (m[6] !== undefined) { top.text += ent(m[6]); continue; }
    if (!m[3]) continue; // Kommentar, Deklaration
    const name = m[3].includes(':') ? m[3].split(':').pop() : m[3];
    if (m[2]) { if (stack.length > 1) stack.pop(); continue; }
    const node = { name: name.toLowerCase(), children: [], text: '', attrs: m[4] || '' };
    top.children.push(node);
    if (!m[5]) stack.push(node);
  }
  return root;
}
const kids = (n, name) => (n?.children || []).filter((c) => c.name === name);
const kid = (n, name) => kids(n, name)[0] || null;
const path = (n, ...names) => names.reduce((x, k) => kid(x, k), n);
const txt = (n) => (n?.text || '').trim();
function all(n, name, out = []) { for (const c of n?.children || []) { if (c.name === name) out.push(c); all(c, name, out); } return out; }

// ---------- Client ----------
const sameSite = (a, b) => { const base = (h) => h.split('.').slice(-2).join('.'); return base(new URL(a).hostname) === base(new URL(b).hostname); };

export function createCaldav({ url, username, password, allowPrivate = false }) {
  const check = (u) => (allowPrivate ? new URL(u).toString() : safeFeedUrl(u));
  const start = check(url || ICLOUD_URL);
  const auth = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  const abs = (href, base) => check(new URL(href, base).toString());

  async function request(method, target, { body, depth, headers = {}, okStatus = [200, 201, 204, 207] } = {}) {
    let u = check(target);
    for (let hop = 0; hop < 5; hop++) {
      const r = await fetch(u, {
        method, redirect: 'manual', signal: AbortSignal.timeout(20_000),
        headers: { ...(sameSite(u, start) || hop === 0 ? { Authorization: auth } : {}), ...(body ? { 'Content-Type': headers['Content-Type'] || 'application/xml; charset=utf-8' } : {}), ...(depth !== undefined ? { Depth: String(depth) } : {}), ...headers },
        body,
      });
      if ([301, 302, 307, 308].includes(r.status) && r.headers.get('location')) { u = abs(r.headers.get('location'), u); continue; }
      const text = await r.text();
      if (r.status === 401) throw Object.assign(new Error('Anmeldung abgelehnt. Bei iCloud brauchst du ein app-spezifisches Passwort (account.apple.com → Anmeldung und Sicherheit).'), { status: 400, code: 'auth' });
      if (!okStatus.includes(r.status)) throw Object.assign(new Error(`Kalender-Server antwortet ${r.status}`), { http: r.status });
      return { status: r.status, text, url: u, etag: r.headers.get('etag') };
    }
    throw new Error('Zu viele Weiterleitungen');
  }

  const propfind = (target, depth, props) => request('PROPFIND', target, {
    depth, body: `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:prop>${props}</d:prop></d:propfind>`,
  });
  const okProp = (resp) => kids(resp, 'propstat').filter((ps) => /\s2\d\d\s/.test(` ${txt(kid(ps, 'status'))} `)).map((ps) => kid(ps, 'prop')).filter(Boolean);

  /** Kalender des Kontos finden: Principal → Kalender-Heimat → Kalender (nur solche mit Terminen). */
  async function discover() {
    let principal = null, base = start, unreachable = 0;
    for (const tryUrl of [start, new URL('/.well-known/caldav', start).toString()]) {
      try {
        const r = await propfind(tryUrl, 0, '<d:current-user-principal/>');
        const href = txt(all(parseXml(r.text), 'current-user-principal').map((n) => kid(n, 'href'))[0]);
        if (href) { principal = abs(href, r.url); base = r.url; break; }
      } catch (e) { if (e.code === 'auth') throw e; if (!e.http) unreachable++; }
    }
    if (!principal) throw new Error(unreachable === 2 ? 'Der Kalender-Server ist nicht erreichbar' : 'Kein Kalender-Konto unter dieser Adresse gefunden');
    const h = await propfind(principal, 0, '<c:calendar-home-set/>');
    const homeHref = txt(all(parseXml(h.text), 'calendar-home-set').map((n) => kid(n, 'href'))[0]);
    if (!homeHref) throw new Error('Keine Kalender gefunden');
    const home = abs(homeHref, h.url || base);
    const l = await propfind(home, 1, '<d:displayname/><d:resourcetype/><c:supported-calendar-component-set/><a:calendar-color/><d:current-user-privilege-set/>');
    const cals = [];
    for (const resp of all(parseXml(l.text), 'response')) {
      const href = txt(kid(resp, 'href'));
      const props = okProp(resp);
      const p = (name) => props.map((x) => kid(x, name)).find(Boolean);
      if (!p('resourcetype') || !kid(p('resourcetype'), 'calendar')) continue;
      // iCloud schreibt Attribute mit einfachen Anführungszeichen (name='VEVENT'), andere Server mit doppelten
      const comps = (p('supported-calendar-component-set') ? kids(p('supported-calendar-component-set'), 'comp') : []).map((c) => (c.attrs.match(/\bname\s*=\s*["']([^"']+)["']/i) || [])[1]?.toUpperCase()).filter(Boolean);
      if (comps.length && !comps.includes('VEVENT')) continue; // reine Erinnerungs-Listen auslassen
      const privs = p('current-user-privilege-set') ? all(p('current-user-privilege-set'), 'privilege').flatMap((x) => x.children.map((c) => c.name)) : ['write'];
      cals.push({
        href: abs(href, l.url), name: txt(p('displayname')) || 'Kalender',
        color: (txt(p('calendar-color')) || '').slice(0, 7) || null,
        writable: privs.some((x) => ['write', 'write-content', 'all', 'bind'].includes(x)),
      });
    }
    if (!cals.length) throw new Error('Keine Kalender mit Terminen gefunden');
    return cals;
  }

  const utc = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  /** Termin-Objekte eines Kalenders im Zeitraum; Serien bevorzugt vom Server aufgelöst. */
  async function query(calHref, fromMs, toMs) {
    const body = (expand) => `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data>${expand ? `<c:expand start="${utc(fromMs)}" end="${utc(toMs)}"/>` : ''}</c:calendar-data></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${utc(fromMs)}" end="${utc(toMs)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
    let r;
    try { r = await request('REPORT', calHref, { depth: 1, body: body(true) }); }
    catch (e) { if (e.code === 'auth') throw e; r = await request('REPORT', calHref, { depth: 1, body: body(false) }); }
    return all(parseXml(r.text), 'response').map((resp) => {
      const props = okProp(resp);
      const data = props.map((x) => kid(x, 'calendar-data')).find(Boolean);
      return { href: abs(txt(kid(resp, 'href')), r.url), etag: txt(props.map((x) => kid(x, 'getetag')).find(Boolean)), data: data ? data.text : '' };
    }).filter((o) => o.data);
  }

  async function get(href) {
    const r = await request('GET', href, { headers: { Accept: 'text/calendar' }, okStatus: [200] });
    return { text: r.text, etag: r.etag };
  }
  async function put(href, ics, etag) {
    const r = await request('PUT', href, { body: ics, headers: { 'Content-Type': 'text/calendar; charset=utf-8', ...(etag ? { 'If-Match': etag } : { 'If-None-Match': '*' }) }, okStatus: [200, 201, 204] });
    return { etag: r.etag };
  }
  async function remove(href, etag) {
    await request('DELETE', href, { headers: etag ? { 'If-Match': etag } : {}, okStatus: [200, 204, 404] });
  }
  const newHref = (calHref) => { const uid = `${crypto.randomUUID()}@meintag`; return { uid, href: new URL(`${encodeURIComponent(uid.replace('@', '-'))}.ics`, calHref.endsWith('/') ? calHref : `${calHref}/`).toString() }; };

  return { discover, query, get, put, remove, newHref };
}
