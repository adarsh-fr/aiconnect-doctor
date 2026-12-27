// Reviews a site's tools the way the model and the chat's guards meet them. The design rules follow the
// aiconnect-mcp-tools skill's mcp-check.mjs (@tensorpass/aiconnect, Apache-2.0); the result checks follow the
// answer guard of @tensorpass/aiconnect, which holds back an answer that repeats an address the tools did not
// give whole.

const TOOL_NAME = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;
const URL_LIKE = /(?:url|uri|link|href|endpoint|webhook|callback)s?$/i;
export const MAX_RESULT_BYTES = 20_000;

function propertyFindings(tool) {
  const schema = tool.inputSchema ?? {};
  return Object.entries(schema.properties ?? {}).flatMap(([key, property]) => {
    const label = `${tool.name}.${key}`;
    const findings = [];
    if (!property.description) {
      findings.push(`${label} has no description, and the model reads only names, descriptions and schemas`);
    }
    if (property.type === 'string' && !property.enum && !Number.isFinite(property.maxLength)) {
      findings.push(`${label} has no maxLength`);
    }
    if (property.type === 'array' && !Number.isFinite(property.maxItems)) {
      findings.push(`${label} has no maxItems`);
    }
    if ((property.type === 'integer' || property.type === 'number') && !Number.isFinite(property.maximum)) {
      findings.push(`${label} has no maximum`);
    }
    if (URL_LIKE.test(key) || property.format === 'uri') {
      findings.push(`${label} takes an address, and a tool that fetches what the model names can send data anywhere`);
    }
    return findings;
  });
}

export function reviewTool(tool) {
  const findings = [];
  if (!TOOL_NAME.test(tool.name ?? '')) {
    findings.push(`${tool.name}: name it a verb and a noun in snake case, such as search_products`);
  }
  if ((tool.description ?? '').length < 40) {
    findings.push(`${tool.name}: the description says too little for a model to choose the tool`);
  }
  if (tool.annotations?.readOnlyHint === undefined) {
    findings.push(`${tool.name}: set annotations.readOnlyHint, true for a tool that only reads`);
  }
  return [...findings, ...propertyFindings(tool)];
}

// The smallest valid arguments: every required field with its first allowed value or a plain sample.
export function smallestArguments(tool) {
  const schema = tool.inputSchema ?? {};
  const args = {};
  for (const key of schema.required ?? []) {
    const property = schema.properties?.[key] ?? {};
    if (property.enum) {
      args[key] = property.enum[0];
    } else if (property.default !== undefined) {
      args[key] = property.default;
    } else if (property.type === 'integer' || property.type === 'number') {
      args[key] = Number.isFinite(property.minimum) ? property.minimum : 1;
    } else if (property.type === 'boolean') {
      args[key] = false;
    } else if (property.type === 'array') {
      args[key] = [];
    } else if (property.type === 'object') {
      args[key] = {};
    } else {
      args[key] = 'a';
    }
  }
  return args;
}

function stringsIn(value) {
  if (typeof value === 'string') {
    return [value];
  }
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(stringsIn) : [];
}

const WEB_ADDRESS = /^(?:https?:\/\/|www\.)[^\s.]+\.\S+$/i;
const MAIL_LINK = /^mailto:[^\s@?,]+@[^\s@?,]+$/i;

// The fields of a JSON result that are one address the answer guard will not let an answer repeat, each with the
// spelling it takes: `www.shop.example` is no address to the guard, `https://www.shop.example` is.
export function heldAddresses(text) {
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    return [];
  }
  return [...new Set(stringsIn(result))].flatMap((field) => {
    if (/^https?:\/\/\S+$/.test(field)) {
      return [];
    }
    const address = field.trim();
    if (WEB_ADDRESS.test(address)) {
      const write = /^www\./i.test(address) ? `https://${address}` : address.replace(/^https?/i, (s) => s.toLowerCase());
      return [{ field, write }];
    }
    return MAIL_LINK.test(address) ? [{ field, write: address.slice('mailto:'.length) }] : [];
  });
}

// Whole numbers too long for JavaScript to hold exactly, which the model then reads rounded, as ids often are.
export function longNumbers(text) {
  const found = [];
  for (const match of text.matchAll(/(?<![\w."])-?\d{16,}(?![\w."])/g)) {
    if (!Number.isSafeInteger(Number(match[0]))) {
      found.push(match[0]);
    }
  }
  return [...new Set(found)];
}
