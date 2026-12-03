import { expect, test } from './fixtures';

test('a shop home page arrives with its products', async ({ page }) => {
  const response = await page.goto('/green-grocery');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('link', { name: /Cow Milk/ }).first()).toBeVisible();
});

test('the search page works in a production build', async ({ page }) => {
  const response = await page.goto('/green-grocery/search?q=milk');
  expect(response?.status()).toBe(200);
  await expect(page.getByText(/Cow Milk/).first()).toBeVisible();
});

test('an unknown shop answers 404', async ({ page }) => {
  const response = await page.goto('/no-such-shop');
  expect(response?.status()).toBe(404);
});

test('the Hindi shop page uses the Hindi texts', async ({ page }) => {
  await page.goto('/hi/green-grocery');
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
});
