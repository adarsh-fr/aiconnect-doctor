// Whether a browser on the page's origin may call the MCP server on another origin. The chat's tool source calls the
// server from the page, so a server on another origin answers the preflight for the page's origin, allows the
// headers the transport sends and exposes its session header, or every question fails in the visitor's browser.

export const REQUEST_HEADERS = ['content-type', 'accept', 'mcp-protocol-version', 'mcp-session-id'];

const list = (value) => (value ?? '').toLowerCase().split(',').map((item) => item.trim()).filter(Boolean);

export async function checkCors(url, pageOrigin, { fetch = globalThis.fetch } = {}) {
  if (new URL(url).origin === pageOrigin) {
    return { needed: false, problems: [] };
  }
  const problems = [];
  let response;
  try {
    response = await fetch(url, {
      method: 'OPTIONS',
      headers: {
        origin: pageOrigin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': REQUEST_HEADERS.join(','),
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    return { needed: true, problems: [`the preflight request failed: ${error.message}`] };
  }
  const allowOrigin = response.headers.get('access-control-allow-origin');
  if (!allowOrigin) {
    problems.push(`the preflight answer (status ${response.status}) has no Access-Control-Allow-Origin`);
  } else if (allowOrigin !== '*' && allowOrigin !== pageOrigin) {
    problems.push(`Access-Control-Allow-Origin is ${allowOrigin}, not ${pageOrigin}`);
  }
  const allowed = list(response.headers.get('access-control-allow-headers'));
  const missing = REQUEST_HEADERS.filter((header) => !allowed.includes(header) && !allowed.includes('*'));
  if (allowOrigin && missing.length) {
    problems.push(`Access-Control-Allow-Headers leaves out ${missing.join(', ')}`);
  }
  const methods = list(response.headers.get('access-control-allow-methods'));
  if (allowOrigin && methods.length && !methods.includes('post') && !methods.includes('*')) {
    problems.push('Access-Control-Allow-Methods leaves out POST');
  }
  return { needed: true, problems };
}

// A POST answer must carry the CORS headers too, and expose the session header the browser has to read back.
export function postCorsProblems(headers, pageOrigin, hasSession) {
  const problems = [];
  const allowOrigin = headers.get('access-control-allow-origin');
  if (allowOrigin !== '*' && allowOrigin !== pageOrigin) {
    problems.push(`the POST answer's Access-Control-Allow-Origin is ${allowOrigin ?? 'missing'}`);
  }
  if (hasSession && !list(headers.get('access-control-expose-headers')).includes('mcp-session-id')) {
    problems.push('the server gives a session but does not expose mcp-session-id, so the browser cannot read it back');
  }
  return problems;
}
