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

export default async function handler(request, response) {
  const started = Date.now();
  const reports = await checkAll(BOARD_SITES);
  response.setHeader('cache-control', 'public, s-maxage=1800, stale-while-revalidate=86400');
  response.status(200).json({
    checkedAt: new Date().toISOString(),
    seconds: Math.round((Date.now() - started) / 1000),
    results: RESULTS,
    ...tally(reports),
  });
}
