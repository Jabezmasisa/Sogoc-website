import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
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
const BOOTSTRAPPED_ADMIN_EMAILS = new Set([
  'jabezpeter23@gmail.com',
  'jccsondusogoc@gmail.com',
]);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(express.json({ limit: '1mb' }));

function readEnv(name) {
  return String(process.env[name] || '').trim();
}

function isRestrictedIpv4(ip) {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isRestrictedGatewayHost(rawHostname) {
  const hostname = String(rawHostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (!hostname) return true;
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return true;
  }
  const ipVersion = net.isIP(hostname);
  if (ipVersion === 4) {
    return isRestrictedIpv4(hostname);
  }
  if (ipVersion === 6) {
    if (hostname === '::' || hostname === '::1') return true;
    if (hostname.startsWith('fe80:') || hostname.startsWith('fc') || hostname.startsWith('fd')) {
      return true;
    }
    if (hostname.startsWith('::ffff:')) {
      const mapped = hostname.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) return isRestrictedIpv4(mapped);
    }
  }
  return false;
}

function validateGatewayUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Android SMS gateway URL is missing.' };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Android SMS gateway URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Android SMS gateway URL must use https or http.' };
  }
  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: 'Do not embed credentials directly inside ANDROID_SMS_GATEWAY_URL.',
    };
  }
  if (isRestrictedGatewayHost(parsed.hostname)) {
    return {
      ok: false,
      error:
        'ANDROID_SMS_GATEWAY_URL must point to a public cloud or tunneled endpoint, not a local or private IP.',
    };
  }
  return { ok: true, url: parsed.toString() };
}

function resolveAndroidSimConfig() {
  const modeRaw = readEnv('ANDROID_SMS_GATEWAY_MODE').toLowerCase();
  const customUrl = readEnv('ANDROID_SMS_GATEWAY_URL');
  const apiKey = readEnv('ANDROID_SMS_GATEWAY_API_KEY');
  const deviceId = readEnv('ANDROID_SMS_GATEWAY_DEVICE_ID');
  const simSlotRaw = readEnv('ANDROID_SMS_GATEWAY_SIM_SLOT');
  const delayRaw = Number(readEnv('ANDROID_SMS_GATEWAY_DELAY_MS') || '1000');

  let mode = null;
  if (['textbee', 'smsgate', 'traccar', 'webhook'].includes(modeRaw)) {
    mode = modeRaw;
  } else if (deviceId && apiKey && (!customUrl || customUrl.includes('textbee.dev'))) {
    mode = 'textbee';
  } else if (customUrl && customUrl.includes('sms-gate.app')) {
    mode = 'smsgate';
  } else if (customUrl && customUrl.includes('traccar.org/sms')) {
    mode = 'traccar';
  } else if (customUrl) {
    mode = 'webhook';
  }

  if (!mode) {
    return { configured: false, mode: null };
  }

  let sendUrl = '';
  let verifyUrl = '';

  if (mode === 'textbee') {
    if (!apiKey || (!deviceId && !customUrl)) {
      return { configured: false, mode: 'textbee' };
    }
    if (customUrl) {
      sendUrl = customUrl.replace(/\/+$/, '');
      verifyUrl = sendUrl.endsWith('/send-sms')
        ? sendUrl.slice(0, -'/send-sms'.length)
        : '';
    } else {
      const base = `https://api.textbee.dev/api/v1/gateway/devices/${encodeURIComponent(
        deviceId
      )}`;
      sendUrl = `${base}/send-sms`;
      verifyUrl = base;
    }
  } else if (mode === 'smsgate') {
    if (!apiKey) {
      return { configured: false, mode: 'smsgate' };
    }
    sendUrl = (customUrl || 'https://api.sms-gate.app/3rdparty/v1/message').replace(
      /\/+$/,
      ''
    );
    verifyUrl = customUrl ? '' : 'https://api.sms-gate.app/3rdparty/v1/health';
  } else if (mode === 'traccar') {
    if (!apiKey && !customUrl) {
      return { configured: false, mode: 'traccar' };
    }
    sendUrl = customUrl || 'https://www.traccar.org/sms/';
  } else {
    if (!customUrl) {
      return { configured: false, mode };
    }
    sendUrl = customUrl;
  }

  const urlCheck = validateGatewayUrl(sendUrl);
  if (!urlCheck.ok) {
    return { configured: false, mode, error: urlCheck.error };
  }
  if (verifyUrl) {
    const verifyCheck = validateGatewayUrl(verifyUrl);
    if (!verifyCheck.ok) {
      verifyUrl = '';
    }
  }

  const parsedSimSlot =
    simSlotRaw !== '' && /^[0-4]$/.test(simSlotRaw) ? Number(simSlotRaw) : null;
  const delayMs = Number.isFinite(delayRaw) ? Math.min(Math.max(delayRaw, 0), 3000) : 1000;

  return {
    configured: true,
    mode,
    sendUrl: urlCheck.url,
    verifyUrl,
    apiKey,
    deviceId,
    simSlot: parsedSimSlot,
    delayMs,
  };
}

