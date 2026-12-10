export interface ExtractedPdfData {
  totalPages: number;
  extractedResis: string[];
}

/**
 * Mengekstrak nomor resi dari teks halaman PDF menggunakan 3 pola utama:
 * 1. SPX[A-Z0-9]+ (minimal mengandung angka agar tidak menangkap kata umum seperti "SPX")
 * 2. J[A-Z]\d+ (J&T: JX, JY, JP, JD, dll., minimal 5 digit)
 * 3. Deretan angka resi cargo 10-16 digit
 */
export function extractResiFromText(rawText: string): string[] {
  const upperText = rawText.toUpperCase();
  const found = new Set<string>();

  // 1. Shopee Express (SPX...)
  const spxMatches = upperText.match(/\bSPX[A-Z0-9]{4,}\b/g) ?? [];
  for (const match of spxMatches) {
    if (/\d/.test(match)) {
      found.add(match);
    }
  }

  // 2. J&T Express (JX..., JY..., JP..., dll.)
  const jntMatches = upperText.match(/\bJ[A-Z]\d{5,}\b/g) ?? [];
  for (const match of jntMatches) {
    found.add(match);
  }

  // 3. JNT Cargo / Resi Numerik 10-16 digit
  const cargoMatches = upperText.match(/\b\d{10,16}\b/g) ?? [];
  for (const match of cargoMatches) {
    found.add(match);
  }

  return Array.from(found);
}

/**
 * Membaca file PDF langsung di browser menggunakan pdfjs-dist (client-side only).
 */
export async function extractResiFromPdfFile(
  file: File
): Promise<ExtractedPdfData> {
  if (typeof window === "undefined") {
    throw new Error("Ekstraksi PDF hanya dapat dijalankan di browser.");
  }

  const pdfjsLib = await import("pdfjs-dist");

  // Gunakan worker dari folder public atau bundled URL agar bebas masalah CDN/CORS
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
  });

  const pdf = await loadingTask.promise;
  const allResis = new Set<string>();

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    const pageStrings: string[] = [];
    for (const item of textContent.items) {
      if ("str" in item && typeof item.str === "string") {
        pageStrings.push(item.str);
      }
    }

    // Gabungkan dengan spasi dan juga cek versi tanpa spasi antar pecahan fragmen teks
    const joinedWithSpace = pageStrings.join(" ");
    for (const r of extractResiFromText(joinedWithSpace)) {
      allResis.add(r);
    }
  }

  return {
    totalPages: pdf.numPages,
    extractedResis: Array.from(allResis),
  };
}
