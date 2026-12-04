<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/logo-dark.svg">
    <img src="public/logo.svg" width="88" alt="Mein Tag">
  </picture>
</p>

<h1 align="center">Mein Tag</h1>

<p align="center">
  <b>Ein ruhiger Tagesplaner mit KI, für ADHS-Köpfe und alle, die zu viel jonglieren.</b><br>
  Selbst gehostet · installierbar auf Handy und Computer · ohne npm-Abhängigkeiten
</p>

<p align="center">
  <a href="README.md">English</a> · <b>Deutsch</b>
</p>

<p align="center">
  <a href="https://assistant.annikafriese.de/?lang=de">Website</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#weitere-konten-einladen">Konten für andere</a> ·
  <a href="LICENSE">MIT-Lizenz</a>
</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="public/site/de-chat-dark.webp"><img src="public/site/de-chat.webp" width="250" alt="Gedanken im Chat abladen"></picture>
  &nbsp;
  <picture><source media="(prefers-color-scheme: dark)" srcset="public/site/de-brief-dark.webp"><img src="public/site/de-brief.webp" width="250" alt="Der Morgenbrief mit Wetter und Tagesplan"></picture>
  &nbsp;
  <picture><source media="(prefers-color-scheme: dark)" srcset="public/site/de-today-dark.webp"><img src="public/site/de-today.webp" width="250" alt="Die Übersicht für heute"></picture>
</p>

> Die englische Fassung dieser Anleitung steht in der [README.md](README.md).

---

## So funktioniert's

1. **Gedanken abladen.** Schreib oder sprich einfach, was dir im Kopf herumgeht, Tippfehler inklusive. Mein Tag sortiert es in Termine, Aufgaben, Routinen und Geburtstage und zeigt unter jeder Antwort, was gespeichert wurde.
2. **Morgenbrief.** Jeden Morgen eine Karte mit kurzer Einleitung, Wetter, deinen Terminen als Zeitleiste und nur so vielen Aufgaben, wie realistisch dazwischen passen.
3. **Neu einplanen.** Was heute nicht passt, bekommt einen konkreten neuen Tag statt eines roten Zählers. Ein Tipp auf „Ja, so eintragen“, fertig.
4. **Übersicht.** Termine, Aufgaben und Routinen des Tages in der Reihenfolge des Briefs, zum Abhaken, Verschieben und Ergänzen.

## Funktionen

**Planen**
- Chat mit Kennenlernen (Onboarding), Spracheingabe und Werkzeugen zum Speichern und Ändern
- Morgenbrief als Push und als Karte: Wetter mit Temperaturen, Tagesplan als Zeitleiste, „Neu einplanen“, Ziele & Routinen, Vorausschau, Nachrichten, auf Wunsch ein Gedanke für den Tag
- Übersicht mit Tagesansicht (vor- und zurückblättern), nächste 7 Tage, „Später“, „Ohne Datum“, Routinen, Erledigtes; Menü „Neu“ für Aufgabe, Termin, Routine, Ziel oder Hobby
- Begleitung: Erinnerungen zur Uhrzeit, Hinweise zu fälligen Aufgaben, Abend-Check-in, Wochenplanung, Fokus-Modus
- Mit „Passt“ / „Besser machen“ unter dem Brief lernt die Assistenz deinen Stil

**Kalender und Aufgaben**
- Google Kalender (lesen, anlegen, ändern, löschen) und Google Aufgaben im Zwei-Wege-Abgleich, mit einer zweiten Liste nur für heute (für das Homescreen-Widget)
- Apple-Kalender (iCloud) und andere CalDAV-Server (Nextcloud, Fastmail, mailbox.org …), lesen und schreiben
- Kalender-Abos (.ics / webcal), z. B. Schulferien, nur lesen

**Rund um deinen Ort**
- Wetter für mehrere Orte ([open-meteo.com](https://open-meteo.com))
- Feiertage: Portugal inkl. Madeira/Azoren, Deutschland, alle anderen Länder über [date.nager.at](https://date.nager.at)
- Unwetterwarnungen vom zuständigen Dienst: DWD (über [Bright Sky](https://brightsky.dev)), IPMA, NWS, Met Office, [MeteoAlarm](https://meteoalarm.org) für weitere europäische Länder, INMET (experimentell)
- Nachrichten der großen öffentlichen Sender passend zu deinem Land (tagesschau, ORF, SRF, RTP, BBC, NPR, CBC, ABC u. a.), dazu eigene RSS-Feeds

**App**
- Sechs Sprachen: Deutsch, Englisch, Spanisch, Französisch, Italienisch, Portugiesisch
- Auf dem Handy eine App mit Navigation unten, auf dem Computer eine eigene Desktop-Ansicht mit Seitenleiste und der Übersicht neben dem Chat
- Hell, dunkel oder wie das Gerät; Schriften lokal, keine externen Dienste beim Laden
- KI-Anbieter umschaltbar (Claude oder DeepSeek), Modell pro Aufgabe wählbar, Kostenschätzung pro Monat
- Website mit Anmeldefenster unter `/`, die App unter `/app`, dazu Datenschutz, Nutzungsbedingungen und ein Support-Formular

## Was du brauchst

- Einen kleinen Linux-Server (z. B. Ubuntu-VPS) mit **Node.js 22+**
- Eine **(Sub-)Domain** mit HTTPS (Push-Benachrichtigungen gehen nur über HTTPS)
- Einen API-Schlüssel von [Anthropic](https://console.anthropic.com) oder [DeepSeek](https://platform.deepseek.com)
- Optional: ein Google-Konto, ein iCloud-Konto, ein Mail-Postfach für das Support-Formular

## Installation

1. **Code holen und einrichten**
   ```bash
   sudo apt-get install -y git rsync
   git clone https://github.com/anf0081/mein-tag.git
   cd mein-tag
   bash deploy/install.sh
   ```
   Das Skript legt den Systembenutzer `meintag` an, kopiert die App nach `/opt/meintag` und richtet den Dienst ein.

2. **Einstellungen** in `sudo nano /opt/meintag/.env` (Vorlage: [`.env.example`](.env.example)), danach `sudo systemctl restart meintag`.

3. **HTTPS**
   - Mit **Caddy** (Zertifikat automatisch):
     ```bash
     sudo apt-get install -y caddy
     sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
     sudo nano /etc/caddy/Caddyfile   # Domain eintragen
     sudo systemctl reload caddy
     ```
   - Mit **nginx**: `deploy/nginx-meintag.conf` nach `/etc/nginx/sites-available/` kopieren, Domain eintragen, aktivieren, dann `sudo certbot --nginx -d deine-domain`.
   - Ports 80 und 443 öffnen, Port 8080 bleibt zu.

4. **Loslegen**: Deine Domain öffnen, oben rechts **Anmelden**. Auf dem Handy die App installieren (Android/Chrome: Menü ⋮ → *App installieren*, iPhone/Safari: Teilen → *Zum Home-Bildschirm*), unter **Über dich** die Benachrichtigungen einschalten und im Chat das Kennenlernen starten.

**Update**: `cd mein-tag && git pull && bash deploy/install.sh && sudo systemctl restart meintag`. Die `.env` und die Daten in `/opt/meintag/data` bleiben erhalten.

**Logs**: `sudo journalctl -u meintag -f`

**Backup**: Täglich unter `/opt/meintag/data/backups/` (14 Tage). Zum Wiederherstellen: `sudo systemctl stop meintag`, Datei nach `/opt/meintag/data/state.json` kopieren, `sudo chown meintag:meintag` darauf, `sudo systemctl start meintag`.

## Einstellungen (.env)

| Variable | Wofür |
|---|---|
| `APP_PASSWORD` | Passwort der Besitzerin (lang und zufällig) |
| `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY` | KI-Anbieter und Schlüssel (lassen sich auch in der App eintragen) |
| `CLAUDE_MODEL`, `BRIEF_MODEL`, `ONBOARDING_MODEL`, `DEEPSEEK_*` | Modelle pro Aufgabe (optional) |
| `MAX_ACCOUNTS` | Höchstzahl eingeladener Konten (Standard 10) |
| `TZ`, `HOST`, `PORT`, `DATA_FILE` | Zeitzone, Adresse, Port, Datenablage |
| `TRUST_PROXY`, `COOKIE_SECURE`, `PUBLIC_URL` | Betrieb hinter Caddy/nginx; für lokale Tests `0` |
| `PRIVACY_OPERATOR`, `PRIVACY_CONTACT`, `PRIVACY_SERVER_LOCATION` | Angaben auf Datenschutzseite und Website |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional, sonst in der App eingeben |
| `GOOGLE_TASKS`, `GOOGLE_TODAY`, `GOOGLE_TASKLIST`, `GOOGLE_TODAY_LIST` | Aufgaben-Abgleich; Listennamen folgen sonst der App-Sprache |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SUPPORT_EMAIL` | Support-Anfragen per Mail |
| `NEWS_ENABLED` | Nachrichten im Brief (1/0) |
| `CALDAV_ALLOW_PRIVATE` | CalDAV-Server im Heimnetz erlauben |

## Google Kalender und Aufgaben

In der App unter **Über dich → Verbunden → Verbinden**. Der Dialog führt durch die einmalige Einrichtung in der [Google Cloud Console](https://console.cloud.google.com):

1. Projekt anlegen, **Google Calendar API** und **Google Tasks API** aktivieren.
2. OAuth-Zustimmungsbildschirm einrichten (Typ „Extern“) und veröffentlichen, damit die Verbindung nicht nach 7 Tagen abläuft. Als Startseite und Datenschutz-Link eignen sich `https://deine-domain/` und `https://deine-domain/privacy`.
3. Anmeldedaten → OAuth-Client vom Typ **Webanwendung** mit der Weiterleitungs-Adresse, die die App anzeigt.
4. Client-ID und Clientschlüssel in der App einfügen, „Weiter zu Google“, Zugriff erlauben.

Solange die App bei Google nicht geprüft ist, erscheint die Warnung „Google hat diese App nicht überprüft“: *Erweitert → Weiter zu …*. Eingeladene Konten nutzen deine Google-App und verbinden ihr eigenes Google-Konto.

## Weitere Konten einladen

Freundinnen und Freunde bekommen ein eigenes Konto auf deinem Server, ohne etwas zu installieren.

1. **Über dich → Konten**: Name eintragen, **Einladen**, Link per Messenger schicken.
2. Die Person legt Benutzernamen und Passwort fest und landet direkt im Kennenlernen.
3. KI: Entweder trägt sie unter **Über dich → KI** einen eigenen Schlüssel ein, oder du schaltest bei ihrem Konto **„Nutzt meinen KI-Schlüssel“** ein.

**Geteilter KI-Schlüssel**
- Dein Schlüssel bleibt auf dem Server und ist für sie nie sichtbar. Es gelten dein Anbieter und deine Modelle.
- Limits pro Konto: Kosten pro Tag und pro Monat, Nachrichten pro Tag (Standard 0,50 $, 5 $, 40). Den Verbrauch siehst du bei jedem Konto, sie selbst sieht, wie viel vom Tag noch übrig ist.
- Auf deinem Schlüssel hilft die Assistenz nur bei Alltag und Planung und lehnt alles andere freundlich ab. Nachrichten sind auf 1500 Zeichen begrenzt.
- Ist ein Limit erreicht, sagt der Chat das freundlich, und der Brief kommt in der einfachen Fassung ohne KI.
- Trägt sie später einen eigenen Schlüssel ein, nutzt sie automatisch diesen.
- Tipp: Leg beim Anbieter einen eigenen Schlüssel für Mein Tag mit Ausgabenlimit an (bei Anthropic über einen Workspace mit Spend Limit).

**Sicherheit**: keine offene Registrierung, Einladungslinks gelten einmal und 7 Tage, Fehlversuche sind pro IP und Benutzername begrenzt, Passwörter mit scrypt. Getrennt pro Konto: alle Daten (`data/users/<id>/`), Schlüssel und Kosten, Google-Verbindung, Push-Geräte. Konten lassen sich deaktivieren oder samt Daten löschen. Als Betreiberin hast du technisch Zugriff auf die Daten auf deinem Server – sag das den Leuten ehrlich.

## Website und Support

- `/` ist die Website (Englisch oder Deutsch nach Browsersprache, `?lang=de` / `?lang=en`), „Anmelden“ oben rechts öffnet ein Anmeldefenster, die App liegt unter `/app`.
- `/privacy`, `/datenschutz`, `/terms`: Datenschutz und Nutzungsbedingungen, gefüllt aus `PRIVACY_*` in der `.env`.
- `/support` (auch `/hilfe`): Kontaktformular mit Spam-Schutz. Anfragen landen in `data/support/` und, wenn `SMTP_*` gesetzt ist, per Mail bei dir. „Antworten“ geht direkt an die Person.

Die Bilder der Website sind echte App-Screenshots mit Testdaten (`public/site/`).

## Lokal ausprobieren

```bash
cp .env.example .env     # APP_PASSWORD, API-Schlüssel; dazu COOKIE_SECURE=0 und TRUST_PROXY=0
npm start                # http://127.0.0.1:8080
npm run cli              # Chat im Terminal
npm test                 # Tests (ohne Netzwerk)
```

## Kosten

Die KI wird nach Verbrauch abgerechnet. Mit DeepSeek sind das typischerweise wenige Cent bis ein, zwei Euro im Monat, mit Claude Sonnet mehr. Das Kennenlernen am Anfang braucht am meisten. Die App zeigt die geschätzten Kosten unter **Über dich**. Wetter, Nachrichten, Warnungen und Push sind kostenlos.

## Datenschutz

- Alle Daten liegen in `data/state.json` auf deinem Server (Dateirechte 600), eingeladene Konten in `data/users/<id>/state.json`. API-Schlüssel werden nie an den Browser zurückgegeben.
- Chat-Inhalte gehen an den gewählten KI-Anbieter, Kalender- und Aufgabendaten an Google bzw. deinen CalDAV-Anbieter. Ortskoordinaten gehen an open-meteo.com und je nach Land an Bright Sky (DWD) oder den NWS.
- Google-Nutzerdaten werden nur für die Kalender- und Aufgabenfunktionen genutzt, nicht verkauft, nicht für Werbung und nicht zum Trainieren von KI-Modellen (Limited Use).
- Committe niemals deine `.env` oder den Ordner `data/` (beides steht in `.gitignore`).

## Aufbau

Keine npm-Abhängigkeiten, nur Node.js-Bordmittel.

| Datei | Aufgabe |
|---|---|
| `src/index.js`, `src/app.js` | Start; setzt Besitzerin und eingeladene Konten zusammen |
| `src/instance.js` | Ein Konto: Zustand, Kalender, Bot, Zeitplan, geteilter KI-Zugang |
| `src/accounts.js`, `src/router.js` | Konten, Einladungen, Sitzungen; Website unter `/`, App unter `/app` |
| `src/web.js`, `src/site.js` | API eines Kontos; öffentliche Seiten mit gemeinsamem Kopf, Fuß und Anmeldefenster |
| `src/bot.js`, `src/schedule.js` | Nachrichtenfluss, Zeitplan für Brief, Erinnerungen, Check-ins |
| `src/chat.js`, `src/tools.js` | KI-Chat mit Werkzeugen zum Speichern |
| `src/brief.js` | Morgenbrief (festes Format, siehe unten) |
| `src/claude.js`, `src/usage.js` | KI-Anbieter (Claude, DeepSeek), Kosten und Limits |
| `src/tasks.js` | Google Aufgaben |
| `src/calendar.js`, `src/caldav.js`, `src/ical.js` | Kalender: Google, iCloud/CalDAV, .ics-Abos |
| `src/support.js`, `src/mail.js` | Support-Formular, Mailversand (SMTP) |
| `src/push.js` | Web Push (VAPID, RFC 8291) |
| `src/weather.js`, `src/news.js`, `src/warnings.js`, `src/holidays.js` | Wetter, Nachrichten, Unwetterwarnungen, Feiertage |
| `src/i18n.js`, `public/i18n*.js` | Übersetzungen (Server und Oberfläche) |
| `public/` | App-Oberfläche (PWA), Website, Screenshots |
| `deploy/` | systemd-Dienst, Caddy/nginx, Installationsskript |

**Format des Morgenbriefs**: Die KI schreibt den Brief als Text in einem festen Format, die App zeichnet daraus die Karte. Jeder Abschnitt beginnt mit einer Zeile, auf der nur seine Kennung steht (`[wetter]`, `[plan]`, `[neu]`, `[ziele]`, `[merken]`, `[vorschau]`, `[news]`, `[zitat]`); die Überschrift setzt die App. Planzeilen folgen dem Schema `- 09:30–10:15 [termin] Titel @ Ort · Hinweis {e1}`, wobei `{e1}`, `{a3}`, `{r2}` die Einträge eindeutig kennzeichnen. So erkennt die App, was schon eingeplant ist. Details stehen in `BRIEF_SYSTEM` in `src/brief.js`.

## Mitmachen

Fehler und Ideen gern als Issue, Pull Requests bitte mit Test (`npm test`). Besonders willkommen: weitere Warndienste (z. B. Kanada, Australien, Neuseeland), Nachrichtenquellen und Feiertage (`src/warnings.js`, `src/news.js`, `src/holidays.js`) sowie Verbesserungen an den Übersetzungen (`public/i18n-dict.js`, `public/i18n-more.js`, `src/i18n.js`).

## Lizenz

[MIT](LICENSE) © 2026 Annika Friese
