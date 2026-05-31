const APP_ORIGIN = 'https://app.local';

export function safeRedirectPath(value: string | null | undefined, fallback = '/'): string {
  const raw = value?.trim();
  if (!raw) return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;

  try {
    const parsed = new URL(raw, APP_ORIGIN);
    if (parsed.origin !== APP_ORIGIN) return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
