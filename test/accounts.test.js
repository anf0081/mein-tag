import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAccounts, createSessions, hashPassword, checkPassword, limiter } from '../src/accounts.js';
import { guestEnv } from '../src/instance.js';
import { createApp } from '../src/app.js';
import { apiKey } from '../src/claude.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mt-acc-'));

test('Konten: Einladung gilt nur einmal, Regeln für Benutzername und Passwort', () => {
  const acc = createAccounts(tmp(), { maxAccounts: 3 });
  const { token } = acc.createInvite('Lisa');
  assert.ok(acc.checkInvite(token));
  assert.equal(acc.checkInvite('falsch'), null);
  assert.throws(() => acc.acceptInvite(token, { username: 'li', password: 'langespasswort' }), /Benutzername/);
  assert.throws(() => acc.acceptInvite(token, { username: 'admin', password: 'langespasswort' }), /Benutzername/);
  assert.throws(() => acc.acceptInvite(token, { username: 'lisa', password: 'kurz' }), /10 Zeichen/);
  const a = acc.acceptInvite(token, { username: 'Lisa', name: 'Lisa', password: 'langespasswort' });
  assert.equal(a.username, 'lisa');
  assert.throws(() => acc.acceptInvite(token, { username: 'lisa2', password: 'langespasswort' }), /ungültig/, 'zweites Mal geht nicht');
  assert.ok(acc.verify('LISA', 'langespasswort'));
  assert.equal(acc.verify('lisa', 'falsch'), null);
  assert.equal(acc.verify('niemand', 'langespasswort'), null);
  // Passwort liegt nur als scrypt-Hash vor
  const raw = fs.readFileSync(path.join(path.dirname(acc.dataDirFor('x')), '..', 'accounts.json'), 'utf8');
  assert.ok(!raw.includes('langespasswort'));
  // Obergrenze
  acc.createInvite(); acc.createInvite();
  assert.throws(() => acc.createInvite(), /Höchstens 3/);
});

test('Konten: abgelaufene Einladungen gelten nicht mehr', () => {
  const acc = createAccounts(tmp());
  const { token } = acc.createInvite('', 1);
  const real = Date.now;
  try { Date.now = () => real() + 2 * 864e5; assert.equal(acc.checkInvite(token), null); } finally { Date.now = real; }
});

test('Passwort-Hash und Versuchslimit', () => {
  const h = hashPassword('geheim123456');
  assert.ok(checkPassword('geheim123456', h));
  assert.ok(!checkPassword('geheim123457', h));
  assert.ok(!checkPassword('x', null));
  const l = limiter(3, 1000);
  for (let i = 0; i < 3; i++) l.hit('ip');
  assert.ok(l.blocked('ip'));
  assert.ok(!l.blocked('ip', Date.now() + 2000), 'nach dem Zeitfenster wieder frei');
});

