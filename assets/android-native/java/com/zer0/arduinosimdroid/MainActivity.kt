package com.zer0.arduinosimdroid

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.webkit.PermissionRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import com.getcapacitor.BridgeActivity
import com.getcapacitor.BridgeWebChromeClient

class MainActivity : BridgeActivity() {
    private var pendingWebPermissionRequest: PermissionRequest? = null

    private val webPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val pending = pendingWebPermissionRequest
        pendingWebPermissionRequest = null
        if (pending != null) {
            val allGranted = results.values.all { it }
            runOnUiThread {
                try {
                    if (allGranted) {
                        pending.grant(pending.resources)
                    } else {
                        pending.deny()
                    }
                } catch (_: Exception) {
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(BluetoothRemotePlugin::class.java)
        registerPlugin(AppUpdaterPlugin::class.java)
        super.onCreate(savedInstanceState)

        bridge?.webView?.let { webView ->
            try {
                webView.settings.mediaPlaybackRequiresUserGesture = false
            } catch (_: Exception) {
            }

            webView.webChromeClient = object : BridgeWebChromeClient(bridge) {
                override fun onPermissionRequest(request: PermissionRequest?) {
                    if (request == null) return
                    val resources = request.resources ?: emptyArray()
                    val needed = mutableListOf<String>()

                    if (resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                        if (ContextCompat.checkSelfPermission(
                                this@MainActivity,
                                Manifest.permission.RECORD_AUDIO
                            ) != PackageManager.PERMISSION_GRANTED
                        ) {
                            needed.add(Manifest.permission.RECORD_AUDIO)
                        }
                    }
                    if (resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                        if (ContextCompat.checkSelfPermission(
                                this@MainActivity,
                                Manifest.permission.CAMERA
                            ) != PackageManager.PERMISSION_GRANTED
                        ) {
                            needed.add(Manifest.permission.CAMERA)
                        }
                    }

                    if (needed.isEmpty()) {
                        runOnUiThread {
                            try {
                                request.grant(resources)
                            } catch (_: Exception) {
                            }
                        }
                    } else {
                        pendingWebPermissionRequest?.let { prev ->
                            try {
                                prev.deny()
                            } catch (_: Exception) {
                            }
                        }
                        pendingWebPermissionRequest = request
                        webPermissionLauncher.launch(needed.toTypedArray())
                    }
                }
            }
        }
    }
}