function formatAndroidSimSenderHint(androidCfg) {
  const modeLabels = {
    textbee: 'TextBee',
    smsgate: 'SMSGate',
    traccar: 'Traccar',
    webhook: 'SIM Bridge',
  };
  const label = modeLabels[androidCfg.mode] || 'SIM Gateway';
  return androidCfg.simSlot !== null
    ? `Phone SIM (${label} · SIM ${androidCfg.simSlot})`
    : `Phone SIM (${label})`;
}

function getSmsGatewayStatus() {
  const androidCfg = resolveAndroidSimConfig();

  const twilioSid = readEnv('TWILIO_ACCOUNT_SID');
  const twilioToken = readEnv('TWILIO_AUTH_TOKEN');
  const twilioFrom = readEnv('TWILIO_FROM_NUMBER');
  const twilioMessagingSid = readEnv('TWILIO_MESSAGING_SERVICE_SID');
  const hasTwilio = Boolean(twilioSid && twilioToken);

  const atKey = readEnv('AT_API_KEY');
  const atUser = readEnv('AT_USERNAME');
  const hasAfricasTalking = Boolean(atKey && atUser);

  const preferred = readEnv('SMS_PROVIDER').toLowerCase();
  const prefersAndroid = ['android_sim', 'android', 'textbee', 'traccar', 'smsgate', 'webhook'].includes(
    preferred
  );

  if (preferred === 'twilio' && hasTwilio) {
    return {
      configured: true,
      provider: 'twilio',
      simMode: null,
      senderHint: twilioFrom || (twilioMessagingSid ? 'Twilio Messaging Service' : null),
    };
  }
  if (preferred === 'africastalking' && hasAfricasTalking) {
    return {
      configured: true,
      provider: 'africastalking',
      simMode: null,
      senderHint: readEnv('AT_SENDER_ID') || null,
    };
  }
  if (androidCfg.configured && (prefersAndroid || !preferred)) {
    return {
      configured: true,
      provider: 'android_sim',
      simMode: androidCfg.mode,
      senderHint: formatAndroidSimSenderHint(androidCfg),
    };
  }
  if (hasTwilio && (preferred !== 'africastalking' || !hasAfricasTalking)) {
    return {
      configured: true,
      provider: 'twilio',
      simMode: null,
      senderHint: twilioFrom || (twilioMessagingSid ? 'Twilio Messaging Service' : null),
    };
  }
  if (hasAfricasTalking) {
    return {
      configured: true,
      provider: 'africastalking',
      simMode: null,
      senderHint: readEnv('AT_SENDER_ID') || null,
    };
  }
  return {
    configured: false,
    provider: null,
    simMode: null,
    senderHint: null,
  };
}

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

