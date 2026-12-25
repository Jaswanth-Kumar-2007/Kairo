package com.kairo.app.data

import android.content.Context
import java.util.UUID

/** Small settings the native engine needs even when Flutter is not running. Pushed from Dart. */
class Prefs(ctx: Context) {
    private val sp = ctx.applicationContext.getSharedPreferences("kairo_native", Context.MODE_PRIVATE)

    var uid: String?
        get() = sp.getString("uid", null)
        set(v) { sp.edit().apply { if (v == null) remove("uid") else putString("uid", v) }.apply() }

    val deviceId: String
        get() = sp.getString("deviceId", null) ?: ("android_" + UUID.randomUUID().toString().take(12)).also { sp.edit().putString("deviceId", it).apply() }

    var notificationsEnabled: Boolean
        get() = sp.getBoolean("notificationsEnabled", true)
        set(v) { sp.edit().putBoolean("notificationsEnabled", v).apply() }
    var snoozeMinutes: Int
        get() = sp.getInt("snoozeMinutes", 10)
        set(v) { sp.edit().putInt("snoozeMinutes", v).apply() }
    var quietEnabled: Boolean
        get() = sp.getBoolean("quietEnabled", false)
        set(v) { sp.edit().putBoolean("quietEnabled", v).apply() }
    var quietStartMin: Int
        get() = sp.getInt("quietStartMin", 22 * 60)
        set(v) { sp.edit().putInt("quietStartMin", v).apply() }
    var quietEndMin: Int
        get() = sp.getInt("quietEndMin", 7 * 60)
        set(v) { sp.edit().putInt("quietEndMin", v).apply() }
    var timezone: String
        get() = sp.getString("timezone", null) ?: java.util.TimeZone.getDefault().id
        set(v) { sp.edit().putString("timezone", v).apply() }
    var pendingRoute: String?
        get() = sp.getString("pendingRoute", null)
        set(v) { sp.edit().apply { if (v == null) remove("pendingRoute") else putString("pendingRoute", v) }.apply() }
}
