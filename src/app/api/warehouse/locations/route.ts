import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { createLocationSchema } from "@/validations/warehouse";
import { listLocations, createLocation } from "@/services/warehouse.service";
import { ensureRetailLocation } from "@/services/warehouse-stock.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:view") && !hasPermission(user, "inventory:read")) {
    return errorResponse("Forbidden: Missing warehouse view permission", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { searchParams } = new URL(request.url);
    const type = (searchParams.get("type") as "RETAIL" | "WAREHOUSE" | "ALL") || "ALL";
    const status = (searchParams.get("status") as "ACTIVE" | "INACTIVE" | "ALL") || "ALL";
    const search = searchParams.get("search") || undefined;

    let retailProvisioningError: string | undefined;
    if (type === "ALL" || type === "RETAIL") {
      try {
        await ensureRetailLocation();
      } catch (provErr) {
        retailProvisioningError =
          provErr instanceof Error
            ? provErr.message
            : "Unable to provision Retail Inventory location.";
      }
    }

    const locations = await listLocations({ type, status, search });
    return successResponse({ locations, retailProvisioningError });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load locations",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:manage")) {
    return errorResponse("Forbidden: Missing warehouse management permission", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const body = await request.json();
    const parsed = createLocationSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(
        parsed.error.issues.map((i) => i.message).join(", "),
        HTTP_STATUS.BAD_REQUEST
      );
    }

    const location = await createLocation(parsed.data, {
      id: user.id,
      name: user.name,
      ip: request.headers.get("x-forwarded-for") || undefined,
    });

    return successResponse({ location }, HTTP_STATUS.CREATED);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to create location",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

