import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { getNextFormattedNumber, getYearMonthPrefix } from "@/lib/counter";
import { PurchaseReturn, IPurchaseReturnDocument } from "@/models/purchase-return";
import { Purchase } from "@/models/purchase";
import { Supplier } from "@/models/supplier";
import { Batch } from "@/models/batch";
import { Product } from "@/models/product";
import { StockLocation } from "@/models/stock-location";
import { WarehouseStock } from "@/models/warehouse-stock";
import { StockAdjustment } from "@/models/stock-adjustment";
import { logAuditEvent } from "@/lib/auth";
import { round2 } from "@/services/purchase.service";
import {
  adjustLocationStock,
  isMultiLocationConfigured,
} from "@/services/warehouse-stock.service";
import { generateAdjustmentNumber } from "@/services/inventory.service";
import type {
  IPurchaseReturn,
  IPurchaseReturnItem,
  ICreatePurchaseReturnInput,
  IUpdatePurchaseReturnInput,
  ReturnStatus,
} from "@/types/returns";

export interface ActorContext {
  id: string;
  name: string;
  ip?: string;
}

/**
 * Sequential Purchase Return Number Generator: PRET-YYYYMM-XXXX
 */
export async function generatePurchaseReturnNumber(
  _session?: mongoose.ClientSession
): Promise<string> {
  const prefix = getYearMonthPrefix("PRET");
  return getNextFormattedNumber({
    prefix,
    findMaxExistingSeq: async () => {
      const lastReturn = await PurchaseReturn.findOne({
        returnNumber: { $regex: `^${prefix}` },
      })
        .sort({ returnNumber: -1 })
        .select("returnNumber")
        .lean();
      if (!lastReturn?.returnNumber) return 0;
      const parts = lastReturn.returnNumber.split("-");
      const lastSeq = parseInt(parts[2], 10);
      return isNaN(lastSeq) ? 0 : lastSeq;
    },
  });
}

/**
 * Get returnable details of an original purchase
 * Calculates previous approved/pending return quantities per item
 */
export async function getReturnablePurchaseDetails(purchaseId: string) {
  await connectDB();

  const purchase = await Purchase.findById(purchaseId).lean();
  if (!purchase) {
    throw new Error("Purchase invoice not found");
  }

  if (purchase.status === "CANCELLED") {
    throw new Error("Cannot return items from a cancelled purchase");
  }

  // Find all existing active returns for this purchase
  const existingReturns = await PurchaseReturn.find({
    purchaseId: purchase._id,
    status: { $in: ["PENDING_APPROVAL", "APPROVED"] },
  }).lean();

  const returnedQtyMap = new Map<string, number>();
  existingReturns.forEach((ret: any) => {
    (ret.items || []).forEach((it: any) => {
      const key = `${it.productId.toString()}_${it.batchNumber || "NO_BATCH"}`;
      returnedQtyMap.set(key, round2((returnedQtyMap.get(key) || 0) + it.returnQty));
    });
  });

  const returnableItems = (purchase.items || []).map((item: any) => {
    const firstBatchNo = item.batches?.[0]?.batchNumber;
    const key = `${item.productId.toString()}_${firstBatchNo || "NO_BATCH"}`;
    const previouslyReturned = returnedQtyMap.get(key) || 0;
    const purchasedQty = round2(item.receivedQty || 0);
    const availableToReturn = Math.max(0, round2(purchasedQty - previouslyReturned));

    return {
      productId: item.productId.toString(),
      productSnapshot: item.productSnapshot,
      batchNumber: firstBatchNo,
      purchasedQuantity: purchasedQty,
      previouslyReturnedQuantity: previouslyReturned,
      availableToReturn,
      unitPurchasePrice: item.unitPurchasePrice,
      discountAmount: item.discountAmount || 0,
      taxRate: item.taxRate || 0,
    };
  });

  return {
    purchaseId: purchase._id.toString(),
    purchaseNumber: purchase.purchaseNumber,
    supplierInvoiceNumber: purchase.supplierInvoiceNumber,
    supplierInvoiceDate: purchase.supplierInvoiceDate
      ? new Date(purchase.supplierInvoiceDate).toISOString()
      : undefined,
    purchaseDate: purchase.purchaseDate
      ? new Date(purchase.purchaseDate).toISOString()
      : new Date(purchase.createdAt).toISOString(),
    supplierSnapshot: purchase.supplierSnapshot,
    items: returnableItems,
  };
}

/**
 * Create a new Supplier Purchase Return
 * Strict Module Independence: Does NOT modify Inventory, Supplier Balances, Advances or Payments.
 */
