// Transactional email. Sends through Resend (https://resend.com) when RESEND_API_KEY is set;
// otherwise writes the email to data/outbox/ so it can be previewed during development.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config, ROOT } from '../lib/env.js';
import { content } from './content.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const bd = (fils) => `BD ${(fils / 1000).toFixed(3)}`;

export async function sendEmail({ to, subject, html, replyTo }) {
  if (config.email.resendApiKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.email.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.email.from, to: [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
      signal: AbortSignal.timeout(15_000)
    });
    if (!res.ok) throw new Error(`Email provider error ${res.status}`);
    return { delivered: true };
  }
  const dir = path.join(ROOT, 'data', 'outbox');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${Date.now()}-${to.replace(/[^a-z0-9@.]/gi, '_')}.html`);
  writeFileSync(file, `<!-- To: ${esc(to)} | Subject: ${esc(subject)} -->\n${html}`);
  return { delivered: false, preview: path.relative(ROOT, file) };
}

function layout(title, body, lang) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  return `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;background:#F6F0E4;font-family:Arial,sans-serif;color:#16233F">
  <div style="height:8px;background:linear-gradient(90deg,#1C8C89 0 20%,#E9A93A 20% 40%,#D4572F 40% 60%,#E7A0A6 60% 80%,#B8913A 80%)"></div>
  <div style="max-width:560px;margin:0 auto;padding:32px 24px">
  <p style="font-family:Georgia,serif;font-size:22px;margin:0 0 24px">Mosaic House</p>
  <h1 style="font-family:Georgia,serif;font-weight:normal;font-size:26px;margin:0 0 16px">${esc(title)}</h1>${body}
  <p style="font-size:12px;color:#5b6378;margin-top:32px">${esc(content.business().phone)} · WhatsApp ${esc(content.business().whatsapp)}</p></div></body></html>`;
}

export function orderConfirmationEmail(order) {
  const ar = order.lang === 'ar';
  const t = (en, a) => (ar ? a : en);
  const rows = order.lines.map((l) => {
    const name = l.name?.[order.lang] || l.name?.en;
    const when = l.date ? `, ${l.date} ${l.time}, ${l.guests} ${t('guest(s)', 'ضيف')}` : ` × ${l.qty}`;
    return `<tr><td style="padding:8px 0;border-bottom:1px solid #e6dccb">${esc(name)}${esc(when)}</td><td style="padding:8px 0;border-bottom:1px solid #e6dccb;text-align:end">${bd(l.totalFils)}</td></tr>`;
  }).join('');
  const testNote = order.paymentProvider === 'test' ? `<p style="background:#fff3d6;padding:10px;border-radius:8px">${t('TEST MODE: no money was charged for this order.', 'وضع الاختبار: لم يتم خصم أي مبلغ لهذا الطلب.')}</p>` : '';
  const body = `${testNote}<p>${t(`Thank you, ${esc(order.customer.name)}. Your order <b>${order.reference}</b> is confirmed.`, `شكراً لك ${esc(order.customer.name)}. تم تأكيد طلبك <b>${order.reference}</b>.`)}</p>
  <table style="width:100%;border-collapse:collapse;font-size:14px">${rows}
  <tr><td style="padding:12px 0"><b>${t('Total paid', 'المبلغ المدفوع')}</b></td><td style="text-align:end"><b>${bd(order.totals.totalFils)}</b></td></tr></table>
  <p style="font-size:14px">${order.fulfilment === 'delivery' ? t('We will deliver to the address you provided.', 'سنقوم بالتوصيل إلى العنوان الذي قدّمته.') : order.fulfilment === 'collection' ? t('We will let you know when your order is ready to collect from the studio.', 'سنبلغك عندما يكون طلبك جاهزاً للاستلام من الاستوديو.') : ''}</p>`;
  return { subject: t(`Your Mosaic House order ${order.reference}`, `طلبك من موزاييك هاوس ${order.reference}`), html: layout(t('Order confirmed', 'تم تأكيد الطلب'), body, order.lang) };
}

export function enquiryEmails(e) {
  const ar = e.lang === 'ar';
  const customer = {
    subject: ar ? `استلمنا استفسارك ${e.reference}` : `We received your event enquiry ${e.reference}`,
    html: layout(ar ? 'شكراً لتواصلك' : 'Thank you for your enquiry',
      `<p>${ar ? 'سيتواصل معك فريقنا عبر واتساب أو البريد الإلكتروني لتأكيد التفاصيل والسعر النهائي. لم يتم خصم أي مبلغ.' : 'Our team will contact you on WhatsApp or email to confirm the details and final price. Nothing has been charged.'}</p><p>${ar ? 'رقم المرجع' : 'Reference'}: <b>${e.reference}</b></p>`, e.lang)
  };
  const studio = {
    subject: `New event enquiry ${e.reference}: ${e.event_type}, ${e.guests} guests`,
    html: layout('New event enquiry', `<table style="font-size:14px">${Object.entries({
      Name: e.name, Email: e.email, Phone: e.phone, Event: e.event_type, Package: e.package_id || 'None', Date: e.preferred_date,
      Guests: e.guests, Location: e.location + (e.location_details ? ` (${e.location_details})` : ''), Requirements: e.requirements || 'None'
    }).map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5b6378">${k}</td><td>${esc(v)}</td></tr>`).join('')}</table>`, 'en')
  };
  return { customer, studio };
}
