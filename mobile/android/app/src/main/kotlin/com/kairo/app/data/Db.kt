package com.kairo.app.data

import android.content.Context
import androidx.room.*

/** Local, authoritative-for-delivery copy of this device's reminders. Survives reboot and app death. */
@Entity(tableName = "reminders", indices = [Index("sourceId"), Index("state")])
data class ReminderEntity(
    @PrimaryKey val id: String,
    val sourceType: String,          // task | event | class
    val sourceId: String,
    val title: String,
    val body: String,
    val fireAtUtc: Long,
    val tz: String,
    val weeklyWeekday: Int?,
    val weeklyStartMin: Int?,
    val weeklyLeadMin: Int?,
    /** scheduled | delivered | acknowledged | snoozed | completed | cancelled | delivery_failed */
    val state: String,
    val snoozedUntil: Long?,
    val deliveredAt: Long?,
    val acknowledgedAt: Long?,
    val failureReason: String?,
    val notificationId: Int,
    val remoteRev: Long,
) {
    /** The instant the alarm must fire at. */
    val effectiveFireAt: Long get() = if (state == STATE_SNOOZED && snoozedUntil != null) snoozedUntil else fireAtUtc
    val isWeekly: Boolean get() = weeklyWeekday != null
    val isArmed: Boolean get() = state == STATE_SCHEDULED || state == STATE_SNOOZED
}

const val STATE_SCHEDULED = "scheduled"
const val STATE_DELIVERED = "delivered"
const val STATE_ACKNOWLEDGED = "acknowledged"
const val STATE_SNOOZED = "snoozed"
const val STATE_COMPLETED = "completed"
const val STATE_CANCELLED = "cancelled"
const val STATE_FAILED = "delivery_failed"

/** Pending writes to Firestore that originate natively (while the Flutter engine may not be running). */
@Entity(tableName = "outbox")
data class OutboxEntity(
    @PrimaryKey(autoGenerate = true) val seq: Long = 0,
    val kind: String,        // DELIVERY | COMPLETE_TASK | ADVANCE_WEEKLY | RESCHEDULE | CANCEL_REMINDER
    val payload: String,     // JSON
    val createdAt: Long,
    val attempts: Int = 0,
)

@Dao
interface ReminderDao {
    @Query("SELECT * FROM reminders WHERE id = :id") fun get(id: String): ReminderEntity?
    @Query("SELECT * FROM reminders") fun all(): List<ReminderEntity>
    @Query("SELECT * FROM reminders WHERE sourceId = :sourceId") fun bySource(sourceId: String): List<ReminderEntity>
    @Query("SELECT * FROM reminders WHERE state IN ('scheduled','snoozed')") fun armed(): List<ReminderEntity>
    @Insert(onConflict = OnConflictStrategy.REPLACE) fun upsert(r: ReminderEntity)
    @Query("DELETE FROM reminders") fun clear()
    @Query("DELETE FROM reminders WHERE state IN ('cancelled','completed') AND fireAtUtc < :before") fun purgeOld(before: Long)
}

@Dao
interface OutboxDao {
    @Insert fun add(o: OutboxEntity): Long
    @Query("SELECT * FROM outbox ORDER BY seq ASC LIMIT 50") fun next(): List<OutboxEntity>
    @Query("DELETE FROM outbox WHERE seq = :seq") fun remove(seq: Long)
    @Query("UPDATE outbox SET attempts = attempts + 1 WHERE seq = :seq") fun bump(seq: Long)
    @Query("SELECT COUNT(*) FROM outbox") fun count(): Int
    @Query("DELETE FROM outbox") fun clear()
}

@Database(entities = [ReminderEntity::class, OutboxEntity::class], version = 1, exportSchema = false)
abstract class KairoDb : RoomDatabase() {
    abstract fun reminders(): ReminderDao
    abstract fun outbox(): OutboxDao

    companion object {
        @Volatile private var inst: KairoDb? = null
        fun get(ctx: Context): KairoDb = inst ?: synchronized(this) {
            inst ?: Room.databaseBuilder(ctx.applicationContext, KairoDb::class.java, "kairo_local.db")
                .allowMainThreadQueries() // DAO calls are tiny and run from receivers/workers; avoids races with goAsync
                .build().also { inst = it }
        }
    }
}
