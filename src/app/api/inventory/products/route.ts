import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { inventoryAddProductSchema } from "@/validations/inventory";
import { createProductWithOpeningStock } from "@/services/inventory.service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const currentUser = await getCurrentUser(request);
  if (!currentUser) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }
  if (!hasPermission(currentUser, "inventory:write")) {
    return errorResponse(
      "Forbidden: You lack permission to create products with initial stock",
      HTTP_STATUS.FORBIDDEN
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON payload", HTTP_STATUS.BAD_REQUEST);
  }

  const parsed = inventoryAddProductSchema.safeParse(body);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return errorResponse(errorMsg, HTTP_STATUS.BAD_REQUEST);
  }

  const ipAddress =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  try {
    const result = await createProductWithOpeningStock(parsed.data, {
      id: currentUser.id,
      name: currentUser.name,
      ip: ipAddress,
    });

    return successResponse(
      {
        ...result,
        message: result.deduplicated
          ? "Product and initial stock already recorded"
          : "Product created with initial stock successfully",
      },
      result.deduplicated ? HTTP_STATUS.OK : HTTP_STATUS.CREATED
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create product with stock";
    const status = msg.toLowerCase().includes("already exists")
      ? HTTP_STATUS.CONFLICT
      : HTTP_STATUS.BAD_REQUEST;
    return errorResponse(msg, status);
  }
}

