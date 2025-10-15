// @ts-check
import fs from 'node:fs';
import path from 'node:path';
/** Minimal MCP client facade (stub for local execution)
 * In a real setup, this would connect to the Playwright MCP server.
 * Here we directly use Playwright APIs for local runs while preserving the MCP-like shape.
 */
import { chromium } from 'playwright';

export async function createBrowser({ headless = false } = {}) {
  const browser = await chromium.launch({ headless });
  const context = await browser.newContext();
  const page = await context.newPage();
  return { browser, context, page };
}

export const playwright = {
  /**
   * @param {import('playwright').Page} page
   * @param {string} url
   */
  async openPage(page, url) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
  },
  /**
   * @param {import('playwright').Page} page
   * @param {string} selector
   * @param {string|number} value
   */
  async fill(page, selector, value) {
    await page.fill(selector, String(value));
  },
  /**
   * @param {import('playwright').Page} page
   * @param {string} selector
   */
  async click(page, selector) {
    await page.click(selector);
  },
  /**
   * @param {import('playwright').Page} page
   * @param {string} text
   */
  async expectText(page, text) {
    const found = await page.locator(`text=${text}`).first();
    await found.waitFor({ state: 'visible', timeout: 30_000 });
  },
  /**
   * @param {import('playwright').Page} page
   * @param {string} path
   */
  async screenshot(page, path) {
    await page.screenshot({ path, fullPage: true });
  }
};

/**
 * Escape a string for use in RegExp.
 * @param {string} str
 */
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Determine if the string looks like an explicit selector.
 * @param {string} s
 */
function isExplicitSelector(s) {
  const raw = s.trim();
  return (
    /^#\w[\w-]*$/.test(raw) ||
    /^\[name=.*\]$/.test(raw) ||
    /^\[data-testid=.*\]$/.test(raw) ||
    /^\[aria-label=.*\]$/.test(raw) ||
    raw.startsWith('.') || /\s|>/.test(raw) ||
    raw.startsWith('/')
  );
}

/** @param {import('playwright').Page} page */
/** Smart click that resolves by role/name/text when needed.
 * @param {import('playwright').Page} page
 * @param {string} label
 */
export async function clickSmart(page, label) {
  const raw = String(label).trim();
  /** @type {string[]} */
  const tried = [];
  if (isExplicitSelector(raw)) {
    tried.push('explicit-selector');
    await page.click(raw);
    return { used: raw, strategy: 'explicit-selector', tried };
  }
  const re = new RegExp(`^\n?\s*${escapeRegex(raw)}\s*$`, 'i');
  // Try role button first
  try {
    const button = page.getByRole('button', { name: re });
    tried.push('role-button-by-name');
    await button.first().waitFor({ state: 'attached', timeout: 3000 });
    await button.first().click();
    return { used: `role=button[name=/${raw}/i]`, strategy: 'role-button-by-name', tried };
  } catch {}
  // Try link
  try {
    const link = page.getByRole('link', { name: re });
    tried.push('role-link-by-name');
    await link.first().waitFor({ state: 'attached', timeout: 3000 });
    await link.first().click();
    return { used: `role=link[name=/${raw}/i]`, strategy: 'role-link-by-name', tried };
  } catch {}
  // Try text
  try {
    const byText = page.getByText(raw, { exact: true });
    tried.push('visible-text');
    await byText.first().waitFor({ state: 'attached', timeout: 3000 });
    await byText.first().click();
    return { used: `text=${raw}`, strategy: 'visible-text', tried };
  } catch {}
  // Fallback aria-label
  tried.push('aria-label');
  await page.click(`[aria-label="${raw}"]`);
  return { used: `[aria-label="${raw}"]`, strategy: 'aria-label', tried };
}

/** @param {import('playwright').Page} page */
/** Smart fill that resolves using label/placeholder/role/name.
 * @param {import('playwright').Page} page
 * @param {string} label
 * @param {string|number} value
 */
