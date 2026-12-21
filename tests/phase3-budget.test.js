// Run: node tests/phase3-budget.test.js  (no device or browser needed)
'use strict';
const assert = require('node:assert');
const path = require('node:path');

const assets = path.join(__dirname, '..', 'app', 'src', 'main', 'assets');

const mem = {};
globalThis.localStorage = {
  getItem: k => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: k => { delete mem[k]; }
};
globalThis.window = globalThis;

require(path.join(assets, 'saku-store.js'));
require(path.join(assets, 'saku-backup.js'));
const E = require(path.join(assets, 'js', 'core', 'budget-engine.js'));
const Store = globalThis.SakuStore;
const Backup = globalThis.SakuBackup;

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('ok - ' + name);
}
function clear() {
  Object.keys(mem).forEach(k => delete mem[k]);
}

const budget = (extra) => Object.assign({
  id: 'b1', categoryId: 'Makanan', amount: 1000000, period: 'monthly',
  startDate: '2026-10-01', endDate: '', rollover: false,
  thresholds: [50, 80, 100, 110], notified: {}, createdAt: '2026-10-01'
}, extra || {});
const expense = (date, amount, category, extra) => Object.assign({
  id: 'tx_' + date + '_' + amount, type: 'expense', amount, category, date, time: '12:00', note: ''
}, extra || {});

test('normalizeBudget accepts legacy shape and fills defaults', () => {
  const b = E.normalizeBudget({ category: 'Makanan', limit: 750000, month: '2026-11' });
  assert.strictEqual(b.categoryId, 'Makanan');
  assert.strictEqual(b.amount, 750000);
  assert.strictEqual(b.period, 'monthly');
  assert.strictEqual(b.startDate, '2026-11-01');
  assert.strictEqual(b.endDate, '2026-11-30');
  assert.strictEqual(b.rollover, false);
  assert.deepStrictEqual(b.thresholds, [50, 80, 100, 110]);
  assert.deepStrictEqual(b.notified, {});
  assert.strictEqual(E.normalizeBudget({ categoryId: 'X', amount: 100, startDate: '2026-02-01', endDate: '' }).endDate, '');
  assert.deepStrictEqual(E.normalizeThresholds([80, 'x', 1200, 0, 50, 80, 110]), [50, 80, 110]);
  assert.deepStrictEqual(E.normalizeThresholds([]), [50, 80, 100, 110]);
});

test('validateBudget rejects bad records', () => {
  assert.strictEqual(E.validateBudget(budget()).ok, true);
  assert.strictEqual(E.validateBudget(budget({ categoryId: '' })).ok, false);
  assert.strictEqual(E.validateBudget(budget({ amount: 0 })).ok, false);
  assert.strictEqual(E.validateBudget(budget({ amount: '100' })).ok, false);
  assert.strictEqual(E.validateBudget(budget({ period: 'weekly' })).ok, false);
  assert.strictEqual(E.validateBudget(budget({ startDate: '2026-02-30' })).ok, false);
  assert.strictEqual(E.validateBudget(budget({ endDate: '2026-09-30' })).ok, false);
  assert.strictEqual(E.validateBudget(budget({ thresholds: [] })).ok, false);
  assert.strictEqual(E.validateBudget(budget({ thresholds: [0] })).ok, false);
  assert.strictEqual(E.validateBudget(budget({ thresholds: [1500] })).ok, false);
  assert.strictEqual(E.validateBudget(budget({ endDate: '2026-12-31' })).ok, true);
  assert.strictEqual(E.validateBudget(null).ok, false);
});

test('isActiveInMonth and spentFor respect startDate/endDate bounds', () => {
  const b = budget({ startDate: '2026-11-15', endDate: '2026-12-10' });
  assert.strictEqual(E.isActiveInMonth(b, '2026-10'), false);
  assert.strictEqual(E.isActiveInMonth(b, '2026-11'), true);
  assert.strictEqual(E.isActiveInMonth(b, '2026-12'), true);
  assert.strictEqual(E.isActiveInMonth(b, '2027-01'), false);
  const txs = [
    expense('2026-11-14', 100, 'Makanan'),
    expense('2026-11-15', 200, 'Makanan'),
    expense('2026-11-30', 300, 'Makanan'),
    expense('2026-11-20', 400, 'Transportasi'),
    { id: 'inc', type: 'income', amount: 500, category: 'Makanan', date: '2026-11-20' },
    expense('2026-12-05', 600, 'Makanan'),
    expense('2026-12-11', 700, 'Makanan')
  ];
  assert.strictEqual(E.spentFor(b, txs, '2026-11'), 500);
  assert.strictEqual(E.spentFor(b, txs, '2026-12'), 600);
  assert.strictEqual(E.spentFor(b, txs, '2026-10'), 0);
});

