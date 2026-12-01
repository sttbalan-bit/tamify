package com.tamify.app

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

object TamifyFileHelper {

    data class SavedFileResult(
        val fileName: String,
        val mimeType: String,
        val shareableUri: Uri,
        val displayLocation: String
    )

    fun sanitizeFileName(rawName: String): String {
        val cleaned = rawName.trim()
            .replace(Regex("[/\\\\?%*:|\"<>\\x00-\\x1F]"), "_")
            .trim('_')
        return if (cleaned.isNotEmpty()) cleaned else "Tamify_Output_${System.currentTimeMillis()}"
    }

    fun inferMimeType(fileName: String, explicitMime: String? = null): String {
        if (!explicitMime.isNullOrBlank() && explicitMime != "application/octet-stream") {
            return explicitMime
        }
        val lower = fileName.lowercase()
        return when {
            lower.endsWith(".docx") -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            lower.endsWith(".xlsx") -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            lower.endsWith(".csv") -> "text/csv"
            lower.endsWith(".zip") -> "application/zip"
            lower.endsWith(".pdf") -> "application/pdf"
            lower.endsWith(".txt") -> "text/plain"
            lower.endsWith(".json") -> "application/json"
            else -> "application/octet-stream"
        }
    }

    fun stripDataUrlPrefix(base64OrDataUrl: String): String {
        val trimmed = base64OrDataUrl.trim()
        val commaIdx = trimmed.indexOf(',')
        return if (trimmed.startsWith("data:", ignoreCase = true) && commaIdx >= 0) {
            trimmed.substring(commaIdx + 1)
        } else {
            trimmed
        }
    }

    fun saveBytesToDownloads(
        context: Context,
        bytes: ByteArray,
        rawFileName: String,
        explicitMimeType: String?
    ): SavedFileResult {
        val safeName = sanitizeFileName(rawFileName)
        val mimeType = inferMimeType(safeName, explicitMimeType)

        // Always maintain a clean shareable copy in cache/shared for FileProvider Open/Share Intents
        val sharedDir = File(context.cacheDir, "shared").apply { mkdirs() }
        val cacheCopy = File(sharedDir, safeName)
        FileOutputStream(cacheCopy).use { it.write(bytes) }
        val shareUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            cacheCopy
        )

        var displayLocation = "Downloads/Tamify/$safeName"

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType)
                    put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Tamify")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                if (itemUri != null) {
                    resolver.openOutputStream(itemUri)?.use { out ->
                        out.write(bytes)
                    }
                    values.clear()
                    values.put(MediaStore.Downloads.IS_PENDING, 0)
                    resolver.update(itemUri, values, null, null)

                    // Query back resolved display name (handles auto-deduped names like file (1).docx)
                    try {
                        resolver.query(itemUri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                            ?.use { cursor ->
                                if (cursor.moveToFirst()) {
                                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                                    if (idx >= 0) {
                                        val actualName = cursor.getString(idx)
                                        if (!actualName.isNullOrBlank()) {
                                            displayLocation = "Downloads/Tamify/$actualName"
                                        }
                                    }
                                }
                            }
                    } catch (_: Exception) {
                        // Keep default displayLocation
                    }
                }
            } catch (_: Exception) {
                // Fallback to app-specific external downloads if MediaStore insert rejects MIME
                val fallbackDir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
                    ?: File(context.filesDir, "downloads").apply { mkdirs() }
                val outFile = File(fallbackDir, safeName)
                FileOutputStream(outFile).use { it.write(bytes) }
                displayLocation = outFile.absolutePath
            }
        } else {
            @Suppress("DEPRECATION")
            val downloadsDir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "Tamify"
            )
            if (!downloadsDir.exists()) {
                downloadsDir.mkdirs()
            }
            val targetDir = if (downloadsDir.canWrite()) {
                downloadsDir
            } else {
                context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
            }
            val outFile = File(targetDir, safeName)
            FileOutputStream(outFile).use { it.write(bytes) }
            displayLocation = outFile.absolutePath
        }

        return SavedFileResult(
            fileName = safeName,
            mimeType = mimeType,
            shareableUri = shareUri,
            displayLocation = displayLocation
        )
    }
}
