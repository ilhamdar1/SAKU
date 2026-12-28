// Run: node tests/pelajar-mode.test.js  (no device or browser needed)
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
require(path.join(assets, 'js', 'core', 'recurring-engine.js'));
const Store = globalThis.SakuStore;
const Backup = globalThis.SakuBackup;

let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok - ' + name); }
function clear() { Object.keys(mem).forEach(k => delete mem[k]); }

test('pelajar: editing a rule keeps its valid wallet, new rules use hidden default', () => {
  clear();
  const w2 = Store.saveWallet({ name: 'BCA', type: 'Bank', initialBalance: 0 }).id;
  const rule = Store.saveRecurringRule({ title: 'Kursus', type: 'expense', amount: 100000, categoryId: 'Pendidikan', frequency: 'monthly', startDate: '2026-01-10', walletId: w2 });
  Store.saveUsageType('pelajar');
  const edited = Store.saveRecurringRule({ id: rule.id, title: 'Kursus Musik', walletId: '' });
  assert.strictEqual(edited.walletId, w2);
  const created = Store.saveRecurringRule({ title: 'Pulsa', type: 'expense', amount: 50000, categoryId: 'Tagihan', frequency: 'monthly', startDate: '2026-02-01', walletId: '' });
  assert.strictEqual(Store.getWallet(created.walletId).isArchived, false);
});

test('pelajar: budget, wallet, and transfer writes are rejected', () => {
  clear();
  Store.saveUsageType('pelajar');
  const w = Store.getWallets()[0];
  assert.throws(() => Store.saveBudget({ categoryId: 'Makan', limit: 100000 }), /Pelajar/);
  assert.throws(() => Store.saveWallet({ name: 'Bank', type: 'Bank', initialBalance: 0 }), /Pelajar/);
  assert.throws(() => Store.addTransfer({ sourceWallet: w.id, destinationWallet: 'x', amount: 1000 }), /Pelajar/);
  assert.strictEqual(Store.archiveWallet(w.id, true), null);
  assert.strictEqual(Store.deleteWallet(w.id).ok, false);
  assert.strictEqual(Store.getWallets().length, 1);
  assert.strictEqual(Store.getWallets()[0].isArchived, false);
});

test('pelajar: transactions use hidden default wallet and edits keep existing wallet', () => {
  clear();
  const w2 = Store.saveWallet({ name: 'BCA', type: 'Bank', initialBalance: 50000 }).id;
  const legacy = Store.addTransaction({ type: 'expense', amount: 5000, category: 'Makan', walletId: w2 });
  Store.saveUsageType('pelajar');
  const tx = Store.addTransaction({ type: 'expense', amount: 12000, category: 'Makan', walletId: '' });
  assert.ok(tx.walletId);
  assert.strictEqual(Store.getWallet(tx.walletId).isArchived, false);
  const edited = Store.updateTransaction(legacy.id, { type: 'expense', amount: 6000, category: 'Makan', walletId: '' });
  assert.strictEqual(edited.walletId, w2);
});

test('pelajar: goal contributions are walletless and ignore wallet balance', () => {
  clear();
  const goal = Store.saveGoal({ name: 'Laptop', targetAmount: 1000000 });
  Store.saveUsageType('pelajar');
  const res = Store.addGoalContribution(goal.id, { amount: 500000, walletId: 'missing' });
  assert.strictEqual(res.ok, true, res.reason);
  assert.strictEqual(res.contribution.walletId, '');
  const saved = Store.getGoalContributions(goal.id);
  assert.strictEqual(saved.length, 1);
  assert.strictEqual(saved[0].amount, 500000);
  assert.strictEqual(saved[0].walletId, '');
  // Must still validate amount and completed goals.
  const zero = Store.addGoalContribution(goal.id, { amount: 0 });
  assert.strictEqual(zero.ok, false);
  // Dewasa still requires enough wallet balance.
  Store.saveUsageType('dewasa');
  const w = Store.saveWallet({ name: 'Cash', type: 'Cash', initialBalance: 1000 });
  const tooMuch = Store.addGoalContribution(goal.id, { amount: 5000, walletId: w.id });
  assert.strictEqual(tooMuch.ok, false);
  assert.match(tooMuch.reason, /tidak cukup/);
});