test('Sitzungen: Passwortwechsel und Deaktivieren melden ab; alte Besitzerinnen-Cookies bleiben gültig', async () => {
  const acc = createAccounts(tmp());
  const s = createSessions({ secret: acc.secret, ownerPassword: 'besitzerin123', accounts: acc });
  const { token } = acc.createInvite();
  const a = acc.acceptInvite(token, { username: 'lisa', password: 'langespasswort' });
  const t = s.make(a.id);
  assert.equal(s.check(t), a.id);
  assert.equal(s.check(t.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'))), null, 'manipuliert');
  assert.equal(s.check(`v1.owner.${t.split('.')[2]}.${t.split('.')[3]}`), null, 'Signatur passt nicht zu anderem Konto');
  acc.changePassword(a.id, 'langespasswort', 'neuespasswort1');
  assert.equal(s.check(t), null, 'nach Passwortwechsel ungültig');
  const t2 = s.make(a.id);
  acc.setDisabled(a.id, true);
  assert.equal(s.check(t2), null, 'deaktiviert');
  assert.equal(s.check(s.make('owner')), 'owner');
  // Cookie-Format von vor dem Update (Ein-Konto-Version)
  const crypto = await import('node:crypto');
  const exp = String(Date.now() + 1e6);
  const sig = crypto.createHmac('sha256', crypto.createHash('sha256').update('session:besitzerin123').digest()).update(exp).digest('base64url');
  assert.equal(s.check(`${exp}.${sig}`), 'owner');
});

test('Gäste bekommen weder Schlüssel noch Google-Zugang der Besitzerin', () => {
  const g = guestEnv({ ANTHROPIC_API_KEY: 'sk-owner', DEEPSEEK_API_KEY: 'ds', GOOGLE_REFRESH_TOKEN: 'r', GOOGLE_CALENDAR_ID: 'x@group', GOOGLE_TASKLIST: 'L', GOOGLE_CLIENT_ID: 'cid', TZ: 'Europe/Lisbon' });
  assert.equal(g.ANTHROPIC_API_KEY, undefined); assert.equal(g.DEEPSEEK_API_KEY, undefined);
  assert.equal(g.GOOGLE_REFRESH_TOKEN, undefined); assert.equal(g.GOOGLE_CALENDAR_ID, undefined);
  assert.equal(g.GOOGLE_CLIENT_ID, 'cid', 'die Google-App des Servers darf mitbenutzt werden');
});

test('Server mit Einladung: getrennte Daten, getrennte Schlüssel, Verwaltung nur für die Besitzerin', async () => {
  const dir = tmp();
  const env = { APP_PASSWORD: 'besitzerin123', ANTHROPIC_API_KEY: 'sk-owner-env', DATA_FILE: path.join(dir, 'state.json'), GOOGLE_TASKS: '0', COOKIE_SECURE: '0' };
  const app = createApp(env, { start: false });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (p, body, cookie) => {
    const r = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, j: await r.json().catch(() => ({})), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  try {
    assert.equal((await call('/api/accounts')).status, 401);
    const own = await call('/api/login', { password: 'besitzerin123' });
    assert.equal(own.status, 200);
    const inv = await call('/api/accounts/invite', { note: 'Lisa' }, own.cookie);
    const token = new URL(inv.j.link).searchParams.get('invite');
    assert.equal((await call(`/api/invite?token=${token}`)).j.valid, true);
    assert.equal((await call('/api/invite/accept', { token, username: 'bot', password: 'langespasswort', website: 'spam.example' })).status, 400, 'Honeypot');
    const g = await call('/api/invite/accept', { token, username: 'lisa', name: 'Lisa', password: 'langespasswort', language: 'en' });
    assert.equal(g.status, 200);
    assert.ok(fs.existsSync(path.join(dir, 'users', g.j.account.id, 'state.json')));

    const O = app.owner.state;
    O.todos.push({ id: 'o1', title: 'Geheime Aufgabe der Besitzerin', due: null, priority: 2, done: false });
    O.recurring.push({ id: 'r1', title: 'Geheime Routine Hühner', every: 1, unit: 'days', next_due: '2026-01-01' });
    O.entities.push({ id: 'e1', kind: 'hobby', name: 'Geheimes Hobby Contact Dance' });
    O.people.push({ id: 'p1', name: 'Geheime Person Mira', birthday: '2018-05-05' });
    O.memory.push({ id: 'm1', text: 'Geheime Erinnerung der Besitzerin' });
    O.chat_log.push({ id: 'c1', ts: Date.now(), role: 'user', text: 'Geheimer Chat der Besitzerin' });
    O.profile.about = 'Geheimes Profil der Besitzerin';
    const seen = JSON.stringify([(await call('/api/today', null, g.cookie)).j, (await call('/api/profile', null, g.cookie)).j, (await call('/api/chat', null, g.cookie)).j]);
    assert.ok(!seen.includes('Geheim'), 'Gast sieht keine Daten der Besitzerin');
    const gState = app.instances.get(g.j.account.id).state;
    assert.ok(!JSON.stringify(gState).includes('Geheim'), 'nichts davon im Zustand des Gastes');
    const prof = await call('/api/profile', null, g.cookie);
    assert.equal(prof.j.name, 'Lisa'); assert.equal(prof.j.language, 'en');
    assert.equal(prof.j.account.is_owner, false);
    assert.equal(prof.j.ai.has_key.anthropic, false, 'Gast nutzt nicht den Schlüssel der Besitzerin');
    assert.equal(apiKey(app.instances.get(g.j.account.id).ctx.env), undefined);
    assert.equal(apiKey(app.owner.ctx.env), 'sk-owner-env');
    // eigener Schlüssel des Gastes bleibt bei ihr
    app.instances.get(g.j.account.id).state.ai.keys.anthropic = 'sk-gast';
    assert.equal(apiKey(app.instances.get(g.j.account.id).ctx.env), 'sk-gast');
    assert.equal(apiKey(app.owner.ctx.env), 'sk-owner-env');
    assert.ok(!JSON.stringify((await call('/api/profile', null, g.cookie)).j).includes('sk-gast'), 'Schlüssel geht nie an den Browser');

    assert.equal((await call('/api/accounts', null, g.cookie)).status, 403);
    assert.equal((await call('/api/accounts/invite', {}, g.cookie)).status, 403);
    assert.equal((await call('/api/login', { username: 'lisa', password: 'falsch' })).status, 401);
    const again = await call('/api/login', { username: 'lisa', password: 'langespasswort' });
    assert.equal(again.status, 200);

    // Deaktivieren meldet ab, Löschen entfernt die Daten
    await call('/api/accounts/disable', { id: g.j.account.id, disabled: true }, own.cookie);
    assert.equal((await call('/api/today', null, again.cookie)).status, 401);
    await call('/api/accounts/delete', { id: g.j.account.id }, own.cookie);
    assert.ok(!fs.existsSync(path.join(dir, 'users', g.j.account.id)));
    assert.equal(app.instances.size, 0);
  } finally { app.stopAll(); app.server.close(); }
});

test('Anmeldung wird nach zu vielen Fehlversuchen gebremst', async () => {
  const dir = tmp();
  const app = createApp({ APP_PASSWORD: 'besitzerin123', DATA_FILE: path.join(dir, 'state.json'), GOOGLE_TASKS: '0' }, { start: false });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const login = (pw) => fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) }).then((r) => r.status);
  try {
    for (let i = 0; i < 8; i++) assert.equal(await login('falsch'), 401);
    assert.equal(await login('besitzerin123'), 429, 'auch das richtige Passwort wartet erst');
  } finally { app.stopAll(); app.server.close(); }
});

