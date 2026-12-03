import readline from 'node:readline';
import { apiKey, provider, resolveModel } from './claude.js';
import { createInstance } from './instance.js';
import { createApp } from './app.js';

const VERSION = 'v1.11.0';
const env = process.env;
const dataFile = env.DATA_FILE || './data/state.json';
const arg = (a) => process.argv.includes(a);

// ---------- CLI-Testmodus ----------
if (arg('--cli')) {
  const out = {
    noWindow: true,
    sendText: async (t) => console.log(`\n🤖 ${t}\n`),
    sendButtons: async (b, btns) => console.log(`   [${btns.map((x) => `${x.id}=${x.title}`).join(' | ')}]`),
    sendTemplate: async () => {},
  };
  const { bot } = createInstance({ env, dataFile, vapid: null, transport: out });
  console.log('CLI-Modus. Tippe Nachrichten, "fb:up"/"fb:down" für Feedback, "exit" zum Beenden.');
  const rl = readline.createInterface({ input: process.stdin });
  for await (const line of rl) {
    if (line.trim() === 'exit') break;
    if (line.startsWith('fb:')) await bot.onMessage({ type: 'button', buttonId: line.trim() });
    else if (line.trim()) await bot.onMessage({ type: 'text', text: line });
  }
  process.exit(0);
}

// ---------- Web-App ----------
if (!env.APP_PASSWORD || env.APP_PASSWORD.length < 8) {
  console.error('APP_PASSWORD fehlt oder ist kürzer als 8 Zeichen (.env). Das Passwort schützt deine Daten.');
  process.exit(1);
}
const app = createApp(env, { start: !arg('--brief-now') });
const { owner, instances, server } = app;
if (arg('--brief-now')) { await owner.bot.runBrief(); console.log('Brief erzeugt und zugestellt.'); process.exit(0); }
if (!apiKey(owner.ctx.env)) console.warn(`Hinweis: Kein API-Schlüssel für ${provider(owner.ctx.env)} (weder in .env noch in der App unter „Über dich → KI“).`);
const host = env.HOST || '127.0.0.1';
const port = Number(env.PORT || 8080);
server.listen(port, host, () => console.log(`Mein Tag ${VERSION} läuft auf http://${host}:${port} (Konten: 1 + ${instances.size} eingeladen, Kalender: ${owner.ctx.calendar.configured ? 'verbunden' : 'nicht verbunden'}, KI: ${provider(owner.ctx.env)}, Chat: ${resolveModel(owner.ctx.env, 'chat')}, Brief: ${resolveModel(owner.ctx.env, 'brief')})`));
console.log(`Google Aufgaben: ${owner.ctx.tasks.configured ? 'Sync aktiv' : 'aus'}`);
