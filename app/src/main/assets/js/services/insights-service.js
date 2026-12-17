(function (global) {
  'use strict';

  function core() {
    return { A: global.SakuAnalytics, F: global.SakuForecast };
  }

  // Pure composition; all inputs explicit so it can be tested without the app shell.
  function compute(txs, periodKey, todayISO) {
    const { A, F } = core();
    if (!A || !F) throw new Error('Analytics engines not loaded');
    const period = A.resolvePeriod(periodKey, todayISO);
    const curYM = period.currentMonth;
    const prevYM = A.shiftMonth(curYM, -1);
    return {
      period,
      spending: A.spendingByCategory(txs, period.start, period.effectiveEnd),
      comparison: A.monthlyComparison(txs, curYM, prevYM, todayISO),
      daily: A.dailyAverages(txs, period.start, period.end, todayISO),
      forecast: F.monthForecast(A, txs, curYM, todayISO)
    };
  }

  // App-facing reader: only touches SakuStore getters, never writes.
  function getInsights(periodKey) {
    const todayISO = global.SakuStore.getTodayISO();
    return compute(global.SakuStore.getTransactions(), periodKey, todayISO);
  }

  const api = { compute, getInsights };

  global.SakuInsightsService = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
