import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

const STORAGE_KEY = 'entite-timer:v1';

const summary = (page: Page) => page.locator('#summary');
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });
const blocks = (page: Page) => page.locator('#blocks > li');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('la page unique affiche le programme, ses réglages et le bouton Démarrer', async ({ page }) => {
  await expect(page.getByLabel('Nom du programme')).toHaveValue('Gainage');
  await expect(field(page, 'Préparation (s)')).toHaveValue('10');
  await expect(field(page, 'Nombre de tours')).toHaveValue('6');
  await expect(field(page, 'Retour au calme (s)')).toHaveValue('30');
  await expect(field(page, 'Repos entre séances (s)')).toHaveValue('60');
  await expect(blocks(page)).toHaveCount(2);
  await expect(page.getByLabel('Bips')).toBeChecked();
  await expect(summary(page)).toHaveText('6 tours · 4:30 au total');
  // Reachable without scrolling.
  await expect(page.getByRole('button', { name: 'Démarrer' })).toBeInViewport({ ratio: 1 });
});

test('Admin, code et sauvegarde JSON ont disparu, ainsi que le code enregistré', async ({ page }) => {
  await expect(page.getByText(/admin|json|exporter|importer|enregistrer/i)).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('entite-timer:pin', '{"salt":"a","hash":"b"}'));
  await page.reload();
  await expect(page.getByLabel('Nom du programme')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('entite-timer:pin'))).toBeNull();
});

test('le résumé suit la saisie et les réglages survivent au rechargement', async ({ page }) => {
  await field(page, 'Nombre de tours').fill('3');
  // 10 + 3 x 30 + 2 x 10 + 30
  await expect(summary(page)).toHaveText('3 tours · 2:30 au total');
  await field(page, 'Durée (s) du bloc 1').fill('40');
  await expect(summary(page)).toHaveText('3 tours · 3:00 au total');
  await page.getByLabel('Nom du programme').fill('Abdos');
  await page.getByLabel('Bips').uncheck();

  await page.reload();
  await expect(page.getByLabel('Nom du programme')).toHaveValue('Abdos');
  await expect(field(page, 'Durée (s) du bloc 1')).toHaveValue('40');
  await expect(summary(page)).toHaveText('3 tours · 3:00 au total');
  await expect(page.getByLabel('Bips')).not.toBeChecked();
});

test('un champ vidé retrouve sa valeur, une valeur hors limites est ramenée dans les bornes', async ({
  page,
}) => {
  const prepare = field(page, 'Préparation (s)');
  await prepare.focus();
  await prepare.press('End');
  await prepare.press('Backspace');
  await prepare.press('Backspace');
  await expect(prepare).toHaveValue('');
  await prepare.blur();
  await expect(prepare).toHaveValue('10');
  await expect(summary(page)).toHaveText('6 tours · 4:30 au total');

  const rounds = field(page, 'Nombre de tours');
  await rounds.fill('500');
  await rounds.blur();
  await expect(rounds).toHaveValue('99');

  const name = page.getByLabel('Nom du programme');
  await name.fill('');
  await name.blur();
  await expect(name).toHaveValue('Gainage');
});

test("les blocs d'un tour s'ajoutent, se déplacent et se retirent", async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Retirer le bloc 1' })).toBeDisabled();

  await page.getByRole('button', { name: 'Ajouter un travail' }).click();
  await expect(blocks(page)).toHaveCount(3);
  await page.getByLabel('Nom du bloc 3').fill('Squats');

  await page.getByRole('button', { name: 'Monter le bloc 3' }).click();
  await expect(page.getByLabel('Nom du bloc 2')).toHaveValue('Squats');
  await expect(page.getByRole('button', { name: 'Monter le bloc 2' })).toBeFocused();
  await page.getByRole('button', { name: 'Descendre le bloc 1' }).click();
  await expect(page.getByLabel('Nom du bloc 1')).toHaveValue('Squats');

  await page.getByRole('button', { name: 'Retirer le bloc 2' }).click();
  await expect(blocks(page)).toHaveCount(2);
  await page.reload();
  await expect(page.getByLabel('Nom du bloc 1')).toHaveValue('Squats');
  await expect(page.getByLabel('Nom du bloc 2')).toHaveValue('Repos');
});

test('le sélecteur apparaît avec plusieurs programmes et chacun garde ses réglages', async ({
  page,
}) => {
  const select = page.getByLabel('Programme', { exact: true });
  const remove = page.getByRole('button', { name: 'Supprimer' });
  await expect(select).toBeHidden();
  await expect(remove).toBeHidden();

  await page.getByRole('button', { name: 'Dupliquer' }).click();
  await expect(page.getByLabel('Nom du programme')).toHaveValue('Gainage (copie)');
  await field(page, 'Nombre de tours').fill('2');
  await page.getByLabel('Nom du programme').fill('Court');

  await select.selectOption({ label: 'Gainage' });
  await expect(field(page, 'Nombre de tours')).toHaveValue('6');
  await select.selectOption({ label: 'Court' });
  await expect(field(page, 'Nombre de tours')).toHaveValue('2');

  page.on('dialog', (dialog) => void dialog.accept());
  await remove.click();
  await expect(page.getByLabel('Nom du programme')).toHaveValue('Gainage');
  await expect(select).toBeHidden();
});

