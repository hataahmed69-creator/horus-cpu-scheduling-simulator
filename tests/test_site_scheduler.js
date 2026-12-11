// Run with:  node tests/test_site_scheduler.js
// Hand-calculated cases for the static site's scheduler (same expectations as tests/test_scheduler.py).
const assert = require('assert');
const { schedule, validate, IDLE } = require('../site/scheduler.js');

const P = (...rows) => rows.map((r, order) => ({ pid: r[0], arrival: r[1], burst: r[2], priority: r[3] === undefined ? null : r[3], order }));
const segs = (res) => res.segments.map((s) => [s.pid, s.start, s.end]);
const col = (res, k) => res.rows.map((r) => r[k]);

function check(res, expected, ct, tat, wt, rt) {
  assert.deepStrictEqual(segs(res), expected);
  assert.deepStrictEqual(col(res, 'ct'), ct); assert.deepStrictEqual(col(res, 'tat'), tat);
  assert.deepStrictEqual(col(res, 'wt'), wt); assert.deepStrictEqual(col(res, 'rt'), rt);
}
const tests = {
  fcfs() {
    check(schedule(P(['P1', 2, 3], ['P2', 0, 2], ['P3', 10, 1]), 'FCFS'),
      [['P2', 0, 2], ['P1', 2, 5], [IDLE, 5, 10], ['P3', 10, 11]], [5, 2, 11], [3, 2, 1], [0, 0, 0], [0, 0, 0]);
  },
  sjf() {
    check(schedule(P(['P1', 0, 7], ['P2', 1, 3], ['P3', 2, 3], ['P4', 3, 1]), 'SJF'),
      [['P1', 0, 7], ['P4', 7, 8], ['P2', 8, 11], ['P3', 11, 14]], [7, 11, 14, 8], [7, 10, 12, 5], [0, 7, 9, 4], [0, 7, 9, 4]);
    check(schedule(P(['P1', 0, 4], ['P2', 2, 2], ['P3', 1, 2]), 'SJF'),
      [['P1', 0, 4], ['P3', 4, 6], ['P2', 6, 8]], [4, 8, 6], [4, 6, 5], [0, 4, 3], [0, 4, 3]);
  },
  srtf() {
    const r = schedule(P(['P1', 0, 8], ['P2', 1, 4], ['P3', 2, 2], ['P4', 3, 1]), 'SRTF');
    check(r, [['P1', 0, 1], ['P2', 1, 2], ['P3', 2, 4], ['P4', 4, 5], ['P2', 5, 8], ['P1', 8, 15]],
      [15, 8, 4, 5], [15, 7, 2, 2], [7, 3, 0, 1], [0, 0, 0, 1]);
    assert.strictEqual(r.sumWt, 11); assert.strictEqual(r.sumTat, 26);
    check(schedule(P(['P1', 0, 4], ['P2', 1, 3]), 'SRTF'), [['P1', 0, 4], ['P2', 4, 7]], [4, 7], [4, 6], [0, 3], [0, 3]); // tie keeps current
    check(schedule(P(['P1', 5, 2], ['P2', 0, 1]), 'SRTF'), [['P2', 0, 1], [IDLE, 1, 5], ['P1', 5, 7]], [7, 1], [2, 1], [0, 0], [0, 0]);
  },
  priority() {
    const set = P(['P1', 0, 4, 3], ['P2', 1, 2, 1], ['P3', 2, 1, 2], ['P4', 3, 3, 1]);
    check(schedule(set, 'PRIO_NP'), [['P1', 0, 4], ['P2', 4, 6], ['P4', 6, 9], ['P3', 9, 10]], [4, 6, 10, 9], [4, 5, 8, 6], [0, 3, 7, 3], [0, 3, 7, 3]);
    check(schedule(set, 'PRIO_P'), [['P1', 0, 1], ['P2', 1, 3], ['P4', 3, 6], ['P3', 6, 7], ['P1', 7, 10]], [10, 3, 7, 6], [10, 2, 5, 3], [6, 0, 4, 0], [0, 0, 4, 0]);
    check(schedule(P(['P1', 0, 4, 2], ['P2', 1, 2, 2]), 'PRIO_P'), [['P1', 0, 4], ['P2', 4, 6]], [4, 6], [4, 5], [0, 3], [0, 3]); // equal priority: no preemption
  },
  roundRobin() {
    check(schedule(P(['P1', 0, 5], ['P2', 1, 3], ['P3', 2, 1]), 'RR', 2),
      [['P1', 0, 2], ['P2', 2, 4], ['P3', 4, 5], ['P1', 5, 7], ['P2', 7, 8], ['P1', 8, 9]], [9, 8, 5], [9, 7, 3], [4, 4, 2], [0, 1, 2]);
    check(schedule(P(['A', 3, 2], ['B', 3, 2], ['C', 0, 1]), 'RR', 1),
      [['C', 0, 1], [IDLE, 1, 3], ['A', 3, 4], ['B', 4, 5], ['A', 5, 6], ['B', 6, 7]], [6, 7, 1], [3, 4, 1], [1, 2, 0], [0, 1, 0]);
    assert.strictEqual(segs(schedule(P(['P1', 0, 3]), 'RR', 10)).length, 1);
  },
  hugeValuesDoNotHang() {
    const big = 1e9;
    assert.deepStrictEqual(segs(schedule(P(['A', 0, big, 2], ['B', 5, 7, 1]), 'PRIO_P')), [['A', 0, 5], ['B', 5, 12], ['A', 12, big + 7]]);
  },
  validation() {
    const ok = P(['A', 0, 2]);
    assert.strictEqual(validate(ok, 'FCFS'), '');
    for (const bad of [P(['A', 0, 0]), P(['A', 0, -1]), P(['A', -1, 2]), P(['A', 0, 2], ['A', 1, 1]), P(['', 0, 2]),
                       P(['Idle', 0, 2]), P(['idle', 0, 2]), P(['A', 0, 2.5]), P(['A', NaN, 2]), P(['A', 0, NaN]), []]) {
      assert.notStrictEqual(validate(bad, 'FCFS'), '', JSON.stringify(bad));
    }
    assert.notStrictEqual(validate(ok, 'PRIO_P'), '');            // priority required only for Priority algorithms
    assert.strictEqual(validate(P(['A', 0, 2, 1]), 'PRIO_P'), '');
    for (const q of [0, -1, 2.5, NaN, undefined]) assert.notStrictEqual(validate(ok, 'RR', q), '', String(q));
    assert.strictEqual(validate(ok, 'RR', 1), '');
  },
};
for (const [name, fn] of Object.entries(tests)) { fn(); console.log('ok', name); }
