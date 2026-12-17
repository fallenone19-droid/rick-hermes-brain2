package com.michaelhall.rick

import android.graphics.Bitmap
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * Real renders of the Budget screen with the view the PC's own code builds (src/test/resources/budget-view.json, made by control-center/lib/budget-view.js from the readings
 * on Michael's approved screens), and checks of what the buttons do. Pictures go to RICK_SCREENSHOT_DIR (or build/screenshots).
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-xxhdpi")
class BudgetScreenshots {
    @get:Rule val compose = createAndroidComposeRule<androidx.activity.ComponentActivity>()

    private val dir = File(System.getenv("RICK_SCREENSHOT_DIR") ?: "build/screenshots").also { it.mkdirs() }
    private val view: JSONObject = JSONObject(javaClass.getResource("/budget-view.json")!!.readText())

    private fun shoot(name: String) {
        compose.waitForIdle()
        val v = compose.activity.window.decorView
        val w = v.width.takeIf { it > 0 } ?: 1170
        val h = v.height.takeIf { it > 0 } ?: 2532
        v.measure(android.view.View.MeasureSpec.makeMeasureSpec(w, android.view.View.MeasureSpec.EXACTLY), android.view.View.MeasureSpec.makeMeasureSpec(h, android.view.View.MeasureSpec.EXACTLY))
        v.layout(0, 0, w, h)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        v.draw(android.graphics.Canvas(bmp))
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    /** The whole screen as the app draws it: the content inside the app's own scaffold, with the bottom tabs and the same padding. */
    private fun show(v: JSONObject? = view, note: String = "", sheet: String = "", onSave: (String, Map<String, String>, (Boolean) -> Unit) -> Unit = { _, _, _ -> }) {
        compose.setContent {
            RickTheme {
                androidx.compose.material3.Scaffold(containerColor = Color(0xFF04080C), bottomBar = { RickBottomBar(selected = "Home", onSelect = {}) }) { padding ->
                    Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) { BudgetContent(view = v, note = note, busy = false, onSave = onSave, initialSheet = sheet) }
                }
            }
        }
    }

    private fun services(): List<JSONObject> = (0 until view.getJSONArray("services").length()).map { view.getJSONArray("services").getJSONObject(it) }

    @Test fun budget() {
        show()
        compose.onNodeWithTextExact("BUDGET")
        compose.onNodeWithTextExact("1 service out")
        compose.onNodeWithTextExact("last reading · Oct 18, 5:35 PM")
        compose.onNodeWithTextExact("100% used")
        compose.onNodeWithTextExact("Alerts") // the app's bottom tabs are on screen
        shoot("4-budget")
    }

    @Test fun budgetShowsEveryServiceAndOnlyDisplays() {
        show()
        for (title in listOf("Cursor Pro+", "Claude Max 5x", "Ollama Cloud", "OpenAI prepaid balance", "Cursor on-demand", "Research spend this week")) compose.onNodeWithTextExact(title)
        compose.onNodeWithTextExact("PLANS (FLAT MONTHLY)")
        compose.onNodeWithTextExact("PAY AS YOU GO")
        compose.onNodeWithTextExact("Display only: Rick does not stop or limit anything because of these numbers.")
        // The only things on the screen that can be tapped are "Update reading" buttons and the five bottom tabs: no cap, no limit, no switch.
        val tappable = compose.onAllNodes(androidx.compose.ui.test.hasClickAction()).fetchSemanticsNodes().flatMap { n ->
            n.config.getOrNull(androidx.compose.ui.semantics.SemanticsProperties.Text)?.map { it.text } ?: emptyList()
        }.toSet()
        assertEquals(setOf("Update reading", "Home", "Approvals", "Chat", "Jobs", "Alerts"), tappable)
    }

    /** A stand-in for the PC: fails the first `failures` loads with a 404, then answers with the real budget view; records every save, and can refuse them. */
    private class FakePc(val view: JSONObject, var failures: Int, var refuseSaves: Boolean = false) : BudgetSource {
        var loads = 0
        val saves = mutableListOf<Pair<String, Map<String, String>>>()
        override fun budget(): JSONObject { loads += 1; if (failures > 0) { failures -= 1; throw ApiException(404, "") }; return view }
        override fun saveBudgetReading(service: String, values: Map<String, String>): JSONObject { if (refuseSaves) throw ApiException(400, "This week needs a number from 0 to 100."); saves += service to values; return view }
    }

