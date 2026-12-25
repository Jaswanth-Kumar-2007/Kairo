package com.kairo.app.work

import android.content.Context
import android.util.Log
import androidx.work.*
import com.google.firebase.firestore.Source
import com.kairo.app.data.Prefs
import com.kairo.app.engine.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Periodic inbound sync for when the app is closed: pulls upcoming reminders, so a task completed or moved on
 * the website is reflected in the device's alarms. (Without push on the Spark plan, the worst-case latency while
 * the app is closed is this interval; the alarm itself also re-checks the server when it fires and the device is online.)
 */
class ReconcileWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        val ctx = applicationContext
        Fire.init(ctx)
        val uid = Prefs(ctx).uid ?: return Result.success()
        return try {
            val now = System.currentTimeMillis()
            val snap = Fire.await(Fire.db.collection("users/$uid/reminders")
                .whereGreaterThan("fireAtUtc", now - 86_400_000L).limit(300).get(Source.SERVER), 20_000)
            val arr = JSONArray()
            for (d in snap.documents) {
                val m = d.data ?: continue
                arr.put(JSONObject(m))
            }
            ReminderEngine.reconcileJson(ctx, arr.toString(), now)
            SyncWorker.enqueue(ctx)
            Result.success()
        } catch (e: Exception) {
            Log.w("KairoReconcile", "reconcile failed: ${e.message}")
            Result.retry()
        }
    }

    companion object {
        fun schedule(ctx: Context) {
            val req = PeriodicWorkRequestBuilder<ReconcileWorker>(30, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("kairo-reconcile", ExistingPeriodicWorkPolicy.UPDATE, req)
        }
        fun cancel(ctx: Context) { WorkManager.getInstance(ctx).cancelUniqueWork("kairo-reconcile") }
    }
}
