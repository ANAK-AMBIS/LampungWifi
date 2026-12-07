package com.balamwifi.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.balamwifi.data.ApiException
import com.balamwifi.data.BalamApi
import com.balamwifi.data.Place
import com.balamwifi.data.PlaceFilters
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Tiga keadaan layar data: memuat, gagal, dan berhasil (yang bisa kosong). */
sealed interface LoadState<out T> {
    data object Loading : LoadState<Nothing>
    data class Error(val message: String) : LoadState<Nothing>
    data class Ready<T>(val data: T) : LoadState<T>
}

private fun Throwable.userMessage(): String =
    (this as? ApiException)?.message ?: "Terjadi kesalahan yang tidak terduga. Coba lagi."

class HomeViewModel(private val api: BalamApi) : ViewModel() {
    private val _fastest = MutableStateFlow<LoadState<List<Place>>>(LoadState.Loading)
    val fastest: StateFlow<LoadState<List<Place>>> = _fastest.asStateFlow()

    init {
        load()
    }

    fun load() {
        _fastest.value = LoadState.Loading
        viewModelScope.launch {
            _fastest.value = try {
                // Diurutkan dari kecepatan unduh terbaru yang dilaporkan; tempat tanpa data di akhir.
                val places = api.getPlaces(limit = 100)
                    .sortedByDescending { it.wifiSpeedMbps ?: -1.0 }
                    .take(5)
                LoadState.Ready(places)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                LoadState.Error(error.userMessage())
            }
        }
    }
}

class PlacesViewModel(
    private val api: BalamApi,
    initialFilters: PlaceFilters,
) : ViewModel() {
    private val _filters = MutableStateFlow(initialFilters)
    val filters: StateFlow<PlaceFilters> = _filters.asStateFlow()

    private val _places = MutableStateFlow<LoadState<List<Place>>>(LoadState.Loading)
    val places: StateFlow<LoadState<List<Place>>> = _places.asStateFlow()

    private var loadJob: Job? = null

    init {
        load(debounce = false)
    }

    fun setQuery(query: String) {
        _filters.update { it.copy(query = query) }
        load(debounce = true)
    }

    fun update(transform: (PlaceFilters) -> PlaceFilters) {
        _filters.update(transform)
        load(debounce = false)
    }

    fun clearFilters() {
        _filters.value = PlaceFilters()
        load(debounce = false)
    }

    fun retry() = load(debounce = false)

    private fun load(debounce: Boolean) {
        loadJob?.cancel()
        loadJob = viewModelScope.launch {
            // Jeda singkat saat mengetik supaya tidak memanggil API di setiap huruf.
            if (debounce) delay(350)
            _places.value = LoadState.Loading
            _places.value = try {
                LoadState.Ready(api.getPlaces(_filters.value))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                LoadState.Error(error.userMessage())
            }
        }
    }
}

class PlaceDetailViewModel(
    private val api: BalamApi,
    private val placeId: Int,
) : ViewModel() {
    private val _place = MutableStateFlow<LoadState<Place>>(LoadState.Loading)
    val place: StateFlow<LoadState<Place>> = _place.asStateFlow()

    init {
        load()
    }

    fun load() {
        _place.value = LoadState.Loading
        viewModelScope.launch {
            _place.value = try {
                LoadState.Ready(api.getPlace(placeId))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                LoadState.Error(error.userMessage())
            }
        }
    }
}
