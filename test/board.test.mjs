import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAll } from '../api/board.mjs';
import { classify, tally } from '../src/classify.mjs';
import { chatPage, fakeWeb, html, KEY, mcpServer, plain } from './fakeWeb.mjs';

const noTxt = async () => { throw Object.assign(new Error('no record'), { code: 'ENOTFOUND' }); };
const scripted = (options) => `${chatPage(options)}<script>window.chat = { mcp: '/api/mcp' };</script>`;

test('the board sorts each site by the first thing that stops it, and counts shares over the sites that load AI Connect', async () => {
  const web = fakeWeb({
    'GET https://ready.example/': html(scripted()),
    'GET https://ready.example/.well-known/tensorpass-site.txt': plain(`tensorpass-key=${KEY}\n`),
    '* https://ready.example/api/mcp': mcpServer(),
    'GET https://nokey.example/': html(scripted({ key: '' })),
    '* https://nokey.example/api/mcp': mcpServer(),
    'GET https://demo.vercel.app/': html(scripted()),
    '* https://demo.vercel.app/api/mcp': mcpServer(),
    'GET https://plain.example/': html('<!doctype html><p>Hello</p>'),
  });
  const sites = ['https://ready.example/', 'https://nokey.example/', 'https://demo.vercel.app/', 'https://plain.example/',
    'https://gone.example/'];
  const reports = await checkAll(sites, { makeFetch: () => web, resolveTxt: noTxt });
  assert.deepEqual(reports.map(classify), ['ready', 'no_key', 'shared', 'no_sdk', 'down']);
  const { loads, counts } = tally(reports);
  assert.equal(loads, 3);
  assert.equal(counts.no_key, 1);
});
