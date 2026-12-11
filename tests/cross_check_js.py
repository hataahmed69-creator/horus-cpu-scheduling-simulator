"""Differential test: the Python engine and the static site's JavaScript engine must agree on
random inputs (timeline, CT/TAT/WT/RT, averages).   Needs Node:  python tests/cross_check_js.py"""
import json
import random
import shutil
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from scheduler import ALGORITHMS, IDLE, Process, simulate  # noqa: E402

RUNNER = r"""
const { schedule, IDLE } = require(process.argv[1]);
const cases = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const out = cases.map(c => {
  const ps = c.procs.map((p, order) => ({ pid: p[0], arrival: p[1], burst: p[2], priority: p[3], order }));
  const r = schedule(ps, c.algo, c.q);
  return { segs: r.segments.map(s => [s.pid === IDLE ? 'Idle' : s.pid, s.start, s.end]),
           rows: r.rows.map(x => [x.ct, x.tat, x.wt, x.rt]), sumWt: r.sumWt, sumTat: r.sumTat };
});
process.stdout.write(JSON.stringify(out));
"""


def main() -> int:
    if not shutil.which("node"):
        print("node not found; skipping")
        return 0
    rng = random.Random(77)
    cases = []
    for _ in range(1500):
        n = rng.randint(1, 6)
        procs = [[f"P{i + 1}", rng.randint(0, 9), rng.randint(1, 7), rng.randint(0, 3)] for i in range(n)]
        cases += [{"procs": procs, "algo": a, "q": rng.randint(1, 5)} for a in ALGORITHMS]
    run = subprocess.run(["node", "-e", RUNNER, str(ROOT / "site" / "scheduler.js")],
                         input=json.dumps(cases), capture_output=True, text=True)
    if run.returncode:
        print(run.stderr)
        return 1
    js = json.loads(run.stdout)
    for case, got in zip(cases, js):
        res = simulate([Process(*p) for p in case["procs"]], case["algo"], case["q"])
        assert [(s.pid, s.start, s.end) for s in res.segments] == [tuple(s) for s in got["segs"]], case
        assert [[r["CT"], r["TAT"], r["WT"], r["Response"]] for r in res.rows] == got["rows"], case
        n = len(res.rows)
        assert res.avg_wt_exact == Fraction(got["sumWt"], n) and res.avg_tat_exact == Fraction(got["sumTat"], n), case
    print(f"python and javascript agree on {len(cases)} random schedules")
    return 0


if __name__ == "__main__":
    sys.exit(main())
