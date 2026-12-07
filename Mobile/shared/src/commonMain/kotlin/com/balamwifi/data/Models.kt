package com.balamwifi.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Bentuk respons `GET /api/places`. */
@Serializable
data class PlacesResponse(
    val data: List<Place> = emptyList(),
    val meta: Meta? = null,
)

/** Bentuk respons `GET /api/places/:id`. */
@Serializable
data class PlaceResponse(
    val data: Place,
)

@Serializable
data class Meta(
    val source: String? = null,
    val count: Int? = null,
    val total: Int? = null,
)

@Serializable
data class ApiError(
    val error: String? = null,
    val details: List<ApiErrorDetail> = emptyList(),
)

@Serializable
data class ApiErrorDetail(
    val message: String? = null,
)

/**
 * Satu tempat WiFi. Endpoint daftar dan detail memakai bentuk yang sama;
 * daftar ulasan, kredensial WiFi, dan rekomendasi hanya terisi di endpoint detail.
 */
@Serializable
data class Place(
    val id: Int,
    val name: String,
    val category: String = "",
    val address: String = "",
    val district: String = "",
    val latitude: Double? = null,
    val longitude: Double? = null,
    @SerialName("wifi_available") val wifiAvailable: Boolean = true,
    @SerialName("wifi_access_type") val wifiAccessType: String? = null,
    @SerialName("access_notes") val accessNotes: String? = null,
    @SerialName("wifi_speed_mbps") val wifiSpeedMbps: Double? = null,
    @SerialName("upload_mbps") val uploadMbps: Double? = null,
    @SerialName("ping_ms") val pingMs: Double? = null,
    @SerialName("has_power_outlets") val hasPowerOutlets: Boolean = false,
    @SerialName("open_24_hours") val open24Hours: Boolean = false,
    @SerialName("quiet_zone") val quietZone: Boolean = false,
    @SerialName("ambience_label") val ambienceLabel: String? = null,
    @SerialName("map_context") val mapContext: String? = null,
    @SerialName("operating_hours") val operatingHours: String? = null,
    @SerialName("image_tone") val imageTone: String? = null,
    @SerialName("is_hype") val isHype: Boolean = false,
    @SerialName("avg_rating") val avgRating: Double? = null,
    @SerialName("review_count") val reviewCount: Int = 0,
    val reviews: List<Review> = emptyList(),
    @SerialName("wifi_credentials") val wifiCredentials: List<WifiCredential> = emptyList(),
    @SerialName("related_places") val relatedPlaces: List<Place> = emptyList(),
)

@Serializable
data class Review(
    val id: Int,
    @SerialName("author_name") val authorName: String = "",
    @SerialName("review_title") val reviewTitle: String? = null,
    @SerialName("rating_speed") val ratingSpeed: Double? = null,
    @SerialName("rating_comfort") val ratingComfort: Double? = null,
    val comment: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class WifiCredential(
    val id: Int,
    val ssid: String = "",
    val password: String? = null,
    val band: String? = null,
    @SerialName("password_source") val passwordSource: String? = null,
    @SerialName("avg_rating") val avgRating: Double? = null,
    @SerialName("rating_count") val ratingCount: Int = 0,
)
