// server.js
// Hair Report V1: Camera photo -> Claude vision analysis -> Report -> QR code
//
// Flow:
//   POST /api/analyze   { image: "data:image/jpeg;base64,..." }
//     -> calls Claude (vision) to analyze the photo
//     -> stores the resulting report under a short id
//     -> returns { id, report, reportUrl, qrCode }
//   GET  /report/:id     -> serves the mobile-friendly report viewer page
//   GET  /api/report/:id -> returns the stored report JSON

require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const QRCode = require('qrcode');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'reports.json');
const SHOPS_FILE = path.join(__dirname, 'data', 'shops.json');
const ADMIN_KEY = process.env.ADMIN_KEY || 'letmein'; // change this before real use

// ---- tiny file-based "database" (swap for Postgres/Mongo/etc in production) ----
function loadReports() {
  if (!fs.existsSync(DATA_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  } catch {
    return {};
  }
}
function saveReports(reports) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(reports, null, 2));
}

function loadShops() {
  if (!fs.existsSync(SHOPS_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(SHOPS_FILE, 'utf-8'));
  } catch {
    return {};
  }
}
function saveShops(shops) {
  fs.writeFileSync(SHOPS_FILE, JSON.stringify(shops, null, 2));
}

// ---- Anthropic client ----
if (!process.env.ANTHROPIC_API_KEY) {
  console.warn('WARNING: ANTHROPIC_API_KEY is not set. /api/analyze will fail until it is.');
}
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Model used for vision analysis. Update if your account uses a different
// model string (see Anthropic's model list in the docs).
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5';

const HAIR_ANALYSIS_PROMPT = `You are a hair-analysis assistant used in a salon/retail kiosk in Andhra Pradesh/Telangana, India.
Look closely at the attached photo of a person's hair and assess these 6 attributes:

1. hair_pattern: hair pattern (Straight / Wavy / Curly / Coily)
2. frizz: frizz level (Low / Moderate / High)
3. flakes: dandruff-like flakes visible on hair/scalp (Low / Moderate / High)
4. split_ends: split ends (Low / Moderate / High)
5. density: apparent hair density (Low / Moderate / Good / High)
6. surface_damage: visible surface damage — dullness, breakage, rough cuticle (Low / Moderate / High)

IMPORTANT — LANGUAGE: Write every human-readable value in TELUGU (తెలుగు) script,
not English and not transliteration. For example use "అధికం" for High, "మధ్యస్థం"
for Moderate, "తక్కువ" for Low, "వేవీ" or "అలల ఆకృతి" for Wavy, etc. Use natural,
everyday Telugu a salon customer in Andhra Pradesh/Telangana would understand.

Also include:
- summary: a friendly 1-2 sentence overall summary for the customer, written in Telugu
- tips: an array of 3 short, practical hair-care tips in Telugu, based on what you observed

Respond with ONLY valid JSON, no markdown fences, no commentary. Keep the JSON
KEYS exactly as shown below (in English, for the app to parse), but all VALUES
in Telugu:
{
  "hair_pattern": "...",
  "frizz": "...",
  "flakes": "...",
  "split_ends": "...",
  "density": "...",
  "surface_damage": "...",
  "summary": "...",
  "tips": ["...", "...", "..."]
}

If the image does not clearly show hair, set every field to "నిర్ధారించలేకపోయాము" and explain why in "summary" (in Telugu).`;

function extractJson(text) {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('Model did not return JSON');
  return JSON.parse(cleaned.slice(start, end + 1));
}

app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---- 1-3: photo -> AI analysis, 4: report generation ----
app.post('/api/analyze', async (req, res) => {
  try {
    const { image, shop } = req.body; // data URL: "data:image/jpeg;base64,....", shop: "shop1" (optional)
    if (!image || !image.startsWith('data:image')) {
      return res.status(400).json({ error: 'Missing or invalid "image" data URL' });
    }
    const shopId = shop && loadShops()[shop] ? shop : null;
    const match = image.match(/^data:(image\/\w+);base64,(.+)$/);
    if (!match) return res.status(400).json({ error: 'Could not parse image data URL' });
    const [, mediaType, base64Data] = match;

    const aiResponse = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 600,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64Data } },
            { type: 'text', text: HAIR_ANALYSIS_PROMPT },
          ],
        },
      ],
    });

    const textBlock = aiResponse.content.find((b) => b.type === 'text');
    if (!textBlock) throw new Error('No text in model response');
    const report = extractJson(textBlock.text);

    // ---- 5: persist + generate shareable report + QR code ----
    const id = crypto.randomBytes(4).toString('hex'); // short, URL-friendly id
    const reports = loadReports();
    reports[id] = {
      id,
      report,
      shopId,
      createdAt: new Date().toISOString(),
    };
    saveReports(reports);

    const host = req.get('host');
    const protocol = req.protocol === 'http' && host.includes('localhost') ? 'http' : 'https';
    const reportUrl = `${protocol}://${host}/report/${id}`;
    const qrCode = await QRCode.toDataURL(reportUrl, { margin: 1, width: 320 });

    res.json({ id, report, reportUrl, qrCode });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Analysis failed', detail: String(err.message || err) });
  }
});

// ---- report lookups ----
app.get('/api/report/:id', (req, res) => {
  const reports = loadReports();
  const entry = reports[req.params.id];
  if (!entry) return res.status(404).json({ error: 'Report not found' });
  res.json(entry);
});

app.get('/report/:id', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'report.html'));
});

// ---- Shop management + billing dashboard (protected by ADMIN_KEY) ----
function requireAdmin(req, res, next) {
  if (req.query.key !== ADMIN_KEY) return res.status(403).json({ error: 'Invalid or missing admin key' });
  next();
}

// List shops + their scan counts (this month & all-time) — use this to invoice shops.
app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const shops = loadShops();
  const reports = Object.values(loadReports());
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const stats = Object.entries(shops).map(([id, shop]) => {
    const shopReports = reports.filter((r) => r.shopId === id);
    const thisMonthCount = shopReports.filter((r) => r.createdAt.startsWith(thisMonth)).length;
    return {
      id,
      name: shop.name,
      monthlyFee: shop.monthlyFee,
      active: shop.active,
      scansThisMonth: thisMonthCount,
      scansAllTime: shopReports.length,
    };
  });

  const unassigned = reports.filter((r) => !r.shopId).length;
  res.json({ shops: stats, unassignedScans: unassigned, totalScans: reports.length });
});

// Add or update a shop, e.g. when onboarding a new barbershop.
app.post('/api/admin/shops', requireAdmin, (req, res) => {
  const { id, name, monthlyFee, active } = req.body;
  if (!id || !name) return res.status(400).json({ error: 'id and name are required' });
  const shops = loadShops();
  shops[id] = { name, monthlyFee: monthlyFee || 0, active: active !== false };
  saveShops(shops);
  res.json({ id, ...shops[id] });
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.listen(PORT, () => {
  console.log(`Hair Report app running on http://localhost:${PORT}`);
});
