import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local .env / .env.local if present (non-overwriting for hosted env vars)
for (const envFile of ['.env.local', '.env']) {
  const envPath = path.join(__dirname, envFile);
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch (err) {
      console.warn(`Warning: unable to parse ${envFile}:`, err instanceof Error ? err.message : err);
    }
  }
}

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(express.json({ limit: '1mb' }));

function normalizePhone(raw) {
  const trimmed = String(raw || '').trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (hasPlus) return `+${digits}`;
  if (digits.startsWith('0') && digits.length === 10) {
    return `+254${digits.slice(1)}`;
  }
  if (digits.startsWith('254') && digits.length === 12) {
    return `+${digits}`;
  }
  return `+${digits}`;
}

const DEFAULT_ADMIN_ACCESS_DIGEST =
  '41b6a424012a7984dc24f60ab7d42a7d81d79bc87e66d4ceac0c0fafa6670cca';

function matchesAdminSecretPassword(candidate) {
  const input = String(candidate || '');
  if (!input) return false;
  const candidateDigest = crypto.createHash('sha256').update(input).digest();
  const expectedHex = process.env.ADMIN_ACCESS_PASSWORD
    ? crypto.createHash('sha256').update(process.env.ADMIN_ACCESS_PASSWORD).digest('hex')
    : DEFAULT_ADMIN_ACCESS_DIGEST;
  const expectedDigest = Buffer.from(expectedHex, 'hex');
  if (candidateDigest.length !== expectedDigest.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

app.post('/api/auth/verify-admin-access', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email)) {
    return res.status(400).json({ ok: false, error: 'Enter a valid administrator email address.' });
  }
  if (!matchesAdminSecretPassword(password)) {
    return res.status(401).json({ ok: false, error: 'Invalid secret password for admin access.' });
  }
  return res.json({ ok: true });
});

const registrationRateBuckets = new Map();
const REGISTRATION_WINDOW_MS = 15 * 60 * 1000;
const REGISTRATION_MAX_PER_WINDOW = 12;

function isRegistrationRateLimited(ipKey) {
  const now = Date.now();
  if (registrationRateBuckets.size > 500) {
    for (const [key, entries] of registrationRateBuckets.entries()) {
      const fresh = entries.filter((ts) => now - ts < REGISTRATION_WINDOW_MS);
      if (fresh.length === 0) registrationRateBuckets.delete(key);
      else registrationRateBuckets.set(key, fresh);
    }
  }
  const history = (registrationRateBuckets.get(ipKey) || []).filter(
    (ts) => now - ts < REGISTRATION_WINDOW_MS
  );
  if (history.length >= REGISTRATION_MAX_PER_WINDOW) {
    registrationRateBuckets.set(ipKey, history);
    return true;
  }
  history.push(now);
  registrationRateBuckets.set(ipKey, history);
  return false;
}

