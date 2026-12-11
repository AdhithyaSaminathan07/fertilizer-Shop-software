import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { getNextFormattedNumber, getYearMonthPrefix } from "@/lib/counter";
import { SalesReturn, ISalesReturnDocument } from "@/models/sales-return";
import { Sale } from "@/models/sale";
import { Customer } from "@/models/customer";
import { Batch } from "@/models/batch";
import { Product } from "@/models/product";
import { StockLocation } from "@/models/stock-location";
import { WarehouseStock } from "@/models/warehouse-stock";
import { StockAdjustment } from "@/models/stock-adjustment";
import { logAuditEvent } from "@/lib/auth";
import { round2 } from "@/services/purchase.service";
import { areUnitsCompatible, toPrimaryUnits } from "@/lib/units";
import {
  adjustLocationStock,
  getRetailLocation,
  isMultiLocationConfigured,
} from "@/services/warehouse-stock.service";
import { generateAdjustmentNumber } from "@/services/inventory.service";
import type {
  ISalesReturn,
  ISalesReturnItem,
  ICreateSalesReturnInput,
  IUpdateSalesReturnInput,
  ReturnStatus,
} from "@/types/returns";

export interface ActorContext {
  id: string;
  name: string;
  ip?: string;
}

/**
 * Sequential Sales Return Number Generator: SRET-YYYYMM-XXXX
 */
