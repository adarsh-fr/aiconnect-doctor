# The state of live AI Connect sites, 27 December 2026

Checked by aiconnect-doctor (hosted on Vercel) on 27 Dec 2026, 18:55 to 19:11 UTC, against every candidate site with a live
homepage listed on a GitHub repo that names AI Connect (live-aiconnect-sites.tsv), plus tensorpass.app as the reference.
The per-site results are kept out of this repo, since the sites belong to other developers.

## Headline

**45 of the 77 live sites that load AI Connect ship without a site key (58%).** Without it, visitors get no free
answers, the connect window offers no Sign in with TensorPass, and TensorPass's connector cannot reach the site's
tools (TensorPass docs, Quickstart / Site key). 11 of those 45 built a working MCP server that the connector therefore
never reaches.

In 6 of the 8 no-key repos I read, the code passes the key from a build variable
(`NEXT_PUBLIC_TENSORPASS_SITE_KEY`, `VITE_TENSORPASS_SITE_KEY`, `PUBLIC_TENSORPASS_SITE_KEY`). The deployed bundle holds
no key, so the variable was never set on the host: the build shipped `undefined`. The README and the `site-key` command
both say to set it on the host; the only runtime signal is a console warning (since 0.1.25).

## Counts (candidate sites, tensorpass.app left out)

| Result | Sites |
|---|---|
| Surveyed | 100 |
| Page down or refused the checker (404, 500, 403) | 3 |
| No AI Connect found on the page checked | 20 |
| **Load AI Connect** | **77** |
| No site key in the page or its scripts | 45 (58%) |
| Key on a shared host (vercel.app, github.io, netlify.app, workers.dev): works, never listed in Explore | 21 |
| Key, own domain, but the domain does not state it (stuck at Waiting for the domain) | 3 |
| Key and domain fine, no MCP server | 4 |
| Key and domain fine, MCP path only in the element attribute | 1 |
| Everything passes (key, domain or shared host, MCP announced, home script holds the path, tools listed) | 3 |

Other findings across the 77:
- 4 Web Components sites write the MCP path only in the `mcp` attribute, so no home page script holds it, the case the
  drafted README issue asks about.
- 2 sites ship a placeholder key (`tpk_REPLACE_ME`, `tpk_replace_me`) beside or instead of the real one.
- 1 site's chat reads tensorpass.app/mcp from github.io: the browser call fails on CORS and the address is never announced.
- 2 sites answer 200 at /.well-known/tensorpass-site.txt with no key line in it.
- Tool design: 12 MCP servers list tools whose arguments have no description or no maxLength (up to 21 findings on one site).

## What the survey taught the checker (fixed before these counts)
- A key that ends in `-` was cut short by a `\b` in the key pattern, which flagged a correct site. Fixed, test added.
- Sites on shared hosts were told their domain line was missing. TensorPass's docs say Explore leaves out shared hosts
  since 25 Dec 2026, so the checker now says that instead (issue #1737 asks for the same line in the READMEs).

## Limits
- "No AI Connect found" can include sites that load the chat only after a click from a script the checker did not reach;
  those 20 are left out of every percentage above.
- "No site key" means no key in the HTML or the first 40 same-origin scripts. A site that fetches its key at runtime
  would be miscounted; none of the 8 repos read does that.
- These are candidate demo sites, not paying customers.
