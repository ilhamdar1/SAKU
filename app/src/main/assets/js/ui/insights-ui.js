(function (global) {
  'use strict';

  const PERIOD_OPTIONS = [
    { key: 'this-month', label: 'Bulan Ini' },
    { key: 'last-month', label: 'Bulan Lalu' },
    { key: 'last-3-months', label: '3 Bulan' },
    { key: 'this-year', label: 'Tahun Ini' }
  ];

  let activePeriod = 'this-month';
  let mountEl = null;
  let bound = false;

  function esc(s) {
    return global.SakuStore.escapeHtml(s);
  }

  function pctText(p) {
    if (!Number.isFinite(p)) return '-';
    if (p > 0 && p < 1) return '<1%';
    return Math.round(p) + '%';
  }

  function signedPct(p) {
    const abs = Math.abs(p);
    const txt = abs.toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return (p > 0 ? '+' : p < 0 ? '-' : '') + txt + '%';
  }

  function signedRupiah(v) {
    return (v > 0 ? '+' : v < 0 ? '-' : '') + global.SakuStore.formatRupiah(Math.abs(v));
  }

  function shortMonth(ym) {
    if (!ym || ym.length < 7) return '';
    const idx = parseInt(ym.slice(5, 7), 10) - 1;
    return `${global.SakuStore.MONTHS_ID[idx] || ym} ${ym.slice(0, 4)}`;
  }

  function periodDescription(period) {
    if (period.key === 'last-month') return global.SakuStore.formatMonthLabel(period.start.slice(0, 7));
    if (period.key === 'last-3-months') return '3 bulan terakhir';
    if (period.key === 'this-year') return `Tahun ${period.start.slice(0, 4)}`;
    return global.SakuStore.formatMonthLabel(period.currentMonth);
  }

  function cardWrap(inner, extraClass) {
    return `<div class="ins-card bg-light-surface-container-low border border-light-outline-variant rounded-lg p-md flex flex-col gap-sm ${extraClass || ''}">${inner}</div>`;
  }

  function renderSpending(data) {
    const s = data.spending;
    const head = `
      <div class="flex items-start justify-between gap-sm">
        <div class="min-w-0">
          <h3 class="font-headline text-title-sm text-light-on-surface">Analisis Pengeluaran</h3>
          <p class="font-body text-body-sm text-light-on-surface-variant">${esc(periodDescription(data.period))}</p>
        </div>
        <span class="font-headline text-title-md text-light-on-surface tabular-nums shrink-0">${global.SakuStore.formatRupiah(s.total)}</span>
      </div>`;
    if (!s.items.length) {
      return cardWrap(`${head}
        <div class="py-md flex flex-col items-center text-center gap-xs">
          <span class="material-symbols-outlined text-[28px] text-light-on-surface-variant" aria-hidden="true">donut_large</span>
          <p class="font-body text-body-sm text-light-on-surface-variant">Belum ada pengeluaran pada periode ini.</p>
        </div>`);
    }
    const stack = `<div class="ins-stack" aria-hidden="true">${s.items.map(it => {
      const meta = global.SakuStore.getCategoryMeta(it.category);
      return `<span style="width:${it.pct.toFixed(2)}%;background:${meta.color}"></span>`;
    }).join('')}</div>`;

    const rows = s.items.map(it => {
      const meta = global.SakuStore.getCategoryMeta(it.category);
      return `
        <div class="flex flex-col gap-xs">
          <div class="flex items-center justify-between gap-sm">
            <span class="inline-flex items-center gap-xs min-w-0">
              <span class="material-symbols-outlined text-[18px] shrink-0" style="color:${meta.color}" aria-hidden="true">${meta.icon}</span>
              <span class="font-body text-body-md text-light-on-surface truncate">${esc(it.category)}</span>
            </span>
            <span class="font-title text-title-sm text-light-on-surface tabular-nums shrink-0">${pctText(it.pct)} · ${global.SakuStore.formatRupiah(it.amount)}</span>
          </div>
          <div class="ins-bar-track"><div class="ins-bar-fill" style="width:${Math.max(2, Math.min(100, it.pct)).toFixed(2)}%;background:${meta.color}"></div></div>
        </div>`;
    }).join('');

    return cardWrap(`${head}${stack}<div class="flex flex-col gap-sm">${rows}</div>`);
  }

  function renderComparison(cmp) {
    const curLabel = shortMonth(cmp.currentMonth);
    const prevLabel = shortMonth(cmp.previousMonth);
    const badge = !cmp.available
      ? ''
      : `<span class="ins-pill bg-light-surface border border-light-outline-variant ${cmp.direction === 'up' ? 'text-light-error' : cmp.direction === 'down' ? 'text-light-primary' : 'text-light-on-surface-variant'} tabular-nums">
          ${cmp.direction === 'up' ? '<span class="material-symbols-outlined text-[14px]" aria-hidden="true">arrow_upward</span>'
            : cmp.direction === 'down' ? '<span class="material-symbols-outlined text-[14px]" aria-hidden="true">arrow_downward</span>' : ''}
          ${signedPct(cmp.deltaPct)}
        </span>`;

    let body = `
      <div class="ins-grid-2">
        <div class="bg-light-surface rounded p-sm flex flex-col gap-xs">
          <span class="font-label text-label-sm text-light-on-surface-variant">${esc(curLabel)}</span>
          <span class="font-headline text-title-md text-light-on-surface tabular-nums">${global.SakuStore.formatRupiah(cmp.currentTotal)}</span>
        </div>
        <div class="bg-light-surface rounded p-sm flex flex-col gap-xs">
          <span class="font-label text-label-sm text-light-on-surface-variant">${esc(prevLabel)}</span>
          <span class="font-headline text-title-md text-light-on-surface tabular-nums">${global.SakuStore.formatRupiah(cmp.previousTotal)}</span>
        </div>
      </div>`;

    if (!cmp.available) {
      body += `<p class="font-body text-body-sm text-light-on-surface-variant">Data pembanding tidak tersedia — belum ada pengeluaran di ${esc(prevLabel)}.</p>`;
    } else {
      const deltaLine = cmp.direction === 'same'
        ? 'Pengeluaran sama dengan bulan lalu.'
        : `Pengeluaran ${cmp.direction === 'up' ? 'naik' : 'turun'} ${global.SakuStore.formatRupiah(Math.abs(cmp.deltaAmount))} (${signedPct(cmp.deltaPct)}) dibanding ${esc(prevLabel)}.`;
      body += `<p class="font-body text-body-sm text-light-on-surface-variant">${esc(deltaLine)}</p>`;
      if (cmp.drivers.length) {
        body += `<div class="ins-divider flex flex-col gap-xs">
          <h4 class="font-label text-label-sm text-light-on-surface-variant">PENYEBAB PERUBAHAN TERBESAR</h4>
          ${cmp.drivers.slice(0, 3).map(d => {
            const up = d.delta > 0;
            const pctPart = d.pctChange === null ? 'baru' : signedPct(d.pctChange);
            return `<div class="flex items-center justify-between gap-sm">
              <span class="font-body text-body-sm text-light-on-surface truncate">${esc(d.category)}</span>
              <span class="font-title text-title-sm tabular-nums shrink-0 ${up ? 'text-light-error' : 'text-light-primary'}">${signedRupiah(d.delta)} (${pctPart})</span>
            </div>`;
          }).join('')}
        </div>`;
      } else {
        body += `<p class="font-body text-body-sm text-light-on-surface-variant">Tidak ada perubahan per kategori.</p>`;
      }
    }

    return cardWrap(`
      <div class="flex items-center justify-between gap-sm">
        <div class="min-w-0">
          <h3 class="font-headline text-title-sm text-light-on-surface">Dibanding Bulan Lalu</h3>
          <p class="font-body text-body-sm text-light-on-surface-variant">Bulan ini vs bulan sebelumnya</p>
        </div>
        ${badge}
      </div>${body}`);
  }

  function renderDaily(data) {
    const d = data.daily;
    const zeroNote = !d.hasExpense ? 'Belum ada pengeluaran pada periode ini.' : '';
    return cardWrap(`
      <div class="flex items-start justify-between gap-sm">
        <div class="min-w-0">
          <h3 class="font-headline text-title-sm text-light-on-surface">Rata-rata Harian</h3>
          <p class="font-body text-body-sm text-light-on-surface-variant">${esc(periodDescription(data.period))} · ${d.calendarDays} hari</p>
        </div>
      </div>
      <div class="ins-grid-2">
        <div class="bg-light-surface rounded p-sm flex flex-col gap-xs">
          <span class="font-label text-label-sm text-light-on-surface-variant">Per hari kalender</span>
          <span class="font-headline text-title-md text-light-on-surface tabular-nums">${global.SakuStore.formatRupiah(d.avgPerCalendarDay)}</span>
          <span class="font-body text-body-sm text-light-on-surface-variant">Total ÷ ${d.calendarDays} hari</span>
        </div>
        <div class="bg-light-surface rounded p-sm flex flex-col gap-xs">
          <span class="font-label text-label-sm text-light-on-surface-variant">Per hari aktif</span>
          <span class="font-headline text-title-md text-light-on-surface tabular-nums">${global.SakuStore.formatRupiah(d.avgPerActiveDay)}</span>
          <span class="font-body text-body-sm text-light-on-surface-variant">dari ${d.activeDays} hari aktif</span>
        </div>
      </div>
      ${zeroNote ? `<p class="font-body text-body-sm text-light-on-surface-variant">${zeroNote}</p>` : ''}`);
  }

  function renderForecast(f) {
    const monthLabel = global.SakuStore.formatMonthLabel(f.month);
    let badge;
    if (f.available && f.isFinal) {
      badge = `<span class="ins-pill bg-light-surface border border-light-outline-variant text-light-primary">Final</span>`;
    } else if (f.available) {
      badge = `<span class="ins-pill bg-light-primary-container text-light-on-primary-container">Estimasi</span>`;
    } else {
      badge = '';
    }
    let body;
    if (!f.available) {
      body = `<p class="font-body text-body-sm text-light-on-surface-variant">Perhitungan estimasi belum tersedia untuk bulan ini.</p>`;
    } else if (!f.hasExpense) {
      body = `<p class="font-body text-body-sm text-light-on-surface-variant">Belum ada pengeluaran bulan ini. Estimasi muncul setelah ada transaksi pengeluaran.</p>`;
    } else {
      const rate = global.SakuStore.formatRupiah(f.dailyRate);
      const detail = f.isFinal
        ? `Bulan sudah berakhir — angka ini final, bukan perkiraan.`
        : `${rate}/hari × ${f.totalDays} hari (${f.elapsedDays} hari berjalan, ${f.remainingDays} hari tersisa).`;
      body = `
        <span class="font-headline text-title-lg text-light-on-surface tabular-nums">${global.SakuStore.formatRupiah(f.forecast)}</span>
        <p class="font-body text-body-sm text-light-on-surface-variant">${esc(detail)}</p>
        ${f.isEstimate ? `<p class="font-body text-body-sm text-light-on-surface-variant">Angka perkiraan berdasarkan rata-rata pengeluaran saat ini, bukan angka pasti.</p>` : ''}`;
    }
    return cardWrap(`
      <div class="flex items-center justify-between gap-sm">
        <div class="min-w-0">
          <h3 class="font-headline text-title-sm text-light-on-surface">Estimasi Akhir Bulan</h3>
          <p class="font-body text-body-sm text-light-on-surface-variant">${esc(monthLabel)}</p>
        </div>
        ${badge}
      </div>
      <div class="flex flex-col gap-xs">${body}</div>`);
  }

  function render() {
    if (!mountEl || !global.SakuInsightsService) return;
    const data = global.SakuInsightsService.getInsights(activePeriod);
    const chips = `
      <div class="ins-chips bg-light-surface-container-low border border-light-outline-variant p-xs rounded-lg" role="tablist" aria-label="Filter periode analisis">
        ${PERIOD_OPTIONS.map(opt => {
          const active = opt.key === activePeriod;
          return `<button type="button" role="tab" aria-selected="${active}" data-period="${opt.key}" class="tap-scale ins-chip ${active ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface-variant'}">${opt.label}</button>`;
        }).join('')}
      </div>`;
    mountEl.innerHTML = chips + renderSpending(data) + renderComparison(data.comparison) + renderDaily(data) + renderForecast(data.forecast);
  }

  function mount(el) {
    mountEl = el;
    if (!mountEl) return;
    if (!bound) {
      bound = true;
      mountEl.addEventListener('click', e => {
        const btn = e.target.closest('[data-period]');
        if (!btn) return;
        activePeriod = btn.getAttribute('data-period');
        render();
      });
      global.addEventListener('pageshow', () => render());
    }
    render();
  }

  function setPeriod(key) {
    if (PERIOD_OPTIONS.some(o => o.key === key)) activePeriod = key;
    render();
  }

  global.SakuInsightsUI = { mount, render, setPeriod, getPeriod: () => activePeriod };
})(window);
