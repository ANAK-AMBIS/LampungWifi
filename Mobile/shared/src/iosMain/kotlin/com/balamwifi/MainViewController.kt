package com.balamwifi

import androidx.compose.ui.window.ComposeUIViewController

/**
 * Dipanggil dari iosApp/iosApp/ContentView.swift.
 * Simulator iOS bisa memanggil server BE di komputer yang sama lewat localhost.
 */
fun MainViewController(apiBaseUrl: String = "http://localhost:8787") =
    ComposeUIViewController { App(apiBaseUrl = apiBaseUrl) }
