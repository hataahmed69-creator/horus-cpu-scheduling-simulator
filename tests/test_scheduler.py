"""Scheduler tests.  Run with:  python tests/test_scheduler.py   (or pytest)

Three independent kinds of evidence are used:
  1. Hand-calculated cases (the expected numbers below were worked out on paper from the rules,
     not produced by the scheduler).
  2. The lecture reference values.
  3. A deliberately different "oracle": a tick-by-tick simulator written inside this file, which also
     recomputes CT/TAT/WT/RT by counting time units (WT = ticks spent waiting, not TAT - BT).
"""
import random
import sys
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scheduler import ALGORITHMS, IDLE, Process, simulate  # noqa: E402
from scheduler.presets import PRESETS, REFERENCE, review_against_reference  # noqa: E402
from scheduler.validation import read_csv_text, validate_processes  # noqa: E402

NAMES = list(PRESETS)


def procs(*rows):
    """rows: (pid, at, bt[, priority])"""
    return [Process(r[0], r[1], r[2], r[3] if len(r) > 3 else None) for r in rows]


def segs(res):
    return [(s.pid, s.start, s.end) for s in res.segments]


def check(res, expected_segs, ct, tat, wt, rt, avg_wt=None, avg_tat=None):
    """Compare with hand-calculated values; lists are in INPUT order."""
    assert segs(res) == expected_segs, segs(res)
    assert [r["CT"] for r in res.rows] == ct
    assert [r["TAT"] for r in res.rows] == tat
    assert [r["WT"] for r in res.rows] == wt
    assert [r["Response"] for r in res.rows] == rt
    if avg_wt is not None:
        assert res.avg_wt_exact == Fraction(avg_wt), (res.avg_wt_exact, avg_wt)
    if avg_tat is not None:
        assert res.avg_tat_exact == Fraction(avg_tat), (res.avg_tat_exact, avg_tat)


# ------------------------------------------------------------------ 1. hand-calculated cases
def test_fcfs_late_arrival_idle_and_input_order():
    # P2 runs first (AT 0); P1 follows; the CPU idles 5-10 until P3 arrives.
    res = simulate(procs(("P1", 2, 3), ("P2", 0, 2), ("P3", 10, 1)), "FCFS")
    check(res, [("P2", 0, 2), ("P1", 2, 5), (IDLE, 5, 10), ("P3", 10, 11)],
          ct=[5, 2, 11], tat=[3, 2, 1], wt=[0, 0, 0], rt=[0, 0, 0])
    assert res.total_time == 11 and res.busy_time == 6
    assert abs(res.utilization - 600 / 11) < 1e-9 and abs(res.throughput - 3 / 11) < 1e-12
    # same arrival time -> input order
    res = simulate(procs(("A", 0, 2), ("B", 0, 1)), "FCFS")
    check(res, [("A", 0, 2), ("B", 2, 3)], ct=[2, 3], tat=[2, 3], wt=[0, 2], rt=[0, 2])


def test_single_process_every_algorithm():
    one = procs(("P1", 3, 4, 1))
    for algo in ("FCFS", "SJF", "SRTF", "PRIO_NP", "PRIO_P"):
        check(simulate(one, algo), [(IDLE, 0, 3), ("P1", 3, 7)], ct=[7], tat=[4], wt=[0], rt=[0])
    # Round Robin keeps quantum boundaries; quantum larger than the burst gives one slice
    check(simulate(one, "RR", 2), [(IDLE, 0, 3), ("P1", 3, 5), ("P1", 5, 7)], ct=[7], tat=[4], wt=[0], rt=[0])
    check(simulate(one, "RR", 10), [(IDLE, 0, 3), ("P1", 3, 7)], ct=[7], tat=[4], wt=[0], rt=[0])


