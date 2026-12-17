// Run: node tests/phase2-insights.test.js  (no device or browser needed)
'use strict';
const assert = require('node:assert');
const path = require('node:path');

const assets = path.join(__dirname, '..', 'app', 'src', 'main', 'assets');
globalThis.SakuAnalytics = require(path.join(assets, 'js', 'core', 'analytics-engine.js'));
globalThis.SakuForecast = require(path.join(assets, 'js', 'core', 'forecast-engine.js'));
const Analytics = globalThis.SakuAnalytics;
const Forecast = globalThis.SakuForecast;
const Service = require(path.join(assets, 'js', 'services', 'insights-service.js'));

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('ok - ' + name);
}
const exp = (amount, category, date) => ({ type: 'expense', amount, category, date });
const inc = (amount, category, date) => ({ type: 'income', amount, category, date });
const sum = items => items.reduce((a, b) => a + b.amount, 0);

test('spending: groups expenses, ignores income, sorted desc, percentages sum to 100', () => {
  const txs = [
    exp(750000, 'Makanan', '2026-12-02'),
    exp(375000, 'Transportasi', '2026-12-03'),
    exp(225000, 'Hiburan', '2026-12-04'),
    exp(150000, 'Lainnya', '2026-12-05'),
    exp(100000, 'Makanan', '2026-12-06'),
    inc(5000000, 'Gaji', '2026-12-01'),
    inc(200000, 'Makanan', '2026-12-07')
  ];
  const res = Analytics.spendingByCategory(txs, '2026-12-01', '2026-12-31');
  assert.strictEqual(res.total, 1600000);
  assert.strictEqual(sum(res.items), res.total);
  assert.strictEqual(res.items[0].category, 'Makanan');
  assert.strictEqual(res.items[0].amount, 850000);
  assert.ok(res.items[0].amount > res.items[1].amount);
  const pctSum = res.items.reduce((a, b) => a + b.pct, 0);
  assert.ok(Math.abs(pctSum - 100) < 1e-9);
  assert.ok(!res.items.some(it => it.category === 'Gaji'));
});

test('spending: empty state, missing category, invalid amount, date window boundaries', () => {
  assert.deepStrictEqual(Analytics.spendingByCategory([], '2026-12-01', '2026-12-31'), { total: 0, items: [] });
  assert.deepStrictEqual(Analytics.spendingByCategory([inc(100, 'Gaji', '2026-12-01')], '2026-12-01', '2026-12-31'), { total: 0, items: [] });
  const res = Analytics.spendingByCategory([
    exp(1000, '', '2026-12-01'),
    exp(2000, 'Makanan', '2026-12-31'),
    exp(9999, 'Makanan', '2026-11-30'),
    exp(9999, 'Makanan', '2027-01-01'),
    exp(0, 'Makanan', '2026-12-10'),
    { type: 'expense', amount: 'abc', category: 'Makanan', date: '2026-12-10' },
    { type: 'expense', amount: 100, category: 'Makanan', date: '2026-02-30' }
  ], '2026-12-01', '2026-12-31');
  assert.strictEqual(res.total, 3000);
  assert.deepStrictEqual(res.items.map(i => i.category).sort(), ['Lainnya', 'Makanan']);
});

test('comparison: +20% example and biggest category driver', () => {
  const txs = [
    exp(1000000, 'Makanan', '2026-11-10'),
    exp(1200000, 'Makanan', '2026-12-10')
  ];
  const cmp = Analytics.monthlyComparison(txs, '2026-12', '2026-11');
  assert.strictEqual(cmp.available, true);
  assert.strictEqual(cmp.currentTotal, 1200000);
  assert.strictEqual(cmp.previousTotal, 1000000);
  assert.strictEqual(cmp.deltaAmount, 200000);
  assert.ok(Math.abs(cmp.deltaPct - 20) < 1e-9);
  assert.strictEqual(cmp.direction, 'up');
  assert.strictEqual(cmp.drivers[0].category, 'Makanan');
  assert.strictEqual(cmp.drivers[0].delta, 200000);
});

