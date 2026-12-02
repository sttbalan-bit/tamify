package com.tamify.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.print.PrintManager
import android.provider.OpenableColumns
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Dedicated JS bridge (`TamifyReader`) for streaming PDF viewing, recents, bookmarks,
 * printing, and native PDF sharing without touching existing `TamifyBridge` workflows.
 */
class ReaderBridge(
    private val activity: Activity,
    private val webView: WebView,
    private val files: WorkFileStore,
    private val reader: PdfReaderManager,
    private val local: TamifyLocalStore
) {
    var launchPicker: () -> Unit = {}
    private val io = Executors.newSingleThreadExecutor()
    private val uriByDoc = HashMap<String, String>()

    private fun emit(fn: String, json: JSONObject) {
        val arg = JSONObject.quote(json.toString())
        val script =
            "window.__readerDispatch ? window.__readerDispatch('$fn', JSON.parse($arg)) : (window.__reader && window.__reader.$fn(JSON.parse($arg)));"
        val host = activity as? MainActivity
        if (host != null) {
            host.runOnUiThread { host.runInWebView(script) }
        } else {
            webView.post { webView.evaluateJavascript(script, null) }
        }
    }

    @JavascriptInterface
    fun pickPdf() {
        activity.runOnUiThread { launchPicker() }
    }

    /** Called by the SAF OpenDocument launcher or an incoming PDF VIEW/SEND intent. */
    fun onPicked(uri: Uri) {
        runCatching {
            activity.contentResolver.takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
        }
        openUri(uri)
    }

    @JavascriptInterface
    fun openRecent(uriStr: String) {
        openUri(Uri.parse(uriStr))
    }

    private fun openUri(uri: Uri) {
        io.execute {
            try {
                val name = activity.contentResolver.query(
                    uri,
                    arrayOf(OpenableColumns.DISPLAY_NAME),
                    null,
                    null,
                    null
                )?.use { if (it.moveToFirst()) it.getString(0) else null }
                    ?: uri.lastPathSegment?.substringAfterLast('/')
                    ?: "document.pdf"

                val probe = files.importUri(uri)
                if (probe.status != WorkFileStore.Status.OK || !reader.open(probe.docId)) {
                    emit(
                        "onError",
                        JSONObject().put("status", probe.status.name).put("name", name)
                    )
                    return@execute
                }

                uriByDoc[probe.docId] = uri.toString()
                local.recordOpen(uri.toString(), name, probe.pages)
                val sizes = reader.pageSizes(probe.docId) ?: emptyList()
                val lastPage = local.recentList().firstOrNull { it.uri == uri.toString() }?.lastPage ?: 1

                emit(
                    "onOpened",
                    JSONObject()
                        .put("docId", probe.docId)
                        .put("uri", uri.toString())
                        .put("name", name)
                        .put("pages", probe.pages)
                        .put("sizeBytes", probe.sizeBytes)
                        .put("lastPage", lastPage)
                        .put("sizes", JSONArray(sizes.map { JSONArray(listOf(it.first, it.second)) }))
                        .put("bookmarks", JSONArray(local.bookmarkList(uri.toString())))
                )
            } catch (_: Exception) {
                emit(
                    "onError",
                    JSONObject().put("status", "CORRUPT").put("name", uri.lastPathSegment ?: "document.pdf")
                )
            }
        }
    }

    @JavascriptInterface
    fun closeDoc(docId: String) {
        reader.close(docId)
        uriByDoc.remove(docId)
    }

    @JavascriptInterface
    fun recents(): String = JSONObject(local.toJson()).getJSONArray("recents").toString()

    @JavascriptInterface
    fun removeRecent(uri: String) = local.removeRecent(uri)

    @JavascriptInterface
    fun setLastPage(uri: String, page: Int) = local.setLastPage(uri, page)

    @JavascriptInterface
    fun toggleBookmark(uri: String, page: Int): Boolean = local.toggleBookmark(uri, page)

    @JavascriptInterface
    fun print(docId: String, name: String) {
        val f = files.fileFor(docId) ?: return
        activity.runOnUiThread {
            (activity.getSystemService(Activity.PRINT_SERVICE) as PrintManager)
                .print(name, PdfPrintAdapter(f, name), null)
        }
    }

    @JavascriptInterface
    fun share(docId: String, name: String) {
        val f = files.fileFor(docId) ?: return
        activity.runOnUiThread {
            try {
                val shareUri = FileProvider.getUriForFile(
                    activity,
                    "${activity.packageName}.fileprovider",
                    f
                )
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "application/pdf"
                    putExtra(Intent.EXTRA_STREAM, shareUri)
                    putExtra(Intent.EXTRA_SUBJECT, name)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                activity.startActivity(Intent.createChooser(intent, "Share $name"))
            } catch (e: Exception) {
                Toast.makeText(activity, "Share failed: ${e.message}", Toast.LENGTH_SHORT).show()
            }
        }
    }

    fun shutdown() {
        io.shutdownNow()
    }
}
