// Run: node tests/phase4-savings.test.js  (no device or browser needed)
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
const E = require(path.join(assets, 'js', 'core', 'savings-engine.js'));
const WE = require(path.join(assets, 'js', 'core', 'wallet-engine.js'));
const Store = globalThis.SakuStore;
const Backup = globalThis.SakuBackup;

let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok - ' + name); }
function clear() { Object.keys(mem).forEach(k => delete mem[k]); }
function freshWallet(initial) { clear(); return Store.saveWallet({ name: 'Dompet Uji', type: 'Cash', initialBalance: initial || 10000000 }).id; }

const goal = (extra) => Object.assign({
  id: 'g1', name: 'Laptop', targetAmount: 12000000, savedAmount: 0, targetDate: '2027-06-30',
  priority: 'medium', monthlyPlan: 0, status: 'active', completedAt: '', createdAt: '2026-12-01', icon: 'savings'
}, extra || {});
const ctr = (extra) => Object.assign({
  id: 'c1', goalId: 'g1', amount: 1000000, date: '2026-12-10', walletId: 'wal_a', note: ''
}, extra || {});

test('engine: normalizeGoal fills defaults and validates', () => {
  const n = E.normalizeGoal({ name: ' HP ', targetAmount: 5000000, targetDate: '2027-01-31' });
  assert.strictEqual(n.name, 'HP');
  assert.strictEqual(n.priority, 'medium');
  assert.strictEqual(n.status, 'active');
  assert.strictEqual(n.monthlyPlan, 0);
  assert.strictEqual(n.icon, 'savings');
  assert.ok(E.validateGoal(goal()).ok);
  assert.ok(!E.validateGoal({ name: '', targetAmount: 1000 }).ok);
  assert.ok(!E.validateGoal({ name: 'X', targetAmount: 0 }).ok);
  assert.ok(!E.validateGoal({ name: 'X', targetAmount: 1000, targetDate: '2026-02-30' }).ok);
  assert.ok(!E.validateGoal({ name: 'X', targetAmount: 1000, priority: 'urgent' }).ok);
  assert.ok(!E.validateGoal({ name: 'X', targetAmount: 1000, monthlyPlan: -5 }).ok);
});

test('engine: saved = legacy savedAmount + contributions, progress capped at 100', () => {
  const g = goal({ savedAmount: 2000000 });
  const list = [ctr({ amount: 3000000 }), ctr({ id: 'c2', goalId: 'g2', amount: 999 })];
  assert.strictEqual(E.savedOf(g, list), 5000000);
  const p = E.progress(g, list);
  assert.strictEqual(p.remaining, 7000000);
  assert.strictEqual(p.pct, 41.7);
  assert.strictEqual(p.done, false);
  const full = E.progress(goal(), [ctr({ amount: 99000000 })]);
  assert.strictEqual(full.done, true);
  assert.strictEqual(full.pct, 100);
  assert.strictEqual(full.remaining, 0);
});

test('engine: validateContribution rejects bad amount, date, archived wallet, poor balance, completed goal', () => {
  const wallet = { id: 'wal_a', name: 'Dompet', isArchived: false };
  const ctx = { goal: goal(), wallet: wallet, balance: 2000000 };
  assert.ok(E.validateContribution(ctr(), ctx).ok);
  assert.ok(!E.validateContribution(ctr({ amount: 0 }), ctx).ok);
  assert.ok(!E.validateContribution(ctr({ date: 'x' }), ctx).ok);
  assert.ok(!E.validateContribution(ctr({ amount: 3000000 }), ctx).ok);
  assert.ok(!E.validateContribution(ctr(), { goal: goal(), wallet: { id: 'w', name: 'W', isArchived: true }, balance: 9000000 }).ok);
  assert.ok(!E.validateContribution(ctr(), { goal: goal({ status: 'completed' }), wallet: wallet, balance: 9000000 }).ok);
  assert.ok(!E.validateContribution(ctr({ walletId: '' }), { goal: goal(), balance: 1 }).ok);
});

