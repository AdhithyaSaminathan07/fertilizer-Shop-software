import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { issueRentalSchema } from "@/validations/rental";
import { issueEquipmentRental, listEquipmentRentals } from "@/services/rental.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "billing:view") && !hasPermission(user, "settings:view")) {
    return errorResponse("Forbidden", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { searchParams } = new URL(request.url);
    const status = (searchParams.get("status") as "ACTIVE" | "RETURNED" | "ALL") || "ALL";
    const rentals = await listEquipmentRentals({ status });
    return successResponse({ rentals });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load equipment rentals",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "billing:create")) {
    return errorResponse("Forbidden: Missing permission to issue equipment rentals", HTTP_STATUS.FORBIDDEN);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON payload", HTTP_STATUS.BAD_REQUEST);
  }

  const parsed = issueRentalSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      parsed.error.issues.map((i) => i.message).join(", "),
      HTTP_STATUS.BAD_REQUEST
    );
  }

  try {
    const rental = await issueEquipmentRental(parsed.data, {
      id: user.id,
      name: user.name,
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
    });
    return successResponse({ rental }, HTTP_STATUS.CREATED);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to issue equipment rental",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

