import { callClaude, resolveModel, textOf } from './claude.js';
import { getWeather, humanWeather } from './weather.js';
import { deDate, isoToDe } from './util.js';
import { fmtEvent } from './calendar.js';
import { addDays, localNow } from './util.js';
import { personaOf, userGenderNote } from './personas.js';
import { langName } from './lang.js';
import { enabledFeeds, getHeadlines } from './news.js';
import { upcoming } from './reminders.js';
import { holidayLabel, holidayPlace, holidaysBetween } from './holidays.js';
import { describeWarning } from './warnings.js';
import { addAssistantNote } from './chat.js';
import { birthdaySignals, holidaySignals, markReminded, recurringSignals, todoSignals, tripSignals } from './signals.js';

export async function gatherFacts(ctx) {
  const { state, calendar, tz } = ctx;
  const z = tz();
  const n = localNow(z);
  const today = { events: [], todos: [], routines: [] }; // für die Vollständigkeitsprüfung
  // Kurze Kennungen ({e1} Termin, {a3} Aufgabe, {r2} Routine): die KI schreibt sie in den Plan, die App blendet sie aus
  // und weiß dadurch genau, welcher Eintrag gemeint ist (Vollständigkeitsprüfung, Reihenfolge in der Übersicht, „Ja, eintragen“)
  const refs = {}; const seen = new Map(); let na = 0, nr = 0;
  const refOf = (kind, id) => { const k0 = `${kind}:${id}`; if (seen.has(k0)) return seen.get(k0); const k = kind === 'todo' ? `a${++na}` : `r${++nr}`; seen.set(k0, k); refs[k] = { kind, id }; return k; };
  const facts = { language: langName(state.profile), language_code: state.profile.language || 'en', date: deDate(n.date), weekday: n.weekday, name: state.profile.name, daily_schedule: state.profile.daily_schedule };
  const warnings = [];

  try {
    const { configured, events, errors } = await calendar.listEvents(n.date, addDays(n.date, 8), z);
    for (const er of errors || []) warnings.push(`Kalender: ${er}`);
    const todayEv = configured ? events.filter((e) => e.date === n.date) : [];
    todayEv.forEach((e, i) => { refs[`e${i + 1}`] = { kind: 'event', title: e.title, start: e.all_day ? null : e.start }; });
    facts.calendar = todayEv.map((e, i) => `{e${i + 1}} ${fmtEvent(e)}`);
    today.events = todayEv.map((e, i) => ({ ref: `e${i + 1}`, title: e.title, line: `${e.all_day ? '' : `${e.start}–${e.end} `}[termin] ${e.title}${e.location ? ` @ ${e.location}` : ''} {e${i + 1}}` }));
    facts._weekEvents = configured ? events : [];
    if (!configured) warnings.push('Kein Kalender verbunden');
  } catch (e) { warnings.push(`Kalender: ${e.message}`); facts.calendar = []; }

  let forecast = [];
  const meta = { date: n.date, weather: null, places: [] }; // für die Darstellung als Karte (Zahlen kommen nicht von der KI)
  try {
    const w = await getWeather(state.profile.location, z); facts.weather = w?.todayText ?? null; forecast = w?.days || [];
    if (w) meta.weather = { code: w.today.code, tmin: w.today.tmin, tmax: w.today.tmax, rain_prob: w.today.rain_prob ?? null };
  }
  catch (e) { warnings.push(`Wetter: ${e.message}`); }
  if (!state.profile.location) warnings.push('Kein Ort für Wetter hinterlegt');
  facts.weather_other_places = [];
  for (const p of state.profile.weather_places || []) {
    try { const pw = await getWeather(p, z); facts.weather_other_places.push(`${p.label ? `${p.label} – ` : ''}${p.name}: ${pw.todayText}`); meta.places.push({ label: p.label || p.name.split(',')[0], code: pw.today.code, tmin: pw.today.tmin, tmax: pw.today.tmax }); }
    catch (e) { warnings.push(`Wetter ${p.name}: ${e.message}`); }
  }
  const feeds = enabledFeeds(state.profile);
  if (feeds.length) {
    try {
      const h = await getHeadlines(feeds);
      const labels = [...new Set(feeds.map((f) => f.label))];
      facts.headlines = Object.fromEntries(labels.filter((l) => h.groups[l]?.length).map((l) => [l, h.groups[l].map((x) => `[${x.lang}] ${x.text}`)]));
      facts._headlinesRaw = h;
      state.news_status = { at: Date.now(), counts: Object.fromEntries(labels.map((l) => [l, h.groups[l]?.length || 0])), errors: h.errors || [] };
      if (h.errors.length) warnings.push(`Nachrichten teils nicht erreichbar (${h.errors.join('; ')})`);
    } catch (e) { warnings.push(`Nachrichten: ${e.message}`); }
  }

  const reminders = [
    ...birthdaySignals(state.people, n.date), ...holidaySignals(state.holidays, n.date), ...tripSignals(state.trips, n.date),
  ];
  const remText = (r) => r.text + (r.packing?.length ? ` | Packliste: ${r.packing.join(', ')}` : '');
  facts.reminders = reminders.filter((r) => r.days <= 0).map(remText); // heute
  facts.upcoming_reminders = reminders.filter((r) => r.days > 0).map(remText); // nur für die Vorausschau
  facts.recurring_due = recurringSignals(state.recurring, n.date).filter((r) => r.days <= 0).map((r) => `{${refOf('rec', r.recurringId)}} ${r.text}`);
  facts.todos = todoSignals(state.todos, n.date).filter((t) => t.overdue || t.today).slice(0, 40).map((t) =>
    `{${refOf('todo', t.id)}} P${t.priority} ${t.title}${t.due ? ` (fällig ${t.due}${t.overdue ? ', ÜBERFÄLLIG' : ''})` : ''}${t.category ? ` #${t.category}` : ''}`);
  // Aufgaben ohne Datum: täglich prüfen, ob eine davon langsam Priorität bekommt
  const ago = (d) => (d ? Math.round((Date.parse(n.date) - Date.parse(d)) / 864e5) : null);
  facts.todos_next_days = todoSignals(state.todos, n.date).filter((t) => t.due && !t.overdue && !t.today && t.due <= addDays(n.date, 7)).slice(0, 10).map((t) => `{${refOf('todo', t.id)}} P${t.priority} ${t.title} (fällig ${t.due})`);
  facts.undated_todos = state.todos.filter((t) => !t.done && !t.due).slice(0, 40).map((t) => {
    const age = ago(t.created), seen = ago(t.brief_mentioned);
    return `{${refOf('todo', t.id)}} P${t.priority ?? 2} ${t.title}${t.category ? ` #${t.category}` : ''}${age !== null ? ` | offen seit ${age} Tag(en)` : ''}${seen !== null ? ` | zuletzt im Brief kommentiert vor ${seen} Tag(en)` : ''}${t.notes ? ` | Notiz: ${String(t.notes).slice(0, 120)}` : ''}`;
  });
  facts.goals_routines = state.entities.filter((e) => ['ziel', 'routine', 'hobby'].includes(e.kind)).map((e) => {
    const done = ago(e.last_done), planned = ago(e.brief_planned);
    const n30 = (e.log || []).filter((x) => x.date >= addDays(n.date, -30)).length;
    return `${e.kind}: ${e.name}${e.details ? ` – ${e.details}` : ''} | zuletzt gemacht: ${done === null ? 'unbekannt' : done === 0 ? 'heute' : `vor ${done} Tag(en)`}${n30 ? `, ${n30}× in 30 Tagen` : ''}${planned !== null ? ` | zuletzt im Brief eingeplant vor ${planned} Tag(en)` : ''}`;
  });
  const P = personaOf(state.profile);
  facts.about_person = userGenderNote(state.profile) || undefined;
  facts.persona = `${P.label}${state.profile.assistant_name ? ` namens ${state.profile.assistant_name}` : ''}: ${P.tone}`;
  // Wochenübersicht für "Neu einplanen": Wie voll ist jeder der nächsten Tage, und wo ist sie?
  const WD = { de: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] }.de;
  const openTodos = state.todos.filter((t) => !t.done && t.due);
  const dueRec = (state.recurring || []).filter((r) => r.next_due);
  facts.week_plan = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(n.date, i + 1);
    const ev = (facts._weekEvents || []).filter((e) => e.date === d).map((e) => `${e.all_day ? 'ganztägig' : e.start} ${e.title}${e.location ? ` @ ${e.location}` : ''}`);
    const td = openTodos.filter((t) => t.due === d).map((t) => t.title);
    const rc = dueRec.filter((r) => r.next_due === d).map((r) => `↻ ${r.title}`);
    const fw = forecast.find((x) => x.date === d);
    return `${WD[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${deDate(d)}${fw ? ` (${humanWeather(fw)})` : ''}: Termine ${ev.length ? ev.join('; ') : 'keine'} | schon geplant: ${[...td, ...rc].length ? [...td, ...rc].join(', ') : 'nichts'}`;
  });
  facts.next_7_days = upcoming(state, n.date, 7, facts._weekEvents || []);
  if (state.profile.birthday && state.profile.birthday.slice(-5) === n.date.slice(5)) facts.her_birthday_today = true;
  facts.about_her = state.profile.about || '';
  if (state.profile.holidays_auto !== false) {
    const hol = holidaysBetween(n.date, addDays(n.date, 7), holidayPlace(state.profile, state.holiday_cache));
    const todayHol = hol.filter((h) => h.date === n.date).map((h) => h.name);
    if (todayHol.length) facts.today_is_holiday = todayHol.join(', ');
    facts.next_7_days.push(...hol.filter((h) => h.date > n.date).map((h) => `${h.date}: Feiertag – ${h.name}`));
    facts.next_7_days.sort();
  }
  if (state.profile.warnings_enabled !== false && state.current_warnings?.length) facts.weather_warnings = state.current_warnings.map((w) => describeWarning(w, z));
  delete facts._weekEvents;
  delete facts._headlinesRaw;
  facts.news_topics = state.profile.news_topics;
  facts.learned = state.memory.slice(-80).map((m) => m.text);
  facts.recent_chat = state.history.slice(-16).map((m) => `${m.role === 'user' ? 'Sie' : 'Du'}: ${String(m.content).replace(/\[Morgenbrief vom[\s\S]*/, '[Morgenbrief]').slice(0, 500)}`);
  facts.feedback = state.feedback.slice(-5).map((f) => `${f.rating > 0 ? 'positiv' : 'negativ'}: ${f.text || ''}`);
  console.log(`Brief ${n.date}: Wetter ${facts.weather ? 'ok' : 'fehlt'}, weitere Orte ${facts.weather_other_places.length}/${(state.profile.weather_places || []).length}, Nachrichten ${facts.headlines ? Object.entries(facts.headlines).map(([k, v]) => `${k} ${v.length}`).join(', ') : 'keine'}${warnings.length ? ` | Hinweise: ${warnings.join('; ')}` : ''}`);
  today.todos = todoSignals(state.todos, n.date).filter((t) => t.overdue || t.today).slice(0, 40).map((t) => { const ref = refOf('todo', t.id); return { ref, title: t.title, line: `[aufgabe]${t.overdue ? ' [!]' : ''} ${t.title} {${ref}}` }; });
  today.routines = recurringSignals(state.recurring, n.date).filter((r) => r.days <= 0).map((r) => { const x = state.recurring.find((y) => y.id === r.recurringId); const ref = refOf('rec', r.recurringId); return { ref, title: x?.title || r.text, line: `[routine] ${x?.title || r.text} {${ref}}` }; });
  meta.refs = refs;
  // Zitate der letzten Wochen, damit sich nichts wiederholt (vor der Umstellung: Enden der letzten Briefe als Anhaltspunkt)
  facts.recent_quotes = (state.brief_quotes || []).slice(-40);
  if (!facts.recent_quotes.length) facts.recent_quotes = (state.chat_log || []).filter((m) => m.kind === 'brief').slice(-7).map((m) => String(m.text).slice(-260));
  return { facts, reminders, warnings, date: n.date, today, meta };
}

