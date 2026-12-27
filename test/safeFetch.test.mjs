import assert from 'node:assert/strict';
import test from 'node:test';
import { createSafeFetch, isPrivateAddress } from '../src/safeFetch.mjs';

test('private, loopback and link-local addresses are refused', () => {
  for (const ip of ['127.0.0.1', '10.2.3.4', '172.20.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ['93.184.215.14', '172.32.0.1', '2606:4700::1']) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

test('the hosted fetch refuses http, other ports and hosts that resolve to a private network', async () => {
  const fetch = async () => new Response('ok');
  const safe = createSafeFetch({ fetch, lookup: async (host) => [{ address: host === 'inside.example' ? '10.0.0.5' : '93.184.215.14' }] });
  await assert.rejects(safe('http://shop.example/'), /only https/);
  await assert.rejects(safe('https://shop.example:8443/'), /only https/);
  await assert.rejects(safe('https://inside.example/'), /private network/);
  await assert.rejects(safe('https://169.254.169.254/latest/meta-data'), /private network/);
  assert.equal(await (await safe('https://shop.example/')).text(), 'ok');
});
