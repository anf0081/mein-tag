// Support-Seite (/support) und Versand der Anfragen an die Betreiberin.
// Jede Anfrage wird zusätzlich in data/support/AAAA-MM.jsonl gespeichert, damit nichts verloren geht.
import fs from 'node:fs';
import path from 'node:path';
import { sendMail, mailConfigured } from './mail.js';

export const SUPPORT_T = {
  en: {
    title: 'Help & support', lead: 'Questions, a problem, an idea, or you would like an invite? Write to me. I read every message personally.',
    topic: 'What is it about?', t_question: 'A question', t_problem: 'Something does not work', t_idea: 'An idea or wish', t_invite: 'I would like an invite', t_privacy: 'Privacy or deleting my data',
    name: 'Your name', email: 'Your e-mail', message: 'Your message', placeholder: 'What happened, what did you expect? Screenshots can follow by e-mail.',
    privacy_note: 'Your message and e-mail address are only used to answer you. See the privacy policy.',
    send: 'Send', sending: 'Sending …', ok: 'Thank you! Your message has arrived. You will get an answer by e-mail.', err: 'That did not work. Please try again later.',
    need: 'Please enter your e-mail and a message.', who: 'Signed in as', run_by: 'run by', about: 'About', privacy: 'Privacy Policy', open_app: 'Open the app', eyebrow: 'Support',
  },
  de: {
    title: 'Hilfe & Support', lead: 'Eine Frage, ein Problem, eine Idee oder du möchtest eine Einladung? Schreib mir. Ich lese jede Nachricht persönlich.',
    topic: 'Worum geht es?', t_question: 'Eine Frage', t_problem: 'Etwas funktioniert nicht', t_idea: 'Eine Idee oder ein Wunsch', t_invite: 'Ich möchte eine Einladung', t_privacy: 'Datenschutz oder meine Daten löschen',
    name: 'Dein Name', email: 'Deine E-Mail', message: 'Deine Nachricht', placeholder: 'Was ist passiert, was hast du erwartet? Screenshots kannst du per Mail nachschicken.',
    privacy_note: 'Nachricht und E-Mail-Adresse werden nur genutzt, um dir zu antworten. Mehr in der Datenschutzerklärung.',
    send: 'Senden', sending: 'Wird gesendet …', ok: 'Danke! Deine Nachricht ist angekommen. Du bekommst eine Antwort per E-Mail.', err: 'Das hat nicht geklappt. Bitte später nochmal versuchen.',
    need: 'Bitte E-Mail und Nachricht eintragen.', who: 'Angemeldet als', run_by: 'betrieben von', about: 'Über Mein Tag', privacy: 'Datenschutz', open_app: 'Zur App', eyebrow: 'Hilfe',
  },
  pt: {
    title: 'Ajuda e suporte', lead: 'Uma pergunta, um problema, uma ideia ou gostavas de um convite? Escreve-me. Leio cada mensagem pessoalmente.',
    topic: 'Sobre o que é?', t_question: 'Uma pergunta', t_problem: 'Algo não funciona', t_idea: 'Uma ideia ou desejo', t_invite: 'Gostava de um convite', t_privacy: 'Privacidade ou apagar os meus dados',
    name: 'O teu nome', email: 'O teu e-mail', message: 'A tua mensagem', placeholder: 'O que aconteceu, o que esperavas? Podes enviar capturas de ecrã por e-mail.',
    privacy_note: 'A mensagem e o e-mail só são usados para te responder. Vê a política de privacidade.',
    send: 'Enviar', sending: 'A enviar …', ok: 'Obrigada! A tua mensagem chegou. Vais receber uma resposta por e-mail.', err: 'Não funcionou. Tenta mais tarde.',
    need: 'Indica o teu e-mail e uma mensagem.', who: 'Sessão iniciada como', run_by: 'gerido por', about: 'Sobre', privacy: 'Privacidade', open_app: 'Abrir a app', eyebrow: 'Ajuda',
  },
};
const ERR = {
  reload: { de: 'Bitte lade die Seite neu und versuch es nochmal.', en: 'Please reload the page and try again.', pt: 'Recarrega a página e tenta de novo.' },
  email: { de: 'Bitte eine gültige E-Mail-Adresse eintragen.', en: 'Please enter a valid e-mail address.', pt: 'Indica um e-mail válido.' },
  length: { de: 'Die Nachricht ist zu kurz oder zu lang.', en: 'The message is too short or too long.', pt: 'A mensagem é demasiado curta ou longa.' },
  links: { de: 'Bitte weniger Links in die Nachricht.', en: 'Please use fewer links in your message.', pt: 'Usa menos links na mensagem.' },
};
const TOPICS = { question: 'Frage', problem: 'Problem', idea: 'Idee', invite: 'Einladung', privacy: 'Datenschutz' };

/** Sprache der Seite: ?lang=… oder Accept-Language, sonst Englisch. */
export function pageLang(req, url) {
  const q = url.searchParams.get('lang');
  if (SUPPORT_T[q]) return q;
  const al = String(req.headers['accept-language'] || '').toLowerCase();
  const first = al.split(',').map((x) => x.trim().slice(0, 2)).find((x) => SUPPORT_T[x]);
  return first || 'en';
}

export function createSupport({ env, dataDir }) {
  const dir = path.join(dataDir, 'support');
  function store(entry) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.appendFileSync(path.join(dir, `${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify(entry)}\n`, { mode: 0o600 });
  }
  /** Prüft und verschickt eine Anfrage. Wirft Fehler mit status 400 bei ungültigen Angaben. */
  async function submit(b, { ip, account }) {
    const lang = SUPPORT_T[b.lang] ? b.lang : 'en';
    const bad = (k) => Object.assign(new Error(ERR[k]?.[lang] || k), { status: 400 });
    const email = String(b.email || '').trim();
    const message = String(b.message || '').trim();
    const name = String(b.name || '').trim().slice(0, 80);
    const topic = TOPICS[b.topic] ? b.topic : 'question';
    if (b.website) throw bad('reload'); // Honeypot
    const ts = Number(b.ts || 0);
    if (!ts || Date.now() - ts < 3000 || Date.now() - ts > 6 * 3600e3) throw bad('reload');
    if (!/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/.test(email) || email.length > 160) throw bad('email');
    if (message.length < 5 || message.length > 5000) throw bad('length');
    if ((message.match(/https?:\/\//g) || []).length > 5) throw bad('links');
    const entry = { at: new Date().toISOString(), topic, name, email, message, account: account || null, lang: b.lang || null, ip_hint: String(ip || '').replace(/\d+$/, 'x') };
    store(entry);
    const to = env.SUPPORT_EMAIL || env.SMTP_USER;
    let mailed = false;
    if (mailConfigured(env) && to) {
      const text = [
        `Neue Support-Anfrage über Mein Tag (${TOPICS[topic]})`, '',
        `Von: ${name || '(ohne Namen)'} <${email}>`, account ? `Konto: ${account}` : 'Konto: nicht angemeldet', `Sprache: ${entry.lang || '?'}`, `Zeit: ${entry.at}`, '',
        message, '', '—', 'Antworten geht direkt an die Absenderin bzw. den Absender (Reply-To).',
      ].join('\n');
      try { await sendMail(env, { to, subject: `[Mein Tag] ${TOPICS[topic]}: ${message.slice(0, 60).replace(/\s+/g, ' ')}`, text, replyTo: email }); mailed = true; }
      catch (e) { console.error('Support-Mail fehlgeschlagen:', e.message); }
    }
    return { ok: true, mailed };
  }
  return { submit };
}