def test_sjf_non_preemptive():
    # P1 (burst 7) is already running, so shorter later arrivals must wait for it.
    # At t=7: P4(1) first, then P2 and P3 (both 3) -> P2 because it arrived earlier.
    res = simulate(procs(("P1", 0, 7), ("P2", 1, 3), ("P3", 2, 3), ("P4", 3, 1)), "SJF")
    check(res, [("P1", 0, 7), ("P4", 7, 8), ("P2", 8, 11), ("P3", 11, 14)],
          ct=[7, 11, 14, 8], tat=[7, 10, 12, 5], wt=[0, 7, 9, 4], rt=[0, 7, 9, 4],
          avg_wt=5, avg_tat=Fraction(17, 2))
    # equal bursts: earlier ARRIVAL wins over earlier INPUT position (P3 arrived at 1, P2 at 2)
    res = simulate(procs(("P1", 0, 4), ("P2", 2, 2), ("P3", 1, 2)), "SJF")
    check(res, [("P1", 0, 4), ("P3", 4, 6), ("P2", 6, 8)], ct=[4, 8, 6], tat=[4, 6, 5], wt=[0, 4, 3], rt=[0, 4, 3])
    # equal bursts and equal arrival -> input order
    res = simulate(procs(("A", 0, 3), ("B", 0, 3)), "SJF")
    assert [s.pid for s in res.segments] == ["A", "B"]


def test_srtf_preemption_and_ties():
    # t=1 P2(4) < P1(7 left) preempts; t=2 P3(2) < P2(3 left) preempts;
    # t=3 P4(1) ties with P3's remaining 1 -> P3 keeps running. Then P4, P2, P1.
    res = simulate(procs(("P1", 0, 8), ("P2", 1, 4), ("P3", 2, 2), ("P4", 3, 1)), "SRTF")
    check(res, [("P1", 0, 1), ("P2", 1, 2), ("P3", 2, 4), ("P4", 4, 5), ("P2", 5, 8), ("P1", 8, 15)],
          ct=[15, 8, 4, 5], tat=[15, 7, 2, 2], wt=[7, 3, 0, 1], rt=[0, 0, 0, 1],
          avg_wt=Fraction(11, 4), avg_tat=Fraction(13, 2))
    assert [s.note for s in res.segments] == ["Preempted", "Preempted", "Completed", "Completed", "Completed", "Completed"]
    # tie at arrival: P2 needs 3 and P1 has 3 left -> P1 continues
    check(simulate(procs(("P1", 0, 4), ("P2", 1, 3)), "SRTF"), [("P1", 0, 4), ("P2", 4, 7)],
          ct=[4, 7], tat=[4, 6], wt=[0, 3], rt=[0, 3])
    # simultaneous arrivals: B and C tie on 2 -> input order; then A
    check(simulate(procs(("A", 0, 3), ("B", 0, 2), ("C", 0, 2)), "SRTF"),
          [("B", 0, 2), ("C", 2, 4), ("A", 4, 7)], ct=[7, 2, 4], tat=[7, 2, 4], wt=[4, 0, 2], rt=[4, 0, 2])
    # idle gap, and an arrival exactly when the CPU becomes free (no idle)
    check(simulate(procs(("P1", 5, 2), ("P2", 0, 1)), "SRTF"), [("P2", 0, 1), (IDLE, 1, 5), ("P1", 5, 7)],
          ct=[7, 1], tat=[2, 1], wt=[0, 0], rt=[0, 0])
    check(simulate(procs(("P1", 0, 2), ("P2", 2, 1)), "SRTF"), [("P1", 0, 2), ("P2", 2, 3)],
          ct=[2, 3], tat=[2, 1], wt=[0, 0], rt=[0, 0])


def test_priority_non_preemptive():
    # smaller number = higher priority. P1 starts alone; at t=4: P2(1), P3(2), P4(1) -> P2 (earlier), P4, P3.
    res = simulate(procs(("P1", 0, 4, 3), ("P2", 1, 2, 1), ("P3", 2, 1, 2), ("P4", 3, 3, 1)), "PRIO_NP")
    check(res, [("P1", 0, 4), ("P2", 4, 6), ("P4", 6, 9), ("P3", 9, 10)],
          ct=[4, 6, 10, 9], tat=[4, 5, 8, 6], wt=[0, 3, 7, 3], rt=[0, 3, 7, 3],
          avg_wt=Fraction(13, 4), avg_tat=Fraction(23, 4))
    # equal priority: earlier arrival first even if listed later; zero/negative priorities are valid numbers
    res = simulate(procs(("P0", 0, 3, 0), ("X", 2, 1, 1), ("Y", 1, 1, 1)), "PRIO_NP")
    assert [s.pid for s in res.segments] == ["P0", "Y", "X"]
    res = simulate(procs(("A", 0, 2, 0), ("B", 0, 2, -1)), "PRIO_NP")
    assert [s.pid for s in res.segments] == ["B", "A"]


