// POST /api/apply — saves a landing-page application as one JSON file in the
// connected Vercel Blob store (applications/<time>-<id>.json).
// Browse them in the Vercel dashboard: Storage → the connected Blob store.
import { put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';

const PKG = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LANGS = new Set(['ko-KR', 'en-US', 'ja-JP', 'zh-CN', 'zh-TW', 'other']);

export function validate(body) {
  const b = body && typeof body === 'object' ? body : {};
  const app = {
    appName: String(b.appName ?? '').trim(),
    packageName: String(b.packageName ?? '').trim(),
    defaultLanguage: String(b.defaultLanguage ?? ''),
    appType: b.appType === 'game' ? 'game' : 'app',
    pricing: b.pricing === 'paid' ? 'paid' : 'free',
    inviteEmail: String(b.inviteEmail ?? '').trim(),
    agreePolicy: b.agreePolicy === true,
    agreeTerms: b.agreeTerms === true,
  };
  const errors = [];
  if (!app.appName || app.appName.length > 30) errors.push('appName');
  if (!PKG.test(app.packageName) || app.packageName.length > 150) errors.push('packageName');
  if (!LANGS.has(app.defaultLanguage)) errors.push('defaultLanguage');
  if (!EMAIL.test(app.inviteEmail) || app.inviteEmail.length > 254) errors.push('inviteEmail');
  if (!app.agreePolicy) errors.push('agreePolicy');
  if (!app.agreeTerms) errors.push('agreeTerms');
  return { app, errors };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const { app, errors } = validate(body);
  if (errors.length) return res.status(400).json({ ok: false, errors });

  const receivedAt = new Date().toISOString();
  const id = randomUUID();
  const record = { id, ...app, receivedAt, userAgent: req.headers['user-agent'] ?? null };

  try {
    await put(`applications/${receivedAt.replace(/[:.]/g, '-')}-${id}.json`, JSON.stringify(record, null, 2), {
      access: 'public',
      contentType: 'application/json',
      addRandomSuffix: true,
    });
  } catch (err) {
    console.error('[apply] save failed', err);
    return res.status(500).json({ ok: false });
  }
  return res.status(200).json({ ok: true });
}
