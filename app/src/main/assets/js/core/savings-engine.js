(function (global) {
  'use strict';

  // Pure savings-goal math. Contributions live in their own ledger; wallet
  // balances subtract them and saved = legacy base (goal.savedAmount) + ledger.

  const PRIORITIES = ['high', 'medium', 'low'];
  const PRIORITY_LABELS = { high: 'Tinggi', medium: 'Sedang', low: 'Rendah' };
  const STATUSES = ['active', 'completed'];

  function num(v) {
    return Math.round(Number(v) || 0);
  }

  function isDate(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(v + 'T00:00:00Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function addMonths(dateISO, n) {
    const parts = String(dateISO).split('-').map(Number);
    const y = parts[0];
    const m = parts[1];
    const d = parts[2];
    const total = y * 12 + (m - 1) + n;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
    return ny + '-' + pad(nm) + '-' + pad(Math.min(d, last));
  }

  function monthsBetween(fromISO, toISO) {
    const a = fromISO.split('-').map(Number);
    const b = toISO.split('-').map(Number);
    return (b[0] - a[0]) * 12 + (b[1] - a[1]) - (b[2] < a[2] ? 1 : 0);
  }

  function normalizeGoal(g) {
    const src = g && typeof g === 'object' ? g : {};
    const status = STATUSES.indexOf(src.status) >= 0 ? src.status : 'active';
    return {
      id: typeof src.id === 'string' ? src.id : '',
      name: String(src.name || '').trim(),
      targetAmount: Math.max(1, num(src.targetAmount)),
      savedAmount: Math.max(0, num(src.savedAmount)),
      targetDate: isDate(src.targetDate) ? src.targetDate : '',
      priority: PRIORITIES.indexOf(src.priority) >= 0 ? src.priority : 'medium',
      monthlyPlan: Math.max(0, num(src.monthlyPlan)),
      status: status,
      completedAt: status === 'completed' && isDate(src.completedAt) ? src.completedAt : '',
      createdAt: isDate(src.createdAt) ? src.createdAt : '',
      icon: typeof src.icon === 'string' && src.icon ? src.icon : 'savings'
    };
  }

  function validateGoal(goal) {
    const g = goal || {};
    if (!String(g.name || '').trim()) return { ok: false, reason: 'Nama target wajib diisi.' };
    if (!isFinite(Number(g.targetAmount)) || num(g.targetAmount) < 1) {
      return { ok: false, reason: 'Target nominal harus lebih dari Rp0.' };
    }
    if (g.targetDate && !isDate(g.targetDate)) return { ok: false, reason: 'Tanggal target tidak valid.' };
    if (g.priority !== undefined && PRIORITIES.indexOf(g.priority) < 0) return { ok: false, reason: 'Prioritas tidak dikenal.' };
    const plan = Number(g.monthlyPlan);
    if (g.monthlyPlan !== undefined && g.monthlyPlan !== '' && (!isFinite(plan) || plan < 0)) {
      return { ok: false, reason: 'Rencana bulanan tidak valid.' };
    }
    return { ok: true, reason: '' };
  }

  function normalizeContribution(c) {
    const src = c && typeof c === 'object' ? c : {};
    return {
      id: typeof src.id === 'string' ? src.id : '',
      goalId: typeof src.goalId === 'string' ? src.goalId : '',
      amount: Math.max(0, num(src.amount)),
      date: isDate(src.date) ? src.date : '',
      walletId: typeof src.walletId === 'string' ? src.walletId : '',
      note: typeof src.note === 'string' ? src.note.trim() : ''
    };
  }

  function validateContribution(c, ctx) {
    const x = c || {};
    const context = ctx || {};
    const amount = num(x.amount);
    if (!isFinite(Number(x.amount)) || amount <= 0) return { ok: false, reason: 'Nominal setoran harus lebih dari Rp0.' };
    if (!isDate(x.date)) return { ok: false, reason: 'Tanggal setoran tidak valid.' };
    // Pelajar mode passes allowWalletless: savings goals don't touch wallets there.
    if (!x.walletId && !context.allowWalletless) return { ok: false, reason: 'Dompet sumber wajib dipilih.' };
    if (x.walletId) {
      if (!context.wallet) return { ok: false, reason: 'Dompet sumber wajib dipilih.' };
      if (context.wallet.isArchived) return { ok: false, reason: 'Dompet yang diarsipkan tidak bisa dipakai.' };
    }
    if (context.goal && context.goal.status === 'completed') return { ok: false, reason: 'Target ini sudah selesai.' };
    if (x.walletId && typeof context.balance === 'number' && context.balance < amount) {
      return { ok: false, reason: 'Saldo ' + context.wallet.name + ' tidak cukup.' };
    }
    return { ok: true, reason: '' };
  }

  function savedOf(goal, contributions) {
    if (!goal) return 0;
    let saved = Math.max(0, num(goal.savedAmount));
    (contributions || []).forEach(c => {
      if (c.goalId === goal.id) saved += Math.max(0, num(c.amount));
    });
    return saved;
  }

  function progress(goal, contributions) {
    const target = Math.max(1, num(goal && goal.targetAmount));
    const saved = savedOf(goal, contributions);
    const remaining = Math.max(0, target - saved);
    const done = !!(goal && goal.status === 'completed') || saved >= target;
    return {
      saved: saved,
      target: target,
      remaining: remaining,
      pct: Math.min(100, Math.round((saved / target) * 1000) / 10),
      done: done
    };
  }

  // Average monthly setoran in the last 3 months; 0 when there is no history.
  function monthlyPace(goal, contributions, todayISO) {
    const today = isDate(todayISO) ? todayISO : new Date().toISOString().slice(0, 10);
    const from = addMonths(today, -3);
    let total = 0;
    let any = false;
    (contributions || []).forEach(c => {
      if (c.goalId !== goal.id || !isDate(c.date)) return;
      if (c.date > from && c.date <= today) { total += Math.max(0, num(c.amount)); any = true; }
    });
    return any ? Math.round(total / 3) : 0;
  }

  // opts: { monthlyContribution, today }
  function projection(goal, contributions, opts) {
    const o = opts || {};
    const today = isDate(o.today) ? o.today : new Date().toISOString().slice(0, 10);
    const p = progress(goal, contributions);
    const deadline = isDate(goal && goal.targetDate) ? goal.targetDate : '';
    const monthsToDeadline = deadline ? monthsBetween(today, deadline) : null;
    const requiredMonthly = p.remaining > 0 && deadline
      ? (monthsToDeadline > 0 ? Math.ceil(p.remaining / monthsToDeadline) : p.remaining)
      : (p.remaining > 0 ? null : 0);
    let monthly = Math.max(0, num(o.monthlyContribution !== undefined ? o.monthlyContribution : (goal && goal.monthlyPlan)));
    if (!monthly && p.remaining > 0) monthly = monthlyPace(goal, contributions, today);

    if (p.done) {
      return {
        saved: p.saved, target: p.target, remaining: 0, pct: 100, done: true,
        monthly: monthly, months: 0, projectedDate: (goal && isDate(goal.completedAt) ? goal.completedAt : today),
        completedAt: goal && isDate(goal.completedAt) ? goal.completedAt : today,
        deadline: deadline, monthsToDeadline: monthsToDeadline, requiredMonthly: 0,
        onTrack: true, late: false
      };
    }
    const late = !!deadline && today > deadline;
    const months = monthly > 0 ? Math.ceil(p.remaining / monthly) : null;
    const projectedDate = months !== null ? addMonths(today, months) : '';
    const onTrack = deadline ? (!!projectedDate && projectedDate <= deadline) : null;
    return {
      saved: p.saved, target: p.target, remaining: p.remaining, pct: p.pct, done: false,
      monthly: monthly, months: months, projectedDate: projectedDate, completedAt: '',
      deadline: deadline, monthsToDeadline: monthsToDeadline, requiredMonthly: requiredMonthly,
      onTrack: onTrack, late: late
    };
  }

  // Active goals first; priority high→low, then nearest deadline.
  function sortGoals(goals, contributions) {
    const prio = { high: 0, medium: 1, low: 2 };
    return (goals || []).slice().sort((a, b) => {
      const da = progress(a, contributions).done ? 1 : 0;
      const db = progress(b, contributions).done ? 1 : 0;
      if (da !== db) return da - db;
      const pa = prio[a.priority] !== undefined ? prio[a.priority] : 1;
      const pb = prio[b.priority] !== undefined ? prio[b.priority] : 1;
      if (pa !== pb) return pa - pb;
      const ta = a.targetDate || '9999-12-31';
      const tb = b.targetDate || '9999-12-31';
      if (ta !== tb) return ta < tb ? -1 : 1;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }

  // What-if simulator: a monthly extra amount is allocated to active goals in
  // priority order; the result is a suggestion only, nothing is stored.
  function simulate(goals, contributions, opts) {
    const o = opts || {};
    const today = isDate(o.today) ? o.today : new Date().toISOString().slice(0, 10);
    const monthlyExtra = Math.max(0, num(o.monthlyExtra));
    const active = sortGoals(goals, contributions).filter(g => g.status !== 'completed' && !progress(g, contributions).done);
    const items = active.map(g => {
      const p = progress(g, contributions);
      const base = projection(g, contributions, { today: today, monthlyContribution: 0 });
      const deadline = isDate(g.targetDate) ? g.targetDate : '';
      return {
        goalId: g.id, name: g.name, priority: g.priority,
        remaining: p.remaining, planMonthly: Math.max(0, num(g.monthlyPlan)), extraMonthly: 0,
        months: null, projectedDate: '', deadline: deadline,
        meetsDeadline: null, requiredMonthly: base.requiredMonthly
      };
    });
    // Waterfall per month: each goal first gets its own monthly plan, then the
    // extra money fills the top-priority goal and overflows once it is done.
    const left = items.map(it => it.remaining);
    const totalLeft = () => left.reduce((s, v) => s + v, 0);
    const monthOf = items.map(() => null);
    const gotExtra = items.map(() => false);
    let month = 0;
    while (totalLeft() > 0 && month < 1200) {
      const before = totalLeft();
      month++;
      for (let i = 0; i < items.length; i++) {
        if (left[i] <= 0) continue;
        const own = Math.min(items[i].planMonthly, left[i]);
        left[i] -= own;
        if (left[i] <= 0 && monthOf[i] === null) monthOf[i] = month;
      }
      let pool = monthlyExtra;
      for (let i = 0; i < items.length && pool > 0; i++) {
        if (left[i] <= 0) continue;
        gotExtra[i] = true;
        const give = Math.min(pool, left[i]);
        left[i] -= give;
        pool -= give;
        if (left[i] <= 0 && monthOf[i] === null) monthOf[i] = month;
      }
      if (totalLeft() >= before) break;
    }
    items.forEach((it, i) => {
      it.months = monthOf[i];
      it.extraMonthly = gotExtra[i] ? monthlyExtra : 0;
      it.monthly = it.planMonthly + it.extraMonthly;
      if (it.months !== null) it.projectedDate = addMonths(today, it.months);
      it.meetsDeadline = it.deadline && it.projectedDate ? it.projectedDate <= it.deadline : null;
    });
    const top = items.length ? items[0] : null;
    return { monthlyExtra: monthlyExtra, items: items, top: top };
  }

  const api = {
    PRIORITIES,
    PRIORITY_LABELS,
    STATUSES,
    isDate,
    addMonths,
    monthsBetween,
    normalizeGoal,
    validateGoal,
    normalizeContribution,
    validateContribution,
    savedOf,
    progress,
    monthlyPace,
    projection,
    sortGoals,
    simulate
  };

  global.SakuSavingsEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