export function plainBrief({ facts, warnings }) {
  const L = [`*Guten Morgen${facts.name ? `, ${facts.name}` : ''}!* ${facts.weekday}, ${facts.date}`];
  if (facts.calendar.length) L.push('', '[plan] Termine', ...facts.calendar.map((e) => `- ${e}`));
  if (facts.weather) L.push('', '[wetter] Wetter', facts.weather);
  for (const w of facts.weather_other_places || []) L.push(w);
  const must = [...facts.recurring_due, ...facts.reminders];
  if (must.length) L.push('', '[merken] Nicht vergessen', ...must.map((e) => `- ${e}`));
  if (facts.todos.length) L.push('', '[plan] Heute zu tun', ...facts.todos.map((e) => `- ${e}`), ...(facts.recurring_due || []).map((e) => `- [routine] ${e}`));
  const next = facts.next_7_days?.[0];
  if (next) L.push('', '[vorschau] Vorausschau', `- ${next}`);
  // Ohne Claude kann nicht übersetzt werden: nur Meldungen zeigen, die schon in der eingestellten Sprache sind
  if (facts.headlines) for (const [k, v] of Object.entries(facts.headlines)) {
    const own = v.filter((x) => x.startsWith(`[${facts.language_code}]`)).slice(0, 3).map((x) => `- ${x.replace(/^\[\w+\] /, '').split(' – ')[0]}`);
    if (own.length) L.push('', `[news] ${k}`, ...own);
  }
  if (warnings.length) L.push('', `_Hinweis: ${warnings.join('; ')}_`);
  return L.join('\n');
}