test('Google-Rückmeldung landet nie im falschen Konto', async () => {
  const dir = tmp();
  const app = createApp({ APP_PASSWORD: 'besitzerin123', DATA_FILE: path.join(dir, 'state.json'), GOOGLE_TASKS: '0' }, { start: false });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    // Anmeldung gestartet von einem Konto, das inzwischen deaktiviert oder gelöscht ist
    app.oauth.set('st-weg', { exp: Date.now() + 60_000, id: 'deadbeefdeadbeef' });
    const r = await fetch(`${base}/api/google/callback?state=st-weg&code=x`, { redirect: 'manual' });
    assert.equal(r.status, 302);
    assert.match(r.headers.get('location'), /abgelaufen/);
    assert.equal(app.owner.state.google?.refresh_token, undefined, 'nicht bei der Besitzerin gespeichert');
    // Eintrag eines Gastes, direkt an die Instanz der Besitzerin gereicht: wird abgelehnt
    app.oauth.set('st-gast', { exp: Date.now() + 60_000, id: 'abc123' });
    const res = { headers: {}, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); return this; }, end() {} };
    await app.owner.handle({ method: 'GET', headers: {}, url: '/api/google/callback?state=st-gast&code=x' }, res, new URL('http://x/api/google/callback?state=st-gast&code=x'), { authed: false });
    assert.match(res.headers.Location, /abgelaufen/);
  } finally { app.stopAll(); app.server.close(); }
});