test('engine: projection uses monthly plan, required monthly for deadline, and detects lateness', () => {
  const g = goal({ targetAmount: 12000000, targetDate: '2027-06-30', monthlyPlan: 1000000 });
  const proj = E.projection(g, [], { today: '2026-12-21' });
  assert.strictEqual(proj.months, 12);
  assert.strictEqual(proj.projectedDate, '2027-12-21');
  assert.strictEqual(proj.onTrack, false);
  assert.strictEqual(proj.requiredMonthly, 2000000);
  // Monthly pace from actual contributions when no plan is set.
  const paced = E.projection(goal({ monthlyPlan: 0 }), [ctr({ amount: 3000000, date: '2026-11-01' })], { today: '2026-12-21' });
  assert.strictEqual(paced.monthly, 1000000);
  assert.strictEqual(paced.months, 9);
  // Past deadline.
  const late = E.projection(goal({ targetDate: '2026-10-01', monthlyPlan: 500000 }), [], { today: '2026-12-21' });
  assert.strictEqual(late.late, true);
  // Completed goal.
  const done = E.projection(goal({ status: 'completed', completedAt: '2026-12-15' }), [], { today: '2026-12-21' });
  assert.strictEqual(done.done, true);
  assert.strictEqual(done.projectedDate, '2026-12-15');
  assert.strictEqual(done.pct, 100);
});

test('engine: sortGoals puts active first, then priority high to low, then nearest deadline', () => {
  const goals = [
    goal({ id: 'a', name: 'A', priority: 'low' }),
    goal({ id: 'b', name: 'B', priority: 'high', targetDate: '2027-08-01' }),
    goal({ id: 'c', name: 'C', priority: 'high', targetDate: '2027-03-01' }),
    goal({ id: 'd', name: 'D', priority: 'high', status: 'completed', completedAt: '2026-11-01' })
  ];
  assert.deepStrictEqual(E.sortGoals(goals, []).map(g => g.id), ['c', 'b', 'a', 'd']);
});

test('engine: simulate only suggests; extra money fills top-priority goal then overflows', () => {
  const goals = [
    goal({ id: 'a', name: 'A', targetAmount: 2000000, priority: 'high', targetDate: '2027-01-31' }),
    goal({ id: 'b', name: 'B', targetAmount: 10000000, priority: 'low' })
  ];
  const res = E.simulate(goals, [], { monthlyExtra: 1500000, today: '2026-12-21' });
  assert.strictEqual(res.items[0].goalId, 'a');
  assert.strictEqual(res.items[0].months, 2);
  assert.strictEqual(res.items[0].projectedDate, '2027-02-21');
  assert.strictEqual(res.items[0].meetsDeadline, false);
  assert.strictEqual(res.items[0].requiredMonthly, 2000000);
  assert.strictEqual(res.items[1].extraMonthly, 1500000);
  assert.strictEqual(res.items[1].months, 8);
  // Inputs untouched.
  assert.strictEqual(goals[0].savedAmount, 0);
  const none = E.simulate(goals, [], { monthlyExtra: 0, today: '2026-12-21' });
  assert.strictEqual(none.items[0].months, null);

  // A goal's own monthly plan counts before the extra money waterfall.
  const planned = [
    goal({ id: 'p', name: 'P', targetAmount: 2000000, monthlyPlan: 1000000, priority: 'high' }),
    goal({ id: 'q', name: 'Q', targetAmount: 5000000, priority: 'low' })
  ];
  const r = E.simulate(planned, [], { monthlyExtra: 1500000, today: '2026-12-21' });
  assert.strictEqual(r.items[0].months, 1);
  assert.strictEqual(r.items[0].monthly, 2500000);
  assert.strictEqual(r.items[1].months, 4);
  assert.strictEqual(r.items[1].monthly, 1500000);
  assert.strictEqual(r.items[1].projectedDate, '2027-04-21');
});

test('store: legacy goal without new fields is normalized lazily and not rewritten', () => {
  clear();
  mem.saku_goals = JSON.stringify([{ id: 'old1', name: 'Dana Darurat', targetAmount: 5000000, savedAmount: 1000000, targetDate: '2027-01-01', icon: 'savings' }]);
  const g = Store.getGoals()[0];
  assert.strictEqual(g.priority, 'medium');
  assert.strictEqual(g.status, 'active');
  assert.strictEqual(g.monthlyPlan, 0);
  assert.strictEqual(g.completedAt, '');
  assert.ok(JSON.parse(mem.saku_goals)[0].priority === undefined);
});