def test_priority_preemptive():
    # P1 runs 0-1, P2(1) preempts and finishes at 3 (P3 with priority 2 cannot preempt it);
    # at t=3 P4(1) beats P3(2) and P1(3); then P3, then the rest of P1.
    res = simulate(procs(("P1", 0, 4, 3), ("P2", 1, 2, 1), ("P3", 2, 1, 2), ("P4", 3, 3, 1)), "PRIO_P")
    check(res, [("P1", 0, 1), ("P2", 1, 3), ("P4", 3, 6), ("P3", 6, 7), ("P1", 7, 10)],
          ct=[10, 3, 7, 6], tat=[10, 2, 5, 3], wt=[6, 0, 4, 0], rt=[0, 0, 4, 0],
          avg_wt=Fraction(5, 2), avg_tat=5)
    # equal priority never preempts
    check(simulate(procs(("P1", 0, 4, 2), ("P2", 1, 2, 2)), "PRIO_P"), [("P1", 0, 4), ("P2", 4, 6)],
          ct=[4, 6], tat=[4, 5], wt=[0, 3], rt=[0, 3])
    # same priority and arrival -> input order
    assert [s.pid for s in simulate(procs(("A", 0, 1, 1), ("B", 0, 1, 1)), "PRIO_P").segments] == ["A", "B"]


def test_round_robin():
    # q=2: P1 0-2 | P2 and P3 arrive during the slice and queue BEFORE P1 | P2 2-4, P3 4-5, P1 5-7, P2 7-8, P1 8-9
    res = simulate(procs(("P1", 0, 5), ("P2", 1, 3), ("P3", 2, 1)), "RR", 2)
    check(res, [("P1", 0, 2), ("P2", 2, 4), ("P3", 4, 5), ("P1", 5, 7), ("P2", 7, 8), ("P1", 8, 9)],
          ct=[9, 8, 5], tat=[9, 7, 3], wt=[4, 4, 2], rt=[0, 1, 2],
          avg_wt=Fraction(10, 3), avg_tat=Fraction(19, 3))
    # arrival during the slice goes first: P2 (AT 1) runs before P1's remaining unit
    check(simulate(procs(("P1", 0, 3), ("P2", 1, 1)), "RR", 2), [("P1", 0, 2), ("P2", 2, 3), ("P1", 3, 4)],
          ct=[4, 3], tat=[4, 2], wt=[1, 1], rt=[0, 1])
    # arrival exactly at the end of a slice also goes before the preempted process
    assert [s.pid for s in simulate(procs(("P1", 0, 5), ("P2", 2, 3)), "RR", 2).segments] == ["P1", "P2", "P1", "P2", "P1"]
    # quantum 1 interleaving
    check(simulate(procs(("P1", 0, 3), ("P2", 0, 2)), "RR", 1),
          [("P1", 0, 1), ("P2", 1, 2), ("P1", 2, 3), ("P2", 3, 4), ("P1", 4, 5)],
          ct=[5, 4], tat=[5, 4], wt=[2, 2], rt=[0, 1])
    # idle gap, then two processes arriving together join in input order
    check(simulate(procs(("A", 3, 2), ("B", 3, 2), ("C", 0, 1)), "RR", 1),
          [("C", 0, 1), (IDLE, 1, 3), ("A", 3, 4), ("B", 4, 5), ("A", 5, 6), ("B", 6, 7)],
          ct=[6, 7, 1], tat=[3, 4, 1], wt=[1, 2, 0], rt=[0, 1, 0])
    # consecutive slices of the same process stay separate (quantum boundaries preserved)
    assert segs(simulate(procs(("P1", 0, 24), ("P2", 0, 3), ("P3", 0, 3)), "RR", 4))[-3:] == [("P1", 18, 22), ("P1", 22, 26), ("P1", 26, 30)]


