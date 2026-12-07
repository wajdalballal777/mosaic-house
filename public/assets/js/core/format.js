import { getLang, t } from './i18n.js?v=20261208b';

const locale = () => (getLang() === 'ar' ? 'ar-BH-u-nu-latn' : 'en-GB');

/** Money is handled in fils (1 BHD = 1000 fils) to avoid floating-point errors. */
export function money(fils) {
  const value = (Number(fils || 0) / 1000).toFixed(3);
  return getLang() === 'ar' ? `${value} د.ب` : `BD ${value}`;
}
export const fromBD = (bd) => Math.round(Number(bd) * 1000);

export function dateLong(iso) {
  return new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
}
export function dateShort(iso) {
  return new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
}
export function dayParts(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return {
    weekday: new Intl.DateTimeFormat(locale(), { weekday: 'short', timeZone: 'UTC' }).format(d),
    day: d.getUTCDate(),
    month: new Intl.DateTimeFormat(locale(), { month: 'short', timeZone: 'UTC' }).format(d)
  };
}
export function time(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, 0, 1, h, m)));
}
export function duration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return t('format.hoursMinutes', { h, m });
  if (h) return t(h === 1 ? 'format.hour' : 'format.hours', { h });
  return t('format.minutes', { m });
}
