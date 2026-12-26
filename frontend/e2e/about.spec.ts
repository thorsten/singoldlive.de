import AxeBuilder from '@axe-core/playwright';
import { expect, openMenu, test, type Page } from './support';

/**
 * Seite „Über das Projekt“ und das kleine Menü (Auftrag vom 26.12.2026, docs/DECISIONS.md): Maße des offenen Menüs in
 * den vier Größen des Auftrags, Tastatur, axe, der Sprung zu #quellen und dass Text und Bild der Seite nicht mit der
 * Startseite laden. Bilder von Menü und Seite liegen in e2e/.results (menu-<Größe>-<Seite>.png, ueber-<Größe>.png).
 * Läuft nur im Projekt desktop; die Größe setzt jeder Block selbst.
 */
const SIZES = [
  { name: '1280x800', width: 1280, height: 800, touch: false },
  { name: '390x844', width: 390, height: 844, touch: true },
  { name: '360x640', width: 360, height: 640, touch: true },
  { name: 'quer-844x390', width: 844, height: 390, touch: true },
] as const;

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function violations(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
}

/** Maße der offenen Tafel und ihrer Ziele */
async function measure(panel: Awaited<ReturnType<typeof openMenu>>) {
  return panel.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const targets = [...element.querySelectorAll('a, button')].map((target) => {
      const rect = target.getBoundingClientRect();
      return { name: target.textContent ?? '', width: rect.width, height: rect.height, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    });
    const row = [...element.querySelectorAll('ul')].at(-1)?.getBoundingClientRect();
    const note = element.querySelector('p')?.getBoundingClientRect();
    return {
      left: box.left,
      top: box.top,
      right: box.right,
      bottom: box.bottom,
      width: box.width,
      height: box.height,
      scrolls: element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth,
      overflow: getComputedStyle(element).overflowY,
      rowHeight: row?.height ?? 0,
      noteBottom: note?.bottom ?? 0,
      targets,
      window: { width: window.innerWidth, height: window.innerHeight },
    };
  });
}

for (const size of SIZES) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height }, hasTouch: size.touch });

    for (const path of ['/', '/ueber']) {
      test(`Menü ${size.name} auf ${path}: höchstens 280 × 300 px, ohne Scrollen, nichts abgeschnitten`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop');
        test.setTimeout(60_000);
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const panel = await openMenu(page);
        await expect(panel).toBeVisible();
        const menu = await measure(panel);
        console.log(`Menü ${size.name} ${path}: ${Math.round(menu.width)} × ${Math.round(menu.height)} px, Unterkante ${Math.round(menu.bottom)} von ${menu.window.height}`);
        expect(menu.width).toBeLessThanOrEqual(280);
        expect(menu.width).toBeGreaterThanOrEqual(240);
        expect(menu.height).toBeLessThanOrEqual(300);
        expect(menu.scrolls).toBe(false);
        expect(menu.overflow).toBe('visible');
        // Ganz im Bild
        expect(menu.left).toBeGreaterThanOrEqual(0);
        expect(menu.top).toBeGreaterThanOrEqual(0);
        expect(menu.right).toBeLessThanOrEqual(menu.window.width);
        expect(menu.bottom).toBeLessThanOrEqual(menu.window.height);
        // Sieben Ziele, jedes mindestens 44 px hoch und ganz in der Tafel; die kleine Zeile bricht nicht um
        expect(menu.targets.map((target) => target.name)).toEqual(['Über das Projekt', 'Methodik', 'Status', 'Fehler gefunden?', 'Quellen', 'Impressum', 'Datenschutz']);
        for (const target of menu.targets) {
          expect(target.height, target.name).toBeGreaterThanOrEqual(44);
          expect(target.left, target.name).toBeGreaterThanOrEqual(menu.left);
          expect(target.right, target.name).toBeLessThanOrEqual(menu.right);
          expect(target.top, target.name).toBeGreaterThanOrEqual(menu.top);
          expect(target.bottom, target.name).toBeLessThanOrEqual(menu.bottom);
        }
        // 44 px und der Strich darüber
        expect(menu.rowHeight).toBe(45);
        expect(new Set(menu.targets.slice(4).map((target) => Math.round(target.top))).size).toBe(1);
        expect(menu.noteBottom).toBeLessThanOrEqual(menu.bottom);
        await expect(panel).toContainText('Privates Projekt, kein Angebot der Bahn, der BRB oder der Stadt.');
        // Die aktuelle Seite ist markiert, auf der Startseite keine
        await expect(panel.locator('[aria-current="page"]')).toHaveText(path === '/' ? [] : ['Über das Projekt']);
        expect(await violations(page)).toEqual([]);
        await page.screenshot({ path: testInfo.outputPath(`menu-${size.name}-${path === '/' ? 'start' : 'ueber'}.png`) });
      });
    }

    test(`Seite /ueber ${size.name}: Bild, kein waagerechtes Scrollen, Sprung zu den Quellen`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop');
      await page.goto('/ueber');
      await expect(page).toHaveTitle('Über das Projekt – SingoldLive');
      await expect(page.getByRole('heading', { level: 1, name: 'Über das Projekt' })).toBeVisible();
      const image = page.getByRole('img', { name: 'Thorsten Rinne' });
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
      expect(await image.evaluate((element) => [element.clientWidth, element.clientHeight, getComputedStyle(element).borderRadius !== '0px'])).toEqual([160, 160, true]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: testInfo.outputPath(`ueber-${size.name}.png`), fullPage: true });

      // Direkt mit #quellen: Die Überschrift steht oben im Bild
      await page.goto('/status');
      await page.goto('/ueber#quellen');
      const heading = page.getByRole('heading', { level: 2, name: 'Quellen' });
      await expect(heading).toBeInViewport();
      // Am Desktop ist die Seite zu kurz dafür: Dann steht sie am Ende
      await expect
        .poll(() => heading.evaluate((element) => element.getBoundingClientRect().top < 80 || window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1))
        .toBe(true);
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await expect(page.getByRole('article')).toContainText('Quelle: DB InfraGO AG, OpenBoards');
    });
  });
}

