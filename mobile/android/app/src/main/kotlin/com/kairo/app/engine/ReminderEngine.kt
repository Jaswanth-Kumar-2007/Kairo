package com.kairo.app.engine

import android.content.Context
import android.util.Log
import com.google.firebase.firestore.Source
import com.kairo.app.data.*
import com.kairo.app.work.SyncWorker
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId

/**
 * The device-owned reminder state machine. Everything here works with no network and no Flutter engine:
 * receivers call into it directly, and every state change is persisted in Room before anything else happens.
 *
 * States: scheduled -> delivered -> acknowledged | snoozed -> scheduled/delivered ... | completed | cancelled | delivery_failed.
 * `delivered` is only ever written after the OS confirms the notification is visible.
 */
object ReminderEngine {
    private const val TAG = "KairoEngine"
    private const val MISSED_GRACE_MS = 12 * 60 * 60 * 1000L
    private const val STALE_FIRE_TOLERANCE_MS = 60_000L

    fun notifId(id: String): Int = id.hashCode() and 0x7fffffff

    private fun dao(ctx: Context) = KairoDb.get(ctx).reminders()
    private fun outbox(ctx: Context) = KairoDb.get(ctx).outbox()

    // ---------------------------------------------------------------- inbound sync (Firestore -> Room -> alarms)

    fun parse(o: JSONObject): ReminderEntity {
        val weekly = o.optJSONObject("weekly")
        val src = o.getJSONObject("source")
        val id = o.getString("id")
        return ReminderEntity(
            id = id, sourceType = src.getString("type"), sourceId = src.getString("id"),
            title = o.getString("title"), body = o.optString("body", ""),
            fireAtUtc = o.getLong("fireAtUtc"), tz = o.optString("tz", "UTC"),
            weeklyWeekday = weekly?.optInt("weekday"), weeklyStartMin = weekly?.optInt("startMin"), weeklyLeadMin = weekly?.optInt("leadMin"),
            state = o.optString("state", STATE_SCHEDULED), snoozedUntil = null, deliveredAt = null, acknowledgedAt = null, failureReason = null,
            notificationId = notifId(id), remoteRev = o.optLong("rev", 0),
        )
    }

    fun reconcileJson(ctx: Context, json: String, now: Long = System.currentTimeMillis()) {
        val arr = JSONArray(json)
        reconcile(ctx, (0 until arr.length()).mapNotNull { runCatching { parse(arr.getJSONObject(it)) }.getOrNull() }, now)
    }

    /** Idempotent. Safe to call from the foreground listener, the periodic worker or a receiver. */
    @Synchronized fun reconcile(ctx: Context, remote: List<ReminderEntity>, now: Long = System.currentTimeMillis()) {
        val d = dao(ctx)
        for (r in remote) {
            val local = d.get(r.id)
            val remoteTerminal = r.state == STATE_CANCELLED || r.state == STATE_COMPLETED
            if (remoteTerminal) {
                if (local != null && local.state != STATE_CANCELLED && local.state != STATE_COMPLETED) {
                    val upd = local.copy(state = r.state, remoteRev = r.remoteRev)
                    d.upsert(upd); Scheduler.cancel(ctx, upd.id, upd.notificationId); Notifier.dismiss(ctx, upd)
                }
                continue
            }
            if (local == null) {
                d.upsert(r.copy(state = STATE_SCHEDULED))
                armOrMiss(ctx, d.get(r.id)!!, now)
                continue
            }
            val fireChanged = if (local.isWeekly) r.fireAtUtc > local.fireAtUtc else r.fireAtUtc != local.fireAtUtc
            val contentChanged = r.title != local.title || r.body != local.body
            if (!fireChanged && !contentChanged && r.remoteRev == local.remoteRev) continue
            val keepState = !fireChanged && (local.state == STATE_DELIVERED || local.state == STATE_ACKNOWLEDGED || local.state == STATE_FAILED)
            val upd = local.copy(
                title = r.title, body = r.body, tz = r.tz, remoteRev = r.remoteRev,
                weeklyWeekday = r.weeklyWeekday, weeklyStartMin = r.weeklyStartMin, weeklyLeadMin = r.weeklyLeadMin,
                fireAtUtc = if (fireChanged) r.fireAtUtc else local.fireAtUtc,
                state = if (keepState) local.state else if (fireChanged) STATE_SCHEDULED else local.state,
                snoozedUntil = if (fireChanged) null else local.snoozedUntil,
                failureReason = if (fireChanged) null else local.failureReason,
            )
            d.upsert(upd)
            if (upd.isArmed) armOrMiss(ctx, upd, now)
        }
        d.purgeOld(now - 14 * 86_400_000L)
    }

