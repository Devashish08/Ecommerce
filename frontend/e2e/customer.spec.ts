import { addToCart, devToken, expect, phoneNumber, placedOrder, signInAs, test, unique } from './fixtures';

test('a signed-in customer orders, finds the order in the history, and signs out', async ({ page, context }) => {
  const name = `Customer ${unique()}`;
  await signInAs(context, devToken(`e2e-customer-${unique()}`, name));

  await addToCart(page, 'paper-trail', 'blue-ball-pens-pack');
  await page.goto('/paper-trail/checkout');
  await page.getByRole('radio', { name: /Store Pickup/ }).check();
  // The form already knows the name of a signed-in customer.
  await expect(page.getByRole('textbox', { name: 'Contact name' })).toHaveValue(name);
  await page.getByRole('textbox', { name: 'Contact phone' }).fill(phoneNumber());
  await page.getByRole('checkbox', { name: /I agree/ }).check();
  await page.getByRole('button', { name: 'Place Order - ₹90' }).click();
  const order = await placedOrder(page);

  await page.goto('/account/orders');
  await expect(page.getByRole('main')).toContainText(order.number);
  await expect(page.getByRole('main')).toContainText('Paper Trail Stationery');

  await page.goto('/account');
  await page.getByRole('button', { name: 'Logout' }).click();
  await page.goto('/account/orders');
  await expect(page).toHaveURL(/\/auth\/login/);
});

test('the cart of a signed-in customer does not show to the next visitor of the browser', async ({ page, context }) => {
  await signInAs(context, devToken(`e2e-customer-${unique()}`, 'Cart Owner'));
  await addToCart(page, 'green-grocery', 'cow-milk');
  await page.goto('/account');
  await page.getByRole('button', { name: 'Logout' }).click();
  await expect(page).not.toHaveURL(/\/account$/);

  await page.goto('/green-grocery/cart');
  await expect(page.getByRole('main')).not.toContainText('Cow Milk');
});
