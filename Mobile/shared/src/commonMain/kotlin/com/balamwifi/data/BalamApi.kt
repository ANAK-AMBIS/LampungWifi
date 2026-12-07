package com.balamwifi.data

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.statement.HttpResponse
import io.ktor.http.isSuccess
import io.ktor.serialization.kotlinx.json.json
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.Json

class ApiException(message: String, cause: Throwable? = null) : Exception(message, cause)

val balamJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    coerceInputValues = true
}

/** Klien HTTP dengan engine bawaan platform (OkHttp di Android, Darwin di iOS). */
fun createHttpClient(): HttpClient = HttpClient {
    install(ContentNegotiation) { json(balamJson) }
    install(HttpTimeout) {
        requestTimeoutMillis = 15_000
        connectTimeoutMillis = 10_000
    }
}

/** Akses ke API BE BalamWiFi (server Express di folder BE). */
class BalamApi(
    private val client: HttpClient,
    baseUrl: String,
) {
    private val baseUrl = baseUrl.trimEnd('/')

    suspend fun getPlaces(filters: PlaceFilters = PlaceFilters(), limit: Int = 100): List<Place> {
        val response = request {
            client.get("$baseUrl/api/places") {
                filters.toQueryParameters().forEach { (key, value) -> parameter(key, value) }
                parameter("limit", limit)
            }
        }
        return response.body<PlacesResponse>().data
    }

    suspend fun getPlace(id: Int): Place {
        val response = request { client.get("$baseUrl/api/places/$id") }
        return response.body<PlaceResponse>().data
    }

    private suspend fun request(block: suspend () -> HttpResponse): HttpResponse {
        val response = try {
            block()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            throw ApiException(
                "Tidak bisa terhubung ke server BalamWiFi ($baseUrl). Periksa koneksi internet, lalu coba lagi.",
                error,
            )
        }
        if (!response.status.isSuccess()) {
            val payload = runCatching { response.body<ApiError>() }.getOrNull()
            val detail = payload?.details?.mapNotNull { it.message }?.joinToString(", ")
            val message = detail?.takeIf { it.isNotBlank() }
                ?: payload?.error
                ?: "Server membalas dengan status ${response.status.value}."
            throw ApiException(if (response.status.value == 404) "Tempat ini tidak ditemukan." else message)
        }
        return response
    }
}
