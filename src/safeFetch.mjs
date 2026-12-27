// A fetch for the hosted check, which runs on addresses anyone types: https only, and never an address that
// resolves to a private, loopback or link-local network, so the check cannot be turned on the host's own network.

import { promises as dns } from 'node:dns';
import net from 'node:net';

const PRIVATE_V4 = [['10.0.0.0', 8], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16],
  ['100.64.0.0', 10], ['0.0.0.0', 8], ['192.0.0.0', 24], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]];

const toNumber = (ip) => ip.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);

export function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    return PRIVATE_V4.some(([base, bits]) => (toNumber(ip) >>> (32 - bits)) === (toNumber(base) >>> (32 - bits)));
  }
  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    return isPrivateAddress(lower.slice(7));
  }
  return lower === '::1' || lower === '::' || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower);
}

export function createSafeFetch({ fetch = globalThis.fetch, lookup = (host) => dns.lookup(host, { all: true }), maxRequests = 120 } = {}) {
  let count = 0;
  return async (input, init = {}) => {
    const url = new URL(input instanceof URL ? input.href : input);
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
      throw new Error(`only https on port 443 is checked: ${url.origin}`);
    }
    if (++count > maxRequests) {
      throw new Error('this check made too many requests');
    }
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const addresses = net.isIP(host) ? [{ address: host }] : await lookup(host);
    if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
      throw new Error(`${host} resolves to a private network`);
    }
    return fetch(url, { ...init, redirect: 'manual' });
  };
}
