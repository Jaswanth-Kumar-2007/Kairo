package com.kairo.app.engine

import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.temporal.ChronoUnit

/** Mirror of packages/contracts/src/recurrence.ts. Verified against shared fixtures in the unit tests. */
data class Rule(val freq: String, val interval: Int, val byWeekday: List<Int>?)

object Recurrence {
    fun next(fromMs: Long, rule: Rule, tz: String): Long {
        val zone = ZoneId.of(tz)
        val from = Instant.ofEpochMilli(fromMs).atZone(zone)
        return when (rule.freq) {
            "daily" -> from.plusDays(rule.interval.toLong()).toInstant().toEpochMilli()
            "weekly" -> nextWeekly(from, rule).toInstant().toEpochMilli()
            else -> from.plusMonths(rule.interval.toLong()).toInstant().toEpochMilli() // clamps to month end
        }
    }

    private fun nextWeekly(from: ZonedDateTime, rule: Rule): ZonedDateTime {
        val days = (rule.byWeekday?.takeIf { it.isNotEmpty() } ?: listOf(from.dayOfWeek.value)).toSet()
        val anchorMonday = from.minusDays((from.dayOfWeek.value - 1).toLong()).toLocalDate()
        for (i in 1..(7 * rule.interval + 7)) {
            val cand = from.plusDays(i.toLong())
            if (cand.dayOfWeek.value !in days) continue
            val candMonday = cand.minusDays((cand.dayOfWeek.value - 1).toLong()).toLocalDate()
            val weeks = ChronoUnit.WEEKS.between(anchorMonday, candMonday)
            if (weeks % rule.interval == 0L) return cand
        }
        return from.plusDays(7L * rule.interval)
    }

    /** Next weekly class start (minus lead) strictly after [now]. Mirror of nextClassFire in reminders.ts. */
    fun nextClassFire(weekday: Int, startMin: Int, leadMin: Int, tz: String, now: Long): Long {
        val zone = ZoneId.of(tz)
        val n = Instant.ofEpochMilli(now).atZone(zone)
        for (i in 0..8) {
            val day = n.plusDays(i.toLong())
            if (day.dayOfWeek.value != weekday) continue
            val start = day.toLocalDate().atTime(startMin / 60, startMin % 60).atZone(zone)
            val fire = start.toInstant().toEpochMilli() - leadMin * 60_000L
            if (fire > now) return fire
        }
        return n.plusDays(7).toInstant().toEpochMilli()
    }
}

object QuietHours {
    /** True when [nowMin] (minutes since local midnight) falls in [start, end), wrapping past midnight. */
    fun isQuiet(enabled: Boolean, nowMin: Int, start: Int, end: Int): Boolean {
        if (!enabled || start == end) return false
        return if (start < end) nowMin in start until end else nowMin >= start || nowMin < end
    }
}