export async function createPurchaseReturn(
  input: ICreatePurchaseReturnInput,
  actor: ActorContext
): Promise<IPurchaseReturn> {
  await connectDB();

  const dbSession = await mongoose.startSession();
  dbSession.startTransaction();

  try {
    const purchase = await Purchase.findById(input.purchaseId).session(dbSession);
    if (!purchase) {
      throw new Error("Original purchase invoice not found");
    }
    if (purchase.status === "CANCELLED") {
      throw new Error("Cannot return items from a cancelled purchase invoice");
    }

    // Find active existing returns to verify limits under lock
    const existingReturns = await PurchaseReturn.find({
      purchaseId: purchase._id,
      status: { $in: ["PENDING_APPROVAL", "APPROVED"] },
    }).session(dbSession);

    const previouslyReturnedMap = new Map<string, number>();
    existingReturns.forEach((ret) => {
      (ret.items || []).forEach((it) => {
        const key = `${it.productId.toString()}_${it.batchNumber || "NO_BATCH"}`;
        previouslyReturnedMap.set(
          key,
          round2((previouslyReturnedMap.get(key) || 0) + it.returnQty)
        );
      });
    });

    const processedItems: IPurchaseReturnItem[] = [];
    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    let returnTotal = 0;

    for (const itemInput of input.items) {
      const returnQty = round2(itemInput.returnQty);
      if (returnQty <= 0) {
        throw new Error("Return quantity must be greater than 0");
      }

      // Match item against original purchase
      const origItem = purchase.items.find(
        (it) => it.productId?.toString() === itemInput.productId
      );

      if (!origItem) {
        throw new Error("Product not found in original purchase invoice");
      }

      const key = `${origItem.productId?.toString() || ""}_${itemInput.batchNumber || "NO_BATCH"}`;
      const previouslyReturned = previouslyReturnedMap.get(key) || 0;
      const originalPurchased = round2(origItem.receivedQty || 0);
      if (originalPurchased <= 0) {
        throw new Error(
          `Cannot return '${origItem.productSnapshot?.name}' because no physically received quantity exists.`
        );
      }
      const maxReturnable = Math.max(0, round2(originalPurchased - previouslyReturned));

      if (returnQty > maxReturnable) {
        throw new Error(
          `Return quantity (${returnQty}) exceeds available returnable quantity (${maxReturnable}) for '${origItem.productSnapshot?.name}' (Originally purchased: ${originalPurchased}, Previously returned: ${previouslyReturned})`
        );
      }

      previouslyReturnedMap.set(key, round2(previouslyReturned + returnQty));

      const unitPurchasePrice = round2(origItem.unitPurchasePrice);
      const gross = round2(returnQty * unitPurchasePrice);

      const origItemDiscount = round2(origItem.discountAmount || 0);
      const unitDiscount = originalPurchased > 0 ? round2(origItemDiscount / originalPurchased) : 0;
      const discountAmount = round2(unitDiscount * returnQty);

      const taxableAmount = Math.max(0, round2(gross - discountAmount));
      const taxRate = round2(origItem.taxRate || 0);
      const taxAmount = round2((taxableAmount * taxRate) / 100);
      const lineTotal = round2(taxableAmount + taxAmount);

      subtotal = round2(subtotal + gross);
      discountTotal = round2(discountTotal + discountAmount);
      taxTotal = round2(taxTotal + taxAmount);
      returnTotal = round2(returnTotal + lineTotal);

      processedItems.push({
        productId: origItem.productId?.toString() || itemInput.productId,
        productSnapshot: {
          name: origItem.productSnapshot?.name || "Product",
          sku: origItem.productSnapshot?.sku || "",
          primaryUnit: origItem.productSnapshot?.primaryUnit || "PCS",
        },
        batchNumber: itemInput.batchNumber,
        originalPurchasedQty: originalPurchased,
        previouslyReturnedQty: previouslyReturned,
        returnQty,
        unitPurchasePrice,
        discountAmount,
        taxRate,
        taxableAmount,
        taxAmount,
        lineTotal,
        reason: itemInput.reason,
        condition: itemInput.condition,
        remarks: itemInput.remarks?.trim(),
      });
    }

    const returnNumber = await generatePurchaseReturnNumber(dbSession);
    const initialStatus: ReturnStatus = input.submitForApproval ? "PENDING_APPROVAL" : "DRAFT";
    const now = new Date();

    const multiLoc = await isMultiLocationConfigured(dbSession);
    let srcLoc: any = null;
    if (multiLoc) {
      if (input.sourceLocationId) {
        srcLoc = await StockLocation.findById(input.sourceLocationId).session(dbSession);
        if (!srcLoc || srcLoc.status !== "ACTIVE") {
          throw new Error("Selected source warehouse/shop location is missing or inactive.");
        }
      } else {
        // Infer source location from purchase receipts if all receipts went to a single location
        const receiptLocIds = new Set<string>();
        for (const r of purchase.receipts || []) {
          for (const ri of r.items || []) {
            if ((ri as any).destinationLocationId) {
              receiptLocIds.add((ri as any).destinationLocationId.toString());
            }
          }
        }
        if (receiptLocIds.size === 1) {
          const [onlyLocId] = Array.from(receiptLocIds);
          srcLoc = await StockLocation.findById(onlyLocId).session(dbSession);
        }
      }
    }

    const returnDoc = new PurchaseReturn({
      returnNumber,
      returnDate: input.returnDate ? new Date(input.returnDate) : now,
      purchaseId: purchase._id,
      purchaseNumber: purchase.purchaseNumber,
      supplierInvoiceNumber: purchase.supplierInvoiceNumber,
      supplierInvoiceDate: purchase.supplierInvoiceDate,
      purchaseDate: purchase.purchaseDate || purchase.createdAt,
      supplierSnapshot: {
        id: purchase.supplierId,
        name: purchase.supplierSnapshot?.name || "Supplier",
        phone: purchase.supplierSnapshot?.phone,
        gstin: purchase.supplierSnapshot?.gstin,
      },
      items: processedItems,
      subtotal,
      discountTotal,
      taxTotal,
      returnTotal,
      supplierResponse: input.supplierResponse,
      supplierCreditNoteNumber: input.supplierCreditNoteNumber?.trim(),
      supplierCreditNoteDate: input.supplierCreditNoteDate
        ? new Date(input.supplierCreditNoteDate)
        : undefined,
      sourceLocationId: srcLoc ? srcLoc._id : undefined,
      sourceLocationName: srcLoc ? srcLoc.name : undefined,
      status: initialStatus,
      statusHistory: [
        {
          status: initialStatus,
          changedAt: now,
          changedById: new mongoose.Types.ObjectId(actor.id),
          changedByName: actor.name,
          reason: input.submitForApproval
            ? "Created and submitted for approval"
            : "Draft purchase return created",
        },
      ],
      generalReason: input.generalReason || input.items[0]?.reason,
      remarks: input.remarks?.trim(),
      createdById: new mongoose.Types.ObjectId(actor.id),
      createdByName: actor.name,
    });

    await returnDoc.save({ session: dbSession });

    await logAuditEvent({
      userId: actor.id,
      userName: actor.name,
      action: "PURCHASE_RETURN_CREATED",
      details: {
        resourceType: "PURCHASE_RETURN",
        resourceId: returnDoc._id.toString(),
        returnNumber,
        purchaseNumber: purchase.purchaseNumber,
        returnTotal,
        status: initialStatus,
        itemCount: processedItems.length,
      },
      ipAddress: actor.ip,
      session: dbSession,
    });

    await dbSession.commitTransaction();
    return returnDoc.toJSON() as unknown as IPurchaseReturn;
  } catch (error) {
    await dbSession.abortTransaction();
    throw error;
  } finally {
    dbSession.endSession();
  }
}