export async function fillSmart(page, label, value) {
  const raw = String(label).trim();
  /** @type {string[]} */
  const tried = [];
  if (isExplicitSelector(raw)) {
    tried.push('explicit-selector');
    await page.fill(raw, String(value));
    return { used: raw, strategy: 'explicit-selector', tried };
  }
  const exact = { exact: true };
  // Prefer label associated control
  try {
    const byLabel = page.getByLabel(raw, exact);
    tried.push('label-for-control');
    await byLabel.first().waitFor({ state: 'attached', timeout: 3000 });
    await byLabel.first().fill(String(value));
    return { used: `label=${raw}`, strategy: 'label-for-control', tried };
  } catch {}
  // Placeholder
  try {
    const byPh = page.getByPlaceholder(raw, exact);
    tried.push('placeholder');
    await byPh.first().waitFor({ state: 'attached', timeout: 3000 });
    await byPh.first().fill(String(value));
    return { used: `placeholder=${raw}`, strategy: 'placeholder', tried };
  } catch {}
  // Role textbox
  try {
    const re = new RegExp(`^\n?\s*${escapeRegex(raw)}\s*$`, 'i');
    const byRole = page.getByRole('textbox', { name: re });
    tried.push('role-textbox-by-name');
    await byRole.first().waitFor({ state: 'attached', timeout: 3000 });
    await byRole.first().fill(String(value));
    return { used: `role=textbox[name=/${raw}/i]`, strategy: 'role-textbox-by-name', tried };
  } catch {}
  // Common name attribute
  const common = ['email','username','login','user','password', raw];
  for (const n of common) {
    const sel = `[name="${n}"]`;
    const loc = page.locator(sel);
    try {
      tried.push(`name-attribute:${n}`);
      await loc.first().waitFor({ state: 'attached', timeout: 2000 });
      await loc.first().fill(String(value));
      return { used: sel, strategy: 'name-attribute', tried };
    } catch {}
  }
  // Fallback aria-label
  const sel = `[aria-label="${raw}"]`;
  tried.push('aria-label');
  await page.fill(sel, String(value));
  return { used: sel, strategy: 'aria-label', tried };
}

/** Attach Playwright event logging to page and write to a log file.
 * Captures console messages, page errors, failed requests, and 4xx/5xx responses.
 * @param {import('playwright').Page} page
 * @param {{ logPath?: string }} [opts]
 */
