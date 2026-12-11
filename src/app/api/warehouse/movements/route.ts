import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { getWarehouseMovements } from "@/services/warehouse.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:view") && !hasPermission(user, "warehouse:reports") && !hasPermission(user, "inventory:read")) {
    return errorResponse("Forbidden", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { searchParams } = new URL(request.url);
    const locationId = searchParams.get("locationId") || undefined;
    const movementType = searchParams.get("movementType") || undefined;
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;

    const movements = await getWarehouseMovements({
      locationId,
      movementType,
      startDate,
      endDate,
    });
    return successResponse({ movements });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load warehouse movements",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

