import { expect, test } from '@playwright/test';

// One usage list for every device: the phone (YouTube), the browser extension (youtube.com) and the computer each write their own document;
// the Focus page shows them together and adds the same site/app up.
test('usage from several devices is shown together on the Focus page', async ({ page }) => {
  const email = `use${Date.now()}@example.com`;
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Uma Usage');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Uma/ })).toBeVisible({ timeout: 30_000 });

  const si = await fetch('http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9', returnSecureToken: true }),
  });
  const uid = (await si.json()).localId as string;
  const tz = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  const put = async (deviceId: string, kind: string, name: string, items: Record<string, number>) => {
    const r = await fetch(`http://localhost:8080/v1/projects/demo-kairo/databases/(default)/documents/users/${uid}/usage?documentId=${day}_${deviceId}`, {
      method: 'POST', headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
      body: JSON.stringify({ fields: {
        id: { stringValue: `${day}_${deviceId}` }, day: { stringValue: day }, deviceId: { stringValue: deviceId }, kind: { stringValue: kind }, name: { stringValue: name },
        items: { mapValue: { fields: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { integerValue: String(v) }])) } }, updatedAt: { integerValue: String(Date.now()) },
      } }),
    });
    expect(r.ok).toBeTruthy();
  };
  await put('phone1', 'android', 'Android app', { YouTube: 1800, Instagram: 600 });
  await put('ext1', 'extension', 'Browser extension', { 'youtube.com': 1200, 'github.com': 900 });

  await page.getByRole('link', { name: 'Focus' }).first().click();
  const card = page.getByTestId('usage-card');
  await expect(card).toContainText('YouTube', { timeout: 15_000 });
  await expect(card).toContainText('50 min');                       // 30 min on the phone + 20 min in the browser
  await expect(card).toContainText('Android app: 40 min');
  await expect(card).toContainText('Browser extension: 35 min');
});
