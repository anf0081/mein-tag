<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/logo-dark.svg">
    <img src="public/logo.svg" width="88" alt="Mein Tag">
  </picture>
</p>

<h1 align="center">Mein Tag</h1>

<p align="center">
  <b>A calm AI day planner for ADHD brains and everyone who juggles too much.</b><br>
  Self-hosted · installable on phone and desktop · zero npm dependencies
</p>

<p align="center">
  <b>English</b> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <a href="https://assistant.annikafriese.de">Website</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#inviting-other-people">Accounts for others</a> ·
  <a href="LICENSE">MIT license</a>
</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="public/site/en-chat-dark.webp"><img src="public/site/en-chat.webp" width="250" alt="A brain dump in the chat"></picture>
  &nbsp;
  <picture><source media="(prefers-color-scheme: dark)" srcset="public/site/en-brief-dark.webp"><img src="public/site/en-brief.webp" width="250" alt="The morning brief with weather and day plan"></picture>
  &nbsp;
  <picture><source media="(prefers-color-scheme: dark)" srcset="public/site/en-today-dark.webp"><img src="public/site/en-today.webp" width="250" alt="Today's overview"></picture>
</p>

*Mein Tag* is German for "my day". The app speaks English, German, Spanish, French, Italian and Portuguese.

---

## How it works

1. **Brain dump.** Type or say whatever is on your mind, typos and all. Mein Tag sorts it into appointments, tasks, routines and birthdays, and shows under every reply exactly what it saved.
2. **Morning brief.** Every morning a card with a short intro, the weather, your appointments as a timeline and only as many tasks as realistically fit around them.
3. **Reschedule.** Whatever doesn't fit today gets a concrete new day instead of a red counter. One tap on "Yes, add it like that" and it's done.
4. **Overview.** Today's appointments, tasks and routines in the order of the brief, ready to tick off, move or add to.

## Features

**Planning**
- Chat with a getting-to-know-you onboarding, voice input and tools to save and change things
- Morning brief as a push notification and as a card: weather with temperatures, day plan as a timeline, rescheduling, goals & routines, looking ahead, news, and a thought for the day if you want one
- Overview with a day view (browse back and forth), next 7 days, later, no date, routines and done; a "New" menu for task, appointment, routine, goal or hobby
- Companion features: reminders at a set time, nudges for due tasks, evening check-in, weekly planning, focus mode
- "Good" / "Improve" under the brief teaches the assistant your style

**Calendars and tasks**
- Google Calendar (read, create, change, delete) and Google Tasks with two-way sync, plus a second list just for today (for the home screen widget)
- Apple Calendar (iCloud) and other CalDAV servers (Nextcloud, Fastmail, mailbox.org …), read and write
- Calendar subscriptions (.ics / webcal), e.g. school holidays, read only

