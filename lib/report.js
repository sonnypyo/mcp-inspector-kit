export function formatReport(report, format = 'text') {
  if (format === 'json') return JSON.stringify(report, null, 2);
  if (!['markdown', 'text'].includes(format)) throw new Error('Unsupported report format.');
  const md = format === 'markdown';
  const { pass, fail, error } = report.counts;
  const lines = [
    (md ? '## ' : '') +
      'MCP Inspector Kit · ' +
      pass +
      ' passed · ' +
      fail +
      ' failed · ' +
      error +
      ' errors',
  ];
  if (md) lines.push('', '| Case | Status | Details |', '| --- | --- | --- |');
  for (const item of report.cases) {
    const failed = item.checks.flatMap((check, i) =>
      check.pass ? [] : [i === 0 ? 'isError' : '#' + i + ' ' + check.operator],
    );
    const detail =
      item.reason ?? (failed.length ? 'Mismatch ' + failed.join(', ') : item.checks.length + ' checks');
    lines.push(
      md
        ? '| `' + item.id + '` | ' + item.status + ' | ' + detail + ' |'
        : item.status.toUpperCase().padEnd(6) + ' ' + item.id + ' · ' + detail,
    );
  }
  return lines.join('\n');
}
