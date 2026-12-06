// Server-side validation. Every field error is returned with a stable key the frontend translates.
import { badRequest } from './http.js';

export class Validator {
  constructor(input) { this.input = input || {}; this.errors = {}; this.out = {}; }

  fail(field, code) { if (!this.errors[field]) this.errors[field] = code; return this; }

  string(field, { required = true, min = 1, max = 200, pattern, trim = true, as } = {}) {
    let v = this.input[field];
    const key = as || field;
    if (v === undefined || v === null || v === '') {
      if (required) this.fail(field, 'required');
      else this.out[key] = '';
      return this;
    }
    if (typeof v !== 'string') return this.fail(field, 'invalid');
    if (trim) v = v.trim().replace(/\s+/g, ' ');
    if (required && v.length < min) return this.fail(field, v.length ? 'too_short' : 'required');
    if (v.length > max) return this.fail(field, 'too_long');
    if (pattern && v && !pattern.test(v)) return this.fail(field, 'invalid');
    // Strip control characters
    this.out[key] = v.replace(/[\u0000-\u001F\u007F]/g, '');
    return this;
  }

  text(field, opts = {}) {
    // multi-line free text
    let v = this.input[field];
    if (v === undefined || v === null || v === '') { if (opts.required) this.fail(field, 'required'); else this.out[field] = ''; return this; }
    if (typeof v !== 'string') return this.fail(field, 'invalid');
    v = v.replace(/\r\n/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim();
    if (v.length > (opts.max || 2000)) return this.fail(field, 'too_long');
    this.out[field] = v;
    return this;
  }

  email(field, opts = {}) {
    this.string(field, { max: 254, ...opts });
    const v = this.out[field];
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { delete this.out[field]; this.fail(field, 'invalid_email'); }
    else if (v) this.out[field] = v.toLowerCase();
    return this;
  }

  phone(field, opts = {}) {
    this.string(field, { max: 24, ...opts });
    const v = this.out[field];
    if (v) {
      const digits = v.replace(/[^\d+]/g, '');
      if (!/^\+?\d{8,15}$/.test(digits)) { delete this.out[field]; this.fail(field, 'invalid_phone'); }
      else this.out[field] = digits;
    }
    return this;
  }

  int(field, { required = true, min = -Infinity, max = Infinity } = {}) {
    const v = this.input[field];
    if (v === undefined || v === null || v === '') { if (required) this.fail(field, 'required'); return this; }
    const n = Number(v);
    if (!Number.isInteger(n)) return this.fail(field, 'invalid');
    if (n < min) return this.fail(field, 'too_small');
    if (n > max) return this.fail(field, 'too_large');
    this.out[field] = n;
    return this;
  }

  oneOf(field, values, { required = true } = {}) {
    const v = this.input[field];
    if (v === undefined || v === null || v === '') { if (required) this.fail(field, 'required'); return this; }
    if (!values.includes(v)) return this.fail(field, 'invalid');
    this.out[field] = v;
    return this;
  }

  date(field, { required = true, notPast = false } = {}) {
    const v = this.input[field];
    if (!v) { if (required) this.fail(field, 'required'); return this; }
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) return this.fail(field, 'invalid_date');
    if (notPast && v < todayInBahrain()) return this.fail(field, 'date_in_past');
    this.out[field] = v;
    return this;
  }

  bool(field) { this.out[field] = this.input[field] === true; return this; }

  done() {
    if (Object.keys(this.errors).length) throw badRequest('validation_failed', 'Please check the highlighted fields.', { fields: this.errors });
    return this.out;
  }
}

export const validate = (input) => new Validator(input);

/** Today's date in Bahrain (UTC+3, no DST) as YYYY-MM-DD. */
export function todayInBahrain(now = Date.now()) {
  return new Date(now + 3 * 3600_000).toISOString().slice(0, 10);
}
/** Current time in Bahrain as HH:MM. */
export function nowTimeInBahrain(now = Date.now()) {
  return new Date(now + 3 * 3600_000).toISOString().slice(11, 16);
}
export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function weekday(dateStr) { return new Date(dateStr + 'T00:00:00Z').getUTCDay(); } // 0 = Sunday
