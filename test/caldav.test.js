import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createCalendar } from '../src/calendar.js';
import { parseICS, expandEvents, expandRRule, patchEvent, buildEvent } from '../src/ical.js';
import { parseXml } from '../src/caldav.js';

// ---------- iCalendar ----------
test('iCal: Zeitzonen, Serien, Ausnahmen, verschobene Einzeltermine, ganztägig', () => {
  const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Yoga\\, abends', 'DTSTART;TZID=Europe/Berlin:20261201T180000', 'DTEND;TZID=Europe/Berlin:20261201T193000',
    'RRULE:FREQ=WEEKLY;BYDAY=TU,TH', 'EXDATE;TZID=Europe/Berlin:20261203T180000', 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'SUMMARY:nicht der Titel', 'END:VALARM', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a', 'RECURRENCE-ID;TZID=Europe/Berlin:20261208T180000', 'SUMMARY:Yoga verschoben', 'DTSTART;TZID=Europe/Berlin:20261208T190000', 'DTEND;TZID=Europe/Berlin:20261208T200000', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:b', 'SUMMARY:Urlaub', 'DTSTART;VALUE=DATE:20261205', 'DTEND;VALUE=DATE:20261207', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:c', 'SUMMARY:Lang', 'DESCRIPTION:Zeile eins', ' und weiter', 'DTSTART:20261202T100000Z', 'DURATION:PT90M', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const ev = parseICS(ics);
  assert.equal(ev[0].summary, 'Yoga, abends', 'Escapes aufgelöst, VALARM ignoriert');
  assert.equal(ev[3].description, 'Zeile einsund weiter', 'Zeilenfortsetzung');
  const out = expandEvents(ev, '2026-11-30', '2026-12-11', 'Atlantic/Madeira');
  const lines = out.map((o) => `${o.date} ${o.start ?? 'ganztägig'} ${o.title}`);
  assert.deepEqual(lines, [
    '2026-12-01 17:00 Yoga, abends', // Berlin 18:00 = Madeira 17:00
    '2026-12-02 10:00 Lang',
    '2026-12-05 ganztägig Urlaub',
    '2026-12-08 18:00 Yoga verschoben', // geänderter Einzeltermin
    '2026-12-10 17:00 Yoga, abends', // 03.12. per EXDATE entfernt
  ]);
  assert.equal(out.find((o) => o.title === 'Lang').end, '11:30');
});

