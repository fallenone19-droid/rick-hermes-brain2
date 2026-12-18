package com.michaelhall.rick

import android.graphics.Bitmap
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * Real renders of the Jobs screen (Robolectric native graphics, no phone or emulator needed) and checks that
 * tapping a job opens its notes. Pictures go to RICK_SCREENSHOT_DIR (or build/screenshots).
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-xxhdpi")
class JobsScreenshots {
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

    private fun job(id: String, name: String, status: String = "OPEN", doneLabel: String = "Not started yet") =
        JSONObject().put("jobId", id).put("name", name).put("status", status).put("doneLabel", doneLabel)
            .put("createdAt", "2026-12-17T10:00:00Z").put("updatedAt", "2026-12-17T10:00:00Z")

    private fun note(role: String, content: String) =
        JSONObject().put("noteId", "n1").put("role", role).put("content", content).put("createdAt", "2026-12-17T10:00:00Z")

    /** A stand-in for the PC: a fixed job list plus each job's own notes. Archive moves a job out of the list, same as the real server. */
    private class FakeJobs(list: List<JSONObject>, private val detail: Map<String, Pair<JSONObject, List<JSONObject>>>) : JobsSource {
        private val open = list.toMutableList()
        var archivedIds = mutableListOf<String>(); private set
        var downloaded: Pair<String, String>? = null; private set
        override fun jobs(): JSONObject = JSONObject().put("jobs", JSONArray(open))
        override fun job(jobId: String): JSONObject {
            val (j, notes) = detail[jobId] ?: throw RuntimeException("job not found")
            return JSONObject().put("job", j).put("notes", JSONArray(notes))
        }
        override fun archiveJob(jobId: String): JSONObject {
            archivedIds.add(jobId)
            open.removeAll { it.optString("jobId") == jobId }
            return JSONObject().put("ok", true)
        }
        override fun downloadFile(fileId: String, dest: File) {
            downloaded = fileId to dest.name
            dest.parentFile?.mkdirs()
            dest.writeText("fake bytes")
        }
    }

    private fun screen(api: JobsSource) {
        compose.setContent {
            RickTheme {
                androidx.compose.material3.Scaffold(containerColor = Paper, bottomBar = { RickBottomBar(selected = "Jobs", onSelect = {}) }) { padding ->
                    Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
                        JobsScreen(api = api, guard = Guard(compose.activity) {}, resumeTick = 0)
                    }
                }
            }
        }
    }

    @Test fun jobsListShowsNameAndStatus() {
        val etsy = job("job_1", "Etsy listing refresh")
        screen(FakeJobs(listOf(etsy, job("job_2", "Launch video cut")), emptyMap()))
        compose.waitForIdle()
        compose.onNodeWithText("Etsy listing refresh").assertExists()
        compose.onNodeWithText("Launch video cut").assertExists()
        compose.onAllNodesWithTextExact("NOT STARTED YET").assertCountEquals(2)
        assertTrue("no raw status code on screen", compose.onAllNodesWithTextExact("OPEN").fetchSemanticsNodes().isEmpty())
        shoot("6-jobs-list")
    }

    @Test fun jobsEmptyShowsNoOpenJobs() {
        screen(FakeJobs(emptyList(), emptyMap()))
        compose.waitForIdle()
        compose.onNodeWithText("No open jobs.").assertExists()
    }

    @Test fun tappingAJobOpensItsNotesAndBackReturnsToTheList() {
        val etsy = job("job_1", "Etsy listing refresh")
        val api = FakeJobs(
            listOf(etsy),
            mapOf("job_1" to (etsy to listOf(note("build-request", "Started from chat: build me an Etsy refresh")))),
        )
        screen(api)
        compose.waitForIdle()
        compose.onNodeWithText("Etsy listing refresh").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Started from chat: build me an Etsy refresh").assertExists()
        compose.onNodeWithText("YOU ASKED FOR THIS").assertExists()
        compose.onAllNodesWithTextExact("Not started yet").assertCountEquals(1)
        assertTrue("no raw note role on screen", compose.onAllNodesWithText("BUILD-REQUEST", substring = true, ignoreCase = true).fetchSemanticsNodes().isEmpty())
        assertTrue("no raw status code on screen", compose.onAllNodesWithTextExact("OPEN").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithText("Archive").assertExists()
        shoot("6b-job-detail")
        compose.onNodeWithText("‹ Jobs").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Etsy listing refresh").assertExists()
    }

    @Test fun archivingAJobAsksFirstThenRemovesItFromTheOpenList() {
        val etsy = job("job_1", "Etsy listing refresh")
        val api = FakeJobs(listOf(etsy), mapOf("job_1" to (etsy to emptyList<JSONObject>())))
        screen(api)
        compose.waitForIdle()
        compose.onNodeWithText("Etsy listing refresh").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Archive").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Archive this job?").assertExists()
        assertTrue("archiveJob must not be called before the dialog is confirmed", api.archivedIds.isEmpty())

        compose.onAllNodesWithTextExact("Archive")[1].performClick()
        compose.waitUntil(5_000) { api.archivedIds.contains("job_1") }
        compose.waitUntil(5_000) { compose.onAllNodesWithTextExact("No open jobs.").fetchSemanticsNodes().isNotEmpty() }
        assertTrue("the archived job must drop off the open list", compose.onAllNodesWithTextExact("Etsy listing refresh").fetchSemanticsNodes().isEmpty())
    }

    @Test fun aFileAttachedToARickResultDownloadsInsteadOfShowingTheRawToken() {
        val calc = job("calc_1", "Calculator app")
        val resultNote = note("build-result", "Rick changed 2 files: Calculator.cs, README.md. [[file:cf_abc123|calculator-app.zip]]")
        val api = FakeJobs(listOf(calc), mapOf("calc_1" to (calc to listOf(resultNote))))
        screen(api)
        compose.waitForIdle()
        compose.onNodeWithText("Calculator app").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Rick changed 2 files: Calculator.cs, README.md.").assertExists()
        assertTrue("the raw [[file:..]] token must never reach the screen", compose.onAllNodesWithText("[[file:", substring = true).fetchSemanticsNodes().isEmpty())
        val chip = compose.onNodeWithText("calculator-app.zip", substring = true)
        chip.assertExists()
        chip.performClick()
        compose.waitUntil(5_000) { api.downloaded != null }
        assertTrue(api.downloaded == "cf_abc123" to "calculator-app.zip")
    }
}
