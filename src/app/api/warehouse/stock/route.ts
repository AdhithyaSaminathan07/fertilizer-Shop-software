import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { getWarehouseStockList } from "@/services/warehouse.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:view") && !hasPermission(user, "inventory:read")) {
    return errorResponse("Forbidden: Missing warehouse view permission", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { searchParams } = new URL(request.url);
    const locationId = searchParams.get("locationId") || undefined;
    const search = searchParams.get("search") || undefined;
    const categoryId = searchParams.get("categoryId") || undefined;
    const batchNumber = searchParams.get("batchNumber") || undefined;
    const expiryBucket = searchParams.get("expiryBucket") || undefined;
    const includeRetail = searchParams.get("includeRetail") === "true";

    const data = await getWarehouseStockList({
      locationId,
      search,
      categoryId,
      batchNumber,
      expiryBucket,
      includeRetail,
    });
    return successResponse(data);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load warehouse stock",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

