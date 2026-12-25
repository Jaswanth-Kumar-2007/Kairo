package com.kairo.app.receivers

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.kairo.app.engine.Fire
import com.kairo.app.engine.ReminderEngine
import com.kairo.app.work.ReconcileWorker

/** Boot, app update, clock/timezone change, exact-alarm permission change: re-arm every alarm from Room. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext
        val pending = goAsync()
        Thread {
            try {
                Fire.init(app)
                ReminderEngine.rescheduleAll(app)
                ReconcileWorker.schedule(app)
            } finally { pending.finish() }
        }.start()
    }
}
