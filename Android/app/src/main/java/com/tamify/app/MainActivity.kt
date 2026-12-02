package com.tamify.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.speech.RecognizerIntent
import android.util.Base64
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import com.google.android.material.snackbar.Snackbar
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var bridge: TamifyBridge
    private lateinit var pdfReaderManager: PdfReaderManager
    private lateinit var readerBridge: ReaderBridge
    private lateinit var pdfToolkitEngine: PdfToolkitEngine
    private lateinit var pdfOpBridge: PdfOpBridge
    private lateinit var rootContainer: FrameLayout
    private val ioExecutor = Executors.newSingleThreadExecutor()

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var cameraPhotoUri: Uri? = null
    private var pendingWebRtcPermission: PermissionRequest? = null

    private var pageLoaded = false
    private val pendingScripts = mutableListOf<String>()

    private var pendingVoiceRequestId: String? = null

    private val voiceLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val requestId = pendingVoiceRequestId ?: return@registerForActivityResult
            pendingVoiceRequestId = null
            val text = result.data
                ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()
                .orEmpty()
            val payload = JSONObject().apply {
                put("id", requestId)
                put("text", text)
                if (result.resultCode != Activity.RESULT_OK || text.isEmpty()) put("error", "cancelled")
            }
            runInWebView("window.onAndroidVoiceResult && window.onAndroidVoiceResult($payload);")
        }

    /** Launches the system speech recognizer (Tamil by default) and returns the text to JS. */
    fun startVoiceInput(requestId: String, languageTag: String, prompt: String) {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, languageTag)
            putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            // Uses an installed offline Tamil language pack when available.
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        }
        try {
            pendingVoiceRequestId = requestId
            voiceLauncher.launch(intent)
        } catch (_: Exception) {
            pendingVoiceRequestId = null
            val payload = JSONObject().apply {
                put("id", requestId)
                put("text", "")
                put("error", "unavailable")
            }
            runInWebView("window.onAndroidVoiceResult && window.onAndroidVoiceResult($payload);")
        }
    }

    private val readerPickerLauncher =
        registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            uri?.let { readerBridge.onPicked(it) }
        }

    private val multiPdfPickerLauncher =
        registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
            pdfOpBridge.onPickedMany(uris)
        }

    private val cameraPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val req = pendingWebRtcPermission
            pendingWebRtcPermission = null
            if (req != null) {
                if (granted) {
                    req.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                } else {
                    req.deny()
                }
            }
        }

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = filePathCallback
            filePathCallback = null
            if (callback == null) return@registerForActivityResult

            if (result.resultCode != Activity.RESULT_OK) {
                callback.onReceiveValue(null)
                return@registerForActivityResult
            }

            val data = result.data
            val uris = mutableListOf<Uri>()

            if (data?.clipData != null) {
                val count = data.clipData!!.itemCount
                for (i in 0 until count) {
                    data.clipData!!.getItemAt(i)?.uri?.let { uris.add(it) }
                }
            } else if (data?.data != null) {
                uris.add(data.data!!)
            } else if (cameraPhotoUri != null) {
                uris.add(cameraPhotoUri!!)
            }

            cameraPhotoUri = null
            callback.onReceiveValue(if (uris.isNotEmpty()) uris.toTypedArray() else null)
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        rootContainer = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(ContextCompat.getColor(this@MainActivity, R.color.tamify_bg))
        }

        bridge = TamifyBridge(this)

        val workFiles = WorkFileStore(this).also { it.purgeOlderThan(24L * 3600 * 1000) }
        PDFBoxResourceLoader.init(applicationContext)
        pdfReaderManager = PdfReaderManager(workFiles)
        pdfToolkitEngine = PdfToolkitEngine(workFiles)
        val localStore = TamifyLocalStore(File(filesDir, "tamify_index.json"))

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/work/", pdfReaderManager.pathHandler())
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(ContextCompat.getColor(this@MainActivity, R.color.tamify_bg))

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                mediaPlaybackRequiresUserGesture = false
                useWideViewPort = true
                loadWithOverviewMode = true
                builtInZoomControls = false
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            }

            addJavascriptInterface(bridge, "TamifyAndroid")
            readerBridge = ReaderBridge(this@MainActivity, this, workFiles, pdfReaderManager, localStore).also { rb ->
                rb.launchPicker = { readerPickerLauncher.launch(arrayOf("application/pdf")) }
            }
            addJavascriptInterface(readerBridge, "TamifyReader")
            pdfOpBridge = PdfOpBridge(this@MainActivity, this, workFiles, pdfReaderManager, pdfToolkitEngine).also { pb ->
                pb.launchMultiPicker = { multiPdfPickerLauncher.launch(arrayOf("application/pdf")) }
            }
            addJavascriptInterface(pdfOpBridge, "TamifyPdf")

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    val host = request.url.host ?: ""
                    if (host == "appassets.androidplatform.net") {
                        val response = assetLoader.shouldInterceptRequest(request.url)
                        val path = request.url.path?.lowercase() ?: ""
                        if (response != null && (path.endsWith(".mjs") || path.endsWith(".js"))) {
                            response.mimeType = "application/javascript"
                        }
                        return response
                    }
                    return super.shouldInterceptRequest(view, request)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val url = request.url
                    val scheme = url.scheme ?: ""
                    val host = url.host ?: ""
                    if (host == "appassets.androidplatform.net") {
                        return false
                    }
                    if (scheme == "http" || scheme == "https") {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, url))
                        } catch (_: Exception) {}
                        return true
                    }
                    return false
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    pageLoaded = true
                    val queued = pendingScripts.toList()
                    pendingScripts.clear()
                    queued.forEach { script -> webView.evaluateJavascript(script, null) }
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) {
                    runOnUiThread {
                        // Only our own bundled page may use the camera, and only the camera.
                        val fromApp = request.origin?.host == "appassets.androidplatform.net"
                        val wantsCamera = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                        if (!fromApp || !wantsCamera) {
                            request.deny()
                        } else if (ContextCompat.checkSelfPermission(
                                this@MainActivity,
                                Manifest.permission.CAMERA
                            ) != PackageManager.PERMISSION_GRANTED
                        ) {
                            pendingWebRtcPermission = request
                            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                        } else {
                            request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                        }
                    }
                }

                override fun onShowFileChooser(
                    webView: WebView,
                    filePathCallback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams
                ): Boolean {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = filePathCallback

                    val allowMultiple = fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE

                    // Prepare native Camera snap intent
                    var captureIntent: Intent? = null
                    try {
                        val photosDir = File(cacheDir, "camera").apply { mkdirs() }
                        val photoFile = File(photosDir, "tamify_scan_${System.currentTimeMillis()}.jpg")
                        cameraPhotoUri = FileProvider.getUriForFile(
                            this@MainActivity,
                            "${packageName}.fileprovider",
                            photoFile
                        )
                        captureIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                            putExtra(MediaStore.EXTRA_OUTPUT, cameraPhotoUri)
                            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                        }
                    } catch (_: Exception) {
                        cameraPhotoUri = null
                    }

                    // Launch camera directly when HTML input specifies capture="environment"
                    if (fileChooserParams.isCaptureEnabled && captureIntent != null) {
                        try {
                            fileChooserLauncher.launch(captureIntent)
                            return true
                        } catch (_: Exception) {
                            // Fall through to general file chooser if camera activity unavailable
                        }
                    }

                    // Document / Image / PDF / Text picker
                    val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                        putExtra(
                            Intent.EXTRA_MIME_TYPES,
                            arrayOf("application/pdf", "image/*", "text/plain")
                        )
                        if (allowMultiple) {
                            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                        }
                    }

                    val chooserIntent = Intent(Intent.ACTION_CHOOSER).apply {
                        putExtra(Intent.EXTRA_INTENT, contentIntent)
                        putExtra(Intent.EXTRA_TITLE, "Select Tamil Document / Scan")
                        if (captureIntent != null) {
                            putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(captureIntent))
                        }
                    }

                    try {
                        fileChooserLauncher.launch(chooserIntent)
                    } catch (_: Exception) {
                        this@MainActivity.filePathCallback = null
                        return false
                    }
                    return true
                }
            }
        }

        rootContainer.addView(webView)
        setContentView(rootContainer)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        handleIncomingIntent(intent)
        webView.loadUrl("https://appassets.androidplatform.net/index.html")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onDestroy() {
        ioExecutor.shutdownNow()
        bridge.shutdown()
        if (::readerBridge.isInitialized) readerBridge.shutdown()
        if (::pdfOpBridge.isInitialized) pdfOpBridge.shutdown()
        if (::pdfReaderManager.isInitialized) pdfReaderManager.closeAll()
        super.onDestroy()
    }

    fun showSavedFileSnackbar(saved: TamifyFileHelper.SavedFileResult) {
        val snackbar = Snackbar.make(
            rootContainer,
            "Saved to ${saved.displayLocation}",
            Snackbar.LENGTH_LONG
        )
        snackbar.setAction("Open") {
            openSavedFile(saved)
        }
        snackbar.show()
    }

    fun notifyWebViewFileSaved(saved: TamifyFileHelper.SavedFileResult) {
        val payload = JSONObject().apply {
            put("fileName", saved.fileName)
            put("displayLocation", saved.displayLocation)
            put("mimeType", saved.mimeType)
            put("savedAt", System.currentTimeMillis())
        }
        dispatchScript("window.onAndroidFileSaved && window.onAndroidFileSaved($payload);")
    }

    private fun openSavedFile(saved: TamifyFileHelper.SavedFileResult) {
        try {
            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(saved.shareableUri, saved.mimeType)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            if (viewIntent.resolveActivity(packageManager) != null) {
                startActivity(Intent.createChooser(viewIntent, "Open ${saved.fileName}"))
                return
            }
        } catch (_: Exception) {
            // Fall through to share sheet if no viewer is installed
        }

        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = saved.mimeType
            putExtra(Intent.EXTRA_STREAM, saved.shareableUri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivity(Intent.createChooser(shareIntent, "Open or Share ${saved.fileName}"))
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        val action = intent.action ?: return

        if (action == Intent.ACTION_SEND) {
            val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
            val streamUri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                intent.getParcelableExtra(Intent.EXTRA_STREAM)
            }

            if (streamUri != null) {
                val resolvedMime = intent.type ?: contentResolver.getType(streamUri)
                if (resolvedMime?.contains("pdf", ignoreCase = true) == true) {
                    readerBridge.onPicked(streamUri)
                } else {
                    dispatchSharedUriToWebView(streamUri, intent.type)
                }
            } else if (!sharedText.isNullOrBlank()) {
                val payload = JSONObject().apply {
                    put("name", "Shared_Text.txt")
                    put("mimeType", "text/plain")
                    put("rawText", sharedText)
                }
                dispatchScript("window.onAndroidSharedFile && window.onAndroidSharedFile($payload);")
            }
        } else if (action == Intent.ACTION_VIEW && intent.data != null) {
            readerBridge.onPicked(intent.data!!)
        }
    }

    private fun dispatchSharedUriToWebView(uri: Uri, fallbackMime: String?) {
        ioExecutor.execute {
            try {
                val mime = contentResolver.getType(uri) ?: fallbackMime ?: "application/pdf"
                val name = queryDisplayName(uri) ?: "Shared_Document"
                val declaredSize = querySize(uri)
                if (declaredSize != null && declaredSize > MAX_SHARED_BYTES) {
                    showTooLargeToast()
                    return@execute
                }
                // Read with a hard cap so an unknown/lying size can't exhaust memory.
                val bytes = contentResolver.openInputStream(uri)?.use { input ->
                    val out = java.io.ByteArrayOutputStream()
                    val buf = ByteArray(64 * 1024)
                    var total = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        total += n
                        if (total > MAX_SHARED_BYTES) return@use null
                        out.write(buf, 0, n)
                    }
                    out.toByteArray()
                }
                if (bytes == null) {
                    showTooLargeToast()
                    return@execute
                }
                val base64 = Base64.encodeToString(bytes, Base64.NO_WRAP)

                val payload = JSONObject().apply {
                    put("name", name)
                    put("mimeType", mime)
                    put("base64Data", base64)
                }
                runOnUiThread {
                    dispatchScript("window.onAndroidSharedFile && window.onAndroidSharedFile($payload);")
                }
            } catch (_: Exception) {}
        }
    }

    private fun showTooLargeToast() {
        runOnUiThread {
            Toast.makeText(this, "Shared file exceeds 25 MB limit", Toast.LENGTH_LONG).show()
        }
    }

    private fun querySize(uri: Uri): Long? {
        return try {
            contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (idx >= 0 && !cursor.isNull(idx)) cursor.getLong(idx) else null
                } else null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun queryDisplayName(uri: Uri): String? {
        return try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) cursor.getString(idx) else null
                } else null
            }
        } catch (_: Exception) {
            null
        }
    }

    fun runInWebView(js: String) {
        if (pageLoaded) {
            webView.evaluateJavascript(js, null)
        } else {
            pendingScripts.add(js)
        }
    }

    private fun dispatchScript(js: String) = runInWebView(js)

    companion object {
        private const val MAX_SHARED_BYTES = 25 * 1024 * 1024 // 25 MB safety limit
    }
}
