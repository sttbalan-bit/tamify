package com.tamify.app

import org.junit.Assert.assertEquals
import org.junit.Test

class TamifyFileHelperTest {

    @Test
    fun testSanitizeFileNamePreservesTamilAndReplacesIllegalChars() {
        val raw = "தமிழ்_அரசாணை/1986:file*name?.docx"
        val sanitized = TamifyFileHelper.sanitizeFileName(raw)
        assertEquals("தமிழ்_அரசாணை_1986_file_name_.docx", sanitized)
    }

    @Test
    fun testInferMimeTypeForTamifyExports() {
        assertEquals(
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            TamifyFileHelper.inferMimeType("document_TAU_Marutham.docx")
        )
        assertEquals("application/zip", TamifyFileHelper.inferMimeType("batch_export.zip"))
        assertEquals("application/pdf", TamifyFileHelper.inferMimeType("gazette_1968.pdf"))
        assertEquals("text/plain", TamifyFileHelper.inferMimeType("unicode_text.txt"))
    }

    @Test
    fun testStripDataUrlPrefix() {
        val dataUrl = "data:application/pdf;base64,SGVsbG8="
        assertEquals("SGVsbG8=", TamifyFileHelper.stripDataUrlPrefix(dataUrl))
        assertEquals("SGVsbG8=", TamifyFileHelper.stripDataUrlPrefix("SGVsbG8="))
    }
}
