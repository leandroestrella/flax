/**
 * Renders an assembled cover letter (see lib/coverLetter.ts) to a PDF Blob,
 * client-side, via @react-pdf/renderer.
 *
 * Uses the built-in Helvetica rather than registering a webfont: it's one of
 * the 14 standard PDF fonts, needs no network fetch to render, and its
 * WinAnsi encoding already covers every accented character the italian and
 * spanish letters need (à, è, ì, ò, ù, á, é, í, ó, ú, ñ, ü). A registered
 * Google-Fonts URL would look marginally nicer but adds a fragile external
 * dependency — a wrong or stale hash 404s the whole render — for a personal
 * tool where Helvetica reads as perfectly professional.
 */
import { Document, Page, StyleSheet, Text, pdf } from '@react-pdf/renderer'

const styles = StyleSheet.create({
  page: { paddingTop: 64, paddingBottom: 64, paddingHorizontal: 64, fontSize: 11, fontFamily: 'Helvetica', lineHeight: 1.5 },
  paragraph: { marginBottom: 12 },
})

function CoverLetterDocument({ text }: { text: string }) {
  // Blank-line-separated paragraphs, each its own Text block; a single \n
  // within one (e.g. the sign-off's "Best regards,\n<name>") still renders
  // as a line break — react-pdf's Text preserves embedded newlines.
  const paragraphs = text.trim().split(/\n{2,}/)
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {paragraphs.map((paragraph, i) => (
          <Text key={i} style={styles.paragraph}>
            {paragraph}
          </Text>
        ))}
      </Page>
    </Document>
  )
}

export async function renderCoverLetterPdf(text: string): Promise<Blob> {
  return pdf(<CoverLetterDocument text={text} />).toBlob()
}
