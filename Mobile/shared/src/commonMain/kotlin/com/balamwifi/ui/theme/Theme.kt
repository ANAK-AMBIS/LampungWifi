package com.balamwifi.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Palet kopi dan krim yang sama dengan web (FE/src/index.css).
 * Tema terang dipakai tetap karena identitas krim adalah ciri utama brand BalamWiFi.
 */
object BalamColors {
    val Cream = Color(0xFFF8F6F0)
    val White = Color(0xFFFFFFFF)
    val Latte = Color(0xFFF1EBD9)
    val Espresso = Color(0xFF2D2018)
    val Chocolate = Color(0xFF403025)
    val TextPrimary = Color(0xFF1D120C)
    val TextSecondary = Color(0xFF6E5F54) // 5.1:1 di atas Latte
    val TextMuted = Color(0xFF76665A) // 4.6:1 di atas Latte
    val OnEspresso = Color(0xFFFDFBF7)
    val Border = Color(0xFFE6DFD1)
    val Danger = Color(0xFF833333)
    val DangerContainer = Color(0xFFF0DED8)
    val Success = Color(0xFF245F3C)

    /** Warna blok tempat, sama dengan kelas .tone--* di web. */
    fun tone(name: String?): Color = when (name) {
        "sunrise" -> Color(0xFF8F5F2E)
        "lagoon" -> Color(0xFF4F6B65)
        "nightfall" -> Color(0xFF30323B)
        "earth" -> Color(0xFF6B5E47)
        "coastal" -> Color(0xFF55687E)
        "tealglass" -> Color(0xFF3F6F6A)
        else -> Espresso
    }
}

private val colors = lightColorScheme(
    primary = BalamColors.Espresso,
    onPrimary = BalamColors.OnEspresso,
    primaryContainer = BalamColors.Latte,
    onPrimaryContainer = BalamColors.TextPrimary,
    secondary = BalamColors.Chocolate,
    onSecondary = BalamColors.OnEspresso,
    secondaryContainer = BalamColors.Latte,
    onSecondaryContainer = BalamColors.TextPrimary,
    background = BalamColors.Cream,
    onBackground = BalamColors.TextPrimary,
    surface = BalamColors.White,
    onSurface = BalamColors.TextPrimary,
    surfaceVariant = BalamColors.Latte,
    onSurfaceVariant = BalamColors.TextSecondary,
    surfaceContainer = BalamColors.Cream,
    surfaceContainerLow = BalamColors.White,
    surfaceContainerHigh = BalamColors.Latte,
    outline = BalamColors.TextMuted,
    outlineVariant = BalamColors.Border,
    error = BalamColors.Danger,
    errorContainer = BalamColors.DangerContainer,
)

// Judul dibuat rapat (letter-spacing negatif) seperti judul di web; teks isi tetap font sistem
// supaya nyaman dibaca di layar kecil.
private val typography = Typography(
    displaySmall = TextStyle(fontSize = 34.sp, lineHeight = 36.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-1.2).sp),
    headlineMedium = TextStyle(fontSize = 26.sp, lineHeight = 30.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.8).sp),
    headlineSmall = TextStyle(fontSize = 22.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.5).sp),
    titleLarge = TextStyle(fontSize = 19.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.3).sp),
    titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
    titleSmall = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 21.sp),
    bodySmall = TextStyle(fontSize = 13.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
)

// Radius mengikuti token web: 8 untuk chip, 12 untuk kartu, 20 untuk blok besar.
private val shapes = Shapes(
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(20.dp),
)

@Composable
fun BalamTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = colors, typography = typography, shapes = shapes, content = content)
}
