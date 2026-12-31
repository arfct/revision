package com.artifact.revision

import androidx.compose.ui.graphics.Color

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
    /** Defaults to Revision red `#dd4b39`. */
    val accent: Color = Color(0xFFDD4B39),
    /** Defaults to Revision ink `#0b0d12`. */
    val onAccent: Color = Color(0xFF0B0D12),
)
