package com.michaelhall.rick

import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import org.json.JSONObject

private val INDIANAPOLIS: ZoneId = ZoneId.of("America/Indianapolis")
private val TIME_ONLY: DateTimeFormatter =
    DateTimeFormatter.ofPattern("h:mm a", Locale.US)
private val MONTH_DAY_TIME: DateTimeFormatter =
    DateTimeFormatter.ofPattern("MMM d, h:mm a", Locale.US)

fun formatApprovalClock(iso: String, nowInZone: ZonedDateTime = ZonedDateTime.now(INDIANAPOLIS)): String {
    val instant = Instant.parse(iso)
    val at = instant.atZone(INDIANAPOLIS)
    val formatter = if (at.toLocalDate() == nowInZone.toLocalDate()) TIME_ONLY else MONTH_DAY_TIME
    return formatter.format(at)
}

fun approvalSentLine(replacesEarlier: Boolean, createdAt: String, nowInZone: ZonedDateTime): String {
    val clock = formatApprovalClock(createdAt, nowInZone)
    return if (replacesEarlier) "Re-sent $clock (replaces earlier gate)" else "Sent $clock"
}

fun approvalStatusLines(card: JSONObject, nowInZone: ZonedDateTime = ZonedDateTime.now(INDIANAPOLIS)): List<String> {
    val lines = mutableListOf<String>()
    val createdAt = card.optString("createdAt", "")
    if (createdAt.isNotEmpty()) {
        lines += approvalSentLine(card.optBoolean("replacesEarlier"), createdAt, nowInZone)
    }
    val status = card.optString("status", "").uppercase(Locale.US)
    val approvedAt = card.optString("approvedAt", "")
    if (approvedAt.isNotEmpty() && status != "DENIED") {
        lines += "Approved ${formatApprovalClock(approvedAt, nowInZone)}"
    }
    val consumedAt = card.optString("consumedAt", "")
    if (status == "CONSUMED" && consumedAt.isNotEmpty()) {
        lines += "Landed ${formatApprovalClock(consumedAt, nowInZone)}"
    }
    if (status == "STALE") {
        lines += "Needs re-approval — code changed"
    }
    return lines
}
