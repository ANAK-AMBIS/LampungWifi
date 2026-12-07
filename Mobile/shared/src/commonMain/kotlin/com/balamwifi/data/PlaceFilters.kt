package com.balamwifi.data

/** Ambang kecepatan, sama dengan parameter `speed` di API BE. */
enum class SpeedFilter(val apiValue: String, val label: String) {
    Steady("steady", "20+ Mbps"),
    Fast("fast", "50+ Mbps"),
    Ultra("ultra", "100+ Mbps");

    companion object {
        fun fromApiValue(value: String?): SpeedFilter? = entries.firstOrNull { it.apiValue == value }
    }
}

data class PlaceFilters(
    val query: String = "",
    val category: String? = null,
    val speed: SpeedFilter? = null,
    val outlets: Boolean = false,
    val open24: Boolean = false,
) {
    val isEmpty: Boolean
        get() = query.isBlank() && category == null && speed == null && !outlets && !open24

    /** Parameter query untuk `GET /api/places`. Filter yang kosong tidak dikirim. */
    fun toQueryParameters(): List<Pair<String, String>> = buildList {
        if (query.isNotBlank()) add("q" to query.trim())
        category?.let { add("category" to it) }
        speed?.let { add("speed" to it.apiValue) }
        if (outlets) add("outlets" to "true")
        if (open24) add("open24" to "true")
    }
}
