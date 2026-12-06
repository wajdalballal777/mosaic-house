// Chooses the payment provider from configuration. Add other providers (e.g. Amazon Payment
// Services, Checkout.com, Wix Payments) by implementing { createPayment, retrievePayment }.
import { config } from '../../lib/env.js';
import { tapProvider } from './tap.js';
import { testProvider } from './test.js';

export const PAYMENT_METHODS = ['card', 'applepay', 'benefitpay'];

export function getProvider(name = config.payment.provider) {
  if (name === 'tap') return tapProvider;
  if (name === 'test') {
    if (config.isProduction && !config.payment.allowTestInProduction) throw new Error('Test payments are disabled in production.');
    return testProvider;
  }
  throw new Error(`Unknown payment provider "${name}"`);
}

export const paymentMode = () => ({ provider: config.payment.provider, testMode: config.payment.provider === 'test' });
