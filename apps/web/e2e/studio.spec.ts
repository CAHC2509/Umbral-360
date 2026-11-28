import { expect, test } from '@playwright/test';
import { chooseGuide, hotspot, openTour } from './helpers';

test.describe('studio', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/studio');
    await page.getByRole('button', { name: 'Entrar como editor de demo' }).click();
    await expect(page.getByRole('heading', { name: 'Casa Lumen', level: 1 })).toBeVisible();
  });

  test('publishes an edit that visitors see right away', async ({ page }) => {
    await page.getByRole('button', { name: 'Editar' }).click();
    await expect(page.getByText('Guardado')).toBeVisible();

    await page.getByRole('button', { name: 'Colocar hotspot' }).click();
    const canvas = page.locator('section canvas').first();
    const box = await canvas.boundingBox();
    if (!box) throw new Error('viewer canvas not rendered');
    await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.35);
    await page.getByLabel('Etiqueta (español)').fill('Pared de estuco');
    await expect(page.getByText('Guardado')).toBeVisible();

    await page.getByRole('button', { name: 'Publicar' }).click();
    await expect(page.getByText('Publicado como versión 2')).toBeVisible();

    await openTour(page);
    await chooseGuide(page, 'Valeria');
    await expect(page.getByRole('button', { name: 'Pared de estuco' })).toBeAttached();
    await expect(hotspot(page, 'hs-sofa-lino')).toBeAttached();
  });

  test('shows each client its own catalog and enforces roles', async ({ page }) => {
    await page.getByRole('tab', { name: 'Catálogo' }).click();
    await expect(page.getByText('Sofá Lino 3 puestos')).toBeVisible();
    await expect(page.getByText('Caballo de faena')).toHaveCount(0);

    await page.getByLabel('Cliente').selectOption({ label: 'Museo Arcilla' });
    await expect(page.getByText('Editor', { exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Catálogo' }).click();
    await expect(page.getByText('Caballo de faena')).toBeVisible();
    await expect(page.getByText('Sofá Lino 3 puestos')).toHaveCount(0);

    await page.getByRole('tab', { name: 'Equipo' }).click();
    await expect(page.getByRole('button', { name: 'Invitar' })).toHaveCount(0);
  });
});
