import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalendar } from '../src/calendar.js';
import { placeLabel } from '../src/weather.js';

test('in der App verbundenes Google-Konto hat Vorrang vor GOOGLE_REFRESH_TOKEN', () => {
  const state = { google: { refresh_token: 'app-token' } };
  const cal = createCalendar({ GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', GOOGLE_REFRESH_TOKEN: 'env-token' }, () => state);
  assert.equal(cal.creds().refresh, 'app-token');
  state.google = {};
  assert.equal(cal.creds().refresh, 'env-token');
});

test('eingeladene Konten erkennen die geteilte Google-App', () => {
  const cal = createCalendar({ __googleClient: () => ({ id: 'srv', secret: 'x' }) }, () => ({ google: {} }));
  assert.equal(cal.creds().shared_app, true);
  const own = createCalendar({ __googleClient: () => ({ id: 'srv', secret: 'x' }) }, () => ({ google: { client_id: 'a', client_secret: 'b' } }));
  assert.equal(own.creds().shared_app, false);
});

test('Land im Ortsnamen folgt der App-Sprache', () => {
  const loc = { name: 'Los Angeles, Vereinigte Staaten', country_code: 'US' };
  assert.equal(placeLabel(loc, 'en'), 'Los Angeles, United States');
  assert.equal(placeLabel(loc, 'fr'), 'Los Angeles, États-Unis');
  assert.equal(placeLabel({ name: 'Machico' }, 'en'), 'Machico');
});
