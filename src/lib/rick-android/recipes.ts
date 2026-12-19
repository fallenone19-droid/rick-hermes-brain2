/**
 * Ready-made parts for Android apps (Michael, 2026-12-19: "he needs to know how to do those features").
 * Each recipe is a small, compile-checked Kotlin file (android.test.ts builds every one of them offline) that the model USES
 * instead of writing its own: charts, bottom tabs, reminders (alarm + notification + permission), pickers, swipe to delete,
 * calendar grid, onboarding pager, search, settings rows, share/CSV, saved settings. They use only the starter's libraries.
 * Which ones a project gets is decided from the request plus the person's answers (pickRecipes). Written as strings so they ship in the bundle.
 */
export type Recipe = {
  name: string;
  /** Matches the request text (and the answers) when the app needs this part. */
  when: RegExp;
  /** One line per public function: what the model is told about it. */
  usage: string[];
  files: Record<string, string>;
  /** Added to AndroidManifest.xml: permission lines (before <application>) and child elements (inside it). */
  manifest?: { permissions?: string[]; application?: string[] };
};

export const PARTS_DIR = "app/src/main/kotlin/com/rickapp/app/parts";
const P = "package com.rickapp.app.parts\n\n";

export const ANDROID_RECIPES: Recipe[] = [
  {
    name: "tabs",
    when: /\b(tabs?|bottom\s+(nav|navigation|bar|menu)|navigation\s+bar)\b/i,
    usage: ["AppBottomTabs(tabs: List<TabItem>, selected: Int, onSelect: (Int) -> Unit) with TabItem(label, icon): bottom tab bar; pass it as AppScaffold(bottomBar = { AppBottomTabs(...) }) and switch screens with a `when (selected)`"],
    files: {
      "BottomTabs.kt":
        P +
        `import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.vector.ImageVector

data class TabItem(val label: String, val icon: ImageVector)

@Composable
fun AppBottomTabs(tabs: List<TabItem>, selected: Int, onSelect: (Int) -> Unit) {
    NavigationBar {
        tabs.forEachIndexed { index, tab ->
            NavigationBarItem(
                selected = index == selected,
                onClick = { onSelect(index) },
                icon = { Icon(tab.icon, contentDescription = tab.label) },
                label = { Text(tab.label) },
            )
        }
    }
}
`,
    },
  },
  {
    name: "charts",
    when: /\b(charts?|graphs?|plots?|trends?|statistics|stats|analytics|over\s+time|progress\s+bars?)\b/i,
    usage: [
      "BarChart(values: List<Float>, labels: List<String>): bar chart with a label under each bar, drawn in the theme colors",
      "LineChart(values: List<Float>): line chart of values left to right",
      "ProgressRing(progress: Float /* 0..1 */, label: String): circular progress with the label in the middle",
    ],
    files: {
      "Charts.kt":
        P +
        `import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

@Composable
fun BarChart(values: List<Float>, labels: List<String>, modifier: Modifier = Modifier) {
    val bar = MaterialTheme.colorScheme.primary
    val track = MaterialTheme.colorScheme.surfaceVariant
    val top = (values.maxOrNull() ?: 1f).coerceAtLeast(1f)
    Column(modifier.fillMaxWidth()) {
        Canvas(Modifier.fillMaxWidth().height(140.dp)) {
            val slot = size.width / values.size.coerceAtLeast(1)
            val barWidth = slot * 0.55f
            values.forEachIndexed { i, v ->
                val x = i * slot + (slot - barWidth) / 2
                val h = size.height * (v / top).coerceIn(0f, 1f)
                drawRoundRect(track, topLeft = Offset(x, 0f), size = Size(barWidth, size.height), cornerRadius = CornerRadius(10f, 10f))
                drawRoundRect(bar, topLeft = Offset(x, size.height - h), size = Size(barWidth, h), cornerRadius = CornerRadius(10f, 10f))
            }
        }
        Row(Modifier.fillMaxWidth()) {
            labels.forEach { label ->
                Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
            }
        }
    }
}

@Composable
fun LineChart(values: List<Float>, modifier: Modifier = Modifier) {
    val line = MaterialTheme.colorScheme.primary
    val top = (values.maxOrNull() ?: 1f).coerceAtLeast(1f)
    Canvas(modifier.fillMaxWidth().height(140.dp)) {
        if (values.size < 2) return@Canvas
        val step = size.width / (values.size - 1)
        val path = Path()
        values.forEachIndexed { i, v ->
            val x = i * step
            val y = size.height * (1f - (v / top).coerceIn(0f, 1f))
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        drawPath(path, line, style = Stroke(width = 6f, cap = StrokeCap.Round))
    }
}

@Composable
fun ProgressRing(progress: Float, label: String, modifier: Modifier = Modifier, diameter: Dp = 96.dp) {
    val ring = MaterialTheme.colorScheme.primary
    val track = MaterialTheme.colorScheme.surfaceVariant
    Box(modifier.size(diameter), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val stroke = Stroke(width = 14f, cap = StrokeCap.Round)
            val inset = 7f
            val arcSize = Size(size.width - 2 * inset, size.height - 2 * inset)
            drawArc(track, 0f, 360f, false, topLeft = Offset(inset, inset), size = arcSize, style = stroke)
            drawArc(ring, -90f, 360f * progress.coerceIn(0f, 1f), false, topLeft = Offset(inset, inset), size = arcSize, style = stroke)
        }
        Text(label, style = MaterialTheme.typography.titleMedium)
    }
}
`,
    },
  },
  {
    name: "calendar",
    when: /\b(calendar|heat\s*map|month\s+view|streaks?|history|days?\s+in\s+a\s+row)\b/i,
    usage: ["MonthGrid(year: Int, month: Int /* 1..12 */, marked: Set<Int> /* days of the month to highlight */, onDay: (Int) -> Unit): month calendar with the marked days filled in"],
    files: {
      "MonthGrid.kt":
        P +
        `import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import java.time.LocalDate

@Composable
fun MonthGrid(year: Int, month: Int, marked: Set<Int>, modifier: Modifier = Modifier, onDay: (Int) -> Unit = {}) {
    val first = LocalDate.of(year, month, 1)
    val days = first.lengthOfMonth()
    val offset = first.dayOfWeek.value % 7
    val rows = (offset + days + 6) / 7
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.fillMaxWidth()) {
            listOf("S", "M", "T", "W", "T", "F", "S").forEach { d ->
                Text(d, Modifier.weight(1f), textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        for (r in 0 until rows) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for (c in 0 until 7) {
                    val day = r * 7 + c - offset + 1
                    Box(Modifier.weight(1f).aspectRatio(1f), contentAlignment = Alignment.Center) {
                        if (day in 1..days) {
                            val on = day in marked
                            Box(
                                Modifier.fillMaxSize().clip(CircleShape)
                                    .background(if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
                                    .clickable { onDay(day) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(day.toString(), style = MaterialTheme.typography.bodyMedium, color = if (on) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
        }
    }
}
`,
    },
  },
  {
    name: "reminders",
    when: /\b(remind(er)?s?|notifications?|notify|alerts?|alarms?)\b/i,
    usage: [
      "Reminders.scheduleDaily(context, id: Int, title: String, text: String, hour: Int, minute: Int): a notification every day at that time (24 h clock), works when the app is closed; the same id replaces the old one",
      "Reminders.cancel(context, id: Int)",
      "rememberNotificationPermissionRequest(): () -> Unit : call the returned function (for example when the person turns reminders on) to ask for the notification permission; the permissions and receivers (including one that restores reminders after the phone restarts) are ALREADY in AndroidManifest.xml, do not add them again and do not write your own receiver",
    ],
    manifest: {
      permissions: ['<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />', '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />'],
      application: [
        '<receiver android:name="com.rickapp.app.parts.ReminderReceiver" android:exported="false" />',
        '<receiver android:name="com.rickapp.app.parts.BootReceiver" android:exported="true"><intent-filter><action android:name="android.intent.action.BOOT_COMPLETED" /></intent-filter></receiver>',
      ],
    },
    files: {
      "Reminders.kt":
        P +
        `import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.util.Calendar

private const val CHANNEL_ID = "reminders"

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Reminders.show(context, intent.getIntExtra("id", 0), intent.getStringExtra("title") ?: "Reminder", intent.getStringExtra("text") ?: "")
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) Reminders.restoreAll(context)
    }
}

object Reminders {
    private fun prefs(context: Context) = context.getSharedPreferences("rick_reminders", Context.MODE_PRIVATE)

    /** Puts every saved reminder back (an alarm does not survive a restart). Called by BootReceiver. */
    fun restoreAll(context: Context) {
        val p = prefs(context)
        for (id in p.getStringSet("ids", emptySet()).orEmpty()) {
            val n = id.toIntOrNull() ?: continue
            scheduleDaily(context, n, p.getString("title" + id, "Reminder") ?: "Reminder", p.getString("text" + id, "") ?: "", p.getInt("hour" + id, 9), p.getInt("minute" + id, 0))
        }
    }

    fun show(context: Context, id: Int, title: String, text: String) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Reminders", NotificationManager.IMPORTANCE_DEFAULT))
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
        val tap = PendingIntent.getActivity(context, id, open, PendingIntent.FLAG_IMMUTABLE)
        val note = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .build()
        val allowed = Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (allowed) manager.notify(id, note)
    }

    fun scheduleDaily(context: Context, id: Int, title: String, text: String, hour: Int, minute: Int) {
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, ReminderReceiver::class.java).putExtra("id", id).putExtra("title", title).putExtra("text", text)
        val pending = PendingIntent.getBroadcast(context, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val at = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR, 1)
        }
        alarms.setInexactRepeating(AlarmManager.RTC_WAKEUP, at.timeInMillis, AlarmManager.INTERVAL_DAY, pending)
        val p = prefs(context)
        p.edit()
            .putStringSet("ids", p.getStringSet("ids", emptySet()).orEmpty() + id.toString())
            .putString("title" + id, title).putString("text" + id, text).putInt("hour" + id, hour).putInt("minute" + id, minute)
            .apply()
    }

    fun cancel(context: Context, id: Int) {
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, ReminderReceiver::class.java)
        alarms.cancel(PendingIntent.getBroadcast(context, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
        val p = prefs(context)
        p.edit().putStringSet("ids", p.getStringSet("ids", emptySet()).orEmpty() - id.toString()).apply()
    }
}

@Composable
fun rememberNotificationPermissionRequest(): () -> Unit {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    return {
        val missing = Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (missing) launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}
`,
    },
  },
  {
    name: "swipe",
    when: /\b(swipe|swiping|swipes|delete)\b/i,
    usage: ["SwipeToDelete(onDelete: () -> Unit) { content }: wrap a list row so swiping it left shows a red delete background and calls onDelete"],
    files: {
      "SwipeToDelete.kt":
        P +
        `import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SwipeToDelete(onDelete: () -> Unit, content: @Composable () -> Unit) {
    val state = rememberSwipeToDismissBoxState(
        confirmValueChange = { value ->
            if (value == SwipeToDismissBoxValue.EndToStart) {
                onDelete()
                true
            } else {
                false
            }
        },
    )
    SwipeToDismissBox(
        state = state,
        enableDismissFromStartToEnd = false,
        backgroundContent = {
            Box(
                Modifier.fillMaxSize().background(MaterialTheme.colorScheme.error, MaterialTheme.shapes.medium).padding(end = 20.dp),
                contentAlignment = Alignment.CenterEnd,
            ) {
                Icon(Icons.Filled.Delete, contentDescription = "Delete", tint = MaterialTheme.colorScheme.onError)
            }
        },
        content = { content() },
    )
}
`,
    },
  },
  {
    name: "pickers",
    when: /\b(dates?|times?|due|deadlines?|schedule[ds]?|birthday|appointments?|pick(er)?)\b/i,
    usage: [
      "DatePickerButton(label: String, epochDay: Long?, onPicked: (Long) -> Unit): a button that opens a date picker; epochDay is java.time.LocalDate.toEpochDay()",
      "TimePickerButton(label: String, hour: Int?, minute: Int?, onPicked: (Int, Int) -> Unit): a button that opens a time picker (24 h values)",
    ],
    files: {
      "Pickers.kt":
        P +
        `import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import java.time.LocalDate

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DatePickerButton(label: String, epochDay: Long?, onPicked: (Long) -> Unit) {
    var open by remember { mutableStateOf(false) }
    OutlinedButton(onClick = { open = true }) { Text(if (epochDay == null) label else LocalDate.ofEpochDay(epochDay).toString()) }
    if (open) {
        val state = rememberDatePickerState()
        DatePickerDialog(
            onDismissRequest = { open = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { onPicked(it / 86_400_000L) }
                    open = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { open = false }) { Text("Cancel") } },
        ) { DatePicker(state = state) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TimePickerButton(label: String, hour: Int?, minute: Int?, onPicked: (Int, Int) -> Unit) {
    var open by remember { mutableStateOf(false) }
    OutlinedButton(onClick = { open = true }) { Text(if (hour == null || minute == null) label else "%02d:%02d".format(hour, minute)) }
    if (open) {
        val state = rememberTimePickerState(initialHour = hour ?: 9, initialMinute = minute ?: 0, is24Hour = false)
        AlertDialog(
            onDismissRequest = { open = false },
            confirmButton = {
                TextButton(onClick = {
                    onPicked(state.hour, state.minute)
                    open = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { open = false }) { Text("Cancel") } },
            text = { TimePicker(state = state) },
        )
    }
}
`,
    },
  },
  {
    name: "share",
    when: /\b(share|sharing|export|csv|send\s+to)\b/i,
    usage: ["shareText(context, text: String, title: String = \"Share\"): opens the phone's share sheet", "toCsv(header: List<String>, rows: List<List<String>>): String : CSV text with quoting (plain Kotlin, unit-testable)"],
    files: {
      "Share.kt":
        P +
        `import android.content.Context
import android.content.Intent

fun shareText(context: Context, text: String, title: String = "Share") {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    context.startActivity(Intent.createChooser(send, title).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

fun toCsv(header: List<String>, rows: List<List<String>>): String {
    fun cell(s: String): String = if (s.any { it == ',' || it == '"' || it == '\\n' }) "\\"" + s.replace("\\"", "\\"\\"") + "\\"" else s
    return (listOf(header) + rows).joinToString("\\n") { r -> r.joinToString(",") { cell(it) } }
}
`,
    },
  },
  {
    name: "onboarding",
    when: /\b(onboarding|welcome\s+(screen|pages?)|intro(duction)?\s+(screen|pages?)|tutorial|walkthrough)\b/i,
    usage: ["OnboardingPager(pages: List<Pair<String, String>> /* title to text */, onDone: () -> Unit): swipeable intro pages with dots and a Next / Get started button"],
    files: {
      "Onboarding.kt":
        P +
        `import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

@Composable
fun OnboardingPager(pages: List<Pair<String, String>>, onDone: () -> Unit) {
    val state = rememberPagerState(pageCount = { pages.size })
    val scope = rememberCoroutineScope()
    val last = state.currentPage == pages.size - 1
    Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        HorizontalPager(state = state, modifier = Modifier.weight(1f)) { index ->
            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                Text(pages[index].first, style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center)
                Text(pages[index].second, Modifier.padding(top = 12.dp), style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
            }
        }
        Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            pages.indices.forEach { i ->
                Box(Modifier.size(10.dp).background(if (i == state.currentPage) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant, CircleShape))
            }
        }
        Button(
            onClick = { if (last) onDone() else scope.launch { state.animateScrollToPage(state.currentPage + 1) } },
            modifier = Modifier.fillMaxWidth(),
        ) { Text(if (last) "Get started" else "Next") }
    }
}
`,
    },
  },
  {
    name: "search",
    when: /\b(search|filter|find\s+items?|look\s*up)\b/i,
    usage: ["SearchField(query: String, onChange: (String) -> Unit, hint: String = \"Search\"): a rounded search box with a search icon and a clear button"],
    files: {
      "SearchField.kt":
        P +
        `import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

@Composable
fun SearchField(query: String, onChange: (String) -> Unit, hint: String = "Search") {
    OutlinedTextField(
        value = query,
        onValueChange = onChange,
        modifier = Modifier.fillMaxWidth(),
        singleLine = true,
        shape = MaterialTheme.shapes.large,
        placeholder = { Text(hint) },
        leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
        trailingIcon = {
            if (query.isNotEmpty()) IconButton(onClick = { onChange("") }) { Icon(Icons.Filled.Clear, contentDescription = "Clear") }
        },
    )
}
`,
    },
  },
  {
    name: "settings",
    when: /\b(settings?|preferences?|dark\s+mode|theme\s+(toggle|switch)|options\s+screen)\b/i,
    usage: ["SettingSwitchRow(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit): a settings row with a switch", "PrefsStore(context, name = \"app\") with getString/putString, getInt/putInt, getBoolean/putBoolean: small saved settings that survive closing the app"],
    files: {
      "Settings.kt":
        P +
        `import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
fun SettingSwitchRow(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

class PrefsStore(context: Context, name: String = "app") {
    private val prefs = context.getSharedPreferences(name, Context.MODE_PRIVATE)
    fun getString(key: String, default: String = ""): String = prefs.getString(key, default) ?: default
    fun putString(key: String, value: String) { prefs.edit().putString(key, value).apply() }
    fun getInt(key: String, default: Int = 0): Int = prefs.getInt(key, default)
    fun putInt(key: String, value: Int) { prefs.edit().putInt(key, value).apply() }
    fun getBoolean(key: String, default: Boolean = false): Boolean = prefs.getBoolean(key, default)
    fun putBoolean(key: String, value: Boolean) { prefs.edit().putBoolean(key, value).apply() }
}
`,
    },
  },
];