test('usage and thresholds: 50/80/100/110 plus custom list', () => {
  assert.deepStrictEqual(E.usage(0, 0), { spent: 0, limit: 0, pct: 0, rawPct: 0, remaining: 0, over: false, full: false });
  assert.strictEqual(E.usage(900000, 1000000).pct, 90);
  assert.strictEqual(E.usage(1200000, 1000000).over, true);
  assert.strictEqual(E.usage(1200000, 1000000).remaining, 0);
  assert.deepStrictEqual(E.crossedThresholds(450000, 1000000, null), []);
  assert.deepStrictEqual(E.crossedThresholds(500000, 1000000, null), [50]);
  assert.deepStrictEqual(E.crossedThresholds(820000, 1000000, null), [50, 80]);
  assert.deepStrictEqual(E.crossedThresholds(1000000, 1000000, null), [50, 80, 100]);
  assert.deepStrictEqual(E.crossedThresholds(1100000, 1000000, null), [50, 80, 100, 110]);
  assert.deepStrictEqual(E.crossedThresholds(700000, 1000000, [70, 90]), [70]);
  assert.strictEqual(E.usage(1300000, 1000000).pct, 130);
});

test('pendingAlerts and markNotified persist per month without repeating alerts', () => {
  clear();
  const saved = Store.saveBudget(budget({ notified: {} }));
  // 620k of 1M => 62% crosses 50 only.
  Store.addTransaction({ type: 'expense', amount: 620000, category: 'Makanan', date: '2026-12-05', walletId: Store.getWallets()[0].id });
  let list = Store.getBudgets();
  let s = E.summary(list, Store.getTransactions(), '2026-12');
  assert.deepStrictEqual(s.items[0].alerts, [50]);
  const marked = E.markNotified(list[0], '2026-12', s.items[0].alerts);
  Store.saveBudget(marked);
  list = Store.getBudgets();
  assert.deepStrictEqual(list[0].notified['2026-12'], [50]);
  assert.strictEqual(list[0].id, saved.id);
  assert.deepStrictEqual(E.pendingAlerts(list[0], 620000, 1000000, '2026-12'), []);
  // Now above 80 => only 80 is new.
  Store.addTransaction({ type: 'expense', amount: 200000, category: 'Makanan', date: '2026-12-06', walletId: Store.getWallets()[0].id });
  s = E.summary(Store.getBudgets(), Store.getTransactions(), '2026-12');
  assert.deepStrictEqual(s.items[0].alerts, [80]);
  // A fresh month resets alerts even though the month key is absent.
  s = E.summary(Store.getBudgets(), Store.getTransactions(), '2027-01');
  assert.deepStrictEqual(s.items[0].alerts, []);
  assert.deepStrictEqual(list[0].notified['2026-12'], [50]);
});

