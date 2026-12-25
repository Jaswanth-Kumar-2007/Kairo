package com.kairo.app

import android.app.Application
import com.kairo.app.data.KairoDb
import com.kairo.app.data.Prefs
import com.kairo.app.engine.Fire
import com.kairo.app.engine.Notifier
import com.kairo.app.work.ReconcileWorker
import com.kairo.app.work.SyncWorker

class KairoApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Fire.init(this) // before Flutter touches Auth/Firestore, so emulator settings apply to the shared instances
        Notifier.ensureChannels(this)
        if (Prefs(this).uid != null) {
            ReconcileWorker.schedule(this)
            Thread { if (KairoDb.get(this).outbox().count() > 0) SyncWorker.enqueue(this) }.start()
        }
    }
}
