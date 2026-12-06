/**
 * Loads a local asset path (e.g. "/icon-512.png", "/signature.png"), remote URL,
 * or data URL into a PNG Base64 data URL so jsPDF can always render logos and signatures.
 */
export async function loadImageAsDataUrl(src?: string | null): Promise<string | null> {
  if (!src || typeof window === "undefined") return null;
  const trimmed = src.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:image/png") || trimmed.startsWith("data:image/jpeg")) {
    return trimmed;
  }

  const resolvedSrc = trimmed.startsWith("/")
    ? `${window.location.origin}${trimmed}`
    : trimmed;

  // 1. Try Image + Canvas (handles PNG, JPEG, WebP, SVG, and data URLs cleanly)
  try {
    const dataUrl = await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || 300;
          canvas.height = img.naturalHeight || 150;
          const ctx = canvas.getContext("2d");
          if (!ctx) return resolve(null);
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = resolvedSrc;
    });
    if (dataUrl) return dataUrl;
  } catch {}

  // 2. Fallback via fetch + FileReader
  try {
    const res = await fetch(resolvedSrc);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
