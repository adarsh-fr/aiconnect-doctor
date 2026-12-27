// Whether the site's domain states its site key, as TensorPass reads it for Explore: the line
// `tensorpass-key=tpk_...` in https://<host>/.well-known/tensorpass-site.txt or in a TXT record named
// _tensorpass.<host>. The other spelling of the host (with or without www) is read too, since a key stated there
// is a common slip.

import { promises as dnsPromises } from 'node:dns';

const LINE = /tensorpass-key\s*=\s*(tpk_[A-Za-z0-9_-]+)/g;

export const otherHost = (host) => (host.startsWith('www.') ? host.slice(4) : `www.${host}`);

export async function wellKnownKeys(origin, { fetch = globalThis.fetch } = {}) {
  try {
    const response = await fetch(new URL('/.well-known/tensorpass-site.txt', origin), {
      redirect: 'manual', signal: AbortSignal.timeout(10_000),
    });
    const body = response.ok ? await response.text() : '';
    const keys = [...body.matchAll(LINE)].map((match) => match[1]);
    return { status: response.status, keys, redirected: response.status >= 300 && response.status < 400 };
  } catch (error) {
    return { status: null, keys: [], error: error.message };
  }
}

export async function txtKeys(host, { resolveTxt = dnsPromises.resolveTxt } = {}) {
  try {
    const records = await resolveTxt(`_tensorpass.${host}`);
    return records.map((parts) => parts.join('')).flatMap((record) => [...record.matchAll(LINE)].map((m) => m[1]));
  } catch {
    return [];
  }
}

// Since 25 December 2026 Explore leaves out every site on a shared host, one under which anyone publishes a site of
// their own (the private section of the Public Suffix List, plus a few). The key still works there for the free
// answers and the sign in. This list holds the common ones, not the whole Public Suffix List.
const SHARED_HOSTS = [
  'vercel.app', 'github.io', 'netlify.app', 'pages.dev', 'workers.dev', 'onrender.com', 'herokuapp.com', 'fly.dev',
  'web.app', 'firebaseapp.com', 'surge.sh', 'glitch.me', 'up.railway.app', 'replit.app', 'sslip.io', 'nip.io',
  'csb.app', 'webcontainer.io', 'webcontainer-api.io', 'gitlab.io', 'azurestaticapps.net', 'amplifyapp.com',
];
export const sharedHost = (host) => SHARED_HOSTS.find((suffix) => host === suffix || host.endsWith(`.${suffix}`)) ?? null;
