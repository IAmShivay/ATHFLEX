import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";

const load = createRequire(import.meta.url);

function loadTs(filePath, mocks = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(filePath, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const resolve = (id) => {
    if (id in mocks) return mocks[id];
    if (id.startsWith("@/")) return loadTs(`src/${id.slice(2)}.ts`, mocks);
    if (id.startsWith("./")) {
      const dir = filePath.slice(0, filePath.lastIndexOf("/"));
      return loadTs(`${dir}/${id.slice(2)}.ts`, mocks);
    }
    return load(id);
  };
  vm.runInNewContext(source, { exports, require: resolve, Buffer, Response, FormData, File });
  return exports;
}

const constants = loadTs("src/lib/techpack-constants.ts");
const validation = loadTs("src/lib/techpack-file-validation.ts");
const production = loadTs("src/lib/production.ts", { "./db": { query: async () => ({ rows: [] }) } });

test("generateStyleNumber derives clean uppercase SKU-safe codes from style names", () => {
  assert.equal(constants.generateStyleNumber("ACE Compression T-Shirt H/S"), "ACE-COMPRESSION-T-SHIRT-HS");
  assert.equal(constants.generateStyleNumber("Flex Seamless Leggings"), "FLEX-SEAMLESS-LEGGINGS");
  assert.equal(constants.generateStyleNumber("   ---   "), "");
  const longCode = constants.generateStyleNumber("Edge Compression Performance Half Sleeve Training Tee V2");
  assert.ok(longCode.length <= 32);
  assert.match(longCode, /^[A-Z0-9][A-Z0-9-]*[A-Z0-9]$/);
});

test("upload validation removes size_chart and supports files up to 100 MB", () => {
  assert.deepEqual(
    Array.from(constants.TECHPACK_UPLOAD_CATEGORIES, (c) => c.key),
    ["front", "back", "other"]
  );
  assert.equal(validation.isUploadCategory("front"), true);
  assert.equal(validation.isUploadCategory("back"), true);
  assert.equal(validation.isUploadCategory("other"), true);
  assert.equal(validation.isUploadCategory("size_chart"), false);

  assert.equal(validation.validateUploadSize(0), "The selected file is empty.");
  assert.equal(validation.validateUploadSize(20 * 1024 * 1024), null);
  assert.equal(validation.validateUploadSize(100 * 1024 * 1024), null);
  assert.match(validation.validateUploadSize(100 * 1024 * 1024 + 1), /100 MB/);
});

test("magic-byte inspection verifies supported tech pack formats and rejects spoofed files", () => {
  assert.equal(validation.detectUploadMime("pack.pdf", Buffer.from("%PDF-1.7\n...")), "application/pdf");
  assert.equal(
    validation.detectUploadMime("front.png", Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0])),
    "image/png"
  );
  assert.equal(validation.detectUploadMime("back.jpg", Buffer.from([255, 216, 255, 224])), "image/jpeg");
  assert.equal(validation.detectUploadMime("look.webp", Buffer.from("RIFF1234WEBP")), "image/webp");
  assert.equal(
    validation.detectUploadMime("bom.xlsx", Buffer.from([80, 75, 3, 4, 20, 0])),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  assert.equal(validation.detectUploadMime("fake.pdf", Buffer.from("not a pdf")), null);
  assert.equal(validation.detectUploadMime("fake.jpg", Buffer.from("%PDF-1.7")), null);
  assert.equal(validation.sanitizeUploadFilename("C:\\fakepath\\tech\x00pack.pdf"), "techpack.pdf");
});

test("staged upload endpoint checks permissions, rejects size_chart, and stages valid PDFs", async () => {
  let currentUser = null;
  let permitted = false;
  const queries = [];
  const route = loadTs("src/app/api/techpacks/uploads/route.ts", {
    "@/lib/dal": { getOptionalUser: async () => currentUser },
    "@/lib/permissions": { hasPermission: () => permitted },
    "@/lib/db": {
      pool: {
        query: async (sql, params) => {
          queries.push({ sql, params });
          return { rows: [] };
        },
      },
    },
    "@/lib/file-storage": {
      storeFile: async (data) => ({ backend: "database", key: null, bucket: null, content: data }),
      discardNewUpload: async () => {},
    },
  });

  const makeReq = (category, bytes, name = "techpack.pdf") => {
    const form = new FormData();
    form.set("category", category);
    form.set("file", new File([bytes], name, { type: "application/pdf" }));
    return { formData: async () => form };
  };

  assert.equal((await route.POST(makeReq("other", Buffer.from("%PDF-1.7")))).status, 401);
  currentUser = { id: 7 };
  assert.equal((await route.POST(makeReq("other", Buffer.from("%PDF-1.7")))).status, 403);
  permitted = true;
  assert.equal((await route.POST(makeReq("size_chart", Buffer.from("%PDF-1.7")))).status, 400);

  const okRes = await route.POST(makeReq("other", Buffer.from("%PDF-1.7\nlarge techpack")));
  assert.equal(okRes.status, 201);
  const body = await okRes.json();
  assert.equal(body.category, "other");
  assert.equal(body.name, "techpack.pdf");
  assert.ok(queries.some((q) => q.sql.includes("INSERT INTO techpack_staged_uploads")));
});

