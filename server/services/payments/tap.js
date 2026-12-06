// Tap Payments (https://developers.tap.company) — supports Bahrain: cards, Apple Pay and BENEFIT/BenefitPay.
// Uses the Charges API with a hosted payment page. Card details never touch our server.
import { config } from '../../lib/env.js';

const STATUS = {
  CAPTURED: 'paid',
  INITIATED: 'pending', IN_PROGRESS: 'pending', AUTHORIZED: 'pending',
  ABANDONED: 'cancelled', CANCELLED: 'cancelled', VOID: 'cancelled',
  DECLINED: 'failed', FAILED: 'failed', RESTRICTED: 'failed', TIMEDOUT: 'failed', UNKNOWN: 'failed'
};

async function tapFetch(path, init = {}) {
  const res = await fetch(config.payment.tapApiBase + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${config.payment.tapSecretKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.headers || {})
    },
    signal: AbortSignal.timeout(20_000)
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.errors?.map((e) => e.description).join('; ') || `Tap API error ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return body;
}

export const tapProvider = {
  name: 'tap',
  async createPayment(order, { returnUrl, webhookUrl }) {
    const [first, ...rest] = order.customer.name.split(' ');
    const phone = order.customer.phone.replace(/^\+?973/, '');
    const body = {
      amount: Number((order.totals.totalFils / 1000).toFixed(3)),
      currency: 'BHD',
      customer_initiated: true,
      threeDSecure: true,
      save_card: false,
      description: `Mosaic House order ${order.reference}`,
      metadata: { order_reference: order.reference },
      reference: { transaction: order.reference, order: order.reference },
      receipt: { email: true, sms: false },
      customer: {
        first_name: first || order.customer.name,
        last_name: rest.join(' ') || '-',
        email: order.customer.email,
        phone: { country_code: '973', number: phone }
      },
      ...(config.payment.tapMerchantId ? { merchant: { id: config.payment.tapMerchantId } } : {}),
      source: { id: config.payment.tapSources[order.paymentMethod] },
      post: { url: webhookUrl },
      redirect: { url: returnUrl }
    };
    const charge = await tapFetch('/charges', { method: 'POST', body: JSON.stringify(body) });
    if (!charge?.transaction?.url) throw new Error('Tap did not return a payment page URL.');
    return { paymentId: charge.id, redirectUrl: charge.transaction.url, rawStatus: charge.status };
  },
  /** Source of truth: always re-fetch the charge from Tap rather than trusting a redirect or webhook body. */
  async retrievePayment(paymentId) {
    const charge = await tapFetch(`/charges/${encodeURIComponent(paymentId)}`);
    return {
      status: STATUS[charge.status] || 'failed',
      rawStatus: charge.status,
      amountFils: Math.round(Number(charge.amount) * 1000),
      currency: charge.currency,
      reference: charge?.reference?.order || charge?.metadata?.order_reference
    };
  }
};
