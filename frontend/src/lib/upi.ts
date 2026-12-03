// The same UPI address rule as backend/internal/api/shop_settings.go: after trimming and
// lower-casing, a handle of 2 to 256 characters, an at sign and a bank code of letters.
export const UPI_ID_PATTERN = /^[a-z0-9._-]{2,256}@[a-z]{2,64}$/;

export function normalizeUpiId(value: string): string {
  return value.trim().toLowerCase();
}

interface UpiPayLinkInput {
  upiId: string;
  payeeName: string;
  amountPaise: number;
  note: string;
}

// An amount in paise as rupees with two decimals. Whole-number arithmetic keeps
// 6505 paise at 65.05, which a float division can not promise for every amount.
function rupeesFromPaise(amountPaise: number): string {
  const paise = Math.max(0, Math.round(amountPaise));
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;
}

// The link that opens a UPI app with the payee, amount and note filled in. Every value is
// encoded, so a name with "&" can not add a parameter of its own.
export function buildUpiPayLink({ upiId, payeeName, amountPaise, note }: UpiPayLinkInput): string {
  const query = [
    ['pa', upiId],
    ['pn', payeeName],
    ['am', rupeesFromPaise(amountPaise)],
    ['cu', 'INR'],
    ['tn', note],
  ].map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  return `upi://pay?${query.join('&')}`;
}