test('Menü mit der Tastatur: Reihenfolge, Escape gibt den Fokus zurück, „Quellen“ springt auf /ueber', async ({ page, browserName }, testInfo) => {
  test.skip(browserName !== 'chromium' || testInfo.project.name !== 'desktop');
  await page.goto('/ueber');
  const button = page.getByRole('button', { name: 'Menü öffnen' });
  await button.focus();
  await page.keyboard.press('Enter');
  const panel = page.getByRole('navigation', { name: 'Weitere Seiten' }).locator('..');
  await expect(panel).toBeVisible();
  for (const name of ['Über das Projekt', 'Methodik', 'Status', 'Fehler gefunden?', 'Quellen', 'Impressum', 'Datenschutz']) {
    await page.keyboard.press('Tab');
    await expect(panel.getByRole(name === 'Fehler gefunden?' ? 'button' : 'link', { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();

  // Klick daneben schließt
  await button.click();
  await expect(panel).toBeVisible();
  await page.getByRole('heading', { level: 1 }).click();
  await expect(panel).toBeHidden();

  // „Quellen“ auf der Seite selbst: springt, das Menü geht zu, die Seite lädt nicht neu
  await page.evaluate(() => {
    (window as Window & { stayed?: boolean }).stayed = true;
  });
  await button.focus();
  await page.keyboard.press('Enter');
  await panel.getByRole('link', { name: 'Quellen' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/ueber#quellen$/);
  await expect(panel).toBeHidden();
  await expect(page.getByRole('heading', { level: 2, name: 'Quellen' })).toBeInViewport();
  expect(await page.evaluate(() => (window as Window & { stayed?: boolean }).stayed)).toBe(true);

  // Von einer anderen Seite über das Menü zu den Quellen
  await page.goto('/methodik');
  await (await openMenu(page)).getByRole('link', { name: 'Quellen' }).click();
  await expect(page).toHaveURL(/\/ueber#quellen$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Quellen' })).toBeInViewport();
  // „Fehler gefunden?“ im Text öffnet das Formular
  await page.getByRole('article').getByRole('button', { name: '„Fehler gefunden?“' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('die Startseite lädt weder Text noch Bild von /ueber', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(await openMenu(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests.filter((path) => /AboutPage|thorsten-rinne/.test(path))).toEqual([]);

  await page.goto('/ueber');
  await expect(page.getByRole('heading', { level: 2, name: 'Quellen' })).toBeVisible();
  expect(requests.filter((path) => /AboutPage/.test(path))).toHaveLength(1);
});

test('das offene Menü verbirgt nur die Schilder unter sich, die anderen bleiben stehen', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await expect.poll(async () => Number((await canvas.getAttribute('data-signs')) ?? 0), { timeout: 30_000 }).toBeGreaterThan(3);
  // Stehende Schilder mit Mitte; Züge fahren und zählen nicht
  const signs = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-labels] > [data-sign="shown"]')]
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return { text: (element.textContent ?? '').trim(), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
        })
        .filter((sign) => !/RE|RB|BRB|Zug/.test(sign.text)),
    );
  const key = (sign: { text: string; left: number; top: number }) => `${sign.text}@${Math.round(sign.left)},${Math.round(sign.top)}`;
  await page.waitForTimeout(3000);
  const before = await signs();
  expect(before.length).toBeGreaterThan(3);

  const panel = await openMenu(page);
  const box = await panel.boundingBox();
  if (box === null) {
    throw new Error('menu without box');
  }
  await page.waitForTimeout(1500);
  const open = await signs();
  const gap = 6;
  const under = (sign: { left: number; right: number; top: number; bottom: number }) =>
    sign.left < box.x + box.width + gap && sign.right > box.x - gap && sign.top < box.y + box.height + gap && sign.bottom > box.y - gap;
  // Unter der Tafel steht keins; alle anderen stehen genau da, wo sie standen, und keines kommt dazu
  expect(open.filter(under)).toEqual([]);
  expect(open.map(key).sort()).toEqual(before.filter((sign) => !under(sign)).map(key).sort());
  console.log(`Schilder: ${before.length} vorher, ${before.filter(under).length} unter dem Menü, ${open.length} bei offenem Menü`);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  expect((await signs()).map(key).sort()).toEqual(before.map(key).sort());
});