/**
 * Update an existing Purchase Return in DRAFT status
 */
export async function updatePurchaseReturn(
  id: string,
  input: IUpdatePurchaseReturnInput,
  actor: ActorContext
): Promise<IPurchaseReturn> {
  await connectDB();

  const dbSession = await mongoose.startSession();
  dbSession.startTransaction();

  try {
    const returnDoc = await PurchaseReturn.findById(id).session(dbSession);
    if (!returnDoc) {
      throw new Error("Purchase return not found");
    }

    if (returnDoc.status !== "DRAFT") {
      throw new Error(`Only DRAFT returns can be updated (current status: '${returnDoc.status}')`);
    }

    const purchase = await Purchase.findById(returnDoc.purchaseId).session(dbSession);
    if (!purchase) {
      throw new Error("Original purchase invoice not found");
    }

    if (input.supplierResponse) returnDoc.supplierResponse = input.supplierResponse;
    if (input.supplierCreditNoteNumber !== undefined)
      returnDoc.supplierCreditNoteNumber = input.supplierCreditNoteNumber?.trim();
    if (input.supplierCreditNoteDate !== undefined)
      returnDoc.supplierCreditNoteDate = input.supplierCreditNoteDate
        ? new Date(input.supplierCreditNoteDate)
        : undefined;
    if (input.generalReason) returnDoc.generalReason = input.generalReason;
    if (input.remarks !== undefined) returnDoc.remarks = input.remarks?.trim();

    if (input.items && input.items.length > 0) {
      const otherReturns = await PurchaseReturn.find({
        purchaseId: purchase._id,
        _id: { $ne: returnDoc._id },
        status: { $in: ["PENDING_APPROVAL", "APPROVED"] },
      }).session(dbSession);

      const previouslyReturnedMap = new Map<string, number>();
      otherReturns.forEach((ret) => {
        (ret.items || []).forEach((it) => {
          const key = `${it.productId.toString()}_${it.batchNumber || "NO_BATCH"}`;
          previouslyReturnedMap.set(
            key,
            round2((previouslyReturnedMap.get(key) || 0) + it.returnQty)
          );
        });
      });

      const processedItems: IPurchaseReturnItem[] = [];
      let subtotal = 0;
      let discountTotal = 0;
      let taxTotal = 0;
      let returnTotal = 0;

      for (const itemInput of input.items) {
        const returnQty = round2(itemInput.returnQty);
        if (returnQty <= 0) {
          throw new Error("Return quantity must be greater than 0");
        }

        const origItem = purchase.items.find(
          (it) => it.productId?.toString() === itemInput.productId
        );

        if (!origItem) {
          throw new Error("Product not found in original purchase invoice");
        }

        const key = `${origItem.productId?.toString() || ""}_${itemInput.batchNumber || "NO_BATCH"}`;
        const previouslyReturned = previouslyReturnedMap.get(key) || 0;
        const originalPurchased = round2(origItem.receivedQty || 0);
      if (originalPurchased <= 0) {
        throw new Error(
          `Cannot return '${origItem.productSnapshot?.name}' because no physically received quantity exists.`
        );
      }
        const maxReturnable = Math.max(0, round2(originalPurchased - previouslyReturned));

        if (returnQty > maxReturnable) {
          throw new Error(
            `Return quantity (${returnQty}) exceeds available returnable quantity (${maxReturnable}) for '${origItem.productSnapshot?.name}'`
          );
        }

        previouslyReturnedMap.set(key, round2(previouslyReturned + returnQty));

        const unitPurchasePrice = round2(origItem.unitPurchasePrice);
        const gross = round2(returnQty * unitPurchasePrice);
        const origItemDiscount = round2(origItem.discountAmount || 0);
        const unitDiscount = originalPurchased > 0 ? round2(origItemDiscount / originalPurchased) : 0;
        const discountAmount = round2(unitDiscount * returnQty);
        const taxableAmount = Math.max(0, round2(gross - discountAmount));
        const taxRate = round2(origItem.taxRate || 0);
        const taxAmount = round2((taxableAmount * taxRate) / 100);
        const lineTotal = round2(taxableAmount + taxAmount);

        subtotal = round2(subtotal + gross);
        discountTotal = round2(discountTotal + discountAmount);
        taxTotal = round2(taxTotal + taxAmount);
        returnTotal = round2(returnTotal + lineTotal);

        processedItems.push({
          productId: origItem.productId?.toString() || itemInput.productId,
          productSnapshot: {
            name: origItem.productSnapshot?.name || "Product",
            sku: origItem.productSnapshot?.sku || "",
            primaryUnit: origItem.productSnapshot?.primaryUnit || "PCS",
          },
          batchNumber: itemInput.batchNumber,
          originalPurchasedQty: originalPurchased,
          previouslyReturnedQty: previouslyReturned,
          returnQty,
          unitPurchasePrice,
          discountAmount,
          taxRate,
          taxableAmount,
          taxAmount,
          lineTotal,
          reason: itemInput.reason,
          condition: itemInput.condition,
          remarks: itemInput.remarks?.trim(),
        });
      }

      returnDoc.items = processedItems as any;
      returnDoc.subtotal = subtotal;
      returnDoc.discountTotal = discountTotal;
      returnDoc.taxTotal = taxTotal;
      returnDoc.returnTotal = returnTotal;
    }

    if (input.submitForApproval) {
      returnDoc.status = "PENDING_APPROVAL";
      returnDoc.statusHistory.push({
        status: "PENDING_APPROVAL",
        changedAt: new Date().toISOString(),
        changedById: actor.id,
        changedByName: actor.name,
        reason: "Submitted for approval",
      });
    }

    await returnDoc.save({ session: dbSession });

    await logAuditEvent({
      userId: actor.id,
      userName: actor.name,
      action: "PURCHASE_RETURN_UPDATED",
      details: {
        resourceType: "PURCHASE_RETURN",
        resourceId: returnDoc._id.toString(),
        returnNumber: returnDoc.returnNumber,
        status: returnDoc.status,
      },
      ipAddress: actor.ip,
      session: dbSession,
    });

    await dbSession.commitTransaction();
    return returnDoc.toJSON() as unknown as IPurchaseReturn;
  } catch (error) {
    await dbSession.abortTransaction();
    throw error;
  } finally {
    dbSession.endSession();
  }
}

