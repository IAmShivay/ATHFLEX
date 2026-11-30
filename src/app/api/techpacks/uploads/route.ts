import { randomUUID } from "node:crypto";
import { getOptionalUser } from "@/lib/dal";
import { pool } from "@/lib/db";
import { discardNewUpload, storeFile, type StoredFile } from "@/lib/file-storage";
import { hasPermission } from "@/lib/permissions";
import { MAX_TECHPACK_FILE_BYTES } from "@/lib/techpack-constants";
import { detectUploadMime, isUploadCategory, sanitizeUploadFilename, validateUploadSize } from "@/lib/techpack-file-validation";

const NO_STORE = { "Cache-Control": "private, no-store" };

async function pruneExpiredStagedUploads() {
  try {
    const { rows } = await pool.query<{
      storage_backend: "database" | "r2";
      object_key: string | null;
      object_bucket: string | null;
    }>(
      `DELETE FROM techpack_staged_uploads
       WHERE created_at < now() - interval '24 hours'
       RETURNING storage_backend, object_key, object_bucket`
    );
    if (rows.length) {
      await Promise.allSettled(
        rows.map((row) =>
          discardNewUpload({
            backend: row.storage_backend,
            key: row.object_key,
            bucket: row.object_bucket,
            content: null,
          })
        )
      );
    }
  } catch (error) {
    console.error("Failed to prune expired staged uploads", error);
  }
}

export async function POST(request: Request) {
  const user = await getOptionalUser();
  if (!user) return Response.json({ error: "Sign in to upload files." }, { status: 401, headers: NO_STORE });
  if (!hasPermission(user, "techpacks_manage")) {
    return Response.json({ error: "You do not have access to upload tech pack files." }, { status: 403, headers: NO_STORE });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: "Could not read the uploaded file. Ensure each file is 100 MB or smaller and try again." },
      { status: 400, headers: NO_STORE }
    );
  }

  const rawCategory = String(form.get("category") ?? "");
  if (!isUploadCategory(rawCategory)) {
    return Response.json({ error: "Choose a valid upload slot (Front, Back, or Other files)." }, { status: 400, headers: NO_STORE });
  }

  const entry = form.get("file");
  if (!entry || typeof entry === "string") {
    return Response.json({ error: "Select a file to upload." }, { status: 400, headers: NO_STORE });
  }

  const sizeProblem = validateUploadSize(entry.size);
  if (sizeProblem) {
    return Response.json(
      { error: sizeProblem, maxBytes: MAX_TECHPACK_FILE_BYTES },
      { status: 413, headers: NO_STORE }
    );
  }

  const name = sanitizeUploadFilename(entry.name);
  const data = Buffer.from(await entry.arrayBuffer());
  const mime = detectUploadMime(name, data);
  if (!mime) {
    return Response.json(
      { error: `Unsupported or invalid file: ${name}. Use PDF, JPG, PNG, WebP or XLSX.` },
      { status: 400, headers: NO_STORE }
    );
  }

  let stored: StoredFile | null = null;
  const uploadId = randomUUID();
  try {
    await pruneExpiredStagedUploads();
    stored = await storeFile(data, mime);
    await pool.query(
      `INSERT INTO techpack_staged_uploads (id, category, original_name, mime_type, size_bytes, content, storage_backend, object_key, object_bucket, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [uploadId, rawCategory, name, mime, data.length, stored.content, stored.backend, stored.key, stored.bucket, user.id]
    );
    return Response.json(
      { id: uploadId, category: rawCategory, name, sizeBytes: data.length, mime },
      { status: 201, headers: NO_STORE }
    );
  } catch (error) {
    if (stored) {
      await discardNewUpload(stored).catch((cleanupErr) => console.error("Staged upload cleanup failed", cleanupErr));
    }
    console.error("Tech pack file staging failed", error);
    return Response.json({ error: "Could not save the uploaded file. Please try again." }, { status: 500, headers: NO_STORE });
  }
}
