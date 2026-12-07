package com.balamwifi

import com.balamwifi.data.ApiException
import com.balamwifi.data.BalamApi
import com.balamwifi.data.Labels
import com.balamwifi.data.PlaceFilters
import com.balamwifi.data.SpeedFilter
import com.balamwifi.data.balamJson
import com.balamwifi.data.formatDate
import com.balamwifi.data.formatNumber
import com.balamwifi.data.formatRating
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import io.ktor.serialization.kotlinx.json.json
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class PlaceFiltersTest {
    @Test
    fun emptyFiltersSendNoParameters() {
        assertTrue(PlaceFilters().toQueryParameters().isEmpty())
        assertTrue(PlaceFilters(query = "   ").isEmpty)
    }

    @Test
    fun filtersMapToApiParameters() {
        val params = PlaceFilters(
            query = " Rajabasa ",
            category = "Library",
            speed = SpeedFilter.Fast,
            outlets = true,
            open24 = true,
        ).toQueryParameters()
        assertEquals(
            listOf("q" to "Rajabasa", "category" to "Library", "speed" to "fast", "outlets" to "true", "open24" to "true"),
            params,
        )
    }

    @Test
    fun speedFilterRoundTrips() {
        SpeedFilter.entries.forEach { assertEquals(it, SpeedFilter.fromApiValue(it.apiValue)) }
        assertEquals(null, SpeedFilter.fromApiValue("unknown"))
    }
}

class FormatTest {
    @Test
    fun formatsNumbers() {
        assertEquals("150.8", formatNumber(150.8))
        assertEquals("36", formatNumber(36.0))
        assertEquals("-", formatNumber(null))
        assertEquals("-", formatRating(0.0))
        assertEquals("4.5", formatRating(4.5))
    }

    @Test
    fun formatsIsoDates() {
        assertEquals("9 Mei 2026", formatDate("2026-05-09T07:20:00.000Z"))
        assertEquals("", formatDate(null))
        assertEquals("", formatDate("bukan tanggal"))
    }

    @Test
    fun translatesLabels() {
        assertEquals("Perpustakaan", Labels.category("Library"))
        assertEquals("Kategori Baru", Labels.category("Kategori Baru"))
        assertEquals("Tiket harian berbayar", Labels.accessType("Paid day pass"))
        assertEquals(null, Labels.accessType(null))
    }
}

class BalamApiTest {
    private fun apiWith(status: HttpStatusCode, body: String, onRequest: (String) -> Unit = {}): BalamApi {
        val engine = MockEngine { request ->
            onRequest(request.url.toString())
            respond(body, status, headersOf(HttpHeaders.ContentType, "application/json"))
        }
        val client = HttpClient(engine) { install(ContentNegotiation) { json(balamJson) } }
        return BalamApi(client, "http://localhost:8787/")
    }

    @Test
    fun decodesPlaceListAndSendsFilters() = runTest {
        var requested = ""
        val api = apiWith(
            HttpStatusCode.OK,
            """{"data":[{"id":5,"name":"WorkSpace Lampung","category":"Coworking Space","district":"Rajabasa",
               "wifi_speed_mbps":150.8,"ping_ms":6,"has_power_outlets":true,"image_tone":"tealglass",
               "avg_rating":5,"review_count":1,"unknown_field":"diabaikan"}],"meta":{"source":"memory","total":1}}""",
        ) { requested = it }

        val places = api.getPlaces(PlaceFilters(speed = SpeedFilter.Ultra))

        assertEquals(1, places.size)
        assertEquals("WorkSpace Lampung", places[0].name)
        assertEquals(150.8, places[0].wifiSpeedMbps)
        assertEquals(6.0, places[0].pingMs)
        assertTrue(places[0].hasPowerOutlets)
        assertTrue(requested.startsWith("http://localhost:8787/api/places?"))
        assertTrue("speed=ultra" in requested)
    }

    @Test
    fun decodesPlaceDetailWithNestedLists() = runTest {
        val api = apiWith(
            HttpStatusCode.OK,
            """{"data":{"id":2,"name":"Digital Hub","is_hype":true,
               "reviews":[{"id":3,"author_name":"Fikri","rating_speed":5,"rating_comfort":4,"comment":"Kencang"}],
               "wifi_credentials":[{"id":1,"ssid":"••••","password":null,"band":"5GHz"}],
               "related_places":[{"id":5,"name":"WorkSpace Lampung"}]}}""",
        )

        val place = api.getPlace(2)

        assertTrue(place.isHype)
        assertEquals("Fikri", place.reviews.single().authorName)
        assertEquals(null, place.wifiCredentials.single().password)
        assertEquals(5, place.relatedPlaces.single().id)
    }

    @Test
    fun notFoundBecomesReadableError() = runTest {
        val api = apiWith(HttpStatusCode.NotFound, """{"error":"Place not found"}""")
        val error = assertFailsWith<ApiException> { api.getPlace(999) }
        assertEquals("Tempat ini tidak ditemukan.", error.message)
    }

    @Test
    fun validationDetailsAreShown() = runTest {
        val api = apiWith(
            HttpStatusCode.BadRequest,
            """{"error":"Invalid","details":[{"message":"limit terlalu besar"}]}""",
        )
        val error = assertFailsWith<ApiException> { api.getPlaces() }
        assertEquals("limit terlalu besar", error.message)
    }
}
