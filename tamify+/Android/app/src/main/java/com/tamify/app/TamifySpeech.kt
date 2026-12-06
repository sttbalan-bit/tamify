package com.tamify.app

import android.content.Intent
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.util.Locale

/**
 * Native Tamil voice-over. Android System WebView does not implement
 * window.speechSynthesis, so the web app calls this bridge instead.
 * Events go back to JS via window.__tamifyTts({ id, event }).
 */
class TamifySpeech(
    private val activity: MainActivity,
    private val webView: WebView
) : TextToSpeech.OnInitListener {

    private val tamil = Locale("ta", "IN")
    private var tts: TextToSpeech? = TextToSpeech(activity.applicationContext, this)

    @Volatile private var ready = false
    @Volatile private var tamilStatus = TextToSpeech.LANG_NOT_SUPPORTED
    private var pending: Pair<String, String>? = null

    override fun onInit(status: Int) {
        if (status != TextToSpeech.SUCCESS) return
        val engine = tts ?: return
        tamilStatus = engine.setLanguage(tamil)
        engine.setSpeechRate(0.9f)
        engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String) = emit(id, "start")
            override fun onDone(id: String) = emit(id, "end")
            @Deprecated("Deprecated in Java")
            override fun onError(id: String) = emit(id, "error")
            override fun onError(id: String, errorCode: Int) = emit(id, "error")
            override fun onStop(id: String, interrupted: Boolean) = emit(id, "end")
        })
        ready = true
        pending?.let { (text, id) -> pending = null; speakNow(text, id) }
    }

    private fun hasTamil() =
        tamilStatus != TextToSpeech.LANG_MISSING_DATA && tamilStatus != TextToSpeech.LANG_NOT_SUPPORTED

    /** Returns "OK", "INITIALIZING" (queued), or "NO_TAMIL_VOICE". */
    @JavascriptInterface
    fun speak(text: String, id: String): String {
        if (!ready) {
            pending = text to id
            return "INITIALIZING"
        }
        if (!hasTamil()) return "NO_TAMIL_VOICE"
        speakNow(text, id)
        return "OK"
    }

    private fun speakNow(text: String, id: String) {
        if (!hasTamil()) { emit(id, "no_voice"); return }
        val engine = tts ?: return
        // Engines cap one utterance (getMaxSpeechInputLength, ~4000 chars): queue chunks.
        val max = TextToSpeech.getMaxSpeechInputLength() - 1
        val chunks = text.chunked(max)
        chunks.forEachIndexed { i, c ->
            val mode = if (i == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
            // Only the last chunk carries the caller's id so "end" fires once.
            engine.speak(c, mode, null, if (i == chunks.lastIndex) id else "$id#$i")
        }
    }

    @JavascriptInterface
    fun stop() {
        pending = null
        tts?.stop()
    }

    @JavascriptInterface
    fun hasTamilVoice(): Boolean = ready && hasTamil()

    /** Opens the system screen to download voice data (e.g. Tamil for Google TTS). */
    @JavascriptInterface
    fun installVoiceData() {
        activity.runOnUiThread {
            try {
                activity.startActivity(
                    Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (_: Exception) {
                activity.startActivity(Intent("com.android.settings.TTS_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        }
    }

    /** Re-check after the user returns from installing voice data. */
    fun refreshLanguage() {
        if (ready) tts?.let { tamilStatus = it.setLanguage(tamil) }
    }

    private fun emit(id: String, event: String) {
        if (id.contains('#')) return
        val payload = JSONObject().put("id", id).put("event", event).toString()
        activity.runOnUiThread {
            webView.evaluateJavascript("window.__tamifyTts && window.__tamifyTts($payload)", null)
        }
    }

    fun shutdown() {
        tts?.stop()
        tts?.shutdown()
        tts = null
    }
}
