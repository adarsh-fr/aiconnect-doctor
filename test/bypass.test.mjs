import assert from 'node:assert/strict';
import test from 'node:test';
import { withVercelBypass } from '../src/bypass.mjs';

test('the bypass secret goes to the page origin only', async () => {
  const seen = [];
  const fetch = async (input, init = {}) => {
    seen.push([String(input), new Headers(init.headers).get('x-vercel-protection-bypass')]);
    return new Response('');
  };
  const guarded = withVercelBypass(fetch, 'https://shop-git-main.vercel.app/', 'secret');
  await guarded('https://shop-git-main.vercel.app/.well-known/tensorpass-site.txt');
  await guarded('https://mcp.other.example/mcp', { headers: { accept: 'application/json' } });
  assert.deepEqual(seen, [
    ['https://shop-git-main.vercel.app/.well-known/tensorpass-site.txt', 'secret'],
    ['https://mcp.other.example/mcp', null],
  ]);
});

test('without a secret the fetch is left as it is', () => {
  const fetch = async () => new Response('');
  assert.equal(withVercelBypass(fetch, 'https://shop.example/', ''), fetch);
});
