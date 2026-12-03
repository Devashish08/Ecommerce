import { devToken, expect, pageOf, test, unique, users } from './fixtures';

test('the platform owner creates a shop and gives it a shopkeeper', async ({ page, browser }) => {
  const id = unique();
  const slug = `bakery-${id}`;
  const keeperUid = `e2e-keeper-${id}`;
  const keeperName = `Keeper ${id}`;

  // A person can be made shopkeeper after the first sign-in.
  const keeper = await pageOf(browser, devToken(keeperUid, keeperName));
  await keeper.goto('/account');
  await expect(keeper.getByRole('main')).toContainText(keeperName);
  await keeper.goto('/admin');
  await expect(keeper.getByRole('heading', { name: 'Access Denied' })).toBeVisible();

  const owner = await pageOf(browser, users.superAdmin);
  await owner.goto('/super-admin');
  await owner.getByRole('button', { name: 'Create shop' }).click();
  const dialog = owner.getByRole('dialog', { name: 'Create shop' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill(`Bakery ${id}`);
  await dialog.getByRole('textbox', { name: 'URL slug' }).fill(slug);
  await dialog.getByRole('textbox', { name: 'City' }).fill('Pune');
  await dialog.getByRole('textbox', { name: 'Pincode' }).fill('411005');
  await dialog.getByRole('textbox', { name: 'WhatsApp number' }).fill('+919999999903');
  await dialog.getByRole('textbox', { name: 'Address' }).fill('Shop 3, Test Lane');
  await dialog.getByRole('button', { name: 'Create shop' }).click();
  await expect(dialog).toBeHidden();
  await expect(owner.getByRole('row').filter({ hasText: `/${slug}` })).toContainText('Active');

  await owner.getByRole('combobox', { name: 'Shop' }).selectOption({ label: `Bakery ${id} (active)` });
  await owner.getByRole('textbox', { name: 'Find user' }).fill(keeperUid);
  await owner.getByRole('radio', { name: new RegExp(keeperUid) }).check();
  await owner.getByRole('button', { name: 'Assign as shop admin' }).click();
  await owner.getByRole('dialog', { name: 'Assign shop administrator?' }).getByRole('button', { name: 'Confirm assignment' }).click();
  await expect(owner.getByRole('row').filter({ hasText: keeperUid })).toContainText('shop admin');

  await keeper.goto('/admin');
  await expect(keeper.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(keeper.getByRole('main')).toContainText(`/${slug}`);

  const response = await page.goto(`/${slug}`);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: `Bakery ${id}` })).toBeVisible();
});

test('a platform owner cannot be made a shopkeeper', async ({ browser }) => {
  const owner = await pageOf(browser, users.superAdmin);
  await owner.goto('/super-admin');
  await owner.getByRole('combobox', { name: 'Shop' }).selectOption({ label: 'Green Grocery (active)' });
  await owner.getByRole('textbox', { name: 'Find user' }).fill('dev-super-admin');
  await owner.getByRole('radio', { name: /dev-super-admin/ }).check();
  await expect(owner.getByRole('main')).toContainText('Super admins use the platform workspace and cannot be assigned to a shop.');
  await expect(owner.getByRole('button', { name: 'Assign as shop admin' })).toBeDisabled();
});