export async function generateSalesReturnNumber(
  _session?: mongoose.ClientSession
): Promise<string> {
  const prefix = getYearMonthPrefix("SRET");
  return getNextFormattedNumber({
    prefix,
    findMaxExistingSeq: async () => {
      const lastReturn = await SalesReturn.findOne({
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
 * Get returnable details of an original sale
 * Calculates previous approved/pending return quantities per item
 */
export async function getReturnableSaleDetails(saleId: string) {
  await connectDB();

  const sale = await Sale.findById(saleId).lean();
  if (!sale) {
    throw new Error("Sales invoice not found");
  }

  if (sale.status === "CANCELLED") {
    throw new Error("Cannot return items from a cancelled sales invoice");
  }

  // Find all existing non-cancelled and non-rejected returns for this sale
  const existingReturns = await SalesReturn.find({
    saleId: sale._id,
    status: { $in: ["PENDING_APPROVAL", "APPROVED"] },
  }).lean();

  // Aggregate previously returned quantities per product and batch
  const returnedQtyMap = new Map<string, number>();
  existingReturns.forEach((ret: any) => {
    (ret.items || []).forEach((it: any) => {
      const key = `${it.productId.toString()}_${it.batchNumber || "NO_BATCH"}`;
      returnedQtyMap.set(key, round2((returnedQtyMap.get(key) || 0) + it.returnQty));
    });
  });

  const returnableItems = (sale.items || []).map((item: any) => {
    const key = `${item.productId.toString()}_${item.batchNumber || "NO_BATCH"}`;
    const previouslyReturned = returnedQtyMap.get(key) || 0;
    const soldQty = round2(item.quantity || 0);
    const availableToReturn = Math.max(0, round2(soldQty - previouslyReturned));

    return {
      productId: item.productId.toString(),
      productSnapshot: item.productSnapshot,
      batchNumber: item.batchNumber,
      soldQuantity: soldQty,
      previouslyReturnedQuantity: previouslyReturned,
      availableToReturn,
      unitSellingPrice: item.unitSellingPrice,
      discountAmount: item.discountAmount || 0,
      taxRate: item.taxRate || 0,
    };
  });

  return {
    saleId: sale._id.toString(),
    saleNumber: sale.invoiceNumber,
    saleDate: sale.invoiceDate ? new Date(sale.invoiceDate).toISOString() : new Date((sale as any).createdAt).toISOString(),
    customerSnapshot: sale.customerSnapshot,
    items: returnableItems,
  };
}

/**
 * Create a new Customer Sales Return
 * Strict Module Independence: Does NOT modify Inventory, Customer, or Cashbook.
 */
export async function createSalesReturn(
  input: ICreateSalesReturnInput,
  actor: ActorContext
): Promise<ISalesReturn> {
  await connectDB();

  const dbSession = await mongoose.startSession();
  dbSession.startTransaction();

  try {
    const sale = await Sale.findById(input.saleId).session(dbSession);
    if (!sale) {
      throw new Error("Original sales invoice not found");
    }
    if (sale.status === "CANCELLED") {
      throw new Error("Cannot return items from a cancelled sales invoice");
    }

    // Find active existing returns to verify quantity limits under lock
    const existingReturns = await SalesReturn.find({
      saleId: sale._id,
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

    // Build return items and calculate independent financials
    const processedItems: ISalesReturnItem[] = [];
    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    let refundTotal = 0;

    for (const itemInput of input.items) {
      const returnQty = round2(itemInput.returnQty);
      if (returnQty <= 0) {
        throw new Error("Return quantity must be greater than 0");
      }

      // Match item against original sale
      const origItem = sale.items.find(
        (it) =>
          Boolean(it.productId) &&
          it.productId!.toString() === itemInput.productId &&
          (!itemInput.batchNumber || it.batchNumber === itemInput.batchNumber)
      );

      if (!origItem || !origItem.productId) {
        throw new Error(`Product not found in original sales invoice`);
      }

      const key = `${origItem.productId.toString()}_${origItem.batchNumber || "NO_BATCH"}`;
      const previouslyReturned = previouslyReturnedMap.get(key) || 0;
      const originalSold = round2(origItem.quantity);
      const maxReturnable = Math.max(0, round2(originalSold - previouslyReturned));

      if (returnQty > maxReturnable) {
        throw new Error(
          `Return quantity (${returnQty}) exceeds available returnable quantity (${maxReturnable}) for '${origItem.productSnapshot.name}' (Originally sold: ${originalSold}, Previously returned: ${previouslyReturned})`
        );
      }

      // Update map to prevent duplicate lines in same request over-returning
      previouslyReturnedMap.set(key, round2(previouslyReturned + returnQty));

      const unitSellingPrice = round2(origItem.unitSellingPrice);
      const gross = round2(returnQty * unitSellingPrice);

      // Prorate original discount
      const origItemDiscount = round2(origItem.discountAmount || 0);
      const unitDiscount = originalSold > 0 ? round2(origItemDiscount / originalSold) : 0;
      const discountAmount = round2(unitDiscount * returnQty);

      const taxableAmount = Math.max(0, round2(gross - discountAmount));
      const taxRate = round2((origItem as any).gstRate || (origItem as any).taxRate || 0);
      const taxAmount = round2((taxableAmount * taxRate) / 100);
      const lineTotal = round2(taxableAmount + taxAmount);

      subtotal = round2(subtotal + gross);
      discountTotal = round2(discountTotal + discountAmount);
      taxTotal = round2(taxTotal + taxAmount);
      refundTotal = round2(refundTotal + lineTotal);

      processedItems.push({
        productId: origItem.productId.toString(),
        productSnapshot: {
          name: origItem.productSnapshot.name,
          sku: origItem.productSnapshot.sku,
          primaryUnit: origItem.productSnapshot.primaryUnit || "PCS",
          hsnCode: (origItem.productSnapshot as any).hsnCode || "",
        },
        batchNumber: origItem.batchNumber,
        originalSoldQty: originalSold,
        previouslyReturnedQty: previouslyReturned,
        returnQty,
        unitSellingPrice,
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

    const returnNumber = await generateSalesReturnNumber(dbSession);
    const initialStatus: ReturnStatus = input.submitForApproval ? "PENDING_APPROVAL" : "DRAFT";
    const now = new Date();

    const stockDisposition = input.stockDisposition || "RESTOCK_TO_LOCATION";
    let destLoc: any = null;
    if (stockDisposition === "RESTOCK_TO_LOCATION") {
      const multiLoc = await isMultiLocationConfigured(dbSession);
      if (multiLoc) {
        if (input.destinationLocationId) {
          destLoc = await StockLocation.findById(input.destinationLocationId).session(dbSession);
          if (!destLoc || destLoc.status !== "ACTIVE") {
            throw new Error("Selected return destination location is missing or inactive.");
          }
        } else {
          destLoc = await getRetailLocation(dbSession);
        }
      }
    }

    const returnDoc = new SalesReturn({
      returnNumber,
      returnDate: input.returnDate ? new Date(input.returnDate) : now,
      saleId: sale._id,
      saleNumber: sale.invoiceNumber,
      saleDate: sale.invoiceDate || (sale as any).createdAt,
      customerSnapshot: {
        id: sale.customerId,
        name: sale.customerSnapshot?.name || "Walk-in Customer",
        mobile: sale.customerSnapshot?.phone,
        village: sale.customerSnapshot?.village,
        gstin: sale.customerSnapshot?.gstin,
      },
      items: processedItems,
      subtotal,
      discountTotal,
      taxTotal,
      refundTotal,
      refundMethod: input.refundMethod,
      refundReference: input.refundReference?.trim(),
      stockDisposition,
      destinationLocationId: destLoc ? destLoc._id : undefined,
      destinationLocationName: destLoc ? destLoc.name : undefined,
      status: initialStatus,
      statusHistory: [
        {
          status: initialStatus,
          changedAt: now,
          changedById: new mongoose.Types.ObjectId(actor.id),
          changedByName: actor.name,
          reason: input.submitForApproval
            ? "Created and submitted for approval"
            : "Draft sales return created",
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
      action: "SALES_RETURN_CREATED",
      details: {
        resourceType: "SALES_RETURN",
        resourceId: returnDoc._id.toString(),
        returnNumber,
        saleNumber: sale.invoiceNumber,
        refundTotal,
        status: initialStatus,
        itemCount: processedItems.length,
      },
      ipAddress: actor.ip,
      session: dbSession,
    });

    await dbSession.commitTransaction();
    return returnDoc.toJSON() as unknown as ISalesReturn;
  } catch (error) {
    await dbSession.abortTransaction();
    throw error;
  } finally {
    dbSession.endSession();
  }
}

/**
 * Update an existing Sales Return in DRAFT status
 */
export async function updateSalesReturn(
  id: string,
  input: IUpdateSalesReturnInput,
  actor: ActorContext
): Promise<ISalesReturn> {
  await connectDB();

  const dbSession = await mongoose.startSession();
  dbSession.startTransaction();

  try {
    const returnDoc = await SalesReturn.findById(id).session(dbSession);
    if (!returnDoc) {
      throw new Error("Sales return not found");
    }

    if (returnDoc.status !== "DRAFT") {
      throw new Error(`Only DRAFT returns can be updated (current status: '${returnDoc.status}')`);
    }

    const sale = await Sale.findById(returnDoc.saleId).session(dbSession);
    if (!sale) {
      throw new Error("Original sales invoice not found");
    }

    if (input.refundMethod) returnDoc.refundMethod = input.refundMethod;
    if (input.refundReference !== undefined) returnDoc.refundReference = input.refundReference?.trim();
    if (input.generalReason) returnDoc.generalReason = input.generalReason;
    if (input.remarks !== undefined) returnDoc.remarks = input.remarks?.trim();

    // If items are being updated
    if (input.items && input.items.length > 0) {
      // Find other active returns for this sale excluding the current return
      const otherReturns = await SalesReturn.find({
        saleId: sale._id,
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

      const processedItems: ISalesReturnItem[] = [];
      let subtotal = 0;
      let discountTotal = 0;
      let taxTotal = 0;
      let refundTotal = 0;

      for (const itemInput of input.items) {
        const returnQty = round2(itemInput.returnQty);
        if (returnQty <= 0) {
          throw new Error("Return quantity must be greater than 0");
        }

        const origItem = sale.items.find(
          (it) =>
            Boolean(it.productId) &&
            it.productId!.toString() === itemInput.productId &&
            (!itemInput.batchNumber || it.batchNumber === itemInput.batchNumber)
        );

        if (!origItem || !origItem.productId) {
          throw new Error(`Product not found in original sales invoice`);
        }

        const key = `${origItem.productId.toString()}_${origItem.batchNumber || "NO_BATCH"}`;
        const previouslyReturned = previouslyReturnedMap.get(key) || 0;
        const originalSold = round2(origItem.quantity);
        const maxReturnable = Math.max(0, round2(originalSold - previouslyReturned));

        if (returnQty > maxReturnable) {
          throw new Error(
            `Return quantity (${returnQty}) exceeds available returnable quantity (${maxReturnable}) for '${origItem.productSnapshot.name}'`
          );
        }

        previouslyReturnedMap.set(key, round2(previouslyReturned + returnQty));

        const unitSellingPrice = round2(origItem.unitSellingPrice);
        const gross = round2(returnQty * unitSellingPrice);
        const origItemDiscount = round2(origItem.discountAmount || 0);
        const unitDiscount = originalSold > 0 ? round2(origItemDiscount / originalSold) : 0;
        const discountAmount = round2(unitDiscount * returnQty);
        const taxableAmount = Math.max(0, round2(gross - discountAmount));
        const taxRate = round2((origItem as any).gstRate || (origItem as any).taxRate || 0);
        const taxAmount = round2((taxableAmount * taxRate) / 100);
        const lineTotal = round2(taxableAmount + taxAmount);

        subtotal = round2(subtotal + gross);
        discountTotal = round2(discountTotal + discountAmount);
        taxTotal = round2(taxTotal + taxAmount);
        refundTotal = round2(refundTotal + lineTotal);

        processedItems.push({
          productId: origItem.productId.toString(),
          productSnapshot: {
            name: origItem.productSnapshot.name,
            sku: origItem.productSnapshot.sku,
            primaryUnit: origItem.productSnapshot.primaryUnit || "PCS",
            hsnCode: (origItem.productSnapshot as any).hsnCode || "",
          },
          batchNumber: origItem.batchNumber,
          originalSoldQty: originalSold,
          previouslyReturnedQty: previouslyReturned,
          returnQty,
          unitSellingPrice,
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
      returnDoc.refundTotal = refundTotal;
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
      action: "SALES_RETURN_UPDATED",
      details: {
        resourceType: "SALES_RETURN",
        resourceId: returnDoc._id.toString(),
        returnNumber: returnDoc.returnNumber,
        status: returnDoc.status,
      },
      ipAddress: actor.ip,
      session: dbSession,
    });

    await dbSession.commitTransaction();
    return returnDoc.toJSON() as unknown as ISalesReturn;
  } catch (error) {
    await dbSession.abortTransaction();
    throw error;
  } finally {
    dbSession.endSession();
  }
}

/**
 * Approve Sales Return
 * Strict Module Independence: Only updates the sales return document.
 * NEVER changes inventory, customer ledger, sale invoice, or cashbook.
 */
export async function approveSalesReturn(
  id: string,
  actor: ActorContext
): Promise<ISalesReturn> {
  await connectDB();

  const dbSession = await mongoose.startSession();
  dbSession.startTransaction();

  try {
    const returnDoc = await SalesReturn.findById(id).session(dbSession);
    if (!returnDoc) {
      throw new Error("Sales return not found");
    }

    if (returnDoc.status === "APPROVED" || returnDoc.accountingApplied) {
      throw new Error("Sales return is already approved");
    }

    if (returnDoc.status !== "PENDING_APPROVAL" && returnDoc.status !== "DRAFT") {
      throw new Error(`Cannot approve return with status '${returnDoc.status}'`);
    }

    // Concurrent over-return lock check: Verify no other returns approved in the meantime have depleted returnable quantities
    const otherReturns = await SalesReturn.find({
      saleId: returnDoc.saleId,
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
      const originalSold = round2(item.originalSoldQty);
      const remainingReturnable = Math.max(0, round2(originalSold - approvedQty));

      if (item.returnQty > remainingReturnable) {
        throw new Error(
          `Approval aborted: Return quantity (${item.returnQty}) for '${item.productSnapshot.name}' exceeds currently available returnable quantity (${remainingReturnable}) due to previously approved returns`
        );
      }
    }

    const now = new Date();
    const disposition = returnDoc.stockDisposition || "RESTOCK_TO_LOCATION";
    const multiLoc = await isMultiLocationConfigured(dbSession);
    let destLoc: any = null;

    // Fetch original sale once for credit adjustment & unit conversion
    const saleDoc = await Sale.findById(returnDoc.saleId).session(dbSession);
    const saleItemUnitMap = new Map<string, string>();
    for (const si of saleDoc?.items || []) {
      if (si.productId) {
        saleItemUnitMap.set(si.productId.toString(), si.unit);
      }
    }

    if (disposition === "RESTOCK_TO_LOCATION") {
      if (multiLoc) {
        if (returnDoc.destinationLocationId) {
          destLoc = await StockLocation.findById(returnDoc.destinationLocationId).session(dbSession);
          if (!destLoc || destLoc.status !== "ACTIVE") {
            throw new Error("Return destination location is missing or inactive.");
          }
        } else {
          destLoc = await getRetailLocation(dbSession);
          if (!destLoc) {
            throw new Error("Active Retail Shop or destination location is required to restock sales return.");
          }
          returnDoc.destinationLocationId = destLoc._id;
          returnDoc.destinationLocationName = destLoc.name;
        }
      }

      for (const item of returnDoc.items) {
        let restockQty = round2(item.returnQty);
        if (restockQty <= 0) continue;

        const prodDoc = await Product.findById(item.productId)
          .select("primaryUnit unitConversion")
          .session(dbSession)
          .lean();
        const soldUnit = (
          saleItemUnitMap.get(item.productId.toString()) ||
          item.productSnapshot.primaryUnit ||
          "PCS"
        ).toUpperCase();
        if (
          prodDoc &&
          soldUnit !== prodDoc.primaryUnit &&
          prodDoc.unitConversion?.enabled &&
          prodDoc.unitConversion.baseUnit?.toUpperCase() === soldUnit &&
          (prodDoc.unitConversion.conversionRatio || 0) > 0 &&
          areUnitsCompatible(prodDoc.primaryUnit, soldUnit as any)
        ) {
          restockQty = round2(
            toPrimaryUnits(restockQty, prodDoc.unitConversion.conversionRatio!)
          );
        }

        let batch = item.batchNumber
          ? await Batch.findOne({
              productId: item.productId,
              batchNumber: item.batchNumber.toUpperCase().trim(),
            }).session(dbSession)
          : null;

        if (!batch) {
          const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          batch = await Batch.findOne({
            productId: item.productId,
            status: { $ne: "EXPIRED" },
            $or: [
              { expiryDate: { $exists: false } },
              { expiryDate: null },
              { expiryDate: { $gte: startOfToday } },
            ],
          })
            .sort({ createdAt: -1 })
            .session(dbSession);
        }

        if (!batch) {
          const [createdBatch] = await Batch.create(
            [
              {
                productId: item.productId,
                batchNumber: (item.batchNumber || `SRET-${returnDoc.returnNumber.slice(-4)}`).toUpperCase(),
                quantity: 0,
                purchasePrice: 0,
                status: "ACTIVE",
              },
            ],
            { session: dbSession }
          );
          batch = createdBatch;
        }

        if (multiLoc && destLoc) {
          const wsBefore = await WarehouseStock.findOne({
            locationId: destLoc._id,
            batchId: batch._id,
          })
            .select("quantity")
            .session(dbSession)
            .lean();
          const prevQty = round2(wsBefore?.quantity || 0);

          const wsAfter = await adjustLocationStock({
            locationId: destLoc._id,
            productId: item.productId,
            batchId: batch._id,
            deltaAvailable: restockQty,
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
                locationId: destLoc._id,
                locationName: destLoc.name,
                batchId: batch._id,
                batchNumber: batch.batchNumber,
                type: "INCREASE",
                previousQuantity: prevQty,
                adjustmentQuantity: restockQty,
                newQuantity: round2(wsAfter?.quantity ?? prevQty + restockQty),
                reason: "OTHER",
                explanation: `Sales Return ${returnDoc.returnNumber} restocked to ${destLoc.name}`,
                enteredQuantity: restockQty,
                enteredUnit: item.productSnapshot.primaryUnit || "PCS",
                createdById: new mongoose.Types.ObjectId(actor.id),
                createdByName: actor.name,
              },
            ],
            { session: dbSession }
          );
        } else {
          // Legacy pre-migration mode
          await Product.findByIdAndUpdate(
            item.productId,
            { $inc: { currentStock: restockQty } },
            { session: dbSession }
          );
          batch.quantity = round2((batch.quantity || 0) + restockQty);
          if (batch.status === "DEPLETED" && batch.quantity > 0) {
            batch.status = "ACTIVE";
          }
          await batch.save({ session: dbSession });
        }
      }
    }

    // Separate Approval from Cash Settlement:
    // 1. Adjust outstanding credit on original Sale & Customer if unpaid balance exists
    const saleOutstanding = round2(saleDoc?.outstandingAmount || 0);
    const creditReduction = round2(Math.min(returnDoc.refundTotal, saleOutstanding));
    const pendingRefund = round2(Math.max(0, returnDoc.refundTotal - creditReduction));

    if (creditReduction > 0 && saleDoc) {
      saleDoc.outstandingAmount = round2(saleOutstanding - creditReduction);
      await saleDoc.save({ session: dbSession });

      if (saleDoc.customerId) {
        await Customer.findOneAndUpdate(
          {
            _id: saleDoc.customerId,
            outstandingCredit: { $gte: round2(creditReduction - 0.0001) },
          },
          { $inc: { outstandingCredit: -creditReduction } },
          { session: dbSession }
        );
      }
    }

    returnDoc.creditAdjustedAmount = creditReduction;
    returnDoc.pendingRefundAmount = pendingRefund;
    returnDoc.refundSettledAmount = 0;
    returnDoc.refundSettlementStatus =
      pendingRefund > 0 ? "PENDING_SETTLEMENT" : "NOT_APPLICABLE";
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
      reason:
        disposition === "DAMAGED_NOT_RESALABLE"
          ? "Sales return approved (marked damaged/not resalable — excluded from sellable stock)"
          : `Sales return approved and restocked to ${destLoc?.name || "Inventory"}`,
    });

    await returnDoc.save({ session: dbSession });

    await logAuditEvent({
      userId: actor.id,
      userName: actor.name,
      action: "SALES_RETURN_APPROVED",
      details: {
        resourceType: "SALES_RETURN",
        resourceId: returnDoc._id.toString(),
        returnNumber: returnDoc.returnNumber,
        refundTotal: returnDoc.refundTotal,
        creditAdjustedAmount: creditReduction,
        pendingRefundAmount: pendingRefund,
        stockDisposition: disposition,
        destinationLocationName: destLoc?.name,
      },
      ipAddress: actor.ip,
      session: dbSession,
    });

    await dbSession.commitTransaction();
    return returnDoc.toJSON() as unknown as ISalesReturn;
  } catch (error) {
    await dbSession.abortTransaction();
    throw error;
  } finally {
    dbSession.endSession();
  }
}

/**
 * Record an actual cash/UPI/bank refund settlement for an approved Sales Return.
 * Separate from approval so Cashbook only records real cash disbursements.
 */
export async function recordSalesReturnRefund(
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
): Promise<ISalesReturn> {
  await connectDB();

  const amount = round2(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Refund settlement amount must be greater than 0");
  }

  const parsedDate = input.date ? new Date(input.date) : new Date();
  if (isNaN(parsedDate.getTime())) {
    throw new Error("Invalid refund date");
  }

  const trimmedKey = input.idempotencyKey?.trim() || undefined;
  const dbSession = await mongoose.startSession();
  let result: ISalesReturn | null = null;

  try {
    await dbSession.withTransaction(async () => {
      const returnDoc = await SalesReturn.findById(id).session(dbSession);
      if (!returnDoc) throw new Error("Sales return not found");
      if (returnDoc.status !== "APPROVED") {
        throw new Error("Only APPROVED sales returns can record a cash refund settlement");
      }

      if (
        trimmedKey &&
        (returnDoc.settlementHistory || []).some((s: any) => s.idempotencyKey === trimmedKey)
      ) {
        result = returnDoc.toJSON() as unknown as ISalesReturn;
        return;
      }

      const pending = round2(returnDoc.pendingRefundAmount || 0);
      if (amount > pending) {
        throw new Error(
          `Refund amount (₹${amount.toFixed(2)}) exceeds pending refund balance (₹${pending.toFixed(2)})`
        );
      }

      const now = new Date();
      returnDoc.pendingRefundAmount = round2(pending - amount);
      returnDoc.refundSettledAmount = round2((returnDoc.refundSettledAmount || 0) + amount);
      returnDoc.refundSettledAt = parsedDate;
      returnDoc.refundSettlementMethod = input.method;
      returnDoc.refundSettlementReference = input.reference?.trim() || undefined;
      returnDoc.refundSettlementStatus =
        returnDoc.pendingRefundAmount <= 0 ? "SETTLED" : "PENDING_SETTLEMENT";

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
        reason: `Refund settled: ₹${amount.toFixed(2)} via ${input.method}${input.reference ? ` (${input.reference})` : ""}`,
      });

      await returnDoc.save({ session: dbSession });

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "SALES_RETURN_UPDATED",
        details: {
          resourceType: "SALES_RETURN",
          resourceId: returnDoc._id.toString(),
          returnNumber: returnDoc.returnNumber,
          settledAmount: amount,
          method: input.method,
          date: parsedDate.toISOString(),
          reference: input.reference,
          notes: input.notes,
        },
        ipAddress: actor.ip,
        session: dbSession,
      });

      result = returnDoc.toJSON() as unknown as ISalesReturn;
    });

    return result!;
  } finally {
    await dbSession.endSession();
  }
}

/**
 * Reject Sales Return
 */
export async function rejectSalesReturn(
  id: string,
  reason: string,
  actor: ActorContext
): Promise<ISalesReturn> {
  await connectDB();

  const returnDoc = await SalesReturn.findById(id);
  if (!returnDoc) {
    throw new Error("Sales return not found");
  }

  if (returnDoc.status === "APPROVED") {
    throw new Error("Cannot reject an already approved sales return");
  }
  if (returnDoc.status === "REJECTED") {
    throw new Error("Sales return is already rejected");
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
    action: "SALES_RETURN_REJECTED",
    details: {
      resourceType: "SALES_RETURN",
      resourceId: returnDoc._id.toString(),
      returnNumber: returnDoc.returnNumber,
      rejectionReason: reason.trim(),
    },
    ipAddress: actor.ip,
  });

  return returnDoc.toJSON() as unknown as ISalesReturn;
}

/**
 * Cancel Sales Return
 */
export async function cancelSalesReturn(
  id: string,
  reason: string,
  actor: ActorContext
): Promise<ISalesReturn> {
  await connectDB();

  const returnDoc = await SalesReturn.findById(id);
  if (!returnDoc) {
    throw new Error("Sales return not found");
  }

  if (returnDoc.status === "CANCELLED") {
    throw new Error("Sales return is already cancelled");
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
    action: "SALES_RETURN_CANCELLED",
    details: {
      resourceType: "SALES_RETURN",
      resourceId: returnDoc._id.toString(),
      returnNumber: returnDoc.returnNumber,
      cancellationReason: reason.trim(),
    },
    ipAddress: actor.ip,
  });

  return returnDoc.toJSON() as unknown as ISalesReturn;
}

/**
 * Query Sales Returns list with pagination
 */
export async function getSalesReturns(params: {
  search?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}): Promise<{ returns: ISalesReturn[]; total: number; pages: number }> {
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
      { saleNumber: { $regex: s, $options: "i" } },
      { "customerSnapshot.name": { $regex: s, $options: "i" } },
      { "customerSnapshot.mobile": { $regex: s, $options: "i" } },
    ];
  }

  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    SalesReturn.find(query).sort({ returnDate: -1, createdAt: -1 }).skip(skip).limit(limit),
    SalesReturn.countDocuments(query),
  ]);

  return {
    returns: docs.map((d) => d.toJSON() as unknown as ISalesReturn),
    total,
    pages: Math.ceil(total / limit) || 1,
  };
}

export async function getSalesReturnById(id: string): Promise<ISalesReturn> {
  await connectDB();
  const returnDoc = await SalesReturn.findById(id);
  if (!returnDoc) {
    throw new Error("Sales return not found");
  }
  return returnDoc.toJSON() as unknown as ISalesReturn;
}