test('rollover chains leftover from previous months without writing it back', () => {
  clear();
  const b = Store.saveBudget(budget({ amount: 1000000, rollover: true, startDate: '2026-10-01' }));
  const w = Store.getWallets()[0].id;
  Store.addTransaction({ type: 'expense', amount: 400000, category: 'Makanan', date: '2026-10-10', walletId: w });
  Store.addTransaction({ type: 'expense', amount: 900000, category: 'Makanan', date: '2026-11-10', walletId: w });
  Store.addTransaction({ type: 'expense', amount: 1300000, category: 'Makanan', date: '2026-12-10', walletId: w });
  const txs = Store.getTransactions();
  const list = Store.getBudgets();
  // Oct: 1M. Nov: 1M + (1M-400k) = 1.6M. Dec: 1M + (1.6M-900k) = 1.7M.
  assert.strictEqual(E.effectiveBudget(list[0], txs, '2026-10'), 1000000);
  assert.strictEqual(E.effectiveBudget(list[0], txs, '2026-11'), 1600000);
  assert.strictEqual(E.effectiveBudget(list[0], txs, '2026-12'), 1700000);
  // Reading repeatedly never changes the stored base amount.
  E.effectiveBudget(list[0], txs, '2026-12');
  E.summary(Store.getBudgets(), txs, '2026-12');
  assert.strictEqual(Store.getBudgets()[0].amount, 1000000);
  const s = E.summary(list, txs, '2026-12');
  assert.strictEqual(s.items[0].amount, 1700000);
  assert.strictEqual(s.items[0].baseAmount, 1000000);
  assert.strictEqual(s.items[0].rolloverAmount, 700000);
  assert.strictEqual(s.items[0].spent, 1300000);
  assert.strictEqual(s.items[0].pct, 76);
  assert.deepStrictEqual(s.items[0].alerts, [50]);
  // Overspending a month yields zero leftover for the next one.
  const poor = budget({ amount: 1000000, rollover: true, startDate: '2026-10-01' });
  const ov = [expense('2026-10-05', 1500000, 'Makanan')];
  assert.strictEqual(E.effectiveBudget(poor, ov, '2026-11'), 1000000);
  // Rollover starts counting from the budget start month only.
  assert.strictEqual(E.effectiveBudget(b, txs, '2026-09'), 0);
  // Yearly budgets never roll over.
  const yearly = budget({ amount: 12000000, period: 'yearly', rollover: true, startDate: '2026-01-01' });
  assert.strictEqual(E.effectiveBudget(yearly, [], '2026-06'), 12000000);
  assert.strictEqual(E.effectiveBudget(budget({ rollover: false }), txs, '2026-12'), 1000000);
});

test('summary totals, most overrun, history and trend', () => {
  const budgets = [
    budget({ id: 'a', categoryId: 'Makanan', amount: 1000000 }),
    budget({ id: 'b', categoryId: 'Transportasi', amount: 500000 }),
    budget({ id: 'c', categoryId: 'Belanja', amount: 300000, startDate: '2026-12-01' })
  ];
  const txs = [
    expense('2026-10-05', 600000, 'Makanan'),
    expense('2026-11-05', 700000, 'Makanan'),
    expense('2026-12-05', 700000, 'Makanan'),
    expense('2026-12-06', 800000, 'Transportasi'),
    expense('2026-12-07', 300000, 'Belanja'),
    expense('2026-12-08', 400000, 'Hiburan')
  ];
  const s = E.summary(budgets, txs, '2026-12');
  assert.strictEqual(s.items.length, 3);
  assert.strictEqual(s.totalBudget, 1800000);
  assert.strictEqual(s.totalSpent, 1800000);
  assert.strictEqual(s.totalPct, 100);
  assert.strictEqual(s.totalRemaining, 0);
  assert.strictEqual(s.mostOverrun.categoryId, 'Transportasi');
  assert.strictEqual(s.mostOverrun.overAmount, 300000);
  // Belanja starts 2026-12-01, so November only has Makanan + Transportasi.
  const nov = E.summary(budgets, txs, '2026-11');
  assert.deepStrictEqual(nov.items.map(i => i.categoryId), ['Makanan', 'Transportasi']);
  assert.strictEqual(nov.totalSpent, 700000);
  assert.strictEqual(nov.mostOverrun, null);

  const hist = E.history(budgets, txs, '2026-12', 3);
  assert.deepStrictEqual(hist.map(h => h.month), ['2026-10', '2026-11', '2026-12']);
  assert.strictEqual(hist[0].spent, 600000);
  assert.strictEqual(hist[2].overCount, 1);
  assert.deepStrictEqual(E.trend(hist), { direction: 'up', deltaPct: 157, deltaAmount: 1100000 });
  assert.strictEqual(E.trend([{ spent: 500 }, { spent: 400 }]).direction, 'down');
  assert.strictEqual(E.trend([{ spent: 500 }, { spent: 500 }]).direction, 'flat');
  assert.strictEqual(E.trend([]).direction, 'flat');
  assert.deepStrictEqual(E.history(budgets, txs, 'bad', 3), []);
});

