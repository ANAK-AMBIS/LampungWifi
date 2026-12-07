package com.balamwifi.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.balamwifi.data.Labels
import com.balamwifi.data.PlaceFilters
import com.balamwifi.data.SpeedFilter

/** Pintasan yang sama dengan quickFilters di web. */
private data class QuickFilter(val label: String, val description: String, val filters: PlaceFilters)

private val quickFilters = listOf(
    QuickFilter("WiFi tercepat", "50 Mbps ke atas", PlaceFilters(speed = SpeedFilter.Fast)),
    QuickFilter("Ada colokan", "Bisa kerja lama", PlaceFilters(outlets = true)),
    QuickFilter("Buka 24 jam", "Cocok buat kerja malam", PlaceFilters(open24 = true)),
    QuickFilter("Dekat kampus", "Sekitar Rajabasa", PlaceFilters(query = "Rajabasa")),
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HomeScreen(
    viewModel: HomeViewModel,
    contentPadding: PaddingValues,
    onSearch: (PlaceFilters) -> Unit,
    onOpenPlace: (Int) -> Unit,
) {
    val fastest by viewModel.fastest.collectAsState()
    var query by rememberSaveable { mutableStateOf("") }

    // Inset atas dipasang di Modifier (bukan contentPadding) supaya isi yang
    // di-scroll terpotong di bawah status bar, tidak menimpa jam dan ikon.
    LazyColumn(
        modifier = Modifier.padding(top = contentPadding.calculateTopPadding()),
        contentPadding = PaddingValues(
            start = 16.dp,
            end = 16.dp,
            top = 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 24.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Text(
                "BalamWiFi",
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.padding(vertical = 4.dp),
            )
        }

        // Blok pembuka: satu-satunya tempat motif cincin sinyal muncul.
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clipToBounds()
                    .background(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.shapes.large),
            ) {
                SignalRings(Modifier.align(Alignment.BottomEnd).offset(x = 60.dp, y = 60.dp))
                Column(Modifier.padding(20.dp)) {
                    Text(
                        "Internet cepat di mana saja.",
                        style = MaterialTheme.typography.displaySmall,
                        modifier = Modifier.semantics { heading() },
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Cari kafe, coworking, perpustakaan, dan area kampus dengan WiFi publik di Bandar Lampung.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(16.dp))
                    OutlinedTextField(
                        value = query,
                        onValueChange = { query = it },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Cari tempat atau kecamatan") },
                        leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = { onSearch(PlaceFilters(query = query)) }),
                        shape = MaterialTheme.shapes.medium,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedContainerColor = MaterialTheme.colorScheme.surface,
                            unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                        ),
                    )
                }
            }
        }

        item {
            Spacer(Modifier.height(8.dp))
            SectionTitle("Mau kerja di mana hari ini?")
            Spacer(Modifier.height(8.dp))
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                quickFilters.forEach { quick ->
                    SuggestionChip(
                        onClick = { onSearch(quick.filters) },
                        label = {
                            Column(Modifier.padding(vertical = 6.dp)) {
                                Text(quick.label, style = MaterialTheme.typography.labelLarge)
                                Text(
                                    quick.description,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        },
                        modifier = Modifier.heightIn(min = 48.dp),
                    )
                }
            }
        }

        item {
            Spacer(Modifier.height(8.dp))
            SectionTitle("Jenis tempat")
            Spacer(Modifier.height(8.dp))
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Labels.categories.forEach { (value, label) ->
                    SuggestionChip(
                        onClick = { onSearch(PlaceFilters(category = value)) },
                        label = { Text(label) },
                        modifier = Modifier.heightIn(min = 48.dp),
                    )
                }
            }
        }

        item {
            Spacer(Modifier.height(8.dp))
            Column {
                SectionTitle("Paling kencang saat ini")
                Text(
                    "Diurutkan dari kecepatan unduh yang dilaporkan komunitas.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        when (val state = fastest) {
            LoadState.Loading -> item { LoadingBlock("Memuat tempat tercepat...") }
            is LoadState.Error -> item { ErrorBlock(state.message, onRetry = viewModel::load) }
            is LoadState.Ready -> {
                if (state.data.isEmpty()) {
                    item {
                        EmptyBlock(
                            title = "Belum ada tempat",
                            message = "Belum ada tempat yang disetujui admin. Tempat baru bisa diajukan lewat web BalamWiFi.",
                        )
                    }
                } else {
                    items(state.data, key = { it.id }) { place ->
                        PlaceCard(place, onClick = { onOpenPlace(place.id) })
                    }
                    item {
                        TextButton(
                            onClick = { onSearch(PlaceFilters()) },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text("Lihat semua tempat WiFi") }
                    }
                }
            }
        }
    }
}
