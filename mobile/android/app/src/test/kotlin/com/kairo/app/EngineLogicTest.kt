package com.kairo.app

import com.kairo.app.engine.QuietHours
import com.kairo.app.engine.Recurrence
import com.kairo.app.engine.Rule
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EngineLogicTest {
    private fun fixture(name: String) = JSONArray(javaClass.classLoader!!.getResource(name)!!.readText())

    @Test fun recurrenceMatchesTypeScriptReference() {
        val a = fixture("recurrence.json")
        var checked = 0
        for (i in 0 until a.length()) {
            val c = a.getJSONObject(i)
            val r = c.getJSONObject("rule")
            val days = r.optJSONArray("byWeekday")?.let { arr -> (0 until arr.length()).map { arr.getInt(it) } }
            val rule = Rule(r.getString("freq"), r.getInt("interval"), days)
            var cur = c.getLong("from")
            val expected = c.getJSONArray("next")
            for (k in 0 until expected.length()) {
                cur = Recurrence.next(cur, rule, c.getString("tz"))
                assertEquals("case $i step $k ${c}", expected.getLong(k), cur)
                checked++
            }
        }
        assertEquals(420, checked)
    }

    @Test fun nextClassFireMatchesTypeScriptReference() {
        val a = fixture("classfire.json")
        for (i in 0 until a.length()) {
            val c = a.getJSONObject(i)
            val got = Recurrence.nextClassFire(c.getInt("weekday"), c.getInt("startMin"), c.getInt("lead"), c.getString("tz"), c.getLong("now"))
            assertEquals("case $i $c", c.getLong("fire"), got)
        }
        assertTrue(a.length() > 200)
    }

    @Test fun quietHoursWrapAroundMidnight() {
        assertTrue(QuietHours.isQuiet(true, 23 * 60, 22 * 60, 7 * 60))
        assertTrue(QuietHours.isQuiet(true, 3 * 60, 22 * 60, 7 * 60))
        assertFalse(QuietHours.isQuiet(true, 12 * 60, 22 * 60, 7 * 60))
        assertFalse(QuietHours.isQuiet(false, 23 * 60, 22 * 60, 7 * 60))
        assertTrue(QuietHours.isQuiet(true, 13 * 60, 12 * 60, 14 * 60))
        assertFalse(QuietHours.isQuiet(true, 14 * 60, 12 * 60, 14 * 60))
    }
}