test('recommendation averages the 3 months before the target month', () => {
  const txs = [
    expense('2026-09-10', 900000, 'Makanan'),
    expense('2026-10-10', 600000, 'Makanan'),
    expense('2026-11-10', 300000, 'Makanan'),
    expense('2026-12-10', 5000000, 'Makanan'),
    expense('2026-11-11', 400000, 'Transportasi')
  ];
  const rec = E.recommendation(txs, 'Makanan', '2026-12');
  assert.deepStrictEqual(rec.months, [
    { month: '2026-09', spent: 900000 },
    { month: '2026-10', spent: 600000 },
    { month: '2026-11', spent: 300000 }
  ]);
  assert.strictEqual(rec.total, 1800000);
  assert.strictEqual(rec.average, 600000);
  assert.strictEqual(rec.basedOn, 3);
  assert.strictEqual(E.recommendation([], 'Makanan', '2026-12').average, 0);
  assert.strictEqual(E.recommendation(txs, 'Makanan', 'nope').average, 0);
});

test('store: legacy local budgets migrate on read, CRUD validates and dedupes', () => {
  clear();
  mem.saku_budgets = JSON.stringify([
    { id: 'old_1', category: 'Makanan', limit: 500000, month: '2026-11' }
  ]);
  const migrated = Store.getBudgets();
  assert.strictEqual(migrated.length, 1);
  assert.strictEqual(migrated[0].categoryId, 'Makanan');
  assert.strictEqual(migrated[0].amount, 500000);
  assert.strictEqual(migrated[0].startDate, '2026-11-01');
  assert.strictEqual(migrated[0].endDate, '2026-11-30');
  assert.deepStrictEqual(Store.getBudgets('2026-10'), []);
  assert.strictEqual(Store.getBudgets('2026-11').length, 1);
  assert.strictEqual(Store.getBudgets('2026-12').length, 0);

  assert.throws(() => Store.saveBudget({ categoryId: 'Makanan', amount: 0, period: 'monthly', startDate: '2026-12-01' }), /lebih dari Rp0/);
  assert.throws(() => Store.saveBudget({ categoryId: '', amount: 100, period: 'monthly', startDate: '2026-12-01' }), /wajib diisi/);
  assert.throws(() => Store.saveBudget({ categoryId: 'Makanan', amount: 100, period: 'monthly', startDate: '2026-12-01', endDate: '2026-11-01' }), /Tanggal akhir/);

  const created = Store.saveBudget({ categoryId: 'Transportasi', amount: 400000, period: 'monthly', startDate: '2026-12-01', rollover: true });
  assert.ok(created.id.startsWith('bdg_'));
  assert.strictEqual(created.rollover, true);
  assert.strictEqual(Store.getBudgets().length, 2);

  // Same category + period + startDate replaces instead of duplicating.
  const replaced = Store.saveBudget({ categoryId: 'Transportasi', amount: 450000, period: 'monthly', startDate: '2026-12-01' });
  assert.strictEqual(replaced.id, created.id);
  assert.strictEqual(replaced.amount, 450000);
  assert.strictEqual(Store.getBudgets().length, 2);

  // Editing keeps id and createdAt.
  const edited = Store.saveBudget({ id: created.id, categoryId: 'Transportasi', amount: 500000, period: 'monthly', startDate: '2026-12-01' });
  assert.strictEqual(edited.id, created.id);
  assert.strictEqual(edited.createdAt, created.createdAt);
  assert.strictEqual(Store.getBudgets().length, 2);

  // Yearly plan for the same category is a separate record.
  Store.saveBudget({ categoryId: 'Transportasi', amount: 6000000, period: 'yearly', startDate: '2026-01-01' });
  assert.strictEqual(Store.getBudgets().length, 3);

  Store.deleteBudget(edited.id);
  assert.strictEqual(Store.getBudgets().length, 2);
  assert.ok(Store.getBudgets().every(b => b.id !== edited.id));
});

test('store: legacy budgets without id get stable ids and can be edited or deleted', () => {
  clear();
  mem.saku_budgets = JSON.stringify([
    { category: 'Kesehatan', limit: 200000, month: '2026-12' },
    { category: 'Hiburan', limit: 100000, month: '2026-12' }
  ]);
  const first = Store.getBudgets();
  assert.strictEqual(first.length, 2);
  assert.ok(first[0].id && first[1].id && first[0].id !== first[1].id);
  assert.strictEqual(Store.getBudgets()[0].id, first[0].id);

  const edited = Store.saveBudget({ id: first[0].id, amount: 250000 });
  assert.strictEqual(edited.id, first[0].id);
  assert.strictEqual(edited.amount, 250000);
  const after = Store.getBudgets();
  assert.strictEqual(after.length, 2);
  assert.strictEqual(after[0].amount, 250000);
  assert.strictEqual(after[1].categoryId, 'Hiburan');

  Store.deleteBudget(first[1].id);
  assert.deepStrictEqual(Store.getBudgets().map(b => b.categoryId), ['Kesehatan']);
});

