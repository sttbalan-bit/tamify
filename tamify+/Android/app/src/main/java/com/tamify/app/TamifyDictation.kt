package com.tamify.app

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.result.ActivityResult
import org.json.JSONObject

/**
 * Voice typing for form fields. Android System WebView has no
 * SpeechRecognition, so the web app calls this bridge; it opens the phone's
 * speech recogniser (Google voice typing dialog, no mic permission needed by
 * the app) and returns the text via window.__tamifyDictation({ id, event, text }).
 */
class TamifyDictation(
    private val activity: MainActivity,
    private val webView: WebView
) {
    /** Set by MainActivity: launches the recogniser intent for a result. */
    var launch: ((Intent) -> Unit)? = null
    @Volatile private var pendingId: String? = null

    private fun recognizerIntent(lang: String) =
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(
                RecognizerIntent.EXTRA_PROMPT,
                if (lang.startsWith("ta")) "பேசவும்…" else "Speak now…"
            )
        }

    @JavascriptInterface
    fun isAvailable(): Boolean =
        recognizerIntent("ta-IN").resolveActivity(activity.packageManager) != null

    /** Returns "OK", "BUSY" or "NO_RECOGNIZER". */
    @JavascriptInterface
    fun start(id: String, lang: String): String {
        val safeLang = if (lang == "en-IN") "en-IN" else "ta-IN"
        val intent = recognizerIntent(safeLang)
        if (intent.resolveActivity(activity.packageManager) == null) return "NO_RECOGNIZER"
        if (pendingId != null) return "BUSY"
        pendingId = id
        activity.runOnUiThread {
            try {
                launch?.invoke(intent) ?: run { finish("error", "NO_RECOGNIZER") }
            } catch (e: Exception) {
                finish("error", "NO_RECOGNIZER")
            }
        }
        return "OK"
    }

    fun onResult(result: ActivityResult) {
        if (result.resultCode == Activity.RESULT_OK) {
            val text = result.data
                ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()
                .orEmpty()
            if (text.isNotBlank()) emit("result", text)
        }
        finish("end", null)
    }

    private fun finish(event: String, text: String?) {
        emit(event, text)
        pendingId = null
    }

    private fun emit(event: String, text: String?) {
        val id = pendingId ?: return
        val payload = JSONObject().put("id", id).put("event", event)
        if (text != null) payload.put("text", text)
        webView.post {
            webView.evaluateJavascript("window.__tamifyDictation && window.__tamifyDictation($payload)", null)
        }
    }
}
