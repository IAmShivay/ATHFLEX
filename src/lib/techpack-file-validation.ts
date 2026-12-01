import { MAX_TECHPACK_FILE_BYTES, TECHPACK_UPLOAD_CATEGORIES, type TechpackUploadCategory } from "./techpack-constants";

export function isUploadCategory(value: string): value is TechpackUploadCategory {
  return TECHPACK_UPLOAD_CATEGORIES.some((entry) => entry.key === value);
}

export function sanitizeUploadFilename(rawName: string): string {
  return rawName.split(/[\\/]/).pop()?.replace(/[\x00-\x1f\x7f]/g, "").slice(0, 180) || "attachment";
}

/** Verify both file extension and magic header bytes before accepting an upload. */
export function detectUploadMime(fileName: string, data: Buffer): string | null {
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "pdf" && data.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  if (ext === "png" && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if ((ext === "jpg" || ext === "jpeg") && data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return "image/jpeg";
  if (ext === "webp" && data.subarray(0, 4).toString() === "RIFF" && data.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (ext === "xlsx" && data.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return null;
}

export function validateUploadSize(sizeBytes: number): string | null {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return "The selected file is empty.";
  if (sizeBytes > MAX_TECHPACK_FILE_BYTES) return "Each file must be 100 MB or smaller.";
  return null;
}