# ------------------------------------------------------------------ 2. lecture references
def test_all_lecture_references():
    for (name, algo, q), ref in REFERENCE.items():
        res = simulate(PRESETS[name], algo, q)
        checks = review_against_reference(ref, res)
        assert all(checks.values()), (name, algo, q, checks)
    rr4 = simulate(PRESETS[NAMES[5]], "RR", 4)
    assert rr4.avg_wt_exact == Fraction(17, 3) and rr4.avg_tat_exact == Fraction(47, 3)   # 5.67 and 15.67, not 5.66
    rr2 = simulate(PRESETS[NAMES[5]], "RR", 2)
    assert rr2.avg_wt_exact == Fraction(19, 3) and rr2.avg_tat_exact == Fraction(49, 3)


def test_priority_np_and_p_match_when_all_arrive_at_zero():
    c = PRESETS[NAMES[2]]
    assert segs(simulate(c, "PRIO_NP")) == segs(simulate(c, "PRIO_P"))


# ------------------------------------------------------------------ 3. independent tick-by-tick oracle
def oracle(raw, algo, q=None):
    """raw: [(pid, at, bt, prio)] in input order. Returns per-time-unit labels (None = idle)."""
    n = len(raw)
    rem = [r[2] for r in raw]
    units, t = [], 0
    if algo == "RR":
        queue, cur, used, slice_no = [], None, 0, [0] * n
        while any(rem):
            queue += [i for i in range(n) if raw[i][1] == t]          # input order == tie order
            if cur is not None and rem[cur] == 0:
                cur = None
            elif cur is not None and used == q:
                queue.append(cur)
                cur = None
            if cur is None and queue:
                cur, used = queue.pop(0), 0
                slice_no[cur] += 1
            if cur is None:
                units.append(None)
            else:
                rem[cur] -= 1
                used += 1
                units.append((cur, slice_no[cur]))
            t += 1
        return units
    cur = None
    non_pre = {"FCFS": lambda i: (raw[i][1], i), "SJF": lambda i: (raw[i][2], raw[i][1], i),
               "PRIO_NP": lambda i: (raw[i][3], raw[i][1], i)}
    pre = {"SRTF": lambda i: rem[i], "PRIO_P": lambda i: raw[i][3]}
    while any(rem):
        ready = [i for i in range(n) if raw[i][1] <= t and rem[i] > 0]
        if not ready:
            units.append(None)
            cur, t = None, t + 1
            continue
        if algo in non_pre:
            if cur is None or rem[cur] == 0:
                cur = min(ready, key=non_pre[algo])
        else:
            f = pre[algo]
            best = min(ready, key=lambda i: (f(i), raw[i][1], i))
            if cur is None or rem[cur] == 0 or f(best) < f(cur):
                cur = best
        rem[cur] -= 1
        units.append((cur, 1))
        t += 1
    return units


def oracle_segments(raw, units):
    out = []
    for t, u in enumerate(units):
        if out and out[-1][0] == u:
            out[-1][2] = t + 1
        else:
            out.append([u, t, t + 1])
    return [(IDLE if u is None else raw[u[0]][0], s, e) for u, s, e in out]


def test_against_independent_oracle_random():
    rng = random.Random(2026)
    for _ in range(1500):
        n = rng.randint(1, 6)
        raw = [(f"P{i + 1}", rng.randint(0, 9), rng.randint(1, 7), rng.randint(0, 3)) for i in range(n)]
        plist = [Process(*r) for r in raw]
        for algo in ALGORITHMS:
            q = rng.randint(1, 5)
            res = simulate(plist, algo, q)
            units = oracle(raw, algo, q)
            assert segs(res) == oracle_segments(raw, units), (raw, algo, q)
            for i, row in enumerate(res.rows):
                mine = [t for t, u in enumerate(units) if u is not None and u[0] == i]
                ct, first = mine[-1] + 1, mine[0]
                waiting = sum(1 for t in range(raw[i][1], ct) if units[t] is None or units[t][0] != i)
                assert (row["CT"], row["TAT"], row["WT"], row["Response"]) == (ct, ct - raw[i][1], waiting, first - raw[i][1])
            assert res.total_time == len(units)                          # elapsed = 0 .. last completion
            assert res.busy_time == sum(1 for u in units if u is not None)
            assert res.avg_wt_exact == Fraction(sum(r["WT"] for r in res.rows), n)
            assert res.avg_tat_exact == Fraction(sum(r["TAT"] for r in res.rows), n)


