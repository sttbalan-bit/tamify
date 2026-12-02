package com.tamify.app

import com.tom_roush.pdfbox.io.MemoryUsageSetting
import com.tom_roush.pdfbox.multipdf.PDFMergerUtility
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.PDPage
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import java.io.File
import java.io.IOException

/**
 * Organizer operations on PDFBox-Android. Every operation reads existing work files and writes a
 * NEW work file (non-destructive; undo simply points back to the previous docId).
 * Call PDFBoxResourceLoader.init(applicationContext) once before invoking any method.
 * Uses setupTempFileOnly() to keep heap bounded for large PDFs.
 */
class PdfToolkitEngine(private val files: WorkFileStore) {

    class PdfOpException(val code: String, message: String) : Exception(message)

    private fun mem() = MemoryUsageSetting.setupTempFileOnly()

    private inline fun <T> guard(block: () -> T): T = try {
        block()
    } catch (e: PdfOpException) {
        throw e
    } catch (_: InvalidPasswordException) {
        throw PdfOpException("NEEDS_PASSWORD", "This PDF is password-protected.")
    } catch (e: IOException) {
        throw PdfOpException("CORRUPT", e.message ?: "The PDF could not be read.")
    } catch (_: OutOfMemoryError) {
        throw PdfOpException("IO", "Not enough memory for this operation.")
    }

    private fun src(docId: String): File =
        files.fileFor(docId) ?: throw PdfOpException("NOT_FOUND", "Document no longer available.")

    private fun load(docId: String): PDDocument = PDDocument.load(src(docId), mem())

    /** Validates 1-based page numbers against [total] and returns deduplicated sorted 0-based indices. */
    private fun zeroBased(pages: List<Int>, total: Int): List<Int> {
        if (pages.isEmpty()) throw PdfOpException("BAD_ARGS", "No pages selected.")
        pages.firstOrNull { it < 1 || it > total }?.let {
            throw PdfOpException("BAD_ARGS", "Page $it is outside 1–$total.")
        }
        return pages.map { it - 1 }.distinct().sorted()
    }

    /** Executes [edit] on a loaded copy and saves the result to a new work file. */
    private fun editCopy(docId: String, edit: (PDDocument) -> Unit): String = guard {
        val (id, out) = files.allocate()
        try {
            load(docId).use { doc ->
                edit(doc)
                doc.save(out)
            }
        } catch (t: Throwable) {
            out.delete()
            throw t
        }
        id
    }

    fun merge(docIds: List<String>): String = guard {
        if (docIds.isEmpty()) throw PdfOpException("BAD_ARGS", "Nothing to merge.")
        val (id, out) = files.allocate()
        try {
            PDFMergerUtility().apply {
                docIds.forEach { addSource(src(it)) }
                destinationFileName = out.absolutePath
                mergeDocuments(mem())
            }
        } catch (t: Throwable) {
            out.delete()
            throw t
        }
        id
    }

    /** Builds a new document from 1-based source [order] (duplicates allowed). */
    fun assemble(docId: String, order: List<Int>): String = guard {
        val (id, out) = files.allocate()
        try {
            load(docId).use { source ->
                zeroBased(order, source.numberOfPages)
                PDDocument(mem()).use { dst ->
                    order.forEach { dst.importPage(source.getPage(it - 1)) }
                    dst.save(out)
                }
            }
        } catch (t: Throwable) {
            out.delete()
            throw t
        }
        id
    }

    fun deletePages(docId: String, pages: List<Int>): String = editCopy(docId) { doc ->
        val idx = zeroBased(pages, doc.numberOfPages)
        if (idx.size >= doc.numberOfPages) {
            throw PdfOpException("BAD_ARGS", "Cannot delete every page.")
        }
        idx.asReversed().forEach { doc.removePage(it) }
    }

    fun rotate(docId: String, pages: List<Int>, degrees: Int): String {
        if (degrees !in listOf(90, 180, 270)) {
            throw PdfOpException("BAD_ARGS", "Rotation must be 90, 180 or 270.")
        }
        return editCopy(docId) { doc ->
            zeroBased(pages, doc.numberOfPages).forEach {
                val p = doc.getPage(it)
                p.rotation = ((p.rotation + degrees) % 360 + 360) % 360
            }
        }
    }

    /** Inserts [count] blank pages after 1-based [after] (0 = at start), matching neighbour size. */
    fun insertBlank(docId: String, after: Int, count: Int): String = editCopy(docId) { doc ->
        val n = doc.numberOfPages
        if (after !in 0..n || count !in 1..100) {
            throw PdfOpException("BAD_ARGS", "Bad blank-page request.")
        }
        val ref = doc.getPage((after - 1).coerceAtLeast(0))
        val box = ref.mediaBox
        repeat(count) { i ->
            val blank = PDPage(PDRectangle(box.width, box.height)).also { it.rotation = ref.rotation }
            if (after + i == 0) {
                doc.pages.insertBefore(blank, doc.getPage(0))
            } else {
                doc.pages.insertAfter(blank, doc.getPage(after + i - 1))
            }
        }
    }

    /** Crops pages using visual edge insets in points, adjusted for each page's /Rotate. */
    fun crop(
        docId: String,
        pages: List<Int>,
        left: Float,
        top: Float,
        right: Float,
        bottom: Float
    ): String {
        if (listOf(left, top, right, bottom).any { it < 0f || it.isNaN() }) {
            throw PdfOpException("BAD_ARGS", "Insets must be >= 0.")
        }
        return editCopy(docId) { doc ->
            zeroBased(pages, doc.numberOfPages).forEach { i ->
                val p = doc.getPage(i)
                val box = p.cropBox
                val (uL, uT, uR, uB) = when (((p.rotation % 360) + 360) % 360) {
                    90 -> listOf(top, right, bottom, left)
                    180 -> listOf(right, bottom, left, top)
                    270 -> listOf(bottom, left, top, right)
                    else -> listOf(left, top, right, bottom)
                }
                val w = box.width - uL - uR
                val h = box.height - uT - uB
                if (w < 36f || h < 36f) {
                    throw PdfOpException("BAD_ARGS", "Crop leaves less than 0.5 inch.")
                }
                p.cropBox = PDRectangle(box.lowerLeftX + uL, box.lowerLeftY + uB, w, h)
            }
        }
    }

    fun discard(docId: String) = files.discard(docId)
}
