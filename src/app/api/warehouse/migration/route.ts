import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import {
  initializeLocationsSchema,
  allocateStockMigrationSchema,
} from "@/validations/warehouse";
import {
  previewWarehouseMigration,
  initializeWarehouseLocations,
  executeStockAllocationMigration,
} from "@/services/warehouse-migration.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (user.role !== "OWNER") {
    return errorResponse("Forbidden: Only OWNER can inspect warehouse migration", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const preview = await previewWarehouseMigration();
    return successResponse(preview);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to preview warehouse migration",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (user.role !== "OWNER") {
    return errorResponse("Forbidden: Only OWNER can execute warehouse setup or migration", HTTP_STATUS.FORBIDDEN);
  }

  const actor = {
    id: user.id,
    name: user.name,
    ip: request.headers.get("x-forwarded-for") || undefined,
  };

  try {
    const body = await request.json();
    const action = String(body?.action || "");

    if (action === "initialize_locations") {
      const parsed = initializeLocationsSchema.safeParse(body);
      if (!parsed.success) {
        return errorResponse(
          parsed.error.issues[0]?.message || "Invalid location setup payload",
          HTTP_STATUS.BAD_REQUEST
        );
      }
      const locations = await initializeWarehouseLocations(
        {
          retailLocation: parsed.data.retailLocation,
          warehouses: parsed.data.warehouses,
        },
        actor
      );
      return successResponse({ locations }, HTTP_STATUS.CREATED);
    }

    if (action === "allocate_stock") {
      const parsed = allocateStockMigrationSchema.safeParse(body);
      if (!parsed.success) {
        return errorResponse(
          parsed.error.issues[0]?.message || "Invalid stock allocation payload",
          HTTP_STATUS.BAD_REQUEST
        );
      }
      const result = await executeStockAllocationMigration(
        parsed.data.allocations,
        actor,
        parsed.data.idempotencyKey
      );
      return successResponse(result);
    }

    return errorResponse("Invalid migration action", HTTP_STATUS.BAD_REQUEST);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Migration action failed";
    if (msg.includes("already configured") || msg.includes("E11000")) {
      return errorResponse(msg, HTTP_STATUS.CONFLICT);
    }
    if (msg.includes("not found")) {
      return errorResponse(msg, HTTP_STATUS.NOT_FOUND);
    }
    if (
      msg.includes("required") ||
      msg.includes("Invalid") ||
      msg.includes("Cannot allocate") ||
      msg.includes("inactive") ||
      msg.includes("must be")
    ) {
      return errorResponse(msg, HTTP_STATUS.BAD_REQUEST);
    }
    return errorResponse("Migration action failed", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}

