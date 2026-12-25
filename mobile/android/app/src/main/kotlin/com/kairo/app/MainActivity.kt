package com.kairo.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.ActivityCompat
import com.kairo.app.data.KairoDb
import com.kairo.app.data.Prefs
import com.kairo.app.engine.FocusGuard
import com.kairo.app.engine.Notifier
import com.kairo.app.engine.ReminderEngine
import com.kairo.app.engine.Scheduler
import com.kairo.app.work.ReconcileWorker
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import org.json.JSONObject

class MainActivity : FlutterActivity() {
    private var channel: MethodChannel? = null
    private var permResult: MethodChannel.Result? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val ctx = applicationContext
        val prefs = Prefs(ctx)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "kairo/native").also { ch ->
            ch.setMethodCallHandler { call, result ->
                when (call.method) {
                    "config" -> result.success(mapOf(
                        "useEmulators" to BuildConfig.USE_EMULATORS, "deviceId" to prefs.deviceId,
                        "timezone" to java.util.TimeZone.getDefault().id, "sdk" to Build.VERSION.SDK_INT))
                    "pushToken" -> Thread {
                        val tok = runCatching { com.kairo.app.engine.Fire.await(com.google.firebase.messaging.FirebaseMessaging.getInstance().token, 20_000) }.getOrNull()
                        runOnUiThread { result.success(tok) }
                    }.start()
                    "pushForget" -> Thread {
                        runCatching { com.kairo.app.engine.Fire.await(com.google.firebase.messaging.FirebaseMessaging.getInstance().deleteToken(), 20_000) }
                        runOnUiThread { result.success(null) }
                    }.start()
                    "setUser" -> {
                        val uid = call.argument<String?>("uid")
                        if (uid == null) { ReminderEngine.clearAll(ctx); prefs.uid = null; ReconcileWorker.cancel(ctx) }
                        else { prefs.uid = uid; ReconcileWorker.schedule(ctx) }
                        result.success(null)
                    }
                    "setPrefs" -> {
                        call.argument<Boolean>("notificationsEnabled")?.let { prefs.notificationsEnabled = it }
                        call.argument<Int>("snoozeMinutes")?.let { prefs.snoozeMinutes = it }
                        call.argument<Boolean>("quietEnabled")?.let { prefs.quietEnabled = it }
                        call.argument<Int>("quietStartMin")?.let { prefs.quietStartMin = it }
                        call.argument<Int>("quietEndMin")?.let { prefs.quietEndMin = it }
                        call.argument<String>("timezone")?.let { prefs.timezone = it }
                        result.success(null)
                    }
                    "syncReminders" -> {
                        val json = call.argument<String>("json") ?: "[]"
                        Thread {
                            runCatching { ReminderEngine.reconcileJson(ctx, json) }
                            runOnUiThread { result.success(null) }
                        }.start()
                    }
                    "health" -> Thread {
                        val db = KairoDb.get(ctx)
                        val pm = ctx.getSystemService(POWER_SERVICE) as PowerManager
                        val map = mapOf(
                            "notificationPermission" to Notifier.permissionGranted(ctx),
                            "notificationsEnabled" to androidx.core.app.NotificationManagerCompat.from(ctx).areNotificationsEnabled(),
                            "exactAlarms" to Scheduler.canExact(ctx),
                            "batteryUnrestricted" to pm.isIgnoringBatteryOptimizations(packageName),
                            "sdk" to Build.VERSION.SDK_INT, "outboxPending" to db.outbox().count(),
                            "armedReminders" to db.reminders().armed().size)
                        runOnUiThread { result.success(map) }
                    }.start()
                    "requestNotificationPermission" -> {
                        if (Build.VERSION.SDK_INT < 33 || Notifier.permissionGranted(ctx)) result.success(true)
                        else { permResult = result; ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4711) }
                    }
                    "openExactAlarmSettings" -> {
                        if (Build.VERSION.SDK_INT >= 31) startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$packageName")))
                        result.success(null)
                    }
                    "openBatterySettings" -> { startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); result.success(null) }
                    "openNotificationSettings" -> {
                        startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)); result.success(null)
                    }
                    "scheduleTest" -> {
                        val sec = call.argument<Int>("delaySeconds") ?: 10
                        result.success(ReminderEngine.scheduleTest(ctx, sec * 1000L))
                    }
                    "scheduleFocusEnd" -> {
                        ReminderEngine.scheduleFocusEnd(ctx, (call.argument<Int>("delaySeconds") ?: 1500) * 1000L, call.argument<String>("title") ?: "Focus session done", call.argument<String>("body") ?: "Time for a break.")
                        result.success(null)
                    }
                    "cancelFocusEnd" -> { ReminderEngine.cancelFocusEnd(ctx); result.success(null) }
                    "debugState" -> Thread {
                        val s = ReminderEngine.snapshot(ctx).toString()
                        runOnUiThread { result.success(s) }
                    }.start()
                    "guardStatus" -> result.success(mapOf("dnd" to FocusGuard.dndGranted(ctx), "usage" to FocusGuard.usageGranted(ctx)))
                    "openDndSettings" -> { startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)); result.success(null) }
                    "openUsageSettings" -> { startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)); result.success(null) }
                    "guardStart" -> {
                        FocusGuard.ensureChannels(ctx)
                        FocusGuard.start(ctx, call.argument<Boolean>("quiet") ?: false, call.argument<Boolean>("nudge") ?: false,
                            call.argument<List<String>>("apps") ?: emptyList(), call.argument<String>("goal") ?: "", (call.argument<Number>("endAt") ?: 0).toLong())
                        result.success(null)
                    }
                    "guardStop" -> { FocusGuard.stop(ctx); result.success(null) }
                    "listApps" -> Thread { val l = FocusGuard.launcherApps(ctx).map { mapOf("pkg" to it.first, "label" to it.second) }; runOnUiThread { result.success(l) } }.start()
                    "usageToday" -> Thread { val l = FocusGuard.usageToday(ctx).map { mapOf("pkg" to it.first, "label" to it.second, "ms" to it.third) }; runOnUiThread { result.success(l) } }.start()
                    "takeRoute" -> { val r = prefs.pendingRoute; prefs.pendingRoute = null; result.success(r) }
                    else -> result.notImplemented()
                }
            }
        }
        handleIntent(intent)
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); handleIntent(intent) }

    private fun handleIntent(intent: Intent?) {
        val route = intent?.getStringExtra(Notifier.EXTRA_ROUTE) ?: return
        val rid = intent.getStringExtra(Notifier.EXTRA_REMINDER)
        val ctx = applicationContext
        if (rid != null) Thread { ReminderEngine.acknowledge(ctx, rid) }.start()
        Prefs(ctx).pendingRoute = route
        channel?.invokeMethod("route", route)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 4711) { permResult?.success(grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED); permResult = null }
    }

    @Suppress("unused") private val keep = JSONObject::class.java
}
