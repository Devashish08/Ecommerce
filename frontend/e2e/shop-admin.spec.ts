import { addToCart, devToken, expect, pageOf, phoneNumber, placedOrder, placeGuestPickupOrder, signInAs, test, unique, users } from './fixtures';

test('the shopkeeper adds a product, a guest orders it, and the stock goes down', async ({ page, browser }) => {
  const name = `Mango ${unique()}`;
  const admin = await pageOf(browser, users.groceryAdmin);
  await admin.goto('/admin/products/new');
  await admin.getByRole('textbox', { name: 'Name' }).fill(name);
  await admin.getByRole('spinbutton', { name: 'Price *' }).fill('120');
  await admin.getByRole('spinbutton', { name: 'Stock *' }).fill('3');
  await admin.getByRole('button', { name: 'Create Product' }).click();
  await admin.waitForURL(/\/admin\/products$/);
  const row = admin.getByRole('row').filter({ hasText: name });
  await expect(row.getByRole('status')).toHaveText('3');

  await page.goto(`/green-grocery/search?q=${encodeURIComponent(name)}`);
  await page.getByRole('heading', { name }).getByRole('link').click();
  await expect(page.getByRole('main')).toContainText('₹120');
  await page.getByRole('button', { name: 'Add to Cart' }).click();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Cart' })).toContainText('1');
  await page.goto('/green-grocery/checkout');
  await page.getByRole('radio', { name: /Store Pickup/ }).check();
  await page.getByRole('textbox', { name: 'Full Name' }).fill('Mango Guest');
  await page.getByRole('textbox', { name: 'Phone Number' }).fill(phoneNumber());
  await page.getByRole('checkbox', { name: /I agree/ }).check();
  await page.getByRole('button', { name: 'Place Order - ₹120' }).click();
  await placedOrder(page);

  await admin.reload();
  await expect(row.getByRole('status')).toHaveText('2');
});

test('a customer who is no shopkeeper cannot open the admin area', async ({ page, context }) => {
  await signInAs(context, devToken(`e2e-customer-${unique()}`, 'Plain Customer'));
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Access Denied' })).toBeVisible();
  await page.goto('/super-admin');
  await expect(page.getByRole('heading', { name: 'Platform management' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create shop' })).toHaveCount(0);
});

test('a visitor who is not signed in gets no admin area, only the way to the sign-in page', async ({ page }) => {
  await page.goto('/admin/orders');
  await expect(page.getByRole('heading', { name: 'Access Denied' })).toBeVisible();
  await expect(page.getByText('Please log in to access the admin panel.')).toBeVisible();
  await page.getByRole('button', { name: 'Go to Login' }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
});

test('a shopkeeper cannot see or open an order of another shop', async ({ page, browser }) => {
  const guest = `Guest ${unique()}`;
  const order = await placeGuestPickupOrder(page, 'green-grocery', 'bananas', guest);

  const own = await pageOf(browser, users.groceryAdmin);
  await own.goto('/admin/orders');
  await expect(own.getByRole('main')).toContainText(guest);

  const other = await pageOf(browser, users.stationeryAdmin);
  await other.goto('/admin/orders');
  await expect(other.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible();
  await expect(other.getByRole('main')).not.toContainText(guest);
  await other.goto(`/admin/orders/${order.id}`);
  await expect(other).toHaveURL(/\/admin\/orders$/);
  await expect(other.getByRole('main')).not.toContainText(guest);
});

test('the shopkeeper pauses new orders and a customer cannot order until the pause ends', async ({ page, browser }) => {
  const admin = await pageOf(browser, users.stationeryAdmin);
  const setPause = async (on: boolean) => {
    await admin.goto('/admin/settings');
    await admin.getByRole('switch', { name: 'Pause new orders' }).setChecked(on);
    if (on) await admin.getByRole('textbox', { name: 'Message for customers' }).fill('Back on Monday');
    const saved = admin.waitForResponse((response) => response.request().method() !== 'GET' && response.url().includes('/api/'));
    await admin.getByRole('button', { name: 'Save Changes' }).click();
    expect((await saved).status()).toBe(200);
  };
  const fillCheckout = async () => {
    await page.goto('/paper-trail/checkout');
    await page.getByRole('radio', { name: /Store Pickup/ }).check();
    await page.getByRole('textbox', { name: 'Full Name' }).fill('Paused Guest');
    await page.getByRole('textbox', { name: 'Phone Number' }).fill(phoneNumber());
    await page.getByRole('checkbox', { name: /I agree/ }).check();
  };

  await addToCart(page, 'paper-trail', 'desk-organizer');
  try {
    await setPause(true);
    await fillCheckout();
    await page.getByRole('button', { name: /Place Order/ }).click();
    await expect(page.getByRole('main')).toContainText('Back on Monday');
    await expect(page).toHaveURL(/\/paper-trail\/checkout$/);
  } finally {
    // The other tests order from this shop.
    await setPause(false);
  }

  await fillCheckout();
  await page.getByRole('button', { name: /Place Order/ }).click();
  await placedOrder(page);
});
