package com.michaelhall.rick

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.ui.Alignment
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

internal val Paper = Color(0xFF04080C)
internal val Ink = Color(0xFFF4F1EA)
internal val Accent = Color(0xFFE7B008)
internal val Warn = Color(0xFFFFB4A8)

/**
 * Runs one network action off the main thread. It can never crash the app: a failure becomes a plain sentence
 * (shown through onMessage), a note for "Report a problem", and, if the sign-in expired, a trip back to sign-in.
 */
internal class Guard(val context: Context, val onSignedOut: () -> Unit) {
    suspend fun <T> attempt(what: String, onMessage: (String) -> Unit, block: () -> T): T? {
        CrashReporter.action = what
        return try {
            withContext(Dispatchers.IO) { block() }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            CrashReporter.handled(context, what, error)
            onMessage(Problems.friendly(error))
            if (Problems.isSignedOut(error)) onSignedOut()
            null
        }
    }
}

/** The app's look: one place, so the screens and the screenshot tests use the same colours. */
@Composable
internal fun RickTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = darkColorScheme(background = Paper, surface = Paper, primary = Accent, onPrimary = Paper, onBackground = Ink), content = content)
}

@Composable
fun RickApp(activity: MainActivity) {
    val store = remember { SessionStore(activity) }
    var token by remember { mutableStateOf(store.token()) }
    var pending by remember { mutableStateOf(CrashReporter.pending(activity)) }
    val requested = activity.screenRequest
    var screen by remember { mutableStateOf(requested.value) }
    var resumeTick by remember { mutableIntStateOf(0) }
    LaunchedEffect(requested.value) { screen = requested.value }
    SideEffect { CrashReporter.screen = screen }
    // Refresh whatever is on screen when the app comes back to the front, so a long-open app never shows old data.
    DisposableEffect(activity) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) resumeTick += 1 }
        activity.lifecycle.addObserver(observer)
        onDispose { activity.lifecycle.removeObserver(observer) }
    }
    val guard = remember(activity) {
        Guard(activity) {
            store.clear()
            token = null
        }
    }
    RickTheme {
        Column(Modifier.fillMaxSize()) {
            pending?.let { report ->
                CrashBanner(report, token, guard, onDone = {
                    CrashReporter.clearPending(activity)
                    pending = null
                })
            }
            if (token == null) {
                LoginScreen { password ->
                    val next = withContext(Dispatchers.IO) { RickApi(null).login(password) }
                    store.save(next)
                    token = next
                    activity.startWatcher(checkNow = true)
                }
            } else {
                val api = remember(token) { RickApi(token) }
                Scaffold(
                    containerColor = Paper,
                    bottomBar = { RickBottomBar(selected = if (screen == "Budget" || screen == "Stop") "Home" else screen, onSelect = { screen = it }) },
                ) { padding ->
                    Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
                        when (screen) {
                            "Home", "Stop" -> HomeScreen(
                                pc = api,
                                confirmStop = StopConfirmer { unavailable, result -> Fingerprint.confirm(activity, "Stop everything", "Confirm with your fingerprint, face or screen lock", unavailable, result) },
                                guard = guard,
                                resumeTick = resumeTick,
                                onOpenBudget = { screen = "Budget" },
                                onInstall = { code, offer, onStatus -> activity.offerUpdate(code, offer.optString("sha256"), offer.optString("path"), onStatus) },
                                report = { onClose, onResult -> ReportDialog(api, activity, guard, onClose = onClose, onResult = onResult) },
                            )
                            "Budget" -> BudgetScreen(api, guard, resumeTick)
                            "Approvals" -> ApprovalsScreen(api, guard, resumeTick)
                            "Chat" -> ChatScreen(api, guard)
                            "Jobs" -> JobsScreen(api, guard, resumeTick)
                            else -> AlertsScreen(api, activity, guard, resumeTick)
                        }
                    }
                }
            }
        }
    }
}

/** The app's bottom tabs. One place, so the screens and the screenshot tests draw the same bar. */
@Composable
internal fun RickBottomBar(selected: String, onSelect: (String) -> Unit) {
    NavigationBar(containerColor = Color(0xFF050A0F)) {
        listOf("Home", "Approvals", "Chat", "Jobs", "Alerts").forEach { name ->
            NavigationBarItem(
                selected = selected == name,
                onClick = { onSelect(name) },
                icon = {},
                label = { Text(name) },
                colors = androidx.compose.material3.NavigationBarItemDefaults.colors(selectedTextColor = Green, unselectedTextColor = DimText, indicatorColor = Color.Transparent),
            )
        }
    }
}

/** "Rick crashed last time: <reason>" with Send and Dismiss. */
@Composable
private fun CrashBanner(report: JSONObject, token: String?, guard: Guard, onDone: () -> Unit) {
    var status by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    Card(
        modifier = Modifier.fillMaxWidth().padding(12.dp),
        colors = CardDefaults.cardColors(containerColor = Color(0xFF3A2A22)),
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Rick crashed last time: ${CrashReporter.reasonOf(report)}", color = Ink)
            Text("Send it to the PC so it shows in the Command Center. Nothing private is in it.", color = Ink)
            if (status.isNotEmpty()) Text(status, color = Accent)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(enabled = !busy, onClick = {
                    if (token == null) {
                        status = "Sign in first, then tap Send."
                        return@Button
                    }
                    busy = true
                    scope.launch {
                        val sent = guard.attempt("send a crash report", { status = it }) { RickApi(token).uploadCrash(report.toString()); true }
                        busy = false
                        if (sent == true) onDone()
                    }
                }) { Text(if (busy) "Sending" else "Send") }
                OutlinedButton(onClick = onDone) { Text("Dismiss") }
            }
        }
    }
}

