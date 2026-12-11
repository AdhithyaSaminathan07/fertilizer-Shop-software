import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import {
  createWarehouseAuditSchema,
  updateWarehouseAuditSchema,
} from "@/validations/warehouse";
import {
  listWarehouseAudits,
  createWarehouseAudit,
  updateAndSubmitWarehouseAudit,
  approveOrRejectWarehouseAudit,
} from "@/services/warehouse.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:view") && !hasPermission(user, "warehouse:audit")) {
    return errorResponse("Forbidden", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { searchParams } = new URL(request.url);
    const locationId = searchParams.get("locationId") || undefined;
    if (locationId && !mongoose.Types.ObjectId.isValid(locationId)) {
      return errorResponse("Invalid locationId", HTTP_STATUS.BAD_REQUEST);
    }
    const sessions = await listWarehouseAudits(locationId);
    return successResponse({ sessions });
  } catch {
    return errorResponse("Failed to load warehouse audits", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:audit") && !hasPermission(user, "inventory:adjust")) {
    return errorResponse("Forbidden: Missing warehouse audit permission", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const body = await request.json();
    const parsed = createWarehouseAuditSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(
        parsed.error.issues.map((i) => i.message).join(", "),
        HTTP_STATUS.BAD_REQUEST
      );
    }

    const session = await createWarehouseAudit(
      parsed.data,
      { id: user.id, name: user.name, ip: request.headers.get("x-forwarded-for") || undefined }
    );
    return successResponse({ session }, HTTP_STATUS.CREATED);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to start warehouse audit";
    if (msg.includes("No stock records") || msg.includes("required")) {
      return errorResponse(msg, HTTP_STATUS.BAD_REQUEST);
    }
    return errorResponse("Failed to start warehouse audit", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);

  try {
    const body = await request.json();
    const parsed = updateWarehouseAuditSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(
        parsed.error.issues.map((i) => i.message).join(", "),
        HTTP_STATUS.BAD_REQUEST
      );
    }

    const { sessionId, action, items, notes, approvalNotes, rejectionReason } = parsed.data;
    const actor = {
      id: user.id,
      name: user.name,
      ip: request.headers.get("x-forwarded-for") || undefined,
    };

    if (action === "save" || action === "submit") {
      if (!hasPermission(user, "warehouse:audit") && !hasPermission(user, "inventory:adjust")) {
        return errorResponse("Forbidden", HTTP_STATUS.FORBIDDEN);
      }
      const session = await updateAndSubmitWarehouseAudit(
        sessionId,
        { action, items: items || [], notes },
        actor
      );
      return successResponse({ session });
    }

    if (action === "approve" || action === "reject") {
      if (!hasPermission(user, "warehouse:audit_approve") && !hasPermission(user, "inventory:approve")) {
        return errorResponse("Forbidden: Missing audit approval permission", HTTP_STATUS.FORBIDDEN);
      }
      const session = await approveOrRejectWarehouseAudit(
        sessionId,
        {
          decision: action === "approve" ? "APPROVE" : "REJECT",
          approvalNotes: approvalNotes || rejectionReason,
        },
        actor
      );
      return successResponse({ session });
    }

    return errorResponse("Invalid audit action", HTTP_STATUS.BAD_REQUEST);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Audit operation failed";
    if (msg.includes("not found")) {
      return errorResponse(msg, HTTP_STATUS.NOT_FOUND);
    }
    if (msg.includes("Stale count") || msg.includes("cannot be edited") || msg.includes("Only SUBMITTED")) {
      return errorResponse(msg, HTTP_STATUS.CONFLICT);
    }
    if (msg.includes("Invalid") || msg.includes("missing")) {
      return errorResponse(msg, HTTP_STATUS.BAD_REQUEST);
    }
    return errorResponse("Audit operation failed", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}