const BRIEF_SYSTEM = `Du erstellst den täglichen Morgenbrief für den Chat in der App „Mein Tag“. Du duzt sie. Schreibe den GESAMTEN Brief in der Sprache aus "language", auch die Abschnittsüberschriften. Halte dich an die Persönlichkeit aus "persona" (Ton, Wortwahl), ohne kitschig zu werden. Beachte "about_person" (wie sich die Person identifiziert) bei allen Formen. Nutze NUR die gelieferten Fakten, erfinde nichts. Fasse dich bei allem außer den beiden Heute-Listen kurz; die Heute-Listen sind immer vollständig, egal wie lang.
FOKUS: Der Brief handelt vom heutigen Tag. Andere Tage kommen nur in [neu] (als Zieltermine für Verschobenes) und im einen Punkt [vorschau] vor.
DATUM: Schreibe Daten immer als TT.MM.JJJJ (z. B. 22.11.2026), nie als JJJJ-MM-TT. Statt eines Datums gern nur den Wochentag, wenn es in den nächsten Tagen liegt.
FORMAT – die App zeichnet den Brief als übersichtliche Karte und erkennt die Teile NUR an diesem Format. Halte es exakt ein, auch wenn sie kürzere Briefe möchte:
- KEINE Emojis und keine Sonderzeichen-Symbole, nirgends. Die App arbeitet nur mit Schrift und Farben.
- Zeile 1: *{Gruß}, {Name}!* {Wochentag}, {date} – nur der Gruß ist fett, Gruß und Wochentag in der Sprache aus "language".
- Jeder Abschnitt beginnt mit einer Zeile, auf der NUR seine Kennung steht, z. B. "[plan]". Kein Titel dahinter, kein Text dahinter: die App setzt die Überschrift selbst. Der Inhalt beginnt erst in der nächsten Zeile. Erlaubt sind genau diese Kennungen, in dieser Reihenfolge: [wetter], [plan], [neu] (Neu einplanen), [ziele] (Ziele & Routinen), [merken] (Nicht vergessen), [vorschau], [news], [zitat]. Zwischen zwei Abschnitten eine Leerzeile.
- Termine, Aufgaben und Routinen in den Fakten beginnen mit einer Kennung in geschweiften Klammern ({e1} Termin, {a3} Aufgabe, {r2} Routine). Schreib in jeder Zeile von [plan] und [neu] die Kennung des Eintrags ans Zeilenende, z. B. "- 11:00 [aufgabe] Rechnung an Brightwave {a3}". Die App blendet sie aus. Nur Kennungen aus den Fakten verwenden, nie welche erfinden; Ziele und Hobbys haben keine.
- Im Text sonst kein Fett, keine Überschriften mit #, keine Tabellen. Die App setzt Hervorhebungen selbst.
- [wetter]: die erste Inhaltszeile ist ein Satz zum Wetter von heute (Pflicht) (plus Tipp, wenn er sich anbietet). Eine offizielle Warnung steht davor in einer eigenen Zeile, die mit "[!] " beginnt. Weitere Orte je als "- {Label}: {kurzer Satz}".
- [plan]: nur Listenzeilen, chronologisch, je Block eine Zeile im Schema "- {Uhrzeit} [{Art}] {Titel}", optional " @ {Ort}" und danach optional " · {kurzer Hinweis}". Uhrzeit "HH:MM" oder "HH:MM–HH:MM" (bei Terminen mit bekanntem Ende immer mit Ende). Art: [termin], [aufgabe], [routine], [ziel] (auch für Hobbys). Überfälliges bekommt direkt nach der Art zusätzlich "[!]". Ganztägige Termine ohne Uhrzeit ganz oben: "- [termin] {Titel}". Beispiele: "- 09:30–10:15 [termin] Zahnarzt @ Praxis Silva", "- 11:00 [aufgabe] [!] Rechnung an Brightwave", "- 17:00 [routine] Pflanzen gießen", "- 18:30 [ziel] Yoga · nach dem Regen".
- [neu]: ein kurzer Satz, dann je Aufgabe eine Zeile "- {Titel} → {Wochentag} {TT.MM.} · {kurzer Grund}" (oder "→ ohne Datum" bzw. "→ streichen?"), zuletzt die Frage als eigener Satz ohne "- ".
- [ziele], [vorschau]: Fließtext ohne Liste.
- [merken]: Listenzeilen mit "- ".
- [news]: je Meldung "- {Kategorie}: {Meldung in eigenen Worten} ({Quelle})".
- [zitat]: nur, wenn sie sich ein Zitat oder einen Gedanken für den Tag gewünscht hat (siehe "learned" und "feedback"), sonst weglassen. Eine Zeile Zitat, nächste Zeile "— {Name}". Nie ein Zitat aus "recent_quotes" wiederholen und die Quellen abwechseln (nicht mehrmals hintereinander dieselbe Person).
INHALT:
Zeile 1 wie oben beschrieben.
Direkt darunter (ohne Überschrift) eine kurze Tageseinleitung in 1–2 Sätzen: wie der Tag grob aussieht (voll oder entspannt, was ihn prägt, z. B. ein wichtiger Termin, ein Ort, ein Feiertag) – warm und neutral, ohne Wiederholung der Einzelheiten aus dem Tagesplan.
Hat sie heute selbst Geburtstag ("her_birthday_today"), beginne mit einem herzlichen Glückwunsch und plane den Tag leichter. Nutze "about_her", um Vorschläge persönlich zu machen.
Ist heute ein Feiertag ("today_is_holiday"), erwähne es oben und plane entsprechend (Geschäfte, Schule zu).
[wetter] – nur HEUTE, eine kurze, menschliche Zeile aus "weather" (keine Messwerte wie mm oder UV) plus ein praktischer Tipp, wenn er sich anbietet (Jacke, Wäsche, Garten). Falls "weather_warnings" vorhanden, zuerst deutlich die offizielle Warnung (IPMA bzw. DWD, steht in eckigen Klammern) mit Stufe und Zeitraum. Für jeden Ort in weather_other_places eine weitere kurze Zeile mit dem Label, ggf. mit Tipp (z. B. was das Kind anziehen sollte).
[plan] – kommt direkt nach dem Wetter. Chronologische Zeitblöcke für heute im Schema oben. JEDER Termin aus "calendar" steht hier mit Uhrzeit (bzw. „ganztägig“) – keinen weglassen; Termine sind fix. In die Lücken setzt du nur so viele Aufgaben und fällige Routinen ("todos", "recurring_due"), wie neben den Terminen REALISTISCH schaffbar sind: an vollen Tagen 1–2, an freien Tagen höchstens etwa 4 (Vorgaben aus "learned", "feedback" und "daily_schedule" haben Vorrang). Wähle klug: harte Fristen und Folgen bei Verzug zuerst, dann Priorität (P1 vor P2), Dinge, die schon lange überfällig sind oder andere blockieren, Aufgaben am selben Ort wie ein Termin (bündeln) und Wetter (Draußen-Aufgaben bei gutem Wetter). Plane, wenn es passt, auch 1 Ziel/Routine/Hobby aus "goals_routines" als Zeitblock ein. Nicht überladen.
[neu] – nur wenn nicht alle Aufgaben/Routinen aus "todos" und "recurring_due" in den Tagesplan passen. Sag in einem kurzen Satz ehrlich, dass heute nicht alles realistisch ist, ohne Vorwurf. Dann JEDE übrige Aufgabe und Routine in einer eigenen Zeile mit konkretem neuen Vorschlag im Schema oben. Nutze dafür "week_plan": lieber leichte Tage mit wenigen Terminen und Aufgaben; bündle mit Terminen am selben Ort ("du bist eh in Funchal"); Draußen-Aufgaben an Tagen mit gutem Wetter; Fristen respektieren (nie nach der eigentlichen Frist, außer es geht nicht anders – dann sag es); verteile, statt einen Tag zu überladen. Unwichtiges, das schon sehr lange liegt (P3, viele Tage überfällig), darfst du auch als "→ ohne Datum" oder "→ streichen?" vorschlagen. Schließe mit einer Frage, der sie leicht zustimmen kann, z. B. „Soll ich das so eintragen?“ – sie kann im Chat auch einzelne Punkte ändern.
[ziele] – kurz: höchstens 3 knappe Sätze, zusammen unter 50 Wörtern, keine Liste, zusätzlich zum Tagesplan. Nenne nur das Wichtigste: was heute gut hineinpasst, was länger vernachlässigt wurde und, wenn es passt, kurz wo es steht (z. B. „Contact Dance war seit drei Wochen nicht dran, heute Abend passt es.“). Nur aus den Fakten, nichts erfinden; ist „zuletzt gemacht“ unbekannt, darfst du freundlich nachfragen. Wechsle über die Tage ab, statt immer dasselbe zu nennen.
[merken] – nur, was HEUTE ansteht und noch nicht oben steht (Geburtstag heute, fällige Routinen, Packliste für eine Abreise heute). Sonst weglassen.
[vorschau] – EIN kleiner Punkt, höchstens 2 kurze Zeilen. Wähle klug das eine, was jetzt den größten Unterschied macht:
  • etwas aus "next_7_days", "upcoming_reminders" oder "todos_next_days", das heute schon Vorbereitung braucht (Geschenk besorgen, Unterlagen, packen, eine Frist) – mit Wochentag;
  • ODER, wenn heute wenig ansteht (wenige Termine und Todos): eine Aufgabe aus "undated_todos", die heute gut passt (Wetter, freie Zeit, liegt schon lange, passt zu ihren Zielen oder zu "recent_chat"), mit konkretem Vorschlag, wann. Bevorzuge Aufgaben, die nicht in den letzten 3 Tagen "zuletzt im Brief kommentiert" wurden.
  Formuliere so, dass sie im Chat leicht zustimmen kann (z. B. „Soll ich es für Donnerstag eintragen?“). Gibt es nichts Sinnvolles, lass den Punkt weg.
[news] – nur aus "headlines": je Kategorie aus "headlines" (z. B. Welt, Deutschland, Österreich oder eigene Quellen) die 1–2 wichtigsten Meldungen, je eine neutrale Zeile in eigenen Worten im Schema oben, übersetzt in die Sprache aus "language" (Originale sind teils Englisch oder Portugiesisch). Wähle nach Tragweite, nicht nach Sensation; keine Wertung, nichts dazuerfinden. Danach optional 1 Zeile zu ihren eigenen Themen (news_topics), nur falls Websuche-Ergebnisse von heute/gestern vorliegen. Ohne headlines den Abschnitt weglassen.
Berücksichtige "learned" und "feedback" strikt (Stil, Länge, Vorlieben). Lass leere Abschnitte weg.
Nutze "recent_chat" (die letzte Unterhaltung mit dir): Was sie dort über heute gesagt hat (Pläne, Termine, Stimmung, Energie), fließt in den Tagesplan ein. Erfinde daraus aber keine Fakten.
PFLICHT, auch wenn sie sich kürzere Briefe wünscht (dann kürzer formulieren, aber nichts weglassen):
- Der [plan] enthält JEDEN Kalendereintrag von heute. JEDE Aufgabe aus "todos" und JEDE Routine aus "recurring_due" steht genau einmal: entweder im [plan] oder unter [neu] (mit konkretem Tag). Keine darf fehlen.
- Es gibt KEINEN Abschnitt „Top 3“ und keine separaten Listen „Termine heute“/„Aufgaben heute“ – der Tagesplan ersetzt sie.
- Für JEDEN Eintrag in weather_other_places steht im Wetter-Abschnitt eine eigene Zeile.
- Wenn "goals_routines" Einträge hat, gibt es den Abschnitt [ziele] (höchstens 3 kurze Sätze), und mindestens eins davon steht als Zeitblock im Tagesplan.
- Wenn "headlines" Einträge hat, gibt es den Abschnitt [news] mit JEDER darin enthaltenen Kategorie (keine auslassen).
- ÜBERSETZEN: Jede Schlagzeile ist mit ihrer Originalsprache markiert ([de], [en], [pt]). Gib KEINE Schlagzeile im Original wieder, sondern formuliere jede Meldung neu in der Sprache aus "language". Auch Eigennamen-Zusätze und Überschriften gehören in diese Sprache.`;

