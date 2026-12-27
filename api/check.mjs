// The hosted check: GET /api/check?url=https://shop.example/ answers the report as HTML, or as JSON with
// &format=json. It runs the same checks as the command, through a fetch that refuses private networks, and never
// calls the site's tools.

import { diagnose } from '../src/doctor.mjs';
import { toHtml } from '../src/report.mjs';
import { createSafeFetch } from '../src/safeFetch.mjs';

export default async function handler(request, response) {
  const target = new URL(request.url, 'https://local').searchParams.get('url') ?? '';
  let url;
  try {
    url = new URL(target.includes('://') ? target : `https://${target}`);
  } catch {
    response.status(400).send('Give the address of the page that shows the chat, such as https://shop.example/');
    return;
  }
  const report = await diagnose(url.href, { fetch: createSafeFetch() });
  response.setHeader('cache-control', 'no-store');
  if (new URL(request.url, 'https://local').searchParams.get('format') === 'json') {
    response.status(200).json(report);
  } else {
    response.status(200).setHeader('content-type', 'text/html; charset=utf-8').send(toHtml(report));
  }
}