    private fun showScreen(pc: BudgetSource) {
        compose.setContent { RickTheme { androidx.compose.material3.Scaffold(containerColor = Color(0xFF04080C), bottomBar = { RickBottomBar(selected = "Home", onSelect = {}) }) { pad -> Column(Modifier.fillMaxSize().padding(pad).padding(16.dp)) { BudgetScreen(pc, Guard(compose.activity) {}, 0) } } } }
        compose.waitUntil(5_000) { compose.onAllNodesWithTextExact("Cursor Pro+").fetchSemanticsNodes().isNotEmpty() }
    }

    @Test fun savingThroughTheRealScreenCallsThePcOnceWithWhatWasTyped() {
        val pc = FakePc(view, failures = 0)
        showScreen(pc)
        compose.onAllNodesWithTextExact("Update reading")[1].performClick()
        compose.waitForIdle()
        compose.onNodeWithText("This week (%)", substring = true).performTextClearance()
        compose.onNodeWithText("This week (%)", substring = true).performTextInput("58")
        compose.onNodeWithTextExact("Save reading").performClick()
        compose.waitUntil(5_000) { pc.saves.isNotEmpty() }
        assertEquals("the typed box and the box left at its current number are both sent", listOf("claude" to mapOf("week_pct" to "58", "fable_pct" to "18")), pc.saves)
    }

    @Test fun aRefusedSaveIsExplainedInsideTheSheetAndTheSheetStaysOpen() {
        val pc = FakePc(view, failures = 0, refuseSaves = true)
        showScreen(pc)
        compose.onAllNodesWithTextExact("Update reading")[1].performClick()
        compose.waitForIdle()
        compose.onNodeWithText("This week (%)", substring = true).performTextClearance()
        compose.onNodeWithText("This week (%)", substring = true).performTextInput("500")
        compose.onNodeWithTextExact("Save reading").performClick()
        compose.waitUntil(5_000) { compose.onAllNodesWithTextExact(BUDGET_SAVE_FAILED).fetchSemanticsNodes().isNotEmpty() }
        assertTrue("the sheet is still open", compose.onAllNodesWithTextExact("Update Claude Max 5x").fetchSemanticsNodes().isNotEmpty())
        assertTrue("nothing was saved", pc.saves.isEmpty())
    }

    @Test fun errorStateIsOnePlainLineWithARefreshButtonThatTriesAgain() {
        // The PC cannot answer (for example it has no budget route yet): the REAL Budget screen is driven with a PC that fails once.
        val pc = FakePc(view, failures = 1)
        compose.setContent { RickTheme { androidx.compose.material3.Scaffold(containerColor = Color(0xFF04080C), bottomBar = { RickBottomBar(selected = "Home", onSelect = {}) }) { pad -> Column(Modifier.fillMaxSize().padding(pad).padding(16.dp)) { BudgetScreen(pc, Guard(compose.activity) {}, 0) } } } }
        compose.waitUntil(5_000) { compose.onAllNodesWithTextExact(BUDGET_LOAD_FAILED).fetchSemanticsNodes().isNotEmpty() }
        assertTrue("no HTTP code is shown to Michael", compose.onAllNodesWithText("404", substring = true).fetchSemanticsNodes().isEmpty())
        assertTrue("no Update reading button on an empty screen", compose.onAllNodesWithTextExact("Update reading").fetchSemanticsNodes().isEmpty())
        shoot("4c-budget-error")
        compose.onNodeWithTextExact("Refresh").performClick()
        compose.waitUntil(5_000) { compose.onAllNodesWithTextExact("Cursor Pro+").fetchSemanticsNodes().isNotEmpty() }
        assertEquals("one failed load and one that worked", 2, pc.loads)
        assertTrue("the error line is gone once it loaded", compose.onAllNodesWithTextExact(BUDGET_LOAD_FAILED).fetchSemanticsNodes().isEmpty())
    }

    @Test fun emptyState() {
        // A PC with no readings yet: every card says so and offers Update reading; nothing is out.
        val all = view.getJSONArray("services")
        val bare = org.json.JSONArray((0 until all.length()).map { JSONObject(all.getJSONObject(it).toString()).put("reading", JSONObject.NULL).put("level", "unknown") })
        val empty = JSONObject(view.toString()).put("services", bare).put("pill", "")
        show(v = empty)
        assertEquals(6, compose.onAllNodesWithTextExact("no reading yet").fetchSemanticsNodes().size)
        assertTrue(compose.onAllNodesWithTextExact("1 service out").fetchSemanticsNodes().isEmpty())
        shoot("4d-budget-empty")
    }

