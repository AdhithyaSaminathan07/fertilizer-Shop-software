import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { createRentalEquipmentSchema } from "@/validations/rental";
import { createRentalEquipment, listRentalEquipment } from "@/services/rental.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "settings:view") && !hasPermission(user, "billing:view")) {
    return errorResponse("Forbidden", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { searchParams } = new URL(request.url);
    const status = (searchParams.get("status") as "ACTIVE" | "INACTIVE" | "ALL") || "ALL";
    const onlyAvailable = searchParams.get("onlyAvailable") === "true";
    const equipment = await listRentalEquipment({ status, onlyAvailable });
    return successResponse({ equipment });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load rental equipment",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "settings:manage")) {
    return errorResponse("Forbidden: Missing settings management permission", HTTP_STATUS.FORBIDDEN);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON payload", HTTP_STATUS.BAD_REQUEST);
  }

  const parsed = createRentalEquipmentSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      parsed.error.issues.map((i) => i.message).join(", "),
      HTTP_STATUS.BAD_REQUEST
    );
  }

  try {
    const equipment = await createRentalEquipment(parsed.data, {
      id: user.id,
      name: user.name,
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
    });
    return successResponse({ equipment }, HTTP_STATUS.CREATED);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to create rental equipment",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