    /** Schedules a future alarm; fires immediately if it just passed (within the grace window); otherwise records the miss. */
    private fun armOrMiss(ctx: Context, r: ReminderEntity, now: Long) {
        val at = r.effectiveFireAt
        if (at > now) { Scheduler.schedule(ctx, r); return }
        when {
            r.isWeekly -> advanceWeekly(ctx, r, now)
            now - at <= MISSED_GRACE_MS && r.state == STATE_SCHEDULED -> deliver(ctx, r, now, missed = true)
            else -> markFailed(ctx, r, "missed", now)
        }
    }

    // ---------------------------------------------------------------- boot / time changes

    /** Re-arms every alarm from Room. Called on boot, app update, time/timezone change, exact-alarm permission change. */
    @Synchronized fun rescheduleAll(ctx: Context, now: Long = System.currentTimeMillis()) {
        Notifier.ensureChannels(ctx)
        for (r in dao(ctx).armed()) armOrMiss(ctx, r, now)
        SyncWorker.enqueue(ctx)
    }

    // ---------------------------------------------------------------- firing

    @Synchronized fun onFire(ctx: Context, id: String, now: Long = System.currentTimeMillis()) {
        val d = dao(ctx)
        var r = d.get(id) ?: return
        if (r.state == STATE_CANCELLED || r.state == STATE_COMPLETED) { Scheduler.cancel(ctx, r.id, r.notificationId); return }
        if (r.effectiveFireAt - now > STALE_FIRE_TOLERANCE_MS) { Scheduler.schedule(ctx, r); return } // fired early/for an old schedule

        // Freshness check: if online, make sure it was not cancelled/moved on another device. Best effort, 2.5 s.
        val fresh = checkRemote(ctx, r)
        if (fresh != null) {
            when {
                fresh.state == STATE_CANCELLED || fresh.state == STATE_COMPLETED -> {
                    d.upsert(r.copy(state = fresh.state, remoteRev = fresh.remoteRev)); return
                }
                !r.isWeekly && fresh.fireAtUtc > now + STALE_FIRE_TOLERANCE_MS && r.state != STATE_SNOOZED -> {
                    r = r.copy(fireAtUtc = fresh.fireAtUtc, remoteRev = fresh.remoteRev, state = STATE_SCHEDULED); d.upsert(r); Scheduler.schedule(ctx, r); return
                }
            }
        }
        deliver(ctx, r, now, missed = false)
    }

    private fun checkRemote(ctx: Context, r: ReminderEntity): ReminderEntity? {
        val uid = Prefs(ctx).uid ?: return null
        return try {
            val snap = Fire.await(Fire.db.document("users/$uid/reminders/${r.id}").get(Source.SERVER), 2500)
            if (!snap.exists()) null else {
                val m = snap.data ?: return null
                r.copy(state = m["state"] as? String ?: r.state, fireAtUtc = (m["fireAtUtc"] as? Number)?.toLong() ?: r.fireAtUtc, remoteRev = (m["rev"] as? Number)?.toLong() ?: r.remoteRev)
            }
        } catch (e: Exception) { null } // offline: trust the local copy
    }

    private fun deliver(ctx: Context, r0: ReminderEntity, now: Long, missed: Boolean) {
        val d = dao(ctx)
        val prefs = Prefs(ctx)
        var r = r0
        if (!prefs.notificationsEnabled) { markFailed(ctx, r, "disabled_in_app_settings", now); afterFire(ctx, r, now); return }
        val local = Instant.ofEpochMilli(now).atZone(ZoneId.of(prefs.timezone))
        val quiet = QuietHours.isQuiet(prefs.quietEnabled, local.hour * 60 + local.minute, prefs.quietStartMin, prefs.quietEndMin)
        val channel = if (quiet) Notifier.CH_QUIET else Notifier.CH_REMINDERS
        val (ok, why) = Notifier.deliverability(ctx, channel)
        if (!ok) { markFailed(ctx, r, why ?: "blocked", now); afterFire(ctx, r, now); return }

        val posted = Notifier.post(ctx, r, quiet, prefs.snoozeMinutes, missed)
        // Never claim delivery on assumption: confirm the OS is actually showing it.
        var visible = false
        if (posted) for (i in 0 until 4) { if (Notifier.isVisible(ctx, r)) { visible = true; break }; Thread.sleep(120) }
        if (visible) {
            r = r.copy(state = STATE_DELIVERED, deliveredAt = now, failureReason = null, snoozedUntil = null)
            d.upsert(r); queueDelivery(ctx, r)
        } else markFailed(ctx, r, if (posted) "not_visible_after_post" else "post_rejected", now)
        afterFire(ctx, r, now)
    }

