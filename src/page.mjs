// Reads what a page tells the world about its AI Connect setup: the SDK it loads, the site key it carries and the
// MCP server its chat or search reads. A page built by a bundler (React, Next.js, Vue, Svelte) carries the key and
// the MCP address in its scripts, so the same-origin scripts are read too, up to a budget.

// Keys may end in '-' or '_', so the edges are lookarounds rather than \b, which would cut a trailing '-'.
const KEY = /(?<![A-Za-z0-9_-])tpk_[A-Za-z0-9_-]{8,64}(?![A-Za-z0-9_-])/g;
const SDK_SRC = /@tensorpass\/(aiconnect(?:-elements|-react)?)(?:@([^/"'\s]+))?/;
const MODULE_TAG = /<(aiconnect-chat|aiconnect-search)\b([^>]*)>/gi;
const SCRIPT_TAG = /<script\b([^>]*)>/gi;
const ATTRIBUTE = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
// A string in a bundle that names an MCP route, a path that ends in /mcp, such as '/api/mcp' or 'https://shop.example/mcp'.
const MCP_STRING = /["'`]((?:https?:\/\/[^"'`\s/]{1,200})?(?:\/[\w.-]+)*\/mcp\/?)["'`]/g;

export function attributes(text) {
  const found = {};
  for (const match of text.matchAll(ATTRIBUTE)) {
    found[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return found;
}

const unique = (values) => [...new Set(values)];

// Everything the HTML itself says: scripts, module elements, keys and MCP addresses.
export function readHtml(html) {
  const scripts = [...html.matchAll(SCRIPT_TAG)].map((match) => attributes(match[1]));
  const modules = [...html.matchAll(MODULE_TAG)].map((match) => ({ tag: match[1].toLowerCase(), ...attributes(match[2]) }));
  const sdk = scripts.map((script) => script.src && SDK_SRC.exec(script.src))
    .filter(Boolean).map((match) => ({ package: `@tensorpass/${match[1]}`, version: match[2] ?? null }));
  const keys = unique([
    ...scripts.map((script) => script['data-site-key']).filter(Boolean),
    ...modules.map((module) => module['site-key']).filter(Boolean),
    ...(html.match(KEY) ?? []),
  ]);
  const mcp = unique(modules.map((module) => module.mcp).filter(Boolean));
  const scriptSources = scripts.map((script) => script.src).filter(Boolean);
  return { sdk, keys, mcp, modules, scriptSources };
}

// The keys, SDK names and MCP routes a bundle holds.
export function readBundle(code) {
  return {
    keys: unique(code.match(KEY) ?? []),
    sdk: /@tensorpass\/aiconnect|aiconnect-chat|AiConnectProvider|new AiConnect\b/.test(code),
    mcp: unique([...code.matchAll(MCP_STRING)].map((match) => match[1])).slice(0, 5),
  };
}
