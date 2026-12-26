import type { Page } from '@playwright/test';
/** Fills the two fields (date and time) of a Kairo date-and-time input from a `YYYY-MM-DDTHH:MM` value. */
export async function fillDT(page: Page, label: string, value: string) {
  const [d, t] = value.split('T');
  await page.getByLabel(`${label} date`, { exact: true }).fill(d!);
  await page.getByLabel(`${label} time`, { exact: true }).fill(t!);
  await page.getByLabel(`${label} time`, { exact: true }).blur();
}
