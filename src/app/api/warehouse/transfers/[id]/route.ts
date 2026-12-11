import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { StockTransfer } from "@/models/stock-transfer";
import { connectDB } from "@/lib/db";
import {
  dispatchTransferSchema,
  receiveTransferSchema,
  resolveDiscrepancySchema,
  cancelTransferSchema,
} from "@/validations/warehouse";
import {
  approveTransfer,
  dispatchTransfer,
  receiveTransfer,
  resolveTransferDiscrepancy,
  cancelTransfer,
} from "@/services/warehouse.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:view") && !hasPermission(user, "inventory:read")) {
    return errorResponse("Forbidden", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse("Invalid transfer ID", HTTP_STATUS.BAD_REQUEST);
    }

    await connectDB();
    const trf = await StockTransfer.findById(id);
    if (!trf) return errorResponse("Transfer not found", HTTP_STATUS.NOT_FOUND);
    return successResponse({ transfer: trf.toJSON() });
  } catch {
    return errorResponse("Failed to load transfer", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);

  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return errorResponse("Invalid transfer ID", HTTP_STATUS.BAD_REQUEST);
  }

  const actor = {
    id: user.id,
    name: user.name,
    ip: request.headers.get("x-forwarded-for") || undefined,
  };

  try {
    const body = await request.json();
    const action = String(body?.action || "");

    if (action === "approve") {
      if (!hasPermission(user, "warehouse:transfer_approve")) {
        return errorResponse("Forbidden: Missing transfer approval permission", HTTP_STATUS.FORBIDDEN);
      }
      const transfer = await approveTransfer(id, actor);
      return successResponse({ transfer });
    }

    if (action === "dispatch") {
      if (!hasPermission(user, "warehouse:transfer_dispatch")) {
        return errorResponse("Forbidden: Missing transfer dispatch permission", HTTP_STATUS.FORBIDDEN);
      }
      const parsed = dispatchTransferSchema.safeParse(body);
      if (!parsed.success) {
        return errorResponse(parsed.error.issues.map((i) => i.message).join(", "), HTTP_STATUS.BAD_REQUEST);
      }
      const transfer = await dispatchTransfer(id, parsed.data, actor);
      return successResponse({ transfer });
    }

    if (action === "receive") {
      if (!hasPermission(user, "warehouse:transfer_receive")) {
        return errorResponse("Forbidden: Missing transfer receipt permission", HTTP_STATUS.FORBIDDEN);
      }
      const parsed = receiveTransferSchema.safeParse(body);
      if (!parsed.success) {
        return errorResponse(parsed.error.issues.map((i) => i.message).join(", "), HTTP_STATUS.BAD_REQUEST);
      }
      const transfer = await receiveTransfer(id, parsed.data, actor);
      return successResponse({ transfer });
    }

    if (action === "resolve_discrepancy") {
      if (!hasPermission(user, "warehouse:transfer_receive") && !hasPermission(user, "warehouse:transfer_approve")) {
        return errorResponse("Forbidden: Missing discrepancy resolution permission", HTTP_STATUS.FORBIDDEN);
      }
      const parsed = resolveDiscrepancySchema.safeParse(body);
      if (!parsed.success) {
        return errorResponse(parsed.error.issues.map((i) => i.message).join(", "), HTTP_STATUS.BAD_REQUEST);
      }
      const transfer = await resolveTransferDiscrepancy(id, parsed.data, actor);
      return successResponse({ transfer });
    }

    if (action === "cancel") {
      if (!hasPermission(user, "warehouse:transfer_approve") && !hasPermission(user, "warehouse:transfer_create")) {
        return errorResponse("Forbidden: Missing transfer cancellation permission", HTTP_STATUS.FORBIDDEN);
      }
      const parsed = cancelTransferSchema.safeParse({
        reason: body?.reason ?? "Cancelled by user",
      });
      if (!parsed.success) {
        return errorResponse(parsed.error.issues.map((i) => i.message).join(", "), HTTP_STATUS.BAD_REQUEST);
      }
      const transfer = await cancelTransfer(id, parsed.data.reason, actor);
      return successResponse({ transfer });
    }

    return errorResponse("Unsupported transfer action", HTTP_STATUS.BAD_REQUEST);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Transfer action failed";
    if (msg.includes("not found")) {
      return errorResponse(msg, HTTP_STATUS.NOT_FOUND);
    }
    if (
      msg.includes("concurrently") ||
      msg.includes("already resolved") ||
      msg.includes("must be APPROVED") ||
      msg.includes("Only DRAFT") ||
      msg.includes("cannot be")
    ) {
      return errorResponse(msg, HTTP_STATUS.CONFLICT);
    }
    if (
      msg.includes("Insufficient") ||
      msg.includes("Duplicate") ||
      msg.includes("cannot exceed") ||
      msg.includes("does not belong") ||
      msg.includes("must be > 0")
    ) {
      return errorResponse(msg, HTTP_STATUS.BAD_REQUEST);
    }
    return errorResponse("Transfer action failed", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}

