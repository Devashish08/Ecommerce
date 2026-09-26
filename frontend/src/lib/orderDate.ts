const timeZone = 'Asia/Kolkata';

const dateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone,
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes) {
  return parts.find((value) => value.type === type)?.value;
}

export function formatOrderDateIST(value: string | Date) {
  const parts = dateFormatter.formatToParts(new Date(value));
  return `${part(parts, 'day')} ${part(parts, 'month')} ${part(parts, 'year')}`;
}

export function formatOrderTimeIST(value: string | Date) {
  const parts = timeFormatter.formatToParts(new Date(value));
  return `${part(parts, 'hour')}:${part(parts, 'minute')} ${part(parts, 'dayPeriod')} IST`;
}

export function formatOrderDateTimeIST(value: string | Date) {
  return `${formatOrderDateIST(value)}, ${formatOrderTimeIST(value)}`;
}
