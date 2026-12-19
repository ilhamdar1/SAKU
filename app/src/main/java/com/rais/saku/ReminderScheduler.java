package com.rais.saku;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/** Schedules local recurring-transaction reminders. JS decides what and when; this only rings alarms. */
final class ReminderScheduler {

    private static final String PREFS = "saku_reminders";
    private static final String KEY = "plan";
    static final String CHANNEL = "saku_recurring";
    static final String ACTION = "com.rais.saku.REMINDER";

    private ReminderScheduler() {}

    static boolean granted(Context c) {
        if (Build.VERSION.SDK_INT >= 33) {
            return c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Transaksi Berulang", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("Pengingat transaksi berulang: sehari sebelum, hari jatuh tempo, dan belum dikonfirmasi.");
        nm.createNotificationChannel(ch);
    }

    private static PendingIntent alarmIntent(Context c, String id, String title, String body) {
        Intent i = new Intent(c, ReminderReceiver.class);
        i.setAction(ACTION + "." + id);
        if (title != null) {
            i.putExtra("title", title);
            i.putExtra("body", body == null ? "" : body);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(c, id.hashCode(), i, flags);
    }

    private static void cancelOld(Context c, String json) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null || json == null) return;
        try {
            JSONArray old = new JSONArray(json);
            for (int i = 0; i < old.length(); i++) {
                JSONObject o = old.getJSONObject(i);
                String id = o.optString("id");
                if (id.isEmpty()) continue;
                PendingIntent pi = alarmIntent(c, id, null, null);
                am.cancel(pi);
                pi.cancel();
            }
        } catch (Exception ignored) {
            // A corrupt stored plan only means nothing to cancel.
        }
    }

    /** Replaces the whole reminder plan. Slots already in the past are skipped. */
    static void schedulePlan(Context c, String json) {
        if (c == null) return;
        ensureChannel(c);
        SharedPreferences prefs = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        cancelOld(c, prefs.getString(KEY, null));
        prefs.edit().putString(KEY, json == null ? "[]" : json).apply();
        scheduleStored(c, json, true);
    }

    /** Used after boot: alarms are gone, so only future slots are re-armed. */
    static void rescheduleStored(Context c) {
        if (c == null) return;
        ensureChannel(c);
        SharedPreferences prefs = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        scheduleStored(c, prefs.getString(KEY, null), false);
    }

    private static void scheduleStored(Context c, String json, boolean replace) {
        if (json == null) return;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long now = System.currentTimeMillis();
        try {
            JSONArray arr = new JSONArray(json);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                String id = o.optString("id");
                long at = o.optLong("at", 0L);
                if (id.isEmpty() || at <= now) continue;
                PendingIntent pi = alarmIntent(c, id, o.optString("title"), o.optString("body"));
                if (replace) {
                    am.cancel(pi);
                }
                if (Build.VERSION.SDK_INT >= 23) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, at, pi);
                }
            }
        } catch (Exception ignored) {
            // Malformed plan from JS: just don't schedule anything.
        }
    }
}
