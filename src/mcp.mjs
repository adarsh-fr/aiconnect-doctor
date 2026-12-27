// A small client of the MCP Streamable HTTP transport, enough to meet a server the way the chat's tool source does:
// initialize, list the tools and, when asked, call the read-only ones. It reads a JSON answer and an answer sent as
// a stream of server-sent events alike, and keeps the session the server gives.

const PROTOCOL = '2025-06-18';

function parseAnswer(contentType, body, id) {
  if ((contentType ?? '').includes('text/event-stream')) {
    const messages = body.split(/\r?\n\r?\n/).map((event) => event.split(/\r?\n/)
      .filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n'))
      .filter(Boolean).map((data) => { try { return JSON.parse(data); } catch { return null; } });
    return messages.find((message) => message && message.id === id) ?? null;
  }
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

export function createMcpClient(url, { fetch = globalThis.fetch, origin, timeoutMs = 15_000 } = {}) {
  let session;
  let nextId = 1;
  async function post(message) {
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': PROTOCOL,
      ...(origin ? { origin } : {}),
      ...(session ? { 'mcp-session-id': session } : {}),
    };
    const started = Date.now();
    let response = await fetch(url, {
      method: 'POST', headers, body: JSON.stringify(message), signal: AbortSignal.timeout(timeoutMs),
    });
    // A browser follows a 307 or 308 with the same POST, as a server that adds or drops a final slash sends.
    const location = response.headers.get('location');
    if ((response.status === 307 || response.status === 308) && location) {
      url = new URL(location, url).href;
      response = await fetch(url, {
        method: 'POST', headers, body: JSON.stringify(message), signal: AbortSignal.timeout(timeoutMs),
      });
    }
    session = response.headers.get('mcp-session-id') ?? session;
    const body = await response.text();
    return { response, body, ms: Date.now() - started };
  }
  async function request(method, params = {}) {
    const id = nextId++;
    const { response, body, ms } = await post({ jsonrpc: '2.0', id, method, params });
    const answer = parseAnswer(response.headers.get('content-type'), body, id);
    return { status: response.status, answer, ms, bytes: body.length, headers: response.headers };
  }
  return {
    request,
    notify: (method, params = {}) => post({ jsonrpc: '2.0', method, params }),
    get session() { return session; },
    get url() { return url; },
    async initialize() {
      const result = await request('initialize', {
        protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'aiconnect-doctor', version: '0.1.0' },
      });
      if (result.answer?.result) {
        await this.notify('notifications/initialized');
      }
      return result;
    },
  };
}

// The text a tool result reaches the model as: its text blocks joined, or its JSON when it holds anything else.
export function resultText(result) {
  const content = result?.content ?? [];
  if (content.length && content.every((block) => block.type === 'text')) {
    return content.map((block) => block.text).join('\n');
  }
  return JSON.stringify(result?.structuredContent ?? result ?? null);
}
