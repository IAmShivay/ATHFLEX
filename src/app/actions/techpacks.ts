"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { buildSkuMatrix } from "@/lib/sku-matrix";
import type { ShopifyOption } from "@/lib/techpacks";
import { getSelectedShopifyVariants } from "@/lib/shopify-variants";
import { storeFile, discardNewUpload, type StoredFile } from "@/lib/file-storage";
import { fieldError, fieldErrorsFrom, formFailure, ValidationError, type FieldErrors, type FormErrorState } from "@/lib/form-errors";
import {
  CATEGORY_OPTIONS,
  CHANNEL_OPTIONS,
  COLLECTION_DROP_OPTIONS,
  CUSTOM_OPTION_VALUE,
  FIT_OPTIONS,
  GENDER_OPTIONS,
  MAX_TECHPACK_FILE_BYTES,
  MAX_TECHPACK_FILES,
  MAX_TECHPACK_TOTAL_BYTES,
  NECK_TYPE_OPTIONS,
  ORDER_TYPE_OPTIONS,
  SEASON_OPTIONS,
  SLEEVE_OPTIONS,
  TECHPACK_UPLOAD_CATEGORIES,
  generateStyleNumber,
} from "@/lib/techpack-constants";
import { detectUploadMime, sanitizeUploadFilename } from "@/lib/techpack-file-validation";
import { isTechpackStatus, type TechpackStatus } from "@/lib/techpack-status";

export type TechpackState = FormErrorState & { success?: string };
type DirectUpload = { category: string; name: string; mime: string; data: Buffer };

const UPLOADS_FIELD = "files";
const INVALID_RECORD_MESSAGE = "Choose a valid person or record.";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function labelOf(name: string): string {
  const text = name.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function field(form: FormData, name: string, max = 200): string {
  const value = form.get(name);
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (text.length > max) throw fieldError(name, `${labelOf(name)} is too long.`);
  return text;
}

function positiveId(value: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new ValidationError(INVALID_RECORD_MESSAGE);
  return id;
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function parseTagList(form: FormData): string[] {
  const raw = form.getAll("feature_tags");
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const clean = item.trim().replace(/\s+/g, " ");
    if (!clean) continue;
    if (clean.length > 60) throw fieldError("feature_tags", "Each feature tag must be 60 characters or fewer.");
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length > 25) throw fieldError("feature_tags", "Use up to 25 feature tags.");
  }
  return out;
}

function parseChannels(form: FormData): string[] {
  const allowed = new Set<string>(CHANNEL_OPTIONS);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of form.getAll("channels")) {
    if (typeof item !== "string") continue;
    const clean = item.trim();
    if (!clean) continue;
    if (!allowed.has(clean)) throw fieldError("channels", "Choose valid channels.");
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function parseStagedUploadIds(form: FormData): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const item of form.getAll("staged_upload_id")) {
    if (typeof item !== "string") continue;
    const clean = item.trim();
    if (!clean) continue;
    if (!UUID_PATTERN.test(clean)) throw fieldError(UPLOADS_FIELD, "Invalid uploaded file reference. Please reselect your files.");
    if (!seen.has(clean)) {
      seen.add(clean);
      ids.push(clean);
    }
  }
  return ids;
}