@Composable
private fun LoginScreen(onLogin: suspend (String) -> Unit) {
    var password by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    CrashReporter.screen = "Sign in"
    Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text("Rick", style = MaterialTheme.typography.headlineLarge, color = Ink)
        Text("Sign in with the Command Center password. This phone stays signed in for 14 days.", color = Ink)
        OutlinedTextField(password, { password = it }, label = { Text("Password") }, modifier = Modifier.fillMaxWidth())
        if (error.isNotEmpty()) Text(error, color = Warn)
        Button(enabled = !busy, onClick = {
            busy = true
            error = ""
            scope.launch {
                try {
                    onLogin(password)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (thrown: Throwable) {
                    error = if (thrown is ApiException && thrown.status != 0) thrown.message.orEmpty() else Problems.friendly(thrown)
                } finally {
                    busy = false
                }
            }
        }, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "Signing in" else "Sign in") }
    }
}

internal val Navy = Color(0xFF04080C)
internal val CardBg = Color(0xFF08121A)
internal val CardLine = Color(0xFF14303D)
internal val Cyan = Color(0xFF3CC8E0)
internal val Green = Color(0xFF3DDC84)
internal val RedLine = Color(0xFFFF5A4F)
internal val RedText = Color(0xFFFF8A80)
internal val RedBg = Color(0xFF3A0F0C)
internal val DimText = Color(0xFF8FA7B5)
internal val AmberLine = Color(0xFFD4A017)

/** "Tue 12:41 PM" in the phone's own time zone, or "" when the time cannot be read. */
private fun pressedAt(iso: String): String = try {
    java.time.ZonedDateTime.parse(iso).withZoneSameInstant(java.time.ZoneId.systemDefault())
        .format(java.time.format.DateTimeFormatter.ofPattern("EEE h:mm a", java.util.Locale.US))
} catch (e: Exception) {
    ""
}

@Composable
internal fun HomeCard(label: String, line: Color = CardLine, labelColor: Color = Cyan, content: @Composable () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = CardBg),
        border = androidx.compose.foundation.BorderStroke(1.dp, line),
        shape = androidx.compose.foundation.shape.RoundedCornerShape(12.dp),
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(label.uppercase(), color = labelColor, style = MaterialTheme.typography.labelSmall)
            content()
        }
    }
}

@Composable
private fun StatePill(state: String) {
    val (text, color) = when (state) {
        "stopped" -> "● Stopped" to RedLine
        "paused" -> "● Paused" to AmberLine
        else -> "● Working" to Green
    }
    androidx.compose.foundation.layout.Box(
        Modifier.border(1.dp, color, androidx.compose.foundation.shape.RoundedCornerShape(14.dp)).padding(horizontal = 10.dp, vertical = 4.dp),
    ) { Text(text, color = color, style = MaterialTheme.typography.labelMedium) }
}

@Composable
/**
 * Home with its real wiring: STOP EVERYTHING goes through [confirmStop] (the fingerprint on the phone) and only then to the PC's stop switch; Start after Stop
 * ends the stop, Start after Pause ends the pause. The PC and the fingerprint are interfaces so a test drives this screen for real with stand-ins.
 */
