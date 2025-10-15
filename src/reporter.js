// @ts-check
import fs from 'node:fs';
import path from 'node:path';

/**
 * Build a Cucumber-compatible JSON report for a single scenario execution.
 * @param {{ feature: string, scenario: string }} meta
 * @param {Array<{ keyword: string, name: string, start: number, end: number, status: 'passed'|'failed', error?: string, screenshotPath?: string }>} steps
 * @returns {any}
 */
export function buildCucumberJson(meta, steps) {
  const elements = [{
    id: slug(`${meta.scenario}`),
    name: meta.scenario,
    keyword: 'Scenario',
    steps: steps.map(s => ({
      keyword: s.keyword + ' ',
      name: s.name,
      result: {
        status: s.status,
        duration: Math.max(0, Math.round((s.end - s.start) * 1_000_000)) // ns
      },
      embeddings: s.screenshotPath ? [{ data: fs.readFileSync(s.screenshotPath).toString('base64'), mime_type: 'image/png' }] : undefined,
      match: {}
    }))
  }];

  return [{
    id: slug(meta.feature),
    name: meta.feature,
    elements
  }];
}

/** Save JSON to ./reports/cucumber.json */
export function saveReport(json) {
  const outDir = path.resolve('reports');
  const outFile = path.join(outDir, 'cucumber.json');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(json, null, 2));
  return outFile;
}

function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-'); }