const NEGATION = /\b(no|not|without|don'?t|do\s+not|dont|skip|never|nothing|remove|drop|cut|leave\s+out|instead\s+of)\b/i;

/** True when at least one mention of the part is NOT turned down ("no reminders", "remove the chart", "skip tabs"): looks only at the same clause. */
function wanted(re: RegExp, text: string): boolean {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  for (const m of text.matchAll(g)) {
    const clause = text.slice(Math.max(0, m.index - 40), m.index).split(/[.,;!?\n]|\bbut\b|\band\b/i).pop() ?? "";
    if (!NEGATION.test(clause)) return true;
  }
  return false;
}

/** The recipes an app needs, from the person's own words (their request and answers, NOT Rick's questions). A part they turned down is left out. At most 8. */
export function pickRecipes(text: string): Recipe[] {
  return ANDROID_RECIPES.filter((r) => wanted(r.when, text)).slice(0, 8);
}

/** The sentence block added to every build instruction when parts were put in the project. Empty when none. */
export function partsNote(recipes: Recipe[]): string {
  if (!recipes.length) return "";
  const lines = recipes.flatMap((r) => r.usage.map((u) => `- ${u}`));
  return (
    `\n\nREADY-MADE PARTS are already in this project (written and compile-checked, in ${PARTS_DIR}/, package com.rickapp.app.parts). USE them instead of writing your own versions, import what you need (import com.rickapp.app.parts.*) and do not edit those files:\n` +
    lines.join("\n")
  );
}
