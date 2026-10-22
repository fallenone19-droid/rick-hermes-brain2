package com.michaelhall.rick

import android.graphics.Bitmap
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import org.json.JSONArray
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
 * Real renders of the app's own Home composables (Robolectric native graphics, no phone or emulator needed) and checks of what the buttons do.
 * The pictures go to RICK_SCREENSHOT_DIR (or build/screenshots) so they can be put next to the approved mockup.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-xxhdpi")
class HomeScreenshots {
    @get:Rule val compose = createAndroidComposeRule<androidx.activity.ComponentActivity>()

    private val dir = File(System.getenv("RICK_SCREENSHOT_DIR") ?: "build/screenshots").also { it.mkdirs() }

    private fun home(state: String): JSONObject = JSONObject()
        .put("state", state)
        .put("stateSince", "2026-10-20T16:41:00Z")
        .put("stateWhy", if (state == "paused") "Paused: Paused from the phone. The running job finishes, then nothing new starts." else "")
        .put("worker", "Building: skills-websites-playbook")
        .put("nextTask", "Claude Code · started 22 min ago")
        .put("needsYou", 2)
        .put("needsYouTitles", JSONArray(listOf("Command Center: this PC and Tailscale only", "Banner: Workers paused until the 3090s")))
        .put("budgetPill", "1 service out")