test('store: contributions move money out of the wallet without double-counting total wealth', () => {
  const w = freshWallet(10000000);
  const before = WE.totalWealth(Store.getWallets(), Store.getTransactions(), Store.getTransfers(), Store.getGoalContributions());
  const g = Store.saveGoal({ name: 'Liburan', targetAmount: 3000000, targetDate: '2027-03-01', priority: 'high', monthlyPlan: 500000 });
  assert.strictEqual(g.status, 'active');
  assert.strictEqual(Store.getGoalContributions().length, 0);

  const r1 = Store.addGoalContribution(g.id, { amount: 400000, walletId: w, date: '2026-12-10', note: 'gaji' });
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r1.goal.status, 'active');
  const after = WE.totalWealth(Store.getWallets(), Store.getTransactions(), Store.getTransfers(), Store.getGoalContributions());
  assert.strictEqual(after, before - 400000);
  const saved = E.savedOf(Store.getGoals()[0], Store.getGoalContributions());
  assert.strictEqual(saved, 400000);
  assert.strictEqual(WE.walletBalance(Store.getWallet(w), Store.getTransactions(), Store.getTransfers()), after + 400000);

  const tooMuch = Store.addGoalContribution(g.id, { amount: 999000000, walletId: w, date: '2026-12-10' });
  assert.strictEqual(tooMuch.ok, false);
  assert.match(tooMuch.reason, /tidak cukup/);

  const r2 = Store.addGoalContribution(g.id, { amount: 2600000, walletId: w, date: '2026-12-15' });
  assert.strictEqual(r2.ok, true);
  assert.strictEqual(r2.goal.status, 'completed');
  assert.strictEqual(r2.goal.completedAt, '2026-12-15');
  assert.strictEqual(Store.addGoalContribution(g.id, { amount: 1000, walletId: w }).ok, false);

  // History is kept for completed goals.
  assert.strictEqual(Store.getGoalContributions(g.id).length, 2);

  // Undoing the last contribution reopens the goal and restores the wallet.
  assert.strictEqual(Store.deleteGoalContribution(r2.contribution.id), true);
  assert.strictEqual(Store.getGoals()[0].status, 'active');
  assert.strictEqual(WE.totalWealth(Store.getWallets(), Store.getTransactions(), Store.getTransfers(), Store.getGoalContributions()), before - 400000);

  // Deleting the goal returns all its money to wallets.
  Store.deleteGoal(g.id);
  assert.strictEqual(Store.getGoals().length, 0);
  assert.strictEqual(Store.getGoalContributions().length, 0);
  assert.strictEqual(WE.totalWealth(Store.getWallets(), Store.getTransactions(), Store.getTransfers(), Store.getGoalContributions()), before);
});

test('store: saveGoal validates, keeps savedAmount, and auto-completes when target lowered below saved', () => {
  const w = freshWallet(10000000);
  const g = Store.saveGoal({ name: 'HP', targetAmount: 5000000, targetDate: '2027-02-01', priority: 'low', monthlyPlan: 250000 });
  assert.strictEqual(g.priority, 'low');
  assert.throws(() => Store.saveGoal({ name: '', targetAmount: 5000 }), /Nama target/);
  assert.throws(() => Store.saveGoal({ name: 'X', targetAmount: 0 }), /Target nominal/);
  Store.addGoalContribution(g.id, { amount: 3000000, walletId: w, date: '2026-12-11' });
  const edited = Store.saveGoal({ id: g.id, name: 'HP Baru', targetAmount: 4000000, priority: 'high' });
  assert.strictEqual(edited.id, g.id);
  assert.strictEqual(edited.name, 'HP Baru');
  assert.strictEqual(edited.savedAmount, 0);
  assert.strictEqual(edited.status, 'active');
  const lowered = Store.saveGoal({ id: g.id, targetAmount: 2500000 });
  assert.strictEqual(lowered.status, 'completed');
  assert.ok(E.isDate(lowered.completedAt));
  const raised = Store.saveGoal({ id: g.id, targetAmount: 9000000 });
  assert.strictEqual(raised.status, 'active');
  assert.strictEqual(raised.completedAt, '');
});

test('store: wallet used by a contribution cannot be deleted, only archived', () => {
  clear();
  const w = Store.saveWallet({ name: 'Tabungan Bank', type: 'Bank', initialBalance: 10000000 });
  const g = Store.saveGoal({ name: 'Motor', targetAmount: 5000000 });
  Store.addGoalContribution(g.id, { amount: 200000, walletId: w.id, date: '2026-12-12' });
  const res = Store.deleteWallet(w.id);
  assert.strictEqual(res.ok, false);
  assert.ok(Store.getWallet(w.id));
});

