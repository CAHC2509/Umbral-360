import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

export async function openTour(
  page: Page,
  tenant = 'casa-lumen',
  tour = 'showroom',
): Promise<void> {
  await page.goto(`/t/${tenant}/${tour}`);
  await expect(
    page.getByRole('dialog', { name: /Quién te acompaña|Who will guide you/ }),
  ).toBeVisible({
    timeout: 30_000,
  });
}

export async function chooseGuide(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`(Elegir a|Choose) ${name}`) }).click();
  await expect(page.getByRole('complementary', { name })).toBeVisible();
}

export function hotspot(page: Page, id: string): Locator {
  return page.locator(`[data-hotspot="${id}"]`);
}

export async function turnUntilCentered(
  page: Page,
  id: string,
  key: 'ArrowLeft' | 'ArrowRight',
): Promise<void> {
  await page.getByTestId('viewer-stage').locator('canvas').focus();
  const viewport = page.viewportSize() ?? { width: 1440, height: 900 };
  for (let step = 0; step < 80; step++) {
    if ((await hotspot(page, id).getAttribute('data-visible')) === 'true') {
      const box = await hotspot(page, id).boundingBox();
      const center = box ? box.x + box.width / 2 : -1;
      if (center > viewport.width * 0.35 && center < viewport.width * 0.65) return;
    }
    await page.keyboard.press(key);
  }
  throw new Error(`Hotspot ${id} never reached the center of the view`);
}

export async function lastAnswer(page: Page): Promise<Locator> {
  const answers = page.getByRole('complementary').locator('ol > li');
  await expect(answers.last()).not.toHaveText(/Pensando|Thinking/);
  return answers.last();
}
