import { test, expect } from '@playwright/test';

const user = process.env.WALKTHROUGH_ALUMNI_USER || process.env.SMOKE_ALUMNI_USER || '';
const password = process.env.WALKTHROUGH_ALUMNI_PASS || process.env.SMOKE_ALUMNI_PASS || '';
const expectIncremental = process.env.SMOKE_EXPECT_INCREMENTAL === '1';

test.describe('registration incremental payment preview', () => {
  test.skip(!user || !password, 'Set WALKTHROUGH_ALUMNI_USER and WALKTHROUGH_ALUMNI_PASS');

  test('adding one guest shows incremental due when fee is in flight', async ({ page }) => {
    await page.goto(`/login?next=${encodeURIComponent('/registration')}`);
    await page.waitForSelector('#login-username', { timeout: 30_000 });
    await page.fill('#login-username', user);
    await page.fill('#login-password', password);
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 60_000 });
    await page.goto('/registration');

    await page.getByRole('heading', { name: /complete payment|registration saved|your details/i }).first().waitFor({
      timeout: 60_000,
    });

    const guests = page.getByRole('spinbutton', {
      name: /number of guests attending the event/i,
    });
    await guests.waitFor({ timeout: 30_000 });
    const before = Number((await guests.inputValue()) || 0);
    test.skip(before >= 9, 'Already at max guests');

    const dueBefore = await page.getByText(/due now|amount due/i).first().textContent();
    const inFlight =
      (await page.getByText(/pending verification|payment already submitted|awaiting/i).count()) > 0 ||
      (dueBefore && /₹\s*0\.00|₹0\.00/.test(dueBefore) && before >= 0);

    await guests.fill(String(before + 1));
    await page.getByRole('heading', { name: /payment summary|additional payment/i }).scrollIntoViewIfNeeded();

    const dueLine = page.locator('text=/Due now|Amount due/i').locator('..');
    await expect(dueLine).toBeVisible();

    const dueText =
      (await page
        .getByText(/₹[\d,]+\.00/)
        .last()
        .textContent()) || '';

    if (expectIncremental || inFlight) {
      expect(dueText).toMatch(/₹\s*1[,]?000\.00/);
      await expect(
        page.getByRole('heading', { name: /additional payment/i }).or(page.getByText(/Pay only the extra amount/i))
      ).toBeVisible({ timeout: 5_000 });
    } else {
      test.info().annotations.push({
        type: 'note',
        description: 'Account has no in-flight payment; full fee due may be expected.',
      });
    }
  });
});