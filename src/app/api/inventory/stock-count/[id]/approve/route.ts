import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import {
  approveStockCountSession,
  rejectStockCountSession,
} from "@/services/inventory.service";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const currentUser = await getCurrentUser(request);
  if (!currentUser) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }
  if (
    !hasPermission(currentUser, "inventory:approve") &&
    !hasPermission(currentUser, "inventory:manage")
  ) {
    return errorResponse(
      "Forbidden: You lack permission to approve or reject stock count reconciliations",
      HTTP_STATUS.FORBIDDEN
    );
  }

  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return errorResponse("Invalid stock count session ID", HTTP_STATUS.BAD_REQUEST);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const parsed = z
      .object({
        action: z.enum(["APPROVE", "REJECT"]).optional().default("APPROVE"),
        approvalNotes: z.string().trim().max(500).optional(),
        notes: z.string().trim().max(500).optional(),
      })
      .safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues.map((i) => i.message).join(", "), HTTP_STATUS.BAD_REQUEST);
    }
    const action = parsed.data.action;
    const notes = parsed.data.approvalNotes || parsed.data.notes || "";

    const actor = {
      id: currentUser.id,
      name: currentUser.name,
      ip: request.headers.get("x-forwarded-for") || undefined,
    };

    if (action === "REJECT") {
      const session = await rejectStockCountSession(id, notes, actor);
      return successResponse({
        session,
        message: "Stock count session rejected",
      });
    } else {
      const session = await approveStockCountSession(id, notes, actor);
      return successResponse({
        session,
        message: "Stock count session approved and adjustments applied successfully",
      });
    }
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to process stock count session",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