export function attachLogging(page, opts) {
  const logDir = path.resolve('reports', 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  const logPath = opts?.logPath || path.join(logDir, 'run.log');
  // truncate existing log file
  try { fs.writeFileSync(logPath, ''); } catch {}

  /** @type {{
   * console: Record<string, number>,
   * pageErrors: number,
   * requestFailed: number,
   * response4xx5xx: number
   * }} */
  const summary = {
    console: { log: 0, warning: 0, error: 0, info: 0, debug: 0 },
    pageErrors: 0,
    requestFailed: 0,
    response4xx5xx: 0,
  };

  /**
   * @param {string} line
   */
  function write(line) {
    const ts = new Date().toISOString();
    fs.appendFileSync(logPath, `[${ts}] ${line}\n`);
  }

  page.on('console', (msg) => {
    const type = msg.type();
    summary.console[type] = (summary.console[type] || 0) + 1;
    write(`[console:${type}] ${msg.text()}`);
  });

  page.on('pageerror', (err) => {
    summary.pageErrors += 1;
    write(`[pageerror] ${err?.message || String(err)}\n${err?.stack || ''}`);
  });

  page.on('requestfailed', (req) => {
    summary.requestFailed += 1;
    write(`[requestfailed] ${req.failure()?.errorText || ''} ${req.method()} ${req.url()}`);
  });

  page.on('response', (res) => {
    const status = res.status();
    if (status >= 400) {
      summary.response4xx5xx += 1;
      write(`[response:${status}] ${res.request().method()} ${res.url()}`);
    }
  });

  return { summary, logPath };
}

/** Expect something visible by label/text/role/selector. */
/**
 * @param {import('playwright').Page} page
 * @param {string} label
 */
export async function expectVisibleSmart(page, label) {
  const raw = String(label).trim();
  /** @type {string[]} */
  const tried = [];
  if (isExplicitSelector(raw)) {
    await page.locator(raw).first().waitFor({ state: 'visible', timeout: 30_000 });
    return { used: raw, strategy: 'explicit-selector', tried };
  }
  const exact = { exact: true };
  try {
    const byLabel = page.getByLabel(raw, exact);
    tried.push('label-for-control');
    await byLabel.first().waitFor({ state: 'visible', timeout: 5000 });
    return { used: `label=${raw}`, strategy: 'label-for-control', tried };
  } catch {}
  const re = new RegExp(`^\n?\s*${escapeRegex(raw)}\s*$`, 'i');
  try {
    const button = page.getByRole('button', { name: re });
    tried.push('role-button-by-name');
    await button.first().waitFor({ state: 'visible', timeout: 5000 });
    return { used: `role=button[name=/${raw}/i]`, strategy: 'role-button-by-name', tried };
  } catch {}
  try {
    const link = page.getByRole('link', { name: re });
    tried.push('role-link-by-name');
    await link.first().waitFor({ state: 'visible', timeout: 5000 });
    return { used: `role=link[name=/${raw}/i]`, strategy: 'role-link-by-name', tried };
  } catch {}
  try {
    const text = page.getByText(raw, exact);
    tried.push('visible-text');
    await text.first().waitFor({ state: 'visible', timeout: 5000 });
    return { used: `text=${raw}`, strategy: 'visible-text', tried };
  } catch {}
  const sel = `[aria-label="${raw}"]`;
  tried.push('aria-label');
  await page.locator(sel).first().waitFor({ state: 'visible', timeout: 5000 });
  return { used: sel, strategy: 'aria-label', tried };
}

/** Check a checkbox or similar control by label/role/selector. */
/**
 * @param {import('playwright').Page} page
 * @param {string} label
 */
export async function checkSmart(page, label) {
  const raw = String(label).trim();
  if (isExplicitSelector(raw)) {
    await page.locator(raw).first().check();
    return { used: raw, strategy: 'explicit-selector' };
  }
  const exact = { exact: true };
  const byLabel = page.getByLabel(raw, exact);
  if (await byLabel.count().catch(() => 0)) {
    await byLabel.first().check();
    return { used: `label=${raw}`, strategy: 'label-for-control' };
  }
  const re = new RegExp(`^\n?\s*${escapeRegex(raw)}\s*$`, 'i');
  const cb = page.getByRole('checkbox', { name: re });
  if (await cb.count().catch(() => 0)) {
    await cb.first().check();
    return { used: `role=checkbox[name=/${raw}/i]`, strategy: 'role-checkbox-by-name' };
  }
  const sel = `[aria-label="${raw}"]`;
  await page.locator(sel).first().check();
  return { used: sel, strategy: 'aria-label' };
}

/** Uncheck a checkbox by label/role/selector. */
/**
 * @param {import('playwright').Page} page
 * @param {string} label
 */
export async function uncheckSmart(page, label) {
  const raw = String(label).trim();
  if (isExplicitSelector(raw)) {
    await page.locator(raw).first().uncheck();
    return { used: raw, strategy: 'explicit-selector' };
  }
  const exact = { exact: true };
  const byLabel = page.getByLabel(raw, exact);
  if (await byLabel.count().catch(() => 0)) {
    await byLabel.first().uncheck();
    return { used: `label=${raw}`, strategy: 'label-for-control' };
  }
  const re = new RegExp(`^\n?\s*${escapeRegex(raw)}\s*$`, 'i');
  const cb = page.getByRole('checkbox', { name: re });
  if (await cb.count().catch(() => 0)) {
    await cb.first().uncheck();
    return { used: `role=checkbox[name=/${raw}/i]`, strategy: 'role-checkbox-by-name' };
  }
  const sel = `[aria-label="${raw}"]`;
  await page.locator(sel).first().uncheck();
  return { used: sel, strategy: 'aria-label' };
}

/** Select dropdown option by visible label or value. */
/**
 * @param {import('playwright').Page} page
 * @param {string} option
 * @param {string} label
 */
export async function selectSmart(page, option, label) {
  const raw = String(label).trim();
  const opt = String(option);
  if (isExplicitSelector(raw)) {
    await page.locator(raw).first().selectOption({ label: opt }).catch(async () => {
      await page.locator(raw).first().selectOption({ value: opt });
    });
    return { used: raw, strategy: 'explicit-selector' };
  }
  const exact = { exact: true };
  const byLabel = page.getByLabel(raw, exact);
  if (await byLabel.count().catch(() => 0)) {
    const handle = byLabel.first();
    await handle.selectOption({ label: opt }).catch(async () => {
      await handle.selectOption({ value: opt });
    });
    return { used: `label=${raw}`, strategy: 'label-for-control' };
  }
  const re = new RegExp(`^\n?\s*${escapeRegex(raw)}\s*$`, 'i');
  const combo = page.getByRole('combobox', { name: re });
  if (await combo.count().catch(() => 0)) {
    const handle = combo.first();
    await handle.selectOption({ label: opt }).catch(async () => {
      await handle.selectOption({ value: opt });
    });
    return { used: `role=combobox[name=/${raw}/i]`, strategy: 'role-combobox-by-name' };
  }
  const sel = `[name="${raw}"]`;
  await page.locator(sel).first().selectOption({ label: opt }).catch(async () => {
    await page.locator(sel).first().selectOption({ value: opt });
  });
  return { used: sel, strategy: 'name-attribute' };
}

/** Assert URL contains substring. */
/**
 * @param {import('playwright').Page} page
 * @param {string} fragment
 */
export async function expectUrlContains(page, fragment) {
  const f = String(fragment);
  await page.waitForFunction((part) => location.href.includes(part), f, { timeout: 30_000 });
}