test('iCal: Regeln für Serien (monatlich, n-ter Wochentag, COUNT, UNTIL, alte Tagesserien)', () => {
  assert.deepEqual(expandRRule('FREQ=YEARLY;BYMONTH=11;BYDAY=4TH', '2020-11-26', '2027-01-01', '2025-01-01'), ['2025-11-27', '2026-11-26']);
  assert.deepEqual(expandRRule('FREQ=MONTHLY;BYDAY=-1FR;COUNT=3', '2026-01-30', '2027-01-01'), ['2026-01-30', '2026-02-27', '2026-03-27']);
  assert.deepEqual(expandRRule('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;UNTIL=20261231T000000Z', '2026-12-07', '2027-02-01'), ['2026-12-07', '2026-12-21']);
  assert.deepEqual(expandRRule('FREQ=MONTHLY;BYMONTHDAY=31', '2026-01-31', '2026-06-01'), ['2026-01-31', '2026-03-31', '2026-05-31']);
  const daily = expandRRule('FREQ=DAILY', '2019-01-01', '2026-12-05', '2026-12-01');
  assert.deepEqual(daily, ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'], 'jahrealte Serie reicht bis heute');
});

test('iCal: Termin schreiben und ändern, Rest der Datei bleibt erhalten', () => {
  const ics = buildEvent({ uid: 'x@meintag', title: 'Zahnarzt; Kontrolle', date: '2026-12-04', start: '10:00', location: 'Praxis, Funchal' }, 'Europe/Lisbon');
  assert.match(ics, /DTSTART:20261204T100000Z/);
  assert.match(ics, /SUMMARY:Zahnarzt\\; Kontrolle/);
  const withAlarm = ics.replace('END:VEVENT', 'BEGIN:VALARM\r\nTRIGGER:-PT30M\r\nACTION:DISPLAY\r\nEND:VALARM\r\nEND:VEVENT');
  const { text } = patchEvent(withAlarm, { start: '11:30' }, 'Europe/Lisbon');
  assert.match(text, /DTSTART:20261204T113000Z/);
  assert.match(text, /DTEND:20261204T123000Z/, 'Dauer bleibt 1 Stunde');
  assert.match(text, /TRIGGER:-PT30M/, 'Erinnerung bleibt');
  assert.match(text, /SEQUENCE:1/);
  assert.equal((text.match(/DTSTART/g) || []).length, 1);
  const serie = ics.replace('SUMMARY', 'RRULE:FREQ=DAILY\r\nSUMMARY');
  assert.throws(() => patchEvent(serie, { title: 'x' }, 'Europe/Lisbon'), /Wiederkehrende/);
});

test('XML: Namespaces mit beliebigen Präfixen', () => {
  const x = parseXml('<?xml version="1.0"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>/a/</D:href><D:propstat><D:prop><D:displayname>Privat &amp; Arbeit</D:displayname></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response></D:multistatus>');
  assert.equal(x.children[0].name, 'multistatus');
  assert.equal(x.children[0].children[0].children[1].children[0].children[0].text, 'Privat & Arbeit');
});

// ---------- CalDAV gegen einen Test-Server ----------
function fakeCaldav() {
  const objects = new Map(); // href -> { etag, data }
  let n = 1;
  objects.set('/cal/home/work/e1.ics', { etag: '"1"', data: buildEvent({ uid: 'e1', title: 'Team-Meeting', date: '2026-12-04', start: '09:00', end: '10:00' }, 'Europe/Lisbon') });
  objects.set('/cal/home/work/s1.ics', { etag: '"2"', data: ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:s1', 'SUMMARY:Standup', 'DTSTART:20261101T080000Z', 'DTEND:20261101T081500Z', 'RRULE:FREQ=DAILY', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') });
  const ms = (inner) => `<?xml version="1.0"?><x:multistatus xmlns:x="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav" xmlns:ic="http://apple.com/ns/ical/">${inner}</x:multistatus>`;
  const resp = (href, props) => `<x:response><x:href>${href}</x:href><x:propstat><x:prop>${props}</x:prop><x:status>HTTP/1.1 200 OK</x:status></x:propstat></x:response>`;
  const log = [];
  const server = http.createServer(async (req, res) => {
    const body = await new Promise((r) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => r(b)); });
    log.push(`${req.method} ${req.url}`);
    if (req.headers.authorization !== `Basic ${Buffer.from('anna@icloud.com:abcd-efgh-ijkl-mnop').toString('base64')}`) { res.writeHead(401); return res.end(); }
    const send = (status, text, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/xml', ...headers }); res.end(text); };
    if (req.method === 'PROPFIND' && req.url === '/') return send(207, ms(resp('/', '<x:current-user-principal><x:href>/principal/</x:href></x:current-user-principal>')));
    if (req.method === 'PROPFIND' && req.url === '/principal/') return send(207, ms(resp('/principal/', '<cal:calendar-home-set><x:href>/cal/home/</x:href></cal:calendar-home-set>')));
    if (req.method === 'PROPFIND' && req.url === '/cal/home/') {
      return send(207, ms(resp('/cal/home/', '<x:resourcetype><x:collection/></x:resourcetype>')
        + resp('/cal/home/work/', '<x:displayname>Arbeit</x:displayname><x:resourcetype><x:collection/><cal:calendar/></x:resourcetype><cal:supported-calendar-component-set><cal:comp name=\'VEVENT\'/></cal:supported-calendar-component-set><ic:calendar-color>#FF2968FF</ic:calendar-color><x:current-user-privilege-set><x:privilege><x:write/></x:privilege></x:current-user-privilege-set>')
        + resp('/cal/home/todo/', '<x:displayname>Erinnerungen</x:displayname><x:resourcetype><x:collection/><cal:calendar/></x:resourcetype><cal:supported-calendar-component-set><cal:comp name=\'VTODO\'/></cal:supported-calendar-component-set>')
        + resp('/cal/home/birthdays/', '<x:displayname>Geburtstage</x:displayname><x:resourcetype><x:collection/><cal:calendar/></x:resourcetype><x:current-user-privilege-set><x:privilege><x:read/></x:privilege></x:current-user-privilege-set>')));
    }
    if (req.method === 'REPORT') {
      if (/<c:expand/.test(body)) return send(501, ''); // Server kann keine Serien auflösen → Client macht es selbst
      const items = [...objects].filter(([h]) => h.startsWith(req.url)).map(([h, o]) => `<x:response><x:href>${h}</x:href><x:propstat><x:prop><x:getetag>${o.etag}</x:getetag><cal:calendar-data><![CDATA[${o.data}]]></cal:calendar-data></x:prop><x:status>HTTP/1.1 200 OK</x:status></x:propstat></x:response>`);
      return send(207, ms(items.join('')));
    }
    const o = objects.get(decodeURIComponent(req.url));
    if (req.method === 'GET') return o ? send(200, o.data, { 'Content-Type': 'text/calendar', ETag: o.etag }) : send(404, '');
    if (req.method === 'PUT') {
      if (req.headers['if-none-match'] === '*' && o) return send(412, '');
      if (req.headers['if-match'] && (!o || o.etag !== req.headers['if-match'])) return send(412, '');
      const etag = `"${++n}"`; objects.set(decodeURIComponent(req.url), { etag, data: body }); return send(o ? 204 : 201, '', { ETag: etag });
    }
    if (req.method === 'DELETE') { if (o && req.headers['if-match'] && o.etag !== req.headers['if-match']) return send(412, ''); objects.delete(decodeURIComponent(req.url)); return send(204, ''); }
    return send(405, '');
  });
  return { server, objects, log };
}

