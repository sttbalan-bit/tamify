package com.tamify.app

import android.app.DownloadManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.util.Base64
import android.webkit.JavascriptInterface
import android.widget.Toast
import org.json.JSONObject
import java.util.concurrent.Executors

class TamifyBridge(
    private val activity: MainActivity
) {
    private val prefs = activity.getSharedPreferences("tamify_android_prefs", Context.MODE_PRIVATE)
    private val ioExecutor = Executors.newSingleThreadExecutor()

    @Volatile
    private var lastSavedUri: Uri? = null

    @Volatile
    private var lastSavedMime: String = "application/octet-stream"

    @Volatile
    private var lastSavedName: String = ""

    @Volatile
    private var lastSavedLocation: String = ""

    @JavascriptInterface
    fun saveFileBase64(base64Data: String, fileName: String, mimeType: String): String {
        ioExecutor.execute {
            try {
                val cleanBase64 = TamifyFileHelper.stripDataUrlPrefix(base64Data)
                val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)
                val saved = TamifyFileHelper.saveBytesToDownloads(activity, bytes, fileName, mimeType)

                lastSavedUri = saved.shareableUri
                lastSavedMime = saved.mimeType
                lastSavedName = saved.fileName
                lastSavedLocation = saved.displayLocation

                activity.runOnUiThread {
                    activity.showSavedFileSnackbar(saved)
                    activity.notifyWebViewFileSaved(saved)
                }
            } catch (e: Exception) {
                activity.runOnUiThread {
                    Toast.makeText(activity, "Save failed: ${e.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
        return "Downloads/Tamify/${TamifyFileHelper.sanitizeFileName(fileName)}"
    }

    @JavascriptInterface
    fun openDownloadsFolder() {
        activity.runOnUiThread {
            // 1. Downloads/Tamify itself, in the system Files app.
            try {
                val folder = DocumentsContract.buildDocumentUri(
                    "com.android.externalstorage.documents",
                    "primary:Download/Tamify"
                )
                val viewFolder = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(folder, DocumentsContract.Document.MIME_TYPE_DIR)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                if (viewFolder.resolveActivity(activity.packageManager) != null) {
                    activity.startActivity(viewFolder)
                    return@runOnUiThread
                }
            } catch (_: Exception) {
                // fall through to the Downloads app
            }
            // 2. The system Downloads list.
            try {
                val downloadsIntent = Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                if (downloadsIntent.resolveActivity(activity.packageManager) != null) {
                    activity.startActivity(downloadsIntent)
                    return@runOnUiThread
                }
            } catch (_: Exception) {
                // Fall back to guidance toast below
            }
            Toast.makeText(
                activity,
                "Open Files app → Internal Storage → Downloads → Tamify",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    @JavascriptInterface
    fun getLastSavedInfo(): String {
        return JSONObject().apply {
            put("fileName", lastSavedName)
            put("displayLocation", lastSavedLocation)
            put("mimeType", lastSavedMime)
        }.toString()
    }

    @JavascriptInterface
    fun openLastSavedFile() {
        val uri = lastSavedUri ?: return
        activity.runOnUiThread {
            try {
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, lastSavedMime)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                activity.startActivity(Intent.createChooser(intent, "Open $lastSavedName"))
            } catch (e: Exception) {
                Toast.makeText(activity, "No app installed to open $lastSavedName", Toast.LENGTH_SHORT).show()
            }
        }
    }

    @JavascriptInterface
    fun shareLastSavedFile() {
        val uri = lastSavedUri ?: return
        activity.runOnUiThread {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = lastSavedMime
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            activity.startActivity(Intent.createChooser(intent, "Share $lastSavedName"))
        }
    }

    @JavascriptInterface
    fun shareText(text: String, title: String) {
        activity.runOnUiThread {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, title)
                putExtra(Intent.EXTRA_TEXT, text)
            }
            activity.startActivity(Intent.createChooser(intent, title.ifBlank { "Share Tamil Unicode" }))
        }
    }

    @JavascriptInterface
    fun copyToClipboard(text: String) {
        activity.runOnUiThread {
            val clipboard = activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            clipboard.setPrimaryClip(ClipData.newPlainText("Tamify Unicode", text))
            Toast.makeText(activity, "நகலெடுக்கப்பட்டது (Copied)", Toast.LENGTH_SHORT).show()
        }
    }

    @JavascriptInterface
    fun getGeminiApiKey(): String {
        return prefs.getString(KEY_GEMINI_API, "") ?: ""
    }

    @JavascriptInterface
    fun setGeminiApiKey(key: String) {
        prefs.edit().putString(KEY_GEMINI_API, key.trim()).apply()
    }

    @JavascriptInterface
    fun getServerUrl(): String {
        return prefs.getString(KEY_SERVER_URL, "") ?: ""
    }

    @JavascriptInterface
    fun setServerUrl(url: String) {
        prefs.edit().putString(KEY_SERVER_URL, url.trim()).apply()
    }

    @JavascriptInterface
    fun getAppVersion(): String {
        return "2.8.0-android"
    }

    fun shutdown() {
        ioExecutor.shutdownNow()
    }

    companion object {
        private const val KEY_GEMINI_API = "gemini_api_key"
        private const val KEY_SERVER_URL = "custom_server_url"
    }
}
