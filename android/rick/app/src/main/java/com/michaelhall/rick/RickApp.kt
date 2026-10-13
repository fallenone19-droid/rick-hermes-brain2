package com.michaelhall.rick

import android.app.Activity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

private val Paper = Color(0xFF1C1915)
private val Ink = Color(0xFFF4F1EA)
private val Accent = Color(0xFFE7B008)

@Composable
fun RickApp(activity: Activity) {
    val store = remember { SessionStore(activity) }
    var token by remember { mutableStateOf(store.token()) }
    val requested = (activity as MainActivity).screenRequest
    var screen by remember { mutableStateOf(requested.value) }
    LaunchedEffect(requested.value) { screen = requested.value }
    MaterialTheme(colorScheme = darkColorScheme(background = Paper, surface = Paper, primary = Accent, onPrimary = Paper, onBackground = Ink)) {
        if (token == null) {
            LoginScreen { password ->
                val next = RickApi(null).login(password)
                store.save(next)
                token = next
            }
            return@MaterialTheme
        }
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
                    "Home" -> HomeScreen(api, activity as MainActivity)
                    "Approvals" -> ApprovalsScreen(api)
                    "Stop" -> KillScreen(api)
                    "Chat" -> ChatScreen(api)
                    else -> AlertsScreen(api)
                }
            }
        }
    }
}

@Composable
private fun LoginScreen(onLogin: suspend (String) -> Unit) {
    var password by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text("Rick", style = MaterialTheme.typography.headlineLarge, color = Ink)
        Text("Sign in with the Command Center password. This phone stays signed in for 14 days.", color = Ink)
        OutlinedTextField(password, { password = it }, label = { Text("Password") }, modifier = Modifier.fillMaxWidth())
        if (error.isNotEmpty()) Text(error, color = Color(0xFFFFB4A8))
        Button(onClick = {
            scope.launch {
                try {
                    withContext(Dispatchers.IO) { onLogin(password) }
                } catch (thrown: Exception) {
                    error = thrown.message ?: "That did not work."
                }
            }
        }, modifier = Modifier.fillMaxWidth()) { Text("Sign in") }
    }
}

@Composable
private fun HomeScreen(api: RickApi, activity: MainActivity) {
    var body by remember { mutableStateOf("Loading.") }
    var update by remember { mutableStateOf<JSONObject?>(null) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        val loaded = withContext(Dispatchers.IO) {
            val home = api.home()
            val newer = api.update(BuildConfig.VERSION_CODE)
            loadedUpdate(newer) to listOf(
                home.getString("worker"),
                home.getString("nextTask"),
                home.getString("lastLand"),
                home.getString("invariant"),
            ).joinToString("\n\n")
        }
        update = loaded.first
        body = loaded.second
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Home", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text(body, color = Ink)
        update?.let { offer ->
            val code = offer.getInt("versionCode")
            Text(
                "Rick build $code is ready. Tap Install update to download it and open the Android installer.",
                color = Accent,
            )
            Button(onClick = {
                activity.offerUpdate(
                    code,
                    offer.getString("sha256"),
                    offer.getString("path"),
                )
            }, modifier = Modifier.fillMaxWidth()) { Text("Install update") }
        }
        Button(onClick = {
            scope.launch {
                val text = withContext(Dispatchers.IO) {
                    val home = api.home()
                    val newer = api.update(BuildConfig.VERSION_CODE)
                    if (newer.optBoolean("updateAvailable")) update = newer
                    listOf(home.getString("worker"), home.getString("nextTask"), home.getString("lastLand"), home.getString("invariant")).joinToString("\n\n")
                }
                body = text
            }
        }, modifier = Modifier.fillMaxWidth()) { Text("Refresh") }
    }
}

