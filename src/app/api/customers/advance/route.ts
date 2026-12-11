import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { customerAdvanceSchema } from "@/validations/customer";
import { recordCustomerAdvance } from "@/services/customer.service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const currentUser = await getCurrentUser(request);
  if (!currentUser) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }
  if (
    !hasPermission(currentUser, "farmers:manage") &&
    !hasPermission(currentUser, "ledger:manage") &&
    !hasPermission(currentUser, "billing:create")
  ) {
    return errorResponse(
      "Forbidden: You lack permission to receive customer advance deposits",
      HTTP_STATUS.FORBIDDEN
    );
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON payload", HTTP_STATUS.BAD_REQUEST);
  }

  const headerIdempotencyKey =
    request.headers.get("x-idempotency-key") || request.headers.get("idempotency-key");
  if (headerIdempotencyKey && !body.idempotencyKey) {
    body.idempotencyKey = headerIdempotencyKey.trim();
  }

  const parsed = customerAdvanceSchema.safeParse(body);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return errorResponse(errorMsg, HTTP_STATUS.BAD_REQUEST);
  }

  try {
    const result = await recordCustomerAdvance(parsed.data, {
      id: currentUser.id,
      name: currentUser.name,
    });
    return successResponse(result, HTTP_STATUS.CREATED);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to record customer advance";
    return errorResponse(message, HTTP_STATUS.BAD_REQUEST);
  }
}

