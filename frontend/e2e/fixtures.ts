import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

// A development sign-in token. The API makes the user on the first request.
export function devToken(uid: string, name: string): string {
  const query = new URLSearchParams({ email: `${uid}@example.test`, name });
  return `dev:${uid}?${query}`;
}

// The users of backend/scripts/seed_dev.sh.
export const users = {
  groceryAdmin: 'dev:dev-shop-admin-grocery?email=grocery-admin%40example.test&name=Green+Grocery+Admin',
  stationeryAdmin: 'dev:dev-shop-admin-stationery?email=stationery-admin%40example.test&name=Stationery+Admin',
  superAdmin: 'dev:dev-super-admin?email=super-admin%40example.test&name=Dev+Super+Admin',
} as const;

// Key of frontend/src/lib/devAuth.ts.
const DEV_AUTH_STORAGE_KEY = 'dev-auth-token';

export async function signInAs(context: BrowserContext, token: string) {
  // This runs on every page load. The mark in the tab's session storage makes
  // it sign in once, so a sign-out in the test stays a sign-out.
  await context.addInitScript(
    ([key, value]) => {
      if (window.sessionStorage.getItem('e2e-signed-in')) return;
      window.sessionStorage.setItem('e2e-signed-in', '1');
      window.localStorage.setItem(key, value);
    },
    [DEV_AUTH_STORAGE_KEY, token] as const,
  );
}

function visitorAddress(seed: string): string {
  const hash = [...seed].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 65536, 7);
  return `198.51.${Math.floor(hash / 256)}.${hash % 256}`;
}

export const test = base.extend({
  // The API limits requests per visitor address. The test stack reads that
  // address from X-Real-IP, so one address for each test keeps a test from
  // using up the limits of the next one.
  context: async ({ context }, provide, testInfo) => {
    await context.setExtraHTTPHeaders({ 'X-Real-IP': visitorAddress(`${testInfo.testId}/${testInfo.retry}`) });
    await provide(context);
  },
});

// A second person in the same test: a page of its own, signed in with `token`.
export async function pageOf(browser: Browser, token: string): Promise<Page> {
  const context = await browser.newContext({
    extraHTTPHeaders: { 'X-Real-IP': visitorAddress(`${token}/${test.info().testId}`) },
  });
  await signInAs(context, token);
  return context.newPage();
}

// Names, slugs and phone numbers that no earlier test and no earlier run used.
export function unique(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
}

export function phoneNumber(): string {
  return `9${Math.floor(Math.random() * 1e9).toString().padStart(9, '0')}`;
}

export async function addToCart(page: Page, shop: string, product: string, expectedCount = 1) {
  await page.goto(`/${shop}/product/${product}`);
  await page.getByRole('button', { name: 'Add to Cart' }).click();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Cart' })).toContainText(String(expectedCount));
}

export type PlacedOrder = { number: string; id: string };

// Call on the order page that opens after "Place Order".
export async function placedOrder(page: Page): Promise<PlacedOrder> {
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  const label = await page.getByText(/^Order #\d+$/).innerText();
  return { number: label.replace('Order #', ''), id: page.url().split('/').pop()! };
}

export async function placeGuestPickupOrder(page: Page, shop: string, product: string, name: string): Promise<PlacedOrder> {
  await addToCart(page, shop, product);
  await page.goto(`/${shop}/checkout`);
  await page.getByRole('radio', { name: /Store Pickup/ }).check();
  await page.getByRole('textbox', { name: 'Full Name' }).fill(name);
  await page.getByRole('textbox', { name: 'Phone Number' }).fill(phoneNumber());
  await page.getByRole('checkbox', { name: /I agree/ }).check();
  await page.getByRole('button', { name: /Place Order/ }).click();
  return placedOrder(page);
}

export { expect };
