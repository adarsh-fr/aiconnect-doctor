// Runs the check on up to 8 pages at once: GET /api/survey?urls=https://a.example/,https://b.example/ answers a JSON
// list with each page's findings. It reads only, through the same fetch as /api/check, and never calls a tool.

import { diagnose } from '../src/doctor.mjs';
import { createSafeFetch } from '../src/safeFetch.mjs';

const MAX_PAGES = 8;

export async function survey(urls, { makeFetch = createSafeFetch, resolveTxt } = {}) {
  return Promise.all(urls.slice(0, MAX_PAGES).map(async (url) => {
    try {
      const report = await diagnose(url, { fetch: makeFetch(), resolveTxt });
      return { input: url, ...report };
    } catch (error) {
      return { input: url, error: error.message, findings: [] };
    }
  }));
}

export default async function handler(request, response) {
  const urls = (new URL(request.url, 'https://local').searchParams.get('urls') ?? '')
    .split(',').map((item) => item.trim()).filter((item) => /^https:\/\//.test(item));
  if (!urls.length) {
    response.status(400).json({ error: 'Give urls=https://a.example/,https://b.example/ (8 at most).' });
    return;
  }
  response.setHeader('cache-control', 'no-store');
  response.status(200).json(await survey(urls));
}
