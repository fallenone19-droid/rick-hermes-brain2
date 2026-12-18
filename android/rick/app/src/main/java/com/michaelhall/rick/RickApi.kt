package com.michaelhall.rick

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/**
 * Talks to the Command Center over the private network. Every failure is thrown as an IOException (cannot reach)
 * or an ApiException (reached, but refused), and the screens turn those into plain sentences. One shared client
 * is used for the whole app, so a watcher that checks every minute does not pile up connections.
 */
/** What Home needs from the PC (state, update offer, the pause and stop switches); a test stands in for the network. */
interface HomeActions {
    fun home(): JSONObject
    fun update(versionCode: Int): JSONObject
    fun setPaused(paused: Boolean): JSONObject
    fun setStopped(stopped: Boolean): JSONObject
}

/** The check STOP EVERYTHING needs before it does anything (the phone's fingerprint, face or screen lock); a test stands in for the prompt. */
fun interface StopConfirmer {
    fun confirm(onUnavailable: (String) -> Unit, onResult: (Boolean) -> Unit)
}

/** What the Budget screen needs from the PC: lets a test stand in for the network. */
interface BudgetSource {
    fun budget(): JSONObject
    fun saveBudgetReading(service: String, values: Map<String, String>): JSONObject
}

/** What the Chat screen needs from the PC: lets a test stand in for the network. */
interface ChatSource {
    fun chat(): JSONObject
    fun sendChat(message: String): JSONObject
    fun newChat(): JSONObject
    fun chatThreads(): JSONObject
    fun chatThread(threadId: String): JSONObject
    fun deleteChatThread(threadId: String): JSONObject
    fun uploadChatFile(name: String, bytes: ByteArray): JSONObject
}

/** What the Jobs screen needs from the PC: lets a test stand in for the network. */
interface JobsSource {
    fun jobs(): JSONObject
    fun job(jobId: String): JSONObject
    fun archiveJob(jobId: String): JSONObject

    /** Downloads one attached file (e.g. a build's zipped code) by id, same store the Chat screen's files use. */
    fun downloadFile(fileId: String, dest: File)
}

class RickApi(private val token: String?) : BudgetSource, HomeActions, ChatSource, JobsSource {
    fun login(password: String): String {
        val body = JSONObject().put("password", password).toString()
        val request = Request.Builder()
            .url("${BuildConfig.BASE_URL}/api/app/v1/login")
            .post(body.toRequestBody(jsonType))
            .build()
        client.newCall(request).execute().use { response ->
            val payload = parse(response.body?.string().orEmpty())
            if (!response.isSuccessful) throw ApiException(response.code, payload.optString("reason", "Sign in failed."))
            val issued = payload.optString("token")
            if (issued.isEmpty()) throw ApiException(response.code, Problems.UNREADABLE)
            return issued
        }
    }

    override fun home(): JSONObject = get("/api/app/v1/home")
    fun approvals(): JSONObject = get("/api/app/v1/approvals")
    fun killSwitch(): JSONObject = get("/api/app/v1/kill-switch")
    override fun chat(): JSONObject = get("/api/app/v1/chat")
    override fun update(versionCode: Int): JSONObject = get("/api/app/v1/update?versionCode=$versionCode")

    /** `via` says who is asking (service, job, app); the PC shows it on the Health page as the phone's last check-in. */
    fun alerts(via: String = "app", notificationsOn: Boolean = true): JSONObject =
        get("/api/app/v1/alerts?v=${BuildConfig.VERSION_NAME}&via=$via&notif=${if (notificationsOn) "on" else "off"}")

    fun decide(gateId: String, decision: String): JSONObject {
        val body = JSONObject().put("decision", decision).toString()
        return call("POST", "/api/app/v1/approvals/$gateId", body)
    }

    override fun setPaused(paused: Boolean): JSONObject {
        val body = JSONObject().put("paused", paused).toString()
        return call("POST", "/api/app/v1/pause", body)
    }

    override fun budget(): JSONObject = get("/api/app/v1/budget")

    /** Saves what Michael typed for one service (values: field key to the number as text). The PC stamps the time. */
    override fun saveBudgetReading(service: String, values: Map<String, String>): JSONObject {
        val body = JSONObject().put("service", service).put("values", JSONObject(values)).toString()
        return call("POST", "/api/app/v1/budget/reading", body)
    }

