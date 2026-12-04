// Mein Tag – App-Logik (ohne Framework)
import { getLang, locale, setLang, startI18n, tr, missing, UI_LANGUAGES } from './i18n.js';
import { GOOGLE_STEPS, CALDAV_HELP } from './i18n-dict.js';
window.__i18nMissing = missing;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const S = { tab: 'chat', messages: [], today: null, profile: null, pushOn: false, busy: false, name: null, botName: null, avatars: { user: null, assistant: null } };

const ICON = {
  sun: '<svg class="sun-ic" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" fill="currentColor"/><path d="M19.60 12.00L22.20 12.00M17.37 17.37L19.21 19.21M12.00 19.60L12.00 22.20M6.63 17.37L4.79 19.21M4.40 12.00L1.80 12.00M6.63 6.63L4.79 4.79M12.00 4.40L12.00 1.80M17.37 6.63L19.21 4.79" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/></svg>',
  alert: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/></svg>',
  gift: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8c-2-4-6-4-6-1s6 1 6 1zM12 8c2-4 6-4 6-1s-6 1-6 1z"/></svg>',
  repeat: '<svg class="ico-repeat" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 21v-5h-5"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  x: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

// ---------- Hilfen ----------
// Bezeichnungen je nach Geschlecht der Assistenz
const BOT = {
  f: { die: 'deine Assistentin', dat: 'deiner Assistentin', gen: 'deiner Assistentin', name: 'Name deiner Assistentin', give: 'Gib ihr einen Namen', pic: 'Bild deiner Assistentin' },
  m: { die: 'dein Assistent', dat: 'deinem Assistenten', gen: 'deines Assistenten', name: 'Name deines Assistenten', give: 'Gib ihm einen Namen', pic: 'Bild deines Assistenten' },
  d: { die: 'deine Assistenz', dat: 'deiner Assistenz', gen: 'deiner Assistenz', name: 'Name deiner Assistenz', give: 'Gib einen Namen', pic: 'Bild deiner Assistenz' },
};
const bot = () => BOT[S.botGender] || BOT.f;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isoToDe = (s) => String(s ?? '').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3.$2.$1');
const PRIO = { 1: 'hoch', 2: 'normal', 3: 'niedrig' };
const prioBadge = (n) => `<span class="prio p${n}" title="Priorität ${PRIO[n]}">P${n}</span>`;
const noEmoji = (s) => String(s ?? '').replace(/\s*\{[aer]\d+\}/g, '').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D\u20E3]/gu, '').replace(/[ \t]{2,}/g, ' ');
const inline = (s) => esc(isoToDe(noEmoji(s)))
  .replace(/(^|[\s(\[])\[?P([1-3])\]?(?=[\s:.,;)\]–-]|$)/g, (_, a, n) => a + prioBadge(n))
  .replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')
  .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,!?)])/g, '$1<em>$2</em>');

function richText(text) {
  const out = []; let list = null;
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const ul = line.match(/^\s*[-•]\s+(.*)$/), ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ul || ol) {
      const tag = ul ? 'ul' : 'ol';
      if (list !== tag) { if (list) out.push(`</${list}>`); list = tag; out.push(`<${tag}>`); }
      out.push(`<li>${inline((ul || ol)[1])}</li>`);
      continue;
    }
    if (list) { out.push(`</${list}>`); list = null; }
    if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push(`</${list}>`);
  return out.join('');
}

// ---------- Morgenbrief als Karte ----------
// Der Brief kommt als Text in einem festen Format (siehe BRIEF_SYSTEM in src/brief.js). Abschnitte erkennt die App am Symbol in der Überschrift,
// ältere Briefe ohne Symbol an typischen Wörtern. Was nicht ins Schema passt, wird einfach als Text gezeigt.
const SEC_TAG = { wetter: 'weather', plan: 'plan', neu: 'resched', ziele: 'goals', merken: 'remember', vorschau: 'outlook', news: 'news', extra: 'extra', zitat: 'quote' };
// Überschriften setzt die App selbst (die KI schreibt nur die Kennung)
const SEC_TITLE = { weather: 'Wetter', plan: 'Tagesplan', resched: 'Neu einplanen', goals: 'Ziele & Routinen', remember: 'Nicht vergessen', outlook: 'Vorausschau', news: 'Nachrichten', extra: 'Außerdem heute', quote: 'Gedanke für heute' };
const SEC_ICON = { '🌦': 'weather', '🗓': 'plan', '🔁': 'resched', '🌱': 'goals', '📌': 'remember', '🔭': 'outlook', '📰': 'news', '➕': 'extra' };
const SEC_WORDS = [
  ['weather', /wetter|weather|tempo|clima|météo|meteo/i], ['plan', /tagesplan|day ?plan|plan del día|plano do dia|programme|piano|termine|heute zu tun/i],
  ['resched', /neu einplanen|reschedul|reagendar|replanifier|riprogramm|replanear/i], ['goals', /ziele|goals|objetivos|objectifs|obiettivi|metas/i],
  ['remember', /nicht vergessen|forget|esquecer|olvides|oublie|dimenticare/i], ['outlook', /vorausschau|look ?ahead|outlook|antevisão|próxim|à venir|prossim/i],
  ['news', /nachrichten|news|notícias|noticias|actualités|notizie/i], ['extra', /außerdem|also today|também hoje|también hoy|aussi aujourd|anche oggi/i],
];
const SVG = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const strip = (s) => String(s).replace(/\*/g, '').trim();
const listItems = (lines) => lines.filter((l) => l.trim()).map((l) => { const m = l.match(/^\s*[-•]\s+(.*)$/); return m ? { li: true, t: m[1].trim() } : { li: false, t: l.trim() }; });

function splitBrief(text) {
  const lines = String(text).split('\n');
  const first = lines.findIndex((l) => l.trim());
  const head = lines[first] || '';
  const hm = head.match(/^\s*\*([^*]+)\*\s*(.*)$/);
  const title = noEmoji(hm ? hm[1] : strip(head)).trim() || 'Guten Morgen';
  const sub = hm ? noEmoji(hm[2]).trim() : '';
  const intro = []; const secs = []; let cur = null;
  for (const line of lines.slice(first + 1)) {
    const tg = line.match(/^\s*\**\s*\[(wetter|plan|neu|ziele|merken|vorschau|news|extra|zitat)\]\s*(.*?)\s*\**\s*$/i);
    if (tg) {
      // Steht hinter der Kennung Inhalt statt eines kurzen Titels (z. B. „[wetter] Sonnig und mild …“), gehört er in den Abschnitt
      const rest = noEmoji(tg[2]).replace(/\*/g, '').trim();
      const isTitle = rest && rest.length <= 32 && rest.split(/\s+/).length <= 4 && !/^[-•]|\d|[.!?:,]/.test(rest);
      cur = { type: SEC_TAG[tg[1].toLowerCase()], title: isTitle ? rest : '', lines: rest && !isTitle ? [tg[2]] : [] }; secs.push(cur); continue;
    }
    const em = line.match(/^\s*\*\s*(🌦|🗓|🔁|🌱|📌|🔭|📰|➕)️?\s*([^*]+?)\s*\*\s*$/u);
    const old = !em && line.match(/^\s*\*([^*]{2,40})\*\s*(?:[–—-]\s*)?(.*)$/);
    if (em) { cur = { type: SEC_ICON[em[1]], title: noEmoji(em[2]).trim(), lines: [] }; secs.push(cur); continue; }
    if (old) { cur = { type: (SEC_WORDS.find(([, re]) => re.test(old[1])) || ['other'])[0], title: old[1].trim(), lines: old[2] ? [old[2]] : [] }; secs.push(cur); continue; }
    (cur ? cur.lines : intro).push(line);
  }
  return { title, sub, intro: intro.join('\n').trim(), secs };
}

const KIND_TAG = { termin: 'event', aufgabe: 'task', routine: 'routine', ziel: 'goal', '📅': 'event', '☐': 'task', '↻': 'routine', '✦': 'goal' };
const PLAN_RE = /^(?:(\d{1,2}[:.]\d{2})(?:\s*[–—-]\s*(\d{1,2}[:.]\d{2}))?\s+)?(?:\[(termin|aufgabe|routine|ziel)\]|(📅|☐|↻|✦))?\uFE0F?\s*(\[!\]|⚠️|⚠)?\uFE0F?\s*(.+)$/iu;
const WARN_RE = /^(\[!\]|⚠️|⚠)\uFE0F?\s*/u;
function planRows(lines) {
  return listItems(lines).map(({ t: raw }) => {
    const ref = raw.match(/\{([aer]\d+)\}/)?.[1] || null; const t = raw.replace(/\s*\{[aer]\d+\}/g, '').trim();
    const m = t.match(PLAN_RE); if (!m) return { kind: 'text', title: t, ref };
    let [, start, end, tag, sym, warn, rest] = m;
    if (!warn && WARN_RE.test(rest)) { warn = '!'; rest = rest.replace(WARN_RE, ''); }
    let mark = tag ? tag.toLowerCase() : sym;
    if (!mark && /^(\[routine\]|↻)\s*/i.test(rest)) { mark = 'routine'; rest = rest.replace(/^(\[routine\]|↻)\s*/i, ''); }
    let note = ''; let place = '';
    const dot = rest.split(/\s+·\s+/); rest = dot.shift(); note = dot.join(' · ');
    const at = rest.split(/\s+@\s+/); rest = at.shift(); place = at.join(' @ ');
    const kind = KIND_TAG[mark] || (end ? 'event' : 'task');
    if (!place) { const pm = rest.match(/^(.*\S)\s+\(([^()]+)\)$/); if (pm && kind === 'event') { rest = pm[1]; place = pm[2]; } }
    return { kind, ref, start: start?.replace('.', ':'), end: end?.replace('.', ':'), warn: !!warn, title: rest.trim(), place, note };
  });
}
const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };

function planHtml(rows, isToday) {
  // chronologisch, ganztägige Termine zuerst (falls die KI die Reihenfolge durcheinanderbringt)
  if (rows.every((r) => r.kind !== 'text')) rows = rows.map((r, i) => ({ r, i, k: r.start || (r.kind === 'event' ? '' : '99:99') })).sort((a, b) => a.k.localeCompare(b.k) || a.i - b.i).map((x) => x.r);
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  let nowIdx = -1;
  if (isToday) rows.forEach((r, i) => { const nx = rows[i + 1]?.start; if (r.start && toMin(r.start) <= nowMin && (r.end ? toMin(r.end) > nowMin : !nx || toMin(nx) > nowMin)) nowIdx = i; });
  return `<ol class="tl">${rows.map((r, i) => {
    if (r.kind === 'text') return `<li class="tl-row text"><span class="tl-time"></span><span class="tl-node"></span><div class="tl-body"><p class="tl-title">${inline(r.title)}</p></div></li>`;
    const meta = [r.place && `<span>${inline(r.place)}</span>`, r.note && `<span>${inline(r.note)}</span>`].filter(Boolean).join('<span class="tl-sep">·</span>');
    return `<li class="tl-row ${r.kind}${r.warn ? ' od' : ''}${i === nowIdx ? ' now' : ''}">
      <span class="tl-time">${r.start ? `<b>${esc(r.start)}</b>${r.end ? `<small>${esc(r.end)}</small>` : ''}` : ''}</span>
      <span class="tl-node"></span>
      <div class="tl-body"><p class="tl-title">${inline(r.title)}${!r.start && r.kind === 'event' ? ` <span class="tl-tag day">${tr('ganztägig')}</span>` : ''}${r.warn ? ` <span class="tl-tag od">${tr('überfällig')}</span>` : ''}${i === nowIdx ? ` <span class="tl-tag now">${tr('Jetzt')}</span>` : ''}</p>${meta ? `<p class="tl-meta">${meta}</p>` : ''}</div></li>`;
  
}).join('')}</ol>`;
}

function weatherHtml(sec, meta) {
  const items = listItems(sec.lines);
  const isWarn = (t) => WARN_RE.test(t);
  const warn = items.filter((x) => !x.li && isWarn(x.t)).map((x) => x.t.replace(WARN_RE, ''));
  const main = items.filter((x) => !x.li && !isWarn(x.t)).map((x) => x.t).join(' ');
  const places = items.filter((x) => x.li);
  const w = meta?.weather;
  const findPlace = (t) => (meta?.places || []).find((p) => p.label && t.toLowerCase().startsWith(String(p.label).toLowerCase()));
  return `${warn.map((t) => `<p class="wx-warn">${inline(t)}</p>`).join('')}
    <div class="wx">${w ? `<span class="wx-t"><b>${esc(w.tmax)}°</b><small>${esc(w.tmin)}°</small></span>` : ''}<p>${inline(main)}</p></div>
    ${places.length ? `<ul class="wx-more">${places.map((p) => { const pl = findPlace(p.t); return `<li>${pl ? `<span class="wx-mini">${esc(pl.tmin)}–${esc(pl.tmax)}°</span>` : ''}<span>${inline(p.t)}</span></li>`; }).join('')}</ul>` : ''}`;
}

