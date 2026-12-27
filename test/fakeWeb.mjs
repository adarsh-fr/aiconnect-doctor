// An in-memory web for the tests: a fetch that answers from handlers keyed by URL, and an MCP server handler.

export function fakeWeb(routes) {
  return async (input, init = {}) => {
    const url = new URL(input instanceof URL ? input.href : input);
    const key = `${init.method ?? 'GET'} ${url.origin}${url.pathname}`;
    const handler = routes[key] ?? routes[`* ${url.origin}${url.pathname}`];
    if (!handler) {
      return new Response('Not found', { status: 404 });
    }
    return handler({ url, init, body: init.body ? JSON.parse(init.body) : undefined });
  };
}

export const html = (text) => () => new Response(text, { headers: { 'content-type': 'text/html' } });
export const plain = (text) => () => new Response(text, { headers: { 'content-type': 'text/plain' } });

const SHOP_TOOL = {
  name: 'find_shops',
  description: 'Finds the shops of the town by name, with their address and website.',
  inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Part of the name', maxLength: 80 } }, required: ['name'] },
  annotations: { readOnlyHint: true },
};

// An MCP server of the Streamable HTTP transport. `result` is what find_shops returns; `cors` the page origin it
// allows, if any; `sse` answers as a stream of events; `session` gives a session id.
export function mcpServer({ tools = [SHOP_TOOL], result = [{ name: 'Lena', website: 'https://lena.example' }],
  cors, exposeSession = true, sse = false, session } = {}) {
  const corsHeaders = cors ? {
    'access-control-allow-origin': cors,
    'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-session-id',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
    ...(exposeSession ? { 'access-control-expose-headers': 'mcp-session-id' } : {}),
  } : {};
  return ({ init, body }) => {
    if (init.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (body.id === undefined) {
      return new Response(null, { status: 202, headers: corsHeaders });
    }
    const results = {
      initialize: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'town', version: '1' } },
      'tools/list': { tools },
      'tools/call': { content: [{ type: 'text', text: typeof result === 'string' ? result : JSON.stringify(result) }] },
    };
    const message = { jsonrpc: '2.0', id: body.id, result: results[body.method] };
    const headers = { ...corsHeaders, ...(session ? { 'mcp-session-id': session } : {}) };
    if (sse) {
      return new Response(`event: message\ndata: ${JSON.stringify(message)}\n\n`, {
        headers: { ...headers, 'content-type': 'text/event-stream' },
      });
    }
    return new Response(JSON.stringify(message), { headers: { ...headers, 'content-type': 'application/json' } });
  };
}

export const KEY = 'tpk_Test1234567890abcdEF';
export const chatPage = ({ key = KEY, mcp = '/api/mcp', version = '0.1' } = {}) => `<!doctype html><html><head>
<script src="https://cdn.jsdelivr.net/npm/@tensorpass/aiconnect-elements${version ? `@${version}` : ''}/dist/aiconnect-elements.js"
  ${key ? `data-site-key="${key}"` : ''} defer></script></head><body>
<aiconnect-chat variant="popup" ${mcp ? `mcp="${mcp}"` : ''} system="You answer about the shops."></aiconnect-chat></body></html>`;
