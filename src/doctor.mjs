// Runs every check on one page and returns the findings, worst first. Each finding names what the visitor, the site
// owner or TensorPass meets, and the fix. Nothing here writes to the site: it reads the page, its scripts, the
// domain's key line and the MCP server, and calls only the tools that declare themselves read only, when asked.

import { announcement } from './announce.mjs';
import { checkCors, postCorsProblems } from './cors.mjs';
import { otherHost, sharedHost, txtKeys, wellKnownKeys } from './keys.mjs';
import { createMcpClient, resultText } from './mcp.mjs';
import { readBundle, readHtml } from './page.mjs';
import { heldAddresses, longNumbers, MAX_RESULT_BYTES, reviewTool, smallestArguments } from './tools.mjs';

const RANK = { block: 0, warn: 1, ok: 2 };
const MAX_SCRIPTS = 40;
const MAX_BUNDLE_BYTES = 4_000_000;
const isLocal = (host) => host === 'localhost' || host === '127.0.0.1';

// Follows up to 4 redirects itself, so a fetch that refuses to follow them (the hosted one) checks each hop.
async function readPage(url, fetch) {
  let current = url;
  for (let hop = 0; hop < 5; hop += 1) {
    const response = await fetch(current, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      current = new URL(location, current).href;
      continue;
    }
    return { status: response.status, finalUrl: response.url || current, html: await response.text() };
  }
  throw new Error('more than 4 redirects');
}