async function readDirectUploads(form: FormData): Promise<DirectUpload[]> {
  const entries = TECHPACK_UPLOAD_CATEGORIES.flatMap(({ key }) =>
    form
      .getAll(`file_${key}`)
      .filter((entry): entry is File => typeof entry !== "string" && entry.size > 0)
      .map((file) => ({ category: key, file }))
  );
  if (entries.length > MAX_TECHPACK_FILES) {
    throw fieldError(UPLOADS_FIELD, `Upload up to ${MAX_TECHPACK_FILES} files totaling no more than 250 MB.`);
  }
  if (entries.reduce((sum, entry) => sum + entry.file.size, 0) > MAX_TECHPACK_TOTAL_BYTES) {
    throw fieldError(UPLOADS_FIELD, "Upload up to 10 files totaling no more than 250 MB.");
  }
  const uploads: DirectUpload[] = [];
  for (const { category, file } of entries) {
    if (file.size > MAX_TECHPACK_FILE_BYTES) {
      throw fieldError(UPLOADS_FIELD, "Each file must be 100 MB or smaller.");
    }
    const data = Buffer.from(await file.arrayBuffer());
    const name = sanitizeUploadFilename(file.name);
    const mime = detectUploadMime(name, data);
    if (!mime) {
      throw fieldError(UPLOADS_FIELD, `Unsupported or invalid file: ${name}. Use PDF, JPG, PNG, WebP or XLSX.`);
    }
    uploads.push({ category, name, data, mime });
  }
  return uploads;
}

type ExistingSnapshot = {
  code: string;
  gender: string | null;
  category: string | null;
  collection_type: string | null;
  season: string;
  fit: string | null;
  sleeve: string | null;
  neck_type: string | null;
  order_type: string;
  director_id: number;
  designer_id: number;
  merchandiser_id: number | null;
};

function parseDetails(form: FormData, existing?: ExistingSnapshot | null, currentId?: number | null) {
  const errors: FieldErrors = {};
  const person = (key: "designer_id" | "merchandiser_id" | "director_id", title: string): number => {
    const value = Number(field(form, key));
    if (Number.isSafeInteger(value) && value >= 1) return value;
    errors[key] = `Select ${title}.`;
    return 0;
  };
  const choice = (
    key: string,
    title: string,
    options: readonly string[],
    legacyValue: string | null | undefined,
    required: boolean
  ): string => {
    const value = field(form, key);
    if (!value) {
      if (required) errors[key] = `Select ${title}.`;
      return "";
    }
    if (!options.includes(value) && value !== legacyValue) {
      errors[key] = `Choose a valid ${title}.`;
    }
    return value;
  };

  const customChoice = (
    key: string,
    title: string,
    options: readonly string[],
    legacyValue: string | null | undefined,
    required: boolean
  ): string => {
    const value = field(form, key);
    if (!value) {
      if (required) errors[key] = `Select ${title}.`;
      return "";
    }
    if (value === CUSTOM_OPTION_VALUE) {
      const label = title.replace(/^(a|an)\s+/i, "");
      const rawCustom = form.get(`${key}_custom`);
      const custom = typeof rawCustom === "string" ? rawCustom.trim().replace(/\s+/g, " ") : "";
      if (!custom) {
        errors[key] = `Enter a custom ${label}.`;
        return "";
      }
      if (custom.length > 80) {
        errors[key] = `Custom ${label} must be 80 characters or fewer.`;
        return "";
      }
      return custom;
    }
    if (!options.includes(value) && value !== legacyValue) {
      errors[key] = `Choose a valid ${title}.`;
    }
    return value;
  };

  const name = field(form, "name");
  if (!name) errors.name = "Style name is required.";

  const rawCode = field(form, "code", 60);
  const code = existing ? rawCode || existing.code : rawCode || generateStyleNumber(name);
  if (!code) errors.code = "Style number is required.";
  else if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$/.test(code)) {
    errors.code = "Style number must use letters, numbers, hyphens or underscores.";
  }

  const gender = choice("gender", "a gender", GENDER_OPTIONS, existing?.gender, !existing);
  const category = customChoice("category", "a category", CATEGORY_OPTIONS, existing?.category, true);
  const collection = customChoice("collection_type", "a collection / drop", COLLECTION_DROP_OPTIONS, existing?.collection_type, true);
  const season = customChoice("season", "a season", SEASON_OPTIONS, existing?.season, true);
  const fit = customChoice("fit", "a fit", FIT_OPTIONS, existing?.fit, true);
  const sleeve = customChoice("sleeve", "a sleeve type", SLEEVE_OPTIONS, existing?.sleeve, true);
  const neck = customChoice("neck_type", "a neck type", NECK_TYPE_OPTIONS, existing?.neck_type, false);
  const orderType = customChoice("order_type", "an order type", ORDER_TYPE_OPTIONS, existing?.order_type, true);

  const rawReferenceId = field(form, "reference_techpack_id", 20);
  let referenceId: number | null = null;
  if (rawReferenceId) {
    const parsedRef = Number(rawReferenceId);
    if (!Number.isSafeInteger(parsedRef) || parsedRef < 1) {
      errors.reference_techpack_id = "Choose a valid reference style.";
    } else if (currentId && parsedRef === currentId) {
      errors.reference_techpack_id = "A style cannot reference itself.";
    } else {
      referenceId = parsedRef;
    }
  }

  const targetLaunchDate = field(form, "target_launch_date", 10);
  if (targetLaunchDate && !isValidIsoDate(targetLaunchDate)) {
    errors.target_launch_date = "Enter a valid target launch date.";
  }

  const designer = person("designer_id", "a designer");
  const merchandiser = person("merchandiser_id", "a merchandiser");
  const director = person("director_id", "an approver");

  let featureTags: string[] = [];
  let channels: string[] = [];
  try { featureTags = parseTagList(form); }
  catch (err) { if (err instanceof ValidationError) Object.assign(errors, err.fieldErrors); else throw err; }
  try { channels = parseChannels(form); }
  catch (err) { if (err instanceof ValidationError) Object.assign(errors, err.fieldErrors); else throw err; }

  const description = field(form, "description", 3000);
  const sellingPoints = field(form, "selling_points", 3000);
  const remarks = field(form, "remarks", 3000);

  if (Object.keys(errors).length) throw fieldErrorsFrom(errors);

  return {
    name,
    code,
    gender: gender || existing?.gender || null,
    category,
    collection,
    season,
    fit,
    sleeve,
    neck: neck || null,
    orderType,
    referenceId,
    targetLaunchDate: targetLaunchDate || null,
    designer,
    merchandiser,
    director,
    featureTags,
    channels,
    description: description || null,
    sellingPoints: sellingPoints || null,
    remarks: remarks || null,
  };
}

