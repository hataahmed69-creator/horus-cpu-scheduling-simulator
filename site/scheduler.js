/* Pure scheduling logic for the static site (no DOM access), so it can be tested with Node.
 * Rules mirror scheduler/algorithms.py:
 *  - ties: arrival time, then input order
 *  - SRTF / preemptive Priority preempt only for a STRICTLY better process
 *  - Round Robin: arrivals up to the end of a slice enter the queue before the preempted process
 *  - priority is optional (null) and is never invented
 */
(function (root) {
  'use strict';
  const IDLE = 'IDLE';
  const PRIORITY_ALGOS = ['PRIO_NP', 'PRIO_P'];
  const isInt = (n) => Number.isSafeInteger(n);

  /* ps: [{pid, arrival, burst, priority|null, order}] -> error message string ('' when valid) */
  function validate(ps, algo, quantum) {
    if (!ps.length) return 'أضف عملية واحدة على الأقل.';
    const names = new Set();
    for (const p of ps) {
      if (!p.pid) return 'اسم العملية مطلوب.';
      if (String(p.pid).toLowerCase() === 'idle') return 'الاسم Idle محجوز لفترات خمول المعالج، اختر اسمًا آخر.';
      if (names.has(p.pid)) return `اسم العملية ${p.pid} مكرر.`;
      names.add(p.pid);
      if (!isInt(p.arrival) || p.arrival < 0) return `وقت الوصول للعملية ${p.pid} يجب أن يكون عدداً صحيحاً موجباً أو صفراً.`;
      if (!isInt(p.burst) || p.burst < 1) return `Burst Time للعملية ${p.pid} يجب أن يكون عدداً صحيحاً أكبر من صفر.`;
      if (p.priority !== null && p.priority !== undefined && !isInt(p.priority)) return `Priority للعملية ${p.pid} يجب أن يكون عدداً صحيحاً.`;
      if (PRIORITY_ALGOS.includes(algo) && (p.priority === null || p.priority === undefined)) return `أدخل Priority للعملية ${p.pid} (الرقم الأصغر = أولوية أعلى).`;
    }
    if (algo === 'RR' && (!isInt(quantum) || quantum < 1)) return 'Quantum يجب أن يكون عدداً صحيحاً أكبر من صفر.';
    return '';
  }

  function addSegment(list, pid, start, end, merge) {
    if (end <= start) return;
    const last = list[list.length - 1];
    if (merge && last && last.pid === pid && last.end === start) last.end = end;
    else list.push({ pid, start, end });
  }

  const compare = (a, b, field) => a[field] - b[field] || a.arrival - b.arrival || a.order - b.order;

  function buildSegments(input, algo, quantum) {
    const ps = input.map((p) => ({ ...p, remaining: p.burst }));
    const segments = [];
    let time = 0;
    const done = new Set();
    const pending = () => ps.filter((p) => p.remaining > 0);

    const nonPreemptive = (sorter) => {
      while (done.size < ps.length) {
        const ready = ps.filter((p) => !done.has(p.pid) && p.arrival <= time).sort(sorter);
        if (!ready.length) {
          const next = Math.min(...pending().map((p) => p.arrival));
          addSegment(segments, IDLE, time, next, true);
          time = next;
          continue;
        }
        const p = ready[0];
        addSegment(segments, p.pid, time, time + p.remaining, true);
        time += p.remaining;
        p.remaining = 0;
        done.add(p.pid);
      }
    };

    if (algo === 'FCFS') nonPreemptive((a, b) => compare(a, b, 'arrival'));
    else if (algo === 'SJF') nonPreemptive((a, b) => compare(a, b, 'burst'));
    else if (algo === 'PRIO_NP') nonPreemptive((a, b) => compare(a, b, 'priority'));
    else if (algo === 'RR') {
      const arrivals = [...ps].sort((a, b) => compare(a, b, 'arrival'));
      let index = 0;
      const queue = [];
      const admit = () => { while (index < arrivals.length && arrivals[index].arrival <= time) queue.push(arrivals[index++]); };
      admit();
      while (done.size < ps.length) {
        if (!queue.length) {
          const next = arrivals[index].arrival;
          addSegment(segments, IDLE, time, next, true);
          time = next;
          admit();
        }
        const p = queue.shift();
        const used = Math.min(quantum, p.remaining);
        addSegment(segments, p.pid, time, time + used, false);   // quantum boundaries are kept
        time += used;
        p.remaining -= used;
        admit();                                                 // arrivals first ...
        if (p.remaining > 0) queue.push(p); else done.add(p.pid); // ... then the unfinished process
      }
    } else if (algo === 'SRTF' || algo === 'PRIO_P') {
      const field = algo === 'SRTF' ? 'remaining' : 'priority';
      let running = null;
      while (done.size < ps.length) {
        const ready = ps.filter((p) => p.remaining > 0 && p.arrival <= time);
        if (!ready.length) {
          const next = Math.min(...pending().map((p) => p.arrival));
          addSegment(segments, IDLE, time, next, true);
          time = next;
          running = null;
          continue;
        }
        const best = [...ready].sort((a, b) => compare(a, b, field))[0];
        // keep the current process unless a waiting one is STRICTLY better
        const chosen = running && running.remaining > 0 && running[field] <= best[field] ? running : best;
        // the CPU can only be taken away when someone arrives, so jump to the next event
        const arrivalsAfter = ps.filter((p) => p.arrival > time).map((p) => p.arrival);
        const stop = Math.min(time + chosen.remaining, ...arrivalsAfter);
        addSegment(segments, chosen.pid, time, stop, true);
        chosen.remaining -= stop - time;
        time = stop;
        running = chosen;
        if (chosen.remaining === 0) { done.add(chosen.pid); running = null; }
      }
    } else {
      throw new Error(`Unknown algorithm: ${algo}`);
    }
    return segments;
  }

  /* All numbers come from the one segment list that is also drawn as the Gantt chart. */
  function schedule(input, algo, quantum) {
    const segments = buildSegments(input, algo, quantum);
    const rows = input.map((p) => {
      const own = segments.filter((s) => s.pid === p.pid);
      const ct = own[own.length - 1].end;
      const first = own[0].start;
      const tat = ct - p.arrival;
      return { ...p, ct, tat, wt: tat - p.burst, rt: first - p.arrival };
    });
    const totalTime = Math.max(...rows.map((r) => r.ct));
    const busy = segments.filter((s) => s.pid !== IDLE).reduce((n, s) => n + s.end - s.start, 0);
    const sum = (key) => rows.reduce((n, r) => n + r[key], 0);
    return {
      segments, rows, totalTime,
      sumWt: sum('wt'), sumTat: sum('tat'), n: rows.length,
      avgWt: sum('wt') / rows.length, avgTat: sum('tat') / rows.length,
      util: (100 * busy) / totalTime, throughput: rows.length / totalTime,
    };
  }

  const api = { IDLE, PRIORITY_ALGOS, validate, schedule };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HorusScheduler = api;
})(typeof window !== 'undefined' ? window : globalThis);