test('Passwort vergessen: einmaliger Link der Besitzerin setzt ein neues Passwort und meldet alte Sitzungen ab', () => {
  const acc = createAccounts(tmp(), { maxAccounts: 1 });
  const s = createSessions({ secret: acc.secret, ownerPassword: 'besitzerin123', accounts: acc });
  const a = acc.acceptInvite(acc.createInvite().token, { username: 'lisa', password: 'altespasswort' });
  const old = s.make(a.id);
  const { token } = acc.createReset(a.id);
  assert.throws(() => acc.acceptInvite(token, { username: 'neu', password: 'langespasswort' }), /ungültig/, 'Reset-Link ist keine Einladung');
  assert.throws(() => acc.useReset(token, 'kurz'), /10 Zeichen/);
  acc.useReset(token, 'neuespasswort1');
  assert.ok(acc.verify('lisa', 'neuespasswort1'));
  assert.equal(acc.verify('lisa', 'altespasswort'), null);
  assert.equal(s.check(old), null);
  assert.throws(() => acc.useReset(token, 'nocheinmal123'), /ungültig/, 'nur einmal');
  acc.createReset(a.id); // zählt nicht zur Kontenobergrenze
});

test('Besitzerin kann sich mit eigenem Benutzernamen anmelden; Gäste können ihn nicht belegen', async () => {
  const dir = tmp();
  const app = createApp({ APP_PASSWORD: 'besitzerin123', DATA_FILE: path.join(dir, 'state.json'), GOOGLE_TASKS: '0' }, { start: false });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const login = (b) => fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, j: await r.json() }));
  try {
    app.accounts.setOwnerUsername('Annika');
    const a = await login({ username: 'annika', password: 'besitzerin123' });
    assert.equal(a.status, 200); assert.equal(a.j.account.is_owner, true); assert.equal(a.j.account.username, 'annika');
    assert.equal((await login({ password: 'besitzerin123' })).status, 200, 'leer lassen geht weiterhin');
    assert.equal((await login({ username: 'annika', password: 'falsch' })).status, 401);
    const { token } = app.accounts.createInvite();
    assert.throws(() => app.accounts.acceptInvite(token, { username: 'annika', password: 'langespasswort' }), /gibt es schon/);
    app.accounts.acceptInvite(token, { username: 'lisa', password: 'langespasswort' });
    assert.throws(() => app.accounts.setOwnerUsername('lisa'), /gibt es schon/);
  } finally { app.stopAll(); app.server.close(); }
});

test('Öffentliche Seiten für Google: /about, /privacy und /datenschutz ohne Anmeldung, Angaben ausgefüllt', async () => {
  const dir = tmp();
  const app = createApp({ APP_PASSWORD: 'besitzerin123', DATA_FILE: path.join(dir, 'state.json'), GOOGLE_TASKS: '0', PRIVACY_OPERATOR: 'Annika Friese', PRIVACY_CONTACT: 'https://annikafriese.de' }, { start: false });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    for (const p of ['/about', '/ueber', '/privacy', '/datenschutz', '/terms']) {
      const r = await fetch(base + p); const t = await r.text();
      assert.equal(r.status, 200, p);
      assert.ok(!t.includes('{{'), `${p}: Platzhalter ersetzt`);
      assert.ok(t.includes('Annika Friese'), `${p}: Betreiberin genannt`);
      assert.match(t, /Limited Use/, `${p}: Limited-Use-Hinweis`);
      if (p !== '/datenschutz') assert.match(t, /NCII|intimate imagery/, `${p}: NCII ausgeschlossen`);
    }
    assert.match(await (await fetch(`${base}/about`)).text(), /href="\/privacy"/, 'Startseite verlinkt die Datenschutzerklärung');
  } finally { app.stopAll(); app.server.close(); }
});