// Every script a page runs: its inline scripts, then its same-origin scripts and module preloads, and the chunks those
// import, breadth first, up to MAX_SCRIPTS files. A bundler (Vite, Next.js) puts the client and its key in a chunk the
// entry script imports, often only when the chat opens, so reading the entry alone misses them.
const IMPORTED = /(?:\bimport\s*\(?|\bfrom)\s*["'`]([^"'`]+\.m?js)["'`]|["'`](\/[\w\-./@]+\.m?js)["'`]/g;
async function collectScripts(pageHtml, pageUrl, fetch) {
  const origin = new URL(pageUrl).origin;
  const inline = [...pageHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]).filter(Boolean);
  const queue = [...pageHtml.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi),
    ...pageHtml.matchAll(/<link\b[^>]*\brel\s*=\s*["']?modulepreload["']?[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)]
    .map((match) => ({ src: match[1], base: pageUrl }));
  for (const code of inline) {
    queue.push(...[...code.matchAll(IMPORTED)].map((match) => ({ src: match[1] ?? match[2], base: pageUrl })));
  }
  const seen = new Set();
  const codes = [...inline];
  while (queue.length && seen.size < MAX_SCRIPTS) {
    const batch = [];
    while (queue.length && seen.size + batch.length < MAX_SCRIPTS) {
      const { src, base } = queue.shift();
      let url;
      try { url = new URL(src, base); } catch { continue; }
      if (url.origin !== origin || seen.has(url.href)) { continue; }
      seen.add(url.href);
      batch.push(url);
    }
    const fetched = await Promise.all(batch.map(async (url) => {
      try {
        const code = await (await fetch(url, { signal: AbortSignal.timeout(10_000) })).text();
        return code.length <= MAX_BUNDLE_BYTES ? { url, code } : null;
      } catch {
        return null;
      }
    }));
    for (const item of fetched.filter(Boolean)) {
      codes.push(item.code);
      queue.push(...[...item.code.matchAll(IMPORTED)].map((match) => ({ src: match[1] ?? match[2], base: item.url.href })));
    }
  }
  return codes;
}

// TensorPass keeps an announced address only when a script the home page loads holds its path as a string
// (README, Explore). A chat that lives on another page, or a path written only in an element's attribute, may miss it.
async function homeHoldsPath({ address, fetch, add }) {
  const { origin, pathname } = new URL(address);
  let home;
  try {
    home = await readPage(`${origin}/`, fetch);
  } catch {
    return;
  }
  const texts = await collectScripts(home.html, `${origin}/`, fetch);
  if (texts.some((text) => text.includes(pathname))) {
    add('ok', 'MCP', 'A script of the home page holds the MCP path', pathname);
  } else {
    add('warn', 'MCP', 'No script of the home page holds the MCP path',
      `TensorPass keeps an announced address only when a script the home page loads holds its path as a string. `
        + `No script of ${origin}/ holds ${pathname}${home.html.includes(pathname) ? ' (the HTML has it, in an attribute)' : ''}.`,
      'Load the chat on the home page with the path in its script, or write the address at plan.tensorpass.app/sites.');
  }
}

function siteChecks({ page, html, bundles, add }) {
  const pageUrl = new URL(page.finalUrl);
  const sdkInHtml = html.sdk.length > 0 || html.modules.length > 0;
  if (!sdkInHtml && !bundles.some((bundle) => bundle.sdk)) {
    add('block', 'SDK', 'This page does not load AI Connect',
      'No @tensorpass script, <aiconnect-chat> element or AiConnect client was found in the page or its scripts.',
      'Add the script tag and the element from the README, or check that you gave the page that shows the chat.');
  } else {
    const versions = html.sdk.map((sdk) => `${sdk.package}${sdk.version ? `@${sdk.version}` : ''}`);
    add('ok', 'SDK', 'The page loads AI Connect', versions.length ? versions.join(', ') : 'Found in the page\'s scripts.');
    for (const sdk of html.sdk.filter((item) => !item.version || item.version === 'latest')) {
      add('warn', 'SDK', `${sdk.package} is not pinned to a version`,
        'An unpinned script changes under the site at each release.',
        `Load ${sdk.package}@0.1 from the CDN, as the README does.`);
    }
  }
  if (pageUrl.protocol !== 'https:' && !isLocal(pageUrl.hostname)) {
    add('block', 'Site key', 'The page is not served on https',
      'A site key works on https://<domain> and on http://localhost or 127.0.0.1 only.', 'Serve the page on https.');
  }
}

async function keyChecks({ page, keys, add, fetch, resolveTxt }) {
  const pageUrl = new URL(page.finalUrl);
  if (!keys.length) {
    add('block', 'Site key', 'No site key on the page',
      'Without a key, visitors get no free answers, the connect window offers no TensorPass sign-in, Explore never lists '
        + 'the site and TensorPass\'s connector cannot reach its tools. Since 0.1.25 the SDK warns about it in the console.',
      `Run npx @tensorpass/aiconnect site-key ${pageUrl.hostname} and pass the key to the client. If your code reads it `
        + 'from a build variable such as NEXT_PUBLIC_TENSORPASS_SITE_KEY or VITE_TENSORPASS_SITE_KEY, set that variable '
        + 'on the host and rebuild: a variable set only in your local .env ships as undefined.');
    return;
  }
  if (keys.length > 1) {
    add('warn', 'Site key', 'The page carries more than one site key', keys.join(', '),
      'Keep the one key created for this domain.');
  }
  const key = keys[0];
  add('ok', 'Site key', 'The page carries a site key', key);
  if (isLocal(pageUrl.hostname)) {
    return;
  }
  const host = pageUrl.hostname;
  const shared = sharedHost(host);
  if (shared) {
    add('warn', 'Domain', `Explore never lists a site on ${shared}, a shared host`,
      `Since 25 December 2026 Explore leaves out every site on a shared host. The key still turns on the free answers `
        + `and Sign in with TensorPass on ${host}, and a tensorpass-key line there does not bring the site into Explore.`,
      'To be listed, serve the site on a domain of its own, create a key for that domain and publish its line there.');
    return;
  }
  const [fileHere, recordHere] = await Promise.all([
    wellKnownKeys(pageUrl.origin, { fetch }), txtKeys(host, { resolveTxt }),
  ]);
  const stated = [...fileHere.keys, ...recordHere];
  if (stated.includes(key)) {
    add('ok', 'Domain', 'The domain states the key',
      fileHere.keys.includes(key) ? `In ${pageUrl.origin}/.well-known/tensorpass-site.txt.` : `In the TXT record _tensorpass.${host}.`);
    return;
  }
  if (stated.length) {
    add('block', 'Domain', 'The domain states another key than the page uses',
      `The page uses ${key}; ${host} states ${[...new Set(stated)].join(', ')}. Explore keeps showing Waiting for the domain.`,
      'Publish the line for the key the page uses, or pass the stated key to the client.');
    return;
  }
  const other = otherHost(host);
  const [fileThere, recordThere] = await Promise.all([
    wellKnownKeys(`https://${other}`, { fetch }), txtKeys(other, { resolveTxt }),
  ]);
  const detail = fileHere.redirected
    ? `${pageUrl.origin}/.well-known/tensorpass-site.txt answers with a redirect (${fileHere.status}).`
    : `${pageUrl.origin}/.well-known/tensorpass-site.txt answered ${fileHere.status ?? 'nothing'}, and _tensorpass.${host} has no key line.`;
  if ([...fileThere.keys, ...recordThere].includes(key)) {
    add('block', 'Domain', `The key is stated on ${other}, not on ${host} where the chat runs`, detail,
      `Publish tensorpass-key=${key} on ${host} too, in the file or the TXT record.`);
    return;
  }
  add('block', 'Domain', 'The domain does not state the key, so Explore shows Waiting for the domain', detail,
    `Publish the line tensorpass-key=${key} in public/.well-known/tensorpass-site.txt, or in a TXT record named _tensorpass.${host}.`);
}

async function callReadOnlyTools({ client, tools, server, add }) {
  for (const tool of tools.filter((item) => item.annotations?.readOnlyHint === true).slice(0, 8)) {
    const args = smallestArguments(tool);
    const call = await client.request('tools/call', { name: tool.name, arguments: args });
    const result = call.answer?.result;
    if (!result) {
      add('warn', 'Tools', `${tool.name} failed when called with ${JSON.stringify(args)}`,
        call.answer?.error?.message ?? `HTTP ${call.status}`, 'Check that the tool answers its smallest valid call.');
      continue;
    }
    const text = resultText(result);
    if (text.length > MAX_RESULT_BYTES) {
      add('warn', 'Tools', `${tool.name} returns ${text.length} bytes`,
        'A long result costs the visitor\'s plan and crowds the model.', `Keep results under ${MAX_RESULT_BYTES} bytes: page them.`);
    }
    for (const { field, write } of heldAddresses(text)) {
      add('block', 'Answers', `Every answer that repeats ${JSON.stringify(field)} is held back`,
        `${tool.name} returns ${JSON.stringify(field)}, which the answer guard does not take as an address the tool gave, `
          + 'so the visitor reads the safe answer instead.', `Return ${write}.`);
    }
    const long = longNumbers(text);
    if (long.length) {
      add('warn', 'Tools', `${tool.name} returns numbers JavaScript rounds`, long.join(', '), 'Return such ids as strings.');
    }
    add('ok', 'Tools', `${tool.name} answers`, `${text.length} bytes in ${call.ms} ms on ${server}.`);
  }
}

async function serverChecks({ server, page, add, fetch, call, inferred }) {
  const pageOrigin = new URL(page.finalUrl).origin;
  if (inferred) {
    const probe = createMcpClient(new URL(server, page.finalUrl).href, { fetch });
    const answer = await probe.initialize().catch(() => null);
    if (!answer?.answer?.result) {
      add('warn', 'MCP', `${server} is named in the page's scripts but does not answer as an MCP server`,
        'The check found this route in the scripts. If the chat reads another address, give that page to the check.', '');
      return;
    }
    server = probe.url;
  }
  const { address, resolved, reasons } = announcement(server, page.finalUrl);
  if (address) {
    add('ok', 'MCP', 'The page announces its MCP server to TensorPass', address);
    await homeHoldsPath({ address, fetch, add });
  } else {
    add('warn', 'MCP', 'TensorPass\'s connector and Explore will not reach this MCP server',
      `The chat reads ${resolved ?? server}, but the page does not announce it: ${reasons.join('; ')}.`,
      'Serve the MCP route on https on the page\'s own host, such as /api/mcp.');
  }
  const url = resolved ?? new URL(server, page.finalUrl).href;
  const cors = await checkCors(url, pageOrigin, { fetch });
  for (const problem of cors.problems) {
    add('block', 'MCP', 'Browsers on the site cannot call the MCP server', problem,
      `Answer OPTIONS and POST from ${pageOrigin} with the CORS headers, and expose mcp-session-id.`);
  }
  const client = createMcpClient(url, { fetch, origin: cors.needed ? pageOrigin : undefined });
  let init;
  try {
    init = await client.initialize();
  } catch (error) {
    add('block', 'MCP', 'The MCP server does not answer', `${url}: ${error.message}`,
      'Check that the route is deployed and answers POST.');
    return;
  }
  if (!init.answer?.result) {
    add('block', 'MCP', 'The MCP server does not answer initialize',
      `${url} answered HTTP ${init.status}${init.answer?.error ? `: ${init.answer.error.message}` : ''}.`,
      'Serve the Streamable HTTP transport of MCP on this route.');
    return;
  }
  if (cors.needed) {
    for (const problem of postCorsProblems(init.headers, pageOrigin, Boolean(client.session))) {
      add('block', 'MCP', 'Browsers on the site cannot read the MCP server\'s answers', problem,
        'Add the CORS headers to the POST answers too.');
    }
  }
  if (init.ms > 3000) {
    add('warn', 'MCP', `The MCP server took ${init.ms} ms to start a session`, 'Visitors wait that long before the first answer.',
      'Keep the route warm or stateless.');
  }
  const listed = await client.request('tools/list');
  const tools = listed.answer?.result?.tools ?? [];
  if (!tools.length) {
    add('warn', 'Tools', 'The MCP server lists no tools', url, 'Give the chat at least one tool that reads the site\'s data.');
    return;
  }
  add('ok', 'Tools', `The MCP server lists ${tools.length} tool${tools.length > 1 ? 's' : ''}`, tools.map((tool) => tool.name).join(', '));
  const design = tools.flatMap(reviewTool);
  if (design.length) {
    add('warn', 'Tools', `${design.length} tool design finding${design.length > 1 ? 's' : ''}`, design.join('\n'),
      'Give each argument a description and a limit: the model picks and fills a tool from these alone.');
  }
  if (call) {
    await callReadOnlyTools({ client, tools, server: url, add });
  }
}

export async function diagnose(url, { fetch = globalThis.fetch, resolveTxt, call = false } = {}) {
  const findings = [];
  const add = (level, area, title, detail = '', fix = '') => findings.push({ level, area, title, detail, fix });
  let page;
  try {
    page = await readPage(url, fetch);
  } catch (error) {
    add('block', 'Page', 'The page does not load', `${url}: ${error.message}`, 'Check the address.');
    return { url, checkedAt: new Date().toISOString(), findings };
  }
  if (page.status >= 400) {
    add('block', 'Page', `The page answers HTTP ${page.status}`, page.finalUrl, 'Check the address, or that the site is up.');
    return { url: page.finalUrl, checkedAt: new Date().toISOString(), findings };
  }
  const html = readHtml(page.html);
  const bundles = (await collectScripts(page.html, page.finalUrl, fetch)).map(readBundle);
  siteChecks({ page, html, bundles, add });
  const keys = [...new Set([...html.keys, ...bundles.flatMap((bundle) => bundle.keys)])];
  await keyChecks({ page, keys, add, fetch, resolveTxt });
  const inferred = !html.mcp.length;
  const servers = inferred ? [...new Set(bundles.flatMap((bundle) => bundle.mcp))].slice(0, 2) : html.mcp;
  if (!servers.length) {
    add('warn', 'MCP', 'The chat reads no MCP server', 'Without tools, the model answers from what it knows, not from the site.',
      'Give <aiconnect-chat> an mcp address, or the client a McpToolSource.');
  }
  for (const server of servers.slice(0, 2)) {
    await serverChecks({ server, page, add, fetch, call, inferred });
  }
  findings.sort((a, b) => RANK[a.level] - RANK[b.level]);
  return { url: page.finalUrl, checkedAt: new Date().toISOString(), findings };
}
