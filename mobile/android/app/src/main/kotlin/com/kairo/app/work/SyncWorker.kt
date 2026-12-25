package com.kairo.app.work

import android.content.Context
import android.util.Log
import androidx.work.*
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.Source
import com.kairo.app.data.*
import com.kairo.app.engine.*
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Drains the outbox into Firestore. Runs even when the app is closed. Every operation is idempotent, so a retry
 * after a crash or timeout cannot create duplicates. Writes are accepted by the Firestore SDK into its persistent
 * local queue first, then replayed to the server when the network is available.
 */
class SyncWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        val ctx = applicationContext
        Fire.init(ctx)
        val prefs = Prefs(ctx)
        val uid = prefs.uid ?: return Result.success() // signed out: nothing to sync
        val box = KairoDb.get(ctx).outbox()
        for (item in box.next()) {
            try {
                apply(ctx, uid, prefs, item)
                box.remove(item.seq)
            } catch (e: Exception) {
                Log.w(TAG, "outbox ${item.kind}#${item.seq} failed (attempt ${item.attempts + 1})", e)
                box.bump(item.seq)
                if (item.attempts >= 30) box.remove(item.seq) // poison item: do not block the queue forever
                else return Result.retry()
            }
        }
        return Result.success()
    }

    private fun apply(ctx: Context, uid: String, prefs: Prefs, item: OutboxEntity) {
        val p = JSONObject(item.payload)
        val db = Fire.db
        val now = System.currentTimeMillis()
        val meta = mapOf("updatedAt" to now, "rev" to FieldValue.increment(1), "lastWriterDeviceId" to prefs.deviceId)
        when (item.kind) {
            "DELIVERY" -> {
                val rid = p.getString("reminderId")
                val doc = hashMapOf<String, Any?>(
                    "reminderId" to rid, "deviceId" to prefs.deviceId, "state" to p.getString("state"),
                    "deliveredAt" to p.optLongOrNull("deliveredAt"), "acknowledgedAt" to p.optLongOrNull("acknowledgedAt"),
                    "snoozedUntil" to p.optLongOrNull("snoozedUntil"), "failureReason" to p.optStringOrNull("failureReason"), "updatedAt" to now)
                commit(db.collection("users/$uid/deliveries").document("${rid}_${prefs.deviceId}").set(doc))
            }
            "ADVANCE_WEEKLY", "RESCHEDULE" -> {
                val ref = db.document("users/$uid/reminders/${p.getString("reminderId")}")
                commit(ref.update(mapOf("fireAtUtc" to p.getLong("fireAtUtc"), "state" to "scheduled") + meta))
            }
            "COMPLETE_TASK" -> completeTask(ctx, uid, prefs, p, meta, now)
            else -> Log.w(TAG, "unknown outbox kind ${item.kind}")
        }
    }

    private fun completeTask(ctx: Context, uid: String, prefs: Prefs, p: JSONObject, meta: Map<String, Any>, now: Long) {
        val db = Fire.db
        val taskId = p.getString("taskId")
        val ref = db.document("users/$uid/tasks/$taskId")
        val snap = Fire.await(ref.get(Source.DEFAULT), 15_000) // server, else offline cache
        val reminders = KairoDb.get(ctx).reminders().bySource(taskId)
        val batch = db.batch()
        // Cancel every reminder of this task, whatever happens to the task doc (it may already be gone/completed).
        for (r in reminders) batch.update(db.document("users/$uid/reminders/${r.id}"), mapOf("state" to "cancelled") + meta)
        val data = snap.data
        if (snap.exists() && data != null && data["status"] != "completed" && data["deletedAt"] == null) {
            batch.update(ref, mapOf("status" to "completed", "completedAt" to now) + meta)
            val series = (data["seriesId"] as? String) ?: taskId
            if (data["seriesId"] == null) batch.update(ref, "seriesId", series)
            val rec = data["recurrence"] as? Map<*, *>
            val due = (data["dueAt"] as? Number)?.toLong()
            if (rec != null && due != null) {
                val rule = Rule(rec["freq"] as String, (rec["interval"] as Number).toInt(), (rec["byWeekday"] as? List<*>)?.map { (it as Number).toInt() })
                var next = Recurrence.next(due, rule, prefs.timezone)
                var guard = 0
                while (next <= now && guard++ < 1000) next = Recurrence.next(next, rule, prefs.timezone)
                val nextId = "${series}_$next"
                val shift = next - due
                val nextTask = HashMap<String, Any?>(data)
                nextTask.putAll(mapOf("id" to nextId, "seriesId" to series, "status" to "not_started", "completedAt" to null, "dueAt" to next,
                    "createdAt" to now, "updatedAt" to now, "rev" to 0L, "deletedAt" to null, "lastWriterDeviceId" to prefs.deviceId,
                    "startAt" to ((data["startAt"] as? Number)?.toLong()?.plus(shift))))
                batch.set(db.document("users/$uid/tasks/$nextId"), nextTask)
                val offsets = (data["reminderOffsetsMin"] as? List<*>)?.map { (it as Number).toInt() }?.toSet() ?: emptySet()
                val title = data["title"] as? String ?: "Task"
                for (off in offsets) {
                    val fire = next - off * 60_000L
                    if (fire <= now) continue
                    val rid = "t_${nextId}_$off"
                    val rem = mapOf("id" to rid, "schemaVersion" to 1L, "createdAt" to now, "updatedAt" to now, "rev" to 0L, "deletedAt" to null,
                        "lastWriterDeviceId" to prefs.deviceId, "source" to mapOf("type" to "task", "id" to nextId), "title" to title,
                        "body" to offsetLabel(off), "fireAtUtc" to fire, "tz" to prefs.timezone, "state" to "scheduled", "weekly" to null)
                    batch.set(db.document("users/$uid/reminders/$rid"), rem)
                    // Arm it on this device right away; reconcile will see identical data later.
                    ReminderEngine.reconcile(ctx, listOf(ReminderEngine.parse(JSONObject(rem).put("rev", 0))))
                }
            }
            val aid = "a" + java.lang.Long.toString(now, 36) + java.lang.Integer.toString((Math.random() * 1e9).toInt(), 36)
            batch.set(db.document("users/$uid/activity/$aid"), mapOf("id" to aid, "at" to now, "kind" to "task_completed",
                "label" to "Completed “${(data["title"] as? String ?: "task").take(150)}”", "refId" to taskId))
        }
        commit(batch.commit())
    }

    /** Waits briefly for server ack; on timeout the write is already persisted in Firestore's offline queue. */
    private fun commit(t: com.google.android.gms.tasks.Task<Void>) {
        try { Fire.await(t, 8_000) } catch (e: java.util.concurrent.TimeoutException) { /* queued offline */ }
        catch (e: java.util.concurrent.ExecutionException) {
            val code = (e.cause as? com.google.firebase.firestore.FirebaseFirestoreException)?.code
            if (code == com.google.firebase.firestore.FirebaseFirestoreException.Code.NOT_FOUND ||
                code == com.google.firebase.firestore.FirebaseFirestoreException.Code.PERMISSION_DENIED) return // permanent: drop
            throw e
        }
    }

    private fun offsetLabel(min: Int) = when {
        min == 0 -> "Due now"
        min % 1440 == 0 -> "Due in ${min / 1440} day${if (min == 1440) "" else "s"}"
        min % 60 == 0 -> "Due in ${min / 60} hour${if (min == 60) "" else "s"}"
        else -> "Due in $min min"
    }

    companion object {
        private const val TAG = "KairoSync"
        fun enqueue(ctx: Context) {
            val req = OneTimeWorkRequestBuilder<SyncWorker>()
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).build()
            WorkManager.getInstance(ctx).enqueueUniqueWork("kairo-sync", ExistingWorkPolicy.APPEND_OR_REPLACE, req)
        }
    }
}

private fun JSONObject.optLongOrNull(k: String): Long? = if (isNull(k) || !has(k)) null else getLong(k)
private fun JSONObject.optStringOrNull(k: String): String? = if (isNull(k) || !has(k)) null else getString(k)
