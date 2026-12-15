// Visual check of clinic admin + platform screens. Usage: node scripts/screenshots-admin.mjs <outDir>
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? '/tmp/shots';
mkdirSync(out, { recursive: true });
const BASE = process.env.WEB_URL ?? 'http://localhost:3000';
const PW = process.env.DEMO_PASSWORD ?? 'DemoClinic#2026';
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];

async function login(email) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${email}: ${m.text()}`));
  await page.goto(`${BASE}/ar/login`);
  await page.fill('#email', email);
  await page.fill('#password', PW);
  await page.click('button[type=submit]');
  await page.waitForTimeout(2500);
  return page;
}
async function shoot(page, path, name) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  console.log('shot', name);
}

const owner = await login('owner@clinic.demo');
await shoot(owner, '/ar/admin', 'admin-settings');
await shoot(owner, '/ar/admin/services', 'admin-services');
await shoot(owner, '/ar/admin/doctors', 'admin-doctors');
await owner.getByRole('button', { name: 'مواعيد العمل' }).first().click();
await owner.waitForTimeout(800);
await owner.screenshot({ path: `${out}/admin-hours.png` });
await shoot(owner, '/ar/admin/staff', 'admin-staff');
await shoot(owner, '/en/admin/roles', 'admin-roles-en');
await shoot(owner, '/ar/admin/audit', 'admin-audit');
await shoot(owner, '/ar/admin/setup', 'admin-setup');

const saas = await login('owner@platform.demo');
await shoot(saas, '/ar/platform', 'platform-overview');
await shoot(saas, '/ar/platform/clinics', 'platform-clinics');
await saas.locator('a[href*="/platform/clinics/"]').first().click();
await saas.waitForTimeout(1500);
await saas.screenshot({ path: `${out}/platform-clinic.png`, fullPage: true });
await shoot(saas, '/en/platform/plans', 'platform-plans-en');

console.log('console errors:', errors.length ? errors : 'none');
await browser.close();
