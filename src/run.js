// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import minimist from 'minimist';
import { createBrowser, playwright, clickSmart, fillSmart, expectVisibleSmart, checkSmart, uncheckSmart, selectSmart, expectUrlContains, attachLogging } from './mcpClient.js';
import { parseGherkin } from './gherkinParser.js';
import { buildCucumberJson, saveReport } from './reporter.js';

/**
 * Map a Gherkin step to an action.
 * @param {'Given'|'When'|'Then'|'And'} keyword
 * @param {string} text
 */
function classify(keyword, text) {
  const t = text.trim();
  if (keyword === 'Given') return { action: 'navigate', text: t };
  if (keyword === 'When' || keyword === 'And') {
    if (/^I fill\s+"([^"]+)"\s+into\s+"([^"]+)"/i.test(t)) return { action: 'fill', text: t };
    if (/^I click( the)?\s+"([^"]+)"/i.test(t)) return { action: 'click', text: t };
      if (/^I check\s+"([^"]+)"/i.test(t)) return { action: 'check', text: t };
      if (/^I uncheck\s+"([^"]+)"/i.test(t)) return { action: 'uncheck', text: t };
      if (/^I select\s+"([^"]+)"\s+in\s+"([^"]+)"/i.test(t)) return { action: 'select', text: t };
  }
  if (keyword === 'Then' || (/^I should /.test(t))) {
    if (/^I should see text\s+"([^"]+)"/i.test(t)) return { action: 'expectText', text: t };
      if (/^I should see\s+"([^"]+)"/i.test(t)) return { action: 'expectVisible', text: t };
      if (/^the URL should contain\s+"([^"]+)"/i.test(t)) return { action: 'expectUrlContains', text: t };
  }
  return { action: 'unknown', text: t };
}

/**
 * Execute a single step against the page.
 * @param {import('playwright').Page} page
 * @param {'Given'|'When'|'Then'|'And'} keyword
 * @param {string} text
 * @param {string} screenshotDir
 */
async function executeStep(page, keyword, text, screenshotDir) {
  const start = Date.now();
  let status = 'passed';
  let error;
  let selectorUsed;
  let strategy;
  let screenshotPath;
  try {
    const cls = classify(keyword, text);
    if (cls.action === 'navigate') {
      const m = /\"([^\"]+)\"/.exec(text);
      const url = m ? m[1] : text.split(/\s+/).pop();
      await playwright.openPage(page, url);
    } else if (cls.action === 'fill') {
      const m = /^I fill\s+"([^"]+)"\s+into\s+"([^"]+)"/i.exec(text);
      if (!m) throw new Error('Unrecognized fill step');
      const value = m[1];
      const label = m[2];
      const res = await fillSmart(page, label, value);
      selectorUsed = res.used;
      strategy = res.strategy;
    } else if (cls.action === 'click') {
      const m = /^I click( the)?\s+"([^"]+)"/i.exec(text);
      if (!m) throw new Error('Unrecognized click step');
      const label = m[2];
      const res = await clickSmart(page, label);
      selectorUsed = res.used;
      strategy = res.strategy;
    } else if (cls.action === 'expectText') {
      const m = /^I should see text\s+"([^"]+)"/i.exec(text);
      if (!m) throw new Error('Unrecognized expect step');
      const value = m[1];
      await playwright.expectText(page, value);
      strategy = 'text-locator';
    } else if (cls.action === 'expectVisible') {
      const m = /^I should see\s+"([^"]+)"/i.exec(text);
      if (!m) throw new Error('Unrecognized expect visible step');
      const label = m[1];
      const res = await expectVisibleSmart(page, label);
      selectorUsed = res.used; strategy = res.strategy;
    } else if (cls.action === 'expectUrlContains') {
      const m = /^the URL should contain\s+"([^"]+)"/i.exec(text);
      if (!m) throw new Error('Unrecognized URL assertion');
      const frag = m[1];
      await expectUrlContains(page, frag);
      strategy = 'url-contains';
    } else if (cls.action === 'check') {
      const m = /^I check\s+"([^"]+)"/i.exec(text);
      if (!m) throw new Error('Unrecognized check step');
      const label = m[1];
      const res = await checkSmart(page, label);
      selectorUsed = res.used; strategy = res.strategy;
    } else if (cls.action === 'uncheck') {
      const m = /^I uncheck\s+"([^"]+)"/i.exec(text);
      if (!m) throw new Error('Unrecognized uncheck step');
      const label = m[1];
      const res = await uncheckSmart(page, label);
      selectorUsed = res.used; strategy = res.strategy;
    } else if (cls.action === 'select') {
      const m = /^I select\s+"([^"]+)"\s+in\s+"([^"]+)"/i.exec(text);
      if (!m) throw new Error('Unrecognized select step');
      const option = m[1];
      const label = m[2];
      const res = await selectSmart(page, option, label);
      selectorUsed = res.used; strategy = res.strategy;
    } else {
      throw new Error(`Unknown step: ${text}`);
    }
  } catch (e) {
    status = 'failed';
    error = /** @type {Error} */(e).message;
    screenshotPath = path.join(screenshotDir, `step-${Date.now()}.png`);
    await playwright.screenshot(page, screenshotPath);
  }
  const end = Date.now();
  return { start, end, status, error, selectorUsed, strategy, screenshotPath };
}

async function main() {
  const argv = minimist(process.argv.slice(2));
  const scenarioName = argv.scenario;
  const file = argv.file || 'tests/features/example.feature';
  const content = fs.readFileSync(file, 'utf-8');
  const feature = parseGherkin(content);
  const scenario = scenarioName ? feature.scenarios.find(s => s.name === scenarioName) : feature.scenarios[0];
  if (!scenario) throw new Error('Scenario not found');

  const { browser, page } = await (async () => {
    const { browser, page } = await createBrowser({ headless: false });
    return { browser, page };
  })();

  // Attach Playwright runtime logging
  const { summary: logSummary, logPath } = attachLogging(page);

  const screenshotDir = path.resolve('reports', 'screenshots');
  fs.mkdirSync(screenshotDir, { recursive: true });

  /** @type {Array<{ keyword: string, name: string, start: number, end: number, status: 'passed'|'failed', error?: string, screenshotPath?: string, thought?: { strategy?: string, used?: string } }>} */
  const steps = [];

  for (const step of scenario.steps) {
    const r = await executeStep(page, step.keyword, step.text, screenshotDir);
    steps.push({
      keyword: step.keyword,
      name: step.text,
      start: r.start,
      end: r.end,
      status: /** @type any */(r.status),
      error: r.error,
      screenshotPath: r.screenshotPath,
      thought: r.strategy ? { strategy: r.strategy, used: r.selectorUsed } : undefined
    });
  }

  const json = buildCucumberJson({ feature: feature.name, scenario: scenario.name }, steps);
  const outFile = saveReport(json);

  console.log(JSON.stringify({
    feature: feature.name,
    scenario: scenario.name,
    result_file: outFile,
    summary: {
      total: steps.length,
      passed: steps.filter(s => s.status === 'passed').length,
      failed: steps.filter(s => s.status === 'failed').length,
      duration_ms: steps.reduce((a, s) => a + (s.end - s.start), 0)
    },
    logs: { file: logPath, counts: logSummary },
    steps: steps.map(s => ({
      name: s.name,
      keyword: s.keyword,
      status: s.status,
      duration_ms: s.end - s.start,
      used: s.thought?.used,
      strategy: s.thought?.strategy,
      error: s.error,
      screenshot: s.screenshotPath
    }))
  }, null, 2));

  await page.context().browser()?.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
