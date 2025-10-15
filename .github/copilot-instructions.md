# Copilot Instructions for Test Automation Project

## Project Overview
JavaScript-first Cucumber BDD agent: takes Gherkin as input, executes in Chromium via Playwright MCP, outputs Cucumber JSON and reusable JS tests.

## Agent Workflow: INPUT → PROCESSING → OUTPUT

### INPUT: Cucumber BDD Gherkin
- Feature/Scenario with Given/When/Then (+ Background, Outlines, Tags, Data Tables)

### PROCESSING: Code Generation & Execution (JS)
- Parse Gherkin → step definitions
- Generate JavaScript test code (ESM, ES6+)
- Execute on Chrome/Chromium via Playwright MCP
- Capture results, screenshots, console and network errors

### OUTPUT: Dual Format
1. Generated Code: JS step definitions, page objects, test files
2. Cucumber JSON: `./reports/cucumber.json` (Cucumber-compatible)

## Directory Structure
```
tests/
├── features/           # Gherkin feature files
├── step-definitions/   # Cucumber step definitions (JavaScript)
├── pages/              # Page Object Models
├── data/               # JSON test data files
│   ├── users.json
│   ├── environments.json
│   └── test-data.json
├── generated/          # Auto-generated tests
├── reports/            # JSON/HTML/JUnit + screenshots
└── fixtures/           # Playwright fixtures and hooks
```

## Development Patterns

### Gherkin Transformation Rules
- Generate JavaScript by default (`export_format=js`); TypeScript if `export_format=ts`
- Capture screenshots on failure (`capture_on_fail=true`)
- Persist execution logs/reports (`save_report=true`)
- Use Before/After hooks for stateful scenarios

### Selector Strategy (priority)
1. id `#id`
2. name `[name="..."]`
3. role `getByRole(...)`
4. aria-label `[aria-label="..."]`
5. data-testid `[data-testid="..."]`
6. css `.class > selector`
7. xpath `//...` (last resort)

### Page Object Pattern (JavaScript)
```javascript
// tests/pages/LoginPage.js
// @ts-check
export class LoginPage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) { this.page = page; }
  async login(username, password) {
    await this.page.fill('[data-testid="username"]', username);
    await this.page.fill('[data-testid="password"]', password);
    await this.page.click('[data-testid="login-button"]');
  }
}
```

## Critical Workflows

### Immediate Execution (example)
```powershell
# PowerShell
npm run playwright:gherkin -- --scenario "Login with valid credentials"
```

### Test Generation (example)
```powershell
npm run generate:tests -- --input tests/features --output tests/generated
```

## Playwright MCP Agent (JS)

### Role
Parse Gherkin, run in Chromium, emit `./reports/cucumber.json`.

### Capabilities
- navigate, fill, click, expect, screenshot via MCP tools
- headed/headless
- capture console + network errors
- attach screenshots to failed steps

### Tasks
1) Map Given/When/Then → navigate/interact/assert
2) Auto-pick locators (id > name > role > aria > testid > css > xpath)
3) Execute sequentially; time and log each step
4) On failure: screenshot, continue, record error + stack
5) Write valid Cucumber JSON with steps (status, duration, error, attachments)

### Settings (defaults)
- Browser: Chromium, headless=false
- Timeout: 30s per step
- Retry: 1 on failure
- Report: `./reports/cucumber.json`
- Screenshots: `./reports/screenshots`

### Example MCP tool usage
- playwright.openPage(url)
- playwright.fill(selector, value)
- playwright.click(selector)
- playwright.expectText(text)
- playwright.screenshot(path)

### Success response (agent JSON)
```json
{
  "feature": "<Feature>",
  "scenario": "<Scenario>",
  "result_file": "./reports/cucumber.json",
  "summary": { "total": 0, "passed": 0, "failed": 0, "duration_ms": 0 }
}
```

## Cucumber JSON Output (shape)
```json
[
  {
    "id": "feature-id",
    "name": "Feature name",
    "elements": [
      {
        "id": "scenario-id",
        "name": "Scenario name",
        "keyword": "Scenario",
        "steps": [
          {
            "keyword": "Given ",
            "name": "I navigate to \"/login\"",
            "result": { "status": "passed", "duration": 2100000000 },
            "embeddings": [ { "data": "<base64>", "mime_type": "image/png" } ]
          }
        ]
      }
    ]
  }
]
```

## Configuration

### playwright.config.js (JS, ESM)
```javascript
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
  ],
  use: {
    browserName: 'chromium',
    headless: false,
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  reporter: [
    ['json', { outputFile: 'reports/test-results.json' }],
    ['html', { outputFolder: 'reports/html' }],
    ['junit', { outputFile: 'reports/junit.xml' }],
  ],
});
```

## Notes
- Prefer `data-testid` in app markup for stability.
- Keep selectors explicit and deterministic.
- Store credentials and environment URLs in `tests/data/*.json`.
- Jenkins can archive `reports/**` as artifacts and parse `junit.xml`.