test('CalDAV: verbinden, Termine lesen (mit Serien), anlegen, ändern, löschen; Abo nur lesbar', async () => {
  const { server, objects } = fakeCaldav();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const ics = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/calendar' }); res.end(['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:f1', 'SUMMARY:Schulferien', 'DTSTART;VALUE=DATE:20261221', 'DTEND;VALUE=DATE:20270104', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')); });
  await new Promise((r) => ics.listen(0, '127.0.0.1', r));
  const state = { google: {} };
  const cal = createCalendar({ CALDAV_ALLOW_PRIVATE: '1' }, () => state);
  try {
    assert.equal(cal.configured, false);
    await assert.rejects(() => cal.discoverCaldav({ url: base, username: 'anna@icloud.com', password: 'falsch' }), /app-spezifisches Passwort/);
    const cals = await cal.discoverCaldav({ url: base, username: 'anna@icloud.com', password: 'abcd-efgh-ijkl-mnop' });
    assert.deepEqual(cals.map((c) => [c.name, c.writable, c.color]), [['Arbeit', true, '#FF2968'], ['Geburtstage', false, null]], 'Erinnerungs-Listen ausgelassen');
    state.caldav = { url: base, username: 'anna@icloud.com', password: 'abcd-efgh-ijkl-mnop', calendars: cals.map((c) => ({ ...c, enabled: true })) };
    assert.equal(cal.configured, true);
    assert.equal(cal.googleConfigured, false, 'Google-Aufgaben bleiben aus');
    assert.equal(cal.writeTarget(), `${base}cal/home/work/`);

    const { events } = await cal.listEvents('2026-12-04', '2026-12-06', 'Europe/Lisbon');
    const show = events.map((e) => `${e.date} ${e.start} ${e.title}${e.readonly ? ' (nur lesen)' : ''}`);
    assert.deepEqual(show, ['2026-12-04 08:00 Standup (nur lesen)', '2026-12-04 09:00 Team-Meeting', '2026-12-05 08:00 Standup (nur lesen)']);

    const made = await cal.createEvent({ title: 'Zahnarzt', date: '2026-12-05', start: '10:00' }, 'Europe/Lisbon');
    assert.equal(made.calendar, 'Arbeit');
    const after = (await cal.listEvents('2026-12-05', '2026-12-06', 'Europe/Lisbon')).events.map((e) => e.title);
    assert.ok(after.includes('Zahnarzt'), 'neuer Termin sofort sichtbar');

    await cal.updateEvent(made.id, { start: '11:00' }, 'Europe/Lisbon');
    const moved = (await cal.listEvents('2026-12-05', '2026-12-06', 'Europe/Lisbon')).events.find((e) => e.title === 'Zahnarzt');
    assert.equal(moved.start, '11:00'); assert.equal(moved.end, '12:00');

    const standup = events.find((e) => e.title === 'Standup');
    await assert.rejects(() => cal.updateEvent(standup.id, { start: '09:00' }, 'Europe/Lisbon'), /Serientermin/);
    await cal.deleteEvent(made.id);
    assert.ok(![...objects.values()].some((o) => /Zahnarzt/.test(o.data)), 'gelöscht');

    // Abo dazu: wird mit angezeigt, ist aber nur lesbar
    state.ics_feeds = [{ id: 'f', name: 'Schule', url: `http://127.0.0.1:${ics.address().port}/ferien.ics` }];
    const mix = (await cal.listEvents('2026-12-21', '2026-12-22', 'Europe/Lisbon')).events;
    const ferien = mix.find((e) => e.title === 'Schulferien');
    assert.ok(ferien && ferien.readonly && ferien.calendar === 'Schule');
    await assert.rejects(() => cal.deleteEvent(ferien.id), /nur gelesen/);
  } finally { server.close(); ics.close(); }
});

test('CalDAV: interne Adressen werden ohne Freigabe abgelehnt', async () => {
  const cal = createCalendar({}, () => ({}));
  await assert.rejects(() => cal.discoverCaldav({ url: 'http://127.0.0.1:1/', username: 'a', password: 'b' }), /Adresse|erlaubt|intern/i);
  await assert.rejects(() => cal.testIcs('http://192.168.1.10/cal.ics'), /Adresse|erlaubt|intern/i);
});
