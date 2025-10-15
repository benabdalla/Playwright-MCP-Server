// @ts-check
/** Very small Gherkin parser for single-feature files.
 * Supports: Feature, Scenario, Given/When/Then/And steps.
 * Not full Cucumber compatibility—enough to drive the agent.
 */

/**
 * @typedef {{ keyword: 'Given'|'When'|'Then'|'And', text: string, line: number }} Step
 * @typedef {{ name: string, steps: Step[], line: number }} Scenario
 * @typedef {{ name: string, description?: string, scenarios: Scenario[] }} Feature
 */

/**
 * Parse a Gherkin string into a simple AST.
 * @param {string} content
 * @returns {Feature}
 */
export function parseGherkin(content) {
  const lines = content.split(/\r?\n/);
  let featureName = 'Feature';
  let description = '';
  /** @type {Scenario[]} */
  const scenarios = [];
  /** @type {Scenario | null} */
  let currentScenario = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const featureMatch = /^Feature:\s*(.+)$/i.exec(line);
    if (featureMatch) {
      featureName = featureMatch[1].trim();
      continue;
    }

    const scenarioMatch = /^(Scenario|Scenario Outline):\s*(.+)$/i.exec(line);
    if (scenarioMatch) {
      currentScenario = { name: scenarioMatch[2].trim(), steps: [], line: i + 1 };
      scenarios.push(currentScenario);
      continue;
    }

    const stepMatch = /^(Given|When|Then|And)\s+(.*)$/i.exec(line);
    if (stepMatch && currentScenario) {
      /** @type {Step} */
      const step = { keyword: /** @type any */(capitalize(stepMatch[1])), text: stepMatch[2], line: i + 1 };
      currentScenario.steps.push(step);
      continue;
    }

    // Non-matching lines under Feature can be description
    if (!currentScenario && featureName) {
      description += (description ? '\n' : '') + line;
    }
  }

  return { name: featureName, description, scenarios };
}

function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); }