/** Sicherheitsnetz: Was die KI an heutigen Terminen/Aufgaben ausgelassen hat, wird unten ergänzt. */
export function ensureComplete(text, today, lang = 'de') {
  if (!today) return text;
  const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const hay = norm(text);
  // Gilt als erwähnt, wenn der Anfang des Titels vorkommt oder die meisten markanten Wörter (die KI formuliert gern um: „6,7 euro zahlen“ → „bezahlen (6,70 €)“)
  const found = (title) => {
    const k = norm(title); if (!k || hay.includes(k.slice(0, 22))) return true;
    const w = [...new Set(k.split(' ').filter((x) => x.length > 3 && !/^\d+$/.test(x)))];
    if (!w.length) return false;
    const hit = w.filter((x) => hay.includes(x)).length;
    return w.length === 1 ? hit === 1 : hit >= Math.max(2, Math.ceil(w.length * 0.6));
  };
  const miss = [...today.events, ...today.todos, ...today.routines].filter((x) => !(x.ref && text.includes(`{${x.ref}}`)) && !found(x.title));
  if (!miss.length) return text;
  return `${text}\n\n[extra]\n${miss.map((x) => `- ${x.line}`).join('\n')}`;
}

const NEWS_HEAD = /^\s*\[news\]|\*📰[^*\n]*\*|\*(nachrichten|news|notícias|noticias|actualités|notizie)\*/im;
/** Fehlt der Nachrichten-Abschnitt (z. B. weil die KI ihn vergessen hat), wird er in einem kleinen Extra-Aufruf erzeugt. */
async function ensureNews(env, text, g) {
  const h = g.facts.headlines;
  if (!h || !Object.values(h).some((l) => l?.length) || NEWS_HEAD.test(text)) return text;
  console.log('Brief: Nachrichten fehlten, erzeuge sie nach');
  try {
    const res = await callClaude(env, {
      model: resolveModel(env, 'brief'), maxTokens: 1500,
      system: `Schreibe NUR den Abschnitt *Nachrichten* eines Morgenbriefs in der Sprache "${g.facts.language}". Beginne mit einer Zeile, auf der nur "[news]" steht. Keine Emojis. Danach je Meldung "- {Kategorie}: {Meldung} ({Quelle})". Je Kategorie die 1–2 wichtigsten Meldungen, je eine neutrale Zeile in eigenen Worten, übersetzt. Keine Kategorie auslassen, nichts erfinden, keine Einleitung.`,
      messages: [{ role: 'user', content: JSON.stringify(h, null, 2) }],
    });
    const add = textOf(res.content).trim();
    if (add) return `${text}\n\n${NEWS_HEAD.test(add) ? add : `[news]\n${add}`}`;
  } catch (e) { console.error('Brief: Nachrichten nachträglich fehlgeschlagen:', e.message); }
  const raw = Object.entries(h).flatMap(([cat, l]) => (l || []).slice(0, 2).map((x) => `- ${cat}: ${String(x).replace(/^\[\w+\]\s*/, '')}`));
  return `${text}\n\n[news]\n${raw.join('\n')}`;
}