/**
 * Approve Purchase Return
 * Strict Module Independence: Only updates the purchase return document.
 * NEVER changes inventory, supplier balance, advances or purchase invoices.
 */
export async function approvePurchaseReturn(
  id: string,
  actor: ActorContext
): Promise<IPurchaseReturn> {
  await connectDB();

  const dbSession = await mongoose.startSession();
  dbSession.startTransaction();

  try {
    const returnDoc = await PurchaseReturn.findById(id).session(dbSession);
    if (!returnDoc) {
      throw new Error("Purchase return not found");
    }

    if (returnDoc.status === "APPROVED" || returnDoc.accountingApplied) {
      throw new Error("Purchase return is already approved");
    }

    if (returnDoc.status !== "PENDING_APPROVAL" && returnDoc.status !== "DRAFT") {
      throw new Error(`Cannot approve return with status '${returnDoc.status}'`);
    }

    // Verify under transaction lock that other returns haven't depleted limits
    const otherReturns = await PurchaseReturn.find({
      purchaseId: returnDoc.purchaseId,
      _id: { $ne: returnDoc._id },
      status: "APPROVED",
    }).session(dbSession);

    const approvedReturnedMap = new Map<string, number>();
    otherReturns.forEach((ret) => {
      (ret.items || []).forEach((it) => {
        const key = `${it.productId.toString()}_${it.batchNumber || "NO_BATCH"}`;
        approvedReturnedMap.set(
          key,
          round2((approvedReturnedMap.get(key) || 0) + it.returnQty)
        );
      });
    });

    for (const item of returnDoc.items) {
      const key = `${item.productId.toString()}_${item.batchNumber || "NO_BATCH"}`;
      const approvedQty = approvedReturnedMap.get(key) || 0;
      const originalPurchased = round2(item.originalPurchasedQty);
      const remainingReturnable = Math.max(0, round2(originalPurchased - approvedQty));

      if (item.returnQty > remainingReturnable) {
        throw new Error(
          `Approval aborted: Return quantity (${item.returnQty}) for '${item.productSnapshot.name}' exceeds available returnable quantity (${remainingReturnable}) due to previously approved returns`
        );
      }
    }

    const now = new Date();
    const multiLoc = await isMultiLocationConfigured(dbSession);
    let srcLoc: any = null;

    if (multiLoc) {
      if (!returnDoc.sourceLocationId) {
        throw new Error(
          "Source location (Retail Shop or Godown) is required to deduct stock for a purchase return."
        );
      }
      srcLoc = await StockLocation.findById(returnDoc.sourceLocationId).session(dbSession);
      if (!srcLoc || srcLoc.status !== "ACTIVE") {
        throw new Error("Selected source location for purchase return is missing or inactive.");
      }
    }

    for (const item of returnDoc.items) {
      const deductQty = round2(item.returnQty);
      if (deductQty <= 0) continue;

      let batch = item.batchNumber
        ? await Batch.findOne({
            productId: item.productId,
            batchNumber: item.batchNumber.toUpperCase().trim(),
          }).session(dbSession)
        : null;

      if (!batch) {
        batch = await Batch.findOne({
          productId: item.productId,
          quantity: { $gte: deductQty },
        })
          .sort({ expiryDate: 1, createdAt: 1 })
          .session(dbSession);
      }

      if (multiLoc && srcLoc) {
        if (!batch) {
          throw new Error(
            `Batch not found for '${item.productSnapshot.name}' at ${srcLoc.name}.`
          );
        }

        const wsBefore = await WarehouseStock.findOne({
          locationId: srcLoc._id,
          batchId: batch._id,
        })
          .select("quantity")
          .session(dbSession)
          .lean();
        const prevQty = round2(wsBefore?.quantity || 0);

        const wsAfter = await adjustLocationStock({
          locationId: srcLoc._id,
          productId: item.productId,
          batchId: batch._id,
          deltaAvailable: -deductQty,
          unit: item.productSnapshot.primaryUnit || "PCS",
          session: dbSession,
        });

        const adjNumber = await generateAdjustmentNumber();
        await StockAdjustment.create(
          [
            {
              adjustmentNumber: adjNumber,
              date: now,
              productId: item.productId,
              productSnapshot: {
                name: item.productSnapshot.name,
                sku: item.productSnapshot.sku,
                primaryUnit: item.productSnapshot.primaryUnit || "PCS",
              },
              locationId: srcLoc._id,
              locationName: srcLoc.name,
              batchId: batch._id,
              batchNumber: batch.batchNumber,
              type: "DECREASE",
              previousQuantity: prevQty,
              adjustmentQuantity: deductQty,
              newQuantity: round2(wsAfter?.quantity ?? Math.max(0, prevQty - deductQty)),
              reason: "OTHER",
              explanation: `Purchase Return ${returnDoc.returnNumber} deducted from ${srcLoc.name}`,
              enteredQuantity: deductQty,
              enteredUnit: item.productSnapshot.primaryUnit || "PCS",
              createdById: new mongoose.Types.ObjectId(actor.id),
              createdByName: actor.name,
            },
          ],
          { session: dbSession }
        );
      } else {
        // Legacy pre-migration mode
        const prod = await Product.findById(item.productId).session(dbSession);
        if (!prod || round2(prod.currentStock || 0) < deductQty) {
          throw new Error(
            `Insufficient stock for '${item.productSnapshot.name}' to complete purchase return.`
          );
        }
        prod.currentStock = round2(prod.currentStock - deductQty);
        await prod.save({ session: dbSession });

        if (batch) {
          if (round2(batch.quantity || 0) < deductQty) {
            throw new Error(
              `Insufficient batch stock for '${item.productSnapshot.name}' (${batch.batchNumber}).`
            );
          }
          batch.quantity = round2(batch.quantity - deductQty);
          if (batch.quantity <= 0) {
            batch.quantity = 0;
            if (batch.status !== "EXPIRED") batch.status = "DEPLETED";
          }
          await batch.save({ session: dbSession });
        }
      }
    }

    // Separate Approval from Cash Settlement:
    // 1. Reduce outstanding payable on original Purchase & Supplier; if already paid, credit Supplier.advanceBalance
    const purchaseDoc = await Purchase.findById(returnDoc.purchaseId).session(dbSession);
    const purOutstanding = round2(purchaseDoc?.outstandingAmount || 0);
    const payableReduction = round2(Math.min(returnDoc.returnTotal, purOutstanding));
    const advanceCredit = round2(Math.max(0, returnDoc.returnTotal - payableReduction));

    if (purchaseDoc) {
      if (payableReduction > 0) {
        purchaseDoc.outstandingAmount = round2(purOutstanding - payableReduction);
        if (purchaseDoc.outstandingAmount <= 0) {
          purchaseDoc.paymentStatus = "PAID";
        }
        await purchaseDoc.save({ session: dbSession });
      }

      if (purchaseDoc.supplierId) {
        const sup = await Supplier.findById(purchaseDoc.supplierId).session(dbSession);
        if (sup) {
          if (payableReduction > 0) {
            sup.outstandingBalance = Math.max(
              0,
              round2((sup.outstandingBalance || 0) - payableReduction)
            );
          }
          if (advanceCredit > 0) {
            sup.advanceBalance = round2((sup.advanceBalance || 0) + advanceCredit);
          }
          await sup.save({ session: dbSession });
        }
      }
    }

    returnDoc.payableAdjustedAmount = payableReduction;
    returnDoc.advanceCreditedAmount = advanceCredit;
    returnDoc.refundReceivedAmount = 0;
    returnDoc.settlementStatus =
      advanceCredit > 0 ? "PENDING_SUPPLIER_SETTLEMENT" : "SETTLED_BY_PAYABLE";
    returnDoc.accountingApplied = true;
    returnDoc.status = "APPROVED";
    returnDoc.approvedAt = now;
    returnDoc.approvedById = new mongoose.Types.ObjectId(actor.id);
    returnDoc.approvedByName = actor.name;

    returnDoc.statusHistory.push({
      status: "APPROVED",
      changedAt: now.toISOString(),
      changedById: actor.id,
      changedByName: actor.name,
      reason: `Purchase return approved and deducted from ${srcLoc?.name || "Inventory"}`,
    });

    await returnDoc.save({ session: dbSession });

    await logAuditEvent({
      userId: actor.id,
      userName: actor.name,
      action: "PURCHASE_RETURN_APPROVED",
      details: {
        resourceType: "PURCHASE_RETURN",
        resourceId: returnDoc._id.toString(),
        returnNumber: returnDoc.returnNumber,
        returnTotal: returnDoc.returnTotal,
        payableAdjustedAmount: payableReduction,
        advanceCreditedAmount: advanceCredit,
        sourceLocationName: srcLoc?.name,
      },
      ipAddress: actor.ip,
      session: dbSession,
    });

    await dbSession.commitTransaction();
    return returnDoc.toJSON() as unknown as IPurchaseReturn;
  } catch (error) {
    await dbSession.abortTransaction();
    throw error;
  } finally {
    dbSession.endSession();
  }
}

