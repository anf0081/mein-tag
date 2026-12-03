// Gemeinsamer Kopf und Fuß aller öffentlichen Seiten (Startseite, Datenschutz, Nutzungsbedingungen, Support)
// mit markierter aktiver Seite, mobilem Menü, Sprachwahl und dem Anmelden-Fenster.

const S = {
  en: {
    home: '/about', how: 'How it works', features: 'Features', about: 'About me', legal: 'Privacy & terms', support: 'Support',
    menu: 'Menu', close: 'Close', signin: 'Sign in', open: 'Open app', invite: 'Ask for an invite', nav: 'Main',
    g_app: 'Mein Tag', g_help: 'Help', g_legal: 'Legal', g_more: 'More',
    privacy_p: 'Privacy Policy', terms_p: 'Terms of Use', ds_p: 'Datenschutz (Deutsch)', source: 'Source code', liltracky: 'LilTracky: time tracking',
    tagline: 'A calm day planner for ADHD brains and everyone who juggles too much.', run: 'Run by',
    lg_t: 'Sign in', lg_user: 'Username', lg_pass: 'Password', lg_busy: 'Signing in…',
    lg_hint1: 'Got an invite link? Just open it, you’ll create your account there.', lg_hint2: 'Forgot your password? Ask the person who invited you for a new link.',
    errs: { 'Benutzername oder Passwort stimmt nicht': 'Username or password is incorrect', 'Zu viele Versuche, bitte in ein paar Minuten nochmal.': 'Too many attempts, please try again in a few minutes.', 'Zu viele Versuche für dieses Konto, bitte später nochmal.': 'Too many attempts for this account, please try again later.' },
    net: 'That didn’t work. Please check your connection.',
  },
  de: {
    home: '/ueber', how: 'So funktioniert’s', features: 'Funktionen', about: 'Über mich', legal: 'Datenschutz & Bedingungen', support: 'Support',
    menu: 'Menü', close: 'Schließen', signin: 'Anmelden', open: 'App öffnen', invite: 'Einladung anfragen', nav: 'Hauptmenü',
    g_app: 'Mein Tag', g_help: 'Hilfe', g_legal: 'Rechtliches', g_more: 'Mehr',
    privacy_p: 'Datenschutzerklärung', terms_p: 'Nutzungsbedingungen (Englisch)', ds_p: 'Privacy Policy (English)', source: 'Quellcode', liltracky: 'LilTracky: Zeiterfassung',
    tagline: 'Ein ruhiger Tagesplaner für ADHS-Köpfe und alle, die zu viel jonglieren.', run: 'Betrieben von',
    lg_t: 'Anmelden', lg_user: 'Benutzername', lg_pass: 'Passwort', lg_busy: 'Melde an…',
    lg_hint1: 'Du hast einen Einladungslink? Öffne ihn einfach, dort legst du dein Konto an.', lg_hint2: 'Passwort vergessen? Frag die Person, die dich eingeladen hat, nach einem neuen Link.',
    errs: {}, net: 'Das hat nicht geklappt. Bitte prüf deine Verbindung.',
  },
};

// Wohin die Sprachwahl auf jeder Seite führt
const SWITCH = {
  home: { en: '/about', de: '/ueber' },
  privacy: { en: '/privacy', de: '/datenschutz' },
  terms: { en: '/terms?lang=en', de: '/terms?lang=de' },
  support: { en: '/support?lang=en', de: '/support?lang=de' },
};

const cur = (on) => (on ? ' aria-current="page"' : '');
const h = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** page: home | privacy | terms | support; lang: de | en */
export function siteHeader(page, lang) {
  const t = S[lang] || S.en; const L = lang === 'de' ? 'de' : 'en';
  const base = page === 'home' ? '' : t.home;
  const legal = L === 'de' ? '/datenschutz' : '/privacy';
  const links = `<a href="${base}#how">${t.how}</a><a href="${base}#features">${t.features}</a><a href="${base}#about">${t.about}</a>`
    + `<a href="${legal}"${cur(page === 'privacy' || page === 'terms')}>${t.legal}</a><a href="/support?lang=${L}"${cur(page === 'support')}>${t.support}</a>`;
  const sw = SWITCH[page] || SWITCH.home;
  const opts = ['en', 'de'].map((l) => `<option value="${l}" data-href="${sw[l]}"${l === L ? ' selected' : ''}>${l === 'en' ? 'English' : 'Deutsch'}</option>`).join('');
  return `<header class="nav">
  <div class="wrap">
    <a class="brand" href="${page === 'home' ? '#top' : t.home}"><img class="light" src="/logo.svg" alt="" width="40" height="40"><img class="dark" src="/logo-dark.svg" alt="" width="40" height="40"><span>Mein Tag</span></a>
    <nav class="links" aria-label="${t.nav}">${links}</nav>
    <select class="lang" id="lang" aria-label="Language / Sprache">${opts}</select>
    <a class="signin" id="signin" href="/?login=1">${t.signin}</a>
    <button class="menu-btn" id="menu-btn" type="button" aria-expanded="false" aria-controls="menu" aria-label="${t.menu}"><span></span><span></span><span></span></button>
  </div>
  <div class="menu" id="menu" hidden><nav aria-label="${t.nav}">${links}</nav></div>
</header>`;
}