test('comparison: no previous data avoids divide-by-zero', () => {
  const cmp = Analytics.monthlyComparison([exp(50000, 'Makanan', '2026-12-02')], '2026-12', '2026-11');
  assert.strictEqual(cmp.available, false);
  assert.strictEqual(cmp.deltaPct, null);
  assert.strictEqual(cmp.deltaAmount, null);
  assert.strictEqual(cmp.direction, 'no-baseline');
  assert.deepStrictEqual(cmp.drivers, []);
  // Previous month had income only: still no expense baseline
  const cmp2 = Analytics.monthlyComparison([exp(50000, 'Makanan', '2026-12-02'), inc(900000, 'Gaji', '2026-11-01')], '2026-12', '2026-11');
  assert.strictEqual(cmp2.available, false);
});

test('comparison: drivers identify new, removed, and changed categories sorted by impact', () => {
  const txs = [
    exp(300000, 'Makanan', '2026-11-05'), exp(500000, 'Makanan', '2026-12-05'),
    exp(100000, 'Hiburan', '2026-11-05'),
    exp(80000, 'Tagihan', '2026-12-05')
  ];
  const cmp = Analytics.monthlyComparison(txs, '2026-12', '2026-11');
  assert.strictEqual(cmp.previousTotal, 400000);
  assert.strictEqual(cmp.currentTotal, 580000);
  assert.ok(Math.abs(cmp.deltaPct - 45) < 1e-9);
  assert.strictEqual(cmp.drivers[0].category, 'Makanan');
  assert.strictEqual(cmp.drivers.find(d => d.category === 'Hiburan').delta, -100000);
  assert.strictEqual(cmp.drivers.find(d => d.category === 'Tagihan').pctChange, null);
});

test('daily averages: calendar days vs active days, clipped to today', () => {
  const txs = [
    exp(100000, 'Makanan', '2026-12-01'),
    exp(50000, 'Makanan', '2026-12-01'),
    exp(90000, 'Transportasi', '2026-12-03'),
    inc(500000, 'Gaji', '2026-12-02')
  ];
  const d = Analytics.dailyAverages(txs, '2026-12-01', '2026-12-31', '2026-12-10');
  assert.strictEqual(d.totalExpense, 240000);
  assert.strictEqual(d.calendarDays, 10);
  assert.strictEqual(d.activeDays, 2);
  assert.strictEqual(d.avgPerCalendarDay, 24000);
  assert.strictEqual(d.avgPerActiveDay, 120000);
  const empty = Analytics.dailyAverages([], '2026-12-01', '2026-12-31', '2026-12-10');
  assert.strictEqual(empty.avgPerCalendarDay, 0);
  assert.strictEqual(empty.avgPerActiveDay, 0);
  assert.strictEqual(empty.hasExpense, false);
});

test('forecast: linear projection is labelled estimate', () => {
  const f = Forecast.linearProjection({ expenseToDate: 500000, elapsedDays: 10, totalDays: 30 });
  assert.strictEqual(f.available, true);
  assert.strictEqual(f.forecast, 1500000);
  assert.strictEqual(f.isEstimate, true);
  assert.strictEqual(f.isFinal, false);
  assert.strictEqual(f.remainingDays, 20);
  assert.strictEqual(f.dailyRate, 50000);
});

test('forecast: guards zero elapsed, zero expense, completed month', () => {
  const bad = Forecast.linearProjection({ expenseToDate: 100, elapsedDays: 0, totalDays: 30 });
  assert.strictEqual(bad.available, false);
  const zero = Forecast.linearProjection({ expenseToDate: 0, elapsedDays: 10, totalDays: 30 });
  assert.strictEqual(zero.available, true);
  assert.strictEqual(zero.forecast, 0);
  assert.strictEqual(zero.hasExpense, false);
  const done = Forecast.linearProjection({ expenseToDate: 700, elapsedDays: 31, totalDays: 31 });
  assert.strictEqual(done.isFinal, true);
  assert.strictEqual(done.isEstimate, false);
  assert.strictEqual(done.forecast, 700);
  const m = Forecast.monthForecast(Analytics, [exp(100000, 'Makanan', '2026-12-05')], '2026-12', '2026-12-10');
  assert.strictEqual(m.elapsedDays, 10);
  assert.strictEqual(m.totalDays, 31);
  assert.ok(Math.abs(m.forecast - 310000) < 1e-9);
});

