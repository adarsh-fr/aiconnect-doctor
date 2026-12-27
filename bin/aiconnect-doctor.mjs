#!/usr/bin/env node
// aiconnect-doctor <page-url> [--call] [--json] [--html report.html]
// Checks the page that shows the chat. --call also calls the tools that declare readOnlyHint, with their smallest
// valid arguments, to check what the answers can repeat. The exit code is 1 when a problem blocks visitors or
// TensorPass, so the check can run in a deploy pipeline (action.yml runs it on each deployment).

import { writeFile } from 'node:fs/promises';
import { diagnose } from '../src/doctor.mjs';
import { toHtml, toText } from '../src/report.mjs';
import { withVercelBypass } from '../src/bypass.mjs';

const args = process.argv.slice(2);
const url = args.find((arg) => !arg.startsWith('--') && args[args.indexOf(arg) - 1] !== '--html');
if (!url) {
  console.error('Usage: aiconnect-doctor <page-url> [--call] [--json] [--html report.html]');
  process.exit(2);
}
// VERCEL_AUTOMATION_BYPASS_SECRET lets the check read a protected Vercel preview, on the page's own origin only.
const fetch = withVercelBypass(globalThis.fetch, url, process.env.VERCEL_AUTOMATION_BYPASS_SECRET);
const report = await diagnose(url, { call: args.includes('--call'), fetch });
const htmlAt = args.indexOf('--html');
if (htmlAt >= 0 && args[htmlAt + 1]) {
  await writeFile(args[htmlAt + 1], toHtml(report));
}
console.log(args.includes('--json') ? JSON.stringify(report, null, 2) : toText(report));
process.exit(report.findings.some((item) => item.level === 'block') ? 1 : 0);
