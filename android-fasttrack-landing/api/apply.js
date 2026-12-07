// POST /api/apply — receives a landing-page application.
// Delivery (each optional, configured by env on Vercel):
//   RESEND_API_KEY + RESEND_FROM + NOTIFY_EMAIL → owner notification mail
//     and a confirmation mail to the applicant.
//   APPLY_WEBHOOK_URL → JSON POST (Slack/Discord/Google Apps Script, etc.)
// Every application is also written to the function log.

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

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function summaryLines(app) {
  return [
    ['앱 이름', app.appName],
    ['패키지 이름', app.packageName],
    ['기본 언어', app.defaultLanguage],
    ['앱/게임', app.appType === 'game' ? '게임' : '앱'],
    ['무료/유료', app.pricing === 'paid' ? '유료' : '무료'],
    ['초대 이메일', app.inviteEmail],
  ];
}

async function sendResend({ to, subject, html, replyTo }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.RESEND_FROM, to, subject, html, reply_to: replyTo }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`);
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

  const record = { ...app, receivedAt: new Date().toISOString() };
  console.log('[apply]', JSON.stringify(record));

  const table = summaryLines(app).map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666">${k}</td><td><b>${esc(v)}</b></td></tr>`).join('');
  const jobs = [];

  if (process.env.APPLY_WEBHOOK_URL) {
    const text = '마패 신청\n' + summaryLines(app).map(([k, v]) => `${k}: ${v}`).join('\n');
    jobs.push(fetch(process.env.APPLY_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, content: text, ...record }),
    }).then((r) => { if (!r.ok) throw new Error(`webhook ${r.status}`); }));
  }

  if (process.env.RESEND_API_KEY && process.env.RESEND_FROM) {
    if (process.env.NOTIFY_EMAIL) {
      jobs.push(sendResend({
        to: process.env.NOTIFY_EMAIL,
        subject: `[마패 신청] ${app.appName} (${app.packageName})`,
        html: `<table>${table}</table><p>${record.receivedAt}</p>`,
        replyTo: app.inviteEmail,
      }));
    }
    jobs.push(sendResend({
      to: app.inviteEmail,
      subject: `[마패] ${app.appName} 신청이 접수됐어요`,
      html: `<p>마패 신청이 접수됐어요. 확인 후 이 메일 주소로 결제 링크(179,000원)를 보내 드릴게요.</p><table>${table}</table><p>결제가 확인되면 마패 개발자 계정에 앱을 만들고, 위 이메일을 앱 관리자로 초대해 드려요.</p>`,
      replyTo: process.env.NOTIFY_EMAIL,
    }));
  }

  const results = await Promise.allSettled(jobs);
  const failed = results.filter((r) => r.status === 'rejected');
  failed.forEach((r) => console.error('[apply] delivery failed', r.reason));
  if (jobs.length && failed.length === jobs.length) {
    return res.status(502).json({ ok: false });
  }
  return res.status(200).json({ ok: true });
}