function failure(error: unknown): TechpackState {
  return formFailure(error, {
    fallback: "Could not save the tech pack. Please try again.",
    logLabel: "Tech pack operation failed",
    duplicate: { message: "This style number, ERP SKU or Shopify variant is already in use.", field: "code" },
    exposeMessage: true,
  });
}

export async function saveTechpack(_prev: TechpackState, form: FormData): Promise<TechpackState> {
  const actor = await requirePermission("techpacks_manage");
  let id: number | null = null;
  const storedDirectUploads: StoredFile[] = [];
  let commitStarted = false;

  try {
    const rawId = field(form, "id");
    id = rawId ? positiveId(rawId) : null;

    const stagedIds = parseStagedUploadIds(form);
    const directUploads = await readDirectUploads(form);
    const totalCount = stagedIds.length + directUploads.length;
    if (!id && totalCount === 0) {
      throw fieldError(UPLOADS_FIELD, "Upload at least one product image or tech pack file.");
    }
    if (totalCount > MAX_TECHPACK_FILES) {
      throw fieldError(UPLOADS_FIELD, `Upload up to ${MAX_TECHPACK_FILES} files per submission.`);
    }

    let existingSnapshot: ExistingSnapshot | null = null;
    if (id) {
      const existingQuery = await pool.query<ExistingSnapshot>(
        `SELECT code, gender, category, collection_type, season, fit, sleeve, neck_type, order_type,
                director_id, designer_id, merchandiser_id
         FROM techpacks WHERE id = $1`,
        [id]
      );
      existingSnapshot = existingQuery.rows[0] ?? null;
      if (!existingSnapshot) throw new Error("This tech pack no longer exists.");
    }

    const data = parseDetails(form, existingSnapshot, id);
    const matrix = id ? [] : buildSkuMatrix(data.code, field(form, "colors", 1500), field(form, "sizes", 1500));
    const selected = matrix.map((entry) => field(form, `map_${entry.sku}`, 100));

    let options: ShopifyOption[] = [];
    if (selected.some(Boolean)) {
      const response = await getSelectedShopifyVariants(selected.filter(Boolean));
      if (response.error) throw new Error("Shopify could not be checked. Save without mappings and link variants later.");
      options = response.options;
      if (selected.some((value) => value && !options.some((option) => option.id === value))) {
        throw new Error("A selected Shopify variant is no longer available.");
      }
      const mapped = selected.filter(Boolean);
      if (new Set(mapped).size !== mapped.length) {
        throw new Error("Each Shopify variant can only be mapped to one ERP SKU.");
      }
    }

    for (const file of directUploads) storedDirectUploads.push(await storeFile(file.data, file.mime));

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const existing = id
        ? await client.query<ExistingSnapshot>(
            `SELECT code, gender, category, collection_type, season, fit, sleeve, neck_type, order_type,
                    director_id, designer_id, merchandiser_id
             FROM techpacks WHERE id=$1 FOR UPDATE`,
            [id]
          )
        : null;
      if (id && !existing?.rows[0]) throw new Error("This tech pack no longer exists.");

      const people = await client.query<{ id: number }>(
        "SELECT id FROM users WHERE is_active AND id = ANY($1::int[])",
        [[data.director, data.designer, data.merchandiser]]
      );
      const personErrors: FieldErrors = {};
      if (!people.rows.some((row) => row.id === data.designer) && existing?.rows[0]?.designer_id !== data.designer) {
        personErrors.designer_id = "Choose an active designer.";
      }
      if (!people.rows.some((row) => row.id === data.merchandiser) && existing?.rows[0]?.merchandiser_id !== data.merchandiser) {
        personErrors.merchandiser_id = "Choose an active merchandiser.";
      }
      if (!people.rows.some((row) => row.id === data.director) && existing?.rows[0]?.director_id !== data.director) {
        personErrors.director_id = "Choose an active approver.";
      }
      if (data.referenceId) {
        const refRow = await client.query("SELECT id FROM techpacks WHERE id=$1", [data.referenceId]);
        if (!refRow.rows[0]) personErrors.reference_techpack_id = "Selected reference style no longer exists.";
      }
      if (Object.keys(personErrors).length) throw fieldErrorsFrom(personErrors);

      type StagedRow = {
        id: string;
        category: string;
        original_name: string;
        mime_type: string;
        size_bytes: number;
        content: Buffer | null;
        storage_backend: "database" | "r2";
        object_key: string | null;
        object_bucket: string | null;
      };
      let stagedRows: StagedRow[] = [];
      if (stagedIds.length) {
        const stagedResult = await client.query<StagedRow>(
          `SELECT id, category, original_name, mime_type, size_bytes, content, storage_backend, object_key, object_bucket
           FROM techpack_staged_uploads
           WHERE id = ANY($1::uuid[]) AND uploaded_by = $2
           FOR UPDATE`,
          [stagedIds, actor.id]
        );
        stagedRows = stagedResult.rows;
        if (stagedRows.length !== stagedIds.length) {
          throw fieldError(UPLOADS_FIELD, "One or more uploaded files are no longer available. Reselect your files and try again.");
        }
        const totalSize =
          stagedRows.reduce((sum, row) => sum + row.size_bytes, 0) +
          directUploads.reduce((sum, file) => sum + file.data.length, 0);
        if (totalSize > MAX_TECHPACK_TOTAL_BYTES) {
          throw fieldError(UPLOADS_FIELD, "Total upload size cannot exceed 250 MB per submission.");
        }
      }

      const values = [
        data.name,
        data.code,
        data.gender,
        data.category,
        data.collection,
        data.season,
        data.fit,
        data.sleeve,
        data.neck,
        data.orderType,
        data.referenceId,
        data.targetLaunchDate,
        data.designer,
        data.merchandiser,
        data.director,
        data.featureTags,
        data.channels,
        data.description,
        data.sellingPoints,
        data.remarks,
      ];

      if (id) {
        if (field(form, "files_only") !== "1") {
          if (existing?.rows[0].code !== data.code) {
            throw fieldError("code", "The style number cannot be changed after SKUs are created.");
          }
          if (existing?.rows[0].gender !== data.gender) {
            throw fieldError("gender", "Gender cannot be changed after the tech pack is created.");
          }
          await client.query(
            `UPDATE techpacks
             SET name=$1, code=$2, gender=$3, category=$4, collection_type=$5, season=$6,
                 fit=$7, sleeve=$8, neck_type=$9, order_type=$10, reference_techpack_id=$11,
                 target_launch_date=$12, designer_id=$13, merchandiser_id=$14, director_id=$15,
                 feature_tags=$16, channels=$17, description=$18, selling_points=$19, remarks=$20,
                 updated_at=now()
             WHERE id=$21`,
            [...values, id]
          );
          await client.query("UPDATE erp_skus SET product_name=$1, updated_at=now() WHERE techpack_id=$2", [data.name, id]);
        }
      } else {
        const result = await client.query<{ id: number }>(
          `INSERT INTO techpacks (
             name, code, gender, category, collection_type, season,
             fit, sleeve, neck_type, order_type, reference_techpack_id,
             target_launch_date, designer_id, merchandiser_id, director_id,
             feature_tags, channels, description, selling_points, remarks,
             created_month, created_by
           )
           VALUES (
             $1,$2,$3,$4,$5,$6,
             $7,$8,$9,$10,$11,
             $12,$13,$14,$15,
             $16,$17,$18,$19,$20,
             date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')::date, $21
           )
           RETURNING id`,
          [...values, actor.id]
        );
        id = result.rows[0].id;
        const skuRows = matrix.map((item, index) => {
          const linked = options.find((option) => option.id === selected[index]);
          return {
            sku: item.sku,
            color: item.color,
            size: item.size,
            store: linked?.store ?? null,
            product_id: linked?.productId ?? null,
            variant_id: linked?.id ?? null,
            product: linked?.product ?? null,
            variant: linked?.variant ?? null,
            shopify_sku: linked?.sku ?? null,
          };
        });
        await client.query(
          `INSERT INTO erp_skus (techpack_id,sku,product_name,color,size,shopify_store_domain,shopify_product_id,shopify_variant_id,shopify_product_name,shopify_variant_name,shopify_sku)
           SELECT $1,x.sku,$2,x.color,x.size,x.store,x.product_id,x.variant_id,x.product,x.variant,x.shopify_sku
           FROM jsonb_to_recordset($3::jsonb) AS x(sku text,color text,size text,store text,product_id text,variant_id text,product text,variant text,shopify_sku text)`,
          [id, data.name, JSON.stringify(skuRows)]
        );
      }

      for (const staged of stagedRows) {
        await client.query(
          `INSERT INTO techpack_files (techpack_id,category,original_name,mime_type,size_bytes,content,uploaded_by,storage_backend,object_key,object_bucket)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            id,
            staged.category,
            staged.original_name,
            staged.mime_type,
            staged.size_bytes,
            staged.content,
            actor.id,
            staged.storage_backend,
            staged.object_key,
            staged.object_bucket,
          ]
        );
      }
      if (stagedRows.length) {
        await client.query("DELETE FROM techpack_staged_uploads WHERE id = ANY($1::uuid[])", [stagedRows.map((row) => row.id)]);
      }

      for (let i = 0; i < directUploads.length; i++) {
        const file = directUploads[i];
        const stored = storedDirectUploads[i];
        await client.query(
          `INSERT INTO techpack_files (techpack_id,category,original_name,mime_type,size_bytes,content,uploaded_by,storage_backend,object_key,object_bucket)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [id, file.category, file.name, file.mime, file.data.length, stored.content, actor.id, stored.backend, stored.key, stored.bucket]
        );
      }

      commitStarted = true;
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    if (!commitStarted) {
      const cleanup = await Promise.allSettled(storedDirectUploads.map(discardNewUpload));
      for (const result of cleanup) {
        if (result.status === "rejected") console.error("New upload cleanup failed", result.reason);
      }
    }
    return failure(error);
  }

  revalidatePath("/techpacks");
  revalidatePath("/products");
  revalidatePath(`/techpacks/${id}`);
  redirect(`/techpacks/${id}`);
}

