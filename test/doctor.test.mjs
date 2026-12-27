import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnose } from '../src/doctor.mjs';
import { toHtml, toText } from '../src/report.mjs';
import { chatPage, fakeWeb, html, KEY, mcpServer, plain } from './fakeWeb.mjs';

const noTxt = async () => { throw Object.assign(new Error('no record'), { code: 'ENOTFOUND' }); };
const SITE = 'https://shop.example';
const titles = (report, level) => report.findings.filter((item) => item.level === level).map((item) => item.title);

function site(overrides = {}) {
  return {
    [`GET ${SITE}/`]: html(chatPage()),
    [`GET ${SITE}/.well-known/tensorpass-site.txt`]: plain(`tensorpass-key=${KEY}\n`),
    [`* ${SITE}/api/mcp`]: mcpServer(),
    ...overrides,
  };
}

const scriptedHome = `${chatPage()}<script>window.shopChat = { mcp: '/api/mcp' };</script>`;

test('a site whose home page script holds the MCP path passes every check', async () => {
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(site({ [`GET ${SITE}/`]: html(scriptedHome) })), resolveTxt: noTxt, call: true });
  assert.deepEqual(titles(report, 'block'), []);
  assert.deepEqual(titles(report, 'warn'), []);
  assert.ok(titles(report, 'ok').includes('The domain states the key'));
  assert.ok(titles(report, 'ok').includes('The page announces its MCP server to TensorPass'));
  assert.match(toText(report), /Ready: every check passes/);
});

test('an MCP path written only in the element attribute is flagged, since no script holds it', async () => {
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(site()), resolveTxt: noTxt });
  const warn = report.findings.find((item) => item.title === 'No script of the home page holds the MCP path');
  assert.equal(warn.level, 'warn');
  assert.match(warn.detail, /in an attribute/);
});

test('a page without a site key is told what it loses and the command that fixes it', async () => {
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(site({ [`GET ${SITE}/`]: html(chatPage({ key: '' })) })), resolveTxt: noTxt });
  const missing = report.findings.find((item) => item.title === 'No site key on the page');
  assert.equal(missing.level, 'block');
  assert.match(missing.fix, /site-key shop\.example/);
});

test('a key stated on the apex while the chat runs on www is named precisely', async () => {
  const routes = {
    [`GET https://www.shop.example/`]: html(chatPage()),
    [`* https://www.shop.example/api/mcp`]: mcpServer(),
    [`GET ${SITE}/.well-known/tensorpass-site.txt`]: plain(`tensorpass-key=${KEY}`),
  };
  const report = await diagnose('https://www.shop.example/', { fetch: fakeWeb(routes), resolveTxt: noTxt });
  assert.ok(titles(report, 'block').includes('The key is stated on shop.example, not on www.shop.example where the chat runs'));
});

test('a domain that states another key than the page uses blocks Explore', async () => {
  const report = await diagnose(`${SITE}/`, {
    fetch: fakeWeb(site({ [`GET ${SITE}/.well-known/tensorpass-site.txt`]: plain('tensorpass-key=tpk_OldKey0000000000000') })),
    resolveTxt: noTxt,
  });
  assert.ok(titles(report, 'block').includes('The domain states another key than the page uses'));
});

test('a key stated in the TXT record counts', async () => {
  const routes = site();
  delete routes[`GET ${SITE}/.well-known/tensorpass-site.txt`];
  const resolveTxt = async (name) => (name === '_tensorpass.shop.example' ? [[`tensorpass-key=${KEY}`]] : noTxt());
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(routes), resolveTxt });
  assert.ok(titles(report, 'ok').includes('The domain states the key'));
});

test('an MCP server on a subdomain works in the browser but is never announced to TensorPass', async () => {
  const routes = site({
    [`GET ${SITE}/`]: html(chatPage({ mcp: 'https://api.shop.example/mcp' })),
    [`* https://api.shop.example/mcp`]: mcpServer({ cors: SITE }),
  });
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(routes), resolveTxt: noTxt });
  const warn = report.findings.find((item) => item.title.startsWith('TensorPass\'s connector'));
  assert.equal(warn.level, 'warn');
  assert.match(warn.detail, /subdomain counts as another host/);
  assert.deepEqual(titles(report, 'block'), []);
});

test('a cross-origin MCP server without CORS is a blocking problem', async () => {
  const routes = site({
    [`GET ${SITE}/`]: html(chatPage({ mcp: 'https://api.shop.example/mcp' })),
    [`* https://api.shop.example/mcp`]: mcpServer(),
  });
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(routes), resolveTxt: noTxt });
  assert.ok(titles(report, 'block').includes('Browsers on the site cannot call the MCP server'));
});

test('a session the browser cannot read back is found', async () => {
  const routes = site({
    [`GET ${SITE}/`]: html(chatPage({ mcp: 'https://api.shop.example/mcp' })),
    [`* https://api.shop.example/mcp`]: mcpServer({ cors: SITE, exposeSession: false, session: 'abc' }),
  });
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(routes), resolveTxt: noTxt });
  const problem = report.findings.find((item) => item.detail.includes('mcp-session-id'));
  assert.equal(problem?.level, 'block');
});

