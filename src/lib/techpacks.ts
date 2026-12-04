import { query } from "./db";
import type { TechpackStatus } from "./techpack-status";

export type PersonOption = { id: number; name: string; email: string; is_active: boolean };
export type StyleOption = { id: number; name: string; code: string };
export type ShopifyOption = { id: string; productId: string; product: string; variant: string; sku: string | null; store: string };
export type ShopifyProductPrefill = {
  id: string;
  title: string;
  productType: string;
  description: string;
  tags: string[];
  colors: string[];
  sizes: string[];
};

export async function getPeople(includeIds: number[] = []): Promise<PersonOption[]> {
  const { rows } = await query<PersonOption>("SELECT id, name, email, is_active FROM users WHERE is_active OR id=ANY($1::int[]) ORDER BY name, id", [includeIds]);
  return rows;
}

export async function getStyleOptions(excludeId?: number): Promise<StyleOption[]> {
  const { rows } = await query<StyleOption>(
    "SELECT id, name, code FROM techpacks WHERE ($1::int IS NULL OR id <> $1) ORDER BY name, id",
    [excludeId ?? null]
  );
  return rows;
}

export type Techpack = {
  id: number;
  name: string;
  code: string;
  gender: string | null;
  category: string | null;
  collection_type: string | null;
  season: string;
  fit: string | null;
  sleeve: string | null;
  neck_type: string | null;
  order_type: string;
  reference_techpack_id: number | null;
  target_launch_date: string | null;
  designer_id: number;
  merchandiser_id: number | null;
  director_id: number;
  feature_tags: string[];
  channels: string[];
  description: string | null;
  selling_points: string | null;
  remarks: string | null;
  created_month: string;
  created_at: string;
  brand_sku?: string | null;
  pp_status: "pending" | "approved" | "rejected";
  pp_notes: string | null;
  pp_decided_at: string | null;
  pp_decided_by: number | null;
  pp_rework_count: number;
  status: TechpackStatus;
};

export type ErpSku = {
  id: number;
  sku: string;
  product_name: string;
  color: string;
  size: string;
  shopify_store_domain: string | null;
  shopify_variant_id: string | null;
  shopify_product_name: string | null;
  shopify_variant_name: string | null;
  shopify_sku: string | null;
};

export type TechpackFile = {
  id: number;
  category: string;
  original_name: string;
  size_bytes: number;
  mime_type: string;
};
