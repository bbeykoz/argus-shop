import { expect, test, type Page } from '@playwright/test';
import { ADMIN, orderSeller, publishFashion, randomDigits, WEB } from './support';

/**
 * Güvenlik başlıkları (Faz 9h-2, ADR-0080): nonce'lu CSP sayfaları kırmaz. Ana sayfa, arama,
 * fotoğraflı ilan sayfası (satıcı ve ziyaretçi) ile panel girişi CSP ihlali üretmez.
 */
async function watchViolations(page: Page): Promise<string[]> {
  const violations: string[] = [];
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(
        `csp-violation ${event.violatedDirective} ${event.blockedURI} ${event.sourceFile}:${event.lineNumber} @${location.pathname}`,
      );
    });
  });
  page.on('console', (message) => {
    const text = message.text();
    if (text.startsWith('csp-violation') || /Content Security Policy/i.test(text)) {
      violations.push(text);
    }
  });
  return violations;
}

test('CSP: site ve panel sayfaları ihlalsiz; başlıklar yerinde', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const sellerViolations = await watchViolations(page);
  await orderSeller(page);
  const url = await publishFashion(page, `Keten ceket ${randomDigits(5)}`, ['SHIPPING']);
  await expect(page.getByTestId('listing-gallery').locator('img').first()).toBeVisible();

  const visitor = await browser.newPage();
  const violations = await watchViolations(visitor);
  const response = await visitor.goto(`${WEB.TR}/tr`);
  const headers = response!.headers();
  expect(headers['content-security-policy']).toMatch(
    /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/,
  );
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['cross-origin-opener-policy']).toBe('same-origin');
  // Yerelde HTTP: HSTS yalnızca HTTPS'te.
  expect(headers['strict-transport-security']).toBeUndefined();
  // Her sayfa isteğinde yeni nonce.
  const again = await visitor.request.get(`${WEB.TR}/tr`);
  expect(again.headers()['content-security-policy']).not.toBe(headers['content-security-policy']);

  await visitor.goto(`${WEB.TR}/tr/arama?q=ceket`);
  await visitor.goto(url);
  await expect(visitor.getByTestId('listing-gallery').locator('img').first()).toBeVisible();
  await visitor.waitForLoadState('networkidle');

  const admin = await browser.newPage();
  const adminViolations = await watchViolations(admin);
  const adminResponse = await admin.goto(`${ADMIN}/tr/login`);
  expect(adminResponse!.headers()['content-security-policy']).toContain("connect-src 'self';");
  await admin.waitForLoadState('networkidle');

  expect([...sellerViolations, ...violations, ...adminViolations]).toEqual([]);
});
