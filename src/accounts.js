// Mehrere Konten auf einem Server – nur auf Einladung.
// Es gibt keine offene Registrierung: Die Besitzerin erstellt einmalige, ablaufende Einladungslinks.
// Dadurch können Bots sich nicht anmelden; zusätzlich bremsen Versuchslimits pro IP und pro Benutzername.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const RESERVED = new Set(['owner', 'admin', 'root', 'system', 'api']);
export const MIN_PASSWORD = 10;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashPassword(pw, salt = crypto.randomBytes(16)) {
  const hash = crypto.scryptSync(String(pw).normalize('NFC'), salt, 64, SCRYPT);
  return { salt: salt.toString('base64'), hash: hash.toString('base64') };
}
export function checkPassword(pw, rec) {
  if (!rec?.salt || !rec?.hash) { hashPassword(pw); return false; } // gleiche Rechenzeit, damit Benutzernamen nicht erratbar sind
  const h = hashPassword(pw, Buffer.from(rec.salt, 'base64')).hash;
  const a = Buffer.from(h, 'base64'), b = Buffer.from(rec.hash, 'base64');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

/** Einfaches Versuchslimit: höchstens max Fehlversuche je Schlüssel im Zeitfenster. */
export function limiter(max, windowMs) {
  const m = new Map();
  return {
    blocked(key, now = Date.now()) { const a = m.get(key); if (!a || now > a.reset) { m.delete(key); return false; } return a.n >= max; },
    hit(key, now = Date.now()) { let a = m.get(key); if (!a || now > a.reset) a = { n: 0, reset: now + windowMs }; a.n++; m.set(key, a); if (m.size > 5000) for (const [k, v] of m) if (now > v.reset) m.delete(k); },
    clear(key) { m.delete(key); },
  };
}

export function createAccounts(dir, { maxAccounts = 10 } = {}) {
  const file = path.join(dir, 'accounts.json');
  let db = { secret: null, accounts: [], invites: [] };
  try { db = { ...db, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* neu */ }
  const save = () => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(db, null, 2), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
  };
  if (!db.secret) { db.secret = crypto.randomBytes(32).toString('hex'); save(); }

  const pruneInvites = (now = Date.now()) => { db.invites = db.invites.filter((i) => !i.used_at && i.expires > now); };
  const sharedOf = (a) => (a.shared_ai?.enabled ? { enabled: true, daily_usd: a.shared_ai.daily_usd ?? 0.5, monthly_usd: a.shared_ai.monthly_usd ?? 5, daily_msgs: a.shared_ai.daily_msgs ?? 40 } : { enabled: false });
  const publicAccount = (a) => ({ id: a.id, username: a.username, name: a.name || null, created: a.created, last_login: a.last_login || null, disabled: !!a.disabled, shared_ai: sharedOf(a) });

  return {
    dataDirFor: (id) => path.join(dir, 'users', id),
    list: () => db.accounts.map(publicAccount),
    get: (id) => db.accounts.find((a) => a.id === id) || null,
    byUsername: (u) => db.accounts.find((a) => a.username === String(u || '').trim().toLowerCase()) || null,
    invites() { pruneInvites(); return db.invites.map((i) => ({ id: i.id, note: i.note || '', created: i.created, expires: i.expires, kind: i.kind || 'invite', username: i.account ? this.get(i.account)?.username || null : null })); },
    get secret() { return db.secret; },
    /** Benutzername der Besitzerin (Passwort bleibt APP_PASSWORD aus der .env). */
    get ownerUsername() { return db.owner_username || null; },
    setOwnerUsername(name) {
      const u = String(name || '').trim().toLowerCase();
      if (u && !USERNAME_RE.test(u)) throw Object.assign(new Error('Benutzername: 3–32 Zeichen, nur a–z, 0–9, Punkt, Bindestrich oder Unterstrich.'), { status: 400 });
      if (u && this.byUsername(u)) throw Object.assign(new Error('Diesen Benutzernamen gibt es schon.'), { status: 400 });
      db.owner_username = u || null; save();
      return db.owner_username;
    },

    createInvite(note = '', days = 7) {
      pruneInvites();
      if (db.accounts.length + db.invites.filter((i) => i.kind !== 'reset').length >= maxAccounts) throw Object.assign(new Error(`Höchstens ${maxAccounts} Konten (MAX_ACCOUNTS in der .env)`), { status: 400 });
      const token = crypto.randomBytes(24).toString('base64url');
      const inv = { id: crypto.randomBytes(6).toString('hex'), hash: sha(token), note: String(note).slice(0, 60), created: Date.now(), expires: Date.now() + days * 864e5 };
      db.invites.push(inv); save();
      return { token, id: inv.id, expires: inv.expires };
    },
    /** Einmaliger Link, mit dem eine Person ein neues Passwort festlegt (z. B. vergessen). */
    createReset(accountId, hours = 48) {
      const a = this.get(accountId); if (!a) throw Object.assign(new Error('Konto nicht gefunden'), { status: 404 });
      db.invites = db.invites.filter((i) => !(i.kind === 'reset' && i.account === accountId)); // nur ein offener Link je Konto
      const token = crypto.randomBytes(24).toString('base64url');
      db.invites.push({ id: crypto.randomBytes(6).toString('hex'), kind: 'reset', account: accountId, hash: sha(token), note: '', created: Date.now(), expires: Date.now() + hours * 3600e3 });
      save();
      return { token, expires: Date.now() + hours * 3600e3 };
    },
    useReset(token, password) {
      const inv = this.checkInvite(token);
      if (!inv || inv.kind !== 'reset') throw Object.assign(new Error('Dieser Link ist ungültig, abgelaufen oder wurde schon benutzt.'), { status: 400 });
      const a = this.get(inv.account);
      if (!a) throw Object.assign(new Error('Konto nicht gefunden'), { status: 404 });
      if (String(password || '').length < MIN_PASSWORD) throw Object.assign(new Error(`Das Passwort braucht mindestens ${MIN_PASSWORD} Zeichen.`), { status: 400 });
      a.pw = hashPassword(password); a.pw_v = (a.pw_v || 1) + 1; a.disabled = false;
      inv.used_at = Date.now(); pruneInvites(); save();
      return a;
    },
    deleteInvite(id) { db.invites = db.invites.filter((i) => i.id !== id); save(); },
    checkInvite(token) {
      pruneInvites();
      const h = sha(token || '');
      return db.invites.find((i) => i.hash.length === h.length && crypto.timingSafeEqual(Buffer.from(i.hash), Buffer.from(h))) || null;
    },

    acceptInvite(token, { username, name, password }) {
      const inv = this.checkInvite(token);
      if (!inv || inv.kind === 'reset') throw Object.assign(new Error('Dieser Einladungslink ist ungültig, abgelaufen oder wurde schon benutzt.'), { status: 400 });
      const u = String(username || '').trim().toLowerCase();
      if (!USERNAME_RE.test(u) || RESERVED.has(u)) throw Object.assign(new Error('Benutzername: 3–32 Zeichen, nur a–z, 0–9, Punkt, Bindestrich oder Unterstrich.'), { status: 400 });
      if (this.byUsername(u) || u === db.owner_username) throw Object.assign(new Error('Diesen Benutzernamen gibt es schon.'), { status: 400 });
      if (String(password || '').length < MIN_PASSWORD) throw Object.assign(new Error(`Das Passwort braucht mindestens ${MIN_PASSWORD} Zeichen.`), { status: 400 });
      const acc = { id: crypto.randomBytes(8).toString('hex'), username: u, name: String(name || '').trim().slice(0, 40) || null, pw: hashPassword(password), pw_v: 1, created: Date.now(), invite: inv.id };
      db.accounts.push(acc);
      inv.used_at = Date.now(); inv.used_by = acc.id;
      pruneInvites(); save();
      return acc;
    },

    verify(username, password) {
      const acc = this.byUsername(username);
      const ok = checkPassword(password, acc?.pw);
      if (!ok || !acc || acc.disabled) return null;
      acc.last_login = Date.now(); save();
      return acc;
    },
    changePassword(id, oldPw, newPw) {
      const acc = this.get(id);
      if (!acc || !checkPassword(oldPw, acc.pw)) throw Object.assign(new Error('Das bisherige Passwort stimmt nicht.'), { status: 400 });
      if (String(newPw || '').length < MIN_PASSWORD) throw Object.assign(new Error(`Das Passwort braucht mindestens ${MIN_PASSWORD} Zeichen.`), { status: 400 });
      acc.pw = hashPassword(newPw); acc.pw_v = (acc.pw_v || 1) + 1; save(); // alte Sitzungen werden ungültig
      return acc;
    },
    sharedAi(id) { const a = this.get(id); return a ? sharedOf(a) : { enabled: false }; },
    /** Besitzerin teilt ihren KI-Schlüssel mit einem eingeladenen Konto, mit Tages- und Monatslimit */
    setSharedAi(id, { enabled, daily_usd, monthly_usd, daily_msgs } = {}) {
      const a = this.get(id); if (!a) throw Object.assign(new Error('Konto nicht gefunden'), { status: 404 });
      const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
      const cur = a.shared_ai || {};
      a.shared_ai = { enabled: !!enabled, daily_usd: num(daily_usd, 0.05, 20, cur.daily_usd ?? 0.5), monthly_usd: num(monthly_usd, 0.5, 200, cur.monthly_usd ?? 5), daily_msgs: Math.round(num(daily_msgs, 5, 500, cur.daily_msgs ?? 40)) };
      save(); return publicAccount(a);
    },
    setDisabled(id, disabled) { const a = this.get(id); if (!a) throw Object.assign(new Error('Konto nicht gefunden'), { status: 404 }); a.disabled = !!disabled; a.pw_v = (a.pw_v || 1) + 1; save(); return a; },
    remove(id) {
      const a = this.get(id); if (!a) throw Object.assign(new Error('Konto nicht gefunden'), { status: 404 });
      db.accounts = db.accounts.filter((x) => x.id !== id); save();
      fs.rmSync(this.dataDirFor(id), { recursive: true, force: true });
    },
  };
}

/** Sitzungs-Cookies: v1.<konto>.<ablauf>.<signatur>; die Signatur hängt an der Passwort-Version (Passwortwechsel = alle abmelden). */
export function createSessions({ secret, ownerPassword, accounts }) {
  const key = crypto.createHash('sha256').update(`sessions:${secret}`).digest();
  const ownerV = sha(`owner:${ownerPassword}`).slice(0, 16);
  const versionOf = (id) => (id === 'owner' ? ownerV : accounts.get(id) && !accounts.get(id).disabled ? String(accounts.get(id).pw_v || 1) : null);
  const sign = (id, exp, v) => crypto.createHmac('sha256', key).update(`${id}.${exp}.${v}`).digest('base64url');
  // frühere Ein-Konto-Cookies der Besitzerin bleiben gültig (kein erneutes Anmelden nach dem Update)
  const legacy = crypto.createHash('sha256').update(`session:${ownerPassword}`).digest();
  const legacyOk = (exp, sig) => {
    const a = Buffer.from(crypto.createHmac('sha256', legacy).update(exp).digest('base64url')), b = Buffer.from(sig);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  return {
    make(id, days = 90) { const exp = Date.now() + days * 864e5; return `v1.${id}.${exp}.${sign(id, exp, versionOf(id))}`; },
    /** Gibt die Konto-ID zurück oder null. */
    check(tok) {
      if (!tok) return null;
      const p = String(tok).split('.');
      if (p.length === 2) return Number(p[0]) > Date.now() && legacyOk(p[0], p[1]) ? 'owner' : null;
      if (p.length !== 4 || p[0] !== 'v1') return null;
      const [, id, exp, sig] = p;
      if (Number(exp) < Date.now()) return null;
      const v = versionOf(id); if (v === null) return null;
      const a = Buffer.from(sign(id, exp, v)), b = Buffer.from(sig);
      return a.length === b.length && crypto.timingSafeEqual(a, b) ? id : null;
    },
  };
}