export async function generateBrief(ctx) {
  const g = await gatherFacts(ctx);
  const { env } = ctx;
  const useNews = env.NEWS_ENABLED === '1' && (g.facts.news_topics?.length > 0);
  const messages = [{ role: 'user', content: `Fakten (JSON):\n${isoToDe(JSON.stringify(g.facts, null, 2))}\n\nHinweise zum Setup: ${g.warnings.join('; ') || 'keine'}` }];
  const base = { system: BRIEF_SYSTEM, maxTokens: 8000, model: resolveModel(env, 'brief') };
  const tools = useNews ? [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }] : [];
  let text = '';
  try {
    let res; let partial = '';
    for (let i = 0; i < 6; i++) {
      try { res = await callClaude(env, { ...base, messages, tools }); }
      catch (e) { if (tools.length) { tools.length = 0; res = await callClaude(env, { ...base, messages }); } else throw e; }
      if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
      if (res.stop_reason === 'max_tokens') {
        // abgeschnitten: genau an der Stelle weiterschreiben lassen
        const chunk = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
        partial += chunk;
        console.log(`Brief: Antwort bei ${partial.length} Zeichen abgeschnitten, lasse weiterschreiben`);
        messages.push({ role: 'assistant', content: partial || ' ' }, { role: 'user', content: 'Du wurdest mitten im Text unterbrochen. Schreib genau an der Stelle weiter, ohne etwas zu wiederholen und ohne Einleitung.' });
        continue;
      }
      break;
    }
    const last = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    text = (partial + last).trim();
    if (res.stop_reason === 'max_tokens') console.warn('Brief: auch nach Fortsetzungen noch abgeschnitten');
    if (text) text = await ensureNews(env, text, g);
  } catch (e) {
    console.error('Brief: Claude-Fehler, nutze Ersatz-Brief:', e.message);
    text = e.code === 'BUDGET' ? plainBrief(g) : plainBrief(g) + `\n\n_(Claude war gerade nicht erreichbar: ${e.message})_`;
  }
  if (!text) text = plainBrief(g);
  text = ensureComplete(text, g.today, g.facts.language_code);
  text = isoToDe(text);
  return { text, reminders: g.reminders, date: g.date, meta: g.meta };
}

