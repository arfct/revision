package com.artifact.revision

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.colorspace.ColorSpaces

/**
 * The sheet's two theme colours. [accent] fills comment markers, the Send and Done buttons,
 * the selected tool and the floating button; [onAccent] is their text, glyph and edge.
 *
 * ```kotlin
 * Revision.theme = RevisionTheme(accent = Color(0xFF4F46E5), onAccent = Color.White)
 * ```
 *
 * The accent is only ever a fill with an on-accent edge, so even an accent
 * close to white still reads on a white sheet or screenshot.
 * Pick an [onAccent] with a contrast of at least 4.5 to 1 against [accent].
 * The pen and the box stay red: they are saved into the filed screenshot.
 */
data class RevisionTheme(
    /** Defaults to Revision red, Display P3 0.9248 0.3131 0.238 (`#ff3e2f` in sRGB). */
    val accent: Color = Color(0.9248f, 0.3131f, 0.238f, colorSpace = ColorSpaces.DisplayP3),
    /** Defaults to Revision ink `#0b0d12`. */
    val onAccent: Color = Color(0xFF0B0D12),
)