function reschedHtml(sec, ask) {
  const items = listItems(sec.lines);
  const lead = items.filter((x) => !x.li); const rows = items.filter((x) => x.li);
  const q = lead.length > 1 || (lead.length === 1 && /\?\s*$/.test(lead[0].t)) ? lead.pop() : null;
  return `${lead.map((x) => `<p class="muted-p">${inline(x.t)}</p>`).join('')}
    <ul class="rs">${rows.map(({ t }) => {
      const m = t.match(/^(.+?)\s*(?:→|->)\s*(.+?)(?:\s+·\s+(.+)|\s+\((.+)\))?$/);
      if (!m) return `<li><span class="rs-t">${inline(t)}</span></li>`;
      return `<li><span class="rs-t">${inline(m[1])}</span><span class="rs-day">${inline(m[2])}</span>${m[3] || m[4] ? `<span class="rs-why">${inline(m[3] || m[4])}</span>` : ''}</li>`;
    }).join('')}</ul>
    ${q && ask ? `<div class="rs-ask"><p>${inline(q.t)}</p>${ask ? `<div class="rs-btns"><button class="btn filled small" data-send="Ja, trag es so ein.">${tr('Ja, so eintragen')}</button><button class="btn outlined small" data-action="brief-change">${tr('Etwas ändern')}</button></div>` : ''}</div>` : ''}`;
}

function newsHtml(sec) {
  return `<ul class="news">${listItems(sec.lines).map(({ t }) => {
    const m = t.match(/^([^:]{2,32}):\s*(.+?)(?:\s*\(([^()]{2,40})\))?\s*$/);
    return m ? `<li><span class="news-cat">${esc(m[1])}</span><span>${inline(m[2])}${m[3] ? ` <span class="news-src">${esc(m[3])}</span>` : ''}</span></li>` : `<li><span>${inline(t)}</span></li>`;
  }).join('')}</ul>`;
}

function briefHtml(m, { latest = false, answered = false } = {}) {
  const b = splitBrief(m.text);
  const isToday = m.meta?.date ? m.meta.date === new Date().toLocaleDateString('sv-SE') : new Date(m.ts).toDateString() === new Date().toDateString();
  const body = b.secs.map((s) => {
    const head = s.type === 'weather' ? '' : `<h3 class="bs-h">${esc(noEmoji(s.title) || tr(SEC_TITLE[s.type] || ''))}</h3>`;
    let inner;
    if (s.type === 'weather') inner = weatherHtml(s, m.meta);
    else if (s.type === 'plan') inner = planHtml(planRows(s.lines), isToday);
    else if (s.type === 'resched') inner = reschedHtml(s, latest && !answered);
    else if (s.type === 'news') inner = newsHtml(s);
    else if (s.type === 'extra') inner = planHtml(planRows(s.lines), false);
    else if (s.type === 'quote') { const ls = s.lines.map((x) => x.trim()).filter(Boolean); const au = ls.length > 1 && /^[—–-]\s*/.test(ls[ls.length - 1]) ? ls.pop().replace(/^[—–-]\s*/, '') : ''; inner = `<blockquote class="bq"><p>${inline(ls.join(' ').replace(/^[„“"»«]+|[“”"»«]+$/g, ''))}</p>${au ? `<cite>${inline(au)}</cite>` : ''}</blockquote>`; }
    else inner = `<div class="bs-text">${richText(s.lines.join('\n').trim())}</div>`;
    return `<section class="bs bs-${s.type}">${head}${inner}</section>`;
  }).join('');
  return `<div class="brief-head">${avatarHtml('assistant', 48)}<div><h2>${esc(b.title)}</h2>${b.sub ? `<p class="brief-date">${esc(b.sub)}</p>` : ''}</div></div>
    ${b.intro ? `<div class="brief-intro">${richText(b.intro)}</div>` : ''}${body}`;
}

const dayKey = (ts) => new Date(ts).toDateString();
function dayLabel(ts) {
  const d = new Date(ts), now = new Date(), y = new Date(); y.setDate(now.getDate() - 1);
  const time = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Heute, ${time}`;
  if (d.toDateString() === y.toDateString()) return `Gestern, ${time}`;
  return `${d.toLocaleDateString(locale(), { weekday: 'short' })} ${d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' })}, ${time}`;
}
const numDate = (d) => d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
const regionName = (cc) => { try { return new Intl.DisplayNames([locale()], { type: 'region' }).of(cc); } catch { return cc; } };
const longDate = () => `${new Date().toLocaleDateString(locale(), { weekday: 'long' })}, ${numDate(new Date())}`;
const addDaysISO = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const shortDate = (iso) => { const d = new Date(`${iso}T12:00:00`); return `${d.toLocaleDateString(locale(), { weekday: 'short' })} ${numDate(d)}`; };

let toastTimer;
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" class="toast-action">${esc(action.label)}</button>` : ''}`;
  t.hidden = false;
  if (action) t.querySelector('.toast-action').addEventListener('click', () => { t.hidden = true; action.run(); }, { once: true });
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, action ? 7000 : 4000);
}

async function undo() {
  try {
    const j = await api('/api/undo', {});
    if (!j.undone) { toast('Nichts zum Rückgängigmachen'); return; }
    S.today = { ...j.today, events: S.today?.events };
    if (S.tab === 'today') loadDay();
    toast(j.undone.type === 'cleared' ? `Wiederhergestellt: ${j.undone.title}` : `Wieder offen: ${j.undone.title}`);
  } catch (e) { toast(e.message); }
}
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
  const el = document.activeElement;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return; // dort normales Rückgängig
  if ($('#app').hidden) return;
  e.preventDefault(); undo();
});

/** Standardbild der Assistenz je nach eingestelltem Geschlecht (solange kein eigenes Foto hochgeladen ist). */
const defaultBotPic = () => `/avatars/assistant-${['f', 'm', 'd'].includes(S.botGender) ? S.botGender : 'f'}.webp`;
function avatarHtml(who, size) {
  const v = S.avatars[who];
  const cls = `av av-${size}${who === 'assistant' ? ' bot' : ''}`;
  if (v) return `<span class="${cls}"><img src="/api/avatar/${who}?v=${encodeURIComponent(v)}" alt=""></span>`;
  if (who === 'assistant') return `<span class="${cls}"><img src="${defaultBotPic()}" alt=""></span>`;
  return `<span class="${cls}">${esc((S.name || '?').trim().charAt(0).toUpperCase())}</span>`;
}
function setAvatarEl(el, who) {
  const tmp = document.createElement('div'); tmp.innerHTML = avatarHtml(who, 40);
  const n = tmp.firstElementChild; el.className = n.className; el.innerHTML = n.innerHTML;
}
function renderIdentity() {
  $('#chat-title').textContent = S.botName || 'Mein Tag';
  setAvatarEl($('#chat-avatar'), 'assistant');
  setAvatarEl($('#avatar'), 'user');
}
function applyMeta(j) {
  if ('name' in j) S.name = j.name;
  if ('assistant_name' in j) S.botName = j.assistant_name;
  if ('assistant_gender' in j) S.botGender = j.assistant_gender;
  if (j.avatars) S.avatars = j.avatars;
  if (j.language) setLang(j.language, rerenderAll);
  renderIdentity();
}

/** Nach einem Sprachwechsel alles neu zeichnen. */
function rerenderAll() {
  $('#chat-date') && ($('#chat-date').textContent = longDate());
  $('#today-date') && ($('#today-date').textContent = 'Alles auf einen Blick');
  renderIdentity();
  renderMessages();
  if (S.today) renderToday();
  if (S.profile) renderProfile();
}

