import JSZip from "jszip";

async function getPdfJs() {
  const pdfjsLib = await import("pdfjs-dist");
  if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    try {
      const workerUrlMod = await import("pdfjs-dist/build/pdf.worker.min.js?url");
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlMod.default;
    } catch {
      pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
    }
  }
  return pdfjsLib;
}

async function openPdfDocument(pdfjsLib: any, data: Uint8Array) {
  try {
    return await pdfjsLib.getDocument({ data: data.slice(), useWorkerFetch: false, isEvalSupported: false }).promise;
  } catch (workerErr) {
    console.warn("[doc-text-extractor] PDF worker failed, retrying with disableWorker:", workerErr);
    return await pdfjsLib.getDocument({ data: data.slice(), disableWorker: true, isEvalSupported: false } as any).promise;
  }
}

/**
 * Extracts readable plain text from PDF, DOCX, or text-based files in the browser
 * so AI auditors receive real document content instead of raw binary bytes.
 */
export async function extractReadableTextFromFile(file: File, maxChars = 16000): Promise<string> {
  const lower = file.name.toLowerCase();

  try {
    // 1. Plain text / Markdown / CSV / JSON / Code
    if (file.type.startsWith("text/") || /\.(txt|md|csv|json|sql|py|ts|js|html|css)$/i.test(lower)) {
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

    // 3. PDF (.pdf) via pdfjs-dist with local worker
    if (lower.endsWith(".pdf") || file.type === "application/pdf") {
      const pdfjsLib = await getPdfJs();
      const data = new Uint8Array(await file.arrayBuffer());
      const pdf = await openPdfDocument(pdfjsLib, data);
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

/**
 * Renders the first N pages of an image/Canva PDF to JPEG data URLs for AI Vision OCR.
 */
export async function renderPdfPagesToImages(file: File, maxPages = 4): Promise<string[]> {
  try {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".pdf") && file.type !== "application/pdf") return [];
    const pdfjsLib = await getPdfJs();
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await openPdfDocument(pdfjsLib, data);
    const images: string[] = [];
    const count = Math.min(pdf.numPages, maxPages);
    for (let i = 1; i <= count; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
      images.push(canvas.toDataURL("image/jpeg", 0.8));
    }
    return images;
  } catch (err) {
    console.warn("[renderPdfPagesToImages] Failed:", err);
    return [];
  }
}