app.post('/api/registrations', async (req, res) => {
  try {
    // Silent honeypot drop for automated bots
    if (String(req.body?.website || '').trim() !== '') {
      return res.status(201).json({
        ok: true,
        message: 'Registration received and awaiting administrator approval.',
      });
    }

    const forwardedFor = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ipKey = forwardedFor || req.ip || 'unknown';
    if (isRegistrationRateLimited(ipKey)) {
      return res.status(429).json({
        ok: false,
        error: 'Too many registration requests from this device. Please try again in a few minutes.',
      });
    }

    const name = String(req.body?.name || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 120);
    const gender = String(req.body?.gender || '').trim();
    const phoneNumber = normalizePhone(req.body?.phoneNumber).slice(0, 20);
    const notes = String(req.body?.notes || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 240);

    if (name.length < 2) {
      return res.status(400).json({
        ok: false,
        error: 'Please enter your full name.',
      });
    }
    if (!['Male', 'Female', 'Other'].includes(gender)) {
      return res.status(400).json({
        ok: false,
        error: 'Please select a valid gender option.',
      });
    }
    if (!/^\+[1-9][0-9]{6,14}$/.test(phoneNumber) || phoneNumber.length < 8) {
      return res.status(400).json({
        ok: false,
        error: 'Please enter a valid phone number (e.g. 0722 627 135 or +254722627135).',
      });
    }

    const registrationId = `reg_${crypto.randomBytes(12).toString('hex')}`;
    const docName = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/congregantRegistrations/${registrationId}`;
    const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(
      firebaseConfig.firestoreDatabaseId
    )}/documents:commit?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

    const firestoreRes = await fetch(commitUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields: {
                name: { stringValue: name },
                gender: { stringValue: gender },
                phoneNumber: { stringValue: phoneNumber },
                notes: { stringValue: notes },
                status: { stringValue: 'pending' },
                congregantId: { stringValue: '' },
                reviewedBy: { stringValue: '' },
                reviewedByEmail: { stringValue: '' },
                welcomeSmsStatus: { stringValue: 'not_sent' },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
      }),
    });

    if (!firestoreRes.ok) {
      const errBody = await firestoreRes.json().catch(() => ({}));
      const detail = errBody?.error?.message || `HTTP ${firestoreRes.status}`;
      console.error('Firestore registration commit error:', detail);
      return res.status(502).json({
        ok: false,
        error: 'Unable to submit your registration right now. Please try again shortly.',
      });
    }

    return res.status(201).json({
      ok: true,
      id: registrationId,
      message:
        'Thank you! Your registration has been received and will be reviewed by a JCC Sondu administrator.',
    });
  } catch (err) {
    console.error('Registration endpoint error:', err);
    return res.status(500).json({
      ok: false,
      error: 'Unexpected error submitting registration.',
    });
  }
});

const SAFE_SITE_IMAGE_URL_REGEX =
  /^(https:\/\/[^ \t\r\n"'<>]+|\/assets\/[a-zA-Z0-9_.\-\/]+|data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+)$/;

function isSafeSiteImageUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 350000) return false;
  if (trimmed.startsWith('/assets/') && trimmed.includes('..')) return false;
  return SAFE_SITE_IMAGE_URL_REGEX.test(trimmed);
}

function readFirestoreString(fields, key) {
  const raw = fields?.[key]?.stringValue;
  return typeof raw === 'string' ? raw : '';
}

function readFirestoreInt(fields, key) {
  const raw = fields?.[key]?.integerValue;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

app.get('/api/site-photos', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents`;
    const runQueryUrl = `${baseDocsUrl}:runQuery?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

    const [slidesRes, photosRes] = await Promise.all([
      fetch(runQueryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'siteSlides' }],
            limit: 25,
          },
        }),
      }),
      fetch(runQueryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'sitePhotos' }],
            limit: 10,
          },
        }),
      }),
    ]);

    const slides = [];
    if (slidesRes.ok) {
      const rows = await slidesRes.json().catch(() => []);
      const entries = Array.isArray(rows) ? rows : [];
      for (const row of entries) {
        const item = row?.document;
        if (!item) continue;
        const fields = item?.fields || {};
        const imageUrl = readFirestoreString(fields, 'imageUrl').trim();
        if (!isSafeSiteImageUrl(imageUrl)) continue;
        slides.push({
          id: String(item?.name || '').split('/').pop() || '',
          order: readFirestoreInt(fields, 'order'),
          imageUrl,
          alt: readFirestoreString(fields, 'alt').slice(0, 160) || 'JCC Sondu worship service',
          caption: readFirestoreString(fields, 'caption').slice(0, 120),
        });
      }
      slides.sort((a, b) => a.order - b.order);
    } else {
      const errText = await slidesRes.text().catch(() => '');
      console.error('Firestore siteSlides query error:', slidesRes.status, errText);
    }

    const photos = {};
    if (photosRes.ok) {
      const rows = await photosRes.json().catch(() => []);
      const entries = Array.isArray(rows) ? rows : [];
      for (const row of entries) {
        const item = row?.document;
        if (!item) continue;
        const fields = item?.fields || {};
        const slot = readFirestoreString(fields, 'slot') || String(item?.name || '').split('/').pop();
        if (!['logo', 'aboutImage', 'pastorsImage', 'ctaBannerImage'].includes(slot)) continue;
        const imageUrl = readFirestoreString(fields, 'imageUrl').trim();
        if (!isSafeSiteImageUrl(imageUrl)) continue;
        photos[slot] = {
          slot,
          imageUrl,
          alt: readFirestoreString(fields, 'alt').slice(0, 160),
          caption: readFirestoreString(fields, 'caption').slice(0, 120),
        };
      }
    } else {
      const errText = await photosRes.text().catch(() => '');
      console.error('Firestore sitePhotos query error:', photosRes.status, errText);
    }

    return res.json({ ok: true, slides, photos });
  } catch (err) {
    console.error('Site photos fetch error:', err);
    return res.status(500).json({ ok: false, slides: [], photos: {} });
  }
});

// Built Vite assets for the Admin Portal and public static assets
app.use('/assets', express.static(path.join(__dirname, 'dist', 'assets')));
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));

// Admin Portal route
app.get(['/admin', '/admin/', '/admin.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const builtAdmin = path.join(__dirname, 'dist', 'admin.html');
  if (fs.existsSync(builtAdmin)) {
    return res.sendFile(builtAdmin);
  }
  return res
    .status(503)
    .send('Admin portal bundle is building. Run "npm run build" and refresh.');
});

// Public website static files (do not expose dotfiles, config, or src)
app.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: 'Endpoint not found.' });
  }
  if (req.path.startsWith('/admin')) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const builtAdmin = path.join(__dirname, 'dist', 'admin.html');
    if (fs.existsSync(builtAdmin)) {
      return res.sendFile(builtAdmin);
    }
  }
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  return res.sendFile(path.join(__dirname, 'index.html'));
});

if (!process.env.VERCEL) {
  app.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
}

export default app;