internal fun HomeScreen(
    pc: HomeActions,
    confirmStop: StopConfirmer,
    guard: Guard,
    resumeTick: Int,
    onOpenBudget: () -> Unit,
    onInstall: (versionCode: Int, offer: JSONObject, onStatus: (String) -> Unit) -> Unit = { _, _, _ -> },
    report: @Composable (onClose: () -> Unit, onResult: (String) -> Unit) -> Unit = { _, _ -> },
) {
    var home by remember { mutableStateOf<JSONObject?>(null) }
    var update by remember { mutableStateOf<JSONObject?>(null) }
    var note by remember { mutableStateOf("Loading.") }
    var busy by remember { mutableStateOf(false) }
    var reporting by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    suspend fun load() {
        busy = true
        val loaded = guard.attempt("load Home", { note = it }) {
            val h = pc.home()
            val newer = pc.update(BuildConfig.VERSION_CODE)
            (if (newer.optBoolean("updateAvailable")) newer else null) to h
        }
        if (loaded != null) {
            update = loaded.first
            home = loaded.second
            note = ""
        }
        busy = false
    }
    fun change(what: String, block: () -> JSONObject, done: () -> Unit) {
        scope.launch {
            busy = true
            val ok = guard.attempt(what, { note = it }) { block(); true }
            done()
            busy = false
            if (ok == true) load()
        }
    }
    LaunchedEffect(resumeTick) { load() }
    HomeContent(
        home = home,
        update = update,
        note = note,
        busy = busy,
        onRefresh = { scope.launch { load() } },
        onReport = { reporting = true },
        onOpenBudget = onOpenBudget,
        onInstall = { code, offer ->
            CrashReporter.action = "tap Install update"
            onInstall(code, offer) { note = it }
        },
        // Start after Stop ends the Stop; Start after Pause ends the Pause (the two switches are different files on the PC).
        onStart = { wasStopped -> change(if (wasStopped) "tap Start Rick again" else "tap Start after Pause", { if (wasStopped) pc.setStopped(false) else pc.setPaused(false) }) {} },
        onPause = { done -> change("confirm Pause", { pc.setPaused(true) }, done) },
        onStop = { done, onNote ->
            CrashReporter.action = "tap Stop everything"
            // The stop switch is touched only after the person passed the phone's own check; "not passed" and "no check possible" both do nothing.
            confirmStop.confirm({ onNote(it) }) { passed ->
                if (passed) change("confirm Stop", { pc.setStopped(true) }, done) else done()
            }
        },
    )
    if (reporting) report({ reporting = false }, { note = it })
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
internal fun HomeContent(
    home: JSONObject?,
    update: JSONObject?,
    note: String,
    busy: Boolean,
    onRefresh: () -> Unit,
    onReport: () -> Unit,
    onOpenBudget: () -> Unit,
    onInstall: (Int, JSONObject) -> Unit,
    onStart: (Boolean) -> Unit,
    onPause: (done: () -> Unit) -> Unit,
    onStop: (done: () -> Unit, onNote: (String) -> Unit) -> Unit,
    initialSheet: String = "",
) {
    var sheet by remember { mutableStateOf(initialSheet) }
    var localNote by remember { mutableStateOf("") }
    val h = home
    val state = h?.optString("state", "running") ?: "running"
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("RICK", style = MaterialTheme.typography.titleMedium, color = Ink)
            if (h != null) StatePill(state)
        }
        if (note.isNotEmpty()) Text(note, color = Warn)
        if (localNote.isNotEmpty()) Text(localNote, color = Warn)
        if (h != null) {
            if (state == "stopped") {
                val at = pressedAt(h.optString("stateSince", ""))
                HomeCard("Why Rick stopped", line = RedLine, labelColor = RedText) {
                    Text("You pressed Stop${if (at.isNotEmpty()) " ($at)" else ""}.", color = Ink, style = MaterialTheme.typography.titleSmall)
                    Text("Every worker was ended, nothing is launching, nothing is posting, nothing is spending. Nothing is lost: the queue is kept.", color = DimText)
                    Text("What to do: press Start again when you are ready.", color = Ink)
                }
            } else {
                if (state == "paused") HomeCard("Paused", line = AmberLine, labelColor = Color(0xFFFFCC33)) {
                    Text(h.optString("stateWhy", "").removePrefix("Paused: "), color = Ink)
                }
                HomeCard("Doing now") {
                    Text(h.optString("worker", ""), color = Ink, style = MaterialTheme.typography.titleSmall)
                    Text(h.optString("nextTask", ""), color = DimText)
                }
                val needs = h.optInt("needsYou", 0)
                HomeCard(if (needs > 0) "Needs you · $needs" else "Needs you", line = if (needs > 0) AmberLine else CardLine, labelColor = if (needs > 0) Color(0xFFFFCC33) else Cyan) {
                    if (needs > 0) {
                        val titles = h.optJSONArray("needsYouTitles")
                        for (i in 0 until (titles?.length() ?: 0)) Text(titles!!.optString(i), color = Ink, style = MaterialTheme.typography.titleSmall)
                        Text("Open Approvals to decide.", color = DimText)
                    } else Text("Nothing is waiting for you.", color = DimText)
                }
            }
            // Budget is display only: one card that says how many services are out and opens the Budget screen.
            // Shaped like the approved "Spend this month" card (label with an arrow, one line, a hint, the whole card opens the next screen); Michael's 2026-10-20 review
            // replaced its "$118 of $200" total with this: no Rick caps, display only.
            val pill = h.optString("budgetPill", "")
            androidx.compose.foundation.layout.Box(Modifier.clickable(onClickLabel = "Open Budget", onClick = onOpenBudget)) {
                HomeCard(if (pill.isNotEmpty()) "Budget · $pill ›" else "Budget ›", line = if (pill.isNotEmpty()) AmberLine else CardLine, labelColor = if (pill.isNotEmpty()) Color(0xFFFFCC33) else Cyan) {
                    Text(if (pill.isNotEmpty()) "$pill: upgrade or wait" else "Every plan and balance, with its last reading", color = Ink, style = MaterialTheme.typography.titleSmall)
                    Text("Tap for each service. Display only: Rick stops nothing because of these numbers.", color = DimText)
                }
            }
        }
        if (h != null) {
            when (state) {
                "stopped" -> Button(enabled = !busy, onClick = { onStart(true) }, modifier = Modifier.fillMaxWidth(), colors = androidx.compose.material3.ButtonDefaults.buttonColors(containerColor = Color(0xFF06241A), contentColor = Green)) { Text("▶ Start Rick again") }
                else -> {
                    if (state == "paused") Button(enabled = !busy, onClick = { onStart(false) }, modifier = Modifier.fillMaxWidth(), colors = androidx.compose.material3.ButtonDefaults.buttonColors(containerColor = Color(0xFF06241A), contentColor = Green)) { Text("▶ Start Rick again") }
                    else OutlinedButton(enabled = !busy, onClick = { sheet = "pause" }, modifier = Modifier.fillMaxWidth()) { Text("⏸ Pause Rick (finishes the running job)") }
                    Button(enabled = !busy, onClick = { sheet = "stop" }, modifier = Modifier.fillMaxWidth(), colors = androidx.compose.material3.ButtonDefaults.buttonColors(containerColor = RedBg, contentColor = RedText)) { Text("⏹ STOP EVERYTHING") }
                }
            }
        }
        update?.let { offer ->
            val code = offer.optInt("versionCode", 0)
            if (code > 0) {
                Text("Rick build $code is ready. Tap Install update to download it and open the Android installer.", color = Accent)
                Button(onClick = { onInstall(code, offer) }, modifier = Modifier.fillMaxWidth()) { Text("Install update") }
            }
        }
        Text("Build ${BuildConfig.VERSION_NAME}", color = DimText)
        Button(enabled = !busy, onClick = onRefresh, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "Loading" else "Refresh") }
        OutlinedButton(onClick = onReport, modifier = Modifier.fillMaxWidth()) { Text("Report a problem") }
    }
    if (sheet == "pause") {
        androidx.compose.material3.ModalBottomSheet(onDismissRequest = { sheet = "" }, containerColor = Color(0xFF0B1A24)) {
            PauseSheetContent(busy = busy, onCancel = { sheet = "" }, onConfirm = { onPause { sheet = "" } })
        }
    }
    if (sheet == "stop") {
        androidx.compose.material3.ModalBottomSheet(onDismissRequest = { sheet = "" }, containerColor = Color(0xFF0B1A24)) {
            StopSheetContent(busy = busy, onCancel = { sheet = "" }, onConfirm = { onStop({ sheet = "" }, { localNote = it }) })
        }
    }
}

