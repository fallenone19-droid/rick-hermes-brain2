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
    var screen by remember { mutableStateOf("Home") }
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
        try {
            val loaded = withContext(Dispatchers.IO) { loadHome(api) }
            update = loaded.first
            body = loaded.second
        } catch (_: Exception) {
            body = "Couldn't load — Retry"
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Home", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text(body, color = Ink)
        update?.let { offer ->
            Button(onClick = {
                activity.offerUpdate(
                    offer.getInt("versionCode"),
                    offer.getString("sha256"),
                    offer.getString("path"),
                )
            }, modifier = Modifier.fillMaxWidth()) { Text("Install update") }
        }
        Button(onClick = {
            scope.launch {
                try {
                    val loaded = withContext(Dispatchers.IO) { loadHome(api) }
                    update = loaded.first
                    body = loaded.second
                } catch (_: Exception) {
                    body = "Couldn't load — Retry"
                }
            }
        }, modifier = Modifier.fillMaxWidth()) { Text("Refresh") }
    }
}

@Composable
private fun ApprovalsScreen(api: RickApi) {
    var cards by remember { mutableStateOf(listOf<JSONObject>()) }
    var note by remember { mutableStateOf("Loading.") }
    val scope = rememberCoroutineScope()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Approvals", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text("Each card is one pull request. Approve records your decision and Rick merges only that one.", color = Ink)
        Text(note, color = Ink)
        LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            items(cards, key = { it.optString("gateId", it.toString()) }) { card ->
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(card.optString("title", "Approval"), color = Ink, style = MaterialTheme.typography.titleLarge)
                    Text(card.optString("body", card.optString("status", "")), color = Ink)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = {
                            scope.launch {
                                note = withContext(Dispatchers.IO) {
                                    api.decide(card.optString("gateId"), "APPROVE").optString("status", "Couldn't load — Retry")
                                }
                            }
                        }) { Text("Approve") }
                        Button(onClick = {
                            scope.launch {
                                note = withContext(Dispatchers.IO) {
                                    api.decide(card.optString("gateId"), "DENY").optString("status", "Couldn't load — Retry")
                                }
                            }
                        }) { Text("Deny") }
                    }
                }
            }
        }
        Button(onClick = {
            scope.launch {
                try {
                    cards = withContext(Dispatchers.IO) { safeObjects(api.approvals().optJSONArray("approvals")) }
                    note = if (cards.isEmpty()) "Nothing is waiting." else ""
                } catch (_: Exception) {
                    note = "Couldn't load — Retry"
                }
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
            scope.launch { label = withContext(Dispatchers.IO) { runCatching { api.setStopped(true).optString("label", "Couldn't load — Retry") }.getOrDefault("Couldn't load — Retry") } }
        }, modifier = Modifier.fillMaxWidth()) { Text("Stop") }
        Button(onClick = {
            scope.launch { label = withContext(Dispatchers.IO) { runCatching { api.setStopped(false).optString("label", "Couldn't load — Retry") }.getOrDefault("Couldn't load — Retry") } }
        }, modifier = Modifier.fillMaxWidth()) { Text("Resume") }
        Button(onClick = {
            scope.launch { label = withContext(Dispatchers.IO) { runCatching { api.killSwitch().optString("label", "Couldn't load — Retry") }.getOrDefault("Couldn't load — Retry") } }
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
                    try {
                        api.sendChat(message)
                        safeObjects(api.chat().optJSONArray("messages")).joinToString("\n\n") {
                            "${it.optString("role")}: ${it.optString("text")}"
                        }
                    } catch (_: Exception) {
                        "Couldn't load — Retry"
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
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Alerts", style = MaterialTheme.typography.headlineMedium, color = Ink)
        Text(lines, color = Ink)
        Button(onClick = {
            scope.launch {
                lines = withContext(Dispatchers.IO) {
                    try {
                        safeObjects(api.alerts().optJSONArray("alerts")).joinToString("\n\n") {
                            "${it.optString("title", it.optString("status", "Alert"))}\n${it.optString("body")}"
                        }.ifBlank { "Couldn't load — Retry" }
                    } catch (_: Exception) {
                        "Couldn't load — Retry"
                    }
                }
            }
        }, modifier = Modifier.fillMaxWidth()) { Text("Refresh") }
    }
}

private fun loadHome(api: RickApi): Pair<JSONObject?, String> {
    val home = api.home()
    val newer = api.update(BuildConfig.VERSION_CODE)
    val offer = if (newer.optBoolean("updateAvailable") &&
        newer.has("versionCode") && newer.has("sha256") && newer.has("path")
    ) newer else null
    val text = listOf("worker", "nextTask", "lastLand", "invariant").joinToString("\n\n") {
        home.optString(it, "")
    }
    return offer to text.ifBlank { "Couldn't load — Retry" }
}

private fun safeObjects(array: JSONArray?): List<JSONObject> {
    if (array == null) return emptyList()
    val rows = ArrayList<JSONObject>()
    for (i in 0 until array.length()) {
        val item = array.optJSONObject(i) ?: continue
        if (!item.has("gateId") && !item.has("title") && !item.has("role") && !item.has("text")) continue
        rows.add(item)
    }
    return rows
}
