package com.tamify.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.PDPage
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle
import org.junit.Assert.assertEquals
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Instrumented test suite (device/emulator): PDFBox-Android requires an Android Context. */
@RunWith(AndroidJUnit4::class)
class PdfToolkitEngineTest {
    private lateinit var files: WorkFileStore
    private lateinit var eng: PdfToolkitEngine

    @Before
    fun setUp() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        PDFBoxResourceLoader.init(ctx)
        files = WorkFileStore(ctx)
        eng = PdfToolkitEngine(files)
    }

    /** Page i has width 100+i so identity survives any reshuffle. */
    private fun make(n: Int): String {
        val (id, f) = files.allocate()
        PDDocument().use { d ->
            (1..n).forEach { d.addPage(PDPage(PDRectangle(100f + it, 200f))) }
            d.save(f)
        }
        return id
    }

    private fun widths(id: String) =
        PDDocument.load(files.fileFor(id)!!).use { d -> d.pages.map { it.mediaBox.width.toInt() } }

    private fun fails(code: String, b: () -> Unit) = try {
        b()
        fail("expected $code")
    } catch (e: PdfToolkitEngine.PdfOpException) {
        assertEquals(code, e.code)
    }

    @Test
    fun deleteKeepsSourceIntact() {
        val a = make(5)
        val d = eng.deletePages(a, listOf(2, 4))
        assertEquals(listOf(101, 103, 105), widths(d))
        assertEquals(5, widths(a).size)
        fails("BAD_ARGS") { eng.deletePages(a, listOf(1, 2, 3, 4, 5)) }
        fails("BAD_ARGS") { eng.deletePages(a, listOf(6)) }
    }

    @Test
    fun assembleSupportsReorderAndDuplicates() {
        val a = make(5)
        assertEquals(listOf(103, 101), widths(eng.assemble(a, listOf(3, 1))))
        assertEquals(listOf(101, 102, 102, 103, 104, 105), widths(eng.assemble(a, listOf(1, 2, 2, 3, 4, 5))))
    }

    @Test
    fun mergeConcatenates() {
        assertEquals(listOf(101, 102, 103, 101, 102), widths(eng.merge(listOf(make(3), make(2)))))
    }

    @Test
    fun rotateIsCumulativeAndWraps() {
        val a = make(3)
        val r = eng.rotate(eng.rotate(a, listOf(1, 3), 90), listOf(1), 270)
        PDDocument.load(files.fileFor(r)!!).use { d ->
            assertEquals(listOf(0, 0, 90), d.pages.map { it.rotation })
        }
    }

    @Test
    fun insertBlankAtStartMiddleEnd() {
        val a = make(3)
        assertEquals(listOf(101, 101, 102, 103), widths(eng.insertBlank(a, 0, 1)))
        assertEquals(listOf(101, 102, 102, 102, 103), widths(eng.insertBlank(a, 2, 2)))
        assertEquals(4, widths(eng.insertBlank(a, 3, 1)).size)
        fails("BAD_ARGS") { eng.insertBlank(a, 9, 1) }
    }

    @Test
    fun cropMapsVisualInsetsThroughRotation() {
        val a = make(1)
        PDDocument.load(files.fileFor(eng.crop(a, listOf(1), 10f, 20f, 0f, 0f))!!).use { d ->
            val b = d.getPage(0).cropBox
            assertEquals(listOf(10f, 0f, 91f, 180f), listOf(b.lowerLeftX, b.lowerLeftY, b.width, b.height))
        }
        PDDocument.load(files.fileFor(eng.crop(eng.rotate(a, listOf(1), 90), listOf(1), 10f, 0f, 0f, 0f))!!).use { d ->
            val b = d.getPage(0).cropBox
            assertEquals(listOf(0f, 10f, 101f, 190f), listOf(b.lowerLeftX, b.lowerLeftY, b.width, b.height))
        }
        fails("BAD_ARGS") { eng.crop(a, listOf(1), 90f, 0f, 90f, 0f) }
    }

    @Test
    fun corruptInputReportsCorrupt() {
        val (id, f) = files.allocate()
        f.writeBytes(byteArrayOf(1, 2, 3))
        fails("CORRUPT") { eng.merge(listOf(id)) }
    }
}
