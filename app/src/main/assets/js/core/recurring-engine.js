(function (global) {
  'use strict';

  // Pure recurring-schedule math: no DOM, no storage, no clock reads.
  // Dates are YYYY-MM-DD strings; month/year occurrences clamp to the anchor day
  // and fall back to the last day of shorter months (31 -> 30/28/29, Feb 29 -> Feb 28).

  const FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'];
  const STATUSES = ['active', 'paused'];
  const MISSED_POLICIES = ['all', 'latest', 'skip'];
  const MAX_OCCURRENCES = 5000; // shortcut: caps a single range expansion; split ranges if ever needed

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function daysInMonth(y, m) {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }

  function isDate(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const p = v.split('-').map(Number);
    return p[1] >= 1 && p[1] <= 12 && p[2] >= 1 && p[2] <= daysInMonth(p[0], p[1]);
  }

  function toUTC(v) {
    const p = v.split('-').map(Number);
    return Date.UTC(p[0], p[1] - 1, p[2]);
  }

  function addDays(v, n) {
    const d = new Date(toUTC(v) + n * 86400000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function diffDays(a, b) {
    return Math.round((toUTC(b) - toUTC(a)) / 86400000);
  }

  function freq(rule) {
    return FREQUENCIES.indexOf(rule.frequency) >= 0 ? rule.frequency : 'monthly';
  }

  function intervalOf(rule) {
    const n = parseInt(rule.interval, 10);
    return n >= 1 ? n : 1;
  }

  // k-th occurrence (k >= 0) counted from startDate, ignoring endDate.
  function occurrenceAt(rule, k) {
    const interval = intervalOf(rule);
    const p = rule.startDate.split('-').map(Number);
    const sy = p[0], sm = p[1], sd = p[2];
    const f = freq(rule);
    if (f === 'daily') return addDays(rule.startDate, k * interval);
    if (f === 'weekly') return addDays(rule.startDate, k * interval * 7);
    if (f === 'monthly') {
      const mi = sy * 12 + (sm - 1) + k * interval;
      const y = Math.floor(mi / 12);
      const m = (mi % 12) + 1;
      return y + '-' + pad(m) + '-' + pad(Math.min(sd, daysInMonth(y, m)));
    }
    const y = sy + k * interval;
    return y + '-' + pad(sm) + '-' + pad(Math.min(sd, daysInMonth(y, sm)));
  }

  function occurrencesBetween(rule, fromDate, toDate) {
    if (!rule || !isDate(rule.startDate)) return [];
    let from = isDate(fromDate) && fromDate > rule.startDate ? fromDate : rule.startDate;
    let to = isDate(toDate) ? toDate : '9999-12-31';
    if (isDate(rule.endDate) && rule.endDate < to) to = rule.endDate;
    if (to < from) return [];

    const start = rule.startDate;
    const interval = intervalOf(rule);
    const f = freq(rule);
    const fp = from.split('-').map(Number);
    const sp = start.split('-').map(Number);
    let k = 0;
    if (f === 'daily') k = Math.max(0, Math.floor(diffDays(start, from) / interval));
    else if (f === 'weekly') k = Math.max(0, Math.floor(diffDays(start, from) / (interval * 7)));
    else if (f === 'monthly') k = Math.max(0, Math.floor(((fp[0] - sp[0]) * 12 + (fp[1] - sp[1])) / interval));
    else k = Math.max(0, Math.floor((fp[0] - sp[0]) / interval));

    while (occurrenceAt(rule, k) < from) k++;
    const out = [];
    while (out.length < MAX_OCCURRENCES) {
      const d = occurrenceAt(rule, k);
      if (d > to) break;
      out.push(d);
      k++;
    }
    return out;
  }

  function nextOccurrence(rule, fromDate) {
    const from = isDate(fromDate) ? fromDate : (rule && rule.startDate);
    const list = occurrencesBetween(rule, from, rule && rule.endDate ? rule.endDate : '9999-12-31');
    return list.length ? list[0] : '';
  }

  function isOccurrence(rule, dateISO) {
    if (!isDate(dateISO)) return false;
    return occurrencesBetween(rule, dateISO, dateISO).length > 0;
  }

  function dedupeKey(ruleId, occurrenceDate) {
    return String(ruleId) + '|' + String(occurrenceDate);
  }

  function isPosted(transactions, ruleId, occurrenceDate) {
    return (transactions || []).some(t => t.recurringRuleId === ruleId && t.occurrenceDate === occurrenceDate);
  }

  // Occurrences that are due (<= today), not skipped and not yet turned into transactions.
  // missedPolicy: 'all' = every missed date, 'latest' = only the newest due date,
  // 'skip' = only today's occurrence (missed dates are ignored).
  function dueOccurrences(rule, todayISO, transactions) {
    if (!rule || rule.status === 'paused' || !isDate(todayISO)) return [];
    const skipped = Array.isArray(rule.skippedDates) ? rule.skippedDates : [];
    let list = occurrencesBetween(rule, rule.startDate, todayISO).filter(d =>
      skipped.indexOf(d) < 0 && !isPosted(transactions, rule.id, d)
    );
    const policy = MISSED_POLICIES.indexOf(rule.missedPolicy) >= 0 ? rule.missedPolicy : 'all';
    if (policy === 'skip') list = list.filter(d => d === todayISO);
    if (policy === 'latest') list = list.slice(-1);
    return list;
  }

  function validateRule(rule, wallets) {
    if (!rule || typeof rule !== 'object') return { ok: false, reason: 'Data transaksi berulang tidak valid.' };
    const title = typeof rule.title === 'string' ? rule.title.trim() : '';
    if (!title) return { ok: false, reason: 'Judul transaksi berulang wajib diisi.' };
    if (rule.type !== 'income' && rule.type !== 'expense') return { ok: false, reason: 'Jenis transaksi tidak dikenal.' };
    const amount = Number(rule.amount);
    if (!isFinite(amount) || Math.round(amount) <= 0) return { ok: false, reason: 'Nominal harus lebih dari 0.' };
    if (typeof rule.categoryId !== 'string' || !rule.categoryId.trim()) return { ok: false, reason: 'Kategori wajib dipilih.' };
    const status = STATUSES.indexOf(rule.status) >= 0 ? rule.status : 'active';
    if (Array.isArray(wallets)) {
      const wallet = wallets.find(w => w.id === rule.walletId);
      if (!wallet) return { ok: false, reason: 'Dompet wajib dipilih.' };
      if (status === 'active' && wallet.isArchived) return { ok: false, reason: 'Dompet yang diarsipkan tidak bisa dipakai.' };
    }
    if (FREQUENCIES.indexOf(rule.frequency) < 0) return { ok: false, reason: 'Frekuensi tidak dikenal.' };
    const interval = Number(rule.interval);
    if (!isFinite(interval) || Math.floor(interval) !== interval || interval < 1 || interval > 999) {
      return { ok: false, reason: 'Interval harus 1 sampai 999.' };
    }
    if (!isDate(rule.startDate)) return { ok: false, reason: 'Tanggal mulai tidak valid.' };
    if (rule.endDate && (!isDate(rule.endDate) || rule.endDate < rule.startDate)) {
      return { ok: false, reason: 'Tanggal berakhir harus setelah tanggal mulai.' };
    }
    if (rule.missedPolicy !== undefined && MISSED_POLICIES.indexOf(rule.missedPolicy) < 0) {
      return { ok: false, reason: 'Kebijakan jadwal terlewat tidak dikenal.' };
    }
    return { ok: true, reason: '' };
  }

  function normalizeRule(rule, todayISO) {
    const r = rule || {};
    const today = isDate(todayISO) ? todayISO : new Date().toISOString().slice(0, 10);
    const skipped = Array.isArray(r.skippedDates) ? r.skippedDates.filter(isDate) : [];
    const startDate = isDate(r.startDate) ? r.startDate : today;
    return {
      id: r.id || '',
      title: String(r.title || '').trim(),
      type: r.type === 'income' ? 'income' : 'expense',
      amount: Math.max(0, Math.round(Number(r.amount) || 0)),
      categoryId: String(r.categoryId || 'Lainnya').trim() || 'Lainnya',
      walletId: r.walletId || '',
      frequency: FREQUENCIES.indexOf(r.frequency) >= 0 ? r.frequency : 'monthly',
      interval: Math.max(1, parseInt(r.interval, 10) || 1),
      startDate: startDate,
      endDate: isDate(r.endDate) && r.endDate >= startDate ? r.endDate : '',
      nextOccurrence: isDate(r.nextOccurrence) ? r.nextOccurrence : '',
      status: r.status === 'paused' ? 'paused' : 'active',
      autoPost: !!r.autoPost,
      missedPolicy: MISSED_POLICIES.indexOf(r.missedPolicy) >= 0 ? r.missedPolicy : 'all',
      skippedDates: skipped.filter((d, i) => skipped.indexOf(d) === i),
      createdAt: isDate(r.createdAt) ? r.createdAt : today
    };
  }

  // Local-time timestamp for a YYYY-MM-DD date at hh:mm (device timezone).
  function localAt(dateISO, hh, mm) {
    const p = dateISO.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2], hh, mm, 0, 0).getTime();
  }

  function rupiah(n) {
    return 'Rp' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  // Local notification slots for the next occurrence of each active rule:
  // H-1 09:00, due date 09:00, and 20:00 "unconfirmed" (only while still unposted).
  // Overdue dates are not notified; the app shows them in the due list instead.
  function reminderPlan(rules, transactions, todayISO, nowMs) {
    const today = isDate(todayISO) ? todayISO : '';
    if (!today || !isFinite(nowMs)) return [];
    const out = [];
    (rules || []).forEach(function (rule) {
      if (!rule || rule.status === 'paused' || !isDate(rule.startDate)) return;
      const skipped = Array.isArray(rule.skippedDates) ? rule.skippedDates : [];
      const free = function (d) {
        return skipped.indexOf(d) < 0 && !isPosted(transactions, rule.id, d);
      };
      const push = function (date, kind, at, title) {
        if (!isFinite(at) || at <= nowMs) return;
        out.push({
          id: String(rule.id) + ':' + date + ':' + kind,
          ruleId: rule.id,
          date: date,
          kind: kind,
          at: at,
          title: title,
          body: rupiah(rule.amount) + ' · ' + (rule.categoryId || 'Lainnya') + ' · ' + rule.title
        });
      };
      // Next two free occurrences (today's if due, plus the following one).
      let cursor = nextOccurrence(rule, today);
      for (let found = 0, i = 0; cursor && found < 2 && i < 1000; i++) {
        if (free(cursor)) {
          found++;
          const prev = addDays(cursor, -1);
          push(cursor, 'before', localAt(prev, 9, 0), 'Besok: ' + rule.title);
          push(cursor, 'due', localAt(cursor, 9, 0), 'Transaksi berulang hari ini: ' + rule.title);
          push(cursor, 'unconfirmed', localAt(cursor, 20, 0), 'Belum dikonfirmasi: ' + rule.title);
        }
        cursor = nextOccurrence(rule, addDays(cursor, 1));
      }
    });
    return out.sort(function (a, b) { return a.at - b.at || a.id.localeCompare(b.id); });
  }

  const api = {
    FREQUENCIES,
    STATUSES,
    MISSED_POLICIES,
    isDate,
    addDays,
    diffDays,
    occurrenceAt,
    occurrencesBetween,
    nextOccurrence,
    isOccurrence,
    dedupeKey,
    isPosted,
    dueOccurrences,
    reminderPlan,
    validateRule,
    normalizeRule
  };

  global.SakuRecurringEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