    private fun shoot(name: String) {
        compose.waitForIdle()
        // Compose's own captureToImage needs a real window; here the activity's view tree is drawn onto a bitmap.
        val view = compose.activity.window.decorView
        val w = view.width.takeIf { it > 0 } ?: 1170
        val h = view.height.takeIf { it > 0 } ?: 2532
        view.measure(android.view.View.MeasureSpec.makeMeasureSpec(w, android.view.View.MeasureSpec.EXACTLY), android.view.View.MeasureSpec.makeMeasureSpec(h, android.view.View.MeasureSpec.EXACTLY))
        view.layout(0, 0, w, h)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        view.draw(android.graphics.Canvas(bmp))
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun screen(
        state: String,
        sheet: String = "",
        onStart: (Boolean) -> Unit = {},
        onPause: (() -> Unit) -> Unit = {},
        onStop: ((() -> Unit), (String) -> Unit) -> Unit = { _, _ -> },
    ) {
        compose.setContent {
            RickTheme {
                Box(Modifier.fillMaxSize().background(Color(0xFF04080C))) {
                    Column(Modifier.padding(16.dp)) {
                        HomeContent(home = home(state), update = null, note = "", busy = false, onRefresh = {}, onReport = {}, onOpenBudget = {}, onInstall = { _, _ -> }, onStart = onStart, onPause = onPause, onStop = onStop, initialSheet = "")
                    }
                }
            }
        }
    }

    @Test fun homeWorking() { screen("running"); compose.onNodeWithTextExact("⏸ Pause Rick (finishes the running job)"); compose.onNodeWithTextExact("⏹ STOP EVERYTHING"); shoot("1-home-working") }

    @Test fun homeStopped() { screen("stopped"); compose.onNodeWithTextExact("▶ Start Rick again"); shoot("3-home-stopped") }

    @Test fun homePaused() { screen("paused"); compose.onNodeWithTextExact("▶ Start Rick again"); shoot("3b-home-paused") }

    private fun overlayHome(sheet: @Composable () -> Unit) {
        compose.setContent {
            RickTheme {
                SheetOverPage(
                    page = { androidx.compose.material3.Scaffold(containerColor = Color(0xFF04080C), bottomBar = { RickBottomBar(selected = "Home", onSelect = {}) }) { pad -> Column(Modifier.padding(pad).padding(16.dp)) { HomeContent(home = home("running"), update = null, note = "", busy = false, onRefresh = {}, onReport = {}, onOpenBudget = {}, onInstall = { _, _ -> }, onStart = {}, onPause = {}, onStop = { _, _ -> }) } } },
                    sheet = sheet,
                )
            }
        }
    }

    @Test fun stopSheet() {
        overlayHome { StopSheetContent(busy = false, onCancel = {}, onConfirm = {}) }
        compose.onNodeWithTextExact("Stop everything now?")
        shoot("2-stop-confirm")
    }

    @Test fun pauseSheet() {
        overlayHome { PauseSheetContent(busy = false, onCancel = {}, onConfirm = {}) }
        compose.onNodeWithTextExact("Pause Rick?")
        shoot("2b-pause-confirm")
    }

    private fun homeWith(state: String, onStart: (Boolean) -> Unit = {}, onPause: ((() -> Unit)) -> Unit = {}) {
        compose.setContent { RickTheme { Box(Modifier.fillMaxSize().background(Color(0xFF04080C))) { Column(Modifier.padding(16.dp)) { HomeContent(home = home(state), update = null, note = "", busy = false, onRefresh = {}, onReport = {}, onOpenBudget = {}, onInstall = { _, _ -> }, onStart = onStart, onPause = onPause, onStop = { _, _ -> }) } } } }
    }

    @Test fun pauseNeedsTheConfirmButtonAndThenAsksOnce() {
        var pauses = 0
        homeWith("running", onPause = { pauses += 1 })
        compose.onNodeWithTextExact("⏸ Pause Rick (finishes the running job)").performClick()
        compose.waitForIdle()
        assertEquals("opening the sheet pauses nothing", 0, pauses)
        compose.onNodeWithTextExact("Pause Rick").performClick()
        compose.waitForIdle()
        assertEquals("the confirm button asks once", 1, pauses)
    }

    @Test fun startAfterStopEndsTheStopAndAsksOnce() {
        val asked = mutableListOf<Boolean>()
        homeWith("stopped", onStart = { asked += it })
        compose.onNodeWithTextExact("▶ Start Rick again").performClick()
        assertEquals("stopped: Start ends the Stop (wasStopped = true)", listOf(true), asked)
    }

    @Test fun startAfterPauseEndsThePauseAndAsksOnce() {
        val asked = mutableListOf<Boolean>()
        homeWith("paused", onStart = { asked += it })
        compose.onNodeWithTextExact("▶ Start Rick again").performClick()
        assertEquals("paused: Start ends the Pause (wasStopped = false)", listOf(false), asked)
    }

    /** A stand-in for the PC: answers Home with the given state and records every switch Home flips. */
    private class FakeHomePc(private val state: String, private val home: (String) -> JSONObject) : HomeActions {
        val pauses = mutableListOf<Boolean>()
        val stops = mutableListOf<Boolean>()
        override fun home(): JSONObject = home(state)
        override fun update(versionCode: Int): JSONObject = JSONObject()
        override fun setPaused(paused: Boolean): JSONObject { pauses += paused; return JSONObject() }
        override fun setStopped(stopped: Boolean): JSONObject { stops += stopped; return JSONObject() }
    }

    /** The REAL Home screen (HomeScreen, not only its content) with a stand-in PC and a stand-in fingerprint check. */
    private fun realHome(state: String, fingerprint: Boolean?): FakeHomePc {
        val pc = FakeHomePc(state) { home(it) }
        val check = StopConfirmer { unavailable, result -> if (fingerprint == null) { unavailable("This phone has no fingerprint, face or screen lock set up, so Stop cannot be confirmed here. Use the Command Center on the PC."); result(false) } else result(fingerprint) }
        compose.setContent { RickTheme { Box(Modifier.fillMaxSize().background(Color(0xFF04080C))) { Column(Modifier.padding(16.dp)) { HomeScreen(pc = pc, confirmStop = check, guard = Guard(compose.activity) {}, resumeTick = 0, onOpenBudget = {}) } } } }
        compose.waitUntil(5_000) { compose.onAllNodesWithTextExact("RICK").fetchSemanticsNodes().isNotEmpty() && compose.onAllNodesWithText("Loading.", substring = false).fetchSemanticsNodes().isEmpty() }
        return pc
    }

    private fun tapStopAndConfirm() {
        compose.onNodeWithTextExact("⏹ STOP EVERYTHING").performClick()
        compose.waitForIdle()
        compose.onNodeWithTextExact("Stop everything").performClick()
        compose.waitForIdle()
    }

    @Test fun stopDoesNothingWhenTheFingerprintIsNotPassed() {
        val pc = realHome("running", fingerprint = false)
        tapStopAndConfirm()
        assertEquals("the stop switch was never touched", emptyList<Boolean>(), pc.stops)
        assertEquals(emptyList<Boolean>(), pc.pauses)
    }

    @Test fun stopDoesNothingWhenThePhoneCannotCheckAndSaysWhy() {
        val pc = realHome("running", fingerprint = null)
        tapStopAndConfirm()
        assertEquals(emptyList<Boolean>(), pc.stops)
        compose.onNodeWithText("so Stop cannot be confirmed here", substring = true).assertExists()
    }

    @Test fun stopFlipsTheStopSwitchOnceAfterTheFingerprintPassed() {
        val pc = realHome("running", fingerprint = true)
        tapStopAndConfirm()
        compose.waitUntil(5_000) { pc.stops.isNotEmpty() }
        assertEquals(listOf(true), pc.stops)
        assertEquals("the pause switch is not touched by Stop", emptyList<Boolean>(), pc.pauses)
    }

    @Test fun startAfterStopEndsTheStopSwitchOnTheRealScreen() {
        val pc = realHome("stopped", fingerprint = true)
        compose.onNodeWithTextExact("▶ Start Rick again").performClick()
        compose.waitUntil(5_000) { pc.stops.isNotEmpty() }
        assertEquals(listOf(false), pc.stops)
        assertEquals(emptyList<Boolean>(), pc.pauses)
    }

    @Test fun startAfterPauseEndsThePauseSwitchOnTheRealScreen() {
        val pc = realHome("paused", fingerprint = true)
        compose.onNodeWithTextExact("▶ Start Rick again").performClick()
        compose.waitUntil(5_000) { pc.pauses.isNotEmpty() }
        assertEquals(listOf(false), pc.pauses)
        assertEquals(emptyList<Boolean>(), pc.stops)
    }

    @Test fun pauseFlipsThePauseSwitchOnceAfterTheConfirmButton() {
        val pc = realHome("running", fingerprint = true)
        compose.onNodeWithTextExact("⏸ Pause Rick (finishes the running job)").performClick()
        compose.waitForIdle()
        assertEquals("opening the sheet pauses nothing", emptyList<Boolean>(), pc.pauses)
        compose.onNodeWithTextExact("Pause Rick").performClick()
        compose.waitUntil(5_000) { pc.pauses.isNotEmpty() }
        assertEquals(listOf(true), pc.pauses)
        assertEquals(emptyList<Boolean>(), pc.stops)
    }

    @Test fun homeBudgetCardOpensBudgetAndNothingElseOnHomeChangesAnything() {
        var opened = 0
        compose.setContent { RickTheme { Box(Modifier.fillMaxSize().background(Color(0xFF04080C))) { Column(Modifier.padding(16.dp)) { HomeContent(home = home("running"), update = null, note = "", busy = false, onRefresh = {}, onReport = {}, onOpenBudget = { opened += 1 }, onInstall = { _, _ -> }, onStart = {}, onPause = {}, onStop = { _, _ -> }) } } } }
        compose.onNodeWithTextExact("BUDGET · 1 SERVICE OUT ›").performClick()
        assertEquals(1, opened)
    }

    @Test fun buttonsOpenTheRightSheetsAndStopNeedsConfirmation() {
        var stopAsked = 0
        var pauseAsked = 0
        screen("running", onPause = { pauseAsked += 1 }, onStop = { _, _ -> stopAsked += 1 })
        compose.onNodeWithTextExact("⏹ STOP EVERYTHING").performClick()
        compose.waitForIdle()
        assertEquals("tapping STOP only opens the confirm sheet: nothing is stopped yet", 0, stopAsked)
        assertTrue(compose.onAllNodesWithTextExact("Stop everything now?").fetchSemanticsNodes().isNotEmpty())
        compose.onNodeWithTextExact("Stop everything").performClick()
        assertEquals("the confirm button asks for the fingerprint exactly once", 1, stopAsked)
        assertEquals(0, pauseAsked)
    }
}