test('backup v4 carries budgets and migrates v3 legacy budgets', () => {
  clear();
  const w = Store.getWallets()[0].id;
  Store.addTransaction({ type: 'expense', amount: 250000, category: 'Makanan', date: '2026-12-03', walletId: w });
  const saved = Store.saveBudget({
    categoryId: 'Makanan', amount: 1000000, period: 'monthly', startDate: '2026-10-01',
    endDate: '2027-03-31', rollover: true, thresholds: [60, 90]
  });
  Store.saveBudget(E.markNotified(saved, '2026-12', [60]));
  const built = Backup.build();
  assert.strictEqual(built.backupVersion, 4);
  assert.strictEqual(built.data.budgets.length, 1);
  assert.strictEqual(built.data.budgets[0].categoryId, 'Makanan');
  assert.strictEqual(built.data.budgets[0].rollover, true);
  assert.deepStrictEqual(built.data.budgets[0].thresholds, [60, 90]);
  assert.deepStrictEqual(built.data.budgets[0].notified['2026-12'], [60]);
  const parsed = Backup.parse(JSON.stringify(built));
  assert.strictEqual(parsed.data.budgets[0].id, saved.id);
  assert.strictEqual(parsed.data.budgets[0].endDate, '2027-03-31');
  assert.strictEqual(parsed.data.budgets[0].startDate, '2026-10-01');

  // v3 backup with the old {category, limit, month} shape is migrated on parse.
  const v3 = {
    app: 'SAKU', backupVersion: 3, createdAt: '2026-12-01T00:00:00.000Z',
    data: {
      transactions: [], goals: [],
      budgets: [{ id: 'bdg_old', category: 'Makanan', limit: 500000, month: '2026-11' }],
      wallets: [{ id: 'w1', name: 'BCA', type: 'Bank', initialBalance: 1000, isArchived: false }],
      transfers: [], recurring: [],
      profile: { name: 'Ilham', theme: 'light' }, onboarded: true
    }
  };
  const old = Backup.parse(JSON.stringify(v3));
  assert.strictEqual(old.data.budgets.length, 1);
  assert.strictEqual(old.data.budgets[0].categoryId, 'Makanan');
  assert.strictEqual(old.data.budgets[0].amount, 500000);
  assert.strictEqual(old.data.budgets[0].period, 'monthly');
  assert.strictEqual(old.data.budgets[0].startDate, '2026-11-01');
  assert.strictEqual(old.data.budgets[0].endDate, '2026-11-30');
  Backup.apply(old.data);
  assert.strictEqual(JSON.parse(mem.saku_budgets).length, 1);
  assert.strictEqual(Store.getBudgets('2026-11')[0].amount, 500000);

  // Invalid budgets in a v4 backup are rejected.
  const bad = JSON.parse(JSON.stringify(built));
  bad.data.budgets[0].amount = 0;
  assert.throws(() => Backup.parse(JSON.stringify(bad)), /nominalnya/);
  const badPeriod = JSON.parse(JSON.stringify(built));
  badPeriod.data.budgets[0].period = 'weekly';
  assert.throws(() => Backup.parse(JSON.stringify(badPeriod)), /periodenya/);
  const badThreshold = JSON.parse(JSON.stringify(built));
  badThreshold.data.budgets[0].thresholds = [0];
  assert.throws(() => Backup.parse(JSON.stringify(badThreshold)), /Ambang peringatan/);
  const badEnd = JSON.parse(JSON.stringify(built));
  badEnd.data.budgets[0].endDate = '2026-01-01';
  assert.throws(() => Backup.parse(JSON.stringify(badEnd)), /tanggal akhirnya/);
});

test('reset clears budgets', () => {
  Store.resetAllData();
  assert.strictEqual(mem.saku_budgets, undefined);
  assert.strictEqual(Store.getBudgets().length, 0);
});

console.log('\n' + passed + ' tests passed');
