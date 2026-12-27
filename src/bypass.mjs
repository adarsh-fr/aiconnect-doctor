// A fetch that adds Vercel's protection bypass header to the requests for the page's own origin, so the check can
// read a preview deployment that Vercel Authentication protects. The secret goes to that origin alone, never to an
// MCP server or a script on another host.

export function withVercelBypass(fetch, pageUrl, secret) {
  if (!secret) {
    return fetch;
  }
  const origin = new URL(pageUrl).origin;
  return (input, init = {}) => {
    const target = new URL(input instanceof Request ? input.url : String(input));
    if (target.origin !== origin) {
      return fetch(input, init);
    }
    const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set('x-vercel-protection-bypass', secret);
    return fetch(input, { ...init, headers });
  };
}
