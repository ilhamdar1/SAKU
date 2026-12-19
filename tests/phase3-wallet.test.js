// Run: node tests/phase3-wallet.test.js  (no device or browser needed)
'use strict';
const assert = require('node:assert');
const path = require('node:path');

const assets = path.join(__dirname, '..', 'app', 'src', 'main', 'assets');

// Minimal browser shims so the asset scripts load in Node.
const mem = {};
globalThis.localStorage = {
  getItem: k => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: k => { delete mem[k]; }
};
globalThis.window = globalThis;

require(path.join(assets, 'saku-store.js'));
require(path.join(assets, 'saku-backup.js'));
const Engine = require(path.join(assets, 'js', 'core', 'wallet-engine.js'));
const Store = globalThis.SakuStore;
const Backup = globalThis.SakuBackup;

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('ok - ' + name);
}

const wallet = (id, initialBalance, extra) => Object.assign({
  id, name: id, type: 'Cash', initialBalance, isArchived: false
}, extra || {});
const tx = (walletId, type, amount) => ({ walletId, type, amount, category: 'Makanan', date: '2026-12-01' });
const transfer = (sourceWallet, destinationWallet, amount) => ({ sourceWallet, destinationWallet, amount, date: '2026-12-02' });

test('balance: initial + income - expense', () => {
  const w = wallet('a', 100000);
  const txs = [tx('a', 'income', 50000), tx('a', 'expense', 30000), tx('b', 'expense', 9999)];
  assert.strictEqual(Engine.walletBalance(w, txs, []), 120000);
});

test('transfer moves money and never changes total wealth', () => {
  const wallets = [wallet('a', 100000), wallet('b', 0)];
  const transfers = [transfer('a', 'b', 40000)];
  assert.strictEqual(Engine.walletBalance(wallets[0], [], transfers), 60000);
  assert.strictEqual(Engine.walletBalance(wallets[1], [], transfers), 40000);
  assert.strictEqual(Engine.totalWealth(wallets, [], transfers), 100000);
  assert.strictEqual(Engine.totalWealth(wallets, [], []), 100000);
});

test('total wealth equals income minus expense across wallets', () => {
  const wallets = [wallet('a', 50000), wallet('b', 20000)];
  const txs = [tx('a', 'income', 70000), tx('b', 'expense', 15000)];
  assert.strictEqual(Engine.totalWealth(wallets, txs, [transfer('a', 'b', 10000)]), 125000);
});

test('validateTransfer rejects bad input', () => {
  const wallets = [wallet('a', 100000), wallet('b', 0), wallet('c', 0, { isArchived: true })];
  assert.strictEqual(Engine.validateTransfer(wallets, [], [], { sourceWallet: 'a', destinationWallet: 'b', amount: 50000 }).ok, true);
  assert.strictEqual(Engine.validateTransfer(wallets, [], [], { sourceWallet: 'a', destinationWallet: 'a', amount: 1 }).ok, false);
  assert.strictEqual(Engine.validateTransfer(wallets, [], [], { sourceWallet: 'a', destinationWallet: 'c', amount: 1 }).ok, false);
  assert.strictEqual(Engine.validateTransfer(wallets, [], [], { sourceWallet: 'a', destinationWallet: 'b', amount: 0 }).ok, false);
  assert.strictEqual(Engine.validateTransfer(wallets, [], [], { sourceWallet: 'a', destinationWallet: 'b', amount: 150000 }).ok, false);
  assert.strictEqual(Engine.validateTransfer(wallets, [], [], { sourceWallet: 'x', destinationWallet: 'b', amount: 1 }).ok, false);
});

test('distribution excludes archived, sums to 100, sorted', () => {
  const wallets = [wallet('a', 75000), wallet('b', 25000), wallet('c', 500000, { isArchived: true })];
  const dist = Engine.walletDistribution(wallets, [], []);
  assert.deepStrictEqual(dist.map(d => d.id), ['a', 'b']);
  assert.strictEqual(dist.reduce((s, d) => s + d.percent, 0), 100);
  assert.strictEqual(dist[0].percent, 75);
});

