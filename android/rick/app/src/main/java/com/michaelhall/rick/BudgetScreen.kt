package com.michaelhall.rick

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/**
 * The budget view (Michael, 2026-10-20), DISPLAY ONLY: how much of each plan and pay-as-you-go service is used, the date of the last reading, and a one-tap
 * "Update reading". Rick stops and limits nothing because of these numbers. The numbers and the wording come from the PC (GET /api/app/v1/budget).
 */
@Composable
internal fun BudgetScreen(api: BudgetSource, guard: Guard, resumeTick: Int) {
    var view by remember { mutableStateOf<JSONObject?>(null) }
    var note by remember { mutableStateOf("Loading.") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    suspend fun load() {
        busy = true
        // The reason is kept for "Report a problem"; Michael sees one plain line (no HTTP code) and a Refresh button.
        val loaded = guard.attempt("load Budget", { note = BUDGET_LOAD_FAILED }) { api.budget() }
        if (loaded != null) {
            view = loaded
            note = ""
        }
        busy = false
    }
    LaunchedEffect(resumeTick) { load() }
    BudgetContent(
        view = view,
        note = note,
        busy = busy,
        onRefresh = { scope.launch { load() } },
        onSave = { service, values, done ->
            scope.launch {
                busy = true
                // A failed save is shown inside the open sheet (done(false)), not on the page behind it.
                val saved = guard.attempt("save a budget reading", { }) { api.saveBudgetReading(service, values) }
                if (saved != null) {
                    view = saved
                    note = ""
                }
                busy = false
                done(saved != null)
            }
        },
    )
}

/** What the Budget screen says when the PC cannot answer. */
internal const val BUDGET_LOAD_FAILED = "Rick could not load the budget. Tap Refresh to try again."
/** What the update sheet says when the PC would not take the reading. */
internal const val BUDGET_SAVE_FAILED = "Rick could not save that reading. Check the number and try again."

private fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).map { getJSONObject(it) }

private fun levelColor(level: String, main: Boolean = false): Color = when (level) {
    "out" -> RedLine
    "nearly" -> AmberLine
    else -> if (main) Cyan else Green
}

@Composable
private fun Pill(text: String, color: Color) {
    Box(Modifier.border(1.dp, color, RoundedCornerShape(14.dp)).padding(horizontal = 10.dp, vertical = 3.dp)) {
        Text(text, color = color, style = MaterialTheme.typography.labelSmall)
    }
}

@Composable
private fun Bar(pct: Double, color: Color, description: String) {
    Box(Modifier.fillMaxWidth().height(8.dp).semantics { contentDescription = description }.clip(RoundedCornerShape(4.dp)).background(Color(0xFF14202A))) {
        Box(Modifier.fillMaxWidth((pct.coerceIn(0.0, 100.0) / 100.0).toFloat()).height(8.dp).clip(RoundedCornerShape(4.dp)).background(color))
    }
}

