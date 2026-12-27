// Writes examples/sample-report.{txt,html}: the check of a made-up shop with the slips seen in real setups, run on
// the in-memory web the tests use.
import { writeFile } from 'node:fs/promises';
import { diagnose } from '../src/doctor.mjs';
import { toHtml, toText } from '../src/report.mjs';
import { chatPage, fakeWeb, html, KEY, mcpServer, plain } from '../test/fakeWeb.mjs';

const routes = {
  'GET https://www.lena-books.example/': html(chatPage({ mcp: 'https://api.lena-books.example/mcp', version: '' })),
  'GET https://lena-books.example/.well-known/tensorpass-site.txt': plain(`tensorpass-key=${KEY}`),
  '* https://api.lena-books.example/mcp': mcpServer({
    cors: 'https://www.lena-books.example', exposeSession: false, session: 's1',
    tools: [{ name: 'searchBooks', description: 'Search books.', inputSchema: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] }, annotations: { readOnlyHint: true } }],
    result: '[{"title":"Piranesi","price":"17.99","shop":"www.lena-books.example/piranesi","id":9007199254740993123}]',
  }),
};
const report = await diagnose('https://www.lena-books.example/', {
  fetch: fakeWeb(routes), resolveTxt: async () => { throw new Error('none'); }, call: true,
});
await writeFile(new URL('../examples/sample-report.txt', import.meta.url), `${toText(report)}\n`);
await writeFile(new URL('../examples/sample-report.html', import.meta.url), toHtml(report));
console.log(toText(report));