test('Nouveau crée un programme et place le curseur sur son nom', async ({ page }) => {
  await page.getByRole('button', { name: 'Nouveau' }).click();
  await expect(page.getByLabel('Nom du programme')).toHaveValue('Nouveau programme');
  await expect(page.getByLabel('Nom du programme')).toBeFocused();
});

test('la séance se lance avec les réglages affichés, se met en pause, se passe et se quitte', async ({
  page,
}) => {
  await field(page, 'Préparation (s)').fill('0');
  await field(page, 'Durée (s) du bloc 1').fill('45');
  await page.getByRole('button', { name: 'Démarrer' }).click();

  await expect(page.locator('#run-label')).toHaveText('Gainage');
  await expect(page.getByRole('timer')).toHaveText(/^4[45]$/);
  await expect(page.locator('#run-next')).toHaveText('Ensuite : Repos, 10 s');
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Reprendre' })).toBeVisible();
  await page.getByRole('button', { name: 'Passer ce bloc' }).click();
  await expect(page.locator('#run-label')).toHaveText('Repos');
  await expect(page.getByRole('timer')).toHaveText('10');

  await page.getByRole('button', { name: 'Quitter' }).click();
  await expect(page.getByLabel('Nom du programme')).toBeVisible();
  await page.getByRole('button', { name: 'Reprendre' }).click();
  await expect(page.locator('#run-label')).toHaveText('Repos');
});

test("une séance menée au bout affiche l'écran de fin", async ({ page }) => {
  await field(page, 'Préparation (s)').fill('0');
  await field(page, 'Retour au calme (s)').fill('0');
  await field(page, 'Nombre de tours').fill('1');
  await field(page, 'Durée (s) du bloc 1').fill('1');
  await page.getByRole('button', { name: 'Démarrer' }).click();
  await expect(page.getByRole('heading', { name: 'Séance terminée' })).toBeVisible();
  await page.getByRole('button', { name: 'Retour aux réglages' }).click();
  await expect(page.getByRole('button', { name: 'Démarrer' })).toBeVisible();
});

test('les données de la version précédente sont conservées', async ({ page }) => {
  await page.evaluate(
    ([key]) =>
      localStorage.setItem(
        key!,
        JSON.stringify({
          presets: [
            {
              id: 'v1',
              name: 'Ancien',
              prepare: 5,
              rounds: 4,
              blocks: [{ kind: 'work', label: 'Pompes', seconds: 20 }],
              cooldown: 0,
              sessionRest: 0,
            },
          ],
          selectedId: 'v1',
          settings: { sound: false, voice: false, playOnSilent: false },
          lastSession: null,
        }),
      ),
    [STORAGE_KEY],
  );
  await page.reload();
  await expect(page.getByLabel('Nom du programme')).toHaveValue('Ancien');
  await expect(summary(page)).toHaveText('4 tours · 1:25 au total');
});

test('champs assez grands pour iOS et aucun débordement horizontal', async ({ page }) => {
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  // Two programs, so that the selector is displayed too.
  await page.getByRole('button', { name: 'Dupliquer' }).click();
  for (const width of [320, 393, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await overflow()).toBeLessThanOrEqual(0);
    const small = await page
      .locator('input:not([type=checkbox]):visible, select:visible, button:visible')
      .evaluateAll((elements) =>
        elements
          .filter(
            (element) =>
              element.getBoundingClientRect().height < 48 ||
              parseFloat(getComputedStyle(element).fontSize) < 16,
          )
          .map((element) => element.id || element.textContent),
      );
    expect(small).toEqual([]);
  }
});

test("l'écran du minuteur tient sans défilement, même avec les barres de Safari", async ({ page }) => {
  await page.getByRole('button', { name: 'Démarrer' }).click();
  for (const size of [
    { width: 375, height: 553 },
    { width: 393, height: 659 },
    { width: 430, height: 932 },
    { width: 734, height: 343 },
  ]) {
    await page.setViewportSize(size);
    const overflow = await page.evaluate(() => {
      const root = document.documentElement;
      return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
    });
    expect(overflow, `${size.width} x ${size.height}`).toEqual([0, 0]);
  }
});

test('le décompte ne déborde jamais de son panneau, même à cinq caractères', async ({ page }) => {
  for (const [seconds, digits] of [
    ['59', /^5\d$/],
    ['599', /^9:5\d$/],
    ['3600', /^(60:00|59:5\d)$/],
  ] as const) {
    await field(page, 'Préparation (s)').fill(seconds);
    await page.getByRole('button', { name: 'Démarrer' }).click();
    await expect(page.getByRole('timer')).toHaveText(digits);
    for (const size of [
      { width: 320, height: 568 },
      { width: 393, height: 659 },
      { width: 734, height: 343 },
      { width: 1024, height: 900 },
    ]) {
      await page.setViewportSize(size);
      const slack = await page.evaluate(() => {
        const panel = document.getElementById('run-main')!.getBoundingClientRect();
        const text = document.getElementById('run-digits')!.getBoundingClientRect();
        return Math.min(text.left - panel.left, panel.right - text.right);
      });
      expect(slack, `${seconds} s, ${size.width} x ${size.height}`).toBeGreaterThanOrEqual(8);
    }
    await page.getByRole('button', { name: 'Quitter' }).click();
  }
});
