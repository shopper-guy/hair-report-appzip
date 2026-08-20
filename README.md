# Hair Report — V1

Camera → AI → Hair Report → QR code, fully automated.

```
📸 Camera takes photo
  ↓
🖥️  Photo sent to server
  ↓
🧠 Claude (vision) analyzes 6 things:
    Frizz · Flakes · Split Ends · Hair Pattern · Density · Surface Damage
  ↓
📊 Structured Hair Report generated
  ↓
📱 Report shown on screen + QR code
    Customer scans QR → opens the same report on their own phone
```

## What's included

- `server.js` — Express backend. One endpoint calls Claude with the photo and a
  structured prompt, stores the resulting report, and generates a QR code that
  points to a shareable report URL.
- `public/index.html` — the kiosk/customer-facing screen: opens the camera,
  captures a photo, shows the report + QR code.
- `public/report.html` — the page a customer lands on after scanning the QR
  code (mobile-friendly, fetches the same report by id).
- `data/reports.json` — simple file-based store for V1 (swap for a real DB
  before scaling, see "Going to production" below).

## Setup

```bash
cd hair-report-app
npm install
cp .env.example .env
# edit .env and add your ANTHROPIC_API_KEY
npm start
```

Open `http://localhost:3000` on the kiosk device (a tablet/laptop with a
camera works well). On first load, allow camera access.

> The report URL embedded in the QR code uses whatever host/port the request
> came in on. For customers to scan and open it on their **own** phone, the
> kiosk must be reachable from their phone — either deploy it to a public host
> (see below) or run both devices on the same Wi-Fi and use the kiosk
> machine's LAN IP instead of `localhost`.

## Deploying so QR codes work for real customers

Any small Node host works — Render, Railway, Fly.io, a $5 VPS, etc.

1. Push this folder to a git repo.
2. Deploy it, setting the `ANTHROPIC_API_KEY` environment variable in the
   host's dashboard (never commit your real key).
3. Open the deployed URL on the in-store kiosk/tablet. QR codes will now
   encode the public URL automatically, so any customer's phone can scan and
   view.

## How the AI analysis works

`server.js` sends the captured photo to Claude as an image content block,
along with a prompt that asks for exactly 6 fields plus a summary and tips,
returned as JSON only. The server parses that JSON, so the output is fully
structured — nothing is inferred client-side.

You can tune the assessment behavior by editing `HAIR_ANALYSIS_PROMPT` in
`server.js` — e.g. add stricter grading rubrics, tie ratings to specific
product recommendations, or add a 7th attribute.

## Turning this into an .apk

An APK needs to be *built* by Android tooling — it can't be generated as a
plain file the way the report/QR code can. The project now includes a
`manifest.json`, icons, and a service worker so it qualifies as an installable
PWA, which is the fastest route to a real APK. Two options, easiest first:

### Option A — PWABuilder (no coding, ~10 min)

1. Deploy the app to a public **HTTPS** URL first (Render, Railway, Fly.io,
   your own domain + reverse proxy, etc.) — camera access and installability
   both require HTTPS, and PWABuilder needs a live URL to scan.
2. Go to **https://www.pwabuilder.com**, paste your deployed URL, and click
   **Start**. It will read `manifest.json` and confirm the PWA checks pass.
3. Click **Package for stores → Android**. Choose "Trusted Web Activity" —
   this wraps your live site in a real Android app shell that opens in its
   own window, gets a real launcher icon, and can use the device camera.
4. Download the generated package. It gives you a signed (or unsigned, your
   choice) `.apk` / `.aab` you can sideload or upload to the Play Store.

This is the right choice if you're okay with the app essentially being "your
website in an app wrapper" — which is fine here since the app already needs
a live network connection to reach Claude for analysis anyway.

### Option B — Capacitor (more control, native camera API)

Better if you want tighter camera integration, offline splash screens, or
plan to publish seriously.

```bash
npm install -g @capacitor/cli
cd hair-report-app
npm install @capacitor/core @capacitor/android
npx cap init "Hair Report" "com.yourcompany.hairreport" --web-dir public
npx cap add android
npx cap open android
```

That last command opens the project in **Android Studio** (you'll need to
install it — free, from developer.android.com). From there: `Build → Build
Bundle(s)/APK(s) → Build APK(s)`. Android Studio handles signing and gives
you a `.apk` in `android/app/build/outputs/apk/`.

Either way, once you're deployed publicly, the QR-code flow keeps working
unchanged — the app inside the APK is just a window onto the same server.

## Onboarding a new barbershop

Each shop gets its own link so you can count their scans and bill them.

1. Open `data/shops.json` and add an entry, or POST it via the admin API:
   ```
   POST /api/admin/shops?key=YOUR_ADMIN_KEY
   { "id": "shop2", "name": "New Cuts Salon", "monthlyFee": 500 }
   ```
2. Give that shop this link to bookmark on their kiosk tablet/phone:
   ```
   https://your-deployed-url/?shop=shop2
   ```
3. Every scan from that link is tagged with `shop2` automatically.

## Checking usage for billing

Visit `https://your-deployed-url/admin`, enter your `ADMIN_KEY` (set in
`.env`/Secrets), and you'll see scans-this-month and all-time per shop —
enough to send each owner an invoice at the end of the month.

## Going to production (V2+ ideas)

- **Storage**: replace the `data/reports.json` file with Postgres/SQLite/etc.
  so reports survive restarts and scale past a single process.
- **Image storage**: currently only the report (not the photo) is persisted.
  If you want "before/after" tracking, store the photo too (S3/Cloud Storage)
  with the customer's consent.
- **Auth/privacy**: report IDs are unguessable but not access-controlled.
  Add expiry (auto-delete after N days) and/or a PIN if reports contain
  anything sensitive.
- **Multi-photo capture**: ask for 2-3 angles (crown, front, back) and average
  or cross-check the AI's assessment for more reliable density/damage scores.
- **Kiosk hardening**: add a "Start New Scan" idle timeout, and disable
  right-click/back navigation if running on a public-facing tablet.
- **Analytics**: log aggregate (anonymized) results to spot trends — e.g. what
  % of customers show high frizz — to guide retail merchandising.
- **Disclaimers**: this is a cosmetic/informational tool, not a medical
  diagnosis. Consider adding a short disclaimer on the report screen if flakes
  are rated "High" (could indicate a scalp condition worth seeing a
  dermatologist about).
