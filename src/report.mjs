// The report of one run, as text for a terminal and as one HTML page to send a site owner.

const LABEL = { block: 'BLOCKS', warn: 'FIX', ok: 'OK' };

export function summary(findings) {
  const blocks = findings.filter((item) => item.level === 'block').length;
  const warns = findings.filter((item) => item.level === 'warn').length;
  if (blocks) {
    const stop = `${blocks} problem${blocks > 1 ? 's' : ''} stop${blocks > 1 ? '' : 's'} visitors or TensorPass`;
    return warns ? `${stop}, and ${warns} more to fix` : stop;
  }
  return warns ? `Works, with ${warns} thing${warns > 1 ? 's' : ''} to fix` : 'Ready: every check passes';
}

export function toText({ url, findings }) {
  const lines = [`AI Connect check of ${url}`, summary(findings), ''];
  for (const item of findings) {
    lines.push(`${LABEL[item.level].padEnd(6)} ${item.area.padEnd(9)} ${item.title}`);
    for (const detail of item.detail ? item.detail.split('\n') : []) {
      lines.push(`${' '.repeat(17)}${detail}`);
    }
    if (item.fix && item.level !== 'ok') {
      lines.push(`${' '.repeat(17)}Fix: ${item.fix}`);
    }
  }
  return lines.join('\n');
}

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function toHtml({ url, checkedAt, findings }) {
  const rows = findings.map((item) => `
    <li class="${item.level}">
      <span class="tag">${LABEL[item.level]}</span>
      <div><p class="area">${escape(item.area)}</p><h3>${escape(item.title)}</h3>
      ${item.detail ? `<p class="detail">${escape(item.detail).replace(/\n/g, '<br>')}</p>` : ''}
      ${item.fix && item.level !== 'ok' ? `<p class="fix"><b>Fix</b> ${escape(item.fix)}</p>` : ''}</div>
    </li>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI Connect check of ${escape(url)}</title>
<style>
:root{--paper:#f6f4ef;--ink:#1c1b19;--muted:#5d5a53;--rule:#d9d4c9;--block:#9b2c1f;--warn:#8a5a00;--ok:#2f6b3a}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 ui-sans-serif,system-ui,sans-serif}
main{max-width:860px;margin:0 auto;padding:56px 24px}
h1{font-size:28px;font-weight:600;letter-spacing:-.02em;margin:0 0 6px}h3{margin:0;font-size:17px;font-weight:600}
.meta{color:var(--muted);margin:0 0 32px;font-size:14px}.meta code{font:13px ui-monospace,monospace}
ul{list-style:none;margin:0;padding:0;border-top:1px solid var(--rule)}
li{display:grid;grid-template-columns:72px 1fr;gap:16px;padding:18px 0;border-bottom:1px solid var(--rule)}
.tag{font:600 12px ui-monospace,monospace;letter-spacing:.04em;padding-top:3px}
.block .tag{color:var(--block)}.warn .tag{color:var(--warn)}.ok .tag{color:var(--ok)}
.area{margin:0 0 2px;color:var(--muted);font-size:13px}.detail{margin:6px 0 0;color:var(--muted);font-size:14px;overflow-wrap:anywhere}
.fix{margin:8px 0 0;font-size:14px}.fix b{font-weight:600;margin-right:6px}
</style></head><body><main>
<h1>${escape(summary(findings))}</h1>
<p class="meta">AI Connect check of <code>${escape(url)}</code> on ${escape(checkedAt ?? '')}</p>
<ul>${rows}</ul></main></body></html>`;
}