    @Test fun theSheetStartsWithTheCurrentNumbersAndTheyParseFromEveryKindOfRow() {
        val byId = services().associateBy { it.optString("id") }
        assertEquals(mapOf("week_pct" to "53", "fable_pct" to "18"), currentValues(byId.getValue("claude")))
        assertEquals(mapOf("cursor_models_pct" to "1", "other_models_pct" to "100"), currentValues(byId.getValue("cursor")))
        assertEquals(mapOf("balance_usd" to "20.40"), currentValues(byId.getValue("openai")))
        assertEquals(mapOf("used_usd" to "0.07"), currentValues(byId.getValue("cursor_ondemand")))
        assertEquals("no reading: the box starts empty", emptyMap<String, String>(), currentValues(JSONObject(byId.getValue("ollama").toString()).put("rows", org.json.JSONArray(listOf(JSONObject().put("label", "x").put("text", "no reading"))))))
        show(sheet = "claude")
        compose.onNodeWithText("53", substring = false).assertExists("This week starts at the current 53")
        compose.onNodeWithText("18", substring = false).assertExists("Fable starts at the current 18")
    }

    @Test fun updateSheet() {
        val claude = services().first { it.optString("id") == "claude" }
        compose.setContent { RickTheme { SheetOverPage(page = { androidx.compose.material3.Scaffold(containerColor = Color(0xFF04080C), bottomBar = { RickBottomBar(selected = "Home", onSelect = {}) }) { pad -> Column(Modifier.padding(pad).padding(16.dp)) { BudgetContent(view = view, note = "", busy = false, onSave = { _, _, _ -> }) } } }, sheet = { UpdateReadingSheet(claude, busy = false, onCancel = {}, onSave = {}) }) } }
        compose.onNodeWithTextExact("Update Claude Max 5x")
        compose.onNodeWithTextExact("Type what the Claude app shows now.")
        compose.onNodeWithTextExact("Save reading")
        shoot("5-update-reading")
    }

    @Test fun everyBarHasAReadableDescription() {
        show()
        val described = compose.onAllNodes(androidx.compose.ui.test.SemanticsMatcher("has a content description") { it.config.contains(androidx.compose.ui.semantics.SemanticsProperties.ContentDescription) }).fetchSemanticsNodes()
            .flatMap { it.config[androidx.compose.ui.semantics.SemanticsProperties.ContentDescription] }
        assertTrue(described.any { it == "Cursor Pro+, Other Models: 100% used" })
        assertTrue(described.any { it == "Claude Max 5x, This week: 53%" })
    }

    @Test fun budgetScrolledToPayAsYouGo() {
        // The same view, only its pay-as-you-go cards: what the screen shows after scrolling down.
        val payg = org.json.JSONArray(services().filter { it.optString("group") == "payg" })
        show(v = JSONObject(view.toString()).put("services", payg))
        compose.onNodeWithTextExact("Cursor on-demand")
        compose.onNodeWithTextExact("Research spend this week")
        shoot("4b-budget-scrolled")
    }

    @Test fun typingAndSavingSendsExactlyWhatWasTypedForThatService() {
        var calls = 0
        var service = ""
        var values: Map<String, String> = emptyMap()
        show(onSave = { s, v, done -> calls += 1; service = s; values = v; done(true) })
        // the first "Update reading" button belongs to the first plan (Cursor Pro+)
        compose.onAllNodesWithTextExact("Update reading")[0].performClick()
        compose.waitForIdle()
        compose.onNodeWithTextExact("Update Cursor Pro+")
        assertEquals("nothing is saved by opening the sheet", 0, calls)
        compose.onNodeWithTextExact("Save reading").assertIsEnabled() // the boxes start with the current numbers, as in screen 5
        compose.onNodeWithText("Other Models (%)", substring = true).performTextClearance()
        compose.onNodeWithText("Other Models (%)", substring = true).performTextInput("5")
        compose.onNodeWithTextExact("Save reading").performClick()
        compose.waitForIdle()
        assertEquals(1, calls)
        assertEquals("cursor", service)
        assertEquals("every box as shown is sent: the typed one and the one kept at its current number", mapOf("cursor_models_pct" to "1", "other_models_pct" to "5"), values)
    }

    @Test fun savingFromTheSecondPlanNamesThatPlan() {
        var service = ""
        var values: Map<String, String> = emptyMap()
        show(onSave = { s, v, done -> service = s; values = v; done(true) })
        compose.onAllNodesWithTextExact("Update reading")[1].performClick()
        compose.waitForIdle()
        compose.onNodeWithText("This week (%)", substring = true).performTextClearance()
        compose.onNodeWithText("This week (%)", substring = true).performTextInput("58")
        compose.onNodeWithText("Fable (%)", substring = true).performTextClearance()
        compose.onNodeWithText("Fable (%)", substring = true).performTextInput("21")
        compose.onNodeWithTextExact("Save reading").performClick()
        compose.waitForIdle()
        assertEquals("claude", service)
        assertEquals(mapOf("week_pct" to "58", "fable_pct" to "21"), values)
    }
}
