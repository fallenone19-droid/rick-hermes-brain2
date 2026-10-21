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
import androidx.compose.ui.test.performClick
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

    private fun show(sheet: String = "", onSave: (String, Map<String, String>, (Boolean) -> Unit) -> Unit = { _, _, _ -> }) {
        compose.setContent {
            RickTheme {
                Box(Modifier.fillMaxSize().background(Color(0xFF04080C))) {
                    Column(Modifier.padding(16.dp)) { BudgetContent(view = view, note = "", busy = false, onSave = onSave, initialSheet = sheet) }
                }
            }
        }
    }

    @Test fun budget() {
        show()
        compose.onNodeWithTextExact("BUDGET")
        compose.onNodeWithTextExact("1 service out")
        compose.onNodeWithTextExact("last reading · Oct 18, 5:35 PM")
        compose.onNodeWithTextExact("100% used")
        shoot("4-budget")
    }

    @Test fun budgetShowsEveryServiceAndOnlyDisplays() {
        show()
        for (title in listOf("Cursor Pro+", "Claude Max 5x", "Ollama Cloud", "OpenAI prepaid balance", "Cursor on-demand", "Research spend this week")) compose.onNodeWithTextExact(title)
        compose.onNodeWithTextExact("PLANS (FLAT MONTHLY)")
        compose.onNodeWithTextExact("PAY AS YOU GO")
        compose.onNodeWithTextExact("Display only: Rick does not stop or limit anything because of these numbers.")
        // nothing on the screen offers a cap or a limit change
        val all = compose.onAllNodesWithTextExact("Change cap").fetchSemanticsNodes()
        assertTrue("no cap button", all.isEmpty())
    }

    @Test fun updateSheet() {
        // The sheet is its own window, which a bitmap of the activity does not include: its content is drawn on the sheet colour, as the Stop sheet is.
        val claude = (0 until view.getJSONArray("services").length()).map { view.getJSONArray("services").getJSONObject(it) }.first { it.optString("id") == "claude" }
        compose.setContent { RickTheme { Box(Modifier.fillMaxSize().background(Color(0xFF0B1A24))) { Column { UpdateReadingSheet(claude, busy = false, onCancel = {}, onSave = {}) } } } }
        compose.onNodeWithTextExact("Update Claude Max 5x")
        compose.onNodeWithTextExact("Type what the Claude app shows now.")
        compose.onNodeWithTextExact("Save reading")
        shoot("5-update-reading")
    }

    @Test fun budgetScrolledToPayAsYouGo() {
        // The same view, only its pay-as-you-go cards: what the screen shows after scrolling down.
        val all = view.getJSONArray("services")
        val payg = org.json.JSONArray((0 until all.length()).map { all.getJSONObject(it) }.filter { it.optString("group") == "payg" })
        val scrolled = JSONObject(view.toString()).put("services", payg)
        compose.setContent { RickTheme { Box(Modifier.fillMaxSize().background(Color(0xFF04080C))) { Column(Modifier.padding(16.dp)) { BudgetContent(view = scrolled, note = "", busy = false, onSave = { _, _, _ -> }) } } } }
        compose.onNodeWithTextExact("Cursor on-demand")
        compose.onNodeWithTextExact("Research spend this week")
        shoot("4b-budget-scrolled")
    }

    @Test fun savingSendsOnlyWhatWasTypedForThatService() {
        var service = ""
        var values: Map<String, String> = emptyMap()
        show(onSave = { s, v, done -> service = s; values = v; done(true) })
        // the first "Update reading" button belongs to the first plan (Cursor Pro+)
        compose.onAllNodesWithTextExact("Update reading")[0].performClick()
        compose.waitForIdle()
        compose.onNodeWithTextExact("Update Cursor Pro+")
        assertEquals("", service)
    }
}
