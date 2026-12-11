import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { createTransferSchema } from "@/validations/warehouse";
import { listTransfers, createTransfer } from "@/services/warehouse.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:view") && !hasPermission(user, "inventory:read")) {
    return errorResponse("Forbidden", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || undefined;
    const locationId = searchParams.get("locationId") || undefined;
    const search = searchParams.get("search") || undefined;

    const transfers = await listTransfers({ status, locationId, search });
    return successResponse({ transfers });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load transfers",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:transfer_create")) {
    return errorResponse("Forbidden: Missing transfer creation permission", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const body = await request.json();
    const parsed = createTransferSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(
        parsed.error.issues.map((i) => i.message).join(", "),
        HTTP_STATUS.BAD_REQUEST
      );
    }

    const transfer = await createTransfer(parsed.data, {
      id: user.id,
      name: user.name,
      ip: request.headers.get("x-forwarded-for") || undefined,
    });
    return successResponse({ transfer }, HTTP_STATUS.CREATED);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to create transfer",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