    /** Weekly class reminders re-arm themselves for the next week; others are done. */
    private fun afterFire(ctx: Context, r: ReminderEntity, now: Long) {
        val cur = dao(ctx).get(r.id) ?: return
        if (cur.isWeekly) advanceWeekly(ctx, cur, now, keepDeliveryState = true)
    }

    private fun advanceWeekly(ctx: Context, r: ReminderEntity, now: Long, keepDeliveryState: Boolean = false) {
        val next = Recurrence.nextClassFire(r.weeklyWeekday!!, r.weeklyStartMin!!, r.weeklyLeadMin!!, r.tz, now)
        val upd = r.copy(fireAtUtc = next, state = STATE_SCHEDULED, snoozedUntil = null, failureReason = null,
            deliveredAt = if (keepDeliveryState) r.deliveredAt else null)
        dao(ctx).upsert(upd)
        Scheduler.schedule(ctx, upd)
        enqueue(ctx, "ADVANCE_WEEKLY", JSONObject().put("reminderId", r.id).put("fireAtUtc", next))
    }

    private fun markFailed(ctx: Context, r: ReminderEntity, reason: String, now: Long) {
        Log.w(TAG, "reminder ${r.id} not delivered: $reason")
        val upd = r.copy(state = STATE_FAILED, failureReason = reason)
        dao(ctx).upsert(upd); queueDelivery(ctx, upd.copy(deliveredAt = null)); @Suppress("UNUSED_EXPRESSION") now
    }

    // ---------------------------------------------------------------- notification actions

    @Synchronized fun snooze(ctx: Context, id: String, now: Long = System.currentTimeMillis()) {
        val r = dao(ctx).get(id) ?: return
        val until = now + Prefs(ctx).snoozeMinutes * 60_000L
        val upd = r.copy(state = STATE_SNOOZED, snoozedUntil = until)
        dao(ctx).upsert(upd); Notifier.dismiss(ctx, upd); Scheduler.schedule(ctx, upd); queueDelivery(ctx, upd)
    }

    /** "Tomorrow": move this reminder 24 h later (same wall-clock time in its time zone). */
    @Synchronized fun rescheduleTomorrow(ctx: Context, id: String, now: Long = System.currentTimeMillis()) {
        val r = dao(ctx).get(id) ?: return
        val zone = ZoneId.of(r.tz)
        val base = maxOf(r.fireAtUtc, now)
        val next = Instant.ofEpochMilli(base).atZone(zone).plusDays(1).toInstant().toEpochMilli()
        val upd = r.copy(fireAtUtc = next, state = STATE_SCHEDULED, snoozedUntil = null, failureReason = null)
        dao(ctx).upsert(upd); Notifier.dismiss(ctx, upd); Scheduler.schedule(ctx, upd)
        enqueue(ctx, "RESCHEDULE", JSONObject().put("reminderId", id).put("fireAtUtc", next))
        queueDelivery(ctx, upd)
    }

    @Synchronized fun acknowledge(ctx: Context, id: String, now: Long = System.currentTimeMillis()) {
        val r = dao(ctx).get(id) ?: return
        if (r.state != STATE_DELIVERED && r.state != STATE_SNOOZED) return
        val upd = r.copy(state = STATE_ACKNOWLEDGED, acknowledgedAt = now, snoozedUntil = null)
        dao(ctx).upsert(upd); Notifier.dismiss(ctx, upd); queueDelivery(ctx, upd)
        if (upd.isWeekly) advanceWeekly(ctx, upd, now, keepDeliveryState = true)
    }

