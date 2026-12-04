// Eine „Instanz“ = ein Konto mit eigenem Zustand, Kalender, Bot und Zeitplan.
// Mehrere Instanzen laufen im selben Node-Prozess (Besitzerin + eingeladene Konten).
import { createStore } from './store.js';
import { createCalendar } from './calendar.js';
import { createBot } from './bot.js';
import { localNow } from './util.js';
import { createWebHandler, createWebTransport } from './web.js';
import { createTaskSync, dedupeTodos } from './tasks.js';
import { recordUsage, budgetOf } from './usage.js';
export { budgetOf };
import { addAssistantNote } from './chat.js';

/** Diese Einstellungen gehören der Besitzerin des Servers und gelten nie für eingeladene Konten. */
export const OWNER_ONLY_ENV = ['ANTHROPIC_API_KEY', 'DEEPSEEK_API_KEY', 'GOOGLE_REFRESH_TOKEN', 'GOOGLE_CALENDAR_ID', 'GOOGLE_TASKLIST'];

/** env für ein eingeladenes Konto: ohne Schlüssel und Google-Zugang der Besitzerin. */
export function guestEnv(base) {
  const env = { ...base };
  for (const k of OWNER_ONLY_ENV) delete env[k];
  return env;
}

function migrate(state, save) {
  if (!state.migrations?.dedupe_v1) {
    const n = dedupeTodos(state);
    (state.migrations ||= {}).dedupe_v1 = new Date().toISOString(); save();
    if (n) console.log(`Bereinigung: ${n} doppelte bzw. Routine-Schatten-Todos entfernt`);
  }
  if (!state.migrations?.dedupe_v2) { // Doppel nach Google trennen/neu verbinden (vor v1.11.5) einmal zusammenführen
    const n = dedupeTodos(state);
    (state.migrations ||= {}).dedupe_v2 = new Date().toISOString(); save();
    if (n) console.log(`Bereinigung: ${n} doppelte Aufgaben nach dem Neu-Verbinden mit Google entfernt`);
  }
  if (!state.migrations?.persona_v2) {
    // Auswahl der Persönlichkeiten entfernt: alte Wahl und Gelerntes dazu aufräumen
    const before = state.memory.length;
    state.memory = state.memory.filter((m) => !/persönlichkeit|persona|kapitän|gouvernante|butler|coach mit biss|beste freundin|bester freund/i.test(m.text));
    const was = state.profile.persona;
    state.profile.persona = 'freundin';
    if (was && was !== 'freundin' && state.history.length) addAssistantNote(state, '[Hinweis: Es gibt keine wählbaren Persönlichkeiten mehr. Ab sofort gilt nur noch die feste Persönlichkeit aus den Anweisungen.]');
    (state.migrations ||= {}).persona_v2 = new Date().toISOString(); save();
    if (before - state.memory.length) console.log(`Persönlichkeiten zusammengelegt (${before - state.memory.length} alte Einträge entfernt)`);
  }
}

/**
 * @param {object} o
 * @param {object} o.env       Umgebung dieser Instanz (für Gäste: guestEnv(process.env))
 * @param {string} o.dataFile  Pfad zur state.json dieser Instanz
 * @param {object} o.vapid     gemeinsame Web-Push-Schlüssel des Servers
 * @param {string} [o.id]      Konto-ID ('owner' oder die ID des eingeladenen Kontos)
 * @param {object} [o.transport] eigener Transport (z. B. CLI), sonst Chat-Log + Push
 */
export function createInstance({ env: baseEnv, dataFile, vapid, id = 'owner', transport, oauth, sharedAi = null }) {
  const { state, save } = createStore(dataFile);
  state.ai ||= { provider: null, models: { anthropic: {}, deepseek: {} }, keys: {} };
  const tz = () => state.profile.tz || baseEnv.TZ || 'Europe/Berlin';
  // KI-Einstellungen und Kosten gehören zu genau diesem Konto
  // Geteilter Schlüssel (nur eingeladene Konten): sharedAi() liefert { enabled, limits, owner: { ai, keys, name } } oder null.
  // Dann gelten Anbieter, Modelle und Schlüssel der Besitzerin; der Schlüssel bleibt auf dem Server.
  // Hat das Konto selbst einen Schlüssel, nutzt es den eigenen (ohne Limits)
  const shared = () => { if (state.ai?.keys?.anthropic || state.ai?.keys?.deepseek) return null; const s = sharedAi?.(); return s?.enabled && s.owner?.keys?.[s.owner.ai?.provider || 'anthropic'] ? s : null; };
  const env = {
    ...baseEnv,
    __ai: () => { const s = shared(); return s ? { ...s.owner.ai, keys: s.owner.keys } : state.ai; },
    __shared: () => shared(),
    __usage: (model, u) => { const d = localNow(tz()).date; recordUsage(state, model, u, d.slice(0, 7), d); save(); },
    // vor jedem KI-Aufruf: Limits des geteilten Schlüssels prüfen
    __budget: () => { const s = shared(); if (!s) return; const b = budgetOf(state, s, localNow(tz()).date); if (b.over) throw Object.assign(new Error(b.reason), { code: 'BUDGET' }); },
  };
  const calendar = createCalendar(env, () => state);
  const ctx = { env, state, save, calendar, tz, dataFile, accountId: id, today: () => localNow(tz()).date };
  ctx.tasks = createTaskSync(ctx);
  migrate(state, save);
  const out = transport || createWebTransport(ctx, vapid, env);
  const bot = createBot(ctx, out);
  const handle = vapid ? createWebHandler({ ctx, bot, vapid, env, oauth }) : null;
  let timer = null;
  return {
    id, ctx, bot, handle, state,
    start() {
      if (timer) return;
      timer = setInterval(() => bot.tick(), 60_000);
      ctx.tasks.start();
    },
    stop() { clearInterval(timer); timer = null; ctx.tasks.stop?.(); },
  };
}
