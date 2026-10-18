package com.michaelhall.rick

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

private val Paper = Color(0xFF1C1915)
private val Ink = Color(0xFFF4F1EA)
private val Accent = Color(0xFFE7B008)
private val Warn = Color(0xFFFFB4A8)

/**
 * Runs one network action off the main thread. It can never crash the app: a failure becomes a plain sentence
 * (shown through onMessage), a note for "Report a problem", and, if the sign-in expired, a trip back to sign-in.
 */
private class Guard(val context: Context, val onSignedOut: () -> Unit) {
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
    MaterialTheme(colorScheme = darkColorScheme(background = Paper, surface = Paper, primary = Accent, onPrimary = Paper, onBackground = Ink)) {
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
                    bottomBar = {
                        NavigationBar(containerColor = Color(0xFF2A241C)) {
                            listOf("Home", "Approvals", "Stop", "Chat", "Alerts").forEach { name ->
                                NavigationBarItem(
                                    selected = screen == name,
                                    onClick = { screen = name },
                                    icon = {},
                                    label = { Text(name) },
                                )
                            }
                        }
                    },
                ) { padding ->
                    Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
                        when (screen) {
                            "Home" -> HomeScreen(api, activity, guard, resumeTick)
                            "Approvals" -> ApprovalsScreen(api, guard, resumeTick)
                            "Stop" -> KillScreen(api, guard, resumeTick)
                            "Chat" -> ChatScreen(api, guard)
                            else -> AlertsScreen(api, activity, guard, resumeTick)
                        }
                    }
                }
            }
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

@Composable
private fun HomeScreen(api: RickApi, activity: MainActivity, guard: Guard, resumeTick: Int) {
    var body by remember { mutableStateOf("Loading.") }
    var update by remember { mutableStateOf<JSONObject?>(null) }
    var note by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var reporting by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    suspend fun load() {
        busy = true
        val loaded = guard.attempt("load Home", { note = it; body = "" }) {
            val home = api.home()
            val newer = api.update(BuildConfig.VERSION_CODE)
            val text = listOf("worker", "nextTask", "lastLand", "invariant", "spend").map { home.optString(it, "") }.filter { it.isNotBlank() }.joinToString("\n\n")
            (if (newer.optBoolean("updateAvailable")) newer else null) to text
        }
        if (loaded != null) {
            update = loaded.first
            body = loaded.second.ifBlank { "Rick has not reported yet." }
            note = ""
        }
        busy = false
    }
    LaunchedEffect(resumeTick) { load() }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Home", style = MaterialTheme.typography.headlineMedium, color = Ink)
        if (note.isNotEmpty()) Text(note, color = Warn)
        Text(body, color = Ink)
        Text("Build ${BuildConfig.VERSION_NAME}", color = Ink)
        update?.let { offer ->
            val code = offer.optInt("versionCode", 0)
            if (code > 0) {
                Text("Rick build $code is ready. Tap Install update to download it and open the Android installer.", color = Accent)
                Button(onClick = {
                    CrashReporter.action = "tap Install update"
                    activity.offerUpdate(code, offer.optString("sha256"), offer.optString("path")) { note = it }
                }, modifier = Modifier.fillMaxWidth()) { Text("Install update") }
            }
        }
        Button(enabled = !busy, onClick = { scope.launch { load() } }, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "Loading" else "Refresh") }
        OutlinedButton(onClick = { reporting = true }, modifier = Modifier.fillMaxWidth()) { Text("Report a problem") }
    }
    if (reporting) ReportDialog(api, activity, guard, onClose = { reporting = false }, onResult = { note = it })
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

@Composable
private fun KillScreen(api: RickApi, guard: Guard, resumeTick: Int) {
    var label by remember { mutableStateOf("Loading.") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    fun run(what: String, block: () -> JSONObject) {
        scope.launch {
            busy = true
            val result = guard.attempt(what, { label = it }) { block().optString("label", "Rick did not say.") }
            if (result != null) label = result
            busy = false
        }
    }
    LaunchedEffect(resumeTick) {
        val result = guard.attempt("load Stop", { label = it }) { api.killSwitch().optString("label", "Rick did not say.") }
        if (result != null) label = result
    }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text("Stop", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text(label, color = Ink, style = MaterialTheme.typography.headlineSmall)
        Button(enabled = !busy, onClick = { run("tap Stop") { api.setStopped(true) } }, modifier = Modifier.fillMaxWidth()) { Text("Stop") }
        Button(enabled = !busy, onClick = { run("tap Resume") { api.setStopped(false) } }, modifier = Modifier.fillMaxWidth()) { Text("Resume") }
        Button(enabled = !busy, onClick = { run("refresh Stop") { api.killSwitch() } }, modifier = Modifier.fillMaxWidth()) { Text("Refresh") }
    }
}

@Composable
private fun ChatScreen(api: RickApi, guard: Guard) {
    var draft by remember { mutableStateOf("") }
    var transcript by remember { mutableStateOf("Ask Rick. Chat does not spend money or merge anything.") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Chat", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text(transcript, color = Ink)
        OutlinedTextField(draft, { draft = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Message") })
        Button(enabled = !busy && draft.isNotBlank(), onClick = {
            val message = draft
            scope.launch {
                busy = true
                val text = guard.attempt("send a chat message", { transcript = it }) {
                    api.sendChat(message)
                    jsonList(api.chat().optJSONArray("messages")).joinToString("\n\n") { "${it.optString("role")}: ${it.optString("text")}" }
                }
                if (text != null) {
                    transcript = text.ifBlank { "Rick got that." }
                    draft = ""
                }
                busy = false
            }
        }, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "Sending" else "Send") }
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
            jsonList(api.alerts("list", AppHealth.notificationsAllowed(activity)).optJSONArray("alerts")).joinToString("\n\n") {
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
