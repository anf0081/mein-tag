// Ein Server, mehrere Konten: prüft die Sitzung und reicht die Anfrage an die Instanz des Kontos weiter.
import http from 'node:http';
import crypto from 'node:crypto';
import { limiter, MIN_PASSWORD } from './accounts.js';
import { pageLang } from './support.js';
import { budgetOf } from './usage.js';

export function createRouter({ env, owner, accounts, sessions, instances, startGuest, stopGuest, oauth, support }) {
  const loginIp = limiter(8, 10 * 60_000);       // Fehlversuche je IP
  const loginUser = limiter(10, 60 * 60_000);    // Fehlversuche je Benutzername
  const inviteIp = limiter(10, 60 * 60_000);     // Einladungslinks prüfen/annehmen je IP
  const supportIp = limiter(5, 60 * 60_000);     // Support-Anfragen je IP

  const json = (res, status, obj, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(obj));
  };
  const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((x) => x[0]).map(([k, ...v]) => [k, v.join('=')]));
  const isHttps = (req) => env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https';
  const clientIp = (req) => (env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '') || req.socket.remoteAddress;
  const cookieFor = (req, id) => `sid=${sessions.make(id)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${90 * 86400}${isHttps(req) ? '; Secure' : ''}`;
  const origin = (req) => (env.PUBLIC_URL ? env.PUBLIC_URL.replace(/\/$/, '') : `${isHttps(req) ? 'https' : 'http'}://${req.headers.host}`);
  const ownerPwOk = (pw) => {
    const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
    return crypto.timingSafeEqual(h(pw ?? ''), h(env.APP_PASSWORD));
  };
  async function readJson(req, limit = 2e4) {
    if (!(req.headers['content-type'] || '').includes('application/json')) throw Object.assign(new Error('JSON erwartet'), { status: 415 });
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('zu groß'), { status: 413 }); chunks.push(c); }
    try { return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; } catch { throw Object.assign(new Error('ungültiges JSON'), { status: 400 }); }
  }
  const accountInfo = (id) => {
    if (id === 'owner') return { id: 'owner', is_owner: true, username: accounts.ownerUsername };
    const a = accounts.get(id);
    return { id, is_owner: false, username: a?.username, name: a?.name || null };
  };

  async function route(req, res, url) {
    const r = `${req.method} ${url.pathname}`;
    const sid = sessions.check(cookies(req).sid);

    // ---- ohne Sitzung ----
    if (r === 'GET /api/session') return json(res, 200, { authed: !!sid, account: sid ? accountInfo(sid) : null });
    if (r === 'POST /api/login') {
      const ip = clientIp(req);
      if (loginIp.blocked(ip)) return json(res, 429, { error: 'Zu viele Versuche, bitte in ein paar Minuten nochmal.' });
      const b = await readJson(req);
      const user = String(b.username || '').trim().toLowerCase();
      if (user && loginUser.blocked(user)) return json(res, 429, { error: 'Zu viele Versuche für dieses Konto, bitte später nochmal.' });
      let id = null;
      if (!user || user === accounts.ownerUsername) id = ownerPwOk(b.password) ? 'owner' : null;
      else id = accounts.verify(user, b.password)?.id || null;
      if (!id) { loginIp.hit(ip); if (user) loginUser.hit(user); return json(res, 401, { error: 'Benutzername oder Passwort stimmt nicht' }); }
      loginIp.clear(ip); if (user) loginUser.clear(user);
      return json(res, 200, { ok: true, account: accountInfo(id) }, { 'Set-Cookie': cookieFor(req, id) });
    }
    if (r === 'POST /api/logout') return json(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    if (r === 'GET /api/invite') {
      const ip = clientIp(req);
      if (inviteIp.blocked(ip)) return json(res, 429, { error: 'Zu viele Versuche, bitte später nochmal.' });
      const inv = accounts.checkInvite(url.searchParams.get('token'));
      if (!inv) { inviteIp.hit(ip); return json(res, 200, { valid: false }); }
      return json(res, 200, { valid: true, kind: inv.kind || 'invite', username: inv.kind === 'reset' ? accounts.get(inv.account)?.username : undefined, expires: inv.expires, min_password: MIN_PASSWORD });
    }
    if (r === 'POST /api/invite/accept') {
      const ip = clientIp(req);
      if (inviteIp.blocked(ip)) return json(res, 429, { error: 'Zu viele Versuche, bitte später nochmal.' });
      const b = await readJson(req);
      if (b.website) { inviteIp.hit(ip); return json(res, 400, { error: 'Ungültig' }); } // Honeypot-Feld für Bots
      try {
        if (accounts.checkInvite(b.token)?.kind === 'reset') {
          const a = accounts.useReset(b.token, b.password);
          startGuest(a.id);
          console.log(`Neues Passwort gesetzt: ${a.username}`);
          return json(res, 200, { ok: true, account: accountInfo(a.id) }, { 'Set-Cookie': cookieFor(req, a.id) });
        }
        const acc = accounts.acceptInvite(b.token, b);
        startGuest(acc.id, { name: acc.name, language: b.language });
        console.log(`Neues Konto über Einladung: ${acc.username}`);
        return json(res, 200, { ok: true, account: accountInfo(acc.id) }, { 'Set-Cookie': cookieFor(req, acc.id) });
      } catch (e) { inviteIp.hit(ip); throw e; }
    }
    if (r === 'POST /api/support' && support) {
      const ip = clientIp(req);
      if (supportIp.blocked(ip)) return json(res, 429, { error: 'Zu viele Anfragen, bitte später nochmal.' });
      const b = await readJson(req, 2e4);
      supportIp.hit(ip);
      const acc = sid ? accountInfo(sid) : null;
      const out = await support.submit(b, { ip, account: acc ? (acc.is_owner ? `Besitzerin${acc.username ? ` (@${acc.username})` : ''}` : `@${acc.username}`) : null });
      return json(res, 200, out);
    }
    if (r === 'GET /api/google/callback') {
      const ent = oauth.get(url.searchParams.get('state') || '');
      const inst = !ent || ent.id === 'owner' ? owner : instances.get(ent.id);
      if (!inst) { res.writeHead(302, { Location: '/app?google=abgelaufen#profile', 'Cache-Control': 'no-store' }); return res.end(); }
      return inst.handle(req, res, url, { authed: false });
    }
    if (r === 'GET /api/widget') {
      const t = url.searchParams.get('t') || '';
      for (const inst of [owner, ...instances.values()]) {
        const w = inst.state.widget_token || '';
        if (w && t.length === w.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(w))) return inst.handle(req, res, url, { authed: false });
      }
      return json(res, 401, { error: 'unauthorized' });
    }
    // Website immer unter „/“ (auch angemeldet), die App unter „/app“
    const go = (loc) => { res.writeHead(302, { Location: loc, 'Cache-Control': 'no-store' }); res.end(); };
    if (req.method === 'GET') {
      // alte Adressen der Website
      if (/^\/(about|ueber)(\.html)?\/?$/.test(url.pathname)) {
        const q = new URLSearchParams(url.search); if (url.pathname.startsWith('/ueber')) q.set('lang', 'de'); else if (!q.has('lang')) q.set('lang', 'en');
        return go(`/?${q}`);
      }
      if (url.pathname === '/' || url.pathname === '/index.html') {
        if (url.searchParams.has('invite')) return go(`/app${url.search}`); // alte Einladungs- und Passwort-Links
        return owner.handle(req, res, new URL(`${pageLang(req, url) === 'de' ? '/ueber' : '/about'}${url.search}`, url));
      }
      if (url.pathname === '/app' || url.pathname === '/app/') {
        // ohne Anmeldung zum Anmeldefenster der Website, außer mit Einladungs-/Passwort-Link (den zeigt die App selbst)
        if (!sid && !url.searchParams.has('invite')) return go(`/?login=1${url.searchParams.has('lang') ? `&lang=${encodeURIComponent(url.searchParams.get('lang'))}` : ''}`);
        return owner.handle(req, res, new URL(`/index.html${url.search}`, url));
      }
    }
    if (!url.pathname.startsWith('/api/')) return owner.handle(req, res, url); // Dateien der App, Datenschutz
    if (!sid) return json(res, 401, { error: 'unauthorized' });

    // ---- Konto-Verwaltung (nur Besitzerin) ----
    if (url.pathname.startsWith('/api/accounts')) {
      if (sid !== 'owner') return json(res, 403, { error: 'Nur für die Besitzerin des Servers' });
      // Verbrauch der Konten mit geteiltem KI-Schlüssel (für die Anzeige bei der Besitzerin)
      const withUsage = () => accounts.list().map((a) => {
        if (!a.shared_ai.enabled) return a;
        const st = instances.get(a.id)?.state; if (!st) return a;
        const b = budgetOf(st, a.shared_ai, instances.get(a.id).ctx.today());
        return { ...a, usage: { day_usd: b.day_usd, month_usd: b.month_usd, msgs: b.msgs } };
      });
      if (r === 'GET /api/accounts') return json(res, 200, { accounts: withUsage(), invites: accounts.invites(), max: Number(env.MAX_ACCOUNTS || 10), owner_username: accounts.ownerUsername, owner_has_key: !!(env.ANTHROPIC_API_KEY || env.DEEPSEEK_API_KEY || owner.state.ai?.keys?.anthropic || owner.state.ai?.keys?.deepseek) });
      const b = req.method === 'POST' ? await readJson(req) : {};
      switch (r) {
        case 'POST /api/accounts/invite': {
          const inv = accounts.createInvite(b.note || '', Math.min(Math.max(Number(b.days) || 7, 1), 30));
          return json(res, 200, { link: `${origin(req)}/app?invite=${inv.token}`, expires: inv.expires, invites: accounts.invites() });
        }
        case 'POST /api/accounts/owner-username': return json(res, 200, { owner_username: accounts.setOwnerUsername(b.username) });
        case 'POST /api/accounts/reset': {
          const r2 = accounts.createReset(String(b.id));
          return json(res, 200, { link: `${origin(req)}/app?invite=${r2.token}`, expires: r2.expires, invites: accounts.invites() });
        }
        case 'POST /api/accounts/invite/delete': accounts.deleteInvite(String(b.id)); return json(res, 200, { invites: accounts.invites() });
        case 'POST /api/accounts/shared-ai': {
          accounts.setSharedAi(String(b.id), b);
          console.log(`Geteilter KI-Zugang für ${b.id}: ${b.enabled ? 'an' : 'aus'}`);
          return json(res, 200, { accounts: withUsage() });
        }
        case 'POST /api/accounts/disable': {
          const a = accounts.setDisabled(String(b.id), !!b.disabled);
          if (a.disabled) stopGuest(a.id); else startGuest(a.id);
          return json(res, 200, { accounts: accounts.list() });
        }
        case 'POST /api/accounts/delete': {
          stopGuest(String(b.id)); accounts.remove(String(b.id));
          console.log(`Konto gelöscht: ${b.id}`);
          return json(res, 200, { accounts: accounts.list() });
        }
        default: return json(res, 404, { error: 'nicht gefunden' });
      }
    }
    if (r === 'POST /api/account/password') {
      if (sid === 'owner') return json(res, 400, { error: 'Dein Passwort steht als APP_PASSWORD in der .env auf dem Server.' });
      const b = await readJson(req);
      accounts.changePassword(sid, b.old, b.new);
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieFor(req, sid) });
    }

    // ---- alles andere: an das eigene Konto ----
    const inst = sid === 'owner' ? owner : instances.get(sid);
    if (!inst) return json(res, 401, { error: 'unauthorized' });
    return inst.handle(req, res, url, { authed: true, account: accountInfo(sid) });
  }

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try { await route(req, res, url); }
    catch (e) {
      if (!e.status) console.error('Router-Fehler:', e.message);
      if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'Serverfehler' });
    }
  });
}
