package com.tamify.app

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.util.LruCache
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File

/**
 * Native page renderer backed by Android PdfRenderer. One PdfRenderer is kept per open doc and
 * guarded by `lock` because PdfRenderer only allows a single open Page at a time.
 */
class PdfReaderManager(private val store: WorkFileStore) {

    private class Open(val pfd: ParcelFileDescriptor, val renderer: PdfRenderer)

    private val docs = HashMap<String, Open>()
    private val lock = Any()

    // JPEG bytes cache capped at 24 MB.
    private val cache = object : LruCache<String, ByteArray>(24 * 1024 * 1024) {
        override fun sizeOf(key: String, value: ByteArray) = value.size
    }

    fun open(docId: String): Boolean = synchronized(lock) {
        if (docs.containsKey(docId)) return true
        val f: File = store.fileFor(docId) ?: return false
        return try {
            val pfd = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)
            docs[docId] = Open(pfd, PdfRenderer(pfd))
            true
        } catch (_: Exception) {
            false
        }
    }

    fun close(docId: String) = synchronized(lock) {
        docs.remove(docId)?.let {
            runCatching { it.renderer.close(); it.pfd.close() }
        }
        cache.snapshot().keys.filter { it.startsWith("$docId/") }.forEach { cache.remove(it) }
    }

    fun closeAll() = synchronized(lock) {
        docs.keys.toList().forEach { close(it) }
    }

    /** Page sizes in PDF points so the WebView reserves exact heights before images load. */
    fun pageSizes(docId: String): List<Pair<Int, Int>>? = synchronized(lock) {
        val r = docs[docId]?.renderer ?: return null
        (0 until r.pageCount).map { i ->
            val page = r.openPage(i)
            try {
                page.width to page.height
            } finally {
                page.close()
            }
        }
    }

    /** Renders 0-based page [index] into JPEG bytes scaled to [widthPx]. */
    fun renderJpeg(docId: String, index: Int, widthPx: Int, quality: Int = 85): ByteArray? {
        val w = widthPx.coerceIn(64, 4096)
        val key = "$docId/$index/$w"
        cache.get(key)?.let { return it }
        synchronized(lock) {
            cache.get(key)?.let { return it }
            val r = docs[docId]?.renderer ?: return null
            if (index !in 0 until r.pageCount) return null
            val page = r.openPage(index)
            try {
                val h = (w.toLong() * page.height / page.width.coerceAtLeast(1)).toInt().coerceAtLeast(1)
                val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                try {
                    bmp.eraseColor(Color.WHITE)
                    page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    val out = ByteArrayOutputStream((w * h / 8).coerceAtLeast(1024))
                    bmp.compress(Bitmap.CompressFormat.JPEG, quality, out)
                    return out.toByteArray().also { cache.put(key, it) }
                } finally {
                    bmp.recycle()
                }
            } finally {
                page.close()
            }
        }
    }

    /**
     * Mounts /work/<docId>.pdf and /work/<docId>/page/<n>/<width>.jpg (1-based page).
     */
    fun pathHandler() = WebViewAssetLoader.PathHandler { path ->
        val page = Regex("^([0-9a-f-]{36})/page/(\\d+)/(\\d+)\\.jpg$").matchEntire(path)
        when {
            page != null -> {
                val (id, n, w) = page.destructured
                renderJpeg(id, n.toInt() - 1, w.toInt())?.let {
                    WebResourceResponse("image/jpeg", null, ByteArrayInputStream(it))
                        .also { resp -> resp.responseHeaders = mapOf("Cache-Control" to "private, max-age=3600") }
                }
            }
            path.endsWith(".pdf") -> store.handleWebRequest("/work/$path")
            else -> null
        }
    }
}
