(() => {
  'use strict';

  const api = window.HorusApi;
  const presets = {
    A: [
      {pid:'P1',arrival:0,burst:6,priority:null},
      {pid:'P2',arrival:0,burst:8,priority:null},
      {pid:'P3',arrival:0,burst:7,priority:null},
      {pid:'P4',arrival:0,burst:3,priority:null}
    ],
    B: [
      {pid:'P1',arrival:0,burst:7,priority:null},
      {pid:'P2',arrival:2,burst:4,priority:null},
      {pid:'P3',arrival:4,burst:1,priority:null},
      {pid:'P4',arrival:5,burst:4,priority:null}
    ],
    C: [
      {pid:'P1',arrival:0,burst:10,priority:3},
      {pid:'P2',arrival:0,burst:1,priority:1},
      {pid:'P3',arrival:0,burst:2,priority:4},
      {pid:'P4',arrival:0,burst:1,priority:5},
      {pid:'P5',arrival:0,burst:5,priority:2}
    ],
    D1: [
      {pid:'P1',arrival:0,burst:5,priority:3},
      {pid:'P2',arrival:2,burst:6,priority:1},
      {pid:'P3',arrival:5,burst:4,priority:2},
      {pid:'P4',arrival:7,burst:2,priority:5},
      {pid:'P5',arrival:9,burst:5,priority:4}
    ],
    D2: [
      {pid:'P1',arrival:0,burst:5,priority:3},
      {pid:'P2',arrival:2,burst:9,priority:4},
      {pid:'P3',arrival:3,burst:4,priority:1},
      {pid:'P4',arrival:5,burst:2,priority:2},
      {pid:'P5',arrival:6,burst:1,priority:5},
      {pid:'P6',arrival:8,burst:8,priority:2}
    ],
    E: [
      {pid:'P1',arrival:0,burst:24,priority:null},
      {pid:'P2',arrival:0,burst:3,priority:null},
      {pid:'P3',arrival:0,burst:3,priority:null}
    ]
  };
  const algorithmNames = {
    FCFS:'FCFS',
    SJF:'SJF · غير مقتطعة',
    SRTF:'SRTF · مقتطعة',
    PRIO_NP:'Priority · غير مقتطعة',
    PRIO_P:'Priority · مقتطعة',
    RR:'Round Robin'
  };
  const hints = {
    FCFS:'ينفذ العمليات حسب وقت الوصول، من دون مقاطعة العملية الحالية.',
    SJF:'يختار أقصر Burst Time من العمليات الجاهزة، ولا يقطع التنفيذ.',
    SRTF:'يختار أقصر وقت متبقٍ، ويمكنه مقاطعة العملية الحالية.',
    PRIO_NP:'يختار أعلى أولوية بين الجاهزين (الرقم الأصغر)، من دون مقاطعة.',
    PRIO_P:'العملية ذات الأولوية الأعلى (الرقم الأصغر) يمكنها مقاطعة الحالية.',
    RR:'يعطي كل عملية شريحة زمنية ثابتة ثم يعيدها إلى نهاية الطابور.'
  };
  const colors = ['#a898ff','#6fc3b2','#e7c98a','#f29a9a','#7fb2e5','#d49bd8','#9bd07a','#f0a66b','#78d0e0','#c4b5a0','#e4a9bb','#9cb8dc'];
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));
  let latest = null;

  function injectTimelineStyles() {
    if ($('#python-gantt-styles')) return;
    const style = document.createElement('style');
    style.id = 'python-gantt-styles';
    style.textContent = [
      '.gantt-wrap{direction:ltr;overflow-x:auto;padding:15px 2px 6px}',
      '.gantt-timeline{position:relative;min-width:640px}',
      '.gantt-track{display:block!important;position:relative;height:58px;min-width:0!important;gap:0!important;overflow:hidden;border-radius:7px;background:#0b1124}',
      '.gantt-block{position:absolute!important;top:0;bottom:0;display:flex!important;flex:none!important;align-items:center;justify-content:center;min-width:0!important;height:58px;margin:0;padding:0 3px;box-sizing:border-box;border-radius:0;overflow:hidden}',
      '.gantt-block:first-child{border-radius:7px 0 0 7px}',
      '.gantt-block:last-child{border-radius:0 7px 7px 0}',
      '.gantt-block+.gantt-block{border-left:2px solid #0b1020}',
      '.gantt-block.idle{background:repeating-linear-gradient(135deg,#333c60 0 7px,#252e50 7px 14px)!important}',
      '.gantt-timeline-axis{position:relative;height:26px;margin-top:2px;border-top:1px solid rgba(244,245,251,.18)}',
      '.gantt-time-mark{position:absolute;top:4px;transform:translateX(-50%);white-space:nowrap;color:#a8b0c8;font-size:10px;font-variant-numeric:tabular-nums}',
      '.gantt-time-mark.first{transform:none}',
      '.gantt-time-mark.last{transform:translateX(-100%)}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function cloneRows(rows) {
    return rows.map((row) => Object.assign({}, row));
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
    })[character]);
  }

  function numberOrNull(value) {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    const number = Number(trimmed);
    return Number.isFinite(number) ? number : null;
  }

  function renderInputs(rows) {
    $('#process-rows').innerHTML = rows.map((process, index) => {
      const pid = escapeHtml(process.pid);
      const priority = process.priority === null || process.priority === undefined ? '' : process.priority;
      return '<tr>' +
        '<td><input class="pid-input" aria-label="اسم العملية ' + (index + 1) + '" value="' + pid + '" maxlength="12"></td>' +
        '<td><input aria-label="وقت الوصول للعملية ' + pid + '" type="number" min="0" step="1" value="' + process.arrival + '"></td>' +
        '<td><input aria-label="مدة التنفيذ للعملية ' + pid + '" type="number" min="1" step="1" value="' + process.burst + '"></td>' +
        '<td class="priority-col"><input aria-label="أولوية العملية ' + pid + '" type="number" step="1" value="' + priority + '" placeholder="—"></td>' +
        '<td><button class="delete-row" aria-label="حذف العملية">×</button></td>' +
        '</tr>';
    }).join('');
    syncPriorityColumn();
  }

  function syncPriorityColumn() {
    document.body.classList.toggle(
      'priority-on',
      ['PRIO_NP', 'PRIO_P'].includes($('#algorithm').value)
    );
  }

  function readInputs() {
    return $$('#process-rows tr').map((row, index) => {
      const inputs = row.querySelectorAll('input');
      return {
        pid: inputs[0].value.trim() || ('P' + (index + 1)),
        arrival: numberOrNull(inputs[1].value),
        burst: numberOrNull(inputs[2].value),
        priority: numberOrNull(inputs[3].value)
      };
    });
  }

  function currentQuantum() {
    return numberOrNull($('#quantum').value);
  }

  function formatNumber(value, digits) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '—';
    return number.toFixed(digits === undefined ? 2 : digits)
      .replace(/\.00$/, '')
      .replace(/(\.\d)0$/, '$1');
  }

  function exactSuffix(exact) {
    if (!exact || String(exact).indexOf('/') < 0) return '';
    return ' · ' + exact;
  }

  function showError(message) {
    const box = $('#error-box');
    box.textContent = message || '';
    box.classList.toggle('hidden', !message);
  }

  function setBusy(button, busy, busyText) {
    button.disabled = busy;
    if (busy) {
      button.dataset.idleText = button.textContent;
      button.textContent = busyText;
    } else if (button.dataset.idleText) {
      button.textContent = button.dataset.idleText;
      delete button.dataset.idleText;
    }
  }

  function renderGantt(result) {
    const totalTime = Number(result.total_time);
    const safeTotal = totalTime > 0 ? totalTime : 1;
    const width = Math.min(6000, Math.max(640, safeTotal * 46));
    const marks = new Set();

    result.segments.forEach((segment) => {
      marks.add(segment.start);
      marks.add(segment.end);
    });

    const blocks = result.segments.map((segment, index) => {
      const rowIndex = result.rows.findIndex((process) => process.pid === segment.pid);
      const color = segment.pid === 'Idle' ? '#303a5e' : colors[Math.max(rowIndex, 0) % colors.length];
      const left = (Number(segment.start) / safeTotal) * 100;
      const segmentWidth = ((Number(segment.end) - Number(segment.start)) / safeTotal) * 100;
      const label = segment.pid === 'Idle' ? 'خمول' : segment.pid;
      const slice = segment.note === 'Quantum expired' ? ' · Q' + segment.slice_no : '';
      const title = label + ' · ' + segment.start + ' → ' + segment.end;
      return '<div class="gantt-block ' + (segment.pid === 'Idle' ? 'idle' : '') + '"' +
        ' data-start="' + segment.start + '" data-end="' + segment.end + '"' +
        ' style="left:' + left.toFixed(8) + '%;width:' + segmentWidth.toFixed(8) + '%;background:' + color + ';"' +
        ' title="' + escapeHtml(title) + '">' + escapeHtml(label + slice) + '</div>';
    }).join('');

    const sortedMarks = Array.from(marks).sort((a, b) => a - b);
    const axis = sortedMarks.map((time, index) => {
      const position = (Number(time) / safeTotal) * 100;
      const edge = index === 0 ? ' first' : (index === sortedMarks.length - 1 ? ' last' : '');
      return '<span class="gantt-time-mark' + edge + '" style="left:' + position.toFixed(8) + '%">' +
        time + '</span>';
    }).join('');

    $('#gantt-empty').classList.add('hidden');
    $('#gantt-wrap').classList.remove('hidden');
    $('#gantt-caption').textContent = result.label + ' · ' + result.segments.length + ' أجزاء تنفيذ';
    $('#gantt-wrap').innerHTML =
      '<div class="gantt-timeline" style="width:' + width + 'px">' +
        '<div class="gantt-track" role="img" aria-label="مخطط Gantt من 0 إلى ' + totalTime + '">' +
          blocks +
        '</div>' +
        '<div class="gantt-timeline-axis" aria-label="علامات الزمن">' + axis + '</div>' +
      '</div>';
  }

  function renderResult(result) {
    const metrics = result.metrics;
    $('#avg-wt').textContent = formatNumber(metrics.avg_wt);
    $('#avg-tat').textContent = formatNumber(metrics.avg_tat);
    $('#avg-wt').nextElementSibling.textContent = 'وحدات زمنية' + exactSuffix(metrics.avg_wt_exact);
    $('#avg-tat').nextElementSibling.textContent = 'وحدات زمنية' + exactSuffix(metrics.avg_tat_exact);
    renderGantt(result);

    $('#result-rows').innerHTML = result.rows.map((row) =>
      '<tr><td>' + escapeHtml(row.pid) + '</td>' +
      '<td>' + row.at + '</td><td>' + row.burst + '</td>' +
      '<td>' + (row.priority === null ? '—' : row.priority) + '</td>' +
      '<td>' + row.ct + '</td><td>' + row.tat + '</td>' +
      '<td>' + row.wt + '</td><td>' + row.response + '</td></tr>'
    ).join('');

    $('#result-foot').innerHTML =
      '<tr><td colspan="6">المتوسط</td><td>' + formatNumber(metrics.avg_wt) + '</td><td>WT</td></tr>' +
      '<tr><td colspan="6">المتوسط</td><td>' + formatNumber(metrics.avg_tat) + '</td><td>TAT</td></tr>';
    $('#download-csv').disabled = false;
  }

  async function runSimulation() {
    const button = $('#run-btn');
    showError('');
    setBusy(button, true, 'جارٍ الحساب…');
    try {
      const payload = {
        processes: readInputs(),
        algorithm: $('#algorithm').value,
        quantum: currentQuantum()
      };
      latest = await api.simulate(payload);
      renderResult(latest);
    } catch (error) {
      showError(error.message || 'تعذر تشغيل المحاكاة.');
    } finally {
      setBusy(button, false);
    }
  }

  function renderComparison(response) {
    const results = response.results;
    if (!results.length) {
      $('#compare-rows').innerHTML = '<tr><td colspan="5" class="empty-row">لا توجد خوارزميات متاحة.</td></tr>';
      $('#compare-bars').innerHTML = '<p class="empty-row">لا توجد نتائج للمقارنة.</p>';
      return;
    }

    const bestWt = Math.min.apply(null, results.map((item) => item.metrics.avg_wt));
    const bestTat = Math.min.apply(null, results.map((item) => item.metrics.avg_tat));
    const skipped = response.skipped || [];
    $('#compare-note').textContent =
      (skipped.length ? 'تم تخطي Priority لعدم إدخال الأولوية لكل العمليات. ' : '') +
      'Round Robin بكوانتم ' + response.quantum + '.';

    $('#compare-rows').innerHTML = results.map((item) => {
      const metrics = item.metrics;
      const wtClass = Math.abs(metrics.avg_wt - bestWt) < 1e-9 ? 'best' : '';
      const tatClass = Math.abs(metrics.avg_tat - bestTat) < 1e-9 ? 'best' : '';
      return '<tr><td>' + escapeHtml(item.label) + '</td>' +
        '<td class="' + wtClass + '">' + formatNumber(metrics.avg_wt) + '</td>' +
        '<td class="' + tatClass + '">' + formatNumber(metrics.avg_tat) + '</td>' +
        '<td>' + formatNumber(metrics.utilization) + '%</td>' +
        '<td>' + formatNumber(metrics.throughput, 3) + '</td></tr>';
    }).join('');

    const scale = Math.max(1, ...results.map((item) => item.metrics.avg_wt));
    $('#compare-bars').innerHTML = results.map((item) => {
      const percent = (100 * item.metrics.avg_wt / scale).toFixed(2);
      return '<div class="bar-row"><span class="bar-name">' + escapeHtml(item.label) + '</span>' +
        '<div class="bar-rail"><div class="bar-fill" style="--pct:' + percent + '%"></div></div>' +
        '<span class="bar-value">' + formatNumber(item.metrics.avg_wt) + '</span></div>';
    }).join('');
  }

  async function compareAlgorithms() {
    const button = $('#compare-btn');
    $('#compare-note').textContent = '';
    showError('');
    setBusy(button, true, 'جارٍ تحديث المقارنة…');
    try {
      const response = await api.compare({
        processes: readInputs(),
        quantum: currentQuantum()
      });
      renderComparison(response);
    } catch (error) {
      $('#compare-note').textContent = error.message || 'تعذر تحديث المقارنة.';
    } finally {
      setBusy(button, false);
    }
  }

  function downloadCsv() {
    if (!latest) return;
    const rows = latest.rows;
    const lines = [
      ['PID','AT','BT','Priority','CT','TAT','WT','RT'],
      ...rows.map((row) => [row.pid,row.at,row.burst,row.priority,row.ct,row.tat,row.wt,row.response])
    ];
    const csv = '\ufeff' + lines.map((row) =>
      row.map((value) => '"' + String(value === null ? '' : value).replaceAll('"', '""') + '"').join(',')
    ).join('\r\n');
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
    link.href = url;
    link.download = 'horus-' + latest.algorithm.toLowerCase() + '-results.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  function navigate(name) {
    $$('.page').forEach((page) => page.classList.toggle('active', page.id === 'page-' + name));
    $$('.nav-link').forEach((button) => button.classList.toggle('active', button.dataset.page === name));
    window.scrollTo({top:0, behavior:'smooth'});
    if (name === 'compare') void compareAlgorithms();
  }

  function boot() {
    injectTimelineStyles();
    renderInputs(cloneRows(presets.B));

    $('#process-rows').addEventListener('click', (event) => {
      if (!event.target.matches('.delete-row')) return;
      if ($$('#process-rows tr').length === 1) {
        showError('يجب أن تحتوي المحاكاة على عملية واحدة على الأقل.');
        return;
      }
      event.target.closest('tr').remove();
      $('#preset-select').value = 'custom';
      showError('');
    });

    $('#process-rows').addEventListener('input', () => {
      $('#preset-select').value = 'custom';
    });

    $('#add-process').addEventListener('click', () => {
      const rows = readInputs();
      if (rows.length >= 16) {
        showError('وصلت إلى الحد الأقصى: 16 عملية.');
        return;
      }
      rows.push({pid:'P' + (rows.length + 1),arrival:0,burst:3,priority:null});
      renderInputs(rows);
      $('#preset-select').value = 'custom';
      showError('');
    });

    $('#preset-select').addEventListener('change', (event) => {
      if (presets[event.target.value]) renderInputs(cloneRows(presets[event.target.value]));
      showError('');
    });

    $('#reset-btn').addEventListener('click', () => {
      const selected = $('#preset-select').value;
      renderInputs(cloneRows(presets[selected] || presets.B));
      showError('');
    });

    $('#algorithm').addEventListener('change', (event) => {
      syncPriorityColumn();
      $('#quantum-wrap').classList.toggle('hidden', event.target.value !== 'RR');
      $('#algo-hint').textContent = hints[event.target.value];
    });

    $('#run-btn').addEventListener('click', () => void runSimulation());
    $('#compare-btn').addEventListener('click', () => void compareAlgorithms());
    $('#download-csv').addEventListener('click', downloadCsv);
    $$('[data-page]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.page)));
    $$('[data-go]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.go)));

    if (!api) {
      showError('واجهة API لم تُحمّل. أعد تشغيل python web_app.py وافتح localhost الذي يطبعه.');
      $('#run-btn').disabled = true;
      $('#compare-btn').disabled = true;
    }
  }

  boot();
})();
