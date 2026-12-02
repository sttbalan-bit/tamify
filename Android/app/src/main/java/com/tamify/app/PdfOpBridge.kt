package com.tamify.app

import android.app.Activity
import android.content.ContentValues
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * JS bridge (`TamifyPdf`) for non-destructive PDF Organizer operations, multi-document SAF
 * picking, and constant-memory streaming exports into Downloads/Tamify.
 */
class PdfOpBridge(
    private val activity: Activity,
    private val webView: WebView,
    private val files: WorkFileStore,
    private val reader: PdfReaderManager,
    private val engine: PdfToolkitEngine
) {
    var launchMultiPicker: () -> Unit = {}
    private val io = Executors.newSingleThreadExecutor()
    private val safeCb = Regex("^[A-Za-z0-9_]{1,80}$")

    private fun js(expr: String) {
        val host = activity as? MainActivity
        if (host != null) {
            host.runOnUiThread { host.runInWebView(expr) }
        } else {
            webView.post { webView.evaluateJavascript(expr, null) }
        }
    }

    private fun reply(cb: String, o: JSONObject) {
        if (safeCb.matches(cb)) {
            js("window['$cb'] && window['$cb'](JSON.parse(${JSONObject.quote(o.toString())}))")
        }
    }

    /** Registers the resulting docId in PdfReaderManager so /work/<id>/page/... thumbnails load. */
    private fun describe(docId: String): JSONObject {
        if (!reader.open(docId)) {
            throw PdfToolkitEngine.PdfOpException("CORRUPT", "The result could not be opened.")
        }
        val sizes = reader.pageSizes(docId) ?: emptyList()
        return JSONObject()
            .put("docId", docId)
            .put("pages", sizes.size)
            .put("sizes", JSONArray(sizes.map { JSONArray(listOf(it.first, it.second)) }))
    }

    private fun ints(a: JSONArray) = List(a.length()) { a.getInt(it) }

    @JavascriptInterface
    fun pdfOp(op: String, json: String) {
        io.execute {
            val a = JSONObject(json)
            val cb = a.optString("cb")
            try {
                val value: Any = when (op) {
                    "merge" -> describe(
                        engine.merge(a.getJSONArray("docIds").let { j -> List(j.length()) { j.getString(it) } })
                    )
                    "assemble" -> describe(
                        engine.assemble(a.getString("docId"), ints(a.getJSONArray("order")))
                    )
                    "delete" -> describe(
                        engine.deletePages(a.getString("docId"), ints(a.getJSONArray("pages")))
                    )
                    "rotate" -> describe(
                        engine.rotate(
                            a.getString("docId"),
                            ints(a.getJSONArray("pages")),
                            a.getInt("degrees")
                        )
                    )
                    "insertBlank" -> describe(
                        engine.insertBlank(
                            a.getString("docId"),
                            a.getInt("after"),
                            a.getInt("count")
                        )
                    )
                    "crop" -> describe(
                        engine.crop(
                            a.getString("docId"),
                            ints(a.getJSONArray("pages")),
                            a.getDouble("left").toFloat(),
                            a.getDouble("top").toFloat(),
                            a.getDouble("right").toFloat(),
                            a.getDouble("bottom").toFloat()
                        )
                    )
                    "discard" -> {
                        val id = a.getString("docId")
                        reader.close(id)
                        engine.discard(id)
                        JSONObject.NULL
                    }
                    else -> throw PdfToolkitEngine.PdfOpException("BAD_ARGS", "Unknown operation")
                }
                reply(cb, JSONObject().put("ok", true).put("value", value))
            } catch (e: PdfToolkitEngine.PdfOpException) {
                reply(cb, JSONObject().put("ok", false).put("code", e.code).put("error", e.message))
            } catch (e: Exception) {
                reply(
                    cb,
                    JSONObject().put("ok", false).put("code", "IO").put("error", e.message ?: "Operation failed")
                )
            }
        }
    }

    @JavascriptInterface
    fun pickPdfs() {
        activity.runOnUiThread { launchMultiPicker() }
    }

    fun onPickedMany(uris: List<Uri>) {
        if (uris.isEmpty()) return
        io.execute {
            val out = JSONArray()
            for (uri in uris) {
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
                    val p = files.importUri(uri)
                    if (p.status != WorkFileStore.Status.OK) {
                        files.discard(p.docId)
                        emit("onError", JSONObject().put("status", p.status.name).put("name", name))
                        continue
                    }
                    out.put(describe(p.docId).put("name", name))
                } catch (_: Exception) {
                    emit(
                        "onError",
                        JSONObject().put("status", "CORRUPT").put("name", uri.lastPathSegment ?: "")
                    )
                }
            }
            if (out.length() > 0) {
                emit("onPicked", JSONObject().put("docs", out))
            }
        }
    }

    private fun emit(fn: String, o: JSONObject) =
        js("window.__organizer && window.__organizer.$fn(JSON.parse(${JSONObject.quote(o.toString())}))")

    @JavascriptInterface
    fun exportPdf(docId: String, displayName: String, cb: String) {
        io.execute {
            try {
                val src = files.fileFor(docId)
                    ?: throw PdfToolkitEngine.PdfOpException("NOT_FOUND", "Document no longer available.")
                val safe = displayName.replace(Regex("[\\\\/:*?\"<>|]"), "_").trim()
                    .ifEmpty { "document" }
                    .let { if (it.endsWith(".pdf", true)) it else "$it.pdf" }

                val uri: String = if (Build.VERSION.SDK_INT >= 29) {
                    val cv = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safe)
                        put(MediaStore.Downloads.MIME_TYPE, "application/pdf")
                        put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Tamify")
                        put(MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val u = activity.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv)
                        ?: error("Could not create output file")
                    activity.contentResolver.openOutputStream(u)!!.use { o ->
                        src.inputStream().use { it.copyTo(o) }
                    }
                    cv.clear()
                    cv.put(MediaStore.Downloads.IS_PENDING, 0)
                    activity.contentResolver.update(u, cv, null, null)
                    u.toString()
                } else {
                    @Suppress("DEPRECATION")
                    val dir = File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        "Tamify"
                    ).apply { mkdirs() }
                    var dest = File(dir, safe)
                    var n = 1
                    while (dest.exists()) {
                        dest = File(dir, "${safe.removeSuffix(".pdf")} (${n++}).pdf")
                    }
                    src.copyTo(dest)
                    Uri.fromFile(dest).toString()
                }
                reply(
                    cb,
                    JSONObject().put("ok", true).put("value", JSONObject().put("uri", uri).put("name", safe))
                )
            } catch (e: PdfToolkitEngine.PdfOpException) {
                reply(cb, JSONObject().put("ok", false).put("code", e.code).put("error", e.message))
            } catch (e: Exception) {
                reply(
                    cb,
                    JSONObject().put("ok", false).put("code", "IO").put("error", e.message ?: "Export failed")
                )
            }
        }
    }

    fun shutdown() {
        io.shutdownNow()
    }
}
