package com.kairo.app.engine

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Log
import com.kairo.app.data.ReminderEntity
import com.kairo.app.receivers.AlarmReceiver

object Scheduler {
    private const val TAG = "KairoScheduler"

    fun alarmManager(ctx: Context) = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    /** Android 12+ may deny exact alarms (and Android 14 denies them by default for new installs). */
    fun canExact(ctx: Context): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager(ctx).canScheduleExactAlarms()

    private fun pi(ctx: Context, id: String, notifId: Int): PendingIntent {
        val i = Intent(ctx, AlarmReceiver::class.java).setAction(AlarmReceiver.ACTION_FIRE)
            .setData(Uri.parse("kairo://reminder/$id")).putExtra(AlarmReceiver.EXTRA_ID, id)
        // Same (data, requestCode) => the same PendingIntent => re-scheduling REPLACES the alarm: no duplicates.
        return PendingIntent.getBroadcast(ctx, notifId, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    /** Returns true if scheduled exactly, false if it had to fall back to an inexact alarm. */
    fun schedule(ctx: Context, r: ReminderEntity): Boolean {
        val am = alarmManager(ctx)
        val p = pi(ctx, r.id, r.notificationId)
        val at = r.effectiveFireAt
        return try {
            if (canExact(ctx)) { am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p); true }
            else { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p); false }
        } catch (e: SecurityException) {
            Log.w(TAG, "exact alarm denied, using inexact", e)
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p); false
        }
    }

    fun cancel(ctx: Context, id: String, notifId: Int) {
        alarmManager(ctx).cancel(pi(ctx, id, notifId))
    }

    /** Test/diagnostic: is an alarm registered for this reminder? */
    fun isScheduled(ctx: Context, id: String, notifId: Int): Boolean {
        val i = Intent(ctx, AlarmReceiver::class.java).setAction(AlarmReceiver.ACTION_FIRE).setData(Uri.parse("kairo://reminder/$id"))
        return PendingIntent.getBroadcast(ctx, notifId, i, PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE) != null
    }
}
