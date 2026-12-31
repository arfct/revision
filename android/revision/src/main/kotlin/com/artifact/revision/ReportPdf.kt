package com.artifact.revision

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.StaticLayout
import android.text.TextPaint
import androidx.compose.ui.graphics.toArgb
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min

/**
 * A report as a PDF to share: what it is about, the message, and each screenshot
 * with its numbered comments under it. The text can be selected and searched. The
 * layout is the one of `ReportPDF.swift`.
 */
internal class ReportPdf(
    private val title: String,
    /** Small lines under the title, such as the time. */
    private val details: List<String>,
    private val message: String,
    private val screenshots: List<Screenshot>,
) {
    /** [bitmap] has its drawings and redactions in its pixels, so what a redaction covers is not in the file. */
    class Screenshot(
        val bitmap: Bitmap,
        /** Pixels per point. The page never enlarges a screenshot past its size on screen. */
        val scale: Float,
        val comments: List<Pair<Int, RevisionComment>>,
    )

    fun data(): ByteArray {
        val document = PdfDocument()
        try {
            val pen = Pen(document)
            pen.write(title, 20f, bold = true)
            details.forEach { pen.write(it, 10f, color = GRAY) }
            if (message.isNotBlank()) {
                pen.y += 10
                pen.write(message.trim(), 12f)
            }
            screenshots.forEachIndexed { index, shot ->
                if (index > 0) pen.newPage() else pen.y += 14
                pen.draw(shot)
                for ((number, comment) in shot.comments) {
                    pen.y += GAP
                    pen.keepTogether(pen.height(comment.text))
                    pen.write(comment.text, 12f, number = number)
                }
            }
            pen.finish()
            return ByteArrayOutputStream().also(document::writeTo).toByteArray()
        } finally {
            document.close()
        }
    }

    /** Writes down the page and starts another when one is full. */
    private class Pen(private val document: PdfDocument) {
        private var number = 1
        private var page = start()
        private val canvas: Canvas get() = page.canvas

        /** The distance from the top of the page to the next thing. */
        var y = MARGIN

        private val accent = RevisionAccent.toArgb()
        private val ink = RevisionOnAccent.toArgb()

        private fun start() = document.startPage(PdfDocument.PageInfo.Builder(WIDTH, HEIGHT, number).create())

        fun newPage() {
            document.finishPage(page)
            number += 1
            page = start()
            y = MARGIN
        }

        fun finish() = document.finishPage(page)

        private fun paint(size: Float, bold: Boolean, color: Int) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = size
            this.color = color
            typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
        }

        private fun lineHeight(size: Float) = Math.round(size * 1.4f).toFloat()

        private fun lines(text: String, paint: TextPaint, width: Float): List<String> {
            val layout = StaticLayout.Builder.obtain(text, 0, text.length, paint, width.toInt()).build()
            return (0 until layout.lineCount).map { text.substring(layout.getLineStart(it), layout.getLineEnd(it)).trimEnd('\n') }
        }

        /** A comment's height. */
        fun height(text: String): Float = lines(text, paint(12f, false, TEXT), CONTENT - INDENT).size * lineHeight(12f)

        /** Starts a page when something this high would be split and fits on a page of its own. */
        fun keepTogether(height: Float) {
            if (y + height > BOTTOM && height <= BOTTOM - MARGIN) newPage()
        }

        /** Wrapped text. A numbered comment has its badge at the left of the first line. */
        fun write(text: String, size: Float, bold: Boolean = false, color: Int = TEXT, number: Int? = null) {
            val indent = if (number == null) 0f else INDENT
            val paint = paint(size, bold, color)
            val height = lineHeight(size)
            lines(text, paint, CONTENT - indent).forEachIndexed { index, line ->
                if (y + height > BOTTOM) newPage()
                if (index == 0 && number != null) badge(number, MARGIN + 9, y + height / 2)
                // One line in a layout of its own, which orders right-to-left text.
                val one = StaticLayout.Builder.obtain(line, 0, line.length, paint, (CONTENT - indent).toInt() + 4).setIncludePad(false).setMaxLines(1).build()
                canvas.save()
                canvas.translate(MARGIN + indent, y + size * 1.05f - one.getLineBaseline(0))
                one.draw(canvas)
                canvas.restore()
                y += height
            }
        }

        /**
         * The screenshot, centred, with its pins and regions, and small enough that its
         * comments fit under it, unless they would take almost half the page.
         */
        fun draw(shot: Screenshot) {
            val width = shot.bitmap.width / max(1f, shot.scale)
            val height = shot.bitmap.height / max(1f, shot.scale)
            val whole = BOTTOM - MARGIN
            val text = 6 + shot.comments.sumOf { (GAP + height(it.second.text)).toDouble() }.toFloat()
            val reserved = min(text, whole * 0.45f)
            fun fit(room: Float) = min(1f, min(CONTENT / width, max(1f, room) / height))
            // A page of its own when what is left of this one would shrink it much.
            if (fit(BOTTOM - y - reserved) < fit(whole - reserved) * 0.6f) newPage()
            val factor = fit(BOTTOM - y - reserved)
            val left = (WIDTH - width * factor) / 2
            val frame = RectF(left, y, left + width * factor, y + height * factor)
            canvas.drawBitmap(shot.bitmap, null, frame, Paint(Paint.FILTER_BITMAP_FLAG))
            canvas.drawRect(frame, stroke(0xFFCCCCCC.toInt(), 0.5f))
            for ((number, c) in shot.comments) {
                val x = frame.left + (c.x * frame.width()).toFloat()
                val top = frame.top + (c.y * frame.height()).toFloat()
                val w = c.w
                val h = c.h
                if (w != null && h != null) {
                    val region = RectF(x, top, x + (w * frame.width()).toFloat(), top + (h * frame.height()).toFloat())
                    canvas.drawRect(region, stroke(ink, 3f))
                    canvas.drawRect(region, stroke(accent, 1.5f))
                }
                // Whole badges, also for a comment at the edge.
                badge(number, max(min(x, frame.right - 9), frame.left + 9), max(min(top, frame.bottom - 9), frame.top + 9))
            }
            y += frame.height() + 6
        }

        private fun stroke(color: Int, width: Float) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = width
            this.color = color
        }

        private fun badge(number: Int, x: Float, y: Float) {
            canvas.drawCircle(x, y, 8f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = accent })
            canvas.drawCircle(x, y, 8f, stroke(ink, 1.25f))
            canvas.drawText("$number", x, y + 3.2f, paint(9f, true, ink).apply { textAlign = Paint.Align.CENTER })
        }
    }

    private companion object {
        /** US Letter, in points. */
        const val WIDTH = 612
        const val HEIGHT = 792
        const val MARGIN = 40f
        const val BOTTOM = HEIGHT - MARGIN
        const val CONTENT = WIDTH - MARGIN * 2

        /** Between comments. */
        const val GAP = 8f

        /** Room for a comment's number. */
        const val INDENT = 28f
        const val TEXT = 0xFF0B0D12.toInt()
        const val GRAY = 0xFF6E6E73.toInt()
    }
}