/**
 * Record an actual cash/bank refund received from supplier for an approved Purchase Return.
 * Separate from approval so Cashbook only reflects real cash inflows.
 */
export async function recordPurchaseReturnSettlement(
  id: string,
  input: {
    amount: number;
    method: "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE";
    date?: string;
    reference?: string;
    notes?: string;
    idempotencyKey?: string;
  },
  actor: ActorContext
): Promise<IPurchaseReturn> {
  await connectDB();

  const amount = round2(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Settlement amount must be greater than 0");
  }

  const parsedDate = input.date ? new Date(input.date) : new Date();
  if (isNaN(parsedDate.getTime())) {
    throw new Error("Invalid refund date");
  }

  const trimmedKey = input.idempotencyKey?.trim() || undefined;
  const dbSession = await mongoose.startSession();
  let result: IPurchaseReturn | null = null;

  try {
    await dbSession.withTransaction(async () => {
      const returnDoc = await PurchaseReturn.findById(id).session(dbSession);
      if (!returnDoc) throw new Error("Purchase return not found");
      if (returnDoc.status !== "APPROVED") {
        throw new Error("Only APPROVED purchase returns can record a supplier cash refund");
      }

      if (
        trimmedKey &&
        (returnDoc.settlementHistory || []).some((s: any) => s.idempotencyKey === trimmedKey)
      ) {
        result = returnDoc.toJSON() as unknown as IPurchaseReturn;
        return;
      }

      const remainingAdvance = round2(
        (returnDoc.advanceCreditedAmount || 0) - (returnDoc.refundReceivedAmount || 0)
      );
      if (amount > remainingAdvance) {
        throw new Error(
          `Refund received (₹${amount.toFixed(2)}) exceeds pending supplier credit balance (₹${remainingAdvance.toFixed(2)})`
        );
      }

      const purchaseDoc = await Purchase.findById(returnDoc.purchaseId).session(dbSession);
      if (purchaseDoc?.supplierId) {
        const updatedSupplier = await Supplier.findOneAndUpdate(
          {
            _id: purchaseDoc.supplierId,
            advanceBalance: { $gte: round2(amount - 0.0001) },
          },
          { $inc: { advanceBalance: -amount } },
          { session: dbSession, returnDocument: "after" }
        );
        if (!updatedSupplier) {
          throw new Error(
            `Supplier advance balance is less than refund amount (₹${amount.toFixed(2)}).`
          );
        }
      }

      const now = new Date();
      returnDoc.refundReceivedAmount = round2((returnDoc.refundReceivedAmount || 0) + amount);
      returnDoc.refundReceivedAt = parsedDate;
      returnDoc.refundSettlementMethod = input.method;
      returnDoc.refundSettlementReference = input.reference?.trim() || undefined;
      returnDoc.settlementStatus =
        round2((returnDoc.advanceCreditedAmount || 0) - returnDoc.refundReceivedAmount) <= 0
          ? "SETTLED"
          : "PENDING_SUPPLIER_SETTLEMENT";

      if (!returnDoc.settlementHistory) {
        returnDoc.settlementHistory = [];
      }
      returnDoc.settlementHistory.push({
        amount,
        method: input.method,
        date: parsedDate.toISOString(),
        reference: input.reference?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        idempotencyKey: trimmedKey,
        recordedById: actor.id,
        recordedByName: actor.name,
        recordedAt: now.toISOString(),
      });

      returnDoc.statusHistory.push({
        status: "APPROVED",
        changedAt: now.toISOString(),
        changedById: actor.id,
        changedByName: actor.name,
        reason: `Supplier refund received: ₹${amount.toFixed(2)} via ${input.method}${input.reference ? ` (${input.reference})` : ""}`,
      });

      await returnDoc.save({ session: dbSession });

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "PURCHASE_RETURN_UPDATED",
        details: {
          resourceType: "PURCHASE_RETURN",
          resourceId: returnDoc._id.toString(),
          returnNumber: returnDoc.returnNumber,
          receivedAmount: amount,
          method: input.method,
          date: parsedDate.toISOString(),
          reference: input.reference,
          notes: input.notes,
        },
        ipAddress: actor.ip,
        session: dbSession,
      });

      result = returnDoc.toJSON() as unknown as IPurchaseReturn;
    });

    return result!;
  } finally {
    await dbSession.endSession();
  }
}