test('engine: validateContribution only allows walletless when allowWalletless is set', () => {
  const goal = { status: 'active' };
  assert.strictEqual(E.validateContribution({ amount: 1000, date: '2026-12-10', walletId: '' }, { goal }).ok, false);
  assert.strictEqual(E.validateContribution({ amount: 1000, date: '2026-12-10', walletId: '' }, { goal, allowWalletless: true }).ok, true);
  assert.strictEqual(E.validateContribution({ amount: 1000, date: '2026-12-10', walletId: 'w' }, { goal }).ok, false);
  assert.strictEqual(E.validateContribution({ amount: 1000, date: '2026-12-10', walletId: 'w' }, { goal, wallet: { name: 'Cash', isArchived: false }, balance: 500 }).ok, false);
  assert.strictEqual(E.validateContribution({ amount: 1000, date: '2026-12-10', walletId: 'w' }, { goal, wallet: { name: 'Cash', isArchived: false }, balance: 5000 }).ok, true);
});

test('pelajar: recurring saves with default wallet and posts even when rule wallet is archived', () => {
  clear();
  const w2 = Store.saveWallet({ name: 'BCA', type: 'Bank', initialBalance: 0 }).id;
  const rule = Store.saveRecurringRule({ title: 'Internet', type: 'expense', amount: 100000, categoryId: 'Tagihan', frequency: 'monthly', startDate: '2026-01-31', walletId: w2 });
  Store.archiveWallet(w2, true);
  Store.saveUsageType('pelajar');
  const res = Store.confirmRecurring(rule.id, '2026-01-31');
  assert.strictEqual(res.ok, true, res.reason);
  assert.notStrictEqual(res.tx.walletId, w2);
  const created = Store.saveRecurringRule({ title: 'Pulsa', type: 'expense', amount: 50000, categoryId: 'Tagihan', frequency: 'monthly', startDate: '2026-02-01', walletId: '' });
  assert.strictEqual(Store.getWallet(created.walletId).isArchived, false);
});

test('pelajar: backup roundtrip keeps walletless contribution and CSV omits Dompet', () => {
  clear();
  const goal = Store.saveGoal({ name: 'HP', targetAmount: 2000000 });
  Store.addTransaction({ type: 'expense', amount: 10000, category: 'Makan', walletId: '' });
  Store.saveUsageType('pelajar');
  Store.addGoalContribution(goal.id, { amount: 250000 });
  const built = Backup.build();
  assert.strictEqual(built.data.usageType, 'pelajar');
  assert.strictEqual(built.data.contributions[0].walletId, '');
  const parsed = Backup.parse(JSON.stringify(built));
  assert.strictEqual(parsed.data.contributions[0].walletId, '');
  const bad = JSON.parse(JSON.stringify(built));
  bad.data.contributions[0].walletId = 'missing';
  assert.throws(() => Backup.parse(JSON.stringify(bad)), /dompetnya tidak dikenal/);

  const csv = Backup.csv().replace(/^\uFEFF/, '').split(/\r?\n/);
  assert.strictEqual(csv[0], 'Tanggal,Waktu,Jenis,Kategori,Nominal,Catatan');
  assert.strictEqual(csv[1].split(',').length, 6);
  assert.ok(csv[1].indexOf('Dompet Utama') < 0);

  Store.saveUsageType('dewasa');
  const csvDewasa = Backup.csv().replace(/^\uFEFF/, '').split(/\r?\n/);
  assert.strictEqual(csvDewasa[0], 'Tanggal,Waktu,Jenis,Kategori,Nominal,Catatan,Dompet');
  assert.match(csvDewasa[1], /Dompet Utama/);
});

console.log('\n' + passed + ' tests passed');
