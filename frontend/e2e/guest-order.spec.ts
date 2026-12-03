import { addToCart, expect, pageOf, phoneNumber, placedOrder, placeGuestPickupOrder, test, users } from './fixtures';

test('a guest orders for pickup, the shop confirms, and the guest sees it', async ({ page, browser }) => {
  const order = await placeGuestPickupOrder(page, 'green-grocery', 'tomatoes', 'Pickup Guest');
  await expect(page.getByRole('heading', { level: 1, name: 'Order Placed' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Pay at Store');
  await expect(page.getByRole('link', { name: 'Send message' })).toHaveAttribute('href', new RegExp(`^https://wa\\.me/919999999901\\?text=.*${order.number}`));

  const admin = await pageOf(browser, users.groceryAdmin);
  await admin.goto('/admin/orders');
  const row = admin.getByRole('listitem').filter({ has: admin.getByRole('link', { name: `Open order ${order.number}` }) });
  await expect(row).toContainText('Pickup Guest');
  await row.getByRole('button', { name: 'Confirm order' }).click();
  await expect(row.getByRole('combobox', { name: 'Order status' })).toHaveText('Confirmed');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Order Confirmed' })).toBeVisible();
});

test('a guest orders for delivery and pays the delivery fee', async ({ page }) => {
  await addToCart(page, 'green-grocery', 'spinach-bunch');
  await page.goto('/green-grocery/checkout');
  await expect(page.getByRole('radio', { name: /^Delivery/ })).toBeChecked();

  const details = page.getByRole('textbox', { name: 'Full Name' });
  await details.first().fill('Delivery Guest');
  await page.getByRole('textbox', { name: 'Phone Number' }).first().fill(phoneNumber());
  await details.last().fill('Delivery Guest');
  await page.getByRole('textbox', { name: 'Phone Number' }).last().fill(phoneNumber());
  await page.getByRole('textbox', { name: 'Address Line 1' }).fill('Flat 4, Test House');
  await page.getByRole('textbox', { name: 'City' }).fill('Pune');
  await page.getByRole('textbox', { name: 'State' }).fill('Maharashtra');
  await page.getByRole('textbox', { name: 'Pincode' }).fill('411001');
  await page.getByRole('checkbox', { name: /I agree/ }).check();
  // Spinach ₹30 and the shop's delivery fee ₹40.
  await page.getByRole('button', { name: 'Place Order - ₹70' }).click();

  await placedOrder(page);
  const main = page.getByRole('main');
  await expect(main).toContainText('Cash on Delivery');
  await expect(main).toContainText('Flat 4, Test House');
  await expect(main).toContainText(/Delivery Charge\s*₹40\s*Total\s*₹70/);
});

test('a delivery to a pincode that the shop does not serve is refused', async ({ page }) => {
  await addToCart(page, 'green-grocery', 'spinach-bunch');
  await page.goto('/green-grocery/checkout');
  await page.getByRole('textbox', { name: 'Full Name' }).first().fill('Far Guest');
  await page.getByRole('textbox', { name: 'Phone Number' }).first().fill(phoneNumber());
  await page.getByRole('textbox', { name: 'Full Name' }).last().fill('Far Guest');
  await page.getByRole('textbox', { name: 'Phone Number' }).last().fill(phoneNumber());
  await page.getByRole('textbox', { name: 'Address Line 1' }).fill('Flat 9, Far House');
  await page.getByRole('textbox', { name: 'City' }).fill('Mumbai');
  await page.getByRole('textbox', { name: 'State' }).fill('Maharashtra');
  await page.getByRole('textbox', { name: 'Pincode' }).fill('400001');
  await page.getByRole('checkbox', { name: /I agree/ }).check();
  await page.getByRole('button', { name: /Place Order/ }).click();

  await expect(page.getByRole('main')).toContainText('Delivery not available in this area');
  await expect(page).toHaveURL(/\/green-grocery\/checkout$/);
});
