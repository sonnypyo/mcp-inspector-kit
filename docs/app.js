import { replay, SuiteError } from './contract.js';
import { suite, responses } from './example.js';

const $ = (selector) => document.querySelector(selector);
const code = $('#code');
let current = 'responses';
let files;
let report;

function node(tag, text, cls = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function status(state, title, detail = '') {
  $('.verdict').dataset.state = state;
  $('#score').textContent = title;
  $('#count').textContent = detail;
  $('#report').disabled = !report;
  $('#results').replaceChildren();
}

function draw(item, test) {
  const row = node('div', '', 'case');
  const title = node('div', '', 'case-head');
  title.append(
    node('strong', item.id),
    node('small', test.tool),
    node('b', item.status.toUpperCase(), item.status === 'pass' ? '' : 'bad'),
  );
  row.append(title);
  if (item.reason) row.append(node('div', item.reason, 'check bad'));
  item.checks.forEach(({ operator, pass }, i) => {
    const check = test.expect.checks[i - 1];
    const line = node('div', '', pass ? 'check' : 'check bad');
    const description =
      i === 0 ? 'isError = ' + test.expect.isError : (check.path || '(root)') + ' · ' + operator;
    line.append(node('i', pass ? '✓' : '✕'), node('span', description));
    row.append(line);
  });
  return row;
}

function read(file, limit) {
  if (new Blob([files[file]]).size > limit)
    throw new SuiteError(file + '.json exceeds the size limit of ' + limit / 1024 + ' KiB.');
  try {
    return JSON.parse(files[file].replace(/^\uFEFF/, ''));
  } catch {
    throw new SuiteError(
      'Check the JSON in ' + file + '.json. Use double quotes and remove trailing commas.',
    );
  }
}

function run() {
  report = null;
  try {
    const plan = read('suite', 256 * 1024);
    report = replay(plan, read('responses', 4 * 1024 * 1024));
    const total = report.cases.flatMap((item) => item.checks);
    const passed = total.filter((check) => check.pass).length;
    status(
      report.ok ? 'pass' : 'fail',
      report.counts.pass + ' / ' + report.cases.length + ' cases passed',
      report.counts.error
        ? report.counts.error + ' execution errors'
        : passed + ' / ' + total.length + ' checks',
    );
    report.cases.forEach((item, index) => $('#results').append(draw(item, plan.cases[index])));
  } catch (error) {
    report = null;
    status('fail', 'Cannot run checks');
    $('#results').append(
      node(
        'p',
        error instanceof SuiteError ? error.message : 'Check the JSON and try again.',
        'problem',
      ),
    );
  }
}

function highlight(group, key) {
  document.querySelectorAll('[data-' + group + ']').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset[group] === key));
  });
}

function lines() {
  const count = Math.min(code.value.split('\n', 10001).length, 10000);
  $('#lines').textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
  $('#lines').scrollTop = code.scrollTop;
}

function switchTo(file) {
  current = file;
  highlight('file', file);
  code.value = files[file];
  code.scrollTop = 0;
  code.scrollLeft = 0;
  lines();
}

function example(mode) {
  const data = structuredClone(responses);
  if (mode === 'missing') delete data.shortlist.structuredContent.exact;
  if (mode === 'error') data.duplicate.isError = false;
  files = { suite: JSON.stringify(suite, null, 2), responses: JSON.stringify(data, null, 2) };
  highlight('mode', mode);
  switchTo('responses');
  run();
}

function save(name, data) {
  const link = document.createElement('a');
  link.download = name + '.json';
  link.href = URL.createObjectURL(new Blob([data + '\n'], { type: 'application/json' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

for (const button of document.querySelectorAll('[data-mode]'))
  button.onclick = () => example(button.dataset.mode);
for (const button of document.querySelectorAll('[data-file]'))
  button.onclick = () => switchTo(button.dataset.file);
code.oninput = () => {
  report = null;
  files[current] = code.value;
  lines();
  highlight('mode', '');
  status('pending', 'Edited · run again');
};
code.onscroll = () => {
  $('#lines').scrollTop = code.scrollTop;
};
code.onkeydown = (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    run();
  }
};
if (!/Mac|iPhone|iPad/.test(navigator.platform)) $('kbd').textContent = 'Ctrl ↵';
$('#save').onclick = () => save(current, files[current]);
$('#report').onclick = () => {
  if (report) save('mcp-report', JSON.stringify(report, null, 2));
};
$('#run').onclick = run;
example('ok');