@Composable
private fun ApprovalsScreen(api: RickApi) {
    var cards by remember { mutableStateOf(listOf<JSONObject>()) }
    var note by remember { mutableStateOf("Loading.") }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        cards = withContext(Dispatchers.IO) { jsonList(api.approvals().getJSONArray("approvals")) }
        note = if (cards.isEmpty()) "No gates yet." else ""
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Approvals", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text("Each card is one pull request. Approve records your decision and Rick merges only that one.", color = Ink)
        Text(note, color = Ink)
        LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            items(cards, key = { it.getString("gateId") }) { card ->
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(card.getString("title"), color = Ink, style = MaterialTheme.typography.titleLarge)
                    val pr = card.optInt("prNumber", 0)
                    val task = card.optString("taskName", "")
                    if (pr > 0 || task.isNotEmpty()) {
                        Text(
                            listOfNotNull(if (pr > 0) "PR $pr" else null, task.takeIf { it.isNotEmpty() }).joinToString(" · "),
                            color = Ink,
                            style = MaterialTheme.typography.titleMedium,
                        )
                    }
                    Text(card.getString("body"), color = Ink)
                    for (line in approvalStatusLines(card)) {
                        Text(line, color = Ink)
                    }
                    if (card.optBoolean("canDecide")) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = {
                                scope.launch {
                                    note = withContext(Dispatchers.IO) {
                                        api.decide(card.getString("gateId"), "APPROVE").optString("status")
                                    }
                                }
                            }) { Text("Approve") }
                            Button(onClick = {
                                scope.launch {
                                    note = withContext(Dispatchers.IO) {
                                        api.decide(card.getString("gateId"), "DENY").optString("status")
                                    }
                                }
                            }) { Text("Deny") }
                        }
                    }
                }
            }
        }
        Button(onClick = {
            scope.launch {
                cards = withContext(Dispatchers.IO) { jsonList(api.approvals().getJSONArray("approvals")) }
                note = if (cards.isEmpty()) "No gates yet." else ""
            }
        }, modifier = Modifier.fillMaxWidth()) { Text("Refresh") }
    }
}

@Composable
private fun KillScreen(api: RickApi) {
    var label by remember { mutableStateOf("Loading.") }
    val scope = rememberCoroutineScope()
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text("Stop", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text(label, color = Ink, style = MaterialTheme.typography.headlineSmall)
        Button(onClick = {
            scope.launch { label = withContext(Dispatchers.IO) { api.setStopped(true).getString("label") } }
        }, modifier = Modifier.fillMaxWidth()) { Text("Stop") }
        Button(onClick = {
            scope.launch { label = withContext(Dispatchers.IO) { api.setStopped(false).getString("label") } }
        }, modifier = Modifier.fillMaxWidth()) { Text("Resume") }
        Button(onClick = {
            scope.launch { label = withContext(Dispatchers.IO) { api.killSwitch().getString("label") } }
        }, modifier = Modifier.fillMaxWidth()) { Text("Refresh") }
    }
}

@Composable
private fun ChatScreen(api: RickApi) {
    var draft by remember { mutableStateOf("") }
    var transcript by remember { mutableStateOf("Ask Rick. Chat does not spend money or merge anything.") }
    val scope = rememberCoroutineScope()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Chat", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text(transcript, color = Ink)
        OutlinedTextField(draft, { draft = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Message") })
        Button(onClick = {
            val message = draft
            scope.launch {
                transcript = withContext(Dispatchers.IO) {
                    api.sendChat(message)
                    jsonList(api.chat().getJSONArray("messages")).joinToString("\n\n") {
                        "${it.getString("role")}: ${it.getString("text")}"
                    }
                }
                draft = ""
            }
        }, modifier = Modifier.fillMaxWidth()) { Text("Send") }
    }
}

@Composable
private fun AlertsScreen(api: RickApi) {
    var lines by remember { mutableStateOf("Loading.") }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        lines = withContext(Dispatchers.IO) { alertLines(api) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Alerts", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text("These stay in the Rick app.", color = Ink)
        Text(lines, color = Ink)
        Button(onClick = {
            scope.launch { lines = withContext(Dispatchers.IO) { alertLines(api) } }
        }, modifier = Modifier.fillMaxWidth()) { Text("Refresh") }
    }
}

private fun alertLines(api: RickApi): String {
    return try {
        jsonList(api.alerts().getJSONArray("alerts")).joinToString("\n\n") {
            "${it.getString("title")}\n${it.optString("body")}"
        }
    } catch (thrown: Exception) {
        thrown.message ?: "Rick could not load alerts."
    }
}

private fun loadedUpdate(newer: JSONObject): JSONObject? =
    if (newer.optBoolean("updateAvailable")) newer else null

private fun jsonList(array: JSONArray): List<JSONObject> =
    (0 until array.length()).map { array.getJSONObject(it) }
