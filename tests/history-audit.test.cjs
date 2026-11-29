const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const docs = path.join(__dirname, '..', 'docs');
const { records, statusDefinitions } = JSON.parse(fs.readFileSync(path.join(docs, 'history-sources.json'), 'utf8'));
const handoff = fs.readFileSync(path.join(docs, 'history-audit-handoff.md'), 'utf8');

test('history audit handoff renders each status on its own row and matches the index', () => {
  const counts = Object.fromEntries(Object.keys(statusDefinitions).map(status => [status, 0]));
  for (const record of Object.values(records)) {
    assert.ok(Object.hasOwn(counts, record.status), `Unknown status: ${record.status}`);
    counts[record.status]++;
  }
  assert.doesNotMatch(handoff, /\\n/);
  const rows = [...handoff.matchAll(/^\| (verified|corrected|uncertain|revision_required|pending) \| (\d+) \|[^\n]*\|$/gm)];
  assert.equal(rows.length, Object.keys(counts).length);
  assert.equal(new Set(rows.map(row => row[1])).size, rows.length);
  for (const [, status, count] of rows) assert.equal(Number(count), counts[status], status);
  if (counts.pending === 0) assert.doesNotMatch(handoff, /\*\*其余 pending\*\*/);
});

test('verified historical records have accessible direct evidence', () => {
  for (const [id, record] of Object.entries(records)) {
    if (record.status !== 'verified') continue;
    assert.ok(record.sources.some(source => source.accessStatus === 'accessible' && source.evidenceStatus === 'direct'), id);
  }
});

test('history evidence records track every current HISTORY_MORE id and year', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'data.js'), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(source + '\n;this.__historyMore = HISTORY_MORE;', context);
  const entries = Object.values(context.__historyMore).flat();
  assert.equal(entries.length, Object.keys(records).length);
  for (const entry of entries) {
    assert.ok(Object.hasOwn(records, entry.id), entry.id);
    assert.equal(records[entry.id].year, entry.year, entry.id);
  }
});

test('the July 8 and July 13 evidence notes no longer retain superseded gaps', () => {
  const cases = [
    ['history:07-08:2', /does not directly establish New York or first-issue date|further source needed/i],
    ['history:07-13:2', /does not explicitly state stabbing|seek source for method/i],
  ];
  for (const [id, staleGap] of cases) {
    const record = records[id];
    assert.ok(record, id);
    if (record.status === 'verified') assert.doesNotMatch(record.notes || '', staleGap, id);
  }
});
