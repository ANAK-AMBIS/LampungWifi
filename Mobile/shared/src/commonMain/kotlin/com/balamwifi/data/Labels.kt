package com.balamwifi.data

import kotlin.math.roundToInt

/** Label Bahasa Indonesia, disamakan dengan FE/src/lib/constants.ts. */
object Labels {
    val categories: List<Pair<String, String>> = listOf(
        "Cafe / Coffee Shop" to "Kafe / Kedai Kopi",
        "Coworking Space" to "Ruang Kerja Bersama",
        "Library" to "Perpustakaan",
        "Campus Lounge" to "Area Kampus",
        "Restaurant" to "Restoran",
        "Rest Area" to "Area Istirahat",
    )

    private val categoryMap = categories.toMap()

    private val accessTypes = mapOf(
        "Customer login" to "Login pelanggan",
        "Free after front desk check-in" to "Gratis setelah check-in",
        "Public WiFi" to "WiFi publik",
        "Free with purchase" to "Gratis dengan pembelian",
        "Paid day pass" to "Tiket harian berbayar",
        "Open network" to "Jaringan terbuka",
        "Student account" to "Akun mahasiswa",
    )

    private val passwordSources = mapOf(
        "Verified by staff" to "Diverifikasi staf",
        "Printed on receipt" to "Tercetak di struk",
        "Displayed on venue signage" to "Tertera di lokasi",
        "Shared by venue owner" to "Dibagikan pemilik tempat",
    )

    private val ambience = mapOf(
        "High Priority" to "Prioritas tinggi",
        "Stable Ping" to "Ping stabil",
        "Quiet Zone" to "Area tenang",
        "Work Hub" to "Pusat kerja",
        "Ultra Fast" to "Sangat cepat",
        "Traveler Pick" to "Pilihan singgah",
        "New Submission" to "Kiriman baru",
        "Under Review" to "Dalam tinjauan",
        "Needs Proof" to "Butuh bukti",
    )

    fun category(value: String): String = categoryMap[value] ?: value
    fun accessType(value: String?): String? = value?.let { accessTypes[it] ?: it }
    fun passwordSource(value: String?): String? = value?.let { passwordSources[it] ?: it }
    fun ambience(value: String?): String? = value?.let { ambience[it] ?: it }
}

/** "150.8" untuk angka desimal, "36" untuk bilangan bulat. Null jadi "-". */
fun formatNumber(value: Double?): String {
    if (value == null) return "-"
    val rounded = (value * 10).roundToInt() / 10.0
    return if (rounded % 1.0 == 0.0) rounded.toInt().toString() else rounded.toString()
}

fun formatRating(value: Double?): String =
    if (value == null || value <= 0.0) "-" else ((value * 10).roundToInt() / 10.0).toString()

/** "2026-05-09T07:20:00.000Z" menjadi "9 Mei 2026". */
fun formatDate(iso: String?): String {
    if (iso == null || iso.length < 10) return ""
    val months = listOf("Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des")
    val year = iso.substring(0, 4)
    val month = iso.substring(5, 7).toIntOrNull()?.let { months.getOrNull(it - 1) } ?: return ""
    val day = iso.substring(8, 10).toIntOrNull() ?: return ""
    return "$day $month $year"
}
