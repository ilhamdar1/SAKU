/* SAKU — backup, restore, CSV, dan backup otomatis.
   Data layer saja; tampilan (sheet/dialog) ada di halaman Profil. */
(function (global) {
  'use strict';

  const VERSION = 5;
  const AUTO_AT = 'saku_autobackup_at';
  const AUTO_COUNT = 'saku_autobackup_count';

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function stamp() {
    const d = new Date();
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  function native() {
    return global.SakuNative || null;
  }

  function fail(msg) {
    throw new Error(msg);
  }

  function isNum(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function isDate(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }

  function isMonth(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);
  }

  function str(v) {
    return typeof v === 'string' ? v : '';
  }

  function list(v, name) {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) fail(`Bagian "${name}" rusak (bukan daftar).`);
    return v;
  }

  // ---- kumpulkan data ----
  function collect() {
    const S = global.SakuStore;
    return {
      transactions: S.getTransactions(),
      budgets: S.getBudgets(),
      goals: S.getGoals(),
      contributions: S.getGoalContributions(),
      wallets: S.getWallets(),
      transfers: S.getTransfers(),
      recurring: S.getRecurringRules(),
      profile: S.getProfile(),
      usageType: S.getUsageType(),
      onboarded: localStorage.getItem('saku_onboarded') === '1'
    };
  }

  function build() {
    return {
      app: 'SAKU',
      backupVersion: VERSION,
      createdAt: new Date().toISOString(),
      data: collect()
    };
  }

  // ---- validasi per record ----
  const WALLET_TYPES = ['Cash', 'Bank', 'E-wallet', 'Savings', 'Other'];

  function normalize(d) {
    const usageType = d.usageType === 'pelajar' ? 'pelajar' : 'dewasa';
    const wallets = list(d.wallets, 'wallets').map(function (w, i) {
      const no = i + 1;
      if (!w || typeof w !== 'object') fail(`Dompet #${no} rusak.`);
      if (!str(w.id)) fail(`Dompet #${no} tidak punya ID.`);
      if (!str(w.name)) fail(`Dompet #${no} tanpa nama.`);
      return {
        id: w.id,
        name: w.name.trim(),
        type: WALLET_TYPES.indexOf(w.type) >= 0 ? w.type : 'Cash',
        initialBalance: isNum(w.initialBalance) ? Math.max(0, Math.round(w.initialBalance)) : 0,
        createdAt: isDate(w.createdAt) ? w.createdAt : '',
        isArchived: !!w.isArchived
      };
    });
    if (wallets.length === 0) {
      wallets.push({
        id: 'wal_default',
        name: 'Dompet Utama',
        type: 'Cash',
        initialBalance: 0,
        createdAt: '',
        isArchived: false
      });
    }
    const fallbackWallet = (wallets.find(function (w) { return !w.isArchived; }) || wallets[0]).id;
    const walletIds = wallets.map(function (w) { return w.id; });

    const transactions = list(d.transactions, 'transactions').map(function (t, i) {
      const no = i + 1;
      if (!t || typeof t !== 'object') fail(`Transaksi #${no} rusak.`);
      if (typeof t.id !== 'string' || !t.id) fail(`Transaksi #${no} tidak punya ID.`);
      if (t.type !== 'income' && t.type !== 'expense') fail(`Transaksi #${no} jenisnya tidak dikenal.`);
      if (!isNum(t.amount) || t.amount < 0) fail(`Transaksi #${no} nominalnya tidak valid.`);
      if (!isDate(t.date)) fail(`Transaksi #${no} tanggalnya tidak valid.`);
      const item = {
        id: t.id,
        type: t.type,
        amount: Math.round(t.amount),
        category: str(t.category) || 'Lainnya',
        walletId: walletIds.indexOf(t.walletId) >= 0 ? t.walletId : fallbackWallet,
        date: t.date,
        time: str(t.time) || '00:00',
        note: str(t.note),
        receiptDataUrl: str(t.receiptDataUrl)
      };
      if (str(t.recurringRuleId) && isDate(t.occurrenceDate)) {
        item.recurringRuleId = t.recurringRuleId;
        item.occurrenceDate = t.occurrenceDate;
      }
      return item;
    });

    const BUDGET_PERIODS = ['monthly', 'yearly'];
    const budgets = list(d.budgets, 'budgets').map(function (b, i) {
      const no = i + 1;
      if (!b || typeof b !== 'object') fail(`Anggaran #${no} rusak.`);
      if (!str(b.categoryId)) fail(`Anggaran #${no} tanpa kategori.`);
      if (!isNum(b.amount) || b.amount <= 0) fail(`Anggaran #${no} nominalnya tidak valid.`);
      if (BUDGET_PERIODS.indexOf(b.period) < 0) fail(`Anggaran #${no} periodenya tidak dikenal.`);
      if (!isDate(b.startDate)) fail(`Anggaran #${no} tanggal mulainya tidak valid.`);
      if (b.endDate && (!isDate(b.endDate) || b.endDate < b.startDate)) fail(`Anggaran #${no} tanggal akhirnya tidak valid.`);
      const thresholds = Array.isArray(b.thresholds) && b.thresholds.length
        ? b.thresholds
        : [50, 80, 100, 110];
      if (thresholds.some(function (v) { return !isNum(v) || v <= 0 || v > 1000; })) {
        fail(`Ambang peringatan anggaran #${no} tidak valid.`);
      }
      const notified = {};
      if (b.notified && typeof b.notified === 'object' && !Array.isArray(b.notified)) {
        Object.keys(b.notified).forEach(function (m) {
          if (!isMonth(m) || !Array.isArray(b.notified[m])) return;
          const vals = b.notified[m].filter(isNum).map(function (v) { return Math.round(v); });
          if (vals.length) notified[m] = Array.from(new Set(vals)).sort(function (x, y) { return x - y; });
        });
      }
      return {
        id: str(b.id) || 'bdg_restore_' + no,
        categoryId: b.categoryId,
        amount: Math.round(b.amount),
        period: b.period,
        startDate: b.startDate,
        endDate: isDate(b.endDate) ? b.endDate : '',
        rollover: !!b.rollover,
        thresholds: Array.from(new Set(thresholds.map(function (v) { return Math.round(v); })))
          .sort(function (x, y) { return x - y; }),
        notified: notified,
        createdAt: isDate(b.createdAt) ? b.createdAt : ''
      };
    });

    const PRIORITIES = ['high', 'medium', 'low'];
    const goals = list(d.goals, 'goals').map(function (g, i) {
      const no = i + 1;
      if (!g || typeof g !== 'object') fail(`Target #${no} rusak.`);
      if (!str(g.name)) fail(`Target #${no} tanpa nama.`);
      if (!isNum(g.targetAmount) || g.targetAmount < 1) fail(`Target #${no} nominalnya tidak valid.`);
      const status = g.status === 'completed' ? 'completed' : 'active';
      return {
        id: str(g.id) || 'goal_restore_' + no,
        name: g.name,
        targetAmount: Math.round(g.targetAmount),
        savedAmount: isNum(g.savedAmount) ? Math.max(0, Math.round(g.savedAmount)) : 0,
        targetDate: isDate(g.targetDate) ? g.targetDate : '',
        priority: PRIORITIES.indexOf(g.priority) >= 0 ? g.priority : 'medium',
        monthlyPlan: isNum(g.monthlyPlan) ? Math.max(0, Math.round(g.monthlyPlan)) : 0,
        status: status,
        completedAt: status === 'completed' && isDate(g.completedAt) ? g.completedAt : '',
        createdAt: isDate(g.createdAt) ? g.createdAt : '',
        icon: str(g.icon) || 'savings'
      };
    });
    const goalIds = goals.map(function (g) { return g.id; });
    const contributions = list(d.contributions, 'contributions').map(function (c, i) {
      const no = i + 1;
      if (!c || typeof c !== 'object') fail(`Setoran #${no} rusak.`);
      if (goalIds.indexOf(c.goalId) < 0) fail(`Setoran #${no} targetnya tidak dikenal.`);
      if (!(usageType === 'pelajar' && c.walletId === '') && walletIds.indexOf(c.walletId) < 0) fail(`Setoran #${no} dompetnya tidak dikenal.`);
      if (!isNum(c.amount) || c.amount < 1) fail(`Setoran #${no} nominalnya tidak valid.`);
      if (!isDate(c.date)) fail(`Setoran #${no} tanggalnya tidak valid.`);
      return {
        id: str(c.id) || 'ctr_restore_' + no,
        goalId: c.goalId,
        amount: Math.round(c.amount),
        date: c.date,
        walletId: c.walletId,
        note: str(c.note)
      };
    });

    const p = d.profile && typeof d.profile === 'object' ? d.profile : {};
    const profile = {
      name: str(p.name) || 'Pengguna',
      subtitle: str(p.subtitle) || 'Catatan Keuangan Pribadi',
      dailyReminder: p.dailyReminder !== false,
      theme: p.theme === 'dark' ? 'dark' : 'light'
    };

    const transfers = list(d.transfers, 'transfers').map(function (t, i) {
      const no = i + 1;
      if (!t || typeof t !== 'object') fail(`Transfer #${no} rusak.`);
      if (walletIds.indexOf(t.sourceWallet) < 0) fail(`Transfer #${no} dompet asalnya tidak dikenal.`);
      if (walletIds.indexOf(t.destinationWallet) < 0) fail(`Transfer #${no} dompet tujuannya tidak dikenal.`);
      if (t.sourceWallet === t.destinationWallet) fail(`Transfer #${no} dompet asal dan tujuan sama.`);
      if (!isNum(t.amount) || t.amount <= 0) fail(`Transfer #${no} nominalnya tidak valid.`);
      if (!isDate(t.date)) fail(`Transfer #${no} tanggalnya tidak valid.`);
      return {
        id: str(t.id) || 'trf_restore_' + no,
        sourceWallet: t.sourceWallet,
        destinationWallet: t.destinationWallet,
        amount: Math.round(t.amount),
        date: t.date,
        note: str(t.note)
      };
    });

    const RECURRING_FREQ = ['daily', 'weekly', 'monthly', 'yearly'];
    const recurring = list(d.recurring, 'recurring').map(function (r, i) {
      const no = i + 1;
      if (!r || typeof r !== 'object') fail(`Transaksi berulang #${no} rusak.`);
      if (!str(r.title)) fail(`Transaksi berulang #${no} tanpa judul.`);
      if (r.type !== 'income' && r.type !== 'expense') fail(`Transaksi berulang #${no} jenisnya tidak dikenal.`);
      if (!isNum(r.amount) || r.amount <= 0) fail(`Transaksi berulang #${no} nominalnya tidak valid.`);
      if (RECURRING_FREQ.indexOf(r.frequency) < 0) fail(`Transaksi berulang #${no} frekuensinya tidak dikenal.`);
      if (!isDate(r.startDate)) fail(`Transaksi berulang #${no} tanggal mulainya tidak valid.`);
      if (r.endDate && (!isDate(r.endDate) || r.endDate < r.startDate)) fail(`Transaksi berulang #${no} tanggal berakhirnya tidak valid.`);
      return {
        id: str(r.id) || 'rec_restore_' + no,
        title: r.title.trim(),
        type: r.type,
        amount: Math.round(r.amount),
        categoryId: str(r.categoryId) || 'Lainnya',
        walletId: walletIds.indexOf(r.walletId) >= 0 ? r.walletId : fallbackWallet,
        frequency: r.frequency,
        interval: isNum(r.interval) && r.interval >= 1 ? Math.round(r.interval) : 1,
        startDate: r.startDate,
        endDate: isDate(r.endDate) ? r.endDate : '',
        nextOccurrence: isDate(r.nextOccurrence) ? r.nextOccurrence : '',
        status: r.status === 'paused' ? 'paused' : 'active',
        autoPost: !!r.autoPost,
        missedPolicy: ['all', 'latest', 'skip'].indexOf(r.missedPolicy) >= 0 ? r.missedPolicy : 'all',
        skippedDates: Array.isArray(r.skippedDates) ? r.skippedDates.filter(isDate) : [],
        createdAt: isDate(r.createdAt) ? r.createdAt : ''
      };
    });

    return {
      transactions: transactions,
      budgets: budgets,
      goals: goals,
      contributions: contributions,
      wallets: wallets,
      transfers: transfers,
      recurring: recurring,
      profile: profile,
      usageType: usageType,
      onboarded: d.onboarded !== false
    };
  }

  // ---- migrasi antar versi ----
  // Menambah struktur baru: isi MIGRATIONS[versiLama] = data => dataVersiBerikutnya.
  const MIGRATIONS = {
    // v1 -> v2: satu dompet default, semua transaksi lama masuk ke dompet itu.
    1: function (data) {
      const out = Object.assign({}, data);
      out.wallets = [{
        id: 'wal_default',
        name: 'Dompet Utama',
        type: 'Cash',
        initialBalance: 0,
        createdAt: '',
        isArchived: false
      }];
      out.transfers = [];
      out.transactions = Array.isArray(data.transactions) ? data.transactions.map(function (t) {
        return Object.assign({}, t, { walletId: 'wal_default' });
      }) : data.transactions;
      return out;
    },
    // v2 -> v3: recurring rules collection is new; old backups simply have none.
    2: function (data) {
      return Object.assign({}, data, { recurring: [] });
    },
    // v3 -> v4: budgets become full records (id, categoryId, period, dates,
    // rollover, thresholds). Legacy {category, limit, month} is converted here.
    3: function (data) {
      const out = Object.assign({}, data);
      out.budgets = (Array.isArray(data.budgets) ? data.budgets : []).map(function (b, i) {
        if (!b || typeof b !== 'object' || !isMonth(b.month)) return b; // normalize rejects it
        const y = parseInt(b.month.slice(0, 4), 10);
        const m = parseInt(b.month.slice(5, 7), 10);
        const last = String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0');
        return {
          id: str(b.id) || 'bdg_restore_' + (i + 1),
          categoryId: str(b.categoryId) || str(b.category),
          amount: b.amount !== undefined ? b.amount : b.limit,
          period: 'monthly',
          startDate: b.month + '-01',
          endDate: b.month + '-' + last,
          rollover: false,
          thresholds: [50, 80, 100, 110],
          notified: {},
          createdAt: ''
        };
      });
      return out;
    },
    // v4 -> v5: contributions ledger is new; legacy goals keep savedAmount as
    // their opening balance and simply gain default priority/status fields.
    4: function (data) {
      const out = Object.assign({}, data);
      out.contributions = Array.isArray(data.contributions) ? data.contributions : [];
      return out;
    }
  };

  function migrate(obj) {
    let v = obj.backupVersion;
    if (typeof v !== 'number' || v < 1) v = 1; // file lama tanpa versi = struktur v1
    if (v > VERSION) fail(`Backup versi ${v} dibuat aplikasi yang lebih baru. Perbarui SAKU dulu.`);
    let data = obj.data;
    while (v < VERSION) {
      const step = MIGRATIONS[v];
      if (!step) fail(`Backup versi ${v} tidak bisa dipulihkan aplikasi ini.`);
      data = step(data);
      v++;
    }
    return data;
  }

  function peek(text) {
    let obj;
    try {
      obj = JSON.parse(text);
    } catch (e) {
      fail('File tidak bisa dibaca sebagai JSON.');
    }
    if (!obj || obj.app !== 'SAKU') fail('File ini bukan backup SAKU.');
    return obj;
  }

  function parse(text) {
    const obj = peek(text);
    if (obj.encrypted) fail('File ini terenkripsi.');
    if (!obj.data || typeof obj.data !== 'object') fail('Isi backup kosong.');
    return { createdAt: str(obj.createdAt), data: normalize(migrate(obj)) };
  }

  // ---- tulis data secara atomik ----
  function apply(data) {
    const writes = {
      saku_transactions: JSON.stringify(data.transactions),
      saku_budgets: JSON.stringify(data.budgets),
      saku_goals: JSON.stringify(data.goals),
      saku_contributions: JSON.stringify(data.contributions || []),
      saku_wallets: JSON.stringify(data.wallets || []),
      saku_transfers: JSON.stringify(data.transfers || []),
      saku_recurring: JSON.stringify(data.recurring || []),
      saku_profile: JSON.stringify(data.profile),
      saku_usage_type: data.usageType === 'pelajar' ? 'pelajar' : 'dewasa',
      saku_onboarded: data.onboarded ? '1' : '0'
    };
    const keys = Object.keys(writes);
    const before = {};
    try {
      keys.forEach(function (k) {
        before[k] = localStorage.getItem(k);
      });
      keys.forEach(function (k) {
        localStorage.setItem(k, writes[k]);
      });
      // Baca ulang: kalau ada yang tidak tersimpan, kembalikan semuanya.
      keys.forEach(function (k) {
        if (localStorage.getItem(k) !== writes[k]) throw new Error('penyimpanan penuh');
      });
    } catch (e) {
      keys.forEach(function (k) {
        try {
          if (before[k] === null || before[k] === undefined) localStorage.removeItem(k);
          else localStorage.setItem(k, before[k]);
        } catch (ignored) {
          // Rollback best effort; nothing else can be done if storage is full.
        }
      });
      fail('Gagal menyimpan data (' + e.message + '). Data lama tidak diubah.');
    }
  }

  // ---- CSV ----
  function csv() {
    const pelajar = global.SakuStore.getUsageType() === 'pelajar';
    const rows = [pelajar ? ['Tanggal', 'Waktu', 'Jenis', 'Kategori', 'Nominal', 'Catatan'] : ['Tanggal', 'Waktu', 'Jenis', 'Kategori', 'Nominal', 'Catatan', 'Dompet']];
    const walletNames = {};
    if (!pelajar) {
      global.SakuStore.getWallets().forEach(function (w) {
        walletNames[w.id] = w.name;
      });
    }
    global.SakuStore.getTransactions().forEach(function (t) {
      const row = [
        t.date,
        t.time,
        t.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
        t.category,
        String(t.amount),
        t.note || ''
      ];
      if (!pelajar) row.push(walletNames[t.walletId] || '');
      rows.push(row);
    });
    function cell(v) {
      const s = String(v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    // BOM supaya Excel membaca UTF-8 dengan benar.
    return '\uFEFF' + rows.map(function (r) {
      return r.map(cell).join(',');
    }).join('\r\n') + '\r\n';
  }

  // ---- enkripsi opsional (AES-GCM + PBKDF2) ----
  function cryptoOk() {
    return !!(global.crypto && global.crypto.subtle && global.crypto.getRandomValues);
  }

  function b64(buf) {
    const bytes = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(s);
  }

  function unb64(text) {
    const bin = atob(text);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function deriveKey(pass, salt, iterations) {
    const raw = new TextEncoder().encode(pass);
    return crypto.subtle.importKey('raw', raw, 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: salt, iterations: iterations, hash: 'SHA-256' },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    });
  }

  function encrypt(json, pass) {
    if (!cryptoOk()) return Promise.reject(new Error('Enkripsi tidak didukung di perangkat ini.'));
    const iterations = 100000;
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return deriveKey(pass, salt, iterations).then(function (key) {
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(json));
    }).then(function (ct) {
      return {
        app: 'SAKU',
        backupVersion: VERSION,
        createdAt: new Date().toISOString(),
        encrypted: true,
        kdf: 'PBKDF2-SHA256',
        iterations: iterations,
        salt: b64(salt),
        iv: b64(iv),
        data: b64(ct)
      };
    });
  }

  function decrypt(text, pass) {
    const obj = peek(text);
    if (!obj.encrypted) return Promise.resolve(text);
    if (!cryptoOk()) return Promise.reject(new Error('Enkripsi tidak didukung di perangkat ini.'));
    const salt = unb64(str(obj.salt));
    const iv = unb64(str(obj.iv));
    const iterations = isNum(obj.iterations) && obj.iterations > 0 ? obj.iterations : 100000;
    return deriveKey(pass, salt, iterations).then(function (key) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, unb64(str(obj.data)));
    }).then(function (pt) {
      return new TextDecoder().decode(pt);
    });
  }

  // ---- jembatan ke Android ----
  function saveFile(name, mime, text) {
    if (!native()) fail('Simpan file hanya bisa dari aplikasi Android.');
    native().save(name, mime, text);
  }

  function pickFile() {
    if (!native()) fail('Pulihkan data hanya bisa dari aplikasi Android.');
    native().pick();
  }

  // ---- backup otomatis harian ke penyimpanan privat aplikasi ----
  function snapshotNow() {
    if (!native()) return false;
    try {
      native().writeAuto(JSON.stringify(build()));
      localStorage.setItem(AUTO_AT, String(Date.now()));
      localStorage.setItem(AUTO_COUNT, String(global.SakuStore.getTransactions().length));
      return true;
    } catch (e) {
      return false;
    }
  }

  function auto() {
    if (!native()) return false;
    try {
      const last = parseInt(localStorage.getItem(AUTO_AT), 10) || 0;
      const count = global.SakuStore.getTransactions().length;
      const lastCount = parseInt(localStorage.getItem(AUTO_COUNT), 10);
      if (Date.now() - last < 86400000 && count === lastCount) return false;
      return snapshotNow();
    } catch (e) {
      return false;
    }
  }

  function autoText() {
    return native() ? native().readAuto() : null;
  }

  function hasAuto() {
    return native() ? native().hasAuto() : false;
  }

  global.SakuBackup = {
    VERSION: VERSION,
    AUTO_AT: AUTO_AT,
    build: build,
    parse: parse,
    peek: peek,
    apply: apply,
    csv: csv,
    encrypt: encrypt,
    decrypt: decrypt,
    cryptoOk: cryptoOk,
    saveFile: saveFile,
    pickFile: pickFile,
    auto: auto,
    snapshotNow: snapshotNow,
    autoText: autoText,
    hasAuto: hasAuto,
    available: function () {
      return !!native();
    },
    filename: function (ext) {
      return 'saku-backup-' + stamp() + '.' + ext;
    },
    csvFilename: function () {
      return 'saku-transaksi-' + stamp() + '.csv';
    }
  };
})(window);