async function verifyAdminBearerToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing Authorization Bearer token.' };
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return { ok: false, status: 401, error: 'Empty Firebase ID token.' };
  }

  const lookupUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
    firebaseConfig.apiKey
  )}`;
  const lookupRes = await fetch(lookupUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  if (!lookupRes.ok) {
    return { ok: false, status: 401, error: 'Invalid or expired Firebase ID token.' };
  }

  const lookupData = await lookupRes.json();
  const account = lookupData?.users?.[0];
  if (!account) {
    return { ok: false, status: 403, error: 'Invalid administrator account.' };
  }

  const email = String(account.email || '').toLowerCase();
  const uid = String(account.localId || '');

  const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents`;

  let isVerifiedSession = Boolean(account.emailVerified);
  if (!isVerifiedSession && uid) {
    const passSessionUrl = `${baseDocsUrl}/adminPassSessions/${encodeURIComponent(uid)}`;
    const passSessionCheck = await fetch(passSessionUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (passSessionCheck.ok) {
      isVerifiedSession = true;
    }
  }

  if (!isVerifiedSession) {
    return { ok: false, status: 403, error: 'Verified admin account or secret passcode session required.' };
  }

  if (BOOTSTRAPPED_ADMIN_EMAILS.has(email)) {
    return { ok: true, uid, email };
  }

  const adminDocUrl = `${baseDocsUrl}/admins/${encodeURIComponent(uid)}`;
  const adminCheck = await fetch(adminDocUrl, {
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (adminCheck.ok) {
    return { ok: true, uid, email };
  }

  if (email) {
    const adminEmailDocUrl = `${baseDocsUrl}/adminEmails/${encodeURIComponent(email)}`;
    const emailCheck = await fetch(adminEmailDocUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (emailCheck.ok) {
      return { ok: true, uid, email };
    }
  }

  return { ok: false, status: 403, error: 'User is not an authorized administrator.' };
}

async function sendViaAfricasTalking({ recipients, message }) {
  const isSandbox = process.env.AT_ENV === 'sandbox';
  const endpoint = isSandbox
    ? 'https://api.sandbox.africastalking.com/version1/messaging'
    : 'https://api.africastalking.com/version1/messaging';

  const params = new URLSearchParams();
  params.set('username', process.env.AT_USERNAME);
  params.set('to', recipients.map((r) => r.phoneNumber).join(','));
  params.set('message', message);
  if (process.env.AT_SENDER_ID) {
    params.set('from', process.env.AT_SENDER_ID);
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      apiKey: process.env.AT_API_KEY,
    },
    body: params.toString(),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errText = body?.SMSMessageData?.Message || `HTTP ${res.status}`;
    return recipients.map((r) => ({
      congregantId: r.id,
      congregantName: r.name,
      phoneNumber: r.phoneNumber,
      status: 'failed',
      providerMessageId: '',
      error: String(errText).slice(0, 280),
    }));
  }

  const carrierRecipients = body?.SMSMessageData?.Recipients || [];
  const byNumber = new Map(
    carrierRecipients.map((item) => [String(item.number), item])
  );

  return recipients.map((r) => {
    const match = byNumber.get(r.phoneNumber);
    const success =
      match &&
      (String(match.status).toLowerCase() === 'success' ||
        Number(match.statusCode) === 100 ||
        Number(match.statusCode) === 101 ||
        Number(match.statusCode) === 102);

    return {
      congregantId: r.id,
      congregantName: r.name,
      phoneNumber: r.phoneNumber,
      status: success ? 'sent' : 'failed',
      providerMessageId: match?.messageId ? String(match.messageId) : '',
      error: success ? '' : String(match?.status || 'Carrier rejected recipient').slice(0, 280),
    };
  });
}

async function sendViaTwilio({ recipients, message, senderNumber }) {
  const sid = readEnv('TWILIO_ACCOUNT_SID');
  const token = readEnv('TWILIO_AUTH_TOKEN');
  const messagingServiceSid = readEnv('TWILIO_MESSAGING_SERVICE_SID');
  const from = readEnv('TWILIO_FROM_NUMBER') || senderNumber;
  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    sid
  )}/Messages.json`;

  const results = [];
  for (const r of recipients) {
    const params = new URLSearchParams();
    params.set('To', r.phoneNumber);
    if (messagingServiceSid && !readEnv('TWILIO_FROM_NUMBER')) {
      params.set('MessagingServiceSid', messagingServiceSid);
    } else {
      params.set('From', from);
    }
    params.set('Body', message);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.sid) {
        results.push({
          congregantId: r.id,
          congregantName: r.name,
          phoneNumber: r.phoneNumber,
          status: 'sent',
          providerMessageId: String(data.sid),
          error: '',
        });
      } else {
        results.push({
          congregantId: r.id,
          congregantName: r.name,
          phoneNumber: r.phoneNumber,
          status: 'failed',
          providerMessageId: '',
          error: String(data.message || `HTTP ${res.status}`).slice(0, 280),
        });
      }
    } catch (err) {
      results.push({
        congregantId: r.id,
        congregantName: r.name,
        phoneNumber: r.phoneNumber,
        status: 'failed',
        providerMessageId: '',
        error: String(err instanceof Error ? err.message : err).slice(0, 280),
      });
    }
  }
  return results;
}

function buildAndroidSimHeaders(androidCfg) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (!androidCfg.apiKey) return headers;

  if (androidCfg.mode === 'textbee') {
    headers['x-api-key'] = androidCfg.apiKey;
  } else if (androidCfg.mode === 'smsgate') {
    headers.Authorization = androidCfg.apiKey.includes(':')
      ? `Basic ${Buffer.from(androidCfg.apiKey).toString('base64')}`
      : `Bearer ${androidCfg.apiKey}`;
  } else if (androidCfg.mode === 'traccar') {
    headers.Authorization = androidCfg.apiKey;
  } else {
    headers.Authorization = `Bearer ${androidCfg.apiKey}`;
    headers['x-api-key'] = androidCfg.apiKey;
  }
  return headers;
}

function buildAndroidSimPayload(androidCfg, recipient, message, senderNumber) {
  if (androidCfg.mode === 'textbee') {
    return {
      recipients: [recipient.phoneNumber],
      message,
    };
  }
  if (androidCfg.mode === 'smsgate') {
    const payload = {
      textMessage: { text: message },
      phoneNumbers: [recipient.phoneNumber],
    };
    if (androidCfg.simSlot !== null) {
      payload.simNumber = androidCfg.simSlot;
    }
    return payload;
  }
  if (androidCfg.mode === 'traccar') {
    const payload = {
      to: recipient.phoneNumber,
      message,
    };
    if (androidCfg.simSlot !== null) {
      payload.slot = androidCfg.simSlot;
    }
    return payload;
  }
  const payload = {
    to: recipient.phoneNumber,
    phoneNumber: recipient.phoneNumber,
    recipients: [recipient.phoneNumber],
    message,
    senderNumber,
  };
  if (androidCfg.simSlot !== null) {
    payload.simSlot = androidCfg.simSlot;
  }
  return payload;
}

async function sendViaAndroidSimGateway({ recipients, message, senderNumber }) {
  const androidCfg = resolveAndroidSimConfig();
  if (!androidCfg.configured) {
    return recipients.map((r) => ({
      congregantId: r.id,
      congregantName: r.name,
      phoneNumber: r.phoneNumber,
      status: 'failed',
      providerMessageId: '',
      error: androidCfg.error || 'Android SIM gateway is not configured on the server.',
    }));
  }

  const headers = buildAndroidSimHeaders(androidCfg);
  // Keep per-message pacing gentle for SIM carriers while respecting serverless request budgets
  const interMessageDelayMs =
    recipients.length > 1
      ? Math.min(androidCfg.delayMs, Math.floor(7500 / recipients.length))
      : 0;

  const results = [];
  for (let i = 0; i < recipients.length; i += 1) {
    const r = recipients[i];
    if (i > 0 && interMessageDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, interMessageDelayMs));
    }

    const payload = buildAndroidSimPayload(androidCfg, r, message, senderNumber);
    try {
      const res = await fetch(androidCfg.sendUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      });
      const text = await res.text().catch(() => '');
      let data = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = {};
      }

      if (res.ok) {
        const messageId =
          data?.data?._id ||
          data?.data?.id ||
          data?.smsBatchId ||
          data?.messageId ||
          data?.id ||
          'sim_queued';
        results.push({
          congregantId: r.id,
          congregantName: r.name,
          phoneNumber: r.phoneNumber,
          status: 'sent',
          providerMessageId: String(messageId).slice(0, 128),
          error: '',
        });
      } else {
        const errMsg =
          data?.error ||
          data?.message ||
          (text && text.length < 200 ? text : '') ||
          `Android SIM gateway returned HTTP ${res.status}`;
        results.push({
          congregantId: r.id,
          congregantName: r.name,
          phoneNumber: r.phoneNumber,
          status: 'failed',
          providerMessageId: '',
          error: String(errMsg).slice(0, 280),
        });
      }
    } catch (err) {
      results.push({
        congregantId: r.id,
        congregantName: r.name,
        phoneNumber: r.phoneNumber,
        status: 'failed',
        providerMessageId: '',
        error: String(err instanceof Error ? err.message : err).slice(0, 280),
      });
    }
  }
  return results;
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

app.get('/api/sms/config', (_req, res) => {
  res.json(getSmsGatewayStatus());
});

app.post('/api/sms/verify', async (req, res) => {
  try {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      return res.status(authResult.status).json({ ok: false, error: authResult.error });
    }

    const gateway = getSmsGatewayStatus();
    if (!gateway.configured) {
      const androidCfg = resolveAndroidSimConfig();
      return res.status(400).json({
        ok: false,
        configured: false,
        provider: null,
        error:
          androidCfg.error ||
          'SMS gateway credentials are not set in the server environment yet.',
      });
    }

    if (gateway.provider === 'android_sim') {
      const androidCfg = resolveAndroidSimConfig();
      const headers = buildAndroidSimHeaders(androidCfg);

      if (androidCfg.mode === 'textbee' && androidCfg.verifyUrl) {
        const checkRes = await fetch(androidCfg.verifyUrl, {
          method: 'GET',
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        });
        const deviceData = await checkRes.json().catch(() => ({}));
        if (!checkRes.ok) {
          return res.status(502).json({
            ok: false,
            configured: true,
            provider: 'android_sim',
            simMode: androidCfg.mode,
            error: String(
              deviceData?.error ||
                deviceData?.message ||
                `TextBee phone check failed (HTTP ${checkRes.status}).`
            ),
          });
        }
        const device = deviceData?.data || deviceData || {};
        const phoneName = [device.brand, device.model].filter(Boolean).join(' ').trim();
        return res.json({
          ok: true,
          configured: true,
          provider: 'android_sim',
          simMode: androidCfg.mode,
          friendlyName: phoneName || 'Android SIM Phone (TextBee)',
          accountStatus: device.enabled === false ? 'disabled' : 'connected',
          accountType: 'Phone SIM SMS',
          senderHint: gateway.senderHint,
        });
      }

      if (androidCfg.verifyUrl) {
        const healthRes = await fetch(androidCfg.verifyUrl, {
          method: 'GET',
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        });
        if (!healthRes.ok) {
          return res.status(502).json({
            ok: false,
            configured: true,
            provider: 'android_sim',
            simMode: androidCfg.mode,
            error: `Android SIM gateway health check failed (HTTP ${healthRes.status}).`,
          });
        }
        return res.json({
          ok: true,
          configured: true,
          provider: 'android_sim',
          simMode: androidCfg.mode,
          friendlyName: `Android SIM Gateway (${androidCfg.mode})`,
          accountStatus: 'connected',
          accountType: 'Phone SIM SMS',
          senderHint: gateway.senderHint,
        });
      }

      // Probe custom Traccar / webhook endpoint without sending an SMS
      const probeRes = await fetch(androidCfg.sendUrl, {
        method: 'HEAD',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (probeRes.status === 401 || probeRes.status === 403) {
        return res.status(502).json({
          ok: false,
          configured: true,
          provider: 'android_sim',
          simMode: androidCfg.mode,
          error: `Android SIM gateway rejected API credentials (HTTP ${probeRes.status}).`,
        });
      }
      return res.json({
        ok: true,
        configured: true,
        provider: 'android_sim',
        simMode: androidCfg.mode,
        friendlyName: 'Android SIM Phone Bridge',
        accountStatus: 'reachable',
        accountType: 'Phone SIM SMS',
        senderHint: gateway.senderHint,
      });
    }

    if (gateway.provider === 'twilio') {
      const sid = readEnv('TWILIO_ACCOUNT_SID');
      const token = readEnv('TWILIO_AUTH_TOKEN');
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const accountUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
        sid
      )}.json`;
      const twilioRes = await fetch(accountUrl, {
        headers: { Authorization: `Basic ${auth}` },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      const accountData = await twilioRes.json().catch(() => ({}));
      if (!twilioRes.ok) {
        return res.status(502).json({
          ok: false,
          configured: true,
          provider: 'twilio',
          error: String(
            accountData.message || `Twilio authentication failed (HTTP ${twilioRes.status}).`
          ),
        });
      }
      return res.json({
        ok: true,
        configured: true,
        provider: 'twilio',
        accountStatus: String(accountData.status || 'active'),
        accountType: String(accountData.type || ''),
        friendlyName: String(accountData.friendly_name || ''),
        senderHint: gateway.senderHint,
      });
    }

    return res.json({
      ok: true,
      configured: true,
      provider: gateway.provider,
      senderHint: gateway.senderHint,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to verify SMS gateway.',
    });
  }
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

app.post('/api/sms/send', async (req, res) => {
  try {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      return res.status(authResult.status).json({
        ok: false,
        configured: getSmsGatewayStatus().configured,
        provider: 'unconfigured',
        status: 'failed',
        sentCount: 0,
        failedCount: 0,
        errorMessage: authResult.error,
        results: [],
      });
    }

    const senderNumber = normalizePhone(req.body?.senderNumber);
    const message = String(req.body?.message || '').trim().slice(0, 640);
    const rawRecipients = Array.isArray(req.body?.recipients) ? req.body.recipients : [];

    const recipients = rawRecipients
      .map((item) => ({
        id: String(item?.id || '').slice(0, 128),
        name: String(item?.name || 'Congregant').trim().slice(0, 120),
        phoneNumber: normalizePhone(item?.phoneNumber),
      }))
      .filter((r) => r.id && /^\+[1-9][0-9]{6,14}$/.test(r.phoneNumber));

    if (!/^\+[1-9][0-9]{6,14}$/.test(senderNumber)) {
      return res.status(400).json({
        ok: false,
        configured: getSmsGatewayStatus().configured,
        provider: 'unconfigured',
        status: 'failed',
        sentCount: 0,
        failedCount: recipients.length,
        errorMessage: 'A valid admin sender phone number is required.',
        results: recipients.map((r) => ({
          congregantId: r.id,
          congregantName: r.name,
          phoneNumber: r.phoneNumber,
          status: 'failed',
          providerMessageId: '',
          error: 'Invalid sender number',
        })),
      });
    }

    if (!message || recipients.length === 0) {
      return res.status(400).json({
        ok: false,
        configured: getSmsGatewayStatus().configured,
        provider: 'unconfigured',
        status: 'failed',
        sentCount: 0,
        failedCount: recipients.length,
        errorMessage: 'Message text and at least one valid recipient are required.',
        results: [],
      });
    }

    const gateway = getSmsGatewayStatus();
    if (!gateway.configured) {
      const errorMessage =
        'SMS gateway credentials are not configured on the server. Configure Android Phone SIM Gateway (ANDROID_SMS_GATEWAY_API_KEY + ANDROID_SMS_GATEWAY_DEVICE_ID or ANDROID_SMS_GATEWAY_URL), Twilio, or Africa’s Talking in server environment variables.';
      return res.status(503).json({
        ok: false,
        configured: false,
        provider: 'unconfigured',
        status: 'failed',
        sentCount: 0,
        failedCount: recipients.length,
        errorMessage,
        results: recipients.map((r) => ({
          congregantId: r.id,
          congregantName: r.name,
          phoneNumber: r.phoneNumber,
          status: 'failed',
          providerMessageId: '',
          error: 'SMS gateway not configured on server',
        })),
      });
    }

    const results =
      gateway.provider === 'android_sim'
        ? await sendViaAndroidSimGateway({ recipients, message, senderNumber })
        : gateway.provider === 'africastalking'
        ? await sendViaAfricasTalking({ recipients, message })
        : await sendViaTwilio({ recipients, message, senderNumber });

    const sentCount = results.filter((r) => r.status === 'sent').length;
    const failedCount = results.length - sentCount;
    const status =
      sentCount === results.length ? 'sent' : sentCount > 0 ? 'partial' : 'failed';
    const firstError = results.find((r) => r.error)?.error || '';

    return res.status(sentCount > 0 ? 200 : 502).json({
      ok: sentCount > 0,
      configured: true,
      provider: gateway.provider,
      status,
      sentCount,
      failedCount,
      errorMessage: failedCount > 0 ? firstError || 'Some messages failed to dispatch.' : '',
      results,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      configured: getSmsGatewayStatus().configured,
      provider: getSmsGatewayStatus().provider || 'unconfigured',
      status: 'failed',
      sentCount: 0,
      failedCount: 0,
      errorMessage: err instanceof Error ? err.message : 'Unexpected server SMS error.',
      results: [],
    });
  }
});

// Built Vite assets for the Admin Portal and public static assets
app.use('/assets', express.static(path.join(__dirname, 'dist', 'assets')));
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));

// Admin Portal route
app.get(['/admin', '/admin/', '/admin.html'], (_req, res) => {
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
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.use((req, res) => {
  if (req.path.startsWith('/admin')) {
    const builtAdmin = path.join(__dirname, 'dist', 'admin.html');
    if (fs.existsSync(builtAdmin)) {
      return res.sendFile(builtAdmin);
    }
  }
  return res.sendFile(path.join(__dirname, 'index.html'));
});

if (!process.env.VERCEL) {
  app.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
}

export default app;
