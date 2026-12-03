// Minimaler SMTP-Versand ohne Abhängigkeiten (z. B. IONOS: smtp.ionos.de, Port 465 oder 587).
import net from 'node:net';
import tls from 'node:tls';
import os from 'node:os';

export const mailConfigured = (env) => !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);

const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const cleanHeader = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();
const addr = (s) => { const a = cleanHeader(s); if (!/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/.test(a)) throw new Error('Ungültige E-Mail-Adresse'); return a; };

/**
 * Eine Text-Mail senden. { to, subject, text, replyTo? }
 * Port 465: direkt TLS; sonst (587/25): STARTTLS, wenn der Server es anbietet.
 */
export async function sendMail(env, { to, subject, text, replyTo }) {
  if (!mailConfigured(env)) throw new Error('E-Mail-Versand ist nicht eingerichtet (SMTP_HOST, SMTP_USER, SMTP_PASS in der .env)');
  const host = env.SMTP_HOST, port = Number(env.SMTP_PORT || 465);
  const from = addr(env.SMTP_FROM || env.SMTP_USER);
  const rcpt = addr(to);
  let sock = port === 465 ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
  sock.setTimeout(20_000);
  let buf = '';
  const waiters = [];
  const onData = (d) => {
    buf += d.toString('utf8');
    // vollständige Antwort: letzte Zeile "123 text"
    const m = buf.match(/(?:^|\r\n)(\d{3}) [^\r\n]*\r\n$/);
    if (m && waiters.length) { const all = buf; buf = ''; waiters.shift()({ code: Number(m[1]), text: all }); }
  };
  const attach = (s) => { s.on('data', onData); s.on('timeout', () => s.destroy(new Error('SMTP-Zeitüberschreitung'))); };
  attach(sock);
  const failed = new Promise((_, rej) => { sock.on('error', rej); });
  failed.catch(() => {}); // Fehler nach dem Ende nicht als unbehandelt melden
  const reply = () => Promise.race([new Promise((r) => waiters.push(r)), failed]);
  const cmd = async (line, ok) => {
    if (line != null) sock.write(`${line}\r\n`);
    const r = await reply();
    if (!ok.includes(Math.floor(r.code / 100) * 100) && !ok.includes(r.code)) throw new Error(`SMTP: ${r.text.trim().split('\r\n').pop()}`);
    return r;
  };
  try {
    if (port === 465) await new Promise((res, rej) => { sock.once('secureConnect', res); sock.once('error', rej); });
    await cmd(null, [200]);
    const name = os.hostname() || 'meintag';
    let ehlo = await cmd(`EHLO ${name}`, [200]);
    if (port !== 465 && /STARTTLS/i.test(ehlo.text)) {
      await cmd('STARTTLS', [200]);
      sock.removeListener('data', onData);
      sock = tls.connect({ socket: sock, servername: host });
      await new Promise((res, rej) => { sock.once('secureConnect', res); sock.once('error', rej); });
      attach(sock);
      ehlo = await cmd(`EHLO ${name}`, [200]);
    }
    if (/AUTH[ =][^\r\n]*PLAIN/i.test(ehlo.text)) await cmd(`AUTH PLAIN ${b64(`\u0000${env.SMTP_USER}\u0000${env.SMTP_PASS}`)}`, [235]);
    else { await cmd('AUTH LOGIN', [334]); await cmd(b64(env.SMTP_USER), [334]); await cmd(b64(env.SMTP_PASS), [235]); }
    await cmd(`MAIL FROM:<${from}>`, [250]);
    await cmd(`RCPT TO:<${rcpt}>`, [250, 251]);
    await cmd('DATA', [354]);
    const headers = [
      `From: ${encWord('Mein Tag')} <${from}>`, `To: <${rcpt}>`, ...(replyTo ? [`Reply-To: <${addr(replyTo)}>`] : []),
      `Subject: ${encWord(cleanHeader(subject).slice(0, 200))}`, `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@${from.split('@')[1]}>`,
      'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64',
    ];
    const body = b64(text).replace(/.{76}/g, '$&\r\n');
    await cmd(`${headers.join('\r\n')}\r\n\r\n${body}\r\n.`, [250]);
    await cmd('QUIT', [200]).catch(() => {});
  } finally { sock.destroy(); }
}
