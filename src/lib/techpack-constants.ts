/** Sentinel used by dropdowns that allow a custom "Other" value. */
export const CUSTOM_OPTION_VALUE = "__custom__";

export const GENDER_OPTIONS = ["Men", "Women", "Unisex", "Boys", "Girls"] as const;

export const CATEGORY_OPTIONS = [
  "Compression tee",
  "T-Shirt",
  "Oversized tee",
  "Tank / Stringer",
  "Polo",
  "Shorts",
  "Joggers",
  "Track pants",
  "Leggings",
  "Tights",
  "Sports bra",
  "Crop top",
  "Hoodie",
  "Sweatshirt",
  "Jacket",
  "Co-ord set",
  "Bodysuit",
  "Socks",
  "Accessories",
  "Footwear",
] as const;

export const COLLECTION_DROP_OPTIONS = [
  "Core",
  "Seasonal",
  "Drop",
  "Performance",
  "Training",
  "Running",
  "Lifestyle",
  "Limited Edition",
] as const;

export const SEASON_OPTIONS = [
  "SS25",
  "AW25",
  "SS26",
  "AW26",
  "SS27",
  "AW27",
  "SS28",
  "AW28",
  "Carryover",
] as const;

export const FIT_OPTIONS = [
  "Compression",
  "Slim",
  "Muscle",
  "Regular",
  "Relaxed",
  "Oversized",
  "Boxy",
  "Athletic",
  "High-rise",
  "Mid-rise",
  "Not applicable",
] as const;

export const SLEEVE_OPTIONS = [
  "Half sleeve",
  "Full sleeve",
  "Sleeveless",
  "3/4 sleeve",
  "Cap sleeve",
  "Raglan",
  "Drop shoulder",
  "Not applicable",
] as const;

export const NECK_TYPE_OPTIONS = [
  "Round neck",
  "Crew neck",
  "V-neck",
  "Mock neck",
  "High neck",
  "Polo / Collar",
  "Hooded",
  "Scoop neck",
  "Square neck",
  "Halter",
  "Zip neck",
  "Not applicable",
] as const;

export const ORDER_TYPE_OPTIONS = ["New", "Repeat", "Modification"] as const;

export const CHANNEL_OPTIONS = ["Website", "Marketplaces", "B2B dealers", "Offline"] as const;

export const TECHPACK_UPLOAD_CATEGORIES = [
  { key: "front", title: "Front" },
  { key: "back", title: "Back" },
  { key: "other", title: "Other files" },
] as const;

export type TechpackUploadCategory = (typeof TECHPACK_UPLOAD_CATEGORIES)[number]["key"];

export const MAX_TECHPACK_FILES = 10;
export const MAX_TECHPACK_FILE_BYTES = 100 * 1024 * 1024;
export const MAX_TECHPACK_TOTAL_BYTES = 250 * 1024 * 1024;

/** Derive a clean SKU-safe style number from a style name. */
export function generateStyleNumber(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[/']/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleaned) return "";
  if (cleaned.length <= 32) return cleaned;
  const truncated = cleaned.slice(0, 32).replace(/-+$/, "");
  const lastDash = truncated.lastIndexOf("-");
  return lastDash >= 8 ? truncated.slice(0, lastDash) : truncated;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