**Everything follows your location**
- Weather for several places ([open-meteo.com](https://open-meteo.com))
- Public holidays: Portugal incl. Madeira/Azores, Germany, all other countries via [date.nager.at](https://date.nager.at)
- Severe weather warnings from the responsible service: DWD (via [Bright Sky](https://brightsky.dev)), IPMA, NWS, Met Office, [MeteoAlarm](https://meteoalarm.org) for further European countries, INMET (experimental)
- News from the big public broadcasters of your country (BBC, NPR, CBC, ABC, RNZ, RTÉ, tagesschau, ORF, SRF, RTP and more), plus your own RSS feeds

**App**
- Six languages: English, German, Spanish, French, Italian, Portuguese
- On the phone an app with bottom navigation, on the computer a proper desktop layout with a sidebar and the overview next to the chat
- Light, dark or follow the device; fonts are served locally, no external services on page load
- AI provider switchable (Claude or DeepSeek), model per task, monthly cost estimate
- Website with a sign-in dialog at `/`, the app at `/app`, plus privacy policy, terms and a support form

## Requirements

- A small Linux server (e.g. an Ubuntu VPS) with **Node.js 22+**
- A **(sub)domain** with HTTPS (push notifications only work over HTTPS)
- An API key from [Anthropic](https://console.anthropic.com) or [DeepSeek](https://platform.deepseek.com)
- Optional: a Google account, an iCloud account, a mailbox for the support form

## Installation

1. **Get the code and set it up**
   ```bash
   sudo apt-get install -y git rsync
   git clone https://github.com/anf0081/mein-tag.git
   cd mein-tag
   bash deploy/install.sh
   ```
   The script creates the system user `meintag`, copies the app to `/opt/meintag` and sets up the service.

2. **Settings** in `sudo nano /opt/meintag/.env` (template: [`.env.example`](.env.example), comments in German), then `sudo systemctl restart meintag`.

3. **HTTPS**
   - With **Caddy** (certificate is fetched automatically):
     ```bash
     sudo apt-get install -y caddy
     sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
     sudo nano /etc/caddy/Caddyfile   # enter your domain
     sudo systemctl reload caddy
     ```
   - With **nginx**: copy `deploy/nginx-meintag.conf` to `/etc/nginx/sites-available/`, enter your domain, enable it, then `sudo certbot --nginx -d your-domain`.
   - Open ports 80 and 443, keep port 8080 closed.

4. **Get started**: open your domain and click **Sign in** in the top right. Install the app on your phone (Android/Chrome: menu ⋮ → *Install app*, iPhone/Safari: Share → *Add to Home Screen*), turn on notifications under **About you** and start the onboarding in the chat.

**Update**: `cd mein-tag && git pull && bash deploy/install.sh && sudo systemctl restart meintag`. Your `.env` and your data in `/opt/meintag/data` are kept.

**Logs**: `sudo journalctl -u meintag -f`

**Backups**: daily in `/opt/meintag/data/backups/` (14 days). To restore: `sudo systemctl stop meintag`, copy the file to `/opt/meintag/data/state.json`, `sudo chown meintag:meintag` on it, `sudo systemctl start meintag`.

## Settings (.env)

| Variable | Purpose |
|---|---|
| `APP_PASSWORD` | The owner's password (long and random) |
| `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY` | AI provider and keys (can also be entered in the app) |
| `CLAUDE_MODEL`, `BRIEF_MODEL`, `ONBOARDING_MODEL`, `DEEPSEEK_*` | Models per task (optional) |
| `MAX_ACCOUNTS` | Maximum number of invited accounts (default 10) |
| `TZ`, `HOST`, `PORT`, `DATA_FILE` | Time zone, address, port, data location |
| `TRUST_PROXY`, `COOKIE_SECURE`, `PUBLIC_URL` | Running behind Caddy/nginx; set to `0` for local testing |
| `PRIVACY_OPERATOR`, `PRIVACY_CONTACT`, `PRIVACY_SERVER_LOCATION` | Details shown on the privacy page and website |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional, otherwise entered in the app |
| `GOOGLE_TASKS`, `GOOGLE_TODAY`, `GOOGLE_TASKLIST`, `GOOGLE_TODAY_LIST` | Task sync; list names otherwise follow the app language |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SUPPORT_EMAIL` | Support requests by e-mail |
| `NEWS_ENABLED` | News in the brief (1/0) |
| `CALDAV_ALLOW_PRIVATE` | Allow CalDAV servers on your home network |

## Google Calendar and Tasks

In the app under **About you → Connected → Connect**. The dialog walks you through the one-time setup in the [Google Cloud Console](https://console.cloud.google.com):

1. Create a project, enable the **Google Calendar API** and the **Google Tasks API**.
2. Set up the OAuth consent screen (type "External") and publish it so the connection doesn't expire after 7 days. `https://your-domain/` and `https://your-domain/privacy` work as homepage and privacy policy links.
3. Credentials → OAuth client of type **Web application** with the redirect address the app shows you.
4. Paste the client ID and client secret into the app, "Continue to Google", allow access.

Until your app is verified by Google, you'll see the warning "Google hasn't verified this app": *Advanced → Go to …*. Invited accounts use your Google app and connect their own Google account.

## Inviting other people

Friends can get their own account on your server without installing anything.

1. **About you → Accounts**: enter a name, **Invite**, send the link via messenger.
2. The person picks a username and password and lands straight in the onboarding.
3. AI: either they enter their own key under **About you → AI**, or you switch on **"Uses my AI key"** for their account.

**Shared AI key**
- Your key stays on the server and is never visible to them. Your provider and models apply.
- Limits per account: cost per day and per month, messages per day (default $0.50, $5, 40). You see each account's usage, they see how much of today's allowance is left.
- On your key the assistant only helps with everyday planning and politely declines everything else. Messages are limited to 1500 characters.
- When a limit is reached, the chat says so kindly and the brief arrives in the simple version without AI.
- If they later enter their own key, it's used automatically.
- Tip: create a separate key for Mein Tag with a spending cap at your provider (with Anthropic, a workspace with a spend limit).

**Security**: no open sign-up, invite links work once and for 7 days, failed attempts are rate-limited per IP and username, passwords are hashed with scrypt. Separate per account: all data (`data/users/<id>/`), keys and costs, Google connection, push devices. Accounts can be disabled or deleted including their data. As the operator you technically have access to the data on your server, so be honest about that.

## Website and support

- `/` is the website (English or German depending on the browser, `?lang=en` / `?lang=de`). "Sign in" in the top right opens a sign-in dialog, the app lives at `/app`.
- `/privacy`, `/datenschutz`, `/terms`: privacy policy and terms, filled from `PRIVACY_*` in the `.env`.
- `/support` (also `/hilfe`): contact form with spam protection. Requests are stored in `data/support/` and, if `SMTP_*` is set, e-mailed to you. "Reply" goes straight to the person.

The images on the website are real app screenshots with test data (`public/site/`).

## Running it locally

```bash
cp .env.example .env     # APP_PASSWORD, API key; plus COOKIE_SECURE=0 and TRUST_PROXY=0
npm start                # http://127.0.0.1:8080
npm run cli              # chat in the terminal
npm test                 # tests (no network needed)
```

## Costs

The AI is billed by usage. With DeepSeek that's typically a few cents to one or two euros a month, more with Claude Sonnet. The onboarding at the start uses the most. The app shows the estimated cost under **About you**. Weather, news, warnings and push are free.

## Privacy

- All data lives in `data/state.json` on your server (file mode 600), invited accounts in `data/users/<id>/state.json`. API keys are never sent back to the browser.
- Chat content goes to the chosen AI provider, calendar and task data to Google or your CalDAV provider. Location coordinates go to open-meteo.com and, depending on the country, to Bright Sky (DWD) or the NWS.
- Google user data is only used for the calendar and task features, never sold, never used for advertising and not used to train AI models (Limited Use).
- Never commit your `.env` or the `data/` folder (both are in `.gitignore`).

## Architecture

No npm dependencies, just Node.js built-ins. Code comments are in German.

| File | Purpose |
|---|---|
| `src/index.js`, `src/app.js` | Startup; puts together the owner and the invited accounts |
| `src/instance.js` | One account: state, calendar, bot, schedule, shared AI access |
| `src/accounts.js`, `src/router.js` | Accounts, invites, sessions; website at `/`, app at `/app` |
| `src/web.js`, `src/site.js` | An account's API; public pages with shared header, footer and sign-in dialog |
| `src/bot.js`, `src/schedule.js` | Message flow, schedule for the brief, reminders, check-ins |
| `src/chat.js`, `src/tools.js` | AI chat with tools for saving things |
| `src/brief.js` | Morning brief (fixed format, see below) |
| `src/claude.js`, `src/usage.js` | AI providers (Claude, DeepSeek), costs and limits |
| `src/tasks.js` | Google Tasks |
| `src/calendar.js`, `src/caldav.js`, `src/ical.js` | Calendars: Google, iCloud/CalDAV, .ics subscriptions |
| `src/support.js`, `src/mail.js` | Support form, sending mail (SMTP) |
| `src/push.js` | Web Push (VAPID, RFC 8291) |
| `src/weather.js`, `src/news.js`, `src/warnings.js`, `src/holidays.js` | Weather, news, severe weather warnings, holidays |
| `src/i18n.js`, `public/i18n*.js` | Translations (server and interface) |
| `public/` | App interface (PWA), website, screenshots |
| `deploy/` | systemd service, Caddy/nginx, install script |

**Morning brief format**: the AI writes the brief as text in a fixed format, and the app draws the card from it. Every section starts with a line containing only its tag (`[wetter]`, `[plan]`, `[neu]`, `[ziele]`, `[merken]`, `[vorschau]`, `[news]`, `[zitat]`); the app adds the heading in the user's language. Plan lines follow the pattern `- 09:30–10:15 [termin] Title @ Place · Note {e1}`, where `{e1}`, `{a3}`, `{r2}` identify each entry uniquely, so the app knows what is already planned. Details are in `BRIEF_SYSTEM` in `src/brief.js`.

## Contributing

Bugs and ideas are welcome as issues, pull requests please with a test (`npm test`). Especially welcome: more weather warning services (e.g. Canada, Australia, New Zealand), news sources and holidays (`src/warnings.js`, `src/news.js`, `src/holidays.js`), and improvements to the translations (`public/i18n-dict.js`, `public/i18n-more.js`, `src/i18n.js`).

## License

[MIT](LICENSE) © 2026 Annika Friese
