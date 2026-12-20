import JSZip from "jszip";

/**
 * Extracts readable plain text from PDF, DOCX, or text-based files in the browser
 * so AI auditors receive real document content instead of raw binary bytes.
 */
export async function extractReadableTextFromFile(file: File, maxChars = 16000): Promise<string> {
  const lower = file.name.toLowerCase();

  try {
    // 1. Plain text / Markdown / CSV / JSON
    if (file.type.startsWith("text/") || /\.(txt|md|csv|json)$/i.test(lower)) {
      return (await file.text()).trim().slice(0, maxChars);
    }

    // 2. Word .docx (ZIP containing word/document.xml)
    if (lower.endsWith(".docx")) {
      const buf = await file.arrayBuffer();
      const zip = await JSZip.loadAsync(buf);
      const docXml = await zip.file("word/document.xml")?.async("string");
      if (docXml) {
        const text = docXml
          .replace(/<\/w:p>/g, "\n")
          .replace(/<[^>]+>/g, " ")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/[ \t]+/g, " ")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
        if (text.length > 20) return text.slice(0, maxChars);
      }
    }

    // 3. PDF (.pdf) via pdfjs-dist
    if (lower.endsWith(".pdf") || file.type === "application/pdf") {
      const pdfjsLib = await import("pdfjs-dist");
      if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
      }
      const data = new Uint8Array(await file.arrayBuffer());
      const pdf = await pdfjsLib.getDocument({ data, useWorkerFetch: false, isEvalSupported: false }).promise;
      const pages: string[] = [];
      const pageCount = Math.min(pdf.numPages, 25);
      for (let i = 1; i <= pageCount; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const line = content.items
          .map((item: any) => ("str" in item ? item.str : ""))
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        if (line) pages.push(line);
      }
      const combined = pages.join("\n\n").trim();
      if (combined.length > 20) return combined.slice(0, maxChars);
    }
  } catch (err) {
    console.warn("[doc-text-extractor] Fallback raw text extraction:", err);
  }

  return "";
}
