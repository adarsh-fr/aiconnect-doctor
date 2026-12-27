# aiconnect-doctor

**Checks a live site's [AI Connect](https://github.com/tensorpass/aiconnect) setup the way TensorPass, the visitor's browser and the model meet it, and says what to fix.**

A site can add the chat, see it answer on the developer's own machine, and still be broken for everyone else: the key is stated on `example.com` while the chat runs on `www.example.com`, so Explore shows *Waiting for the domain* forever; the MCP server sits on `api.example.com`, so it works in the browser but TensorPass's connector never reaches it; a tool returns `www.shop.example`, so the answer guard holds back every answer that repeats it. None of these shows an error to the site owner. Each one shows up later as a support question.

`aiconnect-doctor` reads the page, its scripts, the domain's key line and the MCP server, and reports each of these in one run.

**On 100 live AI Connect sites (27 Dec 2026):** of the 77 that load AI Connect, 45 ship without a site key, mostly because the key comes from a build variable that was never set on the host. They get no free answers, no Sign in with TensorPass and no connector. The method and the counts are in [`SURVEY.md`](SURVEY.md). Try it on your own site: https://aiconnect-doctor-adarsh-rai-s-projects.vercel.app

```bash
npx aiconnect-doctor https://www.shop.example/ --call --html report.html
```

```text
AI Connect check of https://www.lena-books.example/
3 problems stop visitors or TensorPass, and 4 more to fix

BLOCKS Domain    The key is stated on lena-books.example, not on www.lena-books.example where the chat runs
                 Fix: Publish tensorpass-key=tpk_... on www.lena-books.example too, in the file or the TXT record.
BLOCKS MCP       Browsers on the site cannot read the MCP server's answers
                 the server gives a session but does not expose mcp-session-id, so the browser cannot read it back
BLOCKS Answers   Every answer that repeats "www.lena-books.example/piranesi" is held back
                 Fix: Return https://www.lena-books.example/piranesi.
FIX    MCP       TensorPass's connector and Explore will not reach this MCP server
                 ... it is on api.lena-books.example, not on the page's own host (a subdomain counts as another host).
```

The whole sample is in [`examples/sample-report.txt`](examples/sample-report.txt) and, as the page a site owner receives, in [`examples/sample-report.html`](examples/sample-report.html).

## What it checks

| Area | Check | Why it matters |
| --- | --- | --- |
| SDK | The page, or a script it loads, carries AI Connect, and the CDN script is pinned to a version. | An unpinned script changes under the site at each release. |
| Site key | The page carries one `tpk_` key, on https. | Without it there are no free answers, no TensorPass sign-in, no Explore listing and no connector. |
| Domain | `/.well-known/tensorpass-site.txt` or the TXT record `_tensorpass.<host>` states the same key, on the host the chat runs on. Names the `www`/apex slip and a stale key. | Explore lists the site only once its domain states the key. |
| MCP | The address the chat reads is announced: https, the page's own host, no token in the query. A script of the home page holds its path. | TensorPass's connector for Claude and ChatGPT reaches only an announced address. |
| MCP | A cross-origin server answers the preflight for the page's origin, allows the transport's headers and exposes `mcp-session-id`. It answers `initialize` and `tools/list`, in JSON or as a stream of events. | Otherwise every question fails in the visitor's browser, with nothing on the server's side. |
| Tools | Names, descriptions and schemas follow the rules of the `aiconnect-mcp-tools` skill. | The model picks and fills tools from these alone. |
| Answers | With `--call`, the read-only tools are called with their smallest valid arguments, and the results are checked for addresses the answer guard holds back, ids JavaScript rounds and results over 20 KB. | A held-back answer gives the site owner no reason ([#1747](https://github.com/tensorpass/aiconnect/issues/1747)). |

It only reads. It calls a tool only with `--call`, and only one whose `annotations.readOnlyHint` is `true`.

## Use it

- **On a deploy:** the exit code is 1 when something blocks visitors or TensorPass, so `npx aiconnect-doctor https://staging.shop.example/` can gate a release.
- **As a JSON report:** `--json`, for an agency that checks every client site.
- **Hosted:** at https://aiconnect-doctor-adarsh-rai-s-projects.vercel.app, for anyone who types an address. `api/check.mjs` is the serverless route (`/api/check?url=...`, with `&format=json` for JSON), and `api/survey.mjs` checks up to 8 sites in one call. Its fetch takes https on port 443 only and refuses any host that resolves to a private, loopback or link-local network, so it cannot be turned on the host's own network.

No dependencies. Node.js 20 or later.

## Catch it on every deploy

`action.yml` runs the check on each successful deployment and turns the deploy check red when the page ships without
its key, or anything else blocks visitors. Copy [`examples/deploy-check.yml`](examples/deploy-check.yml) to
`.github/workflows/`. For a protected Vercel preview, give it Vercel's Protection Bypass for Automation secret: the
check sends it to the page's own origin only.

## Tests

```bash
npm test
```

23 tests run each check on an in-memory web: a site set up as the README says, a missing key, a key stated on the wrong host or a stale key, a key that ends in a dash, a key in a TXT record, a site on a shared host such as vercel.app, an MCP server on a subdomain, missing CORS, a session the browser cannot read, a tool result that the guard holds back, a bundled React page, redirects, and the hosted fetch's network guard.

## Licence

Apache License 2.0. See `NOTICE` for the parts that follow AI Connect's own code.
