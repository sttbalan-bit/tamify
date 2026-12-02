package com.tamify.app

import android.content.Context
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.webkit.WebResourceResponse
import java.io.File
import java.io.FileInputStream
import java.util.UUID

/**
 * Streams URIs into cacheDir/work/<docId>.pdf in 64 KB chunks so large PDFs never pass through
 * Base64/WebView memory, probes validity/password state via PdfRenderer, and serves safe virtual
 * /work/<docId>.pdf responses.
 */
class WorkFileStore(private val context: Context) {
    private val workDir = File(context.cacheDir, "work").apply { mkdirs() }

    data class Probe(
        val docId: String,
        val pages: Int,
        val sizeBytes: Long,
        val status: Status
    )

    enum class Status { OK, NEEDS_PASSWORD, CORRUPT }

    /** Copies the picked or shared document URI into a temporary working file in 64 KB chunks. */
    fun importUri(uri: Uri, isCancelled: () -> Boolean = { false }): Probe {
        val docId = UUID.randomUUID().toString()
        val out = File(workDir, "$docId.pdf")
        try {
            val stream = context.contentResolver.openInputStream(uri)
                ?: return Probe(docId, 0, 0, Status.CORRUPT)
            stream.use { input ->
                out.outputStream().use { o ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        if (isCancelled()) {
                            out.delete()
                            error("cancelled")
                        }
                        val n = input.read(buf)
                        if (n < 0) break
                        o.write(buf, 0, n)
                    }
                }
            }
            return probe(docId, out)
        } catch (e: Exception) {
            out.delete()
            if (e.message == "cancelled") throw e
            return Probe(docId, 0, 0, Status.CORRUPT)
        }
    }

    private fun probe(docId: String, f: File): Probe = try {
        ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
            val renderer = PdfRenderer(pfd)
            try {
                Probe(docId, renderer.pageCount, f.length(), Status.OK)
            } finally {
                renderer.close()
            }
        }
    } catch (_: SecurityException) {
        f.delete()
        Probe(docId, 0, 0, Status.NEEDS_PASSWORD)
    } catch (_: Exception) {
        f.delete()
        Probe(docId, 0, 0, Status.CORRUPT)
    }

    fun fileFor(docId: String): File? {
        if (!Regex("^[0-9a-f-]{36}$").matches(docId)) return null
        return File(workDir, "$docId.pdf").takeIf { it.exists() }
    }

    /** Reserves a new work-file slot for PDF operation outputs; caller creates the file. */
    fun allocate(): Pair<String, File> {
        val id = UUID.randomUUID().toString()
        return id to File(workDir, "$id.pdf")
    }

    fun discard(docId: String) {
        fileFor(docId)?.delete()
    }

    /** Serves /work/<docId>.pdf requests via WebViewAssetLoader with UUID traversal protection. */
    fun handleWebRequest(path: String): WebResourceResponse? {
        val id = path.removePrefix("/work/").removeSuffix(".pdf")
        val f = fileFor(id) ?: return null
        return WebResourceResponse("application/pdf", null, FileInputStream(f))
    }

    fun purgeOlderThan(ms: Long) {
        workDir.listFiles()?.forEach {
            if (System.currentTimeMillis() - it.lastModified() > ms) {
                it.delete()
            }
        }
    }
}
