import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { apiKey, callClaude } from '../src/claude.js';
import { buildSystem } from '../src/chat.js';

test('Geteilter KI-Schlüssel: Gast nutzt den Schlüssel der Besitzerin, nie sichtbar, mit Limits und Themen-Leitplanke', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-shared-'));
  const env = { APP_PASSWORD: 'besitzerin123', ANTHROPIC_API_KEY: 'sk-owner-secret', DATA_FILE: path.join(dir, 'state.json'), GOOGLE_TASKS: '0', COOKIE_SECURE: '0' };
  const app = createApp(env, { start: false });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (p, body, cookie) => {
    const r = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, j: await r.json().catch(() => ({})), text: '', cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  try {
    const own = await call('/api/login', { password: 'besitzerin123' });
    const inv = await call('/api/accounts/invite', { note: 'Oma' }, own.cookie);
    const token = new URL(inv.j.link).searchParams.get('invite');
    const g = await call('/api/invite/accept', { token, username: 'oma', name: 'Oma', password: 'langespasswort', language: 'de' });
    const gid = g.j.account.id; const G = app.instances.get(gid);
    assert.equal(apiKey(G.ctx.env), undefined, 'ohne Freigabe kein Schlüssel');

    // Gast darf die Freigabe nicht selbst setzen
    assert.equal((await call('/api/accounts/shared-ai', { id: gid, enabled: true }, g.cookie)).status, 403);
    const on = await call('/api/accounts/shared-ai', { id: gid, enabled: true, daily_usd: 0.25, monthly_usd: 2, daily_msgs: 10 }, own.cookie);
    assert.equal(on.status, 200);
    assert.deepEqual(on.j.accounts[0].shared_ai, { enabled: true, daily_usd: 0.25, monthly_usd: 2, daily_msgs: 10 });
    assert.equal(apiKey(G.ctx.env), 'sk-owner-secret', 'Gast nutzt jetzt den Schlüssel der Besitzerin');

    const prof = await call('/api/profile', null, g.cookie);
    assert.ok(!JSON.stringify(prof.j).includes('sk-owner-secret'), 'Schlüssel erscheint nie im Browser');
    assert.equal(prof.j.ai.shared.daily_msgs, 10);
    assert.match(buildSystem(G.ctx), /GETEILTER ZUGANG/);
    assert.doesNotMatch(buildSystem(app.owner.ctx), /GETEILTER ZUGANG/);

    // Tageslimit erreicht: kein KI-Aufruf mehr, freundliche Antwort
    G.state.usage_days = { [G.ctx.today()]: { usd: 0.3, calls: 5 } };
    await assert.rejects(() => callClaude(G.ctx.env, { system: 'x', messages: [{ role: 'user', content: 'hi' }] }), (e) => e.code === 'BUDGET');
    const r = await call('/api/chat', { text: 'Schreib mir einen Aufsatz' }, g.cookie);
    assert.equal(r.status, 200); assert.match(r.j.messages[0].text, /Kontingent aufgebraucht/);
    // zu lange Nachricht
    G.state.usage_days = {};
    assert.equal((await call('/api/chat', { text: 'x'.repeat(1600) }, g.cookie)).status, 400);
    // Nachrichtenlimit
    G.state.shared_msgs = { date: G.ctx.today(), n: 10 };
    assert.match((await call('/api/chat', { text: 'Hallo' }, g.cookie)).j.messages[0].text, /Kontingent/);

    // Besitzerin sieht den Verbrauch
    G.state.usage_days = { [G.ctx.today()]: { usd: 0.12, calls: 3 } };
    const list = await call('/api/accounts', null, own.cookie);
    assert.equal(list.j.accounts[0].usage.day_usd, 0.12);
    // ausschalten: wieder kein Schlüssel
    await call('/api/accounts/shared-ai', { id: gid, enabled: false }, own.cookie);
    assert.equal(apiKey(G.ctx.env), undefined);
    assert.equal((await call('/api/profile', null, g.cookie)).j.ai.shared, null);
  } finally { app.stopAll?.(); app.server.close(); }
});
