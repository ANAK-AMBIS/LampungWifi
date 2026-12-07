package com.balamwifi.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.balamwifi.data.Labels
import com.balamwifi.data.Place
import com.balamwifi.data.Review
import com.balamwifi.data.WifiCredential
import com.balamwifi.data.formatDate
import com.balamwifi.data.formatNumber
import com.balamwifi.data.formatRating
import com.balamwifi.ui.theme.BalamColors

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlaceDetailScreen(
    viewModel: PlaceDetailViewModel,
    onBack: () -> Unit,
    onOpenPlace: (Int) -> Unit,
) {
    val state by viewModel.place.collectAsState()
    val title = (state as? LoadState.Ready)?.data?.name ?: "Detail tempat"

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Kembali")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
    ) { padding ->
        when (val current = state) {
            LoadState.Loading -> LoadingBlock("Memuat detail tempat...", Modifier.padding(padding))
            is LoadState.Error -> ErrorBlock(
                current.message,
                onRetry = viewModel::load,
                modifier = Modifier.padding(padding).padding(16.dp),
            )
            is LoadState.Ready -> PlaceDetailContent(current.data, padding, onOpenPlace)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PlaceDetailContent(place: Place, padding: PaddingValues, onOpenPlace: (Int) -> Unit) {
    val uriHandler = LocalUriHandler.current

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 16.dp,
            end = 16.dp,
            top = padding.calculateTopPadding(),
            bottom = padding.calculateBottomPadding() + 32.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Kepala halaman: blok warna tempat dengan angka kecepatan sebagai titik fokus.
        item {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(BalamColors.tone(place.imageTone), MaterialTheme.shapes.large)
                    .padding(20.dp),
            ) {
                Text(
                    "${Labels.category(place.category)} · ${place.district}",
                    style = MaterialTheme.typography.labelLarge,
                    color = BalamColors.OnEspresso,
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    place.name,
                    style = MaterialTheme.typography.headlineMedium,
                    color = BalamColors.OnEspresso,
                    modifier = Modifier.semantics { heading() },
                )
                Spacer(Modifier.height(20.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                    Metric("Unduh", place.wifiSpeedMbps?.let { "${formatNumber(it)} Mbps" })
                    Metric("Unggah", place.uploadMbps?.let { "${formatNumber(it)} Mbps" })
                    Metric("Ping", place.pingMs?.let { "${formatNumber(it)} ms" })
                }
                if (place.wifiSpeedMbps == null) {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Belum ada hasil speedtest untuk tempat ini.",
                        style = MaterialTheme.typography.bodySmall,
                        color = BalamColors.OnEspresso,
                    )
                }
            }
        }

        item {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (place.reviewCount > 0) Tag("★ ${formatRating(place.avgRating)} dari ${place.reviewCount} ulasan")
                if (place.hasPowerOutlets) Tag("Ada colokan")
                if (place.open24Hours) Tag("Buka 24 jam")
                if (place.quietZone) Tag("Area tenang")
                Labels.ambience(place.ambienceLabel)?.let { Tag(it) }
            }
        }

        place.mapContext?.takeIf { it.isNotBlank() }?.let { context ->
            item { Text(context, style = MaterialTheme.typography.bodyLarge) }
        }

        item {
            InfoSection("Lokasi") {
                Text(place.address, style = MaterialTheme.typography.bodyMedium)
                place.operatingHours?.takeIf { it.isNotBlank() }?.let {
                    Spacer(Modifier.height(4.dp))
                    Text("Jam buka: $it", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                val lat = place.latitude
                val lng = place.longitude
                if (lat != null && lng != null) {
                    Spacer(Modifier.height(12.dp))
                    Button(
                        onClick = { uriHandler.openUri("https://www.google.com/maps/search/?api=1&query=$lat,$lng") },
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Icon(Icons.Filled.LocationOn, contentDescription = null)
                        Spacer(Modifier.padding(start = 6.dp))
                        Text("Buka di Google Maps")
                    }
                }
            }
        }

        item { WifiAccessSection(place) }

        item {
            SectionTitle("Ulasan")
        }
        if (place.reviews.isEmpty()) {
            item {
                EmptyBlock(
                    title = "Belum ada ulasan",
                    message = "Ulasan bisa ditulis lewat web BalamWiFi setelah login dengan Google.",
                )
            }
        } else {
            items(place.reviews, key = { "review-${it.id}" }) { review -> ReviewItem(review) }
        }

        if (place.relatedPlaces.isNotEmpty()) {
            item { SectionTitle("Rekomendasi terdekat") }
            items(place.relatedPlaces, key = { "related-${it.id}" }) { related ->
                PlaceCard(related, onClick = { onOpenPlace(related.id) })
            }
        }
    }
}

@Composable
private fun Metric(label: String, value: String?) {
    Column {
        Text(label, style = MaterialTheme.typography.labelMedium, color = BalamColors.OnEspresso)
        Text(value ?: "-", style = MaterialTheme.typography.titleLarge, color = BalamColors.OnEspresso)
    }
}

@Composable
private fun InfoSection(title: String, content: @Composable () -> Unit) {
    Surface(
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
            Spacer(Modifier.height(8.dp))
            content()
        }
    }
}

@Composable
private fun WifiAccessSection(place: Place) {
    InfoSection("Akses WiFi") {
        if (!place.wifiAvailable) {
            Text("Tempat ini tidak menyediakan WiFi.", style = MaterialTheme.typography.bodyMedium)
            return@InfoSection
        }
        Labels.accessType(place.wifiAccessType)?.let {
            Text(it, style = MaterialTheme.typography.bodyLarge)
        }
        place.accessNotes?.takeIf { it.isNotBlank() }?.let {
            Spacer(Modifier.height(4.dp))
            Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (place.isHype) {
            Spacer(Modifier.height(12.dp))
            Text(
                "Tempat ini ramai dicari, jadi nama jaringan dan password hanya tampil untuk pengguna yang login di web BalamWiFi.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        val visibleCredentials = place.wifiCredentials.filterNot { place.isHype }
        if (visibleCredentials.isNotEmpty()) {
            Spacer(Modifier.height(12.dp))
            visibleCredentials.forEachIndexed { index, credential ->
                if (index > 0) HorizontalDivider(Modifier.padding(vertical = 8.dp), color = MaterialTheme.colorScheme.outlineVariant)
                CredentialRow(credential)
            }
        }
    }
}

@Composable
private fun CredentialRow(credential: WifiCredential) {
    Column {
        Text(
            buildString {
                append(credential.ssid)
                credential.band?.takeIf { it.isNotBlank() && it != "auto" }?.let { append(" · $it") }
            },
            style = MaterialTheme.typography.titleSmall,
        )
        Text(
            if (credential.password.isNullOrBlank()) "Tanpa password" else "Password: ${credential.password}",
            style = MaterialTheme.typography.bodyMedium,
        )
        Labels.passwordSource(credential.passwordSource)?.let {
            Text("Sumber: $it", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun ReviewItem(review: Review) {
    Surface(
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            review.reviewTitle?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.titleSmall)
            }
            Text(
                "Kecepatan ${formatRating(review.ratingSpeed)}/5 · Kenyamanan ${formatRating(review.ratingComfort)}/5",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            review.comment?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium)
            }
            Text(
                listOf(review.authorName, formatDate(review.createdAt)).filter { it.isNotBlank() }.joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