@Composable
internal fun PauseSheetContent(busy: Boolean, onCancel: () -> Unit, onConfirm: () -> Unit) {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Pause Rick?", style = MaterialTheme.typography.titleMedium, color = Ink)
        Text("Rick finishes the job that is running, then starts nothing new until you press Start. Nothing is lost.", color = DimText)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(onClick = onCancel, modifier = Modifier.weight(1f)) { Text("Cancel") }
            Button(enabled = !busy, onClick = onConfirm, modifier = Modifier.weight(1f)) { Text("Pause Rick") }
        }
    }
}

@Composable
internal fun StopSheetContent(busy: Boolean, onCancel: () -> Unit, onConfirm: () -> Unit) {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Stop everything now?", style = MaterialTheme.typography.titleMedium, color = Ink)
        Text("This ends right now:", color = DimText)
        Text("• every worker that is running (their unfinished work is kept as a draft)\n• new launches, posting and publishing\n• all spending", color = DimText)
        Text("Rick keeps listening and lands nothing new. Nothing is deleted. It stays stopped until you press Start again.", color = Ink)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(onClick = onCancel, modifier = Modifier.weight(1f)) { Text("Cancel") }
            Button(enabled = !busy, onClick = onConfirm, modifier = Modifier.weight(1f), colors = androidx.compose.material3.ButtonDefaults.buttonColors(containerColor = RedBg, contentColor = RedText)) { Text("Stop everything") }
        }
        Text("🔒 Asks for your fingerprint, face or screen lock. Backup if the app is down: send \"Rick stop\" in the Rick app chat, or press Stop in the Command Center on the PC.", color = DimText, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun ApprovalsScreen(api: RickApi, guard: Guard, resumeTick: Int) {
    var cards by remember { mutableStateOf(listOf<JSONObject>()) }
    var note by remember { mutableStateOf("Loading.") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    suspend fun refresh() {
        busy = true
        val loaded = guard.attempt("refresh Approvals", { note = it }) { jsonList(api.approvals().optJSONArray("approvals")) }
        if (loaded != null) {
            cards = loaded
            note = if (loaded.isEmpty()) "Nothing is waiting for you." else ""
        }
        busy = false
    }
    LaunchedEffect(resumeTick) { refresh() }
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Approvals", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text("Each card is one pull request. Approve records your decision and Rick merges only that one.", color = Ink)
        Button(enabled = !busy, onClick = { scope.launch { refresh() } }, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "Loading" else "Refresh") }
        if (note.isNotEmpty()) Text(note, color = if (cards.isEmpty() && note != "Loading." && note != "Nothing is waiting for you.") Warn else Ink)
        // The same gate must never appear twice: a repeated key would crash the list.
        val unique = cards.distinctBy { it.optString("gateId") }.filter { it.optString("gateId").isNotEmpty() }
        LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            items(unique, key = { it.optString("gateId") }) { card ->
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(card.optString("title", "Approval"), color = Ink, style = MaterialTheme.typography.titleLarge)
                    val pr = card.optInt("prNumber", 0)
                    val task = card.optString("taskName", "")
                    if (pr > 0 || task.isNotEmpty()) {
                        Text(
                            listOfNotNull(if (pr > 0) "PR $pr" else null, task.takeIf { it.isNotEmpty() }).joinToString(" · "),
                            color = Ink,
                            style = MaterialTheme.typography.titleMedium,
                        )
                    }
                    Text(card.optString("body"), color = Ink)
                    for (line in safeStatusLines(card)) Text(line, color = Ink)
                    if (card.optBoolean("canDecide")) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            for ((label, decision) in listOf("Approve" to "APPROVE", "Deny" to "DENY")) {
                                Button(enabled = !busy, onClick = {
                                    scope.launch {
                                        busy = true
                                        val status = guard.attempt("$label ${card.optString("gateId")}", { note = it }) {
                                            api.decide(card.optString("gateId"), decision).optString("status", "done")
                                        }
                                        busy = false
                                        if (status != null) {
                                            note = "$label recorded ($status)."
                                            refresh()
                                        }
                                    }
                                }) { Text(label) }
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Matches the web's own `[[file:id|name]]` token, appended to a message's text for each attached file. */
private val FILE_TOKEN_RE = Regex("""\[\[file:([A-Za-z0-9_]+)\|([^\[\]|\n]{1,120})]]""")

/** The message's own text with every file token removed, plus the (id, name) pairs those tokens named. */
private fun parseAttachments(text: String): Pair<String, List<Pair<String, String>>> {
    val atts = mutableListOf<Pair<String, String>>()
    val stripped = FILE_TOKEN_RE.replace(text) { m -> atts.add(m.groupValues[1] to m.groupValues[2]); "" }
    return stripped.trim() to atts
}

/** The name Android itself has for a picked file, falling back to the end of its path. */
private fun displayNameOf(context: Context, uri: Uri): String {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
        val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        if (idx >= 0 && c.moveToFirst()) c.getString(idx)?.let { if (it.isNotBlank()) return it }
    }
    return uri.lastPathSegment ?: "file"
}

@Composable
internal fun ChatScreen(api: ChatSource, guard: Guard) {
    var messages by remember { mutableStateOf(listOf<JSONObject>()) }
    var loaded by remember { mutableStateOf(false) }
    var draft by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var attachments by remember { mutableStateOf(listOf<JSONObject>()) }
    var uploading by remember { mutableIntStateOf(0) }
    var showThreads by remember { mutableStateOf(false) }
    var threads by remember { mutableStateOf(listOf<JSONObject>()) }
    var viewingThread by remember { mutableStateOf<JSONObject?>(null) }
    var viewingMessages by remember { mutableStateOf(listOf<JSONObject>()) }
    var deleteTarget by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val context = LocalContext.current

    suspend fun refresh() {
        val loadedMessages = guard.attempt("load Chat", { note = it }) { jsonList(api.chat().optJSONArray("messages")) }
        if (loadedMessages != null) {
            messages = loadedMessages
            loaded = true
        }
    }
    suspend fun loadThreads() {
        val loadedThreads = guard.attempt("load Chats", { note = it }) { jsonList(api.chatThreads().optJSONArray("threads")) }
        if (loadedThreads != null) threads = loadedThreads
    }
    suspend fun openThread(threadId: String) {
        val opened = guard.attempt("open a chat", { note = it }) { api.chatThread(threadId) }
        if (opened != null) {
            viewingThread = opened.optJSONObject("thread")
            viewingMessages = jsonList(opened.optJSONArray("messages"))
        }
    }
    suspend fun deleteThread(threadId: String) {
        val ok = guard.attempt("delete a chat", { note = it }) { api.deleteChatThread(threadId); true }
        deleteTarget = null
        if (ok == true) {
            viewingThread = null
            loadThreads()
        }
    }
    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        scope.launch {
            uris.forEach { uri ->
                uploading += 1
                val name = displayNameOf(context, uri)
                val bytes = try { context.contentResolver.openInputStream(uri)?.use { it.readBytes() } } catch (_: Exception) { null }
                if (bytes == null) {
                    note = "$name could not be read."
                } else {
                    val uploaded = guard.attempt("attach a file", { note = it }) { api.uploadChatFile(name, bytes) }
                    val file = uploaded?.optJSONObject("file")
                    if (file != null) attachments = attachments + file
                }
                uploading -= 1
            }
        }
    }
    LaunchedEffect(Unit) { refresh() }
    LaunchedEffect(messages.size) { if (messages.isNotEmpty()) listState.scrollToItem(messages.size - 1) }

    deleteTarget?.let { threadId ->
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            title = { Text("Delete this chat?") },
            text = { Text("It stays in Trash for 30 days, then it is removed for good.") },
            confirmButton = { Button(onClick = { scope.launch { deleteThread(threadId) } }) { Text("Delete") } },
            dismissButton = { OutlinedButton(onClick = { deleteTarget = null }) { Text("Cancel") } },
        )
    }

    val viewing = viewingThread
    when {
        viewing != null -> Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            TextButton(onClick = { viewingThread = null }) { Text("‹ Chats") }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(viewing.optString("title", "Untitled chat"), style = MaterialTheme.typography.headlineMedium, color = Ink)
                if (!viewing.optBoolean("writable", false)) {
                    TextButton(onClick = { deleteTarget = viewing.optString("threadId") }) { Text("Delete") }
                }
            }
            if (note.isNotEmpty()) Text(note, color = Warn)
            LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(viewingMessages, key = { it.optString("messageId", it.toString()) }) { message -> ChatBubble(message) }
            }
        }
        showThreads -> Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            TextButton(onClick = { showThreads = false }) { Text("‹ Chat") }
            Text("Chats", style = MaterialTheme.typography.headlineMedium, color = Ink)
            if (note.isNotEmpty()) Text(note, color = Warn)
            LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(threads, key = { it.optString("threadId") }) { t ->
                    Box(Modifier.clickable(onClickLabel = t.optString("title")) { scope.launch { openThread(t.optString("threadId")) } }) {
                        HomeCard(if (t.optBoolean("writable", false)) "Open" else "Finished") {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(t.optString("title", "Untitled chat"), color = Ink, style = MaterialTheme.typography.titleSmall)
                                if (!t.optBoolean("writable", false)) {
                                    TextButton(onClick = { deleteTarget = t.optString("threadId") }) { Text("Delete") }
                                }
                            }
                        }
                    }
                }
            }
        }
        else -> Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Chat with Rick", style = MaterialTheme.typography.headlineMedium, color = Ink)
                Row {
                    TextButton(onClick = { scope.launch { loadThreads(); showThreads = true } }) { Text("Chats") }
                    TextButton(enabled = !busy, onClick = {
                        scope.launch {
                            busy = true
                            val started = guard.attempt("start a new chat", { note = it }) { api.newChat(); true }
                            if (started == true) { draft = ""; attachments = emptyList(); refresh() }
                            busy = false
                        }
                    }) { Text("New Chat") }
                }
            }
            if (note.isNotEmpty()) Text(note, color = Warn)
            // One bordered panel holds the conversation and the composer -- not two separate boxes.
            Card(
                modifier = Modifier.fillMaxWidth().weight(1f),
                colors = CardDefaults.cardColors(containerColor = CardBg),
                border = androidx.compose.foundation.BorderStroke(1.dp, CardLine),
                shape = androidx.compose.foundation.shape.RoundedCornerShape(12.dp),
            ) {
                Column(Modifier.fillMaxSize()) {
                    when {
                        !loaded -> LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
                            item { Text("Loading.", color = DimText, modifier = Modifier.padding(16.dp)) }
                        }
                        messages.isEmpty() -> LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
                            item {
                                Text("Ask Rick. Chat does not spend money or merge anything.", color = DimText, modifier = Modifier.padding(16.dp))
                            }
                        }
                        else -> LazyColumn(
                            state = listState,
                            modifier = Modifier.weight(1f).fillMaxWidth().padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            items(messages, key = { it.optString("messageId", it.toString()) }) { message -> ChatBubble(message) }
                        }
                    }
                    HorizontalDivider(color = CardLine)
                    if (attachments.isNotEmpty() || uploading > 0) {
                        Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            attachments.forEach { f ->
                                val name = f.optString("name", "file")
                                Box(Modifier.clickable { attachments = attachments.filterNot { it === f } }) {
                                    Text("📎 $name ✕", color = Cyan, style = MaterialTheme.typography.labelSmall)
                                }
                            }
                            if (uploading > 0) Text("Uploading…", color = DimText, style = MaterialTheme.typography.labelSmall)
                        }
                    }
                    Row(
                        Modifier.fillMaxWidth().padding(10.dp),
                        verticalAlignment = Alignment.Bottom,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedButton(onClick = { filePicker.launch("*/*") }) { Text("📎") }
                        OutlinedTextField(draft, { draft = it }, modifier = Modifier.weight(1f), placeholder = { Text("Message Rick") })
                        Button(enabled = !busy && uploading == 0 && (draft.isNotBlank() || attachments.isNotEmpty()), onClick = {
                            val tokens = attachments.map { "[[file:${it.optString("id")}|${it.optString("name")}]]" }
                            val message = if (tokens.isEmpty()) draft else (draft.trim().let { if (it.isNotEmpty()) "$it\n" else "" }) + tokens.joinToString("\n")
                            draft = ""
                            attachments = emptyList()
                            scope.launch {
                                busy = true
                                val sent = guard.attempt("send a chat message", { note = it }) {
                                    api.sendChat(message)
                                    true
                                }
                                if (sent == true) refresh() else draft = message
                                busy = false
                            }
                        }) { Text(if (busy) "..." else "Send") }
                    }
                }
            }
        }
    }
}