def test_gantt_and_numbers_share_one_timeline():
    rng = random.Random(5)
    for _ in range(300):
        plist = [Process(f"P{i}", rng.randint(0, 8), rng.randint(1, 6), rng.randint(0, 2)) for i in range(rng.randint(1, 5))]
        for algo in ALGORITHMS:
            res = simulate(plist, algo, 2)
            assert res.segments[0].start == 0 and all(a.end == b.start for a, b in zip(res.segments, res.segments[1:]))
            for row in res.rows:
                own = [s for s in res.segments if s.pid == row["Process"]]
                assert sum(s.duration for s in own) == row["BT"] and own[-1].end == row["CT"]
                assert own[0].start - row["AT"] == row["Response"] and own[0].start >= row["AT"]
            assert res.total_time == res.segments[-1].end == max(r["CT"] for r in res.rows)


def test_huge_times_do_not_hang_event_driven_algorithms():
    big = 10 ** 9
    res = simulate(procs(("A", 0, big, 2), ("B", 5, big, 1)), "SRTF")
    assert segs(res) == [("A", 0, big), ("B", big, 2 * big)]
    res = simulate(procs(("A", 0, big, 2), ("B", 5, 7, 1)), "PRIO_P")
    assert segs(res) == [("A", 0, 5), ("B", 5, 12), ("A", 12, big + 7)]


def test_inputs_are_not_modified_and_rows_keep_input_order():
    plist = procs(("Z", 4, 2), ("A", 0, 3), ("M", 1, 1))
    before = [(p.pid, p.at, p.bt, p.priority, p.order) for p in plist]
    res = simulate(plist, "SJF")
    assert [(p.pid, p.at, p.bt, p.priority, p.order) for p in plist] == before
    assert [r["Process"] for r in res.rows] == ["Z", "A", "M"]


# ------------------------------------------------------------------ validation and naming
def test_invalid_inputs_are_rejected():
    bad_sets = [
        procs(("A", 0, 0)), procs(("A", 0, -3)), procs(("A", -1, 2)), procs(("A", 0, 2), ("A", 1, 2)),
        procs(("", 0, 2)), procs(("  ", 0, 2)), procs(("Idle", 0, 2)), procs(("idle", 0, 2)),
        [Process("A", 0, 2.5)], [Process("A", 1.5, 2)], [Process("A", 0, True)], [Process("A", "0", 2)],
        [Process("A", 0, 2, 1.5)], [],
    ]
    for ps in bad_sets:
        assert validate_processes(ps), ps
        try:
            simulate(ps, "FCFS")
        except ValueError:
            pass
        else:
            raise AssertionError(f"simulate accepted invalid input: {ps}")
    ok = procs(("A", 0, 2))
    for algo in ("PRIO_NP", "PRIO_P"):                    # priority required only for Priority algorithms
        assert validate_processes(ok, algo)
    assert not validate_processes(ok, "FCFS") and not validate_processes(ok, "SJF")
    for q in (0, -1, 2.5, True, None, "2"):
        assert validate_processes(ok, "RR", q), q
        try:
            simulate(ok, "RR", q)
        except ValueError:
            pass
        else:
            raise AssertionError(f"quantum {q!r} accepted")
    assert not validate_processes(ok, "RR", 1)


def test_csv_import():
    df, errs = read_csv_text("pid,arrival,burst\nP1,0,3\nP2,1,2\n")
    assert not errs and list(df["Process ID"]) == ["P1", "P2"] and df["Priority"].isna().all()
    assert read_csv_text("a,b\n1,2\n")[1]
    assert read_csv_text("Process ID,AT,BT\nP1,0,2.5\n")[1]


def test_algorithm_names_are_not_confusing():
    assert "Preemptive SJF" in ALGORITHMS["SRTF"] and "Non-preemptive" in ALGORITHMS["SJF"]
    assert not any("SRTF" in v and "Non" in v for v in ALGORITHMS.values())
    assert "SRTF_NP" not in ALGORITHMS and len(ALGORITHMS) == 6


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
