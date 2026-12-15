// Visual check: logs in as the demo receptionist and captures key screens in Arabic and English.
// Usage: node scripts/screenshots.mjs <outDir>   (needs API + web running and Chrome installed)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? '/tmp/shots';
mkdirSync(out, { recursive: true });
const BASE = process.env.WEB_URL ?? 'http://localhost:3000';
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];

async function shoot(page, path, name, wait = 1500) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  console.log('shot', name);
}

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await shoot(page, '/ar/login', 'ar-login', 300);
await page.fill('#email', 'reception@clinic.demo');
await page.fill('#password', process.env.DEMO_PASSWORD ?? 'DemoClinic#2026');
await page.click('button[type=submit]');
await page.waitForURL('**/reception');
await page.waitForTimeout(2000);
await page.screenshot({ path: `${out}/ar-reception.png`, fullPage: true });
console.log('shot ar-reception');
await shoot(page, '/ar/queue', 'ar-queue');
await shoot(page, '/en/queue', 'en-queue');
await shoot(page, '/ar/appointments/new', 'ar-new-appointment');
await shoot(page, '/en/reception', 'en-reception');
await shoot(page, '/ar/appointments', 'ar-appointments');

const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const mp = await mob.newPage();
await shoot(mp, '/ar/book/demo-clinic', 'ar-book-mobile');
await shoot(mp, '/en/book/demo-clinic', 'en-book-mobile');
const tv = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const tp = await tv.newPage();
const doctorId = process.env.DOCTOR_ID;
if (doctorId) await shoot(tp, `/ar/display/demo-clinic/${doctorId}`, 'display');

console.log('console errors:', errors.length ? errors : 'none');
await browser.close();
