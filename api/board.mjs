// The live board's data: GET /api/board re-checks every site in BOARD_SITES, 20 at a time, and answers the counts
// alone, never a site by name. The CDN keeps the answer for 30 minutes, so a visit costs no new round of checks.

import { BOARD_SITES } from '../src/boardSites.mjs';
import { RESULTS, tally } from '../src/classify.mjs';
import { diagnose } from '../src/doctor.mjs';
import { createSafeFetch } from '../src/safeFetch.mjs';

const AT_ONCE = 20;

export async function checkAll(sites, { makeFetch = createSafeFetch, resolveTxt } = {}) {
  const reports = new Array(sites.length);
  let next = 0;
  async function worker() {
    while (next < sites.length) {
      const index = next++;
      try {
        reports[index] = await diagnose(sites[index], { fetch: makeFetch(), resolveTxt });
      } catch (error) {
        reports[index] = { url: sites[index], error: error.message, findings: [] };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, sites.length) }, worker));
  return reports;
}

// One round of checks at most every 30 minutes on each running instance, shared by the visits that arrive while it
// runs, so the board never sends the sites more than that, whatever the CDN does.
const FRESH_MS = 30 * 60 * 1000;
let last = null;
let running = null;

async function freshBoard() {
  if (last && Date.now() - last.at < FRESH_MS) return last.body;
  running ??= (async () => {
    const started = Date.now();
    const reports = await checkAll(BOARD_SITES);
    const body = {
      checkedAt: new Date().toISOString(),
      seconds: Math.round((Date.now() - started) / 1000),
      results: RESULTS,
      ...tally(reports),
    };
    last = { at: Date.now(), body };
    return body;
  })().finally(() => { running = null; });
  return running;
}

export default async function handler(request, response) {
  const body = await freshBoard();
  response.setHeader('cache-control', 'public, max-age=60, s-maxage=1800, stale-while-revalidate=86400');
  response.setHeader('vercel-cdn-cache-control', 'max-age=1800');
  response.status(200).json(body);
}
