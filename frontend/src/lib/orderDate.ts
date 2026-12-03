import { dateLocale } from './utils';

const timeZone = 'Asia/Kolkata';

// English keeps the form that the printed bill has always had ("03 Dec 2026").
const formatLocale = (locale: string) => (locale === 'en' ? 'en-US' : dateLocale(locale));

const formatters = new Map<string, { date: Intl.DateTimeFormat; time: Intl.DateTimeFormat }>();

function formattersFor(locale: string) {
  let found = formatters.get(locale);
  if (!found) {
    found = {
      date: new Intl.DateTimeFormat(formatLocale(locale), { timeZone, day: '2-digit', month: 'short', year: 'numeric' }),
      time: new Intl.DateTimeFormat(formatLocale(locale), { timeZone, hour: '2-digit', minute: '2-digit', hour12: true }),
    };
    formatters.set(locale, found);
  }
  return found;
}

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes) {
  return parts.find((value) => value.type === type)?.value;
}

export function formatOrderDateIST(value: string | Date, locale = 'en') {
  const parts = formattersFor(locale).date.formatToParts(new Date(value));
  return `${part(parts, 'day')} ${part(parts, 'month')} ${part(parts, 'year')}`;
}

export function formatOrderTimeIST(value: string | Date, locale = 'en') {
  const parts = formattersFor(locale).time.formatToParts(new Date(value));
  return `${part(parts, 'hour')}:${part(parts, 'minute')} ${part(parts, 'dayPeriod')} IST`;
}

export function formatOrderDateTimeIST(value: string | Date, locale = 'en') {
  return `${formatOrderDateIST(value, locale)}, ${formatOrderTimeIST(value, locale)}`;
}
