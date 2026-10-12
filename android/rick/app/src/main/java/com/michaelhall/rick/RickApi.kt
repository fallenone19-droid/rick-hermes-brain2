package com.michaelhall.rick

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

class RickApi(private val token: String?) {
    private val client = OkHttpClient.Builder()
        .callTimeout(20, TimeUnit.SECONDS)
        .build()
    private val jsonType = "application/json".toMediaType()

    fun login(password: String): String {
        val body = JSONObject().put("password", password).toString()
        val request = Request.Builder()
            .url("${BuildConfig.BASE_URL}/api/app/v1/login")
            .post(body.toRequestBody(jsonType))
            .build()
        client.newCall(request).execute().use { response ->
            val payload = JSONObject(response.body?.string().orEmpty())
            if (!response.isSuccessful) error(payload.optString("reason", "Sign in failed."))
            return payload.getString("token")
        }
    }

    fun home(): JSONObject = get("/api/app/v1/home")
    fun approvals(): JSONObject = get("/api/app/v1/approvals")
    fun alerts(): JSONObject = get("/api/app/v1/alerts")
    fun killSwitch(): JSONObject = get("/api/app/v1/kill-switch")
    fun chat(): JSONObject = get("/api/app/v1/chat")
    fun update(versionCode: Int): JSONObject = get("/api/app/v1/update?versionCode=$versionCode")

    fun decide(gateId: String, decision: String): JSONObject {
        val body = JSONObject().put("decision", decision).toString()
        return call("POST", "/api/app/v1/approvals/$gateId", body)
    }

    fun setStopped(stopped: Boolean): JSONObject {
        val body = JSONObject().put("stopped", stopped).toString()
        return call("POST", "/api/app/v1/kill-switch", body)
    }

    fun sendChat(message: String): JSONObject {
        val body = JSONObject().put("message", message).toString()
        return call("POST", "/api/app/v1/chat", body)
    }

    fun uploadCrash(report: String) {
        val body = JSONObject().put("report", report.take(20000)).toString()
        call("POST", "/api/app/v1/crash", body)
    }

    fun downloadUpdate(path: String, dest: File) {
        val request = authed(Request.Builder().url("${BuildConfig.BASE_URL}$path").get())
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) error("The update did not download.")
            dest.outputStream().use { out -> response.body?.byteStream()?.copyTo(out) }
        }
    }

    private fun get(path: String): JSONObject = call("GET", path, null)

    private fun call(method: String, path: String, body: String?): JSONObject {
        val builder = Request.Builder().url("${BuildConfig.BASE_URL}$path")
        if (method == "POST") builder.post((body ?: "{}").toRequestBody(jsonType))
        val request = authed(builder)
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val payload = if (raw.trimStart().startsWith("{")) {
                try {
                    JSONObject(raw)
                } catch (_: Exception) {
                    JSONObject()
                }
            } else {
                JSONObject()
            }
            if (!response.isSuccessful || !raw.trimStart().startsWith("{")) {
                error(payload.optString("reason", "Couldn't load — Retry"))
            }
            return payload
        }
    }

    private fun authed(builder: Request.Builder): Request {
        token?.let { builder.header("Authorization", "Bearer $it") }
        return builder.build()
    }
}