test('a tool result with www.shop.example is named, with the spelling the answer guard takes', async () => {
  const routes = site({ [`* ${SITE}/api/mcp`]: mcpServer({ result: [{ name: 'Lena', website: 'www.lena.example' }], sse: true }) });
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(routes), resolveTxt: noTxt, call: true });
  const held = report.findings.find((item) => item.area === 'Answers');
  assert.equal(held.level, 'block');
  assert.equal(held.fix, 'Return https://www.lena.example.');
});

test('a bundled React page is read through its scripts', async () => {
  const routes = site({
    [`GET ${SITE}/`]: html('<!doctype html><div id="root"></div><script type="module" src="/assets/index-a1.js"></script>'),
    [`GET ${SITE}/assets/index-a1.js`]: plain(`const c=new AiConnect({siteKey:"${KEY}"});const t=new McpToolSource("/api/mcp","shop");`),
  });
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(routes), resolveTxt: noTxt });
  assert.deepEqual(titles(report, 'block'), []);
  assert.ok(titles(report, 'ok').includes('The MCP server lists 1 tool'));
});

test('an unpinned script and weak tool designs are things to fix, not blockers', async () => {
  const tools = [{ name: 'Search', description: 'Search.', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } }];
  const routes = site({ [`GET ${SITE}/`]: html(chatPage({ version: '' })), [`* ${SITE}/api/mcp`]: mcpServer({ tools }) });
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(routes), resolveTxt: noTxt });
  assert.deepEqual(titles(report, 'block'), []);
  assert.ok(titles(report, 'warn').includes('@tensorpass/aiconnect-elements is not pinned to a version'));
  const design = report.findings.find((item) => item.title.includes('tool design finding'));
  assert.match(design.detail, /snake case/);
  assert.match(toHtml(report), /<h1>Works, with 3 things to fix<\/h1>/);
});

test('the page a redirect leads to is the one checked', async () => {
  const routes = site({
    [`GET https://shop.example/start`]: () => new Response(null, { status: 301, headers: { location: '/' } }),
    [`GET ${SITE}/`]: html(scriptedHome),
  });
  const report = await diagnose(`${SITE}/start`, { fetch: fakeWeb(routes), resolveTxt: noTxt });
  assert.equal(report.url, `${SITE}/`);
  assert.deepEqual(titles(report, 'block'), []);
});

test('a key and an MCP route in a chunk the entry script imports are found', async () => {
  const routes = site({
    [`GET ${SITE}/`]: html('<!doctype html><link rel="modulepreload" href="/assets/vendor-1.js"><script type="module" src="/assets/index-1.js"></script>'),
    [`GET ${SITE}/assets/index-1.js`]: plain('import "./vendor-1.js";const open=()=>import("./chat-9.js");'),
    [`GET ${SITE}/assets/vendor-1.js`]: plain('export const v=1;'),
    [`GET ${SITE}/assets/chat-9.js`]: plain(`const c=new AiConnect({siteKey:"${KEY}"});new McpToolSource("/api/mcp","docs");`),
  });
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(routes), resolveTxt: noTxt });
  assert.deepEqual(titles(report, 'block'), []);
  assert.ok(titles(report, 'ok').includes('A script of the home page holds the MCP path'));
});

test('a docs path that only mentions mcp is not taken for the MCP server, and a 308 to the route is followed', async () => {
  const routes = site({
    [`GET ${SITE}/`]: html('<script type="module" src="/a.js"></script>'),
    [`GET ${SITE}/a.js`]: plain(`new AiConnect({siteKey:"${KEY}"});const d="/docs/guides/mcp-tools/";new McpToolSource("/mcp/","s");`),
    [`* ${SITE}/mcp/`]: () => new Response(null, { status: 308, headers: { location: '/mcp' } }),
    [`* ${SITE}/mcp`]: mcpServer(),
  });
  const report = await diagnose(`${SITE}/`, { fetch: fakeWeb(routes), resolveTxt: noTxt });
  assert.deepEqual(titles(report, 'block'), []);
  assert.ok(titles(report, 'ok').includes('The MCP server lists 1 tool'));
  assert.ok(!report.findings.some((item) => item.detail.includes('mcp-tools')));
});

test('a key that ends in a dash is read whole, so a matching stated key passes', async () => {
  const dashed = 'tpk_fNTnoVjg_25H6coWU6HqVld-';
  const report = await diagnose(`${SITE}/`, {
    fetch: fakeWeb(site({
      [`GET ${SITE}/`]: html(`${chatPage({ key: dashed })}<script>window.shopChat = { mcp: '/api/mcp' };</script>`),
      [`GET ${SITE}/.well-known/tensorpass-site.txt`]: plain(`tensorpass-key=${dashed}\n`),
    })),
    resolveTxt: noTxt,
  });
  assert.deepEqual(titles(report, 'block'), []);
  assert.ok(report.findings.some((item) => item.detail === dashed));
});

test('a site on a shared host such as vercel.app is told Explore never lists it, not that its domain line is missing', async () => {
  const host = 'https://shop-demo.vercel.app';
  const report = await diagnose(`${host}/`, {
    fetch: fakeWeb({
      [`GET ${host}/`]: html(scriptedHome),
      [`* ${host}/api/mcp`]: mcpServer(),
    }),
    resolveTxt: noTxt,
  });
  assert.deepEqual(titles(report, 'block'), []);
  assert.ok(titles(report, 'warn').includes('Explore never lists a site on vercel.app, a shared host'));
});
