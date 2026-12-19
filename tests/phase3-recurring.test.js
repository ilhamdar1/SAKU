// Run: node tests/phase3-recurring.test.js  (no device or browser needed)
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
const Engine = require(path.join(assets, 'js', 'core', 'recurring-engine.js'));
require(path.join(assets, 'js', 'core', 'wallet-engine.js'));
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

const rule = (extra) => Object.assign({
  title: 'Internet', type: 'expense', amount: 300000, categoryId: 'Tagihan',
  walletId: 'wal_default', frequency: 'monthly', interval: 1,
  startDate: '2026-01-31', endDate: '', status: 'active', autoPost: false, missedPolicy: 'all'
}, extra || {});

test('monthly day 31 clamps to the last day of shorter months', () => {
  const r = rule();
  assert.deepStrictEqual(
    Engine.occurrencesBetween(r, '2026-01-01', '2026-04-30'),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']
  );
});

test('yearly Feb 29 clamps to Feb 28 on non-leap years and returns on leap years', () => {
  const r = rule({ frequency: 'yearly', startDate: '2024-02-29' });
  assert.deepStrictEqual(
    Engine.occurrencesBetween(r, '2024-01-01', '2028-12-31'),
    ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']
  );
});

test('weekly interval and endDate bound the schedule', () => {
  const r = rule({ frequency: 'weekly', interval: 2, startDate: '2026-12-01', endDate: '2026-12-29' });
  assert.deepStrictEqual(
    Engine.occurrencesBetween(r, '2026-12-01', '2027-12-31'),
    ['2026-12-01', '2026-12-15', '2026-12-29']
  );
  assert.strictEqual(Engine.nextOccurrence(rule({ frequency: 'daily', startDate: '2026-12-01', endDate: '2026-12-03' }), '2026-12-04'), '');
});