@Composable
private fun ServiceCard(service: JSONObject, onUpdate: () -> Unit) {
    val level = service.optString("level", "ok")
    val rows = service.optJSONArray("rows").objects()
    val reading = service.optJSONObject("reading")
    val id = service.optString("id")
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = CardBg),
        border = BorderStroke(1.dp, CardLine),
        shape = RoundedCornerShape(12.dp),
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(service.optString("title"), color = Ink, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f, fill = false), maxLines = 1)
                Spacer(Modifier.width(8.dp))
                when {
                    reading == null -> Pill("no reading yet", DimText)
                    reading.optBoolean("live") -> Pill("live", Green)
                    else -> Pill("last reading · ${reading.optString("label")}", Cyan)
                }
            }
            // OpenAI and research show one big figure; everything else shows labelled bars.
            if (id == "openai" || id == "research") {
                val row = rows.firstOrNull()
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Bottom) {
                    Text(row?.optString("text").orEmpty(), color = Ink, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    Text(if (id == "openai") "left" else "so far", color = DimText)
                }
            } else {
                rows.forEachIndexed { i, row ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(row.optString("label"), color = DimText, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f, fill = false))
                        Text(row.optString("text"), color = if (row.optString("level") == "out") RedText else DimText, style = MaterialTheme.typography.bodyMedium, maxLines = 1)
                    }
                    // The Claude weekly bar is the "main usage" bar (cyan in the approved screen); the others are green until they are nearly out or out.
                    if (!row.isNull("pct")) Bar(row.optDouble("pct", 0.0), levelColor(row.optString("level"), main = id == "claude" && i == 0), "${service.optString("title")}, ${row.optString("label")}: ${row.optString("text")}")
                }
            }
            val noteText = service.optString("note")
            if (noteText.isNotBlank()) Text(noteText, color = DimText, style = MaterialTheme.typography.bodySmall)
            // Small outlined button with light text, as in the approved screen.
            if (service.optBoolean("canUpdate")) OutlinedButton(
                onClick = onUpdate,
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                colors = androidx.compose.material3.ButtonDefaults.outlinedButtonColors(contentColor = Ink),
                border = BorderStroke(1.dp, Color(0xFF2B5566)),
            ) { Text("Update reading", style = MaterialTheme.typography.labelMedium) }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun BudgetContent(
    view: JSONObject?,
    note: String,
    busy: Boolean,
    onSave: (service: String, values: Map<String, String>, done: (Boolean) -> Unit) -> Unit,
    onRefresh: () -> Unit = {},
    initialSheet: String = "",
) {
    var sheet by remember { mutableStateOf(initialSheet) }
    var sheetError by remember { mutableStateOf("") }
    val services = view?.optJSONArray("services").objects()
    val pill = view?.optString("pill").orEmpty()
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("BUDGET", style = MaterialTheme.typography.titleMedium, color = Ink)
            if (pill.isNotEmpty()) Pill(pill, AmberLine)
        }
        if (note.isNotEmpty()) Text(note, color = Warn)
        // Nothing to show, or the last load failed: a button that tries again (otherwise the message would be a dead end).
        if (view == null || note == BUDGET_LOAD_FAILED) OutlinedButton(enabled = !busy, onClick = onRefresh) { Text(if (busy) "Loading" else "Refresh") }
        val plans = services.filter { it.optString("group") == "plan" }
        val payg = services.filter { it.optString("group") == "payg" }
        if (plans.isNotEmpty()) {
            Text("PLANS (FLAT MONTHLY)", color = DimText, style = MaterialTheme.typography.labelMedium)
            plans.forEach { s -> ServiceCard(s) { sheet = s.optString("id") } }
        }
        if (payg.isNotEmpty()) {
            Text("PAY AS YOU GO", color = DimText, style = MaterialTheme.typography.labelMedium)
            payg.forEach { s -> ServiceCard(s) { sheet = s.optString("id") } }
        }
        if (view != null) Text(view.optString("footer"), color = DimText, style = MaterialTheme.typography.bodySmall)
    }
    val open = services.firstOrNull { it.optString("id") == sheet }
    if (open != null) {
        ModalBottomSheet(onDismissRequest = { sheet = "" }, containerColor = Color(0xFF0B1A24)) {
            UpdateReadingSheet(open, busy = busy, error = sheetError, onCancel = { sheet = ""; sheetError = "" }, onSave = { values -> sheetError = ""; onSave(open.optString("id"), values) { ok -> if (ok) sheet = "" else sheetError = BUDGET_SAVE_FAILED } })
        }
    }
}

/** The numbers the boxes start with: the service's current reading, in field order ("53%" gives "53", "$20.40" gives "20.40", "no reading" gives nothing), as in approved screen 5. */
internal fun currentValues(service: JSONObject): Map<String, String> {
    val fields = service.optJSONArray("fields").objects()
    val rows = service.optJSONArray("rows").objects()
    val out = mutableMapOf<String, String>()
    fields.forEachIndexed { i, f ->
        val text = rows.getOrNull(i)?.optString("text").orEmpty()
        val number = Regex("[0-9]+(\\.[0-9]+)?").find(text)?.value
        if (number != null) out[f.optString("key")] = number
    }
    return out
}

/** "Type what the Claude app shows now." One box per number, starting with the current reading; saved with today's date as "last reading". Nothing else changes. */
@Composable
internal fun UpdateReadingSheet(service: JSONObject, busy: Boolean, onCancel: () -> Unit, onSave: (Map<String, String>) -> Unit, error: String = "") {
    val fields = service.optJSONArray("fields").objects()
    val typed = remember { mutableStateMapOf<String, String>().apply { putAll(currentValues(service)) } }
    val where = when (service.optString("id")) {
        "claude" -> "the Claude app"
        "cursor", "cursor_ondemand" -> "the Cursor dashboard"
        "ollama" -> "your Ollama account"
        "openai" -> "your OpenAI billing page"
        else -> "the service"
    }
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Update ${service.optString("title")}", style = MaterialTheme.typography.titleMedium, color = Ink)
        Text("Type what $where shows now.", color = DimText)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            fields.forEach { f ->
                val key = f.optString("key")
                OutlinedTextField(
                    value = typed[key].orEmpty(),
                    onValueChange = { typed[key] = it },
                    label = { Text("${f.optString("label")} (${f.optString("unit")})") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
            }
        }
        if (error.isNotEmpty()) Text(error, color = Warn)
        Text("It is saved with today's date as \"last reading\". Nothing else changes.", color = DimText, style = MaterialTheme.typography.bodySmall)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(onClick = onCancel, modifier = Modifier.weight(1f)) { Text("Cancel") }
            Button(enabled = !busy && typed.values.any { it.isNotBlank() }, onClick = { onSave(typed.filterValues { it.isNotBlank() }.toMap()) }, modifier = Modifier.weight(1f)) { Text("Save reading") }
        }
    }
}
