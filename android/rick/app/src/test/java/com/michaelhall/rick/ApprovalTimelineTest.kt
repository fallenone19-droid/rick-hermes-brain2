package com.michaelhall.rick

import java.time.ZoneId
import java.time.ZonedDateTime
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class ApprovalTimelineTest {
    private val zone: ZoneId = ZoneId.of("America/Indianapolis")
    private val now: ZonedDateTime = ZonedDateTime.of(2026, 10, 13, 19, 0, 0, 0, zone)

    @Test
    fun sentTodayUsesClockOnly() {
        assertEquals("Sent 6:56 PM", approvalSentLine(false, "2026-10-13T22:56:00.000Z", now))
    }

    @Test
    fun sentOlderDateIncludesMonthDay() {
        assertEquals("Sent Oct 10, 5:14 PM", approvalSentLine(false, "2026-10-10T21:14:00.000Z", now))
    }

    @Test
    fun reSentAddsReplacesEarlierGate() {
        assertEquals(
            "Re-sent 6:56 PM (replaces earlier gate)",
            approvalSentLine(true, "2026-10-13T22:56:00.000Z", now),
        )
    }

    @Test
    fun statusLinesCoverApprovedLandedAndStale() {
        val card = JSONObject()
            .put("status", "CONSUMED")
            .put("createdAt", "2026-10-10T21:14:00.000Z")
            .put("approvedAt", "2026-10-10T22:06:00.000Z")
            .put("consumedAt", "2026-10-10T22:54:00.000Z")
            .put("replacesEarlier", false)
        assertEquals(
            listOf(
                "Sent Oct 10, 5:14 PM",
                "Approved Oct 10, 6:06 PM",
                "Landed Oct 10, 6:54 PM",
            ),
            approvalStatusLines(card, now),
        )

        val stale = JSONObject()
            .put("status", "STALE")
            .put("createdAt", "2026-10-11T12:00:00.000Z")
            .put("replacesEarlier", false)
        assertEquals(
            listOf("Sent Oct 11, 8:00 AM", "Needs re-approval — code changed"),
            approvalStatusLines(stale, now),
        )
    }
}