/** One message: "You" bubbles lean right in the accent tint, "Rick" bubbles lean left. Attached files show as plain chips, never the raw [[file:..]] token. */
@Composable
private fun ChatBubble(message: JSONObject) {
    val fromYou = message.optString("role") == "you"
    val (bodyText, attachments) = remember(message) { parseAttachments(message.optString("text", "")) }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (fromYou) Arrangement.End else Arrangement.Start) {
        Box(
            Modifier
                .widthIn(max = 320.dp)
                .background(if (fromYou) Color(0xFF123447) else Color(0xFF0E1A22), androidx.compose.foundation.shape.RoundedCornerShape(12.dp))
                .padding(10.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(if (fromYou) "You" else "Rick", color = if (fromYou) Cyan else Accent, style = MaterialTheme.typography.labelSmall)
                if (bodyText.isNotEmpty()) Text(bodyText, color = Ink)
                attachments.forEach { (_, name) -> Text("📎 $name", color = DimText, style = MaterialTheme.typography.bodySmall) }
            }
        }
    }
}

/**
 * Open jobs, newest first; tap one for its name, status and note log. A job started itself here when a chat
 * message like "build me a ..." triggered the Chat → Jobs auto-lane (see ChatScreen / RickApi.sendChat).
 */
/** Plain words for a job note's raw role; Michael never sees "build-request" or "build-result". */
private fun plainNoteRole(role: String): String = when (role) {
    "build-request" -> "You asked for this"
    "build-result" -> "Rick's result"
    else -> "Note"
}

