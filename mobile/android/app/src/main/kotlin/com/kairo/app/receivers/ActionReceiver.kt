package com.kairo.app.receivers

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.kairo.app.engine.Fire
import com.kairo.app.engine.ReminderEngine

/** Handles notification buttons with the app closed: state is changed in Room at once, Firestore via the outbox. */
class ActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra(EXTRA_ID) ?: return
        val action = intent.action ?: return
        val app = context.applicationContext
        val pending = goAsync()
        Thread {
            try {
                Fire.init(app)
                when (action) {
                    ACTION_COMPLETE -> ReminderEngine.complete(app, id)
                    ACTION_SNOOZE -> ReminderEngine.snooze(app, id)
                    ACTION_RESCHEDULE -> ReminderEngine.rescheduleTomorrow(app, id)
                    ACTION_DISMISS -> ReminderEngine.acknowledge(app, id)
                }
            } finally { pending.finish() }
        }.start()
    }
    companion object {
        const val EXTRA_ID = "reminder_id"
        const val ACTION_COMPLETE = "com.kairo.app.action.COMPLETE"
        const val ACTION_SNOOZE = "com.kairo.app.action.SNOOZE"
        const val ACTION_RESCHEDULE = "com.kairo.app.action.RESCHEDULE"
        const val ACTION_DISMISS = "com.kairo.app.action.DISMISS"
    }
}