    /** Completes the underlying task from the notification: locally at once, in Firestore via the outbox. */
    @Synchronized fun complete(ctx: Context, id: String, now: Long = System.currentTimeMillis()) {
        val d = dao(ctx)
        val r = d.get(id) ?: return
        if (r.sourceType != "task") { acknowledge(ctx, id, now); return }
        for (sib in d.bySource(r.sourceId)) {
            val c = sib.copy(state = if (sib.id == id) STATE_COMPLETED else STATE_CANCELLED, acknowledgedAt = if (sib.id == id) now else sib.acknowledgedAt)
            d.upsert(c); Scheduler.cancel(ctx, c.id, c.notificationId); Notifier.dismiss(ctx, c)
        }
        enqueue(ctx, "COMPLETE_TASK", JSONObject().put("taskId", r.sourceId).put("reminderId", id).put("at", now))
        queueDelivery(ctx, d.get(id)!!)
    }

    // ---------------------------------------------------------------- lifecycle / diagnostics

    @Synchronized fun clearAll(ctx: Context) {
        for (r in dao(ctx).all()) { Scheduler.cancel(ctx, r.id, r.notificationId); Notifier.dismiss(ctx, r) }
        dao(ctx).clear(); outbox(ctx).clear()
    }

    /** Reminder at [fireAt] that is not backed by Firestore: lets the user verify notifications on this device. */
    fun scheduleTest(ctx: Context, delayMs: Long, now: Long = System.currentTimeMillis()): String {
        val id = "test_$now"
        val r = ReminderEntity(id, "task", "test", "Kairo test reminder", "If you can read this, reminders work on this device.",
            now + delayMs, Prefs(ctx).timezone, null, null, null, STATE_SCHEDULED, null, null, null, null, notifId(id), 0)
        dao(ctx).upsert(r); Scheduler.schedule(ctx, r)
        return id
    }

    /**
     * A local-only alarm for the end of a focus session. Replaces any earlier one (there is at most one running session), is armed
     * with the same exact-alarm path as reminders, and never syncs to Firestore.
     */
    @Synchronized fun scheduleFocusEnd(ctx: Context, delayMs: Long, title: String, body: String, now: Long = System.currentTimeMillis()) {
        cancelFocusEnd(ctx)
        val id = "focus_end"
        val r = ReminderEntity(id, "focus", "focus", title, body, now + delayMs, Prefs(ctx).timezone, null, null, null, STATE_SCHEDULED, null, null, null, null, notifId(id), 0)
        dao(ctx).upsert(r); Scheduler.schedule(ctx, r)
    }

    @Synchronized fun cancelFocusEnd(ctx: Context) {
        val r = dao(ctx).get("focus_end") ?: return
        Scheduler.cancel(ctx, r.id, r.notificationId); Notifier.dismiss(ctx, r)
        dao(ctx).upsert(r.copy(state = STATE_CANCELLED))
    }

    fun snapshot(ctx: Context): JSONArray = JSONArray().also { a ->
        for (r in dao(ctx).all()) a.put(JSONObject().put("id", r.id).put("state", r.state).put("fireAtUtc", r.fireAtUtc)
            .put("snoozedUntil", r.snoozedUntil ?: JSONObject.NULL).put("deliveredAt", r.deliveredAt ?: JSONObject.NULL)
            .put("failureReason", r.failureReason ?: JSONObject.NULL).put("sourceId", r.sourceId)
            .put("alarmRegistered", Scheduler.isScheduled(ctx, r.id, r.notificationId)))
    }

    // ---------------------------------------------------------------- outbox

    private fun queueDelivery(ctx: Context, r: ReminderEntity) {
        if (r.id.startsWith("test_") || r.sourceType == "focus") return // diagnostics and focus timers never touch Firestore
        enqueue(ctx, "DELIVERY", JSONObject().put("reminderId", r.id).put("state", r.state)
            .put("deliveredAt", r.deliveredAt ?: JSONObject.NULL).put("acknowledgedAt", r.acknowledgedAt ?: JSONObject.NULL)
            .put("snoozedUntil", r.snoozedUntil ?: JSONObject.NULL).put("failureReason", r.failureReason ?: JSONObject.NULL))
    }

    private fun enqueue(ctx: Context, kind: String, payload: JSONObject) {
        outbox(ctx).add(OutboxEntity(kind = kind, payload = payload.toString(), createdAt = System.currentTimeMillis()))
        SyncWorker.enqueue(ctx)
    }
}
