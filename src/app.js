// Server mit Besitzerin + eingeladenen Konten zusammensetzen (von index.js und den Tests benutzt).
import path from 'node:path';
import fs from 'node:fs';
import { loadVapid } from './push.js';
import { setAiSettings } from './claude.js';
import { createInstance, guestEnv } from './instance.js';
import { createAccounts, createSessions } from './accounts.js';
import { createRouter } from './router.js';
import { createSupport } from './support.js';

export function createApp(env, { start = true } = {}) {
  const dataFile = env.DATA_FILE || './data/state.json';
  const dataDir = path.dirname(dataFile);
  const vapid = loadVapid(path.join(dataDir, 'vapid.json'));
  const oauth = new Map(); // laufende Google-Anmeldungen aller Konten
  const owner = createInstance({ env, dataFile, vapid, id: 'owner', oauth });
  setAiSettings(() => owner.state.ai); // Standard für Aufrufe ohne eigenes env

  // Eingeladene Konten: eigener Ordner data/users/<id>/, eigener Schlüssel, eigenes Google-Konto
  const accounts = createAccounts(dataDir, { maxAccounts: Number(env.MAX_ACCOUNTS || 10) });
  const sessions = createSessions({ secret: accounts.secret, ownerPassword: env.APP_PASSWORD, accounts });
  const instances = new Map();
  const gEnv = guestEnv(env);
  // Eingeladene Konten verbinden ihr eigenes Google-Konto über die Google-App der Besitzerin (.env oder in der App eingetragen)
  const serverGoogleApp = () => {
    const g = owner.state.google || {};
    return env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET } : { id: g.client_id, secret: g.client_secret };
  };
  function startGuest(id, init = null) {
    if (instances.has(id)) return instances.get(id);
    const acc = accounts.get(id); if (!acc || acc.disabled) return null;
    const file = path.join(accounts.dataDirFor(id), 'state.json');
    const fresh = !fs.existsSync(file);
    const sharedAi = () => {
      const s = accounts.sharedAi(id); if (!s.enabled) return null;
      const oa = owner.state.ai || {};
      const keys = { anthropic: env.ANTHROPIC_API_KEY || oa.keys?.anthropic || null, deepseek: env.DEEPSEEK_API_KEY || oa.keys?.deepseek || null };
      return { ...s, owner: { ai: { provider: oa.provider || (env.AI_PROVIDER || 'anthropic').toLowerCase(), models: oa.models || {} }, keys, name: owner.state.profile.name || null } };
    };
    const inst = createInstance({ env: { ...gEnv, __googleClient: serverGoogleApp }, dataFile: file, vapid, id, oauth, sharedAi });
    if (fresh) {
      if (init?.name) inst.state.profile.name = init.name;
      if (['de', 'en', 'es', 'fr', 'it', 'pt'].includes(init?.language)) inst.state.profile.language = init.language;
      inst.state.profile.tz = owner.state.profile.tz || env.TZ || 'Europe/Berlin';
      inst.ctx.save();
    }
    instances.set(id, inst);
    if (start) inst.start();
    return inst;
  }
  function stopGuest(id) { const i = instances.get(id); if (i) { i.stop(); instances.delete(id); } }
  for (const a of accounts.list()) if (!a.disabled) startGuest(a.id);
  if (start) owner.start();

  const support = createSupport({ env, dataDir });
  const server = createRouter({ env, owner, accounts, sessions, instances, startGuest, stopGuest, oauth, support });
  return { server, owner, accounts, sessions, instances, oauth, startGuest, stopAll() { owner.stop(); for (const id of [...instances.keys()]) stopGuest(id); } };
}
