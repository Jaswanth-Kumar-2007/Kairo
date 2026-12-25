package com.kairo.app.engine

import android.content.Context
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.kairo.app.BuildConfig
import java.util.concurrent.TimeUnit

/** Firebase access shared by native code and the Flutter plugins (same default app, same offline cache). */
object Fire {
    @Volatile private var ready = false

    @Synchronized fun init(ctx: Context) {
        if (ready) return
        if (FirebaseApp.getApps(ctx).isEmpty()) {
            FirebaseApp.initializeApp(ctx, FirebaseOptions.Builder()
                .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
                .setApplicationId(BuildConfig.FIREBASE_APP_ID)
                .setApiKey(BuildConfig.FIREBASE_API_KEY)
                .setGcmSenderId(BuildConfig.FIREBASE_APP_ID.split(':').getOrNull(1) ?: "") // the project number inside the app id; FCM needs it
                .build())
        }
        if (BuildConfig.USE_EMULATORS) {
            // Must happen before first use. Dart must NOT call useXEmulator again.
            runCatching { FirebaseFirestore.getInstance().useEmulator(BuildConfig.EMULATOR_HOST, 8080) }
            runCatching { FirebaseAuth.getInstance().useEmulator(BuildConfig.EMULATOR_HOST, 9099) }
        }
        ready = true
    }

    val db: FirebaseFirestore get() = FirebaseFirestore.getInstance()

    fun <T> await(t: Task<T>, timeoutMs: Long): T = Tasks.await(t, timeoutMs, TimeUnit.MILLISECONDS)
}