export function siteFooter(page, lang) {
  const t = S[lang] || S.en; const L = lang === 'de' ? 'de' : 'en';
  const base = page === 'home' ? '' : t.home;
  const a = (href, label, on = false, ext = false) => `<a href="${href}"${cur(on)}${ext ? ' rel="noopener"' : ''}>${label}</a>`;
  const cfg = JSON.stringify({ errs: t.errs, net: t.net, busy: t.lg_busy, btn: t.lg_t, open: t.open });
  return `<footer class="site">
  <div class="wrap">
    <div class="ft-brand"><a class="brand" href="${t.home}"><img class="light" src="/logo.svg" alt="" width="36" height="36"><img class="dark" src="/logo-dark.svg" alt="" width="36" height="36"><span>Mein Tag</span></a><p>${t.tagline}</p></div>
    <div class="ft-cols">
      <div><h2>${t.g_app}</h2>${a(`${base}#how`, t.how)}${a(`${base}#features`, t.features)}${a(`${base}#about`, t.about)}</div>
      <div><h2>${t.g_help}</h2>${a(`/support?lang=${L}`, t.support, page === 'support')}${a(`/support?topic=invite&amp;lang=${L}`, t.invite)}${a('/?login=1', t.signin)}</div>
      <div><h2>${t.g_legal}</h2>${L === 'de' ? a('/datenschutz', t.privacy_p, page === 'privacy' && lang === 'de') + a('/terms?lang=de', t.terms_p, page === 'terms') + a('/privacy', t.ds_p, page === 'privacy' && lang !== 'de') : a('/privacy', t.privacy_p, page === 'privacy' && lang !== 'de') + a('/terms', t.terms_p, page === 'terms') + a('/datenschutz', t.ds_p, page === 'privacy' && lang === 'de')}</div>
      <div><h2>${t.g_more}</h2>${a('https://github.com/anf0081/mein-tag', t.source, false, true)}${a('https://liltracky.annikafriese.de', t.liltracky, false, true)}</div>
    </div>
    <p class="ft-copy">© 2026 Annika Friese · ${t.run} {{OPERATOR}}{{CONTACT}}</p>
  </div>
</footer>
<dialog class="login" id="login" aria-labelledby="login-title">
  <form id="login-form" novalidate>
    <div class="head"><img src="/logo.svg" alt="" width="44" height="44"><h2 id="login-title">${t.lg_t}</h2>
      <button type="button" class="x" id="login-close" aria-label="${t.close}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <label for="lg-user">${t.lg_user}</label>
    <input id="lg-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false">
    <label for="lg-pass">${t.lg_pass}</label>
    <input id="lg-pass" name="password" type="password" autocomplete="current-password" required>
    <p class="err" id="lg-err" role="alert"></p>
    <button class="btn primary" id="lg-btn" type="submit">${t.lg_t}</button>
    <p class="hint">${t.lg_hint1}</p>
    <p class="hint">${t.lg_hint2}</p>
  </form>
</dialog>
<script>${SITE_JS.replace('__CFG__', cfg.replace(/</g, '\\u003c'))}</script>`;
}

const SITE_JS = `
(() => {
  const CFG = __CFG__;
  const $ = (id) => document.getElementById(id);
  // Sprache: auf der Startseite unter / per ?lang, sonst die passende Seite
  $('lang').addEventListener('change', (e) => {
    const o = e.target.selectedOptions[0];
    location.href = location.pathname === '/' ? '/?lang=' + o.value + location.hash : o.dataset.href;
  });
  // Mobiles Menü
  const mb = $('menu-btn'), menu = $('menu');
  const setMenu = (open) => { mb.setAttribute('aria-expanded', String(open)); menu.hidden = !open; document.body.classList.toggle('menu-open', open); };
  mb.addEventListener('click', () => setMenu(menu.hidden));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) setMenu(false); });
  // Anmelden im Fenster
  const dlg = $('login'), form = $('login-form'), err = $('lg-err'), btn = $('lg-btn'), si = $('signin');
  const openLogin = () => { err.textContent = ''; setMenu(false); if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', ''); $('lg-user').focus(); };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="/?login=1"]');
    if (!a || si.dataset.authed) return;
    e.preventDefault(); openLogin();
  });
  $('login-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    if (!$('lg-pass').value) { $('lg-pass').focus(); return; }
    btn.disabled = true; btn.textContent = CFG.busy;
    try {
      const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: $('lg-user').value.trim(), password: $('lg-pass').value }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { location.href = '/'; return; }
      err.textContent = CFG.errs[j.error] || j.error || CFG.net;
    } catch { err.textContent = CFG.net; }
    btn.disabled = false; btn.textContent = CFG.btn;
  });
  if (new URLSearchParams(location.search).has('login')) openLogin();
  // Schon angemeldet? Dann „App öffnen“ statt „Anmelden“ (unter / einmal neu laden, falls das Cookie beim Aufruf von außen fehlte)
  fetch('/api/session').then((r) => r.json()).then((j) => {
    if (!j.authed) return;
    if (location.pathname === '/' && !sessionStorage.getItem('mt_reloaded')) { sessionStorage.setItem('mt_reloaded', '1'); location.reload(); return; }
    si.textContent = CFG.open; si.href = '/'; si.dataset.authed = '1';
  }).catch(() => {});
  // Startseite: Menüpunkt des sichtbaren Abschnitts markieren
  const secs = ['how', 'features', 'about'].map((id) => document.getElementById(id)).filter(Boolean);
  if (secs.length && 'IntersectionObserver' in window) {
    const links = [...document.querySelectorAll('header.nav a[href^="#"]')];
    const vis = new Map();
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => vis.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : null));
      const best = [...vis.entries()].filter(([, v]) => v !== null).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))[0];
      links.forEach((l) => { if (best && l.getAttribute('href') === '#' + best[0]) l.setAttribute('aria-current', 'location'); else l.removeAttribute('aria-current'); });
    }, { rootMargin: '-35% 0px -55% 0px' });
    secs.forEach((s) => io.observe(s));
  }
})();
`;
