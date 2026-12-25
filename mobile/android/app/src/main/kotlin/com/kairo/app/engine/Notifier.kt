package com.kairo.app.engine

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.kairo.app.MainActivity
import com.kairo.app.data.ReminderEntity
import com.kairo.app.receivers.ActionReceiver

object Notifier {
    const val CH_REMINDERS = "kairo_reminders"
    const val CH_QUIET = "kairo_quiet"
    const val EXTRA_ROUTE = "kairo_route"
    const val EXTRA_REMINDER = "kairo_reminder_id"

    const val CH_PUSH = "kairo_push"

    fun ensureChannels(ctx: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(NotificationChannel(CH_PUSH, "From your other devices", NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = "Short messages sent by Kairo on your other devices, such as a task added on the web"
        })
        nm.createNotificationChannel(NotificationChannel(CH_REMINDERS, "Reminders", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Task deadlines, classes and events"; enableVibration(true)
        })
        nm.createNotificationChannel(NotificationChannel(CH_QUIET, "Reminders (quiet hours)", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Delivered silently during your quiet hours"; setSound(null, null); enableVibration(false)
        })
    }

    fun permissionGranted(ctx: Context): Boolean =
        Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    /** (canPost, reasonIfNot). Checks app-level switch, runtime permission and channel importance. */
    fun deliverability(ctx: Context, channel: String): Pair<Boolean, String?> {
        if (!permissionGranted(ctx)) return false to "notification_permission_denied"
        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return false to "notifications_blocked_in_system_settings"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = nm.getNotificationChannel(channel)
            if (ch != null && ch.importance == NotificationManager.IMPORTANCE_NONE) return false to "channel_blocked"
        }
        return true to null
    }

    private fun actionPi(ctx: Context, r: ReminderEntity, action: String): PendingIntent {
        val i = Intent(ctx, ActionReceiver::class.java).setAction(action)
            .setData(Uri.parse("kairo://reminder/${r.id}/$action")).putExtra(ActionReceiver.EXTRA_ID, r.id)
        return PendingIntent.getBroadcast(ctx, (r.id + action).hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun openPi(ctx: Context, r: ReminderEntity): PendingIntent {
        val route = when (r.sourceType) { "task" -> "task:${r.sourceId}"; "event" -> "planner"; else -> "planner" }
        val i = Intent(ctx, MainActivity::class.java).setAction("com.kairo.app.OPEN")
            .setData(Uri.parse("kairo://open/${r.id}")).putExtra(EXTRA_ROUTE, route).putExtra(EXTRA_REMINDER, r.id)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        return PendingIntent.getActivity(ctx, r.notificationId, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    /** Posts the notification. Returns true only if the system accepted it (visibility is verified by the caller). */
    fun post(ctx: Context, r: ReminderEntity, quiet: Boolean, snoozeMin: Int, missed: Boolean): Boolean {
        if (r.sourceType == "focus") FocusGuard.onFocusEnded(ctx)   // the session is over: Do Not Disturb goes back to how it was
        ensureChannels(ctx)
        val b = NotificationCompat.Builder(ctx, if (quiet) CH_QUIET else CH_REMINDERS)
            .setSmallIcon(ctx.applicationInfo.icon)
            .setContentTitle(r.title)
            .setContentText(if (missed) "${r.body} (missed while the phone was off)" else r.body)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(if (quiet) NotificationCompat.PRIORITY_LOW else NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(openPi(ctx, r))
            .setDeleteIntent(actionPi(ctx, r, ActionReceiver.ACTION_DISMISS))
            .setWhen(r.effectiveFireAt).setShowWhen(true)
        if (r.sourceType == "task") b.addAction(0, "Complete", actionPi(ctx, r, ActionReceiver.ACTION_COMPLETE))
        if (r.sourceType != "focus") { // a finished focus session has nothing to snooze or move to tomorrow
            b.addAction(0, "Snooze ${snoozeMin}m", actionPi(ctx, r, ActionReceiver.ACTION_SNOOZE))
            b.addAction(0, "Tomorrow", actionPi(ctx, r, ActionReceiver.ACTION_RESCHEDULE))
        }
        return try {
            NotificationManagerCompat.from(ctx).notify(r.id, r.notificationId, b.build())
            true
        } catch (e: SecurityException) { false }
    }

    fun isVisible(ctx: Context, r: ReminderEntity): Boolean {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        return nm.activeNotifications.any { it.id == r.notificationId && it.tag == r.id }
    }

    fun dismiss(ctx: Context, r: ReminderEntity) = NotificationManagerCompat.from(ctx).cancel(r.id, r.notificationId)

    @Suppress("unused") private val keep: Class<*> = Notification::class.java
}