test('periods: calendar windows and elapsed days', () => {
  const p1 = Analytics.resolvePeriod('this-month', '2026-12-17');
  assert.deepStrictEqual([p1.start, p1.end, p1.effectiveEnd, p1.elapsedDays, p1.totalDays], ['2026-12-01', '2026-12-31', '2026-12-17', 17, 31]);
  const p2 = Analytics.resolvePeriod('last-month', '2026-01-10');
  assert.deepStrictEqual([p2.start, p2.end, p2.effectiveEnd, p2.elapsedDays, p2.isComplete], ['2025-12-01', '2025-12-31', '2025-12-31', 31, true]);
  const p3 = Analytics.resolvePeriod('last-3-months', '2026-01-15');
  assert.deepStrictEqual([p3.start, p3.end, p3.effectiveEnd, p3.elapsedDays], ['2025-11-01', '2026-01-31', '2026-01-15', 76]);
  const p4 = Analytics.resolvePeriod('this-year', '2026-12-17');
  assert.deepStrictEqual([p4.start, p4.end, p4.effectiveEnd, p4.elapsedDays, p4.totalDays], ['2026-01-01', '2026-12-31', '2026-12-17', 351, 365]);
});

test('service.compute: composes all insights from actual data only (pure)', () => {
  const txs = [
    inc(2000000, 'Gaji', '2026-12-01'),
    exp(500000, 'Makanan', '2026-12-01'),
    exp(250000, 'Transportasi', '2026-12-05'),
    exp(900000, 'Makanan', '2026-11-10'),
    exp(100000, 'Hiburan', '2026-11-11')
  ];
  const snapshot = JSON.stringify(txs);
  const ins = Service.compute(txs, 'this-month', '2026-12-10');
  assert.strictEqual(JSON.stringify(txs), snapshot, 'input must not be mutated');
  assert.strictEqual(ins.spending.total, 750000);
  assert.strictEqual(sum(ins.spending.items), 750000);
  assert.strictEqual(ins.comparison.currentTotal, 750000);
  assert.strictEqual(ins.comparison.previousTotal, 1000000);
  assert.ok(Math.abs(ins.comparison.deltaPct + 25) < 1e-9);
  assert.strictEqual(ins.daily.calendarDays, 10);
  assert.strictEqual(ins.daily.activeDays, 2);
  assert.strictEqual(ins.forecast.expenseToDate, 750000);
  assert.strictEqual(ins.forecast.elapsedDays, 10);
  assert.ok(Math.abs(ins.forecast.forecast - 2325000) < 1e-9);
});

test('comparison: future-dated transactions stay out of the current month total', () => {
  const txs = [
    exp(100000, 'Makanan', '2026-12-10'),
    exp(900000, 'Makanan', '2026-12-25'), // dated after today
    exp(500000, 'Makanan', '2026-11-10')
  ];
  const cmp = Analytics.monthlyComparison(txs, '2026-12', '2026-11', '2026-12-17');
  assert.strictEqual(cmp.currentTotal, 100000);
  assert.strictEqual(cmp.drivers.find(d => d.category === 'Makanan').delta, -400000);
  // A finished month is never clipped.
  const past = Analytics.monthlyComparison(txs, '2026-11', '2026-10', '2026-12-17');
  assert.strictEqual(past.currentTotal, 500000);
});

test('spending: category names that collide with Object.prototype stay numeric', () => {
  const res = Analytics.spendingByCategory([
    exp(100, 'constructor', '2026-12-01'),
    exp(200, '__proto__', '2026-12-01'),
    exp(300, 'Makanan', '2026-12-01')
  ], '2026-12-01', '2026-12-31');
  assert.strictEqual(res.total, 600);
  assert.strictEqual(sum(res.items), 600);
  res.items.forEach(it => assert.strictEqual(typeof it.amount, 'number'));
  const cmp = Analytics.monthlyComparison([
    exp(100, 'toString', '2026-11-01'),
    exp(300, 'Makanan', '2026-12-01')
  ], '2026-12', '2026-11', '2026-12-17');
  assert.strictEqual(cmp.previousTotal, 100);
  assert.strictEqual(cmp.currentTotal, 300);
  assert.ok(cmp.drivers.every(d => typeof d.current === 'number' && typeof d.previous === 'number'));
});

test('service.compute: defaults the date instead of crashing when today is omitted', () => {
  const ins = Service.compute([], 'this-month');
  assert.ok(/^\d{4}-\d{2}$/.test(ins.period.currentMonth));
  assert.strictEqual(ins.spending.total, 0);
});

console.log(`\n${passed} tests passed`);
