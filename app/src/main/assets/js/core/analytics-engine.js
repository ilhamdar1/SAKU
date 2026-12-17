(function (global) {
  'use strict';

  const PERIODS = ['this-month', 'last-month', 'last-3-months', 'this-year'];

  function toUTC(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    const y = +m[1], mo = +m[2] - 1, d = +m[3];
    const ms = Date.UTC(y, mo, d);
    const dt = new Date(ms);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo || dt.getUTCDate() !== d) return null;
    return ms;
  }

  function fromUTC(ms) {
    const d = new Date(ms);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function validDate(iso) {
    return toUTC(iso) !== null;
  }

  function daysBetweenInclusive(startISO, endISO) {
    const a = toUTC(startISO), b = toUTC(endISO);
    if (a === null || b === null || b < a) return 0;
    return Math.round((b - a) / 86400000) + 1;
  }

  function daysInMonth(ym) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
    if (!m) return 0;
    return new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate();
  }

  function monthKey(iso) {
    return validDate(iso) ? String(iso).slice(0, 7) : '';
  }

  function shiftMonth(ym, delta) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
    if (!m) return '';
    const d = new Date(Date.UTC(+m[1], +m[2] - 1 + delta, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  function monthRange(ym) {
    return { start: `${ym}-01`, end: `${ym}-${String(daysInMonth(ym)).padStart(2, '0')}` };
  }

  // Pure: period windows are calendar-based and clipped to today for elapsed metrics.
  function resolvePeriod(key, todayISO) {
    if (PERIODS.indexOf(key) === -1) key = 'this-month';
    if (!validDate(todayISO)) todayISO = fromUTC(Date.now());
    const curYM = todayISO.slice(0, 7);
    const year = todayISO.slice(0, 4);
    let start, end;
    if (key === 'last-month') {
      const prev = shiftMonth(curYM, -1);
      ({ start, end } = monthRange(prev));
    } else if (key === 'last-3-months') {
      start = monthRange(shiftMonth(curYM, -2)).start;
      end = monthRange(curYM).end;
    } else if (key === 'this-year') {
      start = `${year}-01-01`;
      end = `${year}-12-31`;
    } else {
      ({ start, end } = monthRange(curYM));
    }
    const effectiveEnd = end < todayISO ? end : todayISO;
    const elapsedDays = daysBetweenInclusive(start, effectiveEnd);
    const totalDays = daysBetweenInclusive(start, end);
    return {
      key,
      start,
      end,
      effectiveEnd,
      elapsedDays,
      totalDays,
      isComplete: end <= todayISO,
      currentMonth: curYM
    };
  }

  function isValidExpense(tx) {
    return !!tx && tx.type === 'expense' && Number.isFinite(Number(tx.amount)) && Number(tx.amount) > 0 && validDate(tx.date);
  }

  function inRange(tx, startISO, endISO) {
    return validDate(tx && tx.date) && (!startISO || tx.date >= startISO) && (!endISO || tx.date <= endISO);
  }

  function categoryOf(tx) {
    const c = typeof tx.category === 'string' ? tx.category.trim() : '';
    return c || 'Lainnya';
  }

  function sumExpenses(txs, startISO, endISO) {
    let total = 0;
    (txs || []).forEach(tx => {
      if (isValidExpense(tx) && inRange(tx, startISO, endISO)) total += Number(tx.amount);
    });
    return total;
  }

  // A. Spending analysis: expenses only, grouped by category, sorted largest first.
  function spendingByCategory(txs, startISO, endISO) {
    let total = 0;
    const map = Object.create(null); // null-proto: a category named "constructor" must not hit Object.prototype
    (txs || []).forEach(tx => {
      if (!isValidExpense(tx) || !inRange(tx, startISO, endISO)) return;
      const amount = Number(tx.amount);
      const cat = categoryOf(tx);
      map[cat] = (map[cat] || 0) + amount;
      total += amount;
    });
    const items = Object.keys(map).map(category => {
      const amount = map[category];
      return { category, amount, pct: total > 0 ? (amount / total) * 100 : 0 };
    }).sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
    return { total, items };
  }

  // B. Month-over-month comparison. `todayISO` clips the current month so this card
  // never counts transactions dated in the future that the spending card ignores.
  function monthlyComparison(txs, currentYM, previousYM, todayISO) {
    const curRange = monthRange(currentYM);
    const prevRange = monthRange(previousYM);
    const curEnd = validDate(todayISO) && todayISO < curRange.end ? todayISO : curRange.end;
    const cur = spendingByCategory(txs, curRange.start, curEnd);
    const prev = spendingByCategory(txs, prevRange.start, prevRange.end);
    const prevMap = Object.create(null);
    prev.items.forEach(it => { prevMap[it.category] = it.amount; });
    const curMap = Object.create(null);
    cur.items.forEach(it => { curMap[it.category] = it.amount; });
    const cats = Array.from(new Set(cur.items.map(i => i.category).concat(prev.items.map(i => i.category))));
    const drivers = cats.map(category => {
      const current = curMap[category] || 0;
      const previous = prevMap[category] || 0;
      const delta = current - previous;
      return {
        category,
        current,
        previous,
        delta,
        pctChange: previous > 0 ? (delta / previous) * 100 : null
      };
    }).filter(d => d.delta !== 0)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.current - a.current);

    const available = prev.total > 0;
    const deltaAmount = available ? cur.total - prev.total : null;
    const deltaPct = available ? (deltaAmount / prev.total) * 100 : null;
    const direction = !available ? 'no-baseline' : deltaAmount > 0 ? 'up' : deltaAmount < 0 ? 'down' : 'same';
    return {
      currentMonth: currentYM,
      previousMonth: previousYM,
      currentTotal: cur.total,
      previousTotal: prev.total,
      available,
      deltaAmount,
      deltaPct,
      direction,
      drivers: available ? drivers : []
    };
  }

  // C. Daily averages over the selected period, clipped to today.
  function dailyAverages(txs, startISO, endISO, todayISO) {
    if (!validDate(todayISO)) todayISO = fromUTC(Date.now());
    const clippedEnd = endISO && endISO < todayISO ? endISO : todayISO;
    const calendarDays = daysBetweenInclusive(startISO, clippedEnd);
    let totalExpense = 0;
    const activeDates = {};
    if (calendarDays > 0) {
      (txs || []).forEach(tx => {
        if (!isValidExpense(tx) || !inRange(tx, startISO, clippedEnd)) return;
        totalExpense += Number(tx.amount);
        activeDates[tx.date] = true;
      });
    }
    const activeDays = Object.keys(activeDates).length;
    return {
      start: startISO,
      end: clippedEnd,
      totalExpense,
      calendarDays,
      activeDays,
      avgPerCalendarDay: calendarDays > 0 ? totalExpense / calendarDays : 0,
      avgPerActiveDay: activeDays > 0 ? totalExpense / activeDays : 0,
      hasExpense: totalExpense > 0
    };
  }

  const api = {
    PERIODS,
    toUTC,
    fromUTC,
    validDate,
    daysBetweenInclusive,
    daysInMonth,
    monthKey,
    shiftMonth,
    monthRange,
    resolvePeriod,
    spendingByCategory,
    monthlyComparison,
    dailyAverages
  };

  global.SakuAnalytics = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
