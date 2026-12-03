import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';

// Ein kleiner SMTP-Testserver ohne TLS, der eingehende Mails sammelt
function fakeSmtp() {
  const mails = [];
  const server = net.createServer((sock) => {
    let data = null, auth = false;
    sock.write('220 test ESMTP\r\n');
    let buf = '';
    sock.on('data', (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data !== null) { if (line === '.') { mails.push({ ...data, auth }); data = null; sock.write('250 OK queued\r\n'); } else data.raw += `${line}\n`; continue; }
        if (/^EHLO/i.test(line)) sock.write('250-test\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (/^AUTH PLAIN /i.test(line)) { auth = Buffer.from(line.slice(11), 'base64').toString() === '\u0000annika@example.de\u0000geheim'; sock.write(auth ? '235 ok\r\n' : '535 nope\r\n'); }
        else if (/^MAIL FROM/i.test(line)) { sock.from = line; sock.write('250 ok\r\n'); }
        else if (/^RCPT TO/i.test(line)) { sock.rcpt = line; sock.write('250 ok\r\n'); }
        else if (/^DATA/i.test(line)) { data = { from: sock.from, rcpt: sock.rcpt, raw: '' }; sock.write('354 go\r\n'); }
        else if (/^QUIT/i.test(line)) { sock.write('221 bye\r\n'); sock.end(); }
        else sock.write('500 ?\r\n');
      }
    });
  });
  return { server, mails };
}

test('Support: Seite ohne Anmeldung, Anfrage geht per Mail raus und wird gespeichert; Spam wird abgewiesen', async () => {
  const { server: smtp, mails } = fakeSmtp();
  await new Promise((r) => smtp.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-sup-'));
  const app = createApp({ APP_PASSWORD: 'besitzerin123', DATA_FILE: path.join(dir, 'state.json'), GOOGLE_TASKS: '0', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), SMTP_USER: 'annika@example.de', SMTP_PASS: 'geheim', SUPPORT_EMAIL: 'support@example.de', PRIVACY_OPERATOR: 'Annika Friese' }, { start: false });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const post = (b) => fetch(`${base}/api/support`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, j: await r.json() }));
  try {
    const de = await (await fetch(`${base}/support`, { headers: { 'Accept-Language': 'de-DE,de;q=0.9' } })).text();
    assert.match(de, /Hilfe &amp; Support/); assert.ok(!de.includes('{{'), 'alle Platzhalter ersetzt');
    const en = await (await fetch(`${base}/support`)).text();
    assert.match(en, /Help &amp; support/);
    const ts = Number(en.match(/name="ts" value="(\d+)"/)[1]);

    assert.equal((await post({ email: 'lisa@example.com', message: 'Hallo, kurze Frage', ts: Date.now() })).status, 400, 'zu schnell abgeschickt (Bot)');
    assert.equal((await post({ email: 'lisa@example.com', message: 'Hallo', website: 'x', ts: ts - 5000 })).status, 400, 'Honeypot');
    assert.equal((await post({ email: 'keine-mail', message: 'Hallo, kurze Frage', ts: ts - 5000 })).status, 400);
    const ok = await post({ name: 'Lisa', email: 'lisa@example.com', topic: 'invite', message: 'Ich hätte gern eine Einladung 😊', ts: ts - 5000, lang: 'de' });
    assert.equal(ok.status, 200); assert.equal(ok.j.mailed, true);
    assert.equal(mails.length, 1);
    assert.ok(mails[0].auth, 'mit Anmeldung am SMTP-Server');
    assert.match(mails[0].rcpt, /support@example\.de/);
    assert.match(mails[0].raw, /Reply-To: <lisa@example\.com>/);
    const body = Buffer.from(mails[0].raw.split('\n\n')[1].replace(/\s+/g, ''), 'base64').toString();
    assert.match(body, /Ich hätte gern eine Einladung 😊/); assert.match(body, /Einladung/);
    const saved = fs.readFileSync(path.join(dir, 'support', `${new Date().toISOString().slice(0, 7)}.jsonl`), 'utf8');
    assert.match(saved, /lisa@example\.com/);
    // Versuchslimit je IP
    for (let i = 0; i < 4; i++) await post({ email: 'a@b.de', message: 'x' });
    assert.equal((await post({ email: 'a@b.de', message: 'Hallo, kurze Frage', ts: ts - 5000 })).status, 429);
  } finally { app.stopAll(); app.server.close(); smtp.close(); }
});
