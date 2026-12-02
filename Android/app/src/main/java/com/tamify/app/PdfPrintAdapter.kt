package com.tamify.app

import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

/** Prints the original PDF bytes at native vector quality via Android's PrintManager. */
class PdfPrintAdapter(private val src: File, private val name: String) : PrintDocumentAdapter() {
    override fun onLayout(
        oldAttributes: PrintAttributes?,
        newAttributes: PrintAttributes?,
        cancel: CancellationSignal?,
        cb: LayoutResultCallback,
        extras: Bundle?
    ) {
        if (cancel?.isCanceled == true) {
            cb.onLayoutCancelled()
            return
        }
        cb.onLayoutFinished(
            PrintDocumentInfo.Builder(name)
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                .setPageCount(PrintDocumentInfo.PAGE_COUNT_UNKNOWN)
                .build(),
            true
        )
    }

    override fun onWrite(
        pages: Array<out PageRange>?,
        dest: ParcelFileDescriptor,
        cancel: CancellationSignal?,
        cb: WriteResultCallback
    ) {
        try {
            FileInputStream(src).use { input ->
                FileOutputStream(dest.fileDescriptor).use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        if (cancel?.isCanceled == true) {
                            cb.onWriteCancelled()
                            return
                        }
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                    }
                }
            }
            cb.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
        } catch (e: Exception) {
            cb.onWriteFailed(e.message)
        }
    }
}