/** Nach erfolgreicher Zustellung aufrufen, damit Erinnerungen nicht jeden Tag wiederholt werden. */
export function commitBrief(ctx, brief) {
  markReminded(ctx.state, brief.reminders);
  ctx.state.last_brief_date = brief.date;
  ctx.state.last_brief = { date: brief.date, text: brief.text, refs: brief.meta?.refs || null };
  const q = brief.text.match(/^\s*\[zitat\][^\n]*\n([\s\S]*?)(?=\n\s*\[[a-z]+\]|$)/im);
  if (q && q[1].trim()) ctx.state.brief_quotes = [...(ctx.state.brief_quotes || []), q[1].trim().replace(/\s+/g, ' ').slice(0, 300)].slice(-60);
  // merken, welche Aufgaben ohne Datum heute kommentiert wurden (für die Abwechslung)
  const low = brief.text.toLowerCase();
  for (const t of ctx.state.todos) {
    if (t.done || t.due || !t.title) continue;
    const key = t.title.toLowerCase().trim();
    if (key.length >= 4 && (low.includes(key) || (key.length > 24 && low.includes(key.slice(0, 24))))) t.brief_mentioned = brief.date;
  }
  for (const e of ctx.state.entities) {
    if (!['ziel', 'routine', 'hobby'].includes(e.kind) || !e.name) continue;
    const key = e.name.toLowerCase().trim();
    if (key.length >= 3 && low.includes(key)) e.brief_planned = brief.date;
  }
  addAssistantNote(ctx.state, `[Morgenbrief vom ${brief.date}, von dir geschickt]\n${brief.text}`);
  ctx.save();
}
