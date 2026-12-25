package com.kairo.app.engine

import android.app.AppOpsManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import androidx.core.app.NotificationCompat
import com.kairo.app.MainActivity
import java.util.Calendar

/**
 * Focus guard: keeps notification distractions away during a focus session, without restricting any app.
 *  - Quiet mode: switches Do Not Disturb to "priority only" for the session and puts it back afterwards.
 *    It never reads notifications. It needs the user to grant "Do Not Disturb access" to Kairo.
 *  - Nudges: if you open an app from your own list while focusing, a notification reminds you of your goal.
 *    It needs "Usage access". Kairo only looks at which app came to the front, only during the session, and keeps nothing.
 * Both are off until the user turns them on, and both end when the session ends.
 */
object FocusGuard {
    const val CH_NUDGE = "kairo_focus_nudge"
    const val CH_GUARD = "kairo_focus_guard"
    private const val SP = "kairo_guard"

    private fun sp(ctx: Context) = ctx.applicationContext.getSharedPreferences(SP, Context.MODE_PRIVATE)
    private fun nm(ctx: Context) = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    fun dndGranted(ctx: Context) = nm(ctx).isNotificationPolicyAccessGranted

    fun usageGranted(ctx: Context): Boolean {
        val ops = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = if (Build.VERSION.SDK_INT >= 29) ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        else @Suppress("DEPRECATION") ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        return mode == AppOpsManager.MODE_ALLOWED
    }

    /** Priority-only Do Not Disturb, remembering what it was so it can be restored exactly. */
    fun enterQuiet(ctx: Context): Boolean {
        if (!dndGranted(ctx)) return false
        val n = nm(ctx)
        val prior = n.currentInterruptionFilter
        if (prior != NotificationManager.INTERRUPTION_FILTER_PRIORITY && !sp(ctx).getBoolean("quietActive", false)) {
            sp(ctx).edit().putInt("priorFilter", prior).putBoolean("quietActive", true).apply()
            n.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
        }
        return true
    }

    fun exitQuiet(ctx: Context) {
        val s = sp(ctx)
        if (!s.getBoolean("quietActive", false)) return
        s.edit().putBoolean("quietActive", false).apply()
        if (dndGranted(ctx)) {
            val prior = s.getInt("priorFilter", NotificationManager.INTERRUPTION_FILTER_ALL)
            // If the user changed DND themselves meanwhile, leave their choice alone.
            if (nm(ctx).currentInterruptionFilter == NotificationManager.INTERRUPTION_FILTER_PRIORITY) nm(ctx).setInterruptionFilter(prior)
        }
    }

    fun ensureChannels(ctx: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val n = nm(ctx)
        // The nudge may break through Do Not Disturb: it is the one thing the user asked to see while focusing.
        n.createNotificationChannel(NotificationChannel(CH_NUDGE, "Focus nudges", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "A reminder of your goal if you open an app you chose to avoid"; if (dndGranted(ctx)) setBypassDnd(true)
        })
        n.createNotificationChannel(NotificationChannel(CH_GUARD, "Focus session", NotificationManager.IMPORTANCE_LOW).apply { description = "Shown while a focus session guards your attention"; setSound(null, null) })
    }

    fun start(ctx: Context, quiet: Boolean, nudge: Boolean, apps: List<String>, goal: String, endAtMs: Long) {
        sp(ctx).edit().putBoolean("quiet", quiet).putBoolean("nudge", nudge && usageGranted(ctx)).putStringSet("apps", apps.toSet()).putString("goal", goal).putLong("endAt", endAtMs).apply()
        if (quiet) enterQuiet(ctx)
        if (nudge && usageGranted(ctx)) ctx.startForegroundService(Intent(ctx, GuardService::class.java))
    }

    fun stop(ctx: Context) {
        sp(ctx).edit().putLong("endAt", 0).apply()
        ctx.stopService(Intent(ctx, GuardService::class.java))
        exitQuiet(ctx)
    }

    /** Backup when a focus alarm fires and the guard service is not running. */
    fun onFocusEnded(ctx: Context) = stop(ctx)

    fun launcherApps(ctx: Context): List<Pair<String, String>> {
        val pm = ctx.packageManager
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return pm.queryIntentActivities(i, 0).map { it.activityInfo.packageName to it.loadLabel(pm).toString() }
            .filter { it.first != ctx.packageName }.distinctBy { it.first }.sortedBy { it.second.lowercase() }
    }

    /** Foreground time per app since local midnight. Stays on the device. */
    fun usageToday(ctx: Context): List<Triple<String, String, Long>> {
        if (!usageGranted(ctx)) return emptyList()
        val c = Calendar.getInstance().apply { set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }
        val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val pm = ctx.packageManager
        val launchable = launcherApps(ctx).toMap()
        return usm.queryAndAggregateUsageStats(c.timeInMillis, System.currentTimeMillis()).values
            .filter { it.totalTimeInForeground > 0 && launchable.containsKey(it.packageName) }
            .map { Triple(it.packageName, launchable[it.packageName] ?: it.packageName, it.totalTimeInForeground) }
            .sortedByDescending { it.third }.take(15)
    }

    /** The app that most recently came to the front within the last few seconds, if any. */
    fun recentForeground(ctx: Context, sinceMs: Long): String? {
        val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val ev = usm.queryEvents(sinceMs, System.currentTimeMillis()); val e = UsageEvents.Event(); var last: String? = null
        while (ev.hasNextEvent()) { ev.getNextEvent(e); if (e.eventType == UsageEvents.Event.ACTIVITY_RESUMED || e.eventType == 1) last = e.packageName }
        return last
    }

    class GuardService : Service() {
        private val h = Handler(Looper.getMainLooper())
        private var lastCheck = 0L
        private val lastNudge = HashMap<String, Long>()

        override fun onBind(i: Intent?): IBinder? = null
        override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
            ensureChannels(this)
            val s = sp(this)
            val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            val n: Notification = NotificationCompat.Builder(this, CH_GUARD).setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle("Focus session")
                .setContentText("Kairo is guarding your attention").setOngoing(true).setContentIntent(open).build()
            if (Build.VERSION.SDK_INT >= 34) startForeground(7001, n, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) else startForeground(7001, n)
            lastCheck = System.currentTimeMillis()
            h.removeCallbacksAndMessages(null)
            h.post(object : Runnable { override fun run() {
                val now = System.currentTimeMillis()
                if (now >= s.getLong("endAt", 0)) { stop(this@GuardService); stopSelf(); return }
                val pkg = recentForeground(this@GuardService, lastCheck - 1500); lastCheck = now
                val watched = s.getStringSet("apps", emptySet()) ?: emptySet()
                if (pkg != null && pkg in watched && now - (lastNudge[pkg] ?: 0) > 60_000) { lastNudge[pkg] = now; nudge(s.getString("goal", "") ?: "") }
                h.postDelayed(this, 2000)
            } })
            return START_STICKY
        }
        private fun nudge(goal: String) {
            val open = PendingIntent.getActivity(this, 1, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            val n = NotificationCompat.Builder(this, CH_NUDGE).setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Back to your goal")
                .setContentText(if (goal.isBlank()) "You are in a focus session." else goal).setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true).setContentIntent(open).setTimeoutAfter(20_000).build()
            nm(this).notify(7002, n)
        }
        override fun onDestroy() { h.removeCallbacksAndMessages(null); super.onDestroy() }
    }
}
