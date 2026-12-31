import CoreGraphics
import CoreText
import Foundation
import ImageIO

/// A report as a PDF to share or save: what it is about, the message, and each screenshot
/// with its numbered comments under it. The text can be selected and searched.
struct ReportPDF {
    struct Comment {
        var number: Int
        var comment: RevisionComment
    }

    struct Screenshot {
        /// Drawings and redactions are already in these pixels, so what a redaction covers is not in the file.
        var image: RevisionReport.Image
        /// Pixels per point. The page never enlarges a screenshot past its size on screen.
        var scale: CGFloat
        var comments: [Comment]
    }

    var title: String
    /// Small lines under the title, such as the page address and the time.
    var details: [String]
    var message: String
    var screenshots: [Screenshot]

    /// US Letter, in points.
    static let page = CGSize(width: 612, height: 792)
    static let margin: CGFloat = 40
    static let accent = CGColor(colorSpace: CGColorSpace(name: CGColorSpace.displayP3)!, components: [0.9248, 0.3131, 0.238, 1])!
    static let ink = CGColor(red: 0x0b / 255, green: 0x0d / 255, blue: 0x12 / 255, alpha: 1)
    static let gray = CGColor(red: 0.43, green: 0.43, blue: 0.45, alpha: 1)

    /// Nil when a screenshot can't be read.
    func data() -> Data? {
        let data = NSMutableData()
        var box = CGRect(origin: .zero, size: Self.page)
        guard let consumer = CGDataConsumer(data: data as CFMutableData),
              let context = CGContext(consumer: consumer, mediaBox: &box, [kCGPDFContextTitle: title, kCGPDFContextCreator: "Revision"] as CFDictionary)
        else { return nil }
        var pen = Pen(context: context)
        pen.write(title, size: 20, bold: true)
        for line in details { pen.write(line, size: 10, color: Self.gray) }
        if !trim(message).isEmpty {
            pen.space(10)
            pen.write(trim(message), size: 12)
        }
        for (index, shot) in screenshots.enumerated() {
            guard let source = CGImageSourceCreateWithData(shot.image.data as CFData, nil),
                  let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return nil }
            if index > 0 { pen.newPage() } else { pen.space(14) }
            pen.draw(image, scale: shot.scale, comments: shot.comments)
            for item in shot.comments {
                pen.space(Pen.gap)
                pen.keepTogether(pen.height(of: item.comment.text))
                pen.write(item.comment.text, size: 12, number: item.number)
            }
        }
        pen.finish()
        return data as Data
    }

    /// Writes down the page and starts another when one is full.
    private struct Pen {
        let context: CGContext
        /// The distance from the top of the page to the next thing.
        var y = ReportPDF.margin

        init(context: CGContext) {
            self.context = context
            context.beginPDFPage(nil)
        }

        /// Between comments.
        static let gap: CGFloat = 8
        /// Room for a comment's number.
        static let indent: CGFloat = 28

        var bottom: CGFloat { ReportPDF.page.height - ReportPDF.margin }
        var width: CGFloat { ReportPDF.page.width - ReportPDF.margin * 2 }

        mutating func space(_ height: CGFloat) { y += height }

        mutating func newPage() {
            context.endPDFPage()
            context.beginPDFPage(nil)
            y = ReportPDF.margin
        }

        func finish() {
            context.endPDFPage()
            context.closePDF()
        }

        private func lineHeight(_ size: CGFloat) -> CGFloat { (size * 1.4).rounded() }

        private func lines(_ string: CFAttributedString, width: CGFloat) -> [CTLine] {
            let typesetter = CTTypesetterCreateWithAttributedString(string)
            var lines: [CTLine] = [], start = 0
            while start < CFAttributedStringGetLength(string) {
                let count = max(1, CTTypesetterSuggestLineBreak(typesetter, start, Double(width)))
                lines.append(CTTypesetterCreateLine(typesetter, CFRange(location: start, length: count)))
                start += count
            }
            return lines
        }

        /// A comment's height.
        func height(of text: String) -> CGFloat {
            CGFloat(lines(ReportPDF.attributed(text, size: 12, bold: false, color: ReportPDF.ink), width: width - Self.indent).count) * lineHeight(12)
        }

        /// Starts a page when something this high would be split and fits on a page of its own.
        mutating func keepTogether(_ height: CGFloat) {
            if y + height > bottom, height <= bottom - ReportPDF.margin { newPage() }
        }

        /// Wrapped text. A numbered comment has its badge at the left of the first line.
        mutating func write(_ text: String, size: CGFloat, bold: Bool = false, color: CGColor = ReportPDF.ink, number: Int? = nil) {
            let indent = number == nil ? 0 : Self.indent
            let height = lineHeight(size)
            for (index, line) in lines(ReportPDF.attributed(text, size: size, bold: bold, color: color), width: width - indent).enumerated() {
                if y + height > bottom { newPage() }
                if index == 0, let number { badge(number, center: CGPoint(x: ReportPDF.margin + 9, y: y + height / 2)) }
                context.textMatrix = .identity
                context.textPosition = CGPoint(x: ReportPDF.margin + indent, y: ReportPDF.page.height - y - size * 1.05)
                CTLineDraw(line, context)
                y += height
            }
        }

        /// The screenshot, centred, with its pins and regions, and small enough that its comments
        /// fit under it, unless they would take almost half the page.
        mutating func draw(_ image: CGImage, scale: CGFloat, comments: [Comment]) {
            let natural = CGSize(width: CGFloat(image.width) / max(1, scale), height: CGFloat(image.height) / max(1, scale))
            let whole = bottom - ReportPDF.margin
            let text = comments.reduce(6) { $0 + Self.gap + height(of: $1.comment.text) }
            let reserved = min(text, whole * 0.45)
            func fit(_ height: CGFloat) -> CGFloat { min(1, width / natural.width, max(1, height) / natural.height) }
            // A page of its own when what is left of this one would shrink it much.
            if fit(bottom - y - reserved) < fit(whole - reserved) * 0.6 { newPage() }
            let factor = fit(bottom - y - reserved)
            let size = CGSize(width: natural.width * factor, height: natural.height * factor)
            let frame = CGRect(x: (ReportPDF.page.width - size.width) / 2, y: y, width: size.width, height: size.height)
            context.interpolationQuality = .high
            context.draw(image, in: flipped(frame))
            context.setStrokeColor(CGColor(gray: 0.8, alpha: 1))
            context.setLineWidth(0.5)
            context.stroke(flipped(frame))
            for item in comments {
                let c = item.comment
                let point = CGPoint(x: frame.minX + c.x * frame.width, y: frame.minY + c.y * frame.height)
                if let w = c.w, let h = c.h {
                    let region = flipped(CGRect(x: point.x, y: point.y, width: w * frame.width, height: h * frame.height))
                    for (color, line) in [(ReportPDF.ink, 3.0), (ReportPDF.accent, 1.5)] {
                        context.setStrokeColor(color)
                        context.setLineWidth(line)
                        context.stroke(region)
                    }
                }
                // Whole badges, also for a comment at the edge.
                badge(item.number, center: CGPoint(x: min(max(point.x, frame.minX + 9), frame.maxX - 9), y: min(max(point.y, frame.minY + 9), frame.maxY - 9)))
            }
            y += size.height + 6
        }

        private func badge(_ number: Int, center: CGPoint) {
            let circle = flipped(CGRect(x: center.x - 8, y: center.y - 8, width: 16, height: 16))
            context.setFillColor(ReportPDF.accent)
            context.setStrokeColor(ReportPDF.ink)
            context.setLineWidth(1.25)
            context.addEllipse(in: circle)
            context.drawPath(using: .fillStroke)
            let line = CTLineCreateWithAttributedString(ReportPDF.attributed("\(number)", size: 9, bold: true, color: ReportPDF.ink))
            context.textMatrix = .identity
            context.textPosition = CGPoint(x: circle.midX - CTLineGetTypographicBounds(line, nil, nil, nil) / 2, y: circle.midY - 3.2)
            CTLineDraw(line, context)
        }

        /// A PDF page's origin is at the bottom left.
        private func flipped(_ rect: CGRect) -> CGRect {
            CGRect(x: rect.minX, y: ReportPDF.page.height - rect.maxY, width: rect.width, height: rect.height)
        }
    }

    private static func attributed(_ text: String, size: CGFloat, bold: Bool, color: CGColor) -> CFAttributedString {
        let font = CTFontCreateUIFontForLanguage(bold ? .emphasizedSystem : .system, size, nil) ?? CTFontCreateWithName("Helvetica" as CFString, size, nil)
        return CFAttributedStringCreate(nil, text as CFString, [kCTFontAttributeName: font, kCTForegroundColorAttributeName: color] as CFDictionary)
    }
}
