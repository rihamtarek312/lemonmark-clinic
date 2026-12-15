// Visual check of finance + CRM. Usage: node scripts/screenshots-finance.mjs <outDir>
import { chromium } from 'playwright-core';
const out = process.argv[2] ?? '/tmp/shots';
const BASE = process.env.WEB_URL ?? 'http://localhost:3000';
const PW = process.env.DEMO_PASSWORD ?? 'DemoClinic#2026';
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
async function as(email, fn, locale = 'ar') {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${email}: ${m.text()}`));
  await page.goto(`${BASE}/${locale}/login`);
  await page.fill('#email', email);
  await page.fill('#password', PW);
  await page.click('button[type=submit]');
  await page.waitForTimeout(2500);
  await fn(page);
  await ctx.close();
}
const shot = async (page, path, name) => { await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1200); await page.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
await as('reception@clinic.demo', async (page) => {
  await shot(page, '/ar/finance/cashier', 'fin-cashier-closed');
  await page.getByRole('button', { name: 'فتح الخزنة' }).click();
  await page.waitForTimeout(1200);
  await shot(page, '/ar/reception', 'fin-reception');
  await page.getByRole('button', { name: 'فاتورة' }).first().click();
  await page.waitForURL('**/finance/invoices/**');
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'تسجيل دفعة' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/fin-pay-dialog.png` });
  await page.getByRole('dialog').getByRole('button', { name: 'تسجيل دفعة' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/fin-invoice-paid.png`, fullPage: true });
  await shot(page, '/ar/finance/cashier', 'fin-cashier-open');
});
await as('owner@clinic.demo', async (page) => {
  await shot(page, '/ar/finance/invoices', 'fin-invoices');
  await shot(page, '/ar/finance/reports', 'fin-reports');
  await shot(page, '/en/finance/reports', 'fin-reports-en');
  await shot(page, '/ar/finance/expenses', 'fin-expenses');
});
await as('marketing@clinic.demo', async (page) => {
  await shot(page, '/ar/crm', 'crm-pipeline');
  await page.getByRole('button', { name: /Lead Demo-02/ }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/crm-lead.png` });
  await page.keyboard.press('Escape');
  await shot(page, '/ar/crm/reports', 'crm-reports');
  await shot(page, '/ar/crm/tasks', 'crm-tasks');
  await shot(page, '/ar/crm/feedback', 'crm-feedback');
  await page.goto(`${BASE}/ar/finance/reports`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${out}/crm-marketing-no-finance.png` });
});
console.log('console errors:', errors.length ? errors : 'none');
await browser.close();