export async function updateTechpackStatus(_prev: TechpackState, form: FormData): Promise<TechpackState> {
  await requirePermission("techpacks_manage");
  let id: number;
  let status: TechpackStatus;
  try {
    id = positiveId(field(form, "id"));
    const value = field(form, "status");
    if (!isTechpackStatus(value)) throw fieldError("status", "Choose a valid style status.");
    status = value;
    const result = await pool.query(
      "UPDATE techpacks SET status=$1, updated_at=now() WHERE id=$2",
      [status, id]
    );
    if (!result.rowCount) throw new Error("This tech pack no longer exists.");
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/techpacks");
  revalidatePath("/products");
  revalidatePath(`/techpacks/${id}`);
  return { success: `Tech pack status updated to ${status}.` };
}

export async function mapSku(_prev: TechpackState, form: FormData): Promise<TechpackState> {
  await requirePermission("techpacks_manage");
  try {
    const id = positiveId(field(form, "sku_id"));
    const techpack = positiveId(field(form, "techpack_id"));
    const variant = field(form, "shopify_variant_id", 100);
    let option: ShopifyOption | undefined;
    if (variant) {
      const result = await getSelectedShopifyVariants([variant]);
      if (result.error) throw new Error("Shopify could not be reached. Try again later.");
      option = result.options.find((entry) => entry.id === variant);
      if (!option) throw new Error("The selected Shopify variant is no longer available.");
    }
    const result = await pool.query(
      `UPDATE erp_skus SET shopify_store_domain=$1,shopify_product_id=$2,shopify_variant_id=$3,shopify_product_name=$4,shopify_variant_name=$5,shopify_sku=$6,updated_at=now() WHERE id=$7 AND techpack_id=$8`,
      [option?.store ?? null, option?.productId ?? null, option?.id ?? null, option?.product ?? null, option?.variant ?? null, option?.sku ?? null, id, techpack]
    );
    if (!result.rowCount) throw new Error("This SKU no longer exists.");
    revalidatePath(`/techpacks/${techpack}`);
    revalidatePath("/products");
    return { success: variant ? "Shopify variant mapped." : "Shopify mapping removed." };
  } catch (error) {
    return failure(error);
  }
}

export async function addSkuCombinations(_prev: TechpackState, form: FormData): Promise<TechpackState> {
  await requirePermission("techpacks_manage");
  try {
    const id = positiveId(field(form, "techpack_id"));
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<{ name: string; code: string; brand_sku: string | null }>(
        "SELECT name, code, brand_sku FROM techpacks WHERE id=$1 FOR UPDATE",
        [id]
      );
      if (!rows[0]) throw new Error("This tech pack no longer exists.");
      const matrix = buildSkuMatrix(rows[0].brand_sku || rows[0].code, field(form, "colors", 1500), field(form, "sizes", 1500));
      await client.query(
        `INSERT INTO erp_skus (techpack_id,sku,product_name,color,size)
         SELECT $1,x.sku,$2,x.color,x.size FROM jsonb_to_recordset($3::jsonb) AS x(sku text,color text,size text)`,
        [id, rows[0].name, JSON.stringify(matrix)]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    revalidatePath(`/techpacks/${id}`);
    revalidatePath("/products");
    return { success: "SKU combinations added." };
  } catch (error) {
    return failure(error);
  }
}
