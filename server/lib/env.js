// Loads .env (if present) without external dependencies and exposes typed config.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m || line.trim().startsWith('#')) continue;
    let value = m[2];
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, '').trim(); // allow "KEY=value   # comment"
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

const bool = (v, d = false) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));

const isProduction = process.env.NODE_ENV === 'production';

export const config = {
  isProduction,
  port: Number(process.env.PORT || 3000),
  publicUrl: (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, ''),
  databasePath: process.env.DATABASE_PATH || path.join(ROOT, 'database', 'mosaic-house.sqlite'),
  adminToken: process.env.ADMIN_TOKEN || '',
  sessionSecret: process.env.SESSION_SECRET || (isProduction ? '' : 'dev-only-session-secret-change-me'),
  payment: {
    // "tap" = live/sandbox Tap Payments, "test" = local clearly-labelled test mode (no money moves)
    provider: process.env.PAYMENT_PROVIDER || (process.env.TAP_SECRET_KEY ? 'tap' : 'test'),
    allowTestInProduction: bool(process.env.ALLOW_TEST_PAYMENTS, false),
    tapSecretKey: process.env.TAP_SECRET_KEY || '',
    tapMerchantId: process.env.TAP_MERCHANT_ID || '',
    tapApiBase: process.env.TAP_API_BASE || 'https://api.tap.company/v2',
    tapSources: {
      card: process.env.TAP_SOURCE_CARD || 'src_card',
      applepay: process.env.TAP_SOURCE_APPLEPAY || 'src_apple_pay',
      benefitpay: process.env.TAP_SOURCE_BENEFITPAY || 'src_bh.benefit'
    }
  },
  email: {
    resendApiKey: process.env.RESEND_API_KEY || '',
    from: process.env.EMAIL_FROM || 'Mosaic House <orders@example.com>',
    studioInbox: process.env.STUDIO_EMAIL || 'studio@example.com'
  }
};

export function assertProductionConfig() {
  if (!config.isProduction) return [];
  const problems = [];
  if (!config.sessionSecret || config.sessionSecret.length < 32) problems.push('SESSION_SECRET must be at least 32 characters in production.');
  if (!config.adminToken || config.adminToken.length < 24) problems.push('ADMIN_TOKEN must be at least 24 characters in production.');
  if (config.payment.provider === 'test' && !config.payment.allowTestInProduction) problems.push('PAYMENT_PROVIDER=test is blocked in production. Set TAP_SECRET_KEY (or ALLOW_TEST_PAYMENTS=true for a staging site).');
  if (config.payment.provider === 'tap' && !config.payment.tapSecretKey) problems.push('TAP_SECRET_KEY is required when PAYMENT_PROVIDER=tap.');
  return problems;
}