test("styleSkuLabel works without color_family while preserving legacy labels", () => {
  assert.equal(
    production.styleSkuLabel({ code: "ACE-CMP-HS", color_family: null, name: "ACE Compression Tee" }),
    "ACE-CMP-HS-ACE-Compression-Tee"
  );
  assert.equal(
    production.styleSkuLabel({ code: "AF1023", color_family: "Black", name: "Jogger" }),
    "AF1023-Black-Jogger"
  );
});

test("migration 006 drops legacy NOT NULL constraints, lifts 5 MB limit, and adds new style fields", () => {
  const sql = fs.readFileSync("scripts/migrations/006_style_details_and_uploads.sql", "utf8");
  for (const needle of [
    "ALTER COLUMN theme DROP NOT NULL",
    "ALTER COLUMN color_family DROP NOT NULL",
    "ALTER COLUMN tpg_code DROP NOT NULL",
    "ADD COLUMN IF NOT EXISTS gender",
    "ADD COLUMN IF NOT EXISTS category",
    "ADD COLUMN IF NOT EXISTS fit",
    "ADD COLUMN IF NOT EXISTS sleeve",
    "ADD COLUMN IF NOT EXISTS reference_techpack_id",
    "ADD COLUMN IF NOT EXISTS target_launch_date",
    "ADD COLUMN IF NOT EXISTS merchandiser_id",
    "ADD COLUMN IF NOT EXISTS feature_tags",
    "ADD COLUMN IF NOT EXISTS channels",
    "ADD COLUMN IF NOT EXISTS selling_points",
    "104857600",
    "CREATE TABLE IF NOT EXISTS techpack_staged_uploads",
  ]) {
    assert.ok(sql.includes(needle), `Missing migration clause: ${needle}`);
  }
});

const statuses = loadTs("src/lib/techpack-status.ts");

test("tech pack lifecycle exposes the ten client statuses grouped from planning to closed", () => {
  assert.deepEqual(Array.from(statuses.TECHPACK_STATUSES), [
    "On Hold",
    "Monthly Plan",
    "Future Planning",
    "In Sampling",
    "Sample On Hold",
    "Sample Approved",
    "Ready for Production",
    "PO on Hold",
    "In Production",
    "Completed / Closed",
  ]);
  assert.deepEqual(
    Array.from(statuses.TECHPACK_STATUS_GROUPS, (group) => [group.label, Array.from(group.statuses)]),
    [
      ["Planning", ["On Hold", "Monthly Plan", "Future Planning"]],
      ["Sampling", ["In Sampling", "Sample On Hold", "Sample Approved"]],
      ["Production", ["Ready for Production", "PO on Hold", "In Production"]],
      ["Closed", ["Completed / Closed"]],
    ]
  );
  assert.equal(statuses.isTechpackStatus("Sample Approved"), true);
  assert.equal(statuses.isTechpackStatus("sample approved"), false);
  assert.equal(statuses.isTechpackStatus("Archived"), false);
  assert.equal(statuses.techpackStatusFilter("In Production"), "In Production");
  assert.equal(statuses.techpackStatusFilter("Bogus"), "all");
  assert.equal(statuses.techpackStatusFilter(undefined), "all");
});

test("status counts are zero-filled and count rows by lifecycle status", () => {
  const empty = statuses.emptyStatusCounts();
  assert.equal(Object.keys(empty).length, 10);
  assert.ok(Object.values(empty).every((count) => count === 0));
  const counts = statuses.countStatuses([
    { status: "In Sampling" },
    { status: "In Sampling" },
    { status: "Completed / Closed" },
  ]);
  assert.equal(counts["In Sampling"], 2);
  assert.equal(counts["Completed / Closed"], 1);
  assert.equal(counts["Monthly Plan"], 0);
});

test("migration 007 adds a validated, backfilled lifecycle status with an index", () => {
  const sql = fs.readFileSync("scripts/migrations/007_techpack_status.sql", "utf8");
  for (const status of statuses.TECHPACK_STATUSES) {
    assert.ok(sql.includes(`'${status}'`), `Missing status in migration: ${status}`);
  }
  for (const needle of [
    "ADD COLUMN status text NOT NULL DEFAULT 'Monthly Plan'",
    "techpacks_status_check",
    "CREATE INDEX IF NOT EXISTS techpacks_status_idx",
    "WHEN pp_status = 'approved' THEN 'Sample Approved'",
    "WHEN pp_status = 'rejected' THEN 'Sample On Hold'",
  ]) {
    assert.ok(sql.includes(needle), `Missing migration clause: ${needle}`);
  }
});
