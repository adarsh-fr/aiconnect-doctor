import assert from 'node:assert/strict';
import test from 'node:test';
import { survey } from '../api/survey.mjs';
import { chatPage, fakeWeb, html, KEY, mcpServer, plain } from './fakeWeb.mjs';

test('a survey checks each page on its own and keeps going past a page that fails', async () => {
  const routes = {
    'GET https://a.example/': html(`${chatPage()}<script>const m='/api/mcp'</script>`),
    'GET https://a.example/.well-known/tensorpass-site.txt': plain(`tensorpass-key=${KEY}`),
    '* https://a.example/api/mcp': mcpServer(),
  };
  const failing = () => async () => { throw new Error('refused'); };
  const results = await survey(['https://a.example/', 'https://down.example/'], {
    makeFetch: () => fakeWeb(routes), resolveTxt: async () => [],
  });
  assert.equal(results.length, 2);
  assert.deepEqual(results[0].findings.filter((item) => item.level === 'block'), []);
  assert.equal(results[1].findings[0].title, 'The page answers HTTP 404');
  const capped = await survey(Array.from({ length: 12 }, (_, i) => `https://s${i}.example/`), { makeFetch: failing });
  assert.equal(capped.length, 8);
});
