(function (global) {
  'use strict';

  // Pure budget math: usage, alerts, rollover, recommendations, history.
  // No DOM or storage access so it runs in Node tests too.

  const DEFAULT_THRESHOLDS = [50, 80, 100, 110];
  const PERIODS = ['monthly', 'yearly'];

  function num(v) {
    return Math.round(Number(v) || 0);
  }

  function isMonth(v) {
    return typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
  }

  function isDate(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(v + 'T00:00:00Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function monthRange(month) {
    if (!isMonth(month)) return { startDate: '', endDate: '' };
    const y = parseInt(month.slice(0, 4), 10);
    const m = parseInt(month.slice(5, 7), 10);
    return {
      startDate: month + '-01',
      endDate: month + '-' + String(daysInMonth(y, m)).padStart(2, '0')
    };
  }

  function monthOf(dateStr) {
    return isDate(dateStr) ? dateStr.slice(0, 7) : '';
  }

  function shiftMonth(month, delta) {
    if (!isMonth(month)) return '';
    const y = parseInt(month.slice(0, 4), 10);
    const m = parseInt(month.slice(5, 7), 10);
    const d = new Date(Date.UTC(y, m - 1 + (parseInt(delta, 10) || 0), 1));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }

  function normalizeThresholds(v) {
    if (!Array.isArray(v)) return DEFAULT_THRESHOLDS.slice();
    const out = [];
    v.forEach(function (n) {
      const x = Math.round(Number(n));
      if (isFinite(x) && x > 0 && x <= 1000 && out.indexOf(x) < 0) out.push(x);
    });
    if (out.length === 0) return DEFAULT_THRESHOLDS.slice();
    return out.sort(function (a, b) { return a - b; });
  }

  function normalizeNotified(v) {
    const out = {};
    if (!v || typeof v !== 'object') return out;
    Object.keys(v).forEach(function (month) {
      if (!isMonth(month) || !Array.isArray(v[month])) return;
      const list = v[month].filter(function (n) { return typeof n === 'number' && isFinite(n); });
      if (list.length > 0) out[month] = Array.from(new Set(list)).sort(function (a, b) { return a - b; });
    });
    return out;
  }

  // Accepts legacy {category, limit, month} and converts it to the v4 shape.
  function normalizeBudget(b, fallbackMonth) {
    b = b || {};
    const month = isMonth(b.month) ? b.month : (isMonth(fallbackMonth) ? fallbackMonth : '');
    const range = month ? monthRange(month) : { startDate: '', endDate: '' };
    const startDate = isDate(b.startDate) ? b.startDate : range.startDate;
    const endDate = b.endDate === '' ? '' : (isDate(b.endDate) ? b.endDate : range.endDate);
    return {
      id: typeof b.id === 'string' ? b.id : '',
      categoryId: typeof b.categoryId === 'string' && b.categoryId
        ? b.categoryId
        : (typeof b.category === 'string' && b.category ? b.category : 'Lainnya'),
      amount: Math.max(0, num(b.amount !== undefined ? b.amount : b.limit)),
      period: PERIODS.indexOf(b.period) >= 0 ? b.period : 'monthly',
      startDate: startDate,
      endDate: endDate,
      rollover: !!b.rollover,
      thresholds: normalizeThresholds(b.thresholds),
      notified: normalizeNotified(b.notified),
      createdAt: isDate(b.createdAt) ? b.createdAt : ''
    };
  }

  function validateBudget(b) {
    if (!b || typeof b !== 'object') return { ok: false, reason: 'Anggaran tidak valid.' };
    if (typeof b.categoryId !== 'string' || !b.categoryId.trim()) {
      return { ok: false, reason: 'Kategori anggaran wajib diisi.' };
    }
    if (typeof b.amount !== 'number' || !isFinite(b.amount) || b.amount <= 0) {
      return { ok: false, reason: 'Nominal anggaran harus lebih dari Rp0.' };
    }
    if (PERIODS.indexOf(b.period) < 0) return { ok: false, reason: 'Periode anggaran tidak dikenal.' };
    if (!isDate(b.startDate)) return { ok: false, reason: 'Tanggal mulai anggaran tidak valid.' };
    if (b.endDate !== '' && (!isDate(b.endDate) || b.endDate < b.startDate)) {
      return { ok: false, reason: 'Tanggal akhir anggaran tidak valid.' };
    }
    if (b.thresholds !== undefined) {
      if (!Array.isArray(b.thresholds) || b.thresholds.length === 0) {
        return { ok: false, reason: 'Ambang peringatan tidak valid.' };
      }
      for (let i = 0; i < b.thresholds.length; i++) {
        const x = Number(b.thresholds[i]);
        if (!isFinite(x) || x <= 0 || x > 1000) {
          return { ok: false, reason: 'Ambang peringatan harus angka 1-1000.' };
        }
      }
    }
    return { ok: true };
  }

  function isActiveInMonth(budget, month) {
    if (!budget || !isMonth(month) || !isDate(budget.startDate)) return false;
    const r = monthRange(month);
    if (budget.startDate > r.endDate) return false;
    if (budget.endDate && budget.endDate < r.startDate) return false;
    return true;
  }

  function activeBudgets(budgets, month) {
    return (budgets || []).filter(function (b) { return isActiveInMonth(b, month); });
  }

  function spentFor(budget, transactions, month) {
    if (!isActiveInMonth(budget, month)) return 0;
    const r = monthRange(month);
    const from = budget.startDate > r.startDate ? budget.startDate : r.startDate;
    const endBound = budget.endDate && budget.endDate < r.endDate ? budget.endDate : r.endDate;
    let total = 0;
    (transactions || []).forEach(function (t) {
      if (!t || t.type !== 'expense' || t.category !== budget.categoryId) return;
      if (typeof t.date !== 'string') return;
      if (t.date < from || t.date > endBound) return;
      total += num(t.amount);
    });
    return total;
  }

  // Rollover is derived from the previous month's leftover, never written back into
  // the stored amount, so recalculating or re-reading can not double count.
  function effectiveBudget(budget, transactions, month) {
    if (!isActiveInMonth(budget, month)) return 0;
    const base = Math.max(0, num(budget.amount));
    if (!budget.rollover || budget.period !== 'monthly') return base;
    const startMonth = monthOf(budget.startDate);
    if (!startMonth || month <= startMonth) return base;
    let effective = base;
    let cur = startMonth;
    let guard = 0;
    while (cur < month && guard < 240) {
      const spent = spentFor(budget, transactions, cur);
      const leftover = Math.max(0, effective - spent);
      effective = base + leftover;
      cur = shiftMonth(cur, 1);
      guard++;
    }
    return effective;
  }

  function usage(spent, limit) {
    const s = Math.max(0, num(spent));
    const l = Math.max(0, num(limit));
    const rawPct = l > 0 ? (s / l) * 100 : (s > 0 ? 100 : 0);
    return {
      spent: s,
      limit: l,
      pct: Math.round(rawPct),
      rawPct: rawPct,
      remaining: Math.max(0, l - s),
      over: s > l,
      full: l > 0 && s >= l
    };
  }

  function crossedThresholds(spent, limit, thresholds) {
    const list = normalizeThresholds(thresholds);
    const l = Math.max(0, num(limit));
    const s = Math.max(0, num(spent));
    if (l <= 0) return s > 0 ? [100] : [];
    const rawPct = (s / l) * 100;
    const out = list.filter(function (t) { return rawPct >= t; });
    if (rawPct > 100 && out.indexOf(100) < 0) out.push(100);
    return out.sort(function (a, b) { return a - b; });
  }

  function pendingAlerts(budget, spent, effectiveAmount, month) {
    const notified = budget && budget.notified && Array.isArray(budget.notified[month])
      ? budget.notified[month]
      : [];
    const crossed = crossedThresholds(spent, effectiveAmount, budget ? budget.thresholds : null);
    return crossed.filter(function (t) { return notified.indexOf(t) < 0; });
  }

  function markNotified(budget, month, thresholds) {
    const prev = budget && budget.notified && Array.isArray(budget.notified[month])
      ? budget.notified[month]
      : [];
    const merged = Array.from(new Set(prev.concat(thresholds || []))).sort(function (a, b) { return a - b; });
    const notified = Object.assign({}, (budget && budget.notified) || {});
    notified[month] = merged;
    return Object.assign({}, budget, { notified: notified });
  }

  function summary(budgets, transactions, month) {
    const items = activeBudgets(budgets, month).map(function (b) {
      const amount = effectiveBudget(b, transactions, month);
      const spent = spentFor(b, transactions, month);
      const u = usage(spent, amount);
      return {
        id: b.id,
        categoryId: b.categoryId,
        budget: b,
        amount: amount,
        baseAmount: b.amount,
        rolloverAmount: Math.max(0, amount - b.amount),
        rollover: !!b.rollover,
        spent: spent,
        pct: u.pct,
        rawPct: u.rawPct,
        remaining: u.remaining,
        over: u.over,
        alerts: pendingAlerts(b, spent, amount, month)
      };
    });
    let totalBudget = 0;
    let totalSpent = 0;
    items.forEach(function (i) { totalBudget += i.amount; totalSpent += i.spent; });
    const totalPct = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;

    let mostOverrun = null;
    items.forEach(function (i) {
      if (!i.over) return;
      const overAmount = i.spent - i.amount;
      if (!mostOverrun || overAmount > mostOverrun.overAmount ||
        (overAmount === mostOverrun.overAmount && i.pct > mostOverrun.pct)) {
        mostOverrun = {
          id: i.id,
          categoryId: i.categoryId,
          amount: i.amount,
          spent: i.spent,
          pct: i.pct,
          overAmount: overAmount
        };
      }
    });

    return {
      month: month,
      items: items,
      totalBudget: totalBudget,
      totalSpent: totalSpent,
      totalPct: totalPct,
      totalRemaining: Math.max(0, totalBudget - totalSpent),
      mostOverrun: mostOverrun
    };
  }

  function history(budgets, transactions, endMonth, count) {
    const n = Math.max(1, Math.min(24, parseInt(count, 10) || 6));
    if (!isMonth(endMonth)) return [];
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const m = shiftMonth(endMonth, -i);
      const s = summary(budgets, transactions, m);
      out.push({
        month: m,
        budget: s.totalBudget,
        spent: s.totalSpent,
        pct: s.totalPct,
        overCount: s.items.filter(function (x) { return x.over; }).length,
        mostOverrun: s.mostOverrun
      });
    }
    return out;
  }

  function trend(hist) {
    if (!Array.isArray(hist) || hist.length < 2) {
      return { direction: 'flat', deltaPct: 0, deltaAmount: 0 };
    }
    const last = hist[hist.length - 1];
    const prev = hist[hist.length - 2];
    const deltaAmount = last.spent - prev.spent;
    if (prev.spent <= 0) {
      return {
        direction: last.spent > 0 ? 'up' : 'flat',
        deltaPct: last.spent > 0 ? 100 : 0,
        deltaAmount: deltaAmount
      };
    }
    return {
      direction: deltaAmount > 0 ? 'up' : deltaAmount < 0 ? 'down' : 'flat',
      deltaPct: Math.round((deltaAmount / prev.spent) * 100),
      deltaAmount: deltaAmount
    };
  }

  // Suggestion only: average spend of the 3 months before targetMonth.
  function recommendation(transactions, categoryId, targetMonth) {
    if (!isMonth(targetMonth)) return { months: [], total: 0, average: 0, basedOn: 3 };
    const months = [shiftMonth(targetMonth, -3), shiftMonth(targetMonth, -2), shiftMonth(targetMonth, -1)];
    let total = 0;
    const rows = months.map(function (m) {
      let spent = 0;
      (transactions || []).forEach(function (t) {
        if (!t || t.type !== 'expense' || t.category !== categoryId) return;
        if (typeof t.date !== 'string' || !t.date.startsWith(m)) return;
        spent += num(t.amount);
      });
      total += spent;
      return { month: m, spent: spent };
    });
    return { months: rows, total: total, average: Math.round(total / 3), basedOn: 3 };
  }

  const api = {
    DEFAULT_THRESHOLDS: DEFAULT_THRESHOLDS,
    PERIODS: PERIODS,
    isDate: isDate,
    isMonth: isMonth,
    monthOf: monthOf,
    monthRange: monthRange,
    shiftMonth: shiftMonth,
    normalizeThresholds: normalizeThresholds,
    normalizeNotified: normalizeNotified,
    normalizeBudget: normalizeBudget,
    validateBudget: validateBudget,
    isActiveInMonth: isActiveInMonth,
    activeBudgets: activeBudgets,
    spentFor: spentFor,
    effectiveBudget: effectiveBudget,
    usage: usage,
    crossedThresholds: crossedThresholds,
    pendingAlerts: pendingAlerts,
    markNotified: markNotified,
    summary: summary,
    history: history,
    trend: trend,
    recommendation: recommendation
  };

  global.SakuBudgetEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
