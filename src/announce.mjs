// The MCP address a page announces to TensorPass, by the rule of @tensorpass/aiconnect's mcpAnnouncement.ts
// (Apache-2.0): https, the page's own host (a subdomain is another host), no query or fragment, 300 characters at
// most. TensorPass's connector for Claude and ChatGPT reaches only an announced address, and Explore lists only it.

const MAX_ADDRESS = 300;

export function announcement(server, page) {
  let url;
  let pageUrl;
  try {
    url = new URL(server, page);
    pageUrl = new URL(page);
  } catch {
    return { address: null, reasons: ['the address is not a URL'] };
  }
  const address = `${url.origin}${url.pathname}`;
  const reasons = [];
  if (url.protocol !== 'https:') {
    reasons.push(`it is served on ${url.protocol.replace(':', '')}, and only https is announced`);
  }
  if (url.hostname !== pageUrl.hostname) {
    reasons.push(`it is on ${url.hostname}, not on the page's own host ${pageUrl.hostname} (a subdomain counts as another host)`);
  }
  if (address.length > MAX_ADDRESS) {
    reasons.push(`it is ${address.length} characters long, over ${MAX_ADDRESS}`);
  }
  if (url.search || url.hash) {
    reasons.push('its query or fragment is dropped from the announcement, so a token there never reaches TensorPass');
  }
  const announced = url.protocol === 'https:' && url.hostname === pageUrl.hostname && address.length <= MAX_ADDRESS;
  return { address: announced ? address : null, resolved: url.href, reasons };
}