/** Downloads one attached file to a cache folder the app's FileProvider can share, then opens the share sheet. */
private fun shareDownloadedFile(context: Context, api: JobsSource, fileId: String, name: String) {
    val dir = java.io.File(context.cacheDir, "downloads").apply { mkdirs() }
    val dest = java.io.File(dir, name.ifBlank { fileId })
    api.downloadFile(fileId, dest)
    val uri = FileProvider.getUriForFile(context, "com.michaelhall.rick.files", dest)
    val mime = if (name.endsWith(".zip", ignoreCase = true)) "application/zip" else "*/*"
    val share = Intent(Intent.ACTION_SEND)
        .setType(mime)
        .putExtra(Intent.EXTRA_STREAM, uri)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    context.startActivity(Intent.createChooser(share, "Save \"$name\"").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

@Composable
internal fun JobsScreen(api: JobsSource, guard: Guard, resumeTick: Int) {
    var jobs by remember { mutableStateOf(listOf<JSONObject>()) }
    var selected by remember { mutableStateOf<JSONObject?>(null) }
    var notes by remember { mutableStateOf(listOf<JSONObject>()) }
    var note by remember { mutableStateOf("Loading.") }
    var busy by remember { mutableStateOf(false) }
    var confirmArchive by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    suspend fun loadJobs() {
        val loadedJobs = guard.attempt("load Jobs", { note = it }) { jsonList(api.jobs().optJSONArray("jobs")) }
        if (loadedJobs != null) {
            jobs = loadedJobs
            note = if (loadedJobs.isEmpty()) "No open jobs." else ""
        }
    }
    suspend fun openJob(jobId: String) {
        val detail = guard.attempt("open a Job", { note = it }) { api.job(jobId) }
        if (detail != null) {
            selected = detail.optJSONObject("job")
            notes = jsonList(detail.optJSONArray("notes"))
        }
    }
    suspend fun archive(jobId: String) {
        val ok = guard.attempt("archive a Job", { note = it }) { api.archiveJob(jobId); true }
        confirmArchive = false
        if (ok == true) {
            selected = null
            notes = emptyList()
            loadJobs()
        }
    }
    LaunchedEffect(resumeTick) { loadJobs() }

    val job = selected
    if (confirmArchive && job != null) {
        AlertDialog(
            onDismissRequest = { confirmArchive = false },
            title = { Text("Archive this job?") },
            text = { Text("It moves off your open Jobs list. The code and notes stay, just not here.") },
            confirmButton = { Button(onClick = { scope.launch { archive(job.optString("jobId")) } }) { Text("Archive") } },
            dismissButton = { OutlinedButton(onClick = { confirmArchive = false }) { Text("Cancel") } },
        )
    }

    if (job == null) {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Jobs", style = MaterialTheme.typography.headlineMedium, color = Ink)
            Button(enabled = !busy, onClick = { scope.launch { busy = true; loadJobs(); busy = false } }, modifier = Modifier.fillMaxWidth()) {
                Text(if (busy) "Loading" else "Refresh")
            }
            if (note.isNotEmpty()) Text(note, color = if (jobs.isEmpty() && note != "No open jobs.") Warn else DimText)
            jobs.forEach { j ->
                Box(Modifier.clickable(onClickLabel = j.optString("name")) { scope.launch { busy = true; openJob(j.optString("jobId")); busy = false } }) {
                    HomeCard(j.optString("doneLabel", "Status unknown")) {
                        Text(j.optString("name", "Job"), color = Ink, style = MaterialTheme.typography.titleSmall)
                    }
                }
            }
        }
    } else {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            TextButton(onClick = { selected = null; notes = emptyList() }) { Text("‹ Jobs") }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(job.optString("name", "Job"), style = MaterialTheme.typography.headlineMedium, color = Ink)
                Text(job.optString("doneLabel", "Status unknown"), color = DimText)
            }
            if (job.optString("status") == "OPEN") {
                OutlinedButton(onClick = { confirmArchive = true }) { Text("Archive") }
            }
            if (note.isNotEmpty()) Text(note, color = Warn)
            if (notes.isEmpty()) Text("No notes yet.", color = DimText)
            notes.forEach { n ->
                val (bodyText, attachments) = remember(n) { parseAttachments(n.optString("content", "")) }
                HomeCard(plainNoteRole(n.optString("role", "note"))) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (bodyText.isNotEmpty()) Text(bodyText, color = Ink)
                        attachments.forEach { (id, name) ->
                            Box(Modifier.clickable(onClickLabel = "Download $name") {
                                scope.launch { guard.attempt("download a file", { note = it }) { shareDownloadedFile(context, api, id, name) } }
                            }) {
                                Text("📦 $name — Download ⬇", color = Cyan, style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AlertsScreen(api: RickApi, activity: MainActivity, guard: Guard, resumeTick: Int) {
    var lines by remember { mutableStateOf("Loading.") }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var reporting by remember { mutableStateOf(false) }
    var tick by remember { mutableIntStateOf(0) }
    val scope = rememberCoroutineScope()
    suspend fun load() {
        val text = guard.attempt("load Alerts", { lines = it }) {
            jsonList(api.alerts("app", AppHealth.notificationsAllowed(activity)).optJSONArray("alerts")).joinToString("\n\n") {
                "${it.optString("title")}\n${it.optString("body")}"
            }
        }
        if (text != null) lines = text.ifBlank { "Nothing waiting." }
        tick += 1
    }
    LaunchedEffect(resumeTick) { load() }
    // These are read fresh each time the screen redraws (tick), so they update after coming back from Android settings.
    val allowed = tick >= 0 && AppHealth.notificationsAllowed(activity)
    val channelOn = tick >= 0 && AppHealth.alertChannelOn(activity)
    val battery = tick >= 0 && AppHealth.batteryUnrestricted(activity)
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Alerts", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text(lines, color = Ink)
        Button(enabled = !busy, onClick = { scope.launch { busy = true; load(); busy = false } }, modifier = Modifier.fillMaxWidth()) { Text("Refresh") }
        Text("Notification checkup", style = MaterialTheme.typography.titleLarge, color = Ink)
        CheckRow("Notifications allowed", allowed, "Allow") {
            activity.askForNotificationsIfNeeded()
            activity.openNotificationSettings()
        }
        CheckRow("Rick alerts channel on", channelOn, "Fix") { activity.openNotificationSettings() }
        CheckRow("Battery: not restricted", battery, "Fix") { activity.requestUnrestrictedBattery() }
        Text(AppHealth.watcherLine(activity), color = Ink)
        if (message.isNotEmpty()) Text(message, color = Accent)
        Button(enabled = !busy, onClick = {
            scope.launch {
                busy = true
                message = "Sending a test."
                val queued = guard.attempt("send a test notification", { message = it }) { api.testNotification(); true }
                if (queued == true) {
                    val result = withContext(Dispatchers.IO) { AlertPoller.pollOnce(activity, "test") }
                    message = when {
                        !result.ok -> "The test was sent, but the phone could not check: ${result.message}"
                        !AppHealth.notificationsAllowed(activity) -> "The test reached the phone, but Android is blocking Rick's notifications. Tap Allow above."
                        result.posted > 0 -> "Test sent. Look for \"Rick test notification\" in your notifications now. If you do not see it, check the Rick alerts channel above."
                        else -> "The test was sent, but no new notification was posted. Tap Check now and try again."
                    }
                    load()
                }
                busy = false
            }
        }, modifier = Modifier.fillMaxWidth()) { Text("Send test notification") }
        OutlinedButton(enabled = !busy, onClick = {
            scope.launch {
                busy = true
                val result = withContext(Dispatchers.IO) { AlertPoller.pollOnce(activity, "app") }
                message = if (result.ok) "Checked just now. ${result.message}." else result.message
                activity.startWatcher(checkNow = true)
                load()
                busy = false
            }
        }, modifier = Modifier.fillMaxWidth()) { Text("Check now") }
        OutlinedButton(onClick = { reporting = true }, modifier = Modifier.fillMaxWidth()) { Text("Report a problem") }
    }
    if (reporting) ReportDialog(api, activity, guard, onClose = { reporting = false }, onResult = { message = it })
}

@Composable
private fun CheckRow(label: String, ok: Boolean, fixLabel: String, onFix: () -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text("${if (ok) "OK" else "NOT OK"}: $label", color = if (ok) Ink else Warn, modifier = Modifier.weight(1f))
        if (!ok) TextButton(onClick = onFix) { Text(fixLabel) }
    }
}

/** "Report a problem": a short note plus what Rick knows (screen, recent handled problems, notification checkup). */
@Composable
private fun ReportDialog(api: RickApi, activity: MainActivity, guard: Guard, onClose: () -> Unit, onResult: (String) -> Unit) {
    var note by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = { if (!busy) onClose() },
        title = { Text("Report a problem") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Say what went wrong. Rick adds the screen, recent errors and notification settings. No password or token is sent.")
                OutlinedTextField(note, { note = it }, label = { Text("What happened?") }, modifier = Modifier.fillMaxWidth())
            }
        },
        confirmButton = {
            Button(enabled = !busy, onClick = {
                busy = true
                scope.launch {
                    val sent = guard.attempt("send a problem report", onResult) {
                        api.uploadCrash(CrashReporter.build(activity, "problem", null, null, note).toString())
                        true
                    }
                    busy = false
                    if (sent == true) {
                        onResult("Thanks. The report is on the PC (Command Center, Health).")
                        onClose()
                    }
                }
            }) { Text(if (busy) "Sending" else "Send") }
        },
        dismissButton = { TextButton(enabled = !busy, onClick = onClose) { Text("Cancel") } },
    )
}

private fun safeStatusLines(card: JSONObject): List<String> = try {
    approvalStatusLines(card)
} catch (_: Throwable) {
    emptyList()
}

private fun jsonList(array: JSONArray?): List<JSONObject> {
    if (array == null) return emptyList()
    return (0 until array.length()).mapNotNull { array.optJSONObject(it) }
}