test('Eingeladene Konten nutzen die Google-App der Besitzerin, aber nie ihr Google-Konto', () => {
  const dir = tmp();
  const app = createApp({ APP_PASSWORD: 'besitzerin123', DATA_FILE: path.join(dir, 'state.json'), GOOGLE_TASKS: '0' }, { start: false });
  try {
    // Besitzerin hat ihre Google-App in der App eingetragen und ist verbunden
    app.owner.state.google = { client_id: 'cid.apps.googleusercontent.com', client_secret: 'geheim', refresh_token: 'owner-refresh', email: 'annika@example.com' };
    const acc = app.accounts.acceptInvite(app.accounts.createInvite().token, { username: 'lisa', password: 'langespasswort' });
    const g = app.startGuest ? app.startGuest(acc.id) : null;
    const inst = g || [...app.instances.values()][0] || (() => { throw new Error('keine Instanz'); })();
    const c = inst.ctx.calendar.creds();
    assert.equal(c.id, 'cid.apps.googleusercontent.com');
    assert.equal(c.secret, 'geheim');
    assert.equal(c.refresh, undefined, 'kein Zugriff auf das Google-Konto der Besitzerin');
    assert.equal(inst.ctx.calendar.configured, false);
    // eigene Google-App des Gastes hat Vorrang
    inst.state.google = { client_id: 'eigene.apps.googleusercontent.com', client_secret: 's2' };
    assert.equal(inst.ctx.calendar.creds().id, 'eigene.apps.googleusercontent.com');
  } finally { app.stopAll(); }
});

test('Englisch ist Standard für neue Konten; bestehende Daten ohne Sprache bleiben Deutsch', async () => {
  const { createStore } = await import('../src/store.js');
  const dir = tmp();
  assert.equal(createStore(path.join(dir, 'neu.json')).state.profile.language, 'en');
  fs.writeFileSync(path.join(dir, 'alt.json'), JSON.stringify({ profile: { name: 'Annika' } }));
  assert.equal(createStore(path.join(dir, 'alt.json')).state.profile.language, 'de');
  fs.writeFileSync(path.join(dir, 'pt.json'), JSON.stringify({ profile: { language: 'pt' } }));
  assert.equal(createStore(path.join(dir, 'pt.json')).state.profile.language, 'pt');
});

test('Website unter /, App unter /app (Einladungslinks und Anmeldung führen in die App)', async () => {
  const { createApp } = await import('../src/app.js');
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-home-'));
  const app = createApp({ APP_PASSWORD: 'pw-12345678', DATA_FILE: path.join(dir, 'state.json'), GOOGLE_TASKS: '0' }, { start: false });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const anon = await (await fetch(`${base}/`, { headers: { 'Accept-Language': 'de-DE' } })).text();
    assert.match(anon, /Dein Kopf ist voll/);
    assert.match(anon, /id="login"/);
    const en = await (await fetch(`${base}/?lang=en`)).text();
    assert.match(en, /Your head is full/);
    const ab = await fetch(`${base}/about`, { redirect: 'manual' });
    assert.equal(ab.status, 302); assert.equal(ab.headers.get('location'), '/?lang=en');
    const ue = await fetch(`${base}/ueber`, { redirect: 'manual' });
    assert.equal(ue.headers.get('location'), '/?lang=de');
    assert.match(anon, /href="\/\?lang=de#how"|href="#how"/);
    const old = await fetch(`${base}/?invite=abc`, { redirect: 'manual' });
    assert.equal(old.headers.get('location'), '/app?invite=abc', 'alte Einladungslinks führen in die App');
    assert.match(await (await fetch(`${base}/app?invite=abc`)).text(), /id="composer"/);
    const noAuth = await fetch(`${base}/app`, { redirect: 'manual' });
    assert.equal(noAuth.headers.get('location'), '/?login=1', 'ohne Anmeldung zum Anmeldefenster');
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'pw-12345678' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const app = await (await fetch(`${base}/app`, { headers: { cookie } })).text();
    assert.match(app, /id="composer"/, 'angemeldet: App unter /app');
    const home = await (await fetch(`${base}/`, { headers: { cookie } })).text();
    assert.match(home, /Your head is full|Dein Kopf ist voll/, 'angemeldet: Website weiter unter /');
  } finally { app.stopAll?.(); app.server.close(); }
});