/**
 * Reject Purchase Return
 */
export async function rejectPurchaseReturn(
  id: string,
  reason: string,
  actor: ActorContext
): Promise<IPurchaseReturn> {
  await connectDB();

  const returnDoc = await PurchaseReturn.findById(id);
  if (!returnDoc) {
    throw new Error("Purchase return not found");
  }

  if (returnDoc.status === "APPROVED") {
    throw new Error("Cannot reject an already approved purchase return");
  }
  if (returnDoc.status === "REJECTED") {
    throw new Error("Purchase return is already rejected");
  }

  const now = new Date();
  returnDoc.status = "REJECTED";
  returnDoc.rejectedAt = now;
  returnDoc.rejectedById = new mongoose.Types.ObjectId(actor.id);
  returnDoc.rejectedByName = actor.name;
  returnDoc.rejectionReason = reason.trim();

  returnDoc.statusHistory.push({
    status: "REJECTED",
    changedAt: now.toISOString(),
    changedById: actor.id,
    changedByName: actor.name,
    reason: reason.trim(),
  });

  await returnDoc.save();

  await logAuditEvent({
    userId: actor.id,
    userName: actor.name,
    action: "PURCHASE_RETURN_REJECTED",
    details: {
      resourceType: "PURCHASE_RETURN",
      resourceId: returnDoc._id.toString(),
      returnNumber: returnDoc.returnNumber,
      rejectionReason: reason.trim(),
    },
    ipAddress: actor.ip,
  });

  return returnDoc.toJSON() as unknown as IPurchaseReturn;
}

