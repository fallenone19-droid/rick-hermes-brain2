package com.michaelhall.rick

import android.graphics.Bitmap
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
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
 * Real renders of the Chat screen (Robolectric native graphics, no phone or emulator needed) and checks of
 * what the composer does. Pictures go to RICK_SCREENSHOT_DIR (or build/screenshots).
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-xxhdpi")
class ChatScreenshots {
    @get:Rule val compose = createAndroidComposeRule<androidx.activity.ComponentActivity>()

    private val dir = File(System.getenv("RICK_SCREENSHOT_DIR") ?: "build/screenshots").also { it.mkdirs() }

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

    private fun message(id: String, role: String, text: String, at: String = "2026-12-17T10:00:00Z") =
        JSONObject().put("messageId", id).put("role", role).put("text", text).put("createdAt", at)

    /** A stand-in for the PC: answers Chat with a fixed transcript and records every message sent. */
    private class FakeChat(initial: List<JSONObject>) : ChatSource {
        val messages = initial.toMutableList()
        val sent = mutableListOf<String>()
        override fun chat(): JSONObject = JSONObject().put("messages", JSONArray(messages))
        override fun sendChat(message: String): JSONObject {
            sent += message
            messages += JSONObject().put("messageId", "u${messages.size}").put("role", "you").put("text", message).put("createdAt", "2026-12-17T10:05:00Z")
            messages += JSONObject().put("messageId", "r${messages.size}").put("role", "rick").put("text", "Got it.").put("createdAt", "2026-12-17T10:05:01Z")
            return JSONObject().put("ok", true).put("reply", "Got it.")
        }
    }

    private fun screen(api: ChatSource) {
        compose.setContent {
            RickTheme {
                androidx.compose.material3.Scaffold(containerColor = Paper, bottomBar = { RickBottomBar(selected = "Chat", onSelect = {}) }) { padding ->
                    Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
                        ChatScreen(api = api, guard = Guard(compose.activity) {})
                    }
                }
            }
        }
    }

    @Test fun chatShowsBothSidesInOnePanelWithTheComposer() {
        val api = FakeChat(listOf(message("1", "you", "Why did 592 get an F?"), message("2", "rick", "PR 592 — activity books: grade F")))
        screen(api)
        compose.waitForIdle()
        compose.onNodeWithText("Why did 592 get an F?").assertExists()
        compose.onNodeWithText("PR 592 — activity books: grade F").assertExists()
        // Not two separate boxes: the composer is on screen in the very same render as the thread above it.
        compose.onNodeWithText("Message Rick").assertExists()
        compose.onNodeWithText("Send").assertExists()
        shoot("5-chat")
    }

    @Test fun chatWithNoMessagesShowsThePlainHint() {
        screen(FakeChat(emptyList()))
        compose.waitForIdle()
        compose.onNodeWithText("Ask Rick. Chat does not spend money or merge anything.").assertExists()
        shoot("5b-chat-empty")
    }

    @Test fun sendingAMessageAppendsBothSidesAndClearsTheDraft() {
        val api = FakeChat(listOf(message("1", "you", "Hello")))
        screen(api)
        compose.waitForIdle()
        compose.onNodeWithText("Message Rick").performTextInput("What needs my approval?")
        compose.onNodeWithText("Send").performClick()
        compose.waitForIdle()
        assertEquals(listOf("What needs my approval?"), api.sent)
        compose.onNodeWithText("What needs my approval?").assertExists()
        compose.onNodeWithText("Got it.").assertExists()
        // The draft field is empty again, not still holding the sent text.
        assertTrue("the draft clears after sending", compose.onAllNodesWithTextExact("What needs my approval?").fetchSemanticsNodes().size == 1)
    }
}
