import { getOptionalUser } from "@/lib/dal";
import { hasPermission } from "@/lib/permissions";
import { getShopifyProductPrefill } from "@/lib/shopify-variants";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getOptionalUser();
  const headers = { "Cache-Control": "private, no-store" };
  if (!user) return Response.json({ error: "Sign in to load Shopify products." }, { status: 401, headers });
  if (!hasPermission(user, "techpacks_manage")) {
    return Response.json({ error: "You do not have access to view Shopify product details." }, { status: 403, headers });
  }
  const { id } = await context.params;
  const result = await getShopifyProductPrefill(id);
  return Response.json(result, { status: result.error && !result.product ? 502 : 200, headers });
}