/**
 * Cancel Purchase Return
 */
export async function cancelPurchaseReturn(
  id: string,
  reason: string,
  actor: ActorContext
): Promise<IPurchaseReturn> {
  await connectDB();

  const returnDoc = await PurchaseReturn.findById(id);
  if (!returnDoc) {
    throw new Error("Purchase return not found");
  }

  if (returnDoc.status === "CANCELLED") {
    throw new Error("Purchase return is already cancelled");
  }

  const now = new Date();
  returnDoc.status = "CANCELLED";
  returnDoc.cancelledAt = now;
  returnDoc.cancelledById = new mongoose.Types.ObjectId(actor.id);
  returnDoc.cancelledByName = actor.name;
  returnDoc.cancellationReason = reason.trim();

  returnDoc.statusHistory.push({
    status: "CANCELLED",
    changedAt: now.toISOString(),
    changedById: actor.id,
    changedByName: actor.name,
    reason: reason.trim(),
  });

  await returnDoc.save();

  await logAuditEvent({
    userId: actor.id,
    userName: actor.name,
    action: "PURCHASE_RETURN_CANCELLED",
    details: {
      resourceType: "PURCHASE_RETURN",
      resourceId: returnDoc._id.toString(),
      returnNumber: returnDoc.returnNumber,
      cancellationReason: reason.trim(),
    },
    ipAddress: actor.ip,
  });

  return returnDoc.toJSON() as unknown as IPurchaseReturn;
}