test('backup v5 carries goals and contributions, roundtrips, and rejects broken ledger rows', () => {
  const w = freshWallet(10000000);
  const g = Store.saveGoal({ name: 'Rumah', targetAmount: 50000000, targetDate: '2028-01-01', priority: 'high', monthlyPlan: 2000000 });
  Store.addGoalContribution(g.id, { amount: 500000, walletId: w, date: '2026-12-01', note: 'awal' });
  const built = Backup.build();
  assert.strictEqual(built.backupVersion, 5);
  assert.strictEqual(built.data.contributions.length, 1);
  assert.strictEqual(built.data.goals[0].priority, 'high');
  assert.strictEqual(built.data.goals[0].monthlyPlan, 2000000);

  clear();
  Backup.apply(Backup.parse(JSON.stringify(built)).data);
  const goals = Store.getGoals();
  assert.strictEqual(goals.length, 1);
  assert.strictEqual(goals[0].priority, 'high');
  assert.strictEqual(Store.getGoalContributions().length, 1);
  assert.strictEqual(Store.getGoalContributions()[0].note, 'awal');
  assert.strictEqual(E.savedOf(goals[0], Store.getGoalContributions()), 500000);

  // v4 backup (no contributions) migrates to an empty ledger and keeps legacy savedAmount.
  const v4 = {
    app: 'SAKU', backupVersion: 4, createdAt: '2026-12-01T00:00:00.000Z',
    data: {
      transactions: [], budgets: [], wallets: [{ id: 'wal_1', name: 'Utama', type: 'Cash', initialBalance: 0, isArchived: false }],
      transfers: [], recurring: [], profile: { name: 'A' },
      goals: [{ id: 'g_old', name: 'Lama', targetAmount: 1000000, savedAmount: 250000, targetDate: '2026-12-31' }]
    }
  };
  const parsed = Backup.parse(JSON.stringify(v4));
  assert.deepStrictEqual(parsed.data.contributions, []);
  assert.strictEqual(parsed.data.goals[0].savedAmount, 250000);
  assert.strictEqual(parsed.data.goals[0].priority, 'medium');
  assert.strictEqual(parsed.data.goals[0].status, 'active');

  // Broken rows are rejected.
  const badGoal = JSON.parse(JSON.stringify(built));
  badGoal.data.contributions[0].goalId = 'missing';
  assert.throws(() => Backup.parse(JSON.stringify(badGoal)), /targetnya tidak dikenal/);
  const badWallet = JSON.parse(JSON.stringify(built));
  badWallet.data.contributions[0].walletId = 'missing';
  assert.throws(() => Backup.parse(JSON.stringify(badWallet)), /dompetnya tidak dikenal/);
  const badAmount = JSON.parse(JSON.stringify(built));
  badAmount.data.contributions[0].amount = 0;
  assert.throws(() => Backup.parse(JSON.stringify(badAmount)), /nominalnya tidak valid/);
});

test('usage type persists, roundtrips in backup, and defaults to dewasa', () => {
  clear();
  assert.strictEqual(Store.getUsageType(), 'dewasa');
  Store.saveUsageType('pelajar');
  const built = Backup.build();
  assert.strictEqual(built.data.usageType, 'pelajar');
  clear();
  Backup.apply(Backup.parse(JSON.stringify(built)).data);
  assert.strictEqual(Store.getUsageType(), 'pelajar');
  const v4 = { app: 'SAKU', backupVersion: 4, data: { transactions: [], budgets: [], goals: [], wallets: [], transfers: [], recurring: [], profile: {} } };
  assert.strictEqual(Backup.parse(JSON.stringify(v4)).data.usageType, 'dewasa');
  Store.resetAllData();
  assert.strictEqual(mem.saku_usage_type, undefined);
});

test('reset clears goals and contributions', () => {
  const w = freshWallet(10000000);
  const g = Store.saveGoal({ name: 'X', targetAmount: 100000 });
  Store.addGoalContribution(g.id, { amount: 1000, walletId: w });
  Store.resetAllData();
  assert.deepStrictEqual(Store.getGoals(), []);
  assert.deepStrictEqual(Store.getGoalContributions(), []);
  assert.strictEqual(mem.saku_contributions, undefined);
});

console.log('\n' + passed + ' tests passed');
