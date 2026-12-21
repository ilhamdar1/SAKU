(function (global) {
  'use strict';

  // Pure wallet math. Balances are always derived from the ledger + transfers,
  // never stored, so a transfer can never desync the two sides.

  function num(v) {
    return Math.round(Number(v) || 0);
  }

  // Goal contributions are money moved out of a wallet into a savings goal, so
  // they reduce the wallet balance without counting as an expense transaction.
  function walletBalance(wallet, transactions, transfers, contributions) {
    if (!wallet) return 0;
    let balance = num(wallet.initialBalance);
    (transactions || []).forEach(t => {
      if (t.walletId !== wallet.id) return;
      balance += (t.type === 'income' ? 1 : -1) * num(t.amount);
    });
    (transfers || []).forEach(tr => {
      if (tr.sourceWallet === wallet.id) balance -= num(tr.amount);
      if (tr.destinationWallet === wallet.id) balance += num(tr.amount);
    });
    (contributions || []).forEach(c => {
      if (c.walletId === wallet.id) balance -= num(c.amount);
    });
    return balance;
  }

  function walletSummary(wallets, transactions, transfers, contributions) {
    const list = (wallets || []).map(w => ({
      id: w.id,
      name: w.name,
      type: w.type,
      isArchived: !!w.isArchived,
      initialBalance: num(w.initialBalance),
      balance: walletBalance(w, transactions, transfers, contributions)
    }));
    const total = list.reduce((sum, w) => sum + w.balance, 0);
    const counts = {};
    (transactions || []).forEach(t => {
      counts[t.walletId] = (counts[t.walletId] || 0) + 1;
    });
    let mostActive = null;
    list.forEach(w => {
      const count = counts[w.id] || 0;
      if (count > 0 && (!mostActive || count > mostActive.count)) {
        mostActive = { id: w.id, name: w.name, count: count };
      }
    });
    return { total: total, wallets: list, mostActive: mostActive };
  }

  function totalWealth(wallets, transactions, transfers, contributions) {
    return walletSummary(wallets, transactions, transfers, contributions).total;
  }

  // Active balances only, normalized to 100%. Zero/negative wallets get 0%.
  function walletDistribution(wallets, transactions, transfers, contributions) {
    const active = walletSummary(wallets, transactions, transfers, contributions)
      .wallets.filter(w => !w.isArchived && w.balance > 0);
    const sum = active.reduce((s, w) => s + w.balance, 0);
    return active.map(w => ({
      id: w.id,
      name: w.name,
      balance: w.balance,
      percent: sum > 0 ? Math.round((w.balance / sum) * 100) : 0
    })).sort((a, b) => b.balance - a.balance);
  }

  function validateTransfer(wallets, transactions, transfers, payload, contributions) {
    const amount = num(payload && payload.amount);
    const source = (wallets || []).find(w => w.id === (payload && payload.sourceWallet));
    const dest = (wallets || []).find(w => w.id === (payload && payload.destinationWallet));
    if (!source || !dest) return { ok: false, reason: 'Dompet asal dan tujuan wajib dipilih.' };
    if (source.id === dest.id) return { ok: false, reason: 'Dompet asal dan tujuan tidak boleh sama.' };
    if (source.isArchived || dest.isArchived) return { ok: false, reason: 'Dompet yang diarsipkan tidak bisa dipakai.' };
    if (amount <= 0) return { ok: false, reason: 'Nominal transfer harus lebih dari 0.' };
    if (walletBalance(source, transactions, transfers, contributions) < amount) {
      return { ok: false, reason: 'Saldo ' + source.name + ' tidak cukup.' };
    }
    return { ok: true, reason: '' };
  }

  const api = {
    walletBalance,
    walletSummary,
    totalWealth,
    walletDistribution,
    validateTransfer
  };

  global.SakuWalletEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
