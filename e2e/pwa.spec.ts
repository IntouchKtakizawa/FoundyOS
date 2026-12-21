import { expect, gotoDesktop, test } from './helpers';

test.describe('Progressive Web App assets', () => {
  test('links an installable manifest with icons and ships a service worker', async ({ page }) => {
    await gotoDesktop(page);

    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestHref).toContain('manifest.webmanifest');
    const manifestResponse = await page.request.get(new URL(manifestHref!, page.url()).toString());
    expect(manifestResponse.status()).toBe(200);
    const manifest = (await manifestResponse.json()) as {
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };
    expect(manifest).toMatchObject({
      name: 'FoundyOS',
      short_name: 'FoundyOS',
      display: 'standalone',
      start_url: './',
    });
    expect(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.type === 'image/png')).toBe(true);
    expect(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.type === 'image/png')).toBe(true);
    expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);

    for (const icon of manifest.icons) {
      const iconResponse = await page.request.get(new URL(icon.src, page.url()).toString());
      expect(iconResponse.status(), `${icon.src} should be served`).toBe(200);
      expect(iconResponse.headers()['content-type']).toContain(icon.type);
    }

    const faviconHref = await page.locator('link[rel="icon"]').getAttribute('href');
    expect(faviconHref).toContain('favicon.svg');

    const workerResponse = await page.request.get(new URL('sw.js', page.url()).toString());
    expect(workerResponse.status()).toBe(200);
    const workerSource = await workerResponse.text();
    expect(workerSource).toContain('foundyos-v2.0.0');
    expect(workerSource).toContain('SKIP_WAITING');
    expect(await page.evaluate(() => 'serviceWorker' in navigator)).toBe(true);
  });
});