async function api(path, body) {
  const opts = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const r = await fetch(path, { credentials: 'same-origin', ...opts });
  if (r.status === 401) { showLogin(); throw new Error('Bitte neu anmelden'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Fehler ${r.status}`);
  return j;
}

// ---------- Anmeldung ----------
function loginLinks() {
  const de = getLang() === 'de';
  $('#about-link').href = de ? '/?lang=de' : '/'; $('#privacy-link').href = de ? '/datenschutz' : '/privacy'; $('#support-link').href = `/support?lang=${getLang()}`;
}
function showLogin() { loginLinks(); $('#app').hidden = true; $('#login').hidden = false; $('#signup-form').hidden = true; $('#login-form').hidden = false; $('#login-intro').hidden = false; ($('#username').value ? $('#password') : $('#username')).focus(); }
// Einladungslink: /?invite=… → Konto anlegen
let inviteToken = null;
async function showSignup(token) {
  $('#app').hidden = true; $('#login').hidden = false;
  const j = await fetch(`/api/invite?token=${encodeURIComponent(token)}`).then((r) => r.json()).catch(() => ({}));
  if (!j.valid) { showLogin(); $('#login-error').textContent = tr(j.error || 'Dieser Einladungslink ist ungültig, abgelaufen oder wurde schon benutzt.'); return; }
  inviteToken = token;
  const reset = j.kind === 'reset';
  $('#su-intro').hidden = reset; $('#su-reset-intro').hidden = !reset; $('#su-reset-user').textContent = reset ? `@${j.username}` : '';
  $('#su-name-f').hidden = reset; $('#su-user-f').hidden = reset; $('#su-user').required = !reset;
  $('#su-submit').textContent = tr(reset ? 'Passwort speichern' : 'Konto erstellen');
  $('#login-form').hidden = true; $('#login-intro').hidden = true; $('#signup-form').hidden = false; (reset ? $('#su-pass') : $('#su-name')).focus();
}
$('#signup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#signup-error'); err.textContent = '';
  if ($('#su-pass').value !== $('#su-pass2').value) { err.textContent = tr('Die Passwörter sind nicht gleich.'); return; }
  const lang = (navigator.language || 'en').slice(0, 2);
  const r = await fetch('/api/invite/accept', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: inviteToken, name: $('#su-name').value, username: $('#su-user').value, password: $('#su-pass').value, website: $('#su-website').value, language: ['de', 'en', 'es', 'fr', 'it', 'pt'].includes(lang) ? lang : 'en' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { err.textContent = tr(j.error || 'Das hat nicht geklappt'); return; }
  history.replaceState(null, '', '/app');
  for (const id of ['#su-pass', '#su-pass2']) $(id).value = '';
  startApp();
});
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#login-error').textContent = '';
  const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: $('#username').value.trim(), password: $('#password').value }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { $('#login-error').textContent = j.error || 'Anmeldung fehlgeschlagen'; return; }
  $('#password').value = '';
  startApp();
});

// ---------- Navigation ----------
const WIDE = matchMedia('(min-width: 1280px)');
WIDE.addEventListener('change', () => { if (S.tab) setTab(S.tab); });
function setTab(tab) {
  S.tab = tab;
  for (const b of $$('.nav-item')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  const wide = WIDE.matches; // großer Bildschirm: Übersicht steht rechts neben dem Chat
  $('#app').dataset.tab = tab;
  $('#view-chat').hidden = tab !== 'chat';
  $('#view-today').hidden = !(tab === 'today' || (wide && tab === 'chat'));
  $('#view-profile').hidden = tab !== 'profile';
  if (tab === 'today' || (wide && tab === 'chat')) loadToday();
  if (tab === 'profile') loadProfile();
  if (tab === 'chat') scrollDown();
}
$$('.nav-item').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

// ---------- Chat ----------
function scrollDown() { const sc = $('#chat-scroll'); requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; }); }

function emptyHello() {
  const n = S.botName ? esc(S.botName) : null;
  if (getLang() === 'en') return `Hi! I'm ${n ? `${n}, ` : ''}your assistant. Let's get to know each other, then from tomorrow I'll plan your day with you.`;
  if (getLang() === 'pt') return `Olá! Sou ${n ? `a ${n}, ` : ''}a tua assistente. Vamos conhecer-nos, e a partir de amanhã planeio o teu dia contigo.`;
  if (getLang() === 'es') return `¡Hola! Soy ${n ? `${n}, ` : ''}tu asistente. Vamos a conocernos y a partir de mañana planifico tu día contigo.`;
  if (getLang() === 'fr') return `Bonjour ! Je suis ${n ? `${n}, ` : ''}ton assistant·e. Faisons connaissance, et dès demain je planifie ta journée avec toi.`;
  if (getLang() === 'it') return `Ciao! Sono ${n ? `${n}, ` : ''}la tua assistente. Conosciamoci, e da domani pianifico la tua giornata con te.`;
  return `Hallo! Ich bin ${n ? `${n}, ` : ''}${bot().die}. Lass uns kurz kennenlernen, dann plane ich ab morgen deinen Tag mit dir.`;
}
function renderMessages() {
  const box = $('#messages');
  if (!S.messages.length) {
    box.innerHTML = `<div class="empty-state">${avatarHtml('assistant', 72)}
      <p class="body-l" data-no-i18n>${emptyHello()}</p>
      <button class="btn filled" data-send="Hallo!">Los geht's</button></div>`;
    return;
  }
  const lastBrief = [...S.messages].reverse().find((m) => m.kind === 'brief');
  let html = '', prevDay = null, prevIn = false;
  for (const m of S.messages) {
    const dk = dayKey(m.ts);
    if (dk !== prevDay) { html += `<p class="sep">${esc(dayLabel(m.ts))}</p>`; prevDay = dk; prevIn = false; }
    const isIn = m.role !== 'user' && m.kind !== 'brief';
    if (m.kind === 'brief') {
      const answered = S.messages.indexOf(m) < S.messages.length - 1 && S.messages.slice(S.messages.indexOf(m) + 1).some((x) => x.role === 'user');
      html += `<article class="brief" aria-label="${tr('Morgenbrief')}" data-no-i18n>${briefHtml(m, { latest: m === lastBrief, answered })}${m === lastBrief && !m.rated ? `
        <div class="feedback"><span>${tr('Hilfreich?')}</span>
          <button class="btn outlined small" data-action="fb-up">${tr('Passt')}</button>
          <button class="btn outlined small" data-action="fb-down">${tr('Besser machen')}</button></div>` : ''}</article>`;
    } else if (m.role === 'user') {
      html += `<div class="bubble out" data-no-i18n>${esc(m.text)}</div>`;
    } else {
      const acts = m.actions?.length ? `<ul class="saved" aria-label="Gespeichert">${m.actions.map((x) => `<li>${ICON.check}${esc(x)}</li>`).join('')}</ul>` : '';
      html += `<div class="row-in">${prevIn ? '<span class="spacer"></span>' : avatarHtml('assistant', 32)}<div class="bubble in"><div class="nt" data-no-i18n>${richText(m.text)}</div>${acts}</div></div>`;
    }
    prevIn = isIn;
  }
  if (S.busy) html += '<div class="typing" aria-label="Schreibt…"><i></i><i></i><i></i></div>';
  box.innerHTML = html;
}

async function loadChat() {
  const j = await api('/api/chat');
  applyMeta(j);
  S.messages = j.messages;
  renderMessages(); scrollDown();
}

async function send(text) {
  text = text.trim();
  if (!text || S.busy) return;
  S.busy = true; $('#send').disabled = true;
  S.messages.push({ id: 'tmp', ts: Date.now(), role: 'user', text });
  renderMessages(); scrollDown();
  try {
    const j = await api('/api/chat', { text });
    S.messages = S.messages.filter((m) => m.id !== 'tmp').concat([j.user, ...j.messages]);
    api('/api/chat').then(applyMeta).catch(() => {}); // Name/Bild könnten sich im Gespräch geändert haben
  } catch (e) {
    S.messages = S.messages.filter((m) => m.id !== 'tmp');
    $('#input').value = text;
    toast(e.message);
  }
  S.busy = false; $('#send').disabled = false;
  renderMessages(); scrollDown();
  if (WIDE.matches && S.tab === 'chat') loadToday().catch(() => {}); // Übersicht daneben aktuell halten
}

async function runBrief() {
  if (S.busy) return;
  S.busy = true; renderMessages(); scrollDown();
  try { const j = await api('/api/brief', {}); S.messages.push(...j.messages); } catch (e) { toast(e.message); }
  S.busy = false; renderMessages(); scrollDown();
}

async function feedback(rating) {
  const b = [...S.messages].reverse().find((m) => m.kind === 'brief');
  if (b) b.rated = true;
  try { const j = await api('/api/feedback', { rating }); S.messages.push(...j.messages); } catch (e) { toast(e.message); }
  renderMessages(); scrollDown();
  if (rating === 'down') $('#input').focus();
}

const input = $('#input');
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const micBtn = $('#mic');
if (SR && micBtn) {
  micBtn.hidden = false;
  let rec = null;
  micBtn.addEventListener('click', () => {
    if (rec) { rec.stop(); return; }
    rec = new SR();
    rec.lang = locale();
    rec.interimResults = true; rec.continuous = false;
    const base = input.value ? `${input.value.trim()} ` : '';
    rec.onresult = (ev) => { input.value = base + [...ev.results].map((r) => r[0].transcript).join(''); autosize(); };
    rec.onerror = (ev) => { if (ev.error === 'not-allowed') toast('Mikrofon ist blockiert. Erlaube es in den Chrome-Einstellungen.'); };
    rec.onend = () => { rec = null; micBtn.classList.remove('rec'); micBtn.setAttribute('aria-pressed', 'false'); input.focus(); };
    micBtn.classList.add('rec'); micBtn.setAttribute('aria-pressed', 'true');
    rec.start();
  });
}
function autosize() { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 160)}px`; }
input.addEventListener('input', autosize);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#composer').requestSubmit(); }
});
$('#composer').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = input.value; input.value = ''; autosize(); send(t);
});

// ---------- Heute ----------
function todoMeta(t, today) {
  if (!t.due) return '<span class="s">Ohne Datum</span>';
  const d = dayDiff(today, t.due);
  if (d < 0) return `<span class="s overdue">${ICON.alert}Überfällig seit ${d === -1 ? 'gestern' : `${-d} Tagen`}</span>`;
  if (d === 0) return `<span class="s">Heute fällig${t.time ? ` um ${esc(t.time)}` : ''}</span>`;
  if (d === 1) return '<span class="s">Morgen fällig</span>';
  return `<span class="s">Fällig ${esc(shortDate(t.due))}</span>`;
}

const relDay = (D, T) => { const n = dayDiff(T, D); return n === 0 ? 'Heute' : n === 1 ? 'Morgen' : n === -1 ? 'Gestern' : new Date(`${D}T12:00:00`).toLocaleDateString(locale(), { weekday: 'long' }); };
const longDay = (D) => { const d = new Date(`${D}T12:00:00`); return `${d.toLocaleDateString(locale(), { weekday: 'long' })}, ${numDate(d)}`; };
/** Geplante Uhrzeiten aus dem Morgenbrief des Tages: liefert eine Funktion Titel → "HH:MM" (oder ""). */
function briefPlanTimes(D) {
  const b = [...(S.messages || [])].reverse().find((m) => m.kind === 'brief' && (m.meta?.date ? m.meta.date === D : new Date(m.ts).toLocaleDateString('sv-SE') === D));
  if (!b) return () => '';
  const rows = splitBrief(b.text).secs.filter((x) => x.type === 'plan').flatMap((x) => planRows(x.lines)).filter((r) => r.start && r.kind !== 'event');
  const byId = new Map(); for (const r of rows) { const x = r.ref && b.meta?.refs?.[r.ref]; if (x?.id) byId.set(x.id, r.start); }
  const norm = (t) => String(t).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const words = (t) => norm(t).split(' ').filter((w) => w.length > 2);
  const list = rows.map((r) => ({ n: norm(r.title), w: words(r.title), start: r.start }));
  return (title, id) => {
    if (id && byId.has(id)) return byId.get(id);
    const n = norm(title), w = words(title); if (!n) return '';
    const hit = list.find((r) => r.n === n || r.n.includes(n) || n.includes(r.n))
      || list.find((r) => { const common = w.filter((x) => r.w.includes(x)).length; return common >= 2 && common >= Math.ceil(Math.min(w.length, r.w.length) * 0.6); });
    return hit?.start || '';
  };
}
function dayCardHtml() {
  const T = S.today.date, D = S.day || T, x = S.dayData?.date === D ? S.dayData : null;
  const n = dayDiff(T, D);
  const arrow = (dir) => `<button type="button" class="icon-btn" data-day-step="${dir}" aria-label="${dir < 0 ? 'Vorheriger Tag' : 'Nächster Tag'}"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${dir < 0 ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'}"/></svg></button>`;
  let h = `<section class="section day-card" aria-label="Tagesansicht ${esc(longDay(D))}"><div class="day-nav">${arrow(-1)}
    <button type="button" class="day-label" data-day-today ${n === 0 ? 'aria-current="date"' : 'aria-label="Zurück zu heute"'}><span class="day-rel">${esc(n === 0 ? 'Heute' : n === 1 ? 'Morgen' : n === -1 ? 'Gestern' : relDay(D, T))}</span><span class="s">${esc(longDay(D))}${n !== 0 ? ' · zurück zu heute' : ''}</span></button>${arrow(1)}</div>`;
  if (!x) return h + '<div class="item"><span class="s">Lädt …</span></div></section>';
  const ev = S.evCache?.[D];
  // Reihenfolge wie im Morgenbrief: Termine nach Uhrzeit, Aufgaben und Routinen dazwischen zur geplanten Zeit, der Rest danach
  const plan = briefPlanTimes(D);
  const ent = []; let idx = 0;
  const add = (key, html) => ent.push({ key, i: idx++, html });
  for (const t of x.notes) add('', `<div class="item day-note">${ICON.gift}<p class="grow t">${esc(t)}</p></div>`);
  if (ev) for (const e of ev) add(e.all_day ? '' : e.start || '', `<div class="item"><span class="time">${e.all_day ? 'Tag' : esc(e.start)}</span><div class="grow"><p class="t">${esc(e.title)}</p><p class="s">${e.all_day ? 'Termin · ganztägig' : `Termin · ${esc(e.start)}–${esc(e.end)}`}</p></div></div>`);
  for (const r of x.timed) add(r.time, `<div class="item${r.done ? ' done' : ''}"><span class="time">${esc(r.time)}</span><div class="grow"><p class="t">${esc(r.text)}</p><p class="s">Erinnerung</p></div></div>`);
  for (const it of x.items) {
    const rec = it.kind === 'rec';
    const at = it.time || plan(it.title, it.id);
    if (it.done) {
      add(at || '99:99', `<div class="item todo-row done"><span class="check"><input type="checkbox" checked ${rec ? `data-rec-undone="${esc(it.id)}" data-date="${esc(D)}"` : `data-reopen="${esc(it.id)}"`} aria-label="Wieder öffnen: ${esc(it.title)}"></span>
        <span class="grow"><span class="t" style="display:block">${esc(it.title)}</span><span class="s${rec ? ' rec-meta' : ''}">${rec ? ICON.repeat + 'Routine · ' : ''}Erledigt</span></span></div>`);
      continue;
    }
    const meta = it.overdue ? `<span class="s overdue${rec ? ' rec-meta' : ''}">${rec ? ICON.repeat : ICON.alert}${rec ? 'Routine · ' : ''}Überfällig seit ${esc(shortDate(it.due))}</span>`
      : rec ? `<span class="s rec-meta">${ICON.repeat}Routine</span>` : at ? `<span class="s">um ${esc(at)}</span>` : '';
    const box = rec ? `<input type="checkbox" data-rec-done="${esc(it.id)}" ${it.can_check ? '' : 'disabled title="Kann erst am Tag abgehakt werden"'} aria-label="Routine erledigt: ${esc(it.title)}">`
      : `<input type="checkbox" data-done="${esc(it.id)}" aria-label="Erledigt: ${esc(it.title)}">`;
    add(at || '99:99', `<div class="item todo-row${at ? ' planned' : ''}"><span class="check">${box}</span>
      <button type="button" class="row-edit grow" ${rec ? `data-edit-rec="${esc(it.id)}"` : `data-edit-todo="${esc(it.id)}"`} aria-label="Bearbeiten: ${esc(it.title)}"><span class="t" style="display:block">${!rec && it.priority && it.priority !== 2 ? prioBadge(it.priority) + ' ' : ''}${esc(it.title)}</span>${meta}</button></div>`);
  }
  const rows = ent.sort((a, b) => a.key.localeCompare(b.key) || a.i - b.i).map((e) => e.html);
  if (!rows.length) rows.push(`<div class="item"><span class="s">${n < 0 ? 'An diesem Tag wurde nichts abgehakt.' : 'Für diesen Tag steht nichts an.'}</span></div>`);
  return h + rows.join('') + '</section>';
}

function renderToday() {
  const d = S.today; if (!d) return;
  const box = $('#today'); let html = '';
  // Auf großen Bildschirmen zwei Spalten: links der Tag und die Aufgaben, rechts Termine, Listen und Erledigtes (auf dem Handy untereinander)
  const parts = []; const put = (col) => { if (html) parts.push({ col, html }); html = ''; };
  if (d.warnings?.length) html += `<section class="warn" role="alert">${ICON.alert}<div><h2>Unwetterwarnung</h2>${d.warnings.map((w) => `<p>${esc(w)}</p>`).join('')}</div></section>`;
  put('main');
  html += dayCardHtml(); put('main');
  if (d.events === null) {
    html += '<section class="section"><h2>Kommende Termine</h2><div class="item"><span class="s">Google Kalender ist noch nicht verbunden.</span></div></section>';
  } else if (d.events?.some((e) => e.date > d.date)) {
    // Datum links (nur beim ersten Termin eines Tages), rechts Titel und Uhrzeit
    const dd = (D) => new Date(`${D}T12:00:00`);
    const top = (D) => (dayDiff(d.date, D) === 1 ? tr('Morgen') : dd(D).toLocaleDateString(locale(), { weekday: 'short' }).replace('.', ''));
    let prev = null;
    html += '<section class="section" aria-label="Kommende Termine"><h2>Kommende Termine</h2>' + d.events.filter((e) => e.date > d.date).slice(0, 12).map((e) => {
      const first = e.date !== prev; prev = e.date;
      return `<div class="item${first ? ' day-first' : ' day-cont'}"><span class="date-col"${first ? ` aria-label="${esc(longDay(e.date))}"` : ' aria-hidden="true"'}>${first ? `<span class="wd">${esc(top(e.date))}</span><span class="dm">${esc(dd(e.date).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' }))}</span>` : ''}</span>
        <div class="grow"><p class="t">${esc(e.title)}</p><p class="s">${e.all_day ? 'ganztägig' : `${esc(e.start)}–${esc(e.end)}`}</p></div></div>`;
    }).join('') + '</section>';
  }
  put('side');
  const dated = d.todos.filter((t) => t.due);
  const relevant = dated.filter((t) => t.overdue || t.today || dayDiff(d.date, t.due) <= 7);
  const later = dated.filter((t) => !relevant.includes(t));
  const undated = d.todos.filter((t) => !t.due);
  const todoRow = (t) => `<div class="item todo-row"><span class="check"><input type="checkbox" data-done="${esc(t.id)}" aria-label="Erledigt: ${esc(t.title)}"></span>
      <button type="button" class="row-edit grow" data-edit-todo="${esc(t.id)}" aria-label="Bearbeiten: ${esc(t.title)}"><span class="t" style="display:block">${t.priority && t.priority !== 2 ? prioBadge(t.priority) + ' ' : ''}${esc(t.title)}</span>${t.due ? todoMeta(t, d.date) : ''}</button></div>`;
  const recMeta = (r) => {
    const n = r.days;
    const when = n < 0 ? `Überfällig seit ${n === -1 ? 'gestern' : `${-n} Tagen`}` : n === 0 ? 'Heute fällig' : n === 1 ? 'Morgen fällig' : `Fällig ${esc(shortDate(r.next_due))}`;
    return `<span class="s rec-meta${n < 0 ? ' overdue' : ''}">${ICON.repeat}Routine · ${when}</span>`;
  };
  const recRow = (r) => `<div class="item todo-row"><span class="check"><input type="checkbox" data-rec-done="${esc(r.id)}" aria-label="Routine erledigt: ${esc(r.title)}"></span>
      <button type="button" class="row-edit grow" data-edit-rec="${esc(r.id)}" aria-label="Routine bearbeiten: ${esc(r.title)}"><span class="t" style="display:block">${esc(r.title)}</span>${recMeta(r)}</button></div>`;
  // Aufgaben und fällige Routinen gemeinsam, nach Fälligkeit (überfällig zuerst); innerhalb eines Tages bleibt die Prioritäts-Reihenfolge
  const merged = [
    ...relevant.map((t) => ({ days: dayDiff(d.date, t.due), html: todoRow(t) })),
    ...d.recurring.map((r) => ({ days: r.days, html: recRow(r) })),
  ].sort((x, y) => x.days - y.days);
  html += '<section class="section" aria-label="Aufgaben der nächsten 7 Tage"><h2>Aufgaben · nächste 7 Tage</h2>' + (merged.length ? merged.map((x) => x.html).join('')
    : '<div class="item"><span class="s">Nichts fällig. Genieß den Tag!</span></div>') + '</section>';
  put('main');
  if (later.length) {
    html += `<details class="section done-list" data-fold="later" ${S.fold?.later ? 'open' : ''}><summary><span>Später (${later.length})</span><svg class="chev" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>${later.map(todoRow).join('')}</details>`;
  }
  if (undated.length) {
    html += `<details class="section done-list" data-fold="nodate" ${(S.fold?.nodate ?? true) ? 'open' : ''}><summary><span>Ohne Datum (${undated.length})</span><svg class="chev" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>${undated.map(todoRow).join('')}</details>`;
  }
  if (d.all_recurring?.length) {
    const U = { days: ['Tag', 'Tage'], weeks: ['Woche', 'Wochen'], months: ['Monat', 'Monate'], years: ['Jahr', 'Jahre'] };
    html += `<details class="section done-list" data-fold="routines" ${S.fold?.routines ? 'open' : ''}><summary><span>Alle Routinen (${d.all_recurring.length})</span><svg class="chev" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>`
      + d.all_recurring.map((r) => `<div class="item"><button type="button" class="row-edit grow" data-edit-rec="${esc(r.id)}" aria-label="Bearbeiten: ${esc(r.title)}"><span class="t" style="display:block">${esc(r.title)}</span>
        <span class="s">${r.every === 1 ? `jede${r.unit === 'weeks' ? ' Woche' : r.unit === 'days' ? 'n Tag' : r.unit === 'months' ? 'n Monat' : 's Jahr'}` : `alle ${r.every} ${U[r.unit]?.[1] || r.unit}`} · nächstes Mal ${esc(shortDate(r.next_due))}</span></button></div>`).join('') + '</details>';
  }
  if (d.done?.length) {
    html += `<details class="section done-list" ${S.doneOpen ? 'open' : ''}><summary><span>Erledigt (${d.done.length})</span>
      <svg class="chev" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>`
      + d.done.map((t) => `<div class="item done"><span class="check"><input type="checkbox" checked data-reopen="${esc(t.id)}" aria-label="Wieder öffnen: ${esc(t.title)}"></span>
        <span class="grow"><span class="t" style="display:block">${esc(t.title)}</span><span class="s">${t.done_at ? `Erledigt ${esc(shortDate(t.done_at))}` : 'Erledigt'}</span></span></div>`).join('')
      + '<div class="item clear-row"><button type="button" class="btn text small" data-clear-done>Liste leeren</button></div></details>';
  }
  if (d.reminders.length) {
    html += `<section class="note" aria-label="Nicht vergessen">${ICON.gift}<div><h2>Nicht vergessen</h2>${d.reminders.map((r) => `<p>${esc(r)}</p>`).join('')}</div></section>`;
  }
  put('side');
  const col = (c) => parts.filter((x) => x.col === c).map((x) => x.html).join('');
  box.innerHTML = `<div class="tcols"><div class="tcol">${col('main')}</div><div class="tcol">${col('side')}</div></div>`;
}

async function loadToday() {
  $('#today-date').textContent = 'Alles auf einen Blick';
  try {
    S.today = await api('/api/today');
    S.evCache = {};
    if (S.today.events === null) S.calOff = true;
    else if (!S.today.events_error) { S.calOff = false; for (let i = 0; i < 8; i++) { const day = addDaysISO(S.today.date, i); S.evCache[day] = S.today.events.filter((e) => e.date === day); } }
    if (!S.day || S.dayAnchor !== S.today.date) { S.day = S.today.date; S.dayAnchor = S.today.date; }
    renderToday();
    await loadDay();
  } catch (e) { toast(e.message); }
}
let dayReq = 0;
async function loadDay() {
  if (!S.today) return;
  const D = S.day || S.today.date; const my = ++dayReq;
  const needEv = !S.calOff && S.evCache?.[D] === undefined;
  try {
    const j = await api(`/api/day?date=${D}&events=${needEv ? 1 : 0}`);
    if (my !== dayReq) return;
    if (j.events !== undefined) { if (j.events === null) S.calOff = true; else (S.evCache ||= {})[D] = j.events; }
    S.dayData = j; renderToday();
  } catch (e) { toast(e.message); }
}

$('#today').addEventListener('toggle', (e) => {
  if (!e.target.classList?.contains('done-list')) return;
  if (e.target.dataset.fold) (S.fold ||= {})[e.target.dataset.fold] = e.target.open; else S.doneOpen = e.target.open;
}, true);
$('#today').addEventListener('change', async (e) => {
  const rid = e.target.dataset.reopen;
  if (rid) {
    e.target.disabled = true;
    try { S.today = { ...(await api('/api/todo/reopen', { id: rid })), events: S.today.events }; toast('Wieder offen'); loadDay(); }
    catch (err) { toast(err.message); e.target.checked = true; e.target.disabled = false; }
    return;
  }
  const undoneId = e.target.dataset.recUndone;
  if (undoneId) {
    e.target.disabled = true;
    try { S.today = { ...(await api('/api/recurring/undone', { id: undoneId, date: e.target.dataset.date })), events: S.today.events }; toast('Wieder offen'); loadDay(); }
    catch (err) { toast(err.message); e.target.checked = true; e.target.disabled = false; }
    return;
  }
  const recId = e.target.dataset.recDone;
  if (recId) {
    e.target.disabled = true;
    try { S.today = { ...(await api('/api/recurring/done', { id: recId })), events: S.today.events }; toast('Abgehakt, nächster Termin ist eingeplant.', { label: 'Rückgängig', run: undo }); loadDay(); }
    catch (err) { toast(err.message); e.target.checked = false; e.target.disabled = false; }
    return;
  }
  const id = e.target.dataset.done; if (!id) return;
  e.target.disabled = true;
  try { S.today = { ...(await api('/api/todo/done', { id })), events: S.today.events }; toast('Erledigt. Stark!', { label: 'Rückgängig', run: undo }); loadDay(); }
  catch (err) { toast(err.message); e.target.checked = false; e.target.disabled = false; }
});
const editDlg = () => $('#edit-dialog');
function openEdit(kind, id) {
  const d = S.today; const f = $('#edit-form');
  f.dataset.kind = kind; f.dataset.id = id;
  $('#edit-todo-fields').hidden = kind !== 'todo'; $('#edit-rec-fields').hidden = kind !== 'rec';
  if (kind === 'todo') {
    const t = d.todos.find((x) => x.id === id) || S.dayData?.items.find((x) => x.kind === 'todo' && x.id === id); if (!t) return;
    $('#edit-title').textContent = 'Aufgabe bearbeiten';
    $('#e-name').value = t.title; $('#e-due').value = t.due || ''; $('#e-time').value = t.time || '';
  } else {
    const r = d.all_recurring.find((x) => x.id === id); if (!r) return;
    $('#edit-title').textContent = 'Routine bearbeiten';
    $('#e-name').value = r.title; $('#e-every').value = r.every; $('#e-unit').value = r.unit; $('#e-next').value = r.next_due;
  }
  editDlg().showModal(); $('#e-name').focus();
}
$('#edit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target; const title = $('#e-name').value.trim();
  if (!title) { toast('Bitte einen Text eingeben'); return; }
  try {
    const body = f.dataset.kind === 'todo'
      ? { id: f.dataset.id, title, due: $('#e-due').value, time: $('#e-time').value }
      : { id: f.dataset.id, title, every: Number($('#e-every').value), unit: $('#e-unit').value, next_due: $('#e-next').value };
    if (f.dataset.kind === 'todo' && body.time && !body.due) body.due = S.today.date;
    S.today = { ...(await api(f.dataset.kind === 'todo' ? '/api/todo/update' : '/api/recurring/update', body)), events: S.today.events };
    editDlg().close(); loadDay(); toast('Gespeichert');
  } catch (err) { toast(err.message); }
});
$('#edit-delete').addEventListener('click', async () => {
  const f = $('#edit-form');
  if (!confirm(tr(f.dataset.kind === 'todo' ? 'Diese Aufgabe löschen?' : 'Diese Routine löschen?'))) return;
  try {
    S.today = { ...(await api(f.dataset.kind === 'todo' ? '/api/todo/delete' : '/api/recurring/delete', { id: f.dataset.id })), events: S.today.events };
    editDlg().close(); loadDay(); toast('Gelöscht');
  } catch (err) { toast(err.message); }
});
$('#edit-cancel').addEventListener('click', () => editDlg().close());
$('#edit-clear-due').addEventListener('click', () => { $('#e-due').value = ''; $('#e-time').value = ''; });

$('#today').addEventListener('click', async (e) => {
  const st = e.target.closest('[data-day-step]');
  if (st) { S.day = addDaysISO(S.day || S.today.date, Number(st.dataset.dayStep)); S.dayData = null; renderToday(); loadDay(); return; }
  if (e.target.closest('[data-day-today]')) { if (S.day !== S.today.date) { S.day = S.today.date; S.dayData = null; renderToday(); loadDay(); } return; }
  const et = e.target.closest('[data-edit-todo]'); if (et) { openEdit('todo', et.dataset.editTodo); return; }
  const er = e.target.closest('[data-edit-rec]'); if (er) { openEdit('rec', er.dataset.editRec); return; }
  const c = e.target.closest('[data-clear-done]'); if (!c) return;
  c.disabled = true;
  try {
    const j = await api('/api/todo/clear-done', {});
    S.today = { ...j, events: S.today.events }; loadDay();
    toast(`${j.cleared} erledigte Aufgabe${j.cleared === 1 ? '' : 'n'} entfernt`, { label: 'Rückgängig', run: undo });
  } catch (err) { toast(err.message); c.disabled = false; }
});

const dlg = $('#add-dialog');
// „Neu“: Menü mit Aufgabe, Termin, Routine, Ziel; ein Dialog, dessen Felder je nach Art wechseln
const NEW_KIND = {
  task: { title: 'Neue Aufgabe', label: 'Was ist zu tun?' },
  event: { title: 'Neuer Termin', label: 'Titel' },
  routine: { title: 'Neue Routine', label: 'Was wiederholt sich?' },
  goal: { title: 'Neues Ziel oder Hobby', label: 'Name' },
};
const menu = $('#new-menu'); let menuBtn = null;
function closeMenu() { menu.hidden = true; menuBtn?.setAttribute('aria-expanded', 'false'); menuBtn = null; }
function openMenu(btn) {
  if (menuBtn === btn) { closeMenu(); return; }
  closeMenu(); menuBtn = btn; btn.setAttribute('aria-expanded', 'true'); menu.hidden = false;
  const r = btn.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight;
  menu.style.left = `${Math.max(8, Math.min(innerWidth - mw - 8, btn.classList.contains('fab-ext') ? r.right - mw : r.left))}px`;
  menu.style.top = `${Math.max(8, r.top - mh - 8)}px`;
  menu.querySelector('button').focus();
}
document.addEventListener('click', (e) => { if (!menu.hidden && !e.target.closest('#new-menu,[data-action="new-menu"]')) closeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { const b = menuBtn; closeMenu(); b?.focus(); } });
menu.addEventListener('click', (e) => { const b = e.target.closest('[data-new]'); if (b) { closeMenu(); openNew(b.dataset.new); } });
let newKind = 'task';
function openNew(kind) {
  newKind = kind; $('#add-form').reset();
  $('#add-title').textContent = tr(NEW_KIND[kind].title); $('#add-name-l').textContent = tr(NEW_KIND[kind].label);
  for (const f of $$('#add-form [data-for]')) f.hidden = f.dataset.for !== kind;
  const today = S.today?.date || new Date().toLocaleDateString('sv-SE');
  $('#ev-date').value = S.day || today; $('#rec-first').value = today;
  dlg.showModal(); $('#add-name').focus();
}
$('#add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = $('#add-name').value.trim(); if (!title) return;
  try {
    if (newKind === 'task') { S.today = { ...(await api('/api/todo/add', { title, due: $('#add-due').value, time: $('#add-time').value })), events: S.today?.events }; toast('Aufgabe gespeichert'); }
    else if (newKind === 'routine') { S.today = { ...(await api('/api/recurring/add', { title, every: $('#rec-every').value, unit: $('#rec-unit').value, next_due: $('#rec-first').value })), events: S.today?.events }; toast('Routine gespeichert'); }
    else if (newKind === 'event') { await api('/api/event/add', { title, date: $('#ev-date').value, start: $('#ev-start').value, end: $('#ev-end').value, location: $('#ev-loc').value }); toast('Termin gespeichert'); }
    else { await api('/api/entity', { kind: $('#add-kind').value, name: title, details: $('#goal-det').value }); toast('Gespeichert'); if (S.tab === 'profile') loadProfile(); }
    dlg.close();
    if (S.tab === 'today' || (WIDE.matches && S.tab === 'chat')) loadToday();
  } catch (err) { toast(err.message); }
});

// ---------- Über dich ----------
const usd = (v) => (v > 0 && v < 0.01 ? '< 0,01 $' : v.toLocaleString(locale(), { style: 'currency', currency: 'USD' }));
const modelLabel = (ai, id) => Object.values(ai?.options || {}).flat().find(([m]) => m === id)?.[1] || id;
function aiSection(ai) {
  if (!ai) return '';
  if (ai.shared) { const s = ai.shared; return `<section class="section" aria-label="KI"><h2>KI</h2>
    <div class="item"><span class="grow"><span class="t" style="display:block">${s.by ? `${tr('Du nutzt den KI-Zugang von')} <span data-no-i18n>${esc(s.by)}</span>` : tr('Du nutzt einen geteilten KI-Zugang')}</span>
      <span class="s">${tr('Heute')}: ${s.msgs} ${tr('von')} ${s.daily_msgs} ${tr('Nachrichten')}</span></span></div>
    <div class="quota"><span style="width:${Math.min(100, Math.round(Math.max(s.msgs / s.daily_msgs, s.day_usd / s.daily_usd) * 100))}%"></span></div>
  </section>`; }
  const p = S.aiView || ai.provider;
  const keyNote = ai.key_in_env[p] ? 'Schlüssel ist in der .env hinterlegt' : ai.has_key[p] ? 'Schlüssel ist gespeichert' : 'Noch kein Schlüssel';
  return `<section class="section" aria-label="KI"><h2>KI</h2>
    <div class="segmented" role="radiogroup" aria-label="Aktiver Anbieter">
      ${Object.entries(ai.providers).map(([k, l]) => `<label><input type="radio" name="ai-provider" value="${k}" ${ai.provider === k ? 'checked' : ''}>${l}${ai.provider === k ? ' (aktiv)' : ''}</label>`).join('')}
    </div>
    <div class="item"><span class="grow"><span class="t" style="display:block">Einstellungen für</span></span>
      <select id="ai-view" aria-label="Anbieter bearbeiten">${Object.entries(ai.providers).map(([k, l]) => `<option value="${k}" ${p === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${ai.roles.map(([role, label]) => `<div class="item"><label class="grow t" for="m-${role}">${esc(label)}</label>
      <select id="m-${role}" data-ai-role="${role}" data-ai-provider="${p}">${ai.options[p].map(([id, l]) => `<option value="${id}" ${ai.models[p][role] === id ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`).join('')}
    <form class="item add-place" id="ai-key-form" data-provider="${p}">
      <label for="ai-key" class="sr">API-Schlüssel für ${esc(ai.providers[p])}</label>
      <input id="ai-key" type="password" autocomplete="off" placeholder="${ai.key_in_env[p] ? 'In .env hinterlegt' : `API-Schlüssel ${esc(ai.providers[p])}`}" ${ai.key_in_env[p] ? 'disabled' : ''}>
      <button class="btn tonal small" type="submit" ${ai.key_in_env[p] ? 'disabled' : ''}>Speichern</button>
    </form>
    <div class="item"><span class="grow s">${ai.key_in_env[p] || ai.has_key[p] ? keyNote : `${keyNote}. ${p === 'deepseek' ? 'Schlüssel von platform.deepseek.com.' : 'Schlüssel von console.anthropic.com.'}`}</span>
      ${ai.has_key[p] && !ai.key_in_env[p] ? `<button class="btn text small" data-ai-key-del="${p}">Entfernen</button>` : ''}</div>
  </section>`;
}
function renderProfile() {
  const p = S.profile; if (!p) return;
  applyMeta(p);
  const avBtn = (who) => `<button type="button" class="av-btn" data-photo-menu="${who}" aria-label="${who === 'user' ? 'Dein Profilbild' : 'Bild deiner Assistenz'} – ansehen oder ändern">${avatarHtml(who, 56)}<span class="av-edit" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></span></button>`;
  let html = `<section class="section" aria-label="Profilbilder und Namen"><h2>Du &amp; ${bot().die}</h2>
    <div class="ident">${avBtn('user')}<div class="grow"><label for="name-user">Dein Name</label>
      <input type="text" id="name-user" maxlength="40" value="${esc(p.name || '')}" autocomplete="given-name">
      <div class="segmented mini three" role="radiogroup" aria-label="Du identifizierst dich als">
        ${[['f', 'Weiblich'], ['m', 'Männlich'], ['d', 'Divers']].map(([k, l]) => `<label><input type="radio" name="user_gender" value="${k}" ${p.user_gender === k ? 'checked' : ''}>${l}</label>`).join('')}
      </div></div></div>
    <div class="ident">${avBtn('assistant')}<div class="grow"><label for="name-bot">${bot().name}</label>
      <input type="text" id="name-bot" maxlength="40" value="${esc(p.assistant_name || '')}" placeholder="${bot().give}">
      <div class="segmented mini three" role="radiogroup" aria-label="Deine Assistenz ist">
        ${[['f', 'Weiblich'], ['m', 'Männlich'], ['d', 'Divers']].map(([k, l]) => `<label><input type="radio" name="gender" value="${k}" ${(p.assistant_gender || 'f') === k ? 'checked' : ''}>${l}</label>`).join('')}
      </div></div></div>
  </section>
  <section class="section"><h2>Sprache</h2>
    <div class="item"><label for="lang-select" class="grow"><span class="t" style="display:block">Sprache</span></label>
      <select id="lang-select" name="language" data-no-i18n>${UI_LANGUAGES.map(([k, l]) => `<option value="${k}" ${(p.language || 'en') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  </section>
  <section class="section"><h2 id="h-theme">Erscheinungsbild</h2>
    <div class="segmented three" role="radiogroup" aria-labelledby="h-theme">
      ${[['light', 'Hell'], ['dark', 'Dunkel'], ['system', 'Wie Gerät']].map(([k, l]) => `<label><input type="radio" name="theme" value="${k}" ${(window.meintagTheme?.get() || 'system') === k ? 'checked' : ''}>${l}</label>`).join('')}
    </div>
  </section>
  <section class="section" aria-label="Morgenbrief"><h2>Morgenbrief</h2>
    <label class="item"><span class="grow t">Uhrzeit</span><input type="time" id="brief-time" value="${esc(p.brief_time || '07:30')}"></label>
    <label class="item"><span class="grow t">Benachrichtigung auf diesem Gerät</span><input type="checkbox" role="switch" class="switch" id="push-switch" ${S.pushOn ? 'checked' : ''}></label>
  </section>
  <section class="section" aria-label="Begleitung"><h2>Begleitung</h2>
    <label class="item"><span class="grow"><span class="t" style="display:block">Hinweis bei fälligen Aufgaben</span></span>
      <input type="checkbox" role="switch" class="switch" data-set="due_notify_enabled" ${p.companion?.due_notify_enabled ? 'checked' : ''}></label>
    <label class="item"><span class="grow t">Sammel-Hinweis um</span><input type="time" data-set="due_notify_time" value="${esc(p.companion?.due_notify_time || '09:00')}"></label>
    <label class="item"><span class="grow"><span class="t" style="display:block">Abend-Check-in</span></span>
      <input type="checkbox" role="switch" class="switch" data-set="checkin_enabled" ${p.companion?.checkin_enabled ? 'checked' : ''}></label>
    <label class="item"><span class="grow t">Uhrzeit Check-in</span><input type="time" data-set="checkin_time" value="${esc(p.companion?.checkin_time || '20:30')}"></label>
    <label class="item"><span class="grow"><span class="t" style="display:block">Wochenplanung</span></span>
      <input type="checkbox" role="switch" class="switch" data-set="weekly_enabled" ${p.companion?.weekly_enabled ? 'checked' : ''}></label>
    <div class="item"><label for="weekly-day" class="grow t">Tag und Uhrzeit</label>
      <select id="weekly-day" data-set="weekly_day">${['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'].map((w, i) => `<option value="${i}" ${(p.companion?.weekly_day ?? 0) === i ? 'selected' : ''}>${w}</option>`).join('')}</select>
      <input type="time" aria-label="Uhrzeit Wochenplanung" data-set="weekly_time" value="${esc(p.companion?.weekly_time || '18:00')}"></div>
  </section>
  <section class="section" aria-label="Unwetter und Feiertage"><h2>Unwetter &amp; Feiertage</h2>
    <label class="item"><span class="grow"><span class="t" style="display:block">Unwetterwarnungen</span><span class="s">${p.safety?.warning_areas?.length ? `Offizielle Warnungen als Push · ${esc(p.safety.warning_areas.join(', '))}` : 'Für deine Orte gibt es keinen Warndienst'}</span></span>
      <input type="checkbox" role="switch" class="switch" data-set="warnings_enabled" ${p.safety?.warnings_enabled ? 'checked' : ''}></label>
    <label class="item"><span class="grow"><span class="t" style="display:block">Feiertage automatisch</span><span class="s">${p.safety?.holiday_label ? `Nach deinem Ort: ${esc(p.safety.holiday_cc ? `${regionName(p.safety.holiday_cc)} (landesweite Feiertage)` : p.safety.holiday_label)}` : 'Für deinen Ort kenne ich keine Feiertage'}</span></span>
      <input type="checkbox" role="switch" class="switch" data-set="holidays_auto" ${p.safety?.holidays_auto ? 'checked' : ''}></label>
  </section>
  <section class="section" aria-label="Nachrichten im Brief"><h2>Nachrichten im Brief</h2>
    ${(p.news_feeds || []).map((f) => `<div class="item tight"><span class="grow"><span class="t" style="display:block">${esc(f.label)}</span><span class="s">${f.custom ? esc(f.url.replace(/^https?:\/\//, '').slice(0, 48)) : esc(f.name)}</span></span>
      <button class="icon-btn" data-news-off="${esc(f.id)}" data-custom="${f.custom ? 1 : ''}" aria-label="Entfernen: ${esc(f.name)}">${ICON.x}</button></div>`).join('') || '<div class="item"><span class="s">Keine Nachrichten im Brief</span></div>'}
    ${(() => { const on = new Set((p.news_feeds || []).map((f) => f.id)); const rest = (p.news_catalog || []).filter((f) => !on.has(f.id));
      return rest.length ? `<form class="item add-place" id="news-add-form"><label for="news-pick" class="sr">Weitere Quelle aus der Liste</label>
      <select id="news-pick" aria-label="Weitere Quelle aus der Liste"><option value="">Weitere Quelle aus der Liste …</option>${rest.map((f) => `<option value="${esc(f.id)}">${esc(f.label)} – ${esc(f.name)}</option>`).join('')}</select>
      <button class="btn tonal small">Hinzufügen</button></form>` : ''; })()}
    <form class="item add-place" id="news-custom-form"><label for="news-url" class="sr">Eigener RSS-Feed</label>
      <input id="news-url" type="url" inputmode="url" placeholder="Eigener RSS-Feed (Adresse)" autocomplete="off">
      <input id="news-name" type="text" maxlength="40" placeholder="Name (optional)" aria-label="Name (optional)">
      <button class="btn tonal small">Hinzufügen</button></form>
    ${p.news_status?.errors?.length ? `<div class="item"><span class="s">Letzter Abruf ${esc(dayLabel(p.news_status.at))}: ${esc(Object.entries(p.news_status.counts).map(([k, v]) => `${k} ${v}`).join(' · ') || '–')}${p.news_status.errors?.length ? `<br>Probleme: ${esc(p.news_status.errors.join('; '))}` : ''}</span></div>` : ''}
  </section>
  <section class="section" aria-label="Wetter-Orte"><h2>Wetter-Orte</h2>
    ${S.editLocation ? `<form class="item add-place" id="location-form">
      <label for="location-name" class="sr">Wo bist du?</label>
      <input id="location-name" type="text" placeholder="Ort, z. B. Hamburg" value="${esc((p.location || '').split(',')[0])}" autocomplete="off">
      <button type="button" class="btn text small" data-location-cancel>Abbrechen</button>
      <button class="btn tonal small">Speichern</button></form>`
    : `<div class="item"><span class="grow"><span class="t" style="display:block">${esc(p.location || 'Noch kein Ort')}</span></span>
      <button type="button" class="btn text small" data-location-edit>Ändern</button></div>`}
    ${(p.weather_places || []).map((w) => `<div class="item tight"><span class="grow"><span class="t" style="display:block" data-no-i18n>${esc(w.display || w.name)}</span>${w.label ? `<span class="s">${esc(w.label)}</span>` : ''}</span>
      <button class="icon-btn" data-place-del="${esc(w.name)}" aria-label="Entfernen: ${esc(w.name)}">${ICON.x}</button></div>`).join('')}
    <form class="item add-place" id="place-form">
      <label for="place-name" class="sr">Weiterer Ort</label>
      <input id="place-name" type="text" placeholder="Weiterer Ort, z. B. Arbeitsort" autocomplete="off">
      <label for="place-label" class="sr">Wofür</label>
      <input id="place-label" type="text" placeholder="Wofür, z. B. Schule" autocomplete="off">
      <button class="btn tonal small" type="submit">Hinzufügen</button>
    </form>
  </section>`;
  html += `<details class="section done-list learned" ${S.learnedOpen ? 'open' : ''}><summary><span>Das habe ich gelernt (${p.memory.length})</span>
      <svg class="chev" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>`
    + (p.memory.length ? p.memory.map((m) => `
    <div class="item tight"><p class="grow t">${esc(m.text)}</p>
      <button class="icon-btn" data-forget="${esc(m.id)}" aria-label="Vergessen: ${esc(m.text)}">${ICON.x}</button></div>`).join('')
    : '<div class="item"><span class="s">Noch nichts gespeichert.</span></div>') + '</details>';
  {
    const KIND = { ziel: 'Ziel', routine: 'Routine', hobby: 'Hobby' };
    const kindSel = (v, id) => `<select id="${id}" aria-label="Art">${Object.entries(KIND).map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    html += `<details class="section done-list goals" ${S.goalsOpen || S.editGoal ? 'open' : ''}><summary><span>Ziele, Routinen &amp; Hobbys (${p.goals.length})</span>
      <svg class="chev" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>`
      + p.goals.map((g) => S.editGoal === g.id ? `<form class="item add-place goal-form" data-goal-id="${esc(g.id)}">
          ${kindSel(g.kind, 'goal-kind')}<input id="goal-name" type="text" maxlength="100" value="${esc(g.name)}" aria-label="Name" required>
          <input id="goal-details" type="text" maxlength="500" value="${esc(g.details)}" placeholder="Details, z. B. 3× pro Woche morgens" aria-label="Details">
          <button type="button" class="btn text small" data-goal-cancel>Abbrechen</button><button class="btn tonal small">Speichern</button></form>`
        : `<div class="item tight"><button type="button" class="row-edit grow" data-goal-edit="${esc(g.id)}" aria-label="Bearbeiten: ${esc(g.name)}"><span class="t" style="display:block"><span class="kind-chip">${KIND[g.kind] || esc(g.kind)}</span> ${esc(g.name)}</span>${g.details || g.last_done ? `<span class="s">${[g.details && esc(g.details), g.last_done && `zuletzt gemacht ${esc(shortDate(g.last_done))}`].filter(Boolean).join(' · ')}</span>` : ''}</button>
          <button class="icon-btn" data-goal-del="${esc(g.id)}" aria-label="Entfernen: ${esc(g.name)}">${ICON.x}</button></div>`).join('')
      + `<form class="item add-place goal-form" data-goal-id="">${kindSel('ziel', 'goal-kind-new')}<input id="goal-name-new" type="text" maxlength="100" placeholder="Neu, z. B. Yoga" aria-label="Name">
          <input id="goal-details-new" type="text" maxlength="500" placeholder="Details (optional)" aria-label="Details"><button class="btn tonal small">Hinzufügen</button></form></details>`;
  }
  const g = p.google || {};
  const gBtn = p.calendar
    ? (g.via_env ? '<span class="ok">Verbunden</span>' : '<button class="btn outlined small" data-action="google-disconnect">Trennen</button>')
    : `<button class="btn filled small" data-action="${g.has_client ? 'google-connect' : 'google-setup'}">Verbinden</button>`;
  html += `<section class="section" aria-label="Verbunden"><h2>Verbunden</h2>
    <div class="item"><div class="grow"><p class="t">Google Kalender &amp; Aufgaben</p>
      <span class="s email">${p.calendar ? (g.email ? `Als ${esc(g.email)}` : 'Verbunden') + (p.tasks ? ` · ${tr('Listen')} „${esc(p.task_lists?.all || 'Alle Aufgaben')}“ ${tr('und')} „${esc(p.task_lists?.today || 'Heute')}“ ${tr('synchron')}` : '') : 'Nicht verbunden'}</span></div>${gBtn}</div>
    ${!p.calendar && g.has_client && !g.shared_app ? '<div class="item"><span class="grow s">Zugangsdaten sind gespeichert.</span><button class="btn text small" data-action="google-setup">Ändern</button></div>' : ''}
    ${calendarRows(p)}
    ${p.location ? `<div class="item"><span class="grow t">Wetter-Ort</span><span class="ok">${esc(p.location)}</span></div>` : ''}
  </section>
  ${aiSection(p.ai)}
  <section class="section" aria-label="Kosten"><h2>Kosten diesen Monat</h2>
    <div class="item"><span class="grow"><span class="t" style="display:block">ca. ${usd(p.usage?.usd ?? 0)} gesamt</span>
      <span class="s">${p.usage?.calls ?? 0} Anfragen</span></span></div>
    ${(p.usage?.rows || []).map((r) => `<div class="item"><span class="grow"><span class="t" style="display:block">${esc(r.provider)} · ${esc(modelLabel(p.ai, r.model))}</span><span class="s">${r.calls} Anfragen</span></span><span class="value">${r.usd === null ? 'Preis unbekannt' : usd(r.usd)}</span></div>`).join('')}
  </section>
  <section class="section" aria-label="Daten"><h2>Daten</h2>
    <div class="item"><label for="retention" class="grow"><span class="t" style="display:block">Chatverlauf behalten</span></label>
      <select id="retention">${[[7, '7 Tage'], [30, '30 Tage'], [365, '1 Jahr'], [0, 'Nie löschen']].map(([v, l]) => `<option value="${v}" ${(p.chat_retention_days ?? 30) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="item"><span class="grow t">Alles zurücksetzen</span>
      <button class="btn outlined small" data-action="reset">Alles löschen</button></div>
  </section>
  <section class="section" aria-label="Hilfe"><h2>Hilfe &amp; Support</h2>
    <div class="item"><span class="grow"><span class="t" style="display:block">Frage, Problem oder Idee?</span></span>
      <a class="btn tonal small" href="/support?lang=${getLang()}" target="_blank" rel="noopener">Support</a></div>
    <div class="item legal-links"><a href="/${getLang() === 'de' ? 'datenschutz' : 'privacy'}" target="_blank" rel="noopener">Datenschutz</a><a href="/terms${getLang() === 'de' ? '?lang=de' : ''}" target="_blank" rel="noopener">Nutzungsbedingungen</a><a href="/${getLang() === 'de' ? '?lang=de' : ''}" target="_blank" rel="noopener">Über Mein Tag</a></div>
  </section>
  ${accountSection(p.account)}
  <button class="btn text" data-action="logout">Abmelden</button>`;
  $('#profile').innerHTML = `<div class="pcols">${html}</div>`;
  if (p.account?.is_owner) loadAccounts();
}

// ---------- Weitere Kalender: iCloud/CalDAV und .ics-Abos ----------
function calendarRows(p) {
  const c = p.caldav || {};
  const cals = c.calendars || [];
  let h = `<div class="item"><div class="grow"><p class="t">${c.connected && !c.icloud ? 'CalDAV-Kalender' : 'Apple-Kalender (iCloud)'}</p>
      <span class="s">${c.connected ? `<span data-no-i18n>${esc(c.username)}</span> · ${cals.filter((x) => x.enabled).length}/${cals.length} ${tr('Kalender')}` : tr('Nicht verbunden')}</span></div>
      ${c.connected ? '<button class="btn outlined small" data-action="caldav-disconnect">Trennen</button>' : '<button class="btn filled small" data-action="caldav-open">Verbinden</button>'}</div>`;
  if (c.connected) h += cals.map((x) => `<label class="item cal-row"><input type="checkbox" data-cal-href="${esc(x.href)}" ${x.enabled ? 'checked' : ''}>
      <span class="cal-dot" style="background:${/^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : 'var(--primary)'}"></span>
      <span class="grow t" data-no-i18n>${esc(x.name)}</span>${x.writable ? '' : `<span class="s">${tr('nur lesen')}</span>`}</label>`).join('');
  // Wohin neue Termine kommen (nur wenn es eine Wahl gibt)
  const opts = [...(p.calendar ? [['google', 'Google Kalender']] : []), ...cals.filter((x) => x.enabled && x.writable).map((x) => [x.href, `${c.icloud ? 'iCloud' : 'CalDAV'}: ${x.name}`])];
  if (opts.length > 1) h += `<div class="item"><label for="cal-write" class="grow t">Neue Termine in</label>
      <select id="cal-write" data-no-i18n>${opts.map(([v, l]) => `<option value="${esc(v)}" ${p.calendar_write === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  // Abonnierte Kalender (.ics / webcal)
  h += `<div class="item"><div class="grow"><p class="t">Kalender-Abos (.ics)</p></div></div>`;
  h += (p.ics_feeds || []).map((f) => `<div class="item"><span class="grow"><span class="t" style="display:block" data-no-i18n>${esc(f.name)}</span><span class="s" data-no-i18n>${esc(f.host)}</span></span>
      <button class="icon-btn" data-ics-del="${esc(f.id)}" aria-label="${tr('Entfernen')}: ${esc(f.name)}">${ICON.x}</button></div>`).join('');
  h += `<form class="item add-place" id="ics-form"><label for="ics-url" class="sr">iCal-Adresse</label><input id="ics-url" type="url" placeholder="https://… oder webcal://…" required>
      <label for="ics-name" class="sr">Name</label><input id="ics-name" type="text" maxlength="40" placeholder="Name (optional)" style="max-width:9em"><button class="btn tonal small">Hinzufügen</button></form>`;
  return h;
}
function caldavKind() {
  const icloud = $('input[name=caldav-kind]:checked')?.value !== 'other';
  $('#caldav-help-icloud').innerHTML = CALDAV_HELP[getLang()] || CALDAV_HELP.de;
  $('#caldav-help-icloud').hidden = !icloud; $('#caldav-help-other').hidden = icloud; $('#caldav-url-f').hidden = icloud;
  $('#caldav-url').required = !icloud;
  $('#caldav-user-l').textContent = tr(icloud ? 'Apple-ID (E-Mail)' : 'Benutzername');
  $('#caldav-pass-l').textContent = tr(icloud ? 'App-spezifisches Passwort' : 'Passwort');
  $('#caldav-pass').placeholder = icloud ? 'xxxx-xxxx-xxxx-xxxx' : '';
}
$('#caldav-form').addEventListener('change', (e) => { if (e.target.name === 'caldav-kind') caldavKind(); });
$('#caldav-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const icloud = $('input[name=caldav-kind]:checked')?.value !== 'other';
  const btn = $('#caldav-submit'); btn.disabled = true; $('#caldav-error').textContent = '';
  try {
    const j = await api('/api/caldav/connect', { url: icloud ? '' : $('#caldav-url').value.trim(), username: $('#caldav-user').value.trim(), password: $('#caldav-pass').value, keep_spaces: !icloud });
    $('#caldav-dialog').close(); $('#caldav-pass').value = '';
    toast(`${tr('Kalender verbunden')}: ${j.calendars}`); loadProfile();
  } catch (err) { $('#caldav-error').textContent = err.message; }
  finally { btn.disabled = false; }
});
$('#profile').addEventListener('change', async (e) => {
  const cb = e.target.closest('[data-cal-href]');
  if (cb) { try { await api('/api/caldav/calendar', { href: cb.dataset.calHref, enabled: cb.checked }); loadProfile(); } catch (err) { toast(err.message); } return; }
  if (e.target.id === 'cal-write') { try { await api('/api/calendar/write', { target: e.target.value }); toast('Gespeichert'); } catch (err) { toast(err.message); loadProfile(); } }
});
$('#profile').addEventListener('submit', async (e) => {
  if (e.target.id !== 'ics-form') return;
  e.preventDefault();
  const btn = e.target.querySelector('button'); btn.disabled = true;
  try { const j = await api('/api/ics/add', { url: $('#ics-url').value.trim(), name: $('#ics-name').value.trim() }); toast(`${tr('Kalender-Abo hinzugefügt')} (${j.events} ${tr('Termine')})`); loadProfile(); }
  catch (err) { toast(err.message); }
  finally { btn.disabled = false; }
});
$('#profile').addEventListener('click', async (e) => {
  const del = e.target.closest('[data-ics-del]');
  if (del) { try { await api('/api/ics/delete', { id: del.dataset.icsDel }); loadProfile(); } catch (err) { toast(err.message); } }
});

// ---------- Konten (eingeladene Personen) ----------
const fmtDay = (ms) => (ms ? new Date(ms).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' }) : '–');
function accountSection(acc) {
  if (!acc) return '';
  if (!acc.is_owner) return `<section class="section" aria-label="Konto"><h2>Konto</h2>
    <div class="item"><span class="grow t">Benutzername</span><span class="value" data-no-i18n>${esc(acc.username || '')}</span></div>
    <form id="pw-form" autocomplete="on">
      <input type="text" autocomplete="username" value="${esc(acc.username || '')}" hidden>
      <div class="item add-place"><label for="pw-old" class="sr">Bisheriges Passwort</label><input id="pw-old" type="password" autocomplete="current-password" placeholder="Bisheriges Passwort" required></div>
      <div class="item add-place"><label for="pw-new" class="sr">Neues Passwort</label><input id="pw-new" type="password" autocomplete="new-password" placeholder="Neues Passwort (mind. 10 Zeichen)" minlength="10" required>
      <button class="btn tonal small" type="submit">Ändern</button></div>
    </form>
    <div class="item"><span class="grow s">Dieses Konto läuft auf dem Server einer anderen Person. Deinen API-Schlüssel und dein Google-Konto verwaltest du selbst unter „KI“ und „Verbunden“.</span></div>
  </section>`;
  return `<section class="section" aria-label="Konten"><h2>Konten</h2>
    <form class="item add-place" id="owner-user-form">
      <label for="owner-user" class="t" style="flex:none">Benutzername</label>
      <input id="owner-user" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" value="${esc(acc.username || '')}" placeholder="z. B. annika" style="flex:1;min-width:0">
      <button class="btn tonal small" type="submit">Speichern</button>
    </form>
    <div id="accounts-box"><div class="item"><span class="grow s">Lädt …</span></div></div>
    <form class="item add-place" id="invite-form">
      <label for="invite-note" class="sr">Für wen ist die Einladung?</label>
      <input id="invite-note" type="text" maxlength="60" placeholder="Für wen? (z. B. Lisa)">
      <button class="btn tonal small" type="submit">Einladen</button>
    </form>
    <div id="invite-result"></div>
    <div class="item"><span class="grow s">Nur wer einen Einladungslink hat, kann ein Konto anlegen. Jeder Link gilt einmal und 7 Tage. Jedes Konto hat getrennte Daten und nutzt einen eigenen API-Schlüssel oder, wenn du es einschaltest, deinen.</span></div>
  </section>`;
}
const usd2 = (n) => `$${Number(n || 0).toFixed(2)}`;
const opt = (vals, cur, fmt) => vals.map((v) => `<option value="${v}" ${Number(cur) === v ? 'selected' : ''}>${fmt(v)}</option>`).join('');
function sharedAiHtml(a, ownerHasKey) {
  const s = a.shared_ai || { enabled: false };
  if (a.disabled) return '';
  return `<div class="shared-ai" data-shared="${a.id}">
    <label class="shared-row"><span class="grow"><span class="t" style="display:block">Nutzt meinen KI-Schlüssel</span>${ownerHasKey ? '' : `<span class="s">${tr('Du hast selbst noch keinen Schlüssel gespeichert.')}</span>`}</span>
      <input type="checkbox" role="switch" class="switch" data-shared-on ${s.enabled ? 'checked' : ''} ${ownerHasKey || s.enabled ? '' : 'disabled'}></label>
    ${s.enabled ? `<div class="shared-limits">
      <label>${tr('Pro Tag')}<select data-shared-day>${opt([0.1, 0.25, 0.5, 1, 2, 5], s.daily_usd, usd2)}</select></label>
      <label>${tr('Pro Monat')}<select data-shared-month>${opt([1, 2, 5, 10, 20, 50], s.monthly_usd, usd2)}</select></label>
      <label>${tr('Nachrichten pro Tag')}<select data-shared-msgs>${opt([10, 20, 40, 80, 150], s.daily_msgs, (v) => v)}</select></label>
    </div>
    <p class="s shared-use">${tr('Verbraucht')}: ${tr('heute')} ${usd2(a.usage?.day_usd)} · ${tr('diesen Monat')} ${usd2(a.usage?.month_usd)} · ${a.usage?.msgs ?? 0} ${tr('Nachrichten heute')}</p>` : ''}
  </div>`;
}
function renderAccounts(d) {
  const box = $('#accounts-box'); if (!box) return;
  const accs = d.accounts.map((a) => `<div class="item acct"><span class="grow"><span class="t" style="display:block" data-no-i18n>${esc(a.name || a.username)} <span class="muted">@${esc(a.username)}</span></span>
      <span class="s">${a.disabled ? tr('Deaktiviert') : `${tr('Zuletzt angemeldet')}: ${fmtDay(a.last_login)}`}</span></span>
      <span class="acct-actions"><button class="btn text small" data-acc-disable="${a.id}" data-disabled="${a.disabled ? '0' : '1'}">${a.disabled ? 'Aktivieren' : 'Deaktivieren'}</button>
      <button class="btn text small" data-acc-reset="${a.id}">Passwort-Link</button>
      <button class="btn text small danger-text" data-acc-delete="${a.id}" data-acc-name="${esc(a.username)}">Löschen</button></span>
      ${sharedAiHtml(a, d.owner_has_key)}</div>`).join('');
  const invs = d.invites.map((i) => `<div class="item"><span class="grow"><span class="t" style="display:block">${i.kind === 'reset' ? `${tr('Passwort-Link')} · <span data-no-i18n>@${esc(i.username || '')}</span>` : `${tr('Einladung')}${i.note ? ` · <span data-no-i18n>${esc(i.note)}</span>` : ''}`}</span><span class="s">${tr('Gültig bis')} ${fmtDay(i.expires)}</span></span>
      <button class="btn text small" data-inv-delete="${i.id}">Zurückziehen</button></div>`).join('');
  box.innerHTML = accs + invs || '<div class="item"><span class="grow s">Noch keine weiteren Konten.</span></div>';
}
// Geteilter KI-Zugang: Schalter und Limits speichern sofort
document.addEventListener('change', async (e) => {
  const box = e.target.closest('[data-shared]'); if (!box) return;
  const v = (sel) => box.querySelector(sel)?.value;
  try {
    const j = await api('/api/accounts/shared-ai', { id: box.dataset.shared, enabled: box.querySelector('[data-shared-on]').checked, daily_usd: v('[data-shared-day]'), monthly_usd: v('[data-shared-month]'), daily_msgs: v('[data-shared-msgs]') });
    const d = await api('/api/accounts'); renderAccounts({ ...d, accounts: j.accounts }); toast('Gespeichert');
  } catch (err) { toast(err.message); }
});
async function loadAccounts() { try { renderAccounts(await api('/api/accounts')); } catch (e) { toast(e.message); } }
$('#profile').addEventListener('submit', async (e) => {
  if (e.target.id === 'invite-form') {
    e.preventDefault();
    try {
      const j = await api('/api/accounts/invite', { note: $('#invite-note').value.trim() });
      $('#invite-note').value = '';
      renderAccounts({ accounts: (await api('/api/accounts')).accounts, invites: j.invites });
      $('#invite-result').innerHTML = `<div class="item"><span class="grow"><span class="s" style="display:block">${tr('Schick diesen Link an die Person (gilt einmal, 7 Tage):')}</span><span class="invite-link" data-no-i18n>${esc(j.link)}</span></span>
        <button class="btn tonal small" data-copy-link="${esc(j.link)}">${navigator.share ? 'Teilen' : 'Kopieren'}</button></div>`;
    } catch (err) { toast(err.message); }
  }
  if (e.target.id === 'owner-user-form') {
    e.preventDefault();
    try { const j = await api('/api/accounts/owner-username', { username: $('#owner-user').value }); $('#owner-user').value = j.owner_username || ''; toast(j.owner_username ? `${tr('Benutzername gespeichert')}: ${j.owner_username}` : tr('Benutzername entfernt')); }
    catch (err) { toast(err.message); }
  }
  if (e.target.id === 'pw-form') {
    e.preventDefault();
    try { await api('/api/account/password', { old: $('#pw-old').value, new: $('#pw-new').value }); e.target.reset(); toast('Passwort geändert'); }
    catch (err) { toast(err.message); }
  }
});
$('#profile').addEventListener('click', async (e) => {
  const cp = e.target.closest('[data-copy-link]');
  if (cp) {
    const link = cp.dataset.copyLink;
    if (navigator.share) { navigator.share({ title: 'Mein Tag', text: tr('Deine Einladung zu Mein Tag'), url: link }).catch(() => {}); return; }
    navigator.clipboard?.writeText(link).then(() => toast('Link kopiert'), () => toast('Bitte von Hand kopieren'));
    return;
  }
  const rs = e.target.closest('[data-acc-reset]');
  if (rs) {
    try {
      const j = await api('/api/accounts/reset', { id: rs.dataset.accReset });
      renderAccounts({ accounts: (await api('/api/accounts')).accounts, invites: j.invites });
      $('#invite-result').innerHTML = `<div class="item"><span class="grow"><span class="s" style="display:block">${tr('Mit diesem Link legt die Person ein neues Passwort fest (gilt einmal, 48 Stunden):')}</span><span class="invite-link" data-no-i18n>${esc(j.link)}</span></span>
        <button class="btn tonal small" data-copy-link="${esc(j.link)}">${navigator.share ? 'Teilen' : 'Kopieren'}</button></div>`;
      $('#invite-result').scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch (err) { toast(err.message); }
    return;
  }
  const dis = e.target.closest('[data-acc-disable]');
  if (dis) { try { renderAccounts({ ...(await api('/api/accounts/disable', { id: dis.dataset.accDisable, disabled: dis.dataset.disabled === '1' })), invites: (await api('/api/accounts')).invites }); } catch (err) { toast(err.message); } return; }
  const del = e.target.closest('[data-acc-delete]');
  if (del) {
    if (!confirm(`${tr('Konto und alle Daten von')} @${del.dataset.accName} ${tr('endgültig löschen?')}`)) return;
    try { await api('/api/accounts/delete', { id: del.dataset.accDelete }); loadAccounts(); toast('Konto gelöscht'); } catch (err) { toast(err.message); }
    return;
  }
  const inv = e.target.closest('[data-inv-delete]');
  if (inv) { try { const j = await api('/api/accounts/invite/delete', { id: inv.dataset.invDelete }); renderAccounts({ accounts: (await api('/api/accounts')).accounts, invites: j.invites }); $('#invite-result').innerHTML = ''; } catch (err) { toast(err.message); } }
});

async function loadProfile() {
  try { S.profile = await api('/api/profile'); await checkPush(); renderProfile(); } catch (e) { toast(e.message); }
}

$('#profile').addEventListener('toggle', (e) => { if (e.target.classList?.contains('learned')) S.learnedOpen = e.target.open; if (e.target.classList?.contains('goals')) S.goalsOpen = e.target.open; }, true);
$('#profile').addEventListener('change', async (e) => {
  if (e.target.id === 'name-user' || e.target.id === 'name-bot') {
    const key = e.target.id === 'name-user' ? 'name' : 'assistant_name';
    try { applyMeta(await api('/api/profile', { [key]: e.target.value })); toast(key === 'name' ? 'Name gespeichert' : `Schön, ab jetzt heiße ich ${e.target.value.trim() || 'wieder Mein Tag'}!`); }
    catch (err) { toast(err.message); }
  }
  if (e.target.name === 'user_gender') {
    try { await api('/api/profile', { user_gender: e.target.value }); S.profile.user_gender = e.target.value; toast('Gespeichert'); }
    catch (err) { toast(err.message); }
  }
  if (e.target.name === 'gender') {
    try {
      const j = await api('/api/profile', { assistant_gender: e.target.value });
      S.botGender = j.assistant_gender; renderIdentity(); renderMessages(); toast(`Ab jetzt ${({ f: 'weiblich', m: 'männlich', d: 'divers' })[j.assistant_gender]}`);
      loadProfile();
    } catch (err) { toast(err.message); }
  }
  if (e.target.name === 'ai-provider') {
    try { await api('/api/ai', { provider: e.target.value }); S.aiView = e.target.value; toast(`Aktiv: ${e.target.value === 'deepseek' ? 'DeepSeek' : 'Claude'}`); }
    catch (err) { toast(err.message); }
    loadProfile(); return;
  }
  if (e.target.id === 'ai-view') { S.aiView = e.target.value; renderProfile(); return; }
  if (e.target.dataset.aiRole) {
    try { await api('/api/ai', { model: { provider: e.target.dataset.aiProvider, role: e.target.dataset.aiRole, model: e.target.value } }); toast('Modell gespeichert'); }
    catch (err) { toast(err.message); }
    return;
  }
  if (e.target.id === 'retention') {
    const v = Number(e.target.value);
    try { await api('/api/profile', { chat_retention_days: v }); toast(v ? `Chatverlauf wird ${v === 365 ? '1 Jahr' : `${v} Tage`} behalten` : 'Chatverlauf wird nie gelöscht'); loadChat().catch(() => {}); }
    catch (err) { toast(err.message); }
  }
  if (e.target.name === 'theme') {
    window.meintagTheme?.set(e.target.value);
    toast({ light: 'Erscheinungsbild: Hell', dark: 'Erscheinungsbild: Dunkel', system: 'Erscheinungsbild: wie Gerät' }[e.target.value]);
  }
  if (e.target.name === 'language') {
    try { const j = await api('/api/profile', { language: e.target.value }); S.profile.language = j.language; setLang(j.language, rerenderAll); toast({ de: 'Sprache: Deutsch', en: 'Language: English', es: 'Idioma: Español', fr: 'Langue : Français', it: 'Lingua: Italiano', pt: 'Idioma: Português' }[j.language]); }
    catch (err) { toast(err.message); }
  }
  if (e.target.dataset.set) {
    const k = e.target.dataset.set;
    const v = e.target.type === 'checkbox' ? e.target.checked : k === 'weekly_day' ? Number(e.target.value) : e.target.value;
    try { await api('/api/profile', { [k]: v }); toast('Gespeichert'); } catch (err) { toast(err.message); }
  }

  if (e.target.id === 'brief-time') {
    try { await api('/api/profile', { brief_time: e.target.value }); toast(`Morgenbrief kommt jetzt um ${e.target.value} Uhr`); } catch (err) { toast(err.message); }
  }
  if (e.target.id === 'push-switch') {
    if (e.target.checked) { if (!(await enablePush())) e.target.checked = false; } else await disablePush();
  }
});
let photoFor = null;
async function resizeImage(file, size = 640) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  c.getContext('2d').drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
  bmp.close?.();
  return c.toDataURL('image/jpeg', 0.85);
}
$('#file-input').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file || !photoFor) return;
  try {
    const image = await resizeImage(file);
    const j = await api(`/api/avatar/${photoFor}`, { image });
    S.avatars = j.avatars; renderIdentity(); renderProfile(); renderMessages(); toast('Foto gespeichert');
  } catch (err) { toast(`Foto ging nicht: ${err.message}`); }
});
function openPhotoMenu(who) {
  photoFor = who;
  const has = !!S.avatars[who];
  $('#photo-title').textContent = who === 'user' ? 'Dein Profilbild' : bot().pic;
  $('#photo-big').innerHTML = has ? `<img src="/api/avatar/${who}?v=${encodeURIComponent(S.avatars[who])}" alt="">` : (who === 'assistant' ? `<img src="${defaultBotPic()}" alt="">` : '<span class="photo-empty">Noch kein Bild</span>');
  $('#photo-change').textContent = has ? 'Foto ändern' : 'Foto hochladen';
  $('#photo-remove').hidden = !has;
  $('#photo-dialog').showModal();
}
$('#photo-change').addEventListener('click', () => { $('#photo-dialog').close(); $('#file-input').click(); });
$('#photo-close').addEventListener('click', () => $('#photo-dialog').close());
$('#photo-dialog').addEventListener('click', (e) => { if (e.target.id === 'photo-dialog') $('#photo-dialog').close(); });
$('#photo-remove').addEventListener('click', async () => {
  try { const j = await api(`/api/avatar/${photoFor}/delete`, {}); S.avatars = j.avatars; $('#photo-dialog').close(); renderIdentity(); renderProfile(); renderMessages(); toast('Foto entfernt'); }
  catch (err) { toast(err.message); }
});
$('#profile').addEventListener('click', async (e) => {
  const pm = e.target.closest('[data-photo-menu]'); if (pm) { openPhotoMenu(pm.dataset.photoMenu); return; }
  const ph = e.target.closest('[data-photo]');
  if (ph) { photoFor = ph.dataset.photo; $('#file-input').click(); return; }
  const kd = e.target.closest('[data-ai-key-del]');
  if (kd) {
    if (!confirm(tr('Schlüssel entfernen?'))) return;
    try { await api('/api/ai', { key: { provider: kd.dataset.aiKeyDel, value: '' } }); toast('Schlüssel entfernt'); loadProfile(); } catch (err) { toast(err.message); }
    return;
  }
  const ge = e.target.closest('[data-goal-edit]'); if (ge) { S.editGoal = ge.dataset.goalEdit; renderProfile(); $('#goal-name')?.focus(); return; }
  if (e.target.closest('[data-goal-cancel]')) { S.editGoal = null; renderProfile(); return; }
  const gd = e.target.closest('[data-goal-del]');
  if (gd) { try { await api('/api/entity/delete', { id: gd.dataset.goalDel }); toast('Entfernt'); loadProfile(); } catch (err) { toast(err.message); } return; }
  const no = e.target.closest('[data-news-off]');
  if (no) { try { await api(no.dataset.custom ? '/api/news/custom/delete' : '/api/news', no.dataset.custom ? { id: no.dataset.newsOff } : { disable: no.dataset.newsOff }); toast('Entfernt'); loadProfile(); } catch (err) { toast(err.message); } return; }
  if (e.target.closest('[data-location-edit]')) { S.editLocation = true; renderProfile(); $('#location-name')?.focus(); return; }
  if (e.target.closest('[data-location-cancel]')) { S.editLocation = false; renderProfile(); return; }
  const pd = e.target.closest('[data-place-del]');
  if (pd) {
    try { const j = await api('/api/weather/place', { location_name: pd.dataset.placeDel, remove: true }); loadProfile(); }
    catch (err) { toast(err.message); }
    return;
  }
  const del = e.target.closest('[data-photo-del]');
  if (del) {
    try { const j = await api(`/api/avatar/${del.dataset.photoDel}/delete`, {}); S.avatars = j.avatars; renderIdentity(); renderProfile(); renderMessages(); }
    catch (err) { toast(err.message); }
    return;
  }
  const b = e.target.closest('[data-forget]'); if (!b) return;
  try { await api('/api/memory/forget', { id: b.dataset.forget }); S.profile.memory = S.profile.memory.filter((m) => m.id !== b.dataset.forget); renderProfile(); toast('Vergessen'); }
  catch (err) { toast(err.message); }
});

$('#profile').addEventListener('submit', async (e) => {
  if (e.target.id === 'ai-key-form') {
    e.preventDefault();
    const v = $('#ai-key').value.trim(); if (!v) return;
    try { await api('/api/ai', { key: { provider: e.target.dataset.provider, value: v } }); toast('Schlüssel gespeichert'); loadProfile(); }
    catch (err) { toast(err.message); }
    return;
  }
  if (e.target.classList.contains('goal-form')) {
    e.preventDefault();
    const id = e.target.dataset.goalId, sfx = id ? '' : '-new';
    const name = $(`#goal-name${sfx}`).value.trim(); if (!name) return;
    try {
      await api('/api/entity', { id: id || undefined, kind: $(`#goal-kind${sfx}`).value, name, details: $(`#goal-details${sfx}`).value });
      S.editGoal = null; toast(id ? 'Gespeichert' : 'Hinzugefügt'); loadProfile();
    } catch (err) { toast(err.message); }
    return;
  }
  if (e.target.id === 'news-add-form') {
    e.preventDefault();
    const id = $('#news-pick').value; if (!id) return;
    try { await api('/api/news', { enable: id }); toast('Hinzugefügt'); loadProfile(); } catch (err) { toast(err.message); }
    return;
  }
  if (e.target.id === 'news-custom-form') {
    e.preventDefault();
    const url = $('#news-url').value.trim(); if (!url) return;
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try { const j = await api('/api/news/custom', { url, name: $('#news-name').value }); toast(`Hinzugefügt: ${j.name}`); loadProfile(); }
    catch (err) { toast(err.message); btn.disabled = false; }
    return;
  }
  if (e.target.id === 'location-form') {
    e.preventDefault();
    const v = $('#location-name').value.trim(); if (!v) return;
    try { const j = await api('/api/location', { location_name: v }); S.editLocation = false; toast(j.news_added?.length ? `Ort: ${j.location} · Nachrichten dazu: ${j.news_added.join(', ')}` : `Ort: ${j.location}`); loadProfile(); }
    catch (err) { toast(err.message); }
    return;
  }
  if (e.target.id !== 'place-form') return;
  e.preventDefault();
  const name = $('#place-name').value.trim(), label = $('#place-label').value.trim();
  if (!name) return;
  try { const j = await api('/api/weather/place', { location_name: name, label }); loadProfile(); toast('Ort hinzugefügt'); }
  catch (err) { toast(err.message); }
});

$('#google-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/google/client', { client_id: $('#g-id').value, client_secret: $('#g-secret').value });
    location.href = '/api/google/start';
  } catch (err) { toast(err.message); }
});

$('#reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (![tr('LÖSCHEN'), 'LÖSCHEN'].includes($('#reset-confirm').value.trim().toUpperCase())) { toast('Bitte genau LÖSCHEN eintippen'); return; }
  try {
    await api('/api/reset', { confirm: 'LÖSCHEN' });
    $('#reset-dialog').close();
    S.messages = []; S.today = null; S.profile = null; S.name = null; S.botName = null; S.avatars = { user: null, assistant: null };
    renderIdentity(); setTab('chat'); renderMessages(); toast('Alles gelöscht. Frischer Start!');
  } catch (err) { toast(err.message); }
});

// ---------- Push ----------
function b64ToU8(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
async function checkPush() {
  S.pushOn = false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  const reg = await navigator.serviceWorker.ready;
  S.pushOn = !!(await reg.pushManager.getSubscription()) && Notification.permission === 'granted';
  $('#push-banner').hidden = S.pushOn || Notification.permission === 'denied' || localStorageGet('push-banner-hidden');
}
function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, v); } catch { /* egal */ } }

async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) { toast('Dieser Browser kann keine Benachrichtigungen. Öffne die App über Chrome.'); return false; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('Benachrichtigungen sind blockiert. Erlaube sie in den Android-Einstellungen für Chrome.'); return false; }
  try {
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api('/api/push/key');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
    await api('/api/push/subscribe', { subscription: sub.toJSON() });
    S.pushOn = true; $('#push-banner').hidden = true;
    toast('Benachrichtigungen sind an. Bis morgen früh!');
    return true;
  } catch (e) { toast(`Hat nicht geklappt: ${e.message}`); return false; }
}
async function disablePush() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) { await api('/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
  S.pushOn = false; toast('Benachrichtigungen auf diesem Gerät aus');
}

// ---------- Globale Aktionen ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action],[data-send]'); if (!el) return;
  if (el.dataset.send) { if (S.tab !== 'chat') setTab('chat'); send(el.dataset.send === 'Onboarding' ? 'Onboarding' : tr(el.dataset.send)); return; } // „Onboarding“ ist ein Befehl und bleibt
  const a = el.dataset.action;
  if (a === 'brief') { if (S.tab !== 'chat') setTab('chat'); runBrief(); }
  if (a === 'new-menu') { openMenu(el); return; }
  if (a === 'brief-change') { input.focus(); input.placeholder = tr('Was soll ich anders eintragen?'); return; }
  if (a === 'push-test') {
    await checkPush().catch(() => {});
    if (!S.pushOn && !(await enablePush())) return;
    api('/api/push/test', {}).then((j) => toast(j.subscribers ? `Test an ${j.subscribers} Gerät${j.subscribers > 1 ? 'e' : ''} gesendet, gleich müsste sie aufpoppen` : 'Kein Gerät angemeldet')).catch((err) => toast(err.message));
  }
  if (a === 'push-on') enablePush();
  if (a === 'fb-up') feedback('up');
  if (a === 'fb-down') feedback('down');
  if (a === 'add-cancel') dlg.close();
  if (a === 'google-setup') {
    const steps = $('#google-steps'); steps.__de ||= steps.innerHTML;
    steps.innerHTML = GOOGLE_STEPS[getLang()] || steps.__de;
    $('#redirect-uri').textContent = S.profile?.google?.redirect_uri || `${location.origin}/api/google/callback`;
    $('#g-id').value = ''; $('#g-secret').value = '';
    $('#google-dialog').showModal();
  }
  if (a === 'google-cancel') $('#google-dialog').close();
  if (a === 'copy-uri') { navigator.clipboard?.writeText($('#redirect-uri').textContent).then(() => toast('Adresse kopiert'), () => toast('Bitte von Hand kopieren')); }
  if (a === 'google-connect') location.href = '/api/google/start';
  if (a === 'caldav-open') { $('#caldav-error').textContent = ''; caldavKind(); $('#caldav-dialog').showModal(); }
  if (a === 'caldav-cancel') $('#caldav-dialog').close();
  if (a === 'caldav-disconnect') {
    if (!confirm(tr('Apple-Kalender trennen? Deine Termine bleiben in iCloud erhalten.'))) return;
    try { await api('/api/caldav/disconnect', {}); toast('Getrennt'); loadProfile(); } catch (err) { toast(err.message); }
  }
  if (a === 'google-disconnect') {
    if (!confirm(tr('Google-Verbindung trennen? Deine Termine und Aufgaben bei Google bleiben erhalten.'))) return;
    try { await api('/api/google/disconnect', {}); toast('Google getrennt'); loadProfile(); } catch (err) { toast(err.message); }
  }
  if (a === 'reset') { $('#reset-confirm').value = ''; $('#reset-dialog').showModal(); $('#reset-confirm').focus(); }
  if (a === 'reset-cancel') $('#reset-dialog').close();
  if (a === 'logout') { await api('/api/logout', {}).catch(() => {}); location.href = '/'; }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || $('#app').hidden) return;
  if (S.tab === 'chat' && !S.busy) loadChat().catch(() => {});
  if (S.tab === 'today') loadToday();
});

// ---------- Start ----------
async function startApp() {
  $('#login').hidden = true; $('#app').hidden = false;
  $('#chat-date').textContent = longDate();
  { const de = getLang() === 'de'; $('#nav-support').href = `/support?lang=${getLang()}`; $('#nav-privacy').href = de ? '/datenschutz' : '/privacy'; }
  await loadChat().catch((e) => toast(e.message));
  checkPush().catch(() => {});
  const gp = new URLSearchParams(location.search).get('google');
  if (gp || location.hash === '#profile') {
    history.replaceState(null, '', '/app');
    setTab('profile');
    const msg = { ok: 'Google ist verbunden! Deine Aufgaben werden jetzt abgeglichen.', abgebrochen: 'Verbindung abgebrochen', abgelaufen: 'Das hat zu lange gedauert, bitte nochmal verbinden', fehlt: 'Bitte zuerst die Zugangsdaten eintragen', fehler: 'Google hat die Verbindung abgelehnt. Stimmt die Weiterleitungs-Adresse im Google-Client?' }[gp];
    if (msg) toast(msg);
  }
}

startI18n();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
const inviteParam = new URLSearchParams(location.search).get('invite');
fetch('/api/session', { credentials: 'same-origin' }).then((r) => r.json())
  .then((j) => (inviteParam && !j.authed ? showSignup(inviteParam) : j.authed ? (inviteParam && history.replaceState(null, '', '/app'), startApp()) : navigator.onLine ? location.replace('/?login=1') : showLogin()))
  .catch(() => showLogin());

