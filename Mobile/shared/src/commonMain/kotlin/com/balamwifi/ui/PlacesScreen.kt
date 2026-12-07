package com.balamwifi.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.balamwifi.data.Labels
import com.balamwifi.data.SpeedFilter

@Composable
fun PlacesScreen(
    viewModel: PlacesViewModel,
    contentPadding: PaddingValues,
    onOpenPlace: (Int) -> Unit,
) {
    val filters by viewModel.filters.collectAsState()
    val places by viewModel.places.collectAsState()

    LazyColumn(
        modifier = Modifier.padding(top = contentPadding.calculateTopPadding()),
        contentPadding = PaddingValues(
            top = 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 24.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column(Modifier.padding(horizontal = 16.dp)) {
                Text(
                    "Cari WiFi",
                    style = MaterialTheme.typography.headlineMedium,
                    modifier = Modifier.semantics { heading() },
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = filters.query,
                    onValueChange = viewModel::setQuery,
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Nama tempat atau kecamatan") },
                    leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                    trailingIcon = {
                        if (filters.query.isNotEmpty()) {
                            IconButton(onClick = { viewModel.setQuery("") }) {
                                Icon(Icons.Filled.Clear, contentDescription = "Hapus pencarian")
                            }
                        }
                    },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    shape = MaterialTheme.shapes.medium,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = MaterialTheme.colorScheme.surface,
                        unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                    ),
                )
            }
        }

        // Baris filter digeser ke samping supaya tidak memakan tinggi layar.
        item {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                FilterRow {
                    SpeedFilter.entries.forEach { speed ->
                        ToggleChip(
                            selected = filters.speed == speed,
                            onClick = {
                                viewModel.update { it.copy(speed = if (it.speed == speed) null else speed) }
                            },
                            label = speed.label,
                        )
                    }
                    ToggleChip(
                        selected = filters.outlets,
                        onClick = { viewModel.update { it.copy(outlets = !it.outlets) } },
                        label = "Ada colokan",
                    )
                    ToggleChip(
                        selected = filters.open24,
                        onClick = { viewModel.update { it.copy(open24 = !it.open24) } },
                        label = "Buka 24 jam",
                    )
                }
                FilterRow {
                    Labels.categories.forEach { (value, label) ->
                        ToggleChip(
                            selected = filters.category == value,
                            onClick = {
                                viewModel.update { it.copy(category = if (it.category == value) null else value) }
                            },
                            label = label,
                        )
                    }
                }
            }
        }

        when (val state = places) {
            LoadState.Loading -> item { LoadingBlock("Memuat daftar tempat...") }
            is LoadState.Error -> item {
                ErrorBlock(state.message, onRetry = viewModel::retry, modifier = Modifier.padding(horizontal = 16.dp))
            }
            is LoadState.Ready -> {
                if (state.data.isEmpty()) {
                    item {
                        EmptyBlock(
                            title = "Tidak ada tempat yang cocok",
                            message = if (filters.isEmpty) {
                                "Belum ada tempat WiFi yang disetujui admin."
                            } else {
                                "Coba kurangi filter atau ganti kata pencarian."
                            },
                            actionLabel = if (filters.isEmpty) null else "Hapus semua filter",
                            onAction = if (filters.isEmpty) null else viewModel::clearFilters,
                            modifier = Modifier.padding(horizontal = 16.dp),
                        )
                    }
                } else {
                    item {
                        Row(
                            // Tinggi tetap 48dp supaya daftar tidak melompat saat tombol "Hapus filter" muncul.
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "${state.data.size} tempat",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f),
                            )
                            if (!filters.isEmpty) {
                                TextButton(onClick = viewModel::clearFilters, modifier = Modifier.heightIn(min = 48.dp)) {
                                    Text("Hapus filter")
                                }
                            }
                        }
                    }
                    items(state.data, key = { it.id }) { place ->
                        PlaceCard(
                            place,
                            onClick = { onOpenPlace(place.id) },
                            modifier = Modifier.padding(horizontal = 16.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun FilterRow(content: @Composable () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        content()
    }
}

/**
 * Chip filter dengan tanda centang dan isi gelap saat aktif, supaya status
 * terpilih tidak hanya dibedakan lewat warna latar yang tipis.
 */
@Composable
private fun ToggleChip(selected: Boolean, onClick: () -> Unit, label: String) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        label = { Text(label) },
        leadingIcon = if (selected) {
            { Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.size(18.dp)) }
        } else {
            null
        },
        colors = FilterChipDefaults.filterChipColors(
            selectedContainerColor = MaterialTheme.colorScheme.primary,
            selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
            selectedLeadingIconColor = MaterialTheme.colorScheme.onPrimary,
        ),
        modifier = Modifier.heightIn(min = 48.dp),
    )
}