    override fun setStopped(stopped: Boolean): JSONObject {
        val body = JSONObject().put("stopped", stopped).toString()
        return call("POST", "/api/app/v1/kill-switch", body)
    }

    override fun sendChat(message: String): JSONObject {
        val body = JSONObject().put("message", message).toString()
        return call("POST", "/api/app/v1/chat", body)
    }

    override fun newChat(): JSONObject = call("POST", "/api/app/v1/chat/new", "{}")

    override fun chatThreads(): JSONObject = get("/api/app/v1/chat/threads")

    override fun chatThread(threadId: String): JSONObject = get("/api/app/v1/chat/threads/$threadId")

    override fun deleteChatThread(threadId: String): JSONObject = call("POST", "/api/app/v1/chat/threads/$threadId/delete", "{}")

    /** Uploads one attachment (image, PDF, audio, video or text) the same way the Command Center's own 📎 Attach does. */
    override fun uploadChatFile(name: String, bytes: ByteArray): JSONObject {
        val encoded = URLEncoder.encode(name, "UTF-8")
        val request = authed(
            Request.Builder()
                .url("${BuildConfig.BASE_URL}/api/app/v1/chat/files?name=$encoded")
                .post(bytes.toRequestBody(octetType)),
        )
        client.newCall(request).execute().use { response ->
            val payload = parse(response.body?.string().orEmpty())
            if (response.code == 401) throw ApiException(401, Problems.SIGNED_OUT)
            if (!response.isSuccessful) throw ApiException(response.code, payload.optString("reason").ifBlank { "That file could not be attached." })
            return payload
        }
    }

    override fun jobs(): JSONObject = get("/api/app/v1/jobs")

    override fun job(jobId: String): JSONObject = get("/api/app/v1/jobs/$jobId")

    override fun archiveJob(jobId: String): JSONObject = call("POST", "/api/app/v1/jobs/$jobId/archive", "{}")

    override fun downloadFile(fileId: String, dest: File): Unit = downloadUpdate("/api/app/v1/chat/files/$fileId", dest)

    /** Sends a crash report or a "Report a problem" note to the PC (Command Center Health page and the doctor log). */
    fun uploadCrash(report: String) {
        val body = JSONObject().put("report", report.take(20000)).toString()
        call("POST", "/api/app/v1/crash", body)
    }

    /** Asks the PC to queue a test alert; the phone then checks right away and shows it. */
    fun testNotification(): JSONObject = call("POST", "/api/app/v1/test-notification", "{}")

    fun downloadUpdate(path: String, dest: File) {
        val request = authed(Request.Builder().url("${BuildConfig.BASE_URL}$path").get())
        client.newCall(request).execute().use { response ->
            if (response.code == 401) throw ApiException(401, Problems.SIGNED_OUT)
            if (!response.isSuccessful) throw ApiException(response.code, "The update did not download.")
            dest.outputStream().use { out -> response.body?.byteStream()?.copyTo(out) }
        }
    }

    private fun get(path: String): JSONObject = call("GET", path, null)

    private fun call(method: String, path: String, body: String?): JSONObject {
        val builder = Request.Builder().url("${BuildConfig.BASE_URL}$path")
        if (method == "POST") builder.post((body ?: "{}").toRequestBody(jsonType))
        client.newCall(authed(builder)).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val payload = parse(raw)
            if (response.code == 401) throw ApiException(401, Problems.SIGNED_OUT)
            if (!response.isSuccessful) {
                throw ApiException(response.code, payload.optString("reason").ifBlank { "Rick could not do that (error ${response.code}). Tap Refresh." })
            }
            if (!raw.trimStart().startsWith("{")) throw ApiException(response.code, Problems.UNREADABLE)
            return payload
        }
    }

    private fun parse(raw: String): JSONObject = try {
        if (raw.trimStart().startsWith("{")) JSONObject(raw) else JSONObject()
    } catch (_: Exception) {
        JSONObject()
    }

    private fun authed(builder: Request.Builder): Request {
        token?.let { builder.header("Authorization", "Bearer $it") }
        return builder.build()
    }

    companion object {
        private val jsonType = "application/json".toMediaType()
        private val octetType = "application/octet-stream".toMediaType()
        private val client: OkHttpClient by lazy {
            OkHttpClient.Builder()
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(20, TimeUnit.SECONDS)
                .callTimeout(25, TimeUnit.SECONDS)
                .retryOnConnectionFailure(true)
                .build()
        }
    }
}