test('daily handles month and year boundaries', () => {
  const r = rule({ frequency: 'daily', startDate: '2026-12-30' });
  assert.deepStrictEqual(Engine.occurrencesBetween(r, '2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
});

test('dueOccurrences honours missed policies and skips posted/skipped dates', () => {
  const r = rule({ id: 'rec_1', startDate: '2026-01-31' });
  const today = '2026-04-15';
  assert.deepStrictEqual(Engine.dueOccurrences(r, today, []), ['2026-01-31', '2026-02-28', '2026-03-31']);
  assert.deepStrictEqual(Engine.dueOccurrences(rule({ id: 'rec_1', missedPolicy: 'latest' }), today, []), ['2026-03-31']);
  assert.deepStrictEqual(Engine.dueOccurrences(rule({ id: 'rec_1', missedPolicy: 'skip' }), today, []), []);
  assert.deepStrictEqual(Engine.dueOccurrences(rule({ id: 'rec_1', missedPolicy: 'skip' }), '2026-03-31', []), ['2026-03-31']);
  const posted = [{ recurringRuleId: 'rec_1', occurrenceDate: '2026-01-31' }];
  assert.deepStrictEqual(Engine.dueOccurrences(r, today, posted), ['2026-02-28', '2026-03-31']);
  assert.deepStrictEqual(Engine.dueOccurrences(rule({ id: 'rec_1', skippedDates: ['2026-01-31'] }), today, []), ['2026-02-28', '2026-03-31']);
  assert.deepStrictEqual(Engine.dueOccurrences(rule({ id: 'rec_1', status: 'paused' }), today, []), []);
});

test('validateRule rejects bad input', () => {
  const wallets = [{ id: 'wal_default', isArchived: false }, { id: 'wal_old', isArchived: true }];
  assert.strictEqual(Engine.validateRule(rule(), wallets).ok, true);
  assert.strictEqual(Engine.validateRule(rule({ title: '  ' }), wallets).ok, false);
  assert.strictEqual(Engine.validateRule(rule({ type: 'transfer' }), wallets).ok, false);
  assert.strictEqual(Engine.validateRule(rule({ amount: 0 }), wallets).ok, false);
  assert.strictEqual(Engine.validateRule(rule({ walletId: 'nope' }), wallets).ok, false);
  assert.strictEqual(Engine.validateRule(rule({ walletId: 'wal_old' }), wallets).ok, false);
  assert.strictEqual(Engine.validateRule(rule({ frequency: 'hourly' }), wallets).ok, false);
  assert.strictEqual(Engine.validateRule(rule({ interval: 0 }), wallets).ok, false);
  assert.strictEqual(Engine.validateRule(rule({ endDate: '2025-12-31' }), wallets).ok, false);
});

test('store: saving a rule does not create a transaction until confirmed', () => {
  clear();
  const r = Store.saveRecurringRule({ title: 'Internet', type: 'expense', amount: 300000, categoryId: 'Tagihan', frequency: 'monthly', interval: 1, startDate: '2026-01-31' });
  assert.ok(r.id && r.walletId, 'default wallet assigned');
  assert.strictEqual(Engine.nextOccurrence(r, '2026-02-01'), '2026-02-28');
  assert.strictEqual(Store.getTransactions().length, 0);
  const res = Store.confirmRecurring(r.id, '2026-01-31');
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.tx.recurringRuleId, r.id);
  assert.strictEqual(res.tx.occurrenceDate, '2026-01-31');
  assert.strictEqual(res.tx.type, 'expense');
  assert.strictEqual(res.tx.walletId, r.walletId);
  assert.strictEqual(Store.getTransactions().length, 1);
});

test('store: confirming the same occurrence twice never duplicates; non-schedule dates are rejected', () => {
  const r = Store.getRecurringRules()[0];
  const again = Store.confirmRecurring(r.id, '2026-01-31');
  assert.strictEqual(again.ok, true);
  assert.strictEqual(again.existing, true);
  assert.strictEqual(Store.getTransactions().length, 1);
  const bad = Store.confirmRecurring(r.id, '2026-01-15');
  assert.strictEqual(bad.ok, false);
  assert.strictEqual(Store.getTransactions().length, 1);
});

test('store: dismiss skips only that occurrence', () => {
  const r = Store.getRecurringRules()[0];
  Store.dismissRecurring(r.id, '2026-02-28');
  const d = Engine.dueOccurrences(Store.getRecurringRule(r.id), '2026-04-15', Store.getTransactions());
  assert.ok(d.indexOf('2026-02-28') < 0);
  assert.ok(d.indexOf('2026-03-31') >= 0);
});

test('store: autoPostDue only posts rules marked automatic', () => {
  clear();
  const manual = Store.saveRecurringRule({ title: 'Listrik', type: 'expense', amount: 200000, categoryId: 'Tagihan', frequency: 'monthly', startDate: '2026-01-10' });
  const auto = Store.saveRecurringRule({ title: 'Gaji', type: 'income', amount: 5000000, categoryId: 'Gaji', frequency: 'monthly', startDate: '2026-01-10', autoPost: true });
  assert.strictEqual(Store.autoPostDue('2026-03-15'), 3);
  const txs = Store.getTransactions();
  assert.strictEqual(txs.length, 3);
  assert.ok(txs.every(t => t.recurringRuleId === auto.id));
  assert.ok(txs.every(t => t.type === 'income'));
  assert.strictEqual(Store.confirmRecurring(manual.id, '2026-01-10').existing, false);
  assert.strictEqual(Store.autoPostDue('2026-03-15'), 0, 'second run is a no-op');
  assert.strictEqual(Store.getTransactions().length, 4);
});

test('reminderPlan: H-1, due, unconfirmed slots only in the future and dropped once posted', () => {
  const r = rule({ id: 'rec_r', startDate: '2026-12-20', frequency: 'monthly' });
  const now = new Date(2026, 11, 19, 8, 0).getTime(); // Dec 19 08:00 local
  const plan = Engine.reminderPlan([r], [], '2026-12-19', now);
  assert.deepStrictEqual(plan.map(s => s.kind), ['before', 'due', 'unconfirmed', 'before', 'due', 'unconfirmed']);
  assert.deepStrictEqual(plan.map(s => s.date), ['2026-12-20', '2026-12-20', '2026-12-20', '2027-01-20', '2027-01-20', '2027-01-20']);
  assert.strictEqual(plan[0].at, new Date(2026, 11, 19, 9, 0).getTime());
  assert.strictEqual(plan[1].at, new Date(2026, 11, 20, 9, 0).getTime());
  assert.strictEqual(plan[2].at, new Date(2026, 11, 20, 20, 0).getTime());
  // On the due date, the "before" slot is gone.
  const onDay = new Date(2026, 11, 20, 8, 0).getTime();
  const dayPlan = Engine.reminderPlan([r], [], '2026-12-20', onDay);
  assert.deepStrictEqual(dayPlan.map(s => s.kind), ['due', 'unconfirmed', 'before', 'due', 'unconfirmed']);
  assert.deepStrictEqual(dayPlan.map(s => s.date), ['2026-12-20', '2026-12-20', '2027-01-20', '2027-01-20', '2027-01-20']);
  assert.strictEqual(dayPlan[0].at, new Date(2026, 11, 20, 9, 0).getTime());
  assert.strictEqual(dayPlan[1].at, new Date(2026, 11, 20, 20, 0).getTime());
  // Posted today: only next month's slots remain, today's unconfirmed is gone.
  const txs = [{ recurringRuleId: 'rec_r', occurrenceDate: '2026-12-20' }];
  const after = Engine.reminderPlan([r], txs, '2026-12-20', onDay);
  assert.ok(after.length > 0 && after.every(s => ['2027-01-20', '2027-02-20'].indexOf(s.date) >= 0));
  // Paused rules produce nothing.
  assert.deepStrictEqual(Engine.reminderPlan([rule({ id: 'rec_r', startDate: '2026-12-20', status: 'paused' })], [], '2026-12-19', now), []);
});

test('backup v3 carries recurring rules; v2 backup migrates with an empty list', () => {
  clear();
  const r = Store.saveRecurringRule({ title: 'Internet', type: 'expense', amount: 300000, categoryId: 'Tagihan', frequency: 'monthly', startDate: '2026-01-31', missedPolicy: 'latest', autoPost: true, skippedDates: ['2026-02-28'] });
  const built = Backup.build();
  assert.strictEqual(built.backupVersion, 3);
  assert.strictEqual(built.data.recurring.length, 1);
  const parsed = Backup.parse(JSON.stringify(built));
  assert.strictEqual(parsed.data.recurring[0].id, r.id);
  assert.strictEqual(parsed.data.recurring[0].missedPolicy, 'latest');
  assert.strictEqual(parsed.data.recurring[0].autoPost, true);
  assert.deepStrictEqual(parsed.data.recurring[0].skippedDates, ['2026-02-28']);

  const v2 = {
    app: 'SAKU', backupVersion: 2,
    data: {
      transactions: [], budgets: [], goals: [],
      wallets: [{ id: 'w1', name: 'BCA', type: 'Bank', initialBalance: 1000, isArchived: false }],
      transfers: [],
      profile: { name: 'Ilham', theme: 'light' }, onboarded: true
    }
  };
  const old = Backup.parse(JSON.stringify(v2));
  assert.deepStrictEqual(old.data.recurring, []);
  Backup.apply(old.data);
  assert.deepStrictEqual(JSON.parse(mem.saku_recurring), []);
  assert.strictEqual(Store.getRecurringRules().length, 0);

  // Bad rule in a v3 backup is rejected.
  built.data.recurring[0].frequency = 'hourly';
  assert.throws(() => Backup.parse(JSON.stringify(built)), /frekuensinya/);
  built.data.recurring[0].frequency = 'monthly';
  built.data.recurring[0].walletId = 'ghost';
  const fixed = Backup.parse(JSON.stringify(built));
  assert.strictEqual(fixed.data.recurring[0].walletId, fixed.data.wallets[0].id, 'unknown wallet falls back to an existing wallet');
});

test('reset clears recurring data', () => {
  Store.resetAllData();
  assert.strictEqual(Store.getRecurringRules().length, 0);
  assert.strictEqual(mem.saku_recurring, undefined);
});

console.log('\n' + passed + ' tests passed');
