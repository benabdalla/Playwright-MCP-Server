// @ts-check
/** Selector strategy per priority: id > name > role > aria-label > data-testid > css > xpath
 * We provide simple heuristics and also allow raw selectors if the step already includes them.
 */

/**
 * Attempt to infer a selector from a natural-language field label.
 * If the text already contains [data-testid=...] or #id or [name=...], return as-is.
 * For click actions, fallback to Playwright text selector when nothing else matches.
 * @param {string} label
 * @param {{ isClick?: boolean }} [opts]
 */
export function pickSelector(label, opts = {}) {
  const raw = label.trim();
  if (/^#\w[\w-]*$/.test(raw)) return raw; // #id
  if (/^\[name=.*\]$/.test(raw)) return raw; // [name="..."]
  if (/^\[data-testid=.*\]$/.test(raw)) return raw; // [data-testid="..."]
  if (/^\[aria-label=.*\]$/.test(raw)) return raw; // [aria-label="..."]
  if (raw.startsWith('.') || /\s|>/.test(raw)) return raw; // assume css
  if (raw.startsWith('/')) return raw; // xpath

  // Try common attributes by label
  const norm = raw.toLowerCase();
  if (norm.includes('email')) return '[name="email"]';
  if (norm.includes('password')) return '[name="password"]';
  if (norm.includes('user')) return '[name="username"]';

  // Fallbacks
  if (opts.isClick) {
    // Prefer visible text for clickable controls
    return `text="${raw}"`;
  }
  // Fallback to aria-label
  return `[aria-label="${raw}"]`;
}
