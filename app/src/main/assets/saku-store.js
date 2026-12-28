(function (global) {
  'use strict';

  const KEYS = {
    ONBOARDED: 'saku_onboarded',
    TX: 'saku_transactions',
    BUDGETS: 'saku_budgets',
    GOALS: 'saku_goals',
    CONTRIBUTIONS: 'saku_contributions',
    PROFILE: 'saku_profile',
    WALLETS: 'saku_wallets',
    TRANSFERS: 'saku_transfers',
    RECURRING: 'saku_recurring',
    USAGE: 'saku_usage_type'
  };

  const CATEGORY_META = {
    'Makanan': { icon: 'restaurant', color: '#166534' },
    'Transportasi': { icon: 'directions_car', color: '#F59E0B' },
    'Belanja': { icon: 'shopping_bag', color: '#22C55E' },
    'Pendidikan': { icon: 'school', color: '#3B82F6' },
    'Hiburan': { icon: 'movie', color: '#EF4444' },
    'Kesehatan': { icon: 'medical_services', color: '#EC4899' },
    'Tagihan': { icon: 'receipt', color: '#8B5CF6' },
    'Kebutuhan Pribadi': { icon: 'face', color: '#14B8A6' },
    'Lainnya': { icon: 'more_horiz', color: '#64748B' },
    'Gaji': { icon: 'payments', color: '#166534' },
    'Freelance': { icon: 'laptop_mac', color: '#22C55E' },
    'Bisnis': { icon: 'storefront', color: '#0EA5E9' },
    'Hadiah': { icon: 'redeem', color: '#F59E0B' },
    'Investasi': { icon: 'trending_up', color: '#10B981' }
  };

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      // Ignore storage quota errors gracefully
    }
  }

  function getTodayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getNowTime() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function getCurrentMonth() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function formatRupiah(amount) {
    const num = Math.round(Number(amount) || 0);
    return 'Rp' + Math.abs(num).toLocaleString('id-ID');
  }

  function formatShortRupiah(amount) {
    const num = Math.abs(Number(amount) || 0);
    if (num >= 1000000) {
      const jt = (num / 1000000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
      return `Rp${jt}jt`;
    }
    if (num >= 1000) {
      const rb = Math.round(num / 1000);
      return `Rp${rb}rb`;
    }
    return `Rp${num}`;
  }

  const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const MONTHS_FULL_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  function formatMonthLabel(ym) {
    if (!ym || ym.length < 7) return '';
    const [y, m] = ym.split('-');
    const idx = parseInt(m, 10) - 1;
    return `${MONTHS_FULL_ID[idx] || m} ${y}`;
  }

  function formatDateLabel(isoDate) {
    if (!isoDate) return '';
    const today = getTodayISO();
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const yesterday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (isoDate === today) return 'Hari Ini';
    if (isoDate === yesterday) return 'Kemarin';
    const [y, m, day] = isoDate.split('-');
    return `${parseInt(day, 10)} ${MONTHS_ID[parseInt(m, 10) - 1] || m} ${y}`;
  }

  function getCategoryMeta(cat) {
    return Object.prototype.hasOwnProperty.call(CATEGORY_META, cat) ? CATEGORY_META[cat] : { icon: 'category', color: '#64748B' };
  }

  // Transactions
  function getTransactions() {
    const list = readJSON(KEYS.TX, []);
    return Array.isArray(list) ? list : [];
  }

  function saveTransactions(list) {
    writeJSON(KEYS.TX, list);
  }

  function getTransaction(id) {
    return getTransactions().find(t => t.id === id) || null;
  }

  function addTransaction(tx) {
    const list = getTransactions();
    const item = {
      id: 'tx_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      type: tx.type === 'income' ? 'income' : 'expense',
      amount: Math.max(0, parseInt(tx.amount, 10) || 0),
      category: tx.category || 'Lainnya',
      walletId: tx.walletId || defaultWalletId(),
      date: tx.date || getTodayISO(),
      time: tx.time || getNowTime(),
      note: (tx.note || '').trim(),
      receiptDataUrl: tx.receiptDataUrl || '',
      ...(tx.recurringRuleId ? { recurringRuleId: tx.recurringRuleId, occurrenceDate: tx.occurrenceDate } : {})
    };
    list.unshift(item);
    list.sort((a, b) => (b.date + ' ' + b.time).localeCompare(a.date + ' ' + a.time));
    saveTransactions(list);
    return item;
  }

  function updateTransaction(id, tx) {
    const list = getTransactions();
    const idx = list.findIndex(t => t.id === id);
    if (idx === -1) return null;
    list[idx] = {
      ...list[idx],
      type: tx.type === 'income' ? 'income' : 'expense',
      amount: Math.max(0, parseInt(tx.amount, 10) || 0),
      category: tx.category || 'Lainnya',
      walletId: getUsageType() === 'pelajar' ? (list[idx].walletId || defaultWalletId()) : (tx.walletId || list[idx].walletId || defaultWalletId()),
      date: tx.date || list[idx].date,
      time: tx.time || list[idx].time,
      note: (tx.note || '').trim(),
      receiptDataUrl: tx.receiptDataUrl !== undefined ? tx.receiptDataUrl : list[idx].receiptDataUrl
    };
    list.sort((a, b) => (b.date + ' ' + b.time).localeCompare(a.date + ' ' + a.time));
    saveTransactions(list);
    return list[idx];
  }

  function deleteTransaction(id) {
    const list = getTransactions().filter(t => t.id !== id);
    saveTransactions(list);
  }

  // Budgets — stored shape is the v4 record; legacy {category, limit, month}
  // is converted on read so old local data keeps working without a manual step.
  const BUDGET_PERIODS = ['monthly', 'yearly'];
  const BUDGET_THRESHOLDS = [50, 80, 100, 110];

  function budgetIsMonth(v) {
    return typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
  }

  function budgetIsDate(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }

  function budgetMonthRange(ym) {
    const y = parseInt(ym.slice(0, 4), 10);
    const m = parseInt(ym.slice(5, 7), 10);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { startDate: ym + '-01', endDate: ym + '-' + String(last).padStart(2, '0') };
  }

  function normalizeBudgetRecord(b) {
    if (!b || typeof b !== 'object') return null;
    const legacyMonth = budgetIsMonth(b.month) ? b.month : '';
    const range = legacyMonth ? budgetMonthRange(legacyMonth) : { startDate: '', endDate: '' };
    const categoryId = typeof b.categoryId === 'string' && b.categoryId.trim()
      ? b.categoryId.trim()
      : (typeof b.category === 'string' ? b.category.trim() : '');
    const rawAmount = b.amount !== undefined ? Number(b.amount) : Number(b.limit);
    const thresholds = Array.isArray(b.thresholds) && b.thresholds.length
      ? b.thresholds.map(n => Math.round(Number(n))).filter((n, i, a) => isFinite(n) && n > 0 && a.indexOf(n) === i)
      : BUDGET_THRESHOLDS.slice();
    const notified = {};
    if (b.notified && typeof b.notified === 'object' && !Array.isArray(b.notified)) {
      Object.keys(b.notified).forEach(m => {
        if (!budgetIsMonth(m) || !Array.isArray(b.notified[m])) return;
        const vals = b.notified[m].map(Number).filter(n => isFinite(n));
        if (vals.length) notified[m] = Array.from(new Set(vals)).sort((x, y) => x - y);
      });
    }
    const endDate = b.endDate === '' ? '' : (budgetIsDate(b.endDate) ? b.endDate : range.endDate);
    return {
      id: typeof b.id === 'string' ? b.id : '',
      categoryId: categoryId,
      amount: Math.max(0, Math.round(isFinite(rawAmount) ? rawAmount : 0)),
      period: BUDGET_PERIODS.indexOf(b.period) >= 0 ? b.period : 'monthly',
      startDate: budgetIsDate(b.startDate) ? b.startDate : range.startDate,
      endDate: endDate,
      rollover: !!b.rollover,
      thresholds: thresholds.length ? thresholds.sort((x, y) => x - y) : BUDGET_THRESHOLDS.slice(),
      notified: notified,
      createdAt: budgetIsDate(b.createdAt) ? b.createdAt : ''
    };
  }

  function getBudgets(month) {
    const raw = readJSON(KEYS.BUDGETS, []);
    const list = (Array.isArray(raw) ? raw : []).map(normalizeBudgetRecord).filter(Boolean);
    // Legacy local records have no id: assign a stable synthetic id so edit/delete work.
    const used = new Set(list.map(b => b.id).filter(Boolean));
    list.forEach((b, i) => {
      if (b.id) return;
      let id = 'bdg_legacy_' + (i + 1);
      while (used.has(id)) id += '_';
      used.add(id);
      b.id = id;
    });
    if (!month || !budgetIsMonth(month)) return month ? [] : list;
    const r = budgetMonthRange(month);
    return list.filter(b => b.startDate && b.startDate <= r.endDate && (!b.endDate || b.endDate >= r.startDate));
  }

  // Throws Error(reason) on invalid input so UI can show the message.
  function saveBudget(budget) {
    if (getUsageType() === 'pelajar') throw new Error('Anggaran tidak tersedia di mode Pelajar.');
    const E = global.SakuBudgetEngine;
    const list = getBudgets();
    const src = budget || {};
    const existing = src.id ? list.find(b => b.id === src.id) : null;
    const merged = normalizeBudgetRecord({ ...(existing || {}), ...src });
    merged.id = existing ? existing.id : (src.id || '');
    merged.createdAt = existing ? existing.createdAt : (src.createdAt || '');
    if (E) {
      const check = E.validateBudget(merged);
      if (!check.ok) throw new Error(check.reason);
    } else {
      if (!merged.categoryId) throw new Error('Kategori anggaran wajib diisi.');
      if (!(merged.amount > 0)) throw new Error('Nominal anggaran harus lebih dari Rp0.');
      if (!budgetIsDate(merged.startDate)) throw new Error('Tanggal mulai anggaran tidak valid.');
    }
    if (existing) {
      list[list.findIndex(b => b.id === existing.id)] = merged;
    } else {
      // Same category + period + start date replaces the existing plan instead of duplicating.
      const dupIdx = list.findIndex(b => b.categoryId === merged.categoryId && b.period === merged.period && b.startDate === merged.startDate);
      if (dupIdx >= 0) {
        merged.id = list[dupIdx].id;
        merged.createdAt = list[dupIdx].createdAt;
        merged.notified = Object.assign({}, list[dupIdx].notified, merged.notified);
        list[dupIdx] = merged;
      } else {
        merged.id = 'bdg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
        merged.createdAt = getTodayISO();
        list.push(merged);
      }
    }
    writeJSON(KEYS.BUDGETS, list);
    return merged;
  }

  function deleteBudget(id) {
    const list = getBudgets().filter(b => b.id !== id);
    writeJSON(KEYS.BUDGETS, list);
  }

  // Savings Goals
  // goal.savedAmount is the legacy opening balance (not tied to a wallet).
  // New money comes from the contributions ledger; saved = savedAmount + ledger.
  function normalizeGoalRecord(g) {
    const E = global.SakuSavingsEngine;
    const n = E ? E.normalizeGoal(g) : {
      id: g && g.id, name: String((g && g.name) || '').trim(),
      targetAmount: Math.max(1, parseInt(g && g.targetAmount, 10) || 0),
      savedAmount: Math.max(0, parseInt(g && g.savedAmount, 10) || 0),
      targetDate: (g && g.targetDate) || '', priority: 'medium', monthlyPlan: 0,
      status: 'active', completedAt: '', createdAt: (g && g.createdAt) || '', icon: 'savings'
    };
    return n;
  }

  function getGoals() {
    const list = readJSON(KEYS.GOALS, []);
    return Array.isArray(list) ? list.filter(g => g && typeof g === 'object').map(normalizeGoalRecord) : [];
  }

  function getGoalContributions(goalId) {
    const list = readJSON(KEYS.CONTRIBUTIONS, []);
    const E = global.SakuSavingsEngine;
    const out = Array.isArray(list) ? list.filter(c => c && typeof c === 'object').map(c => (E ? E.normalizeContribution(c) : c)) : [];
    return goalId ? out.filter(c => c.goalId === goalId) : out;
  }

  function walletBalanceFor(wallet, contributions) {
    const WE = global.SakuWalletEngine;
    if (WE) return WE.walletBalance(wallet, getTransactions(), getTransfers(), contributions);
    let bal = Number(wallet.initialBalance) || 0;
    getTransactions().forEach(t => {
      if (t.walletId === wallet.id) bal += (t.type === 'income' ? 1 : -1) * (Number(t.amount) || 0);
    });
    getTransfers().forEach(tr => {
      if (tr.sourceWallet === wallet.id) bal -= Number(tr.amount) || 0;
      if (tr.destinationWallet === wallet.id) bal += Number(tr.amount) || 0;
    });
    (contributions || []).forEach(c => { if (c.walletId === wallet.id) bal -= Number(c.amount) || 0; });
    return bal;
  }

  // Throws Error(reason) so the sheet can show the validation message.
  function saveGoal(goal) {
    const E = global.SakuSavingsEngine;
    const list = readJSON(KEYS.GOALS, []).filter(g => g && typeof g === 'object');
    const src = goal || {};
    const idx = src.id ? list.findIndex(g => g.id === src.id) : -1;
    const existing = idx >= 0 ? normalizeGoalRecord(list[idx]) : null;
    const merged = { ...(existing || {}), ...src };
    merged.name = String(merged.name || '').trim();
    if (merged.monthlyPlan === '' || merged.monthlyPlan === undefined || merged.monthlyPlan === null) merged.monthlyPlan = 0;
    const check = E ? E.validateGoal(merged) : { ok: !!merged.name && Number(merged.targetAmount) > 0, reason: 'Lengkapi nama dan target nominal.' };
    if (!check.ok) throw new Error(check.reason);
    const clean = normalizeGoalRecord(merged);
    clean.id = existing ? existing.id : ('goal_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5));
    clean.createdAt = existing ? (existing.createdAt || getTodayISO()) : getTodayISO();
    const contributions = getGoalContributions();
    const saved = E ? E.savedOf(clean, contributions) : clean.savedAmount;
    if (saved >= clean.targetAmount) {
      clean.status = 'completed';
      clean.completedAt = existing && existing.completedAt ? existing.completedAt : (clean.completedAt || getTodayISO());
    } else if (clean.status === 'completed') {
      clean.status = 'active';
      clean.completedAt = '';
    }
    if (existing) list[idx] = clean; else list.unshift(clean);
    writeJSON(KEYS.GOALS, list);
    return clean;
  }

  // A contribution takes money from a wallet into the goal ledger. Wallet balance
  // is derived (so it drops), but total wealth is not double-counted.
  function addGoalContribution(goalId, payload) {
    const E = global.SakuSavingsEngine;
    const goals = readJSON(KEYS.GOALS, []).filter(g => g && typeof g === 'object');
    const gIdx = goals.findIndex(g => g.id === goalId);
    if (gIdx < 0) return { ok: false, reason: 'Target tabungan tidak ditemukan.' };
    const goal = normalizeGoalRecord(goals[gIdx]);
    const p = payload || {};
    const isPelajar = getUsageType() === 'pelajar';
    const wallet = isPelajar ? null : getWallet(p.walletId || defaultWalletId());
    const contributions = readJSON(KEYS.CONTRIBUTIONS, []);
    const list = Array.isArray(contributions) ? contributions.filter(c => c && typeof c === 'object') : [];
    const amount = Math.round(Number(p.amount) || 0);
    const entry = {
      id: 'ctr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      goalId: goal.id,
      amount: amount,
      date: p.date || getTodayISO(),
      walletId: isPelajar ? '' : (wallet ? wallet.id : ''),
      note: String(p.note || '').trim()
    };
    const check = E
      ? E.validateContribution(entry, isPelajar ? { goal: goal, allowWalletless: true } : { goal: goal, wallet: wallet, balance: wallet ? walletBalanceFor(wallet, list) : 0 })
      : (amount > 0 && (isPelajar || wallet) ? { ok: true, reason: '' } : { ok: false, reason: 'Nominal atau dompet tidak valid.' });
    if (!check.ok) return { ok: false, reason: check.reason };
    list.push(entry);
    writeJSON(KEYS.CONTRIBUTIONS, list);
    goals[gIdx] = goal;
    const prog = E ? E.progress(goal, list) : { done: (goal.savedAmount + amount) >= goal.targetAmount };
    if (prog.done) {
      goal.status = 'completed';
      goal.completedAt = entry.date;
      writeJSON(KEYS.GOALS, goals);
    }
    return { ok: true, contribution: entry, goal: goal };
  }

  function deleteGoalContribution(id) {
    const list = getGoalContributions();
    const target = list.find(c => c.id === id);
    if (!target) return false;
    writeJSON(KEYS.CONTRIBUTIONS, list.filter(c => c.id !== id));
    const goals = readJSON(KEYS.GOALS, []).filter(g => g && typeof g === 'object');
    const idx = goals.findIndex(g => g.id === target.goalId);
    if (idx >= 0) {
      const goal = normalizeGoalRecord(goals[idx]);
      const E = global.SakuSavingsEngine;
      const saved = E ? E.savedOf(goal, list.filter(c => c.id !== id)) : goal.savedAmount;
      if (goal.status === 'completed' && saved < goal.targetAmount) {
        goal.status = 'active';
        goal.completedAt = '';
        goals[idx] = goal;
        writeJSON(KEYS.GOALS, goals);
      }
    }
    return true;
  }

  function deleteGoal(id) {
    writeJSON(KEYS.GOALS, getGoals().filter(g => g.id !== id));
    writeJSON(KEYS.CONTRIBUTIONS, getGoalContributions().filter(c => c.goalId !== id));
  }
  // Recurring rules: confirmation/dedupe logic stays here so every screen shares it.
  function getRecurringRules() {
    const list = readJSON(KEYS.RECURRING, []);
    return Array.isArray(list) ? list : [];
  }

  function getRecurringRule(id) {
    return getRecurringRules().find(r => r.id === id) || null;
  }

  // Throws Error(reason) so UI and callers can show the validation message.
  function saveRecurringRule(rule) {
    const E = global.SakuRecurringEngine;
    const list = getRecurringRules();
    const existing = rule && rule.id ? list.find(r => r.id === rule.id) : null;
    const isPelajar = getUsageType() === 'pelajar';
    const merged = { ...(existing || {}), ...(rule || {}) };
    if (isPelajar && !merged.walletId && existing && existing.walletId) merged.walletId = existing.walletId;
    if (!merged.walletId || (isPelajar && !getWallets(false).some(w => w.id === merged.walletId))) merged.walletId = defaultWalletId();
    if (merged.interval === undefined || merged.interval === null || merged.interval === '') merged.interval = 1;
    const check = E.validateRule(merged, getWallets());
    if (!check.ok) throw new Error(check.reason);
    const clean = E.normalizeRule(merged, getTodayISO());
    clean.nextOccurrence = E.nextOccurrence(clean, getTodayISO());
    if (existing) {
      const idx = list.findIndex(r => r.id === existing.id);
      clean.id = existing.id;
      clean.createdAt = existing.createdAt || clean.createdAt;
      list[idx] = clean;
    } else {
      clean.id = 'rec_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
      clean.createdAt = getTodayISO();
      list.unshift(clean);
    }
    writeJSON(KEYS.RECURRING, list);
    return clean;
  }

  function deleteRecurringRule(id) {
    writeJSON(KEYS.RECURRING, getRecurringRules().filter(r => r.id !== id));
  }

  // Creates the transaction for one occurrence. Repeating the same rule+date returns
  // the existing transaction instead of duplicating it (dedupe key).
  function confirmRecurring(ruleId, occurrenceDate) {
    const E = global.SakuRecurringEngine;
    const rule = getRecurringRule(ruleId);
    if (!rule) return { ok: false, reason: 'Transaksi berulang tidak ditemukan.' };
    if (!E.isOccurrence(rule, occurrenceDate)) return { ok: false, reason: 'Tanggal tidak termasuk jadwal.' };
    const existing = getTransactions().find(t => t.recurringRuleId === ruleId && t.occurrenceDate === occurrenceDate);
    if (existing) return { ok: true, existing: true, tx: existing };
    const isPelajar = getUsageType() === 'pelajar';
    const wallet = getWallet(rule.walletId);
    if (!isPelajar && (!wallet || wallet.isArchived)) return { ok: false, reason: 'Dompet aturan ini tidak aktif. Ubah dompetnya dulu.' };
    const tx = addTransaction({
      type: rule.type,
      amount: rule.amount,
      category: rule.categoryId || 'Lainnya',
      walletId: isPelajar ? ((wallet && !wallet.isArchived) ? wallet.id : defaultWalletId()) : rule.walletId,
      date: occurrenceDate,
      note: rule.title,
      recurringRuleId: ruleId,
      occurrenceDate: occurrenceDate
    });
    return { ok: true, existing: false, tx: tx };
  }

  function dismissRecurring(ruleId, occurrenceDate) {
    const list = getRecurringRules();
    const idx = list.findIndex(r => r.id === ruleId);
    if (idx === -1) return null;
    const skipped = Array.isArray(list[idx].skippedDates) ? list[idx].skippedDates.slice() : [];
    if (skipped.indexOf(occurrenceDate) < 0) skipped.push(occurrenceDate);
    list[idx] = { ...list[idx], skippedDates: skipped };
    writeJSON(KEYS.RECURRING, list);
    return list[idx];
  }

  // Only rules the user explicitly marked autoPost create transactions on their own.
  function autoPostDue(todayISO) {
    const E = global.SakuRecurringEngine;
    if (!E) return 0;
    const today = E.isDate(todayISO) ? todayISO : getTodayISO();
    let created = 0;
    getRecurringRules().forEach(rule => {
      if (!rule.autoPost || rule.status !== 'active') return;
      E.dueOccurrences(rule, today, getTransactions()).forEach(date => {
        const res = confirmRecurring(rule.id, date);
        if (res.ok && !res.existing) created++;
      });
    });
    return created;
  }

  // Wallets
  const WALLET_TYPES = ['Cash', 'Bank', 'E-wallet', 'Savings', 'Other'];

  function normalizeWallet(w) {
    return {
      id: w.id,
      name: String(w.name || 'Dompet').trim() || 'Dompet',
      type: WALLET_TYPES.indexOf(w.type) >= 0 ? w.type : 'Cash',
      initialBalance: Math.max(0, parseInt(w.initialBalance, 10) || 0),
      createdAt: w.createdAt || getTodayISO(),
      isArchived: !!w.isArchived
    };
  }

  // Creates the default wallet on first use and backfills walletId on legacy transactions.
  function migrateWallets() {
    let list = readJSON(KEYS.WALLETS, null);
    if (!Array.isArray(list) || list.length === 0) {
      list = [normalizeWallet({
        id: 'wal_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        name: 'Dompet Utama',
        type: 'Cash',
        initialBalance: 0
      })];
      writeJSON(KEYS.WALLETS, list);
    }
    const fallback = (list.find(w => !w.isArchived) || list[0]).id;
    const txs = getTransactions();
    let changed = false;
    txs.forEach(t => {
      if (!t.walletId || !list.some(w => w.id === t.walletId)) {
        t.walletId = fallback;
        changed = true;
      }
    });
    if (changed) saveTransactions(txs);
    return list;
  }

  function getWallets(includeArchived) {
    const list = migrateWallets();
    return includeArchived === false ? list.filter(w => !w.isArchived) : list;
  }

  function getWallet(id) {
    return getWallets().find(w => w.id === id) || null;
  }

  function defaultWalletId() {
    const list = getWallets();
    return (list.find(w => !w.isArchived) || list[0]).id;
  }

  function saveWallet(wallet) {
    if (getUsageType() === 'pelajar') throw new Error('Dompet tidak tersedia di mode Pelajar.');
    const list = migrateWallets();
    const clean = normalizeWallet(wallet);
    if (wallet.id) {
      const idx = list.findIndex(w => w.id === wallet.id);
      if (idx >= 0) {
        clean.isArchived = list[idx].isArchived;
        clean.createdAt = list[idx].createdAt;
        list[idx] = clean;
        writeJSON(KEYS.WALLETS, list);
        return clean;
      }
    }
    clean.id = 'wal_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
    list.push(clean);
    writeJSON(KEYS.WALLETS, list);
    return clean;
  }

  function archiveWallet(id, archived) {
    if (getUsageType() === 'pelajar') return null;
    const list = migrateWallets();
    const idx = list.findIndex(w => w.id === id);
    if (idx === -1) return null;
    if (archived && !list[idx].isArchived && list.filter(w => !w.isArchived).length <= 1) return null;
    list[idx].isArchived = !!archived;
    writeJSON(KEYS.WALLETS, list);
    return list[idx];
  }

  // A wallet with transactions or transfers is archived instead of deleted, so history stays valid.
  function deleteWallet(id) {
    if (getUsageType() === 'pelajar') return { ok: false, reason: 'Dompet tidak tersedia di mode Pelajar.' };
    const list = migrateWallets();
    if (list.filter(w => w.id !== id).length === 0) return { ok: false, reason: 'Minimal satu dompet harus ada.' };
    const used = getTransactions().some(t => t.walletId === id) ||
      getTransfers().some(t => t.sourceWallet === id || t.destinationWallet === id) ||
      getGoalContributions().some(c => c.walletId === id);
    if (used) return { ok: false, reason: 'Dompet masih punya transaksi. Arsipkan saja.' };
    writeJSON(KEYS.WALLETS, list.filter(w => w.id !== id));
    return { ok: true };
  }

  // Transfers: one record, balances are derived, so both sides can never drift apart.
  function getTransfers() {
    const list = readJSON(KEYS.TRANSFERS, []);
    return Array.isArray(list) ? list : [];
  }

  function addTransfer(transfer) {
    if (getUsageType() === 'pelajar') throw new Error('Transfer tidak tersedia di mode Pelajar.');
    const list = getTransfers();
    const item = {
      id: 'trf_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      sourceWallet: transfer.sourceWallet,
      destinationWallet: transfer.destinationWallet,
      amount: Math.max(0, parseInt(transfer.amount, 10) || 0),
      date: transfer.date || getTodayISO(),
      note: (transfer.note || '').trim()
    };
    list.push(item);
    list.sort((a, b) => b.date.localeCompare(a.date));
    writeJSON(KEYS.TRANSFERS, list);
    return item;
  }

  function deleteTransfer(id) {
    writeJSON(KEYS.TRANSFERS, getTransfers().filter(t => t.id !== id));
  }

  // Profile & Preferences
  function getProfile() {
    return readJSON(KEYS.PROFILE, {
      name: 'Pengguna',
      subtitle: 'Catatan Keuangan Pribadi',
      dailyReminder: true,
      theme: 'light'
    });
  }

  function saveProfile(patch) {
    const current = getProfile();
    const next = { ...current, ...patch };
    writeJSON(KEYS.PROFILE, next);
    return next;
  }

  function applyTheme() {
    const p = getProfile();
    if (p.theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }

  // Mode pemakaian: 'pelajar' menyembunyikan anggaran & dompet.
  function getUsageType() {
    return localStorage.getItem(KEYS.USAGE) === 'pelajar' ? 'pelajar' : 'dewasa';
  }

  function saveUsageType(type) {
    const clean = type === 'pelajar' ? 'pelajar' : 'dewasa';
    localStorage.setItem(KEYS.USAGE, clean);
    return clean;
  }

  function resetAllData() {
    localStorage.removeItem(KEYS.TX);
    localStorage.removeItem(KEYS.BUDGETS);
    localStorage.removeItem(KEYS.GOALS);
    localStorage.removeItem(KEYS.CONTRIBUTIONS);
    localStorage.removeItem(KEYS.PROFILE);
    localStorage.removeItem(KEYS.WALLETS);
    localStorage.removeItem(KEYS.TRANSFERS);
    localStorage.removeItem(KEYS.RECURRING);
    localStorage.removeItem(KEYS.USAGE);
    localStorage.removeItem('saku_recurring_notified');
    localStorage.removeItem('saku_recurring_scheduled');
    localStorage.removeItem(KEYS.ONBOARDED);
  }

  function updateStatusClock() {
    const now = getNowTime();
    document.querySelectorAll('.saku-clock').forEach(el => {
      el.textContent = now;
    });
  }

  function initCommonUI() {
    applyTheme();
    updateStatusClock();
    setInterval(updateStatusClock, 30000);
  }

  function animateCount(el, targetValue, prefix = 'Rp', duration = 450) {
    if (!el) return;
    const start = 0;
    const startTime = performance.now();
    const absTarget = Math.abs(Math.round(targetValue || 0));
    if (absTarget === 0) {
      el.textContent = prefix + '0';
      return;
    }
    function frame(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(start + (absTarget - start) * eased);
      el.textContent = (targetValue < 0 ? '-' : '') + prefix + current.toLocaleString('id-ID');
      if (progress < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  global.SakuStore = {
    KEYS,
    MONTHS_ID,
    MONTHS_FULL_ID,
    getTodayISO,
    getNowTime,
    getCurrentMonth,
    formatRupiah,
    formatShortRupiah,
    formatMonthLabel,
    formatDateLabel,
    getCategoryMeta,
    getTransactions,
    getTransaction,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    getBudgets,
    saveBudget,
    deleteBudget,
    getGoals,
    saveGoal,
    addGoalContribution,
    getGoalContributions,
    deleteGoalContribution,
    deleteGoal,
    WALLET_TYPES,
    getWallets,
    getWallet,
    saveWallet,
    archiveWallet,
    deleteWallet,
    getTransfers,
    addTransfer,
    deleteTransfer,
    getRecurringRules,
    getRecurringRule,
    saveRecurringRule,
    deleteRecurringRule,
    confirmRecurring,
    dismissRecurring,
    autoPostDue,
    getProfile,
    saveProfile,
    getUsageType,
    saveUsageType,
    applyTheme,
    resetAllData,
    initCommonUI,
    animateCount,
    escapeHtml
  };
})(window);