test('summary reports the most active wallet', () => {
  const wallets = [wallet('a', 0), wallet('b', 0)];
  const txs = [tx('a', 'expense', 1), tx('b', 'expense', 1), tx('b', 'income', 1)];
  const s = Engine.walletSummary(wallets, txs, []);
  assert.strictEqual(s.mostActive.id, 'b');
  assert.strictEqual(s.mostActive.count, 2);
});

test('store migration: default wallet created and legacy transactions backfilled', () => {
  mem.saku_transactions = JSON.stringify([
    { id: 'tx_1', type: 'expense', amount: 1000, category: 'Makanan', date: '2026-12-01', time: '08:00', note: '', receiptDataUrl: '' }
  ]);
  delete mem.saku_wallets;
  const wallets = Store.getWallets();
  assert.strictEqual(wallets.length, 1);
  assert.strictEqual(wallets[0].name, 'Dompet Utama');
  assert.strictEqual(Store.getTransactions()[0].walletId, wallets[0].id);
});

test('store: wallet with transactions cannot be deleted, only archived', () => {
  const [w] = Store.getWallets();
  const second = Store.saveWallet({ name: 'BCA', type: 'Bank', initialBalance: 50000 });
  assert.strictEqual(Store.deleteWallet(w.id).ok, false);
  assert.strictEqual(Store.archiveWallet(w.id, true).isArchived, true);
  assert.deepStrictEqual(Store.getWallets(false).map(x => x.id), [second.id]);
  assert.strictEqual(Store.archiveWallet(second.id, true), null, 'last active wallet stays active');
});

test('backup v1 restores into v2 with a default wallet', () => {
  const v1 = JSON.stringify({
    app: 'SAKU',
    backupVersion: 1,
    data: {
      transactions: [{ id: 'tx_a', type: 'income', amount: 5000, category: 'Gaji', date: '2026-11-01', time: '09:00', note: '', receiptDataUrl: '' }],
      budgets: [], goals: [],
      profile: { name: 'Ilham', subtitle: '', dailyReminder: true, theme: 'light' },
      onboarded: true
    }
  });
  const parsed = Backup.parse(v1);
  assert.strictEqual(parsed.data.wallets.length, 1);
  assert.strictEqual(parsed.data.transfers.length, 0);
  assert.strictEqual(parsed.data.transactions[0].walletId, parsed.data.wallets[0].id);
  Backup.apply(parsed.data);
  assert.strictEqual(JSON.parse(mem.saku_wallets).length, 1);
  assert.strictEqual(JSON.parse(mem.saku_transfers).length, 0);
  assert.strictEqual(JSON.parse(mem.saku_transactions)[0].walletId, parsed.data.wallets[0].id);
});

test('backup rejects a newer version and unknown wallets in transfers', () => {
  assert.throws(() => Backup.parse(JSON.stringify({ app: 'SAKU', backupVersion: 99, data: {} })), /lebih baru/);
  const bad = {
    app: 'SAKU', backupVersion: 2,
    data: {
      transactions: [], budgets: [], goals: [], profile: {}, onboarded: true,
      wallets: [{ id: 'a', name: 'A', type: 'Cash', initialBalance: 0 }],
      transfers: [{ id: 't1', sourceWallet: 'a', destinationWallet: 'ghost', amount: 10, date: '2026-12-01' }]
    }
  };
  assert.throws(() => Backup.parse(JSON.stringify(bad)), /dompet tujuannya/);
});

test('build and csv carry wallet info', () => {
  const built = Backup.build();
  assert.strictEqual(built.backupVersion, 2);
  assert.ok(Array.isArray(built.data.wallets));
  assert.ok(Array.isArray(built.data.transfers));
  const lines = Backup.csv().replace(/\s+$/, '').split('\r\n');
  assert.strictEqual(lines[0], '\uFEFFTanggal,Waktu,Jenis,Kategori,Nominal,Catatan,Dompet');
  assert.ok(lines[1].endsWith(',Dompet Utama') || lines[1].split(',').length === 7);
});

console.log('\n' + passed + ' tests passed');
