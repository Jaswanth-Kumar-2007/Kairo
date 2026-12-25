package com.kairo.app.receivers

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.kairo.app.engine.Fire
import com.kairo.app.engine.ReminderEngine

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra(EXTRA_ID) ?: return
        val app = context.applicationContext
        val pending = goAsync() // up to ~10 s for Room work + the optional 2.5 s freshness check
        Thread {
            try { Fire.init(app); ReminderEngine.onFire(app, id) } finally { pending.finish() }
        }.start()
    }
    companion object { const val ACTION_FIRE = "com.kairo.app.FIRE"; const val EXTRA_ID = "reminder_id" }
}