/**
 * Query Purchase Returns list with pagination
 */
export async function getPurchaseReturns(params: {
  search?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}): Promise<{ returns: IPurchaseReturn[]; total: number; pages: number }> {
  await connectDB();

  const query: any = {};
  if (params.status) {
    query.status = params.status;
  }
  if (params.startDate || params.endDate) {
    query.returnDate = {};
    if (params.startDate) query.returnDate.$gte = new Date(params.startDate);
    if (params.endDate) query.returnDate.$lte = new Date(params.endDate);
  }
  if (params.search && params.search.trim()) {
    const s = params.search.trim();
    query.$or = [
      { returnNumber: { $regex: s, $options: "i" } },
      { purchaseNumber: { $regex: s, $options: "i" } },
      { supplierInvoiceNumber: { $regex: s, $options: "i" } },
      { "supplierSnapshot.name": { $regex: s, $options: "i" } },
    ];
  }

  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    PurchaseReturn.find(query).sort({ returnDate: -1, createdAt: -1 }).skip(skip).limit(limit),
    PurchaseReturn.countDocuments(query),
  ]);

  return {
    returns: docs.map((d) => d.toJSON() as unknown as IPurchaseReturn),
    total,
    pages: Math.ceil(total / limit) || 1,
  };
}

export async function getPurchaseReturnById(id: string): Promise<IPurchaseReturn> {
  await connectDB();
  const returnDoc = await PurchaseReturn.findById(id);
  if (!returnDoc) {
    throw new Error("Purchase return not found");
  }
  return returnDoc.toJSON() as unknown as IPurchaseReturn;
}

