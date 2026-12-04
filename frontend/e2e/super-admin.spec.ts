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

test('the platform owner works in the admin area of one shop, then of another', async ({ browser }) => {
  const name = `Owner Pear ${unique()}`;
  const owner = await pageOf(browser, users.superAdmin);
  const banner = owner.getByRole('status').filter({ hasText: 'platform owner' });

  await owner.goto('/super-admin');
  await owner.getByRole('button', { name: 'Open admin area of Green Grocery' }).click();
  await expect(owner.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(banner).toContainText('You work in Green Grocery as the platform owner.');

  // A full page load keeps the shop open.
  await owner.goto('/admin/products/new');
  await expect(banner).toContainText('Green Grocery');
  await owner.getByRole('textbox', { name: 'Name' }).fill(name);
  await owner.getByRole('spinbutton', { name: 'Price *' }).fill('80');
  await owner.getByRole('spinbutton', { name: 'Stock *' }).fill('4');
  await owner.getByRole('button', { name: 'Create Product' }).click();
  await owner.waitForURL(/\/admin\/products$/);
  await expect(owner.getByRole('row').filter({ hasText: name })).toBeVisible();

  // The product belongs to that shop only.
  const grocer = await pageOf(browser, users.groceryAdmin);
  await grocer.goto('/admin/products');
  await expect(grocer.getByRole('row').filter({ hasText: name })).toBeVisible();
  const stationer = await pageOf(browser, users.stationeryAdmin);
  await stationer.goto('/admin/products');
  await expect(stationer.getByRole('row').filter({ hasText: 'A5 Ruled Notebook' })).toBeVisible();
  await expect(stationer.getByRole('main')).not.toContainText(name);

  await owner.getByRole('button', { name: 'Back to platform' }).click();
  await expect(owner.getByRole('heading', { name: 'Platform management' })).toBeVisible();
  await owner.getByRole('button', { name: 'Open admin area of Paper Trail Stationery' }).click();
  await expect(banner).toContainText('You work in Paper Trail Stationery as the platform owner.');
  await owner.goto('/admin/products');
  await expect(owner.getByRole('row').filter({ hasText: 'A5 Ruled Notebook' })).toBeVisible();
  await expect(owner.getByRole('main')).not.toContainText(name);

  // Without an open shop the admin area sends the owner back to the platform page.
  await owner.getByRole('button', { name: 'Back to platform' }).click();
  await expect(owner.getByRole('heading', { name: 'Platform management' })).toBeVisible();
  await owner.goto('/admin');
  await expect(owner).toHaveURL(/\/super-admin$/);
});
