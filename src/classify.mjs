// Sorts one site's report into the one result that matters most for TensorPass, in the order a site owner meets
// them: the page answers, it loads AI Connect, it carries the key, the domain states it, its MCP server is reached.

export const RESULTS = [
  { id: 'down', label: 'Page down or refused the check' },
  { id: 'no_sdk', label: 'No AI Connect found on the page' },
  { id: 'no_key', label: 'Ships without its site key' },
  { id: 'domain', label: 'Key on its own domain, but the domain does not state it' },
  { id: 'shared', label: 'Key and MCP tools work, on a shared host Explore never lists' },
  { id: 'no_mcp', label: 'Key in place, but the chat reads no MCP server' },
  { id: 'ready', label: 'Key and MCP tools work, on its own domain' },
];

export function classify(report) {
  const has = (level, test) => report.findings.some((item) => item.level === level && test(item));
  if (report.error || has('block', (item) => item.area === 'Page')) return 'down';
  if (has('block', (item) => item.area === 'SDK')) return 'no_sdk';
  if (has('block', (item) => item.title === 'No site key on the page')) return 'no_key';
  if (has('block', (item) => item.area === 'Domain')) return 'domain';
  const tools = has('ok', (item) => item.area === 'Tools' && item.title.startsWith('The MCP server lists'));
  if (!tools) return 'no_mcp';
  if (has('warn', (item) => item.area === 'Domain' && item.title.startsWith('Explore never lists'))) return 'shared';
  return 'ready';
}

// The counts the board shows: the sites that load AI Connect are the base for every share.
export function tally(reports) {
  const counts = Object.fromEntries(RESULTS.map((result) => [result.id, 0]));
  for (const report of reports) counts[classify(report)] += 1;
  const loads = reports.length - counts.down - counts.no_sdk;
  return { checked: reports.length, loads, counts };
}
