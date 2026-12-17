(function (global) {
  'use strict';

  const KEYS = {
    ONBOARDED: 'saku_onboarded',
    TX: 'saku_transactions',
    BUDGETS: 'saku_budgets',
    GOALS: 'saku_goals',
    PROFILE: 'saku_profile'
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
      date: tx.date || getTodayISO(),
      time: tx.time || getNowTime(),
      note: (tx.note || '').trim(),
      receiptDataUrl: tx.receiptDataUrl || ''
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

  // Budgets
  function getBudgets(month) {
    const list = readJSON(KEYS.BUDGETS, []);
    if (!Array.isArray(list)) return [];
    return month ? list.filter(b => b.month === month) : list;
  }

  function saveBudget(budget) {
    const list = readJSON(KEYS.BUDGETS, []);
    const month = budget.month || getCurrentMonth();
    const existingIdx = list.findIndex(b => b.category === budget.category && b.month === month);
    const limit = Math.max(0, parseInt(budget.limit, 10) || 0);
    if (existingIdx >= 0) {
      list[existingIdx].limit = limit;
    } else {
      list.push({
        id: 'bdg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        category: budget.category,
        limit: limit,
        month: month
      });
    }
    writeJSON(KEYS.BUDGETS, list);
  }

  function deleteBudget(id) {
    const list = readJSON(KEYS.BUDGETS, []).filter(b => b.id !== id);
    writeJSON(KEYS.BUDGETS, list);
  }

  // Savings Goals
  function getGoals() {
    const list = readJSON(KEYS.GOALS, []);
    return Array.isArray(list) ? list : [];
  }

  function saveGoal(goal) {
    const list = getGoals();
    if (goal.id) {
      const idx = list.findIndex(g => g.id === goal.id);
      if (idx >= 0) {
        list[idx] = {
          ...list[idx],
          name: goal.name.trim(),
          targetAmount: Math.max(1, parseInt(goal.targetAmount, 10) || 0),
          targetDate: goal.targetDate || list[idx].targetDate || ''
        };
        writeJSON(KEYS.GOALS, list);
        return list[idx];
      }
    }
    const item = {
      id: 'goal_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      name: goal.name.trim(),
      targetAmount: Math.max(1, parseInt(goal.targetAmount, 10) || 0),
      savedAmount: Math.max(0, parseInt(goal.savedAmount, 10) || 0),
      targetDate: goal.targetDate || '',
      icon: 'savings'
    };
    list.push(item);
    writeJSON(KEYS.GOALS, list);
    return item;
  }

  function addGoalDeposit(id, amount) {
    const list = getGoals();
    const idx = list.findIndex(g => g.id === id);
    if (idx === -1) return null;
    list[idx].savedAmount = Math.max(0, (list[idx].savedAmount || 0) + (parseInt(amount, 10) || 0));
    writeJSON(KEYS.GOALS, list);
    return list[idx];
  }

  function deleteGoal(id) {
    const list = getGoals().filter(g => g.id !== id);
    writeJSON(KEYS.GOALS, list);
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

  function resetAllData() {
    localStorage.removeItem(KEYS.TX);
    localStorage.removeItem(KEYS.BUDGETS);
    localStorage.removeItem(KEYS.GOALS);
    localStorage.removeItem(KEYS.PROFILE);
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
    addGoalDeposit,
    deleteGoal,
    getProfile,
    saveProfile,
    applyTheme,
    resetAllData,
    initCommonUI,
    animateCount,
    escapeHtml
  };
})(window);
