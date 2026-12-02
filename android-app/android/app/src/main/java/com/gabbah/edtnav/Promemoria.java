package com.gabbah.edtnav;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Promemoria dei giri programmati: l'app web manda la lista (sera prima, un'ora prima, meteo cambiato)
 * e qui diventano sveglie di Android, che suonano anche con l'app chiusa e dopo il riavvio del telefono.
 */
public class Promemoria extends BroadcastReceiver {
    static final String CH = "giri", PREF = "edtpromemoria";

    /** Sostituisce tutti i promemoria con quelli della lista (JSON: [{id, at, title, body}]). */
    static void programma(Context c, String json) {
        SharedPreferences sp = c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        try {
            JSONArray old = new JSONArray(sp.getString("lista", "[]"));
            for (int k = 0; k < old.length(); k++) am.cancel(pi(c, old.getJSONObject(k)));
        } catch (Exception e) { }
        JSONArray tieni = new JSONArray();
        try {
            JSONArray l = new JSONArray(json);
            long now = System.currentTimeMillis();
            for (int k = 0; k < l.length() && k < 40; k++) {
                JSONObject o = l.getJSONObject(k);
                if (o.optLong("at") <= now) continue;
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, o.optLong("at"), pi(c, o));
                tieni.put(o);
            }
        } catch (Exception e) { }
        sp.edit().putString("lista", tieni.toString()).apply();
    }

    static PendingIntent pi(Context c, JSONObject o) {
        Intent i = new Intent(c, Promemoria.class).setAction("edt.promemoria." + o.optString("id"))
            .putExtra("id", o.optString("id")).putExtra("title", o.optString("title")).putExtra("body", o.optString("body"));
        return PendingIntent.getBroadcast(c, o.optString("id").hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public void onReceive(Context c, Intent in) {
        String a = in.getAction() == null ? "" : in.getAction();
        if (a.equals(Intent.ACTION_BOOT_COMPLETED) || a.equals(Intent.ACTION_MY_PACKAGE_REPLACED)) {
            // dopo il riavvio le sveglie spariscono: le rimetto
            programma(c, c.getSharedPreferences(PREF, Context.MODE_PRIVATE).getString("lista", "[]"));
            return;
        }
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CH) == null) {
            NotificationChannel ch = new NotificationChannel(CH, "Giri programmati", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Promemoria dei giri: la sera prima e un'ora prima della partenza");
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, 7302, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(in.getStringExtra("title"))
            .setContentText(in.getStringExtra("body"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(in.getStringExtra("body")))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVibrate(new long[] { 0, 250, 120, 250 })
            .setAutoCancel(true)
            .setContentIntent(tap);
        try { NotificationManagerCompat.from(c).notify(in.getStringExtra("id").hashCode(), b.build()); } catch (SecurityException e) { }
        // tolgo dalla lista quello appena suonato
        try {
            SharedPreferences sp = c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
            JSONArray l = new JSONArray(sp.getString("lista", "[]")), r = new JSONArray();
            for (int k = 0; k < l.length(); k++) if (!l.getJSONObject(k).optString("id").equals(in.getStringExtra("id"))) r.put(l.getJSONObject(k));
            sp.edit().putString("lista", r.toString()).apply();
        } catch (Exception e) { }
    }
}
