package com.balamwifi

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.balamwifi.data.BalamApi
import com.balamwifi.data.PlaceFilters
import com.balamwifi.data.SpeedFilter
import com.balamwifi.data.createHttpClient
import com.balamwifi.ui.HomeScreen
import com.balamwifi.ui.HomeViewModel
import com.balamwifi.ui.PlaceDetailScreen
import com.balamwifi.ui.PlaceDetailViewModel
import com.balamwifi.ui.PlacesScreen
import com.balamwifi.ui.PlacesViewModel
import com.balamwifi.ui.theme.BalamTheme
import kotlinx.serialization.Serializable

@Serializable
object HomeRoute

@Serializable
data class PlacesRoute(
    val query: String = "",
    val category: String? = null,
    val speed: String? = null,
    val outlets: Boolean = false,
    val open24: Boolean = false,
) {
    fun toFilters() = PlaceFilters(query, category, SpeedFilter.fromApiValue(speed), outlets, open24)

    companion object {
        fun from(filters: PlaceFilters) = PlacesRoute(
            query = filters.query,
            category = filters.category,
            speed = filters.speed?.apiValue,
            outlets = filters.outlets,
            open24 = filters.open24,
        )
    }
}

@Serializable
data class PlaceRoute(val id: Int)

/**
 * Titik masuk UI bersama untuk Android dan iOS.
 * [apiBaseUrl] adalah alamat server BE, misalnya http://10.0.2.2:8787 dari emulator.
 */
@Composable
fun App(apiBaseUrl: String) {
    val client = remember { createHttpClient() }
    DisposableEffect(client) { onDispose { client.close() } }
    val api = remember(apiBaseUrl) { BalamApi(client, apiBaseUrl) }

    BalamTheme {
        val navController = rememberNavController()
        val backStackEntry by navController.currentBackStackEntryAsState()
        val destination = backStackEntry?.destination
        val onHome = destination?.hasRoute<HomeRoute>() == true
        val onPlaces = destination?.hasRoute<PlacesRoute>() == true

        fun openPlaces(filters: PlaceFilters) {
            navController.navigate(PlacesRoute.from(filters)) {
                popUpTo(navController.graph.findStartDestination().id) { saveState = false }
                launchSingleTop = false
            }
        }

        Scaffold(
            containerColor = MaterialTheme.colorScheme.background,
            bottomBar = {
                // Bar bawah hanya di dua layar utama; halaman detail memakai tombol kembali.
                if (onHome || onPlaces) {
                    NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                        val itemColors = NavigationBarItemDefaults.colors(
                            indicatorColor = MaterialTheme.colorScheme.surfaceVariant,
                        )
                        NavigationBarItem(
                            selected = onHome,
                            onClick = {
                                navController.navigate(HomeRoute) {
                                    popUpTo(navController.graph.findStartDestination().id) { inclusive = false }
                                    launchSingleTop = true
                                }
                            },
                            icon = { Icon(Icons.Filled.Home, contentDescription = null) },
                            label = { Text("Beranda") },
                            colors = itemColors,
                        )
                        NavigationBarItem(
                            selected = onPlaces,
                            onClick = { if (!onPlaces) openPlaces(PlaceFilters()) },
                            icon = { Icon(Icons.Filled.Search, contentDescription = null) },
                            label = { Text("Cari WiFi") },
                            colors = itemColors,
                        )
                    }
                }
            },
        ) { padding ->
            NavHost(navController = navController, startDestination = HomeRoute) {
                composable<HomeRoute> {
                    HomeScreen(
                        viewModel = viewModel { HomeViewModel(api) },
                        contentPadding = padding,
                        onSearch = ::openPlaces,
                        onOpenPlace = { navController.navigate(PlaceRoute(it)) },
                    )
                }
                composable<PlacesRoute> { entry ->
                    val route = entry.toRoute<PlacesRoute>()
                    PlacesScreen(
                        viewModel = viewModel { PlacesViewModel(api, route.toFilters()) },
                        contentPadding = padding,
                        onOpenPlace = { navController.navigate(PlaceRoute(it)) },
                    )
                }
                composable<PlaceRoute> { entry ->
                    val route = entry.toRoute<PlaceRoute>()
                    PlaceDetailScreen(
                        viewModel = viewModel { PlaceDetailViewModel(api, route.id) },
                        onBack = { navController.popBackStack() },
                        onOpenPlace = { navController.navigate(PlaceRoute(it)) },
                    )
                }
            }
        }
    }
}
