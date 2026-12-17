(function (global) {
  'use strict';

  // Linear projection to the end of a period. Always an estimate unless the period is over.
  function linearProjection(opts) {
    const expenseToDate = Math.max(0, Number(opts && opts.expenseToDate) || 0);
    const elapsedDays = Math.max(0, Math.floor(Number(opts && opts.elapsedDays) || 0));
    const totalDays = Math.max(0, Math.floor(Number(opts && opts.totalDays) || 0));
    if (elapsedDays <= 0 || totalDays <= 0 || elapsedDays > totalDays) {
      return { available: false, reason: 'invalid-period', expenseToDate, elapsedDays, totalDays, remainingDays: 0, dailyRate: 0, forecast: 0, isEstimate: true, isFinal: false, hasExpense: false };
    }
    const hasExpense = expenseToDate > 0;
    const isFinal = elapsedDays >= totalDays;
    const remainingDays = totalDays - elapsedDays;
    const dailyRate = expenseToDate / elapsedDays;
    const forecast = isFinal ? expenseToDate : dailyRate * totalDays;
    return {
      available: true,
      reason: isFinal ? 'complete' : 'ok',
      expenseToDate,
      elapsedDays,
      totalDays,
      remainingDays,
      dailyRate,
      forecast,
      isEstimate: !isFinal,
      isFinal,
      hasExpense
    };
  }

  function monthForecast(analytics, txs, ym, todayISO) {
    if (!analytics || !/^\d{4}-\d{2}$/.test(String(ym || ''))) {
      return Object.assign(linearProjection(null), { month: ym });
    }
    const range = analytics.monthRange(ym);
    if (todayISO < range.start) {
      return Object.assign({
        month: ym,
        available: false,
        reason: 'not-started',
        expenseToDate: 0,
        elapsedDays: 0,
        totalDays: analytics.daysBetweenInclusive(range.start, range.end),
        remainingDays: analytics.daysBetweenInclusive(range.start, range.end),
        dailyRate: 0,
        forecast: 0,
        isEstimate: false,
        isFinal: false,
        hasExpense: false
      });
    }
    const elapsedEnd = todayISO > range.end ? range.end : todayISO;
    const elapsedDays = analytics.daysBetweenInclusive(range.start, elapsedEnd);
    const totalDays = analytics.daysBetweenInclusive(range.start, range.end);
    const expenseToDate = analytics.spendingByCategory(txs, range.start, elapsedEnd).total;
    return Object.assign(linearProjection({ expenseToDate, elapsedDays, totalDays }), { month: ym });
  }

  const api = { linearProjection, monthForecast };

  global.SakuForecast = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
