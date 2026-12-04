import { chromium } from 'playwright-core';
export const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
export async function launch() {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  return { browser, ctx, page, errors };
}
let passed = 0, failed = 0;
export async function check(name, fn) { try { await fn(); passed++; console.log('  ✓', name); } catch (e) { failed++; console.log('  ✗', name, '\n     ', String(e.message).split('\n')[0]); } }
export const summary = () => { console.log(`\n${passed} passed, ${failed} failed`); return failed; };
