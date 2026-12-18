import crypto from "crypto";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { getNextFormattedNumber, getYearMonthPrefix } from "@/lib/counter";
import type { InventoryAddProductInput } from "@/validations/inventory";
import { Product, IProductDocument } from "@/models/product";
import { Batch, IBatchDocument } from "@/models/batch";
import { Category } from "@/models/category";
import { Purchase } from "@/models/purchase";
import { Sale } from "@/models/sale";
import { StockAdjustment, IStockAdjustmentDocument } from "@/models/stock-adjustment";
import { StockCountSession, IStockCountSessionDocument } from "@/models/stock-count-session";
import { logAuditEvent } from "@/lib/auth";
import { areUnitsCompatible, toPrimaryUnits } from "@/lib/units";
import { getStartOfToday, isBatchExpired } from "@/lib/expiry";
import { round2 } from "@/services/purchase.service";
import {
  adjustLocationStock,
  ensureRetailLocation,
  getRetailLocation,
  getRetailStockSnapshot,
  isMultiLocationConfigured,
} from "@/services/warehouse-stock.service";
import { WarehouseStock } from "@/models/warehouse-stock";
import type { ProductUnit } from "@/types/product";
import type {
  IStockAdjustment,
  IStockAdjustmentInput,
  IOpeningStockInput,
  IStockCountSession,
  IStockCountCreateInput,
  IStockCountUpdateInput,
  ILowStockItem,
  IExpiryBatchItem,
  IInventoryValuation,
  IStockMovement,
  IInventoryOverview,
  ExpiryBucket,
} from "@/types/inventory";

export interface ActorContext {
  id: string;
  name: string;
  ip?: string;
}

/**
 * Sequential Adjustment Number Generator: ADJ-YYYYMM-XXXX
 */
export async function generateAdjustmentNumber(
  _session?: mongoose.ClientSession
): Promise<string> {
  const prefix = getYearMonthPrefix("ADJ");
  return getNextFormattedNumber({
    prefix,
    findMaxExistingSeq: async () => {
      const lastAdjustment = await StockAdjustment.findOne({
        adjustmentNumber: { $regex: `^${prefix}` },
      })
        .sort({ adjustmentNumber: -1 })
        .select("adjustmentNumber")
        .lean();
      if (!lastAdjustment?.adjustmentNumber) return 0;
      const parts = lastAdjustment.adjustmentNumber.split("-");
      const lastSeq = parseInt(parts[2], 10);
      return isNaN(lastSeq) ? 0 : lastSeq;
    },
  });
}

/**
 * Sequential Stock Count Session Number Generator: STC-YYYYMM-XXXX
 */
export async function generateSessionNumber(
  _session?: mongoose.ClientSession
): Promise<string> {
  const prefix = getYearMonthPrefix("STC");
  return getNextFormattedNumber({
    prefix,
    findMaxExistingSeq: async () => {
      const lastSession = await StockCountSession.findOne({
        sessionNumber: { $regex: `^${prefix}` },
      })
        .sort({ sessionNumber: -1 })
        .select("sessionNumber")
        .lean();
      if (!lastSession?.sessionNumber) return 0;
      const parts = lastSession.sessionNumber.split("-");
      const lastSeq = parseInt(parts[2], 10);
      return isNaN(lastSeq) ? 0 : lastSeq;
    },
  });
}

/**
 * Helper to classify batch expiry into buckets
 */
export function getExpiryBucket(expiryDate: Date): {
  bucket: ExpiryBucket;
  daysRemaining: number;
} {
  const toIstYmd = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);

  const [ty, tm, td] = toIstYmd(new Date()).split("-").map(Number);
  const [ey, em, ed] = toIstYmd(expiryDate).split("-").map(Number);
  const startOfToday = Date.UTC(ty, tm - 1, td);
  const expTime = Date.UTC(ey, em - 1, ed);

  const diffMs = expTime - startOfToday;
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (daysRemaining < 0) {
    return { bucket: "EXPIRED", daysRemaining };
  } else if (daysRemaining <= 7) {
    return { bucket: "EXPIRING_7D", daysRemaining };
  } else if (daysRemaining <= 30) {
    return { bucket: "EXPIRING_30D", daysRemaining };
  } else if (daysRemaining <= 60) {
    return { bucket: "EXPIRING_60D", daysRemaining };
  } else {
    return { bucket: "EXPIRING_LATER", daysRemaining };
  }
}

/**
 * 1. Overview Dashboard Metrics
 */
export async function getInventoryOverview(): Promise<IInventoryOverview> {
  await connectDB();

  const activeProducts = await Product.find({ status: "ACTIVE" });
  const totalActiveProducts = activeProducts.length;
  let retailLoc = await getRetailLocation();
  if (!retailLoc && (await isMultiLocationConfigured())) {
    try {
      retailLoc = await ensureRetailLocation();
    } catch {
      // Business profile may not be configured yet
    }
  }
  const retailSnapshot = retailLoc ? await getRetailStockSnapshot(retailLoc._id) : null;

  let totalStockQuantity = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  const unitMap = new Map<string, { unit: string; totalQuantity: number; productCount: number }>();

  activeProducts.forEach((p) => {
    const stock = retailSnapshot
      ? round2(retailSnapshot.productQtyMap.get(p._id.toString()) || 0)
      : round2(p.currentStock || 0);
    totalStockQuantity = round2(totalStockQuantity + stock);

    const unitKey = p.primaryUnit || "PCS";
    const existingUnit = unitMap.get(unitKey) || { unit: unitKey, totalQuantity: 0, productCount: 0 };
    existingUnit.totalQuantity = round2(existingUnit.totalQuantity + stock);
    existingUnit.productCount += 1;
    unitMap.set(unitKey, existingUnit);

    if (stock <= 0) {
      outOfStockCount++;
    } else if (stock <= (p.minStockThreshold || 0)) {
      lowStockCount++;
    }
  });

  // Calculate valuation using batches and product purchasePrice
  const allBatches = await Batch.find({
    status: "ACTIVE",
    quantity: { $gt: 0 },
  });

  let totalInventoryValuation = 0;
  const productBatchQtyMap = new Map<string, number>();
  const productBatchCountMap = new Map<string, number>();
  const productBatchValMap = new Map<string, number>();

  allBatches.forEach((b) => {
    const qty = retailSnapshot
      ? round2(retailSnapshot.batchQtyMap.get(b._id.toString()) || 0)
      : round2(b.quantity);
    if (qty <= 0) return;

    const price = round2(b.purchasePrice || 0);
    const val = round2(qty * price);
    totalInventoryValuation = round2(totalInventoryValuation + val);

    const pId = b.productId.toString();
    productBatchQtyMap.set(pId, round2((productBatchQtyMap.get(pId) || 0) + qty));
    productBatchCountMap.set(pId, (productBatchCountMap.get(pId) || 0) + 1);
    productBatchValMap.set(pId, round2((productBatchValMap.get(pId) || 0) + val));
  });

  // For products where stock is not fully represented by active batches, use product.purchasePrice
  const products = activeProducts
    .map((p) => {
      const pId = p._id.toString();
      const stock = retailSnapshot
        ? round2(retailSnapshot.productQtyMap.get(pId) || 0)
        : round2(p.currentStock || 0);
      const batchQty = productBatchQtyMap.get(pId) || 0;
      const residualStock = retailSnapshot ? 0 : round2(Math.max(0, stock - batchQty));
      let prodVal = productBatchValMap.get(pId) || 0;
      if (residualStock > 0 && p.purchasePrice) {
        const resVal = round2(residualStock * round2(p.purchasePrice));
        totalInventoryValuation = round2(totalInventoryValuation + resVal);
        prodVal = round2(prodVal + resVal);
      }

      const stockStatus: "OUT_OF_STOCK" | "LOW_STOCK" | "IN_STOCK" =
        stock <= 0 ? "OUT_OF_STOCK" : stock <= (p.minStockThreshold || 0) ? "LOW_STOCK" : "IN_STOCK";

      return {
        productId: pId,
        name: p.name,
        sku: p.sku,
        primaryUnit: p.primaryUnit || "PCS",
        currentStock: stock,
        batchCount: productBatchCountMap.get(pId) || 0,
        stockStatus,
        valuation: prodVal,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const stockByUnit = Array.from(unitMap.values()).sort((a, b) => a.unit.localeCompare(b.unit));

  // Expiry counts (strictly scoped to RETAIL batches when multi-location is active)
  let nearExpiryBatchesCount = 0;
  let expiredBatchesCount = 0;

  if (retailSnapshot && retailLoc) {
    const retailAllBatches = await Batch.find({
      status: { $in: ["ACTIVE", "EXPIRED"] },
      expiryDate: { $exists: true, $ne: null },
    })
      .select("_id expiryDate status")
      .lean();
    const retailAllRows = await WarehouseStock.find({
      locationId: retailLoc._id,
      quantity: { $gt: 0 },
    })
      .select("batchId")
      .lean();
    const retailBatchIds = new Set(retailAllRows.map((r) => r.batchId.toString()));

    for (const b of retailAllBatches) {
      if (!retailBatchIds.has(b._id.toString())) continue;
      const { bucket } = getExpiryBucket(new Date(b.expiryDate!));
      if (bucket === "EXPIRED" || b.status === "EXPIRED") {
        expiredBatchesCount++;
      } else if (bucket === "EXPIRING_7D" || bucket === "EXPIRING_30D") {
        nearExpiryBatchesCount++;
      }
    }
  } else {
    const expiryBatches = await Batch.find({
      status: { $in: ["ACTIVE", "EXPIRED"] },
      quantity: { $gt: 0 },
      expiryDate: { $exists: true, $ne: null },
    })
      .select("expiryDate status")
      .lean();
    for (const b of expiryBatches) {
      const { bucket } = getExpiryBucket(new Date(b.expiryDate!));
      if (bucket === "EXPIRED" || b.status === "EXPIRED") {
        expiredBatchesCount++;
      } else if (bucket === "EXPIRING_7D" || bucket === "EXPIRING_30D") {
        nearExpiryBatchesCount++;
      }
    }
  }

  // Recently received purchases (confirmed inwards)
  const recentPurchases: any[] = await Purchase.find({
    status: { $in: ["RECEIVED", "PARTIALLY_RECEIVED"] },
  })
    .sort({ updatedAt: -1 })
    .limit(5)
    .lean();

  const recentlyReceivedStock = recentPurchases.map((pur: any) => {
    let totalQty = 0;
    (pur.items || []).forEach((it: any) => {
      totalQty = round2(totalQty + (it.receivedQty || 0));
    });

    return {
      purchaseNumber: pur.purchaseNumber,
      supplierName: pur.supplierSnapshot?.name || "Unknown",
      inwardDate: pur.purchaseDate
        ? new Date(pur.purchaseDate).toISOString()
        : new Date(pur.createdAt).toISOString(),
      itemCount: pur.items?.length || 0,
      totalQuantity: totalQty,
    };
  });

  // Unified recent movements (last 10)
  const recentMovementsData = await getStockMovements({ limit: 10 });

  return {
    totalActiveProducts,
    totalStockQuantity,
    stockByUnit,
    products,
    totalInventoryValuation,
    lowStockCount,
    outOfStockCount,
    nearExpiryBatchesCount,
    expiredBatchesCount,
    recentlyReceivedStock,
    recentMovements: recentMovementsData.movements,
  };
}

/**
 * 2. Low Stock & Reorder Intelligence Report
 */
export async function getLowStockReport(params: {
  categoryId?: string;
  search?: string;
  stockStatus?: "ALL" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
}): Promise<ILowStockItem[]> {
  await connectDB();

  const query: any = { status: "ACTIVE" };
  if (params.categoryId) {
    query.categoryId = params.categoryId;
  }
  if (params.search && params.search.trim()) {
    const s = params.search.trim();
    query.$or = [
      { name: { $regex: s, $options: "i" } },
      { sku: { $regex: s, $options: "i" } },
      { brand: { $regex: s, $options: "i" } },
    ];
  }

  const products = await Product.find(query).populate("categoryId", "name").lean();
  let retailLoc = await getRetailLocation();
  if (!retailLoc && (await isMultiLocationConfigured())) {
    try {
      retailLoc = await ensureRetailLocation();
    } catch {
      // Business profile may not be configured yet
    }
  }
  const retailSnapshot = retailLoc
    ? await getRetailStockSnapshot(
        retailLoc._id,
        products.map((p: any) => p._id.toString())
      )
    : null;

  const items: ILowStockItem[] = [];

  products.forEach((p: any) => {
    const stock = retailSnapshot
      ? round2(retailSnapshot.productQtyMap.get(p._id.toString()) || 0)
      : round2(p.currentStock || 0);
    const minThreshold = round2(p.minStockThreshold || 0);
    const prefReorder = p.preferredReorderQty ? round2(p.preferredReorderQty) : undefined;

    let status: "OUT_OF_STOCK" | "LOW_STOCK" | "ADEQUATE" = "ADEQUATE";
    if (stock <= 0) {
      status = "OUT_OF_STOCK";
    } else if (stock <= minThreshold) {
      status = "LOW_STOCK";
    }

    if (params.stockStatus === "OUT_OF_STOCK" && status !== "OUT_OF_STOCK") return;
    if (params.stockStatus === "LOW_STOCK" && status !== "LOW_STOCK") return;
    if (params.stockStatus === "IN_STOCK" && status === "OUT_OF_STOCK") return;
    if (!params.stockStatus || params.stockStatus === "ALL") {
      // By default show low-stock and out-of-stock items first
      // But if user specifically searched without filter, include all matching status
    }

    // Suggested reorder quantity calculation
    let suggestedReorderQty = 0;
    if (status !== "ADEQUATE") {
      if (prefReorder && prefReorder > 0) {
        suggestedReorderQty = prefReorder;
      } else {
        suggestedReorderQty = round2(Math.max(1, minThreshold * 2 - stock));
      }
    }

    items.push({
      productId: p._id.toString(),
      name: p.name,
      sku: p.sku,
      brand: p.brand || "",
      categoryName: p.categoryId?.name || "General",
      primaryUnit: p.primaryUnit || "PCS",
      currentStock: stock,
      minStockThreshold: minThreshold,
      preferredReorderQty: prefReorder,
      stockStatus: status,
      suggestedReorderQty,
    });
  });

  // Sort: OUT_OF_STOCK first, then LOW_STOCK, then ADEQUATE
  items.sort((a, b) => {
    const priority = { OUT_OF_STOCK: 0, LOW_STOCK: 1, ADEQUATE: 2 };
    if (priority[a.stockStatus] !== priority[b.stockStatus]) {
      return priority[a.stockStatus] - priority[b.stockStatus];
    }
    return a.name.localeCompare(b.name);
  });

  return items;
}

/**
 * Update Reorder Settings for a Product
 */
export async function updateProductReorderLevels(
  productId: string,
  minStockThreshold: number,
  preferredReorderQty?: number,
  actor?: ActorContext
): Promise<IProductDocument> {
  await connectDB();

  const product = await Product.findById(productId);
  if (!product) {
    throw new Error("Product not found");
  }

  const previousThreshold = product.minStockThreshold;
  const previousReorderQty = product.preferredReorderQty;

  product.minStockThreshold = Math.max(0, round2(minStockThreshold));
  if (preferredReorderQty !== undefined) {
    product.preferredReorderQty = Math.max(0, round2(preferredReorderQty));
  }
  await product.save();

  if (actor) {
    await logAuditEvent({
      userId: actor.id,
      userName: actor.name,
      action: "REORDER_SETTINGS_UPDATED",
      details: {
        resourceType: "PRODUCT",
        resourceId: product._id.toString(),
        productName: product.name,
        sku: product.sku,
        previousThreshold,
        newThreshold: product.minStockThreshold,
        previousReorderQty,
        newReorderQty: product.preferredReorderQty,
      },
      ipAddress: actor.ip,
    });
  }

  return product;
}

/**
 * 3. Expiry Monitoring Report
 */
export async function getExpiryReport(params: {
  categoryId?: string;
  search?: string;
  expiryBucket?: ExpiryBucket | "ALL";
}): Promise<IExpiryBatchItem[]> {
  await connectDB();

  const batchQuery: any = {
    status: { $in: ["ACTIVE", "EXPIRED"] },
    quantity: { $gt: 0 },
    expiryDate: { $exists: true, $ne: null },
  };

  const batches = await Batch.find(batchQuery)
    .populate({
      path: "productId",
      populate: { path: "categoryId", select: "name" },
    })
    .lean();

  let retailLoc = await getRetailLocation();
  if (!retailLoc && (await isMultiLocationConfigured())) {
    try {
      retailLoc = await ensureRetailLocation();
    } catch {
      // Business profile may not be configured yet
    }
  }
  const retailBatchQtyMap = new Map<string, number>();
  if (retailLoc) {
    const retailRows = await WarehouseStock.find({
      locationId: retailLoc._id,
      quantity: { $gt: 0 },
    })
      .select("batchId quantity")
      .lean();
    for (const r of retailRows) {
      retailBatchQtyMap.set(r.batchId.toString(), round2(r.quantity || 0));
    }
  }

  const items: IExpiryBatchItem[] = [];

  batches.forEach((b: any) => {
    const prod = b.productId;
    if (!prod) return;

    const effectiveQty = retailLoc
      ? round2(retailBatchQtyMap.get(b._id.toString()) || 0)
      : round2(b.quantity);
    if (retailLoc && effectiveQty <= 0) return;

    if (params.categoryId && prod.categoryId?._id?.toString() !== params.categoryId) {
      return;
    }

    if (params.search && params.search.trim()) {
      const s = params.search.trim().toLowerCase();
      const match =
        prod.name.toLowerCase().includes(s) ||
        prod.sku.toLowerCase().includes(s) ||
        (prod.brand && prod.brand.toLowerCase().includes(s)) ||
        b.batchNumber.toLowerCase().includes(s);
      if (!match) return;
    }

    const { bucket, daysRemaining } = getExpiryBucket(new Date(b.expiryDate));

    if (params.expiryBucket && params.expiryBucket !== "ALL" && bucket !== params.expiryBucket) {
      return;
    }

    const qty = effectiveQty;
    const unitCost = round2(b.purchasePrice || prod.purchasePrice || 0);
    const totalValuation = round2(qty * unitCost);

    items.push({
      batchId: b._id.toString(),
      batchNumber: b.batchNumber,
      productId: prod._id.toString(),
      productName: prod.name,
      sku: prod.sku,
      brand: prod.brand || "",
      categoryName: prod.categoryId?.name || "General",
      primaryUnit: prod.primaryUnit || "PCS",
      quantity: qty,
      unitCost,
      totalValuation,
      manufacturingDate: b.manufacturingDate ? new Date(b.manufacturingDate).toISOString() : undefined,
      expiryDate: new Date(b.expiryDate).toISOString(),
      expiryBucket: bucket,
      daysRemaining,
    });
  });

  // Sort by expiryDate ascending (most urgent first)
  items.sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());

  return items;
}

/**
 * Batches for a Product (with expiry information for FEFO)
 */
export async function getBatchesWithExpiry(productId?: string): Promise<IBatchDocument[]> {
  await connectDB();
  const query: any = { quantity: { $gt: 0 } };
  if (productId) {
    query.productId = productId;
  }
  const batches = await Batch.find(query).sort({ expiryDate: 1, createdAt: 1 });
  let retailLoc = await getRetailLocation();
  if (!retailLoc && (await isMultiLocationConfigured())) {
    try {
      retailLoc = await ensureRetailLocation();
    } catch {
      // Business profile may not be configured yet
    }
  }
  if (!retailLoc) return batches;

  const wsQuery: any = { locationId: retailLoc._id, quantity: { $gt: 0 } };
  if (productId) wsQuery.productId = productId;
  const retailRows = await WarehouseStock.find(wsQuery).select("batchId quantity").lean();
  const retailMap = new Map(retailRows.map((r) => [r.batchId.toString(), round2(r.quantity || 0)]));

  return batches.filter((b) => {
    const rQty = retailMap.get(b._id.toString()) || 0;
    if (rQty <= 0) return false;
    b.quantity = rQty;
    return true;
  });
}

/**
 * 4. Stock Adjustment & Write-Offs
 */
export async function createStockAdjustment(
  input: IStockAdjustmentInput,
  actor: ActorContext,
  existingSession?: mongoose.ClientSession
): Promise<IStockAdjustment> {
  await connectDB();

  const ownsSession = !existingSession;
  const session = existingSession || (await mongoose.startSession());
  if (ownsSession) {
    session.startTransaction();
  }

  try {
    const product = await Product.findById(input.productId).session(session);
    if (!product) {
      throw new Error("Product not found");
    }

    let batch: IBatchDocument | null = null;
    if (input.batchId) {
      batch = await Batch.findById(input.batchId).session(session);
      if (!batch) {
        throw new Error("Batch not found");
      }
      if (batch.productId.toString() !== product._id.toString()) {
        throw new Error("Batch does not belong to the selected product");
      }
    }

    const adjQty = round2(input.adjustmentQuantity);
    if (!Number.isFinite(adjQty) || adjQty <= 0) {
      throw new Error("Adjustment quantity must be greater than 0");
    }

    const retailLoc = await getRetailLocation(session);
    let previousQuantity = 0;
    let newQuantity = 0;
    let recordedBatchId: mongoose.Types.ObjectId | undefined = batch?._id;
    let recordedBatchNumber: string | undefined = batch?.batchNumber;

    if (retailLoc) {
      if (batch) {
        const ws = await WarehouseStock.findOne({
          locationId: retailLoc._id,
          batchId: batch._id,
        }).session(session);
        previousQuantity = round2(ws?.quantity || 0);
        if (input.type === "DECREASE" && previousQuantity < adjQty) {
          throw new Error(
            `Insufficient retail stock to decrease. Available: ${previousQuantity}, Requested reduction: ${adjQty}`
          );
        }
        const delta = input.type === "INCREASE" ? adjQty : -adjQty;
        await adjustLocationStock({
          locationId: retailLoc._id,
          productId: product._id,
          batchId: batch._id,
          deltaAvailable: delta,
          unit: product.primaryUnit || "PCS",
          session,
        });
        newQuantity = round2(previousQuantity + delta);
      } else {
        // Product-level adjustment at RETAIL (e.g. StockCountSession reconciliation)
        const retailRows = await WarehouseStock.find({
          locationId: retailLoc._id,
          productId: product._id,
        })
          .populate("batchId")
          .session(session);

        const totalRetailAvail = round2(
          retailRows.reduce((s, r) => s + (r.quantity || 0), 0)
        );
        previousQuantity = totalRetailAvail;

        if (input.type === "DECREASE") {
          if (totalRetailAvail < adjQty) {
            throw new Error(
              `Insufficient retail stock to decrease. Available: ${totalRetailAvail}, Requested reduction: ${adjQty}`
            );
          }
          // Deduct in FEFO order across retail batches
          const eligibleRows = retailRows
            .filter((r) => (r.quantity || 0) > 0 && r.batchId)
            .sort((a: any, b: any) => {
              const aExp = a.batchId?.expiryDate ? new Date(a.batchId.expiryDate).getTime() : Infinity;
              const bExp = b.batchId?.expiryDate ? new Date(b.batchId.expiryDate).getTime() : Infinity;
              return aExp - bExp;
            });

          let remaining = adjQty;
          for (const row of eligibleRows) {
            if (remaining <= 0) break;
            const take = round2(Math.min(remaining, row.quantity || 0));
            if (take <= 0) continue;
            const rowBatchId = (row.batchId as any)._id || row.batchId;
            if (!recordedBatchId) {
              recordedBatchId = rowBatchId;
              recordedBatchNumber = (row.batchId as any)?.batchNumber;
            }
            await adjustLocationStock({
              locationId: retailLoc._id,
              productId: product._id,
              batchId: rowBatchId,
              deltaAvailable: -take,
              unit: product.primaryUnit || "PCS",
              session,
            });
            remaining = round2(remaining - take);
          }
          newQuantity = round2(totalRetailAvail - adjQty);
        } else {
          // INCREASE without explicit batch: add to most recent non-expired retail batch or create one
          const nonExpiredRow = retailRows.find(
            (r: any) => r.batchId && r.batchId.status !== "EXPIRED"
          );
          let targetBatchId: mongoose.Types.ObjectId;
          let targetBatchNumber: string;

          if (nonExpiredRow) {
            targetBatchId = (nonExpiredRow.batchId as any)._id;
            targetBatchNumber = (nonExpiredRow.batchId as any).batchNumber;
          } else {
            const existingBatch = await Batch.findOne({
              productId: product._id,
              status: { $ne: "EXPIRED" },
            })
              .sort({ createdAt: -1 })
              .session(session);
            if (existingBatch) {
              targetBatchId = existingBatch._id;
              targetBatchNumber = existingBatch.batchNumber;
            } else {
              const genBatchNo = `ADJ-${product.sku}-${Date.now().toString().slice(-4)}`.toUpperCase();
              const [createdBatch] = await Batch.create(
                [
                  {
                    productId: product._id,
                    batchNumber: genBatchNo,
                    quantity: 0,
                    purchasePrice: product.purchasePrice || 0,
                    status: "ACTIVE",
                  },
                ],
                { session }
              );
              targetBatchId = createdBatch._id;
              targetBatchNumber = createdBatch.batchNumber;
            }
          }

          recordedBatchId = targetBatchId;
          recordedBatchNumber = targetBatchNumber;

          await adjustLocationStock({
            locationId: retailLoc._id,
            productId: product._id,
            batchId: targetBatchId,
            deltaAvailable: adjQty,
            unit: product.primaryUnit || "PCS",
            session,
          });
          newQuantity = round2(totalRetailAvail + adjQty);
        }
      }
    } else {
      // Legacy pre-migration path
      const currentProductStock = round2(product.currentStock || 0);
      previousQuantity = batch ? round2(batch.quantity) : currentProductStock;

      if (input.type === "DECREASE") {
        if (previousQuantity < adjQty) {
          throw new Error(
            `Insufficient stock to decrease. Available: ${previousQuantity}, Requested reduction: ${adjQty}`
          );
        }
        if (currentProductStock < adjQty) {
          throw new Error(
            `Product current stock (${currentProductStock}) is less than reduction quantity (${adjQty})`
          );
        }
      }

      if (input.type === "INCREASE") {
        newQuantity = round2(previousQuantity + adjQty);
        product.currentStock = round2(currentProductStock + adjQty);
        if (batch) {
          batch.quantity = newQuantity;
          if (batch.status === "DEPLETED") {
            batch.status = "ACTIVE";
          }
          await batch.save({ session });
        }
      } else {
        newQuantity = round2(previousQuantity - adjQty);
        product.currentStock = round2(currentProductStock - adjQty);
        if (batch) {
          batch.quantity = newQuantity;
          if (batch.quantity <= 0.0001) {
            batch.quantity = 0;
            batch.status = "DEPLETED";
          }
          await batch.save({ session });
        }
      }

      await product.save({ session });
    }

    const adjustmentNumber = await generateAdjustmentNumber(session);

    const adjustmentDocs = await StockAdjustment.create(
      [
        {
          adjustmentNumber,
          date: new Date(),
          productId: product._id,
          productSnapshot: {
            name: product.name,
            sku: product.sku,
            primaryUnit: product.primaryUnit || "PCS",
          },
          locationId: retailLoc ? retailLoc._id : undefined,
          locationName: retailLoc ? retailLoc.name : undefined,
          batchId: recordedBatchId,
          batchNumber: recordedBatchNumber,
          type: input.type,
          previousQuantity,
          adjustmentQuantity: adjQty,
          newQuantity,
          reason: input.reason,
          explanation: input.explanation.trim(),
          createdById: new mongoose.Types.ObjectId(actor.id),
          createdByName: actor.name,
        },
      ],
      { session }
    );

    const adjustment = adjustmentDocs[0];

    await logAuditEvent({
      userId: actor.id,
      userName: actor.name,
      action: "STOCK_ADJUSTMENT_CREATED",
      details: {
        resourceType: "PRODUCT",
        resourceId: product._id.toString(),
        adjustmentNumber,
        locationId: retailLoc?._id.toString(),
        locationName: retailLoc?.name,
        productName: product.name,
        sku: product.sku,
        batchNumber: recordedBatchNumber,
        type: input.type,
        adjustmentQuantity: adjQty,
        reason: input.reason,
        explanation: input.explanation,
        resultingStock: newQuantity,
      },
      ipAddress: actor.ip,
      session,
    });

    if (ownsSession) {
      await session.commitTransaction();
    }
    return adjustment.toJSON() as unknown as IStockAdjustment;
  } catch (error) {
    if (ownsSession) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    if (ownsSession) {
      session.endSession();
    }
  }
}

/**
 * Resolves and validates unit conversion from entered unit to product's primary unit.
 */
export function resolvePrimaryQuantity(
  product: Pick<IProductDocument, "name" | "primaryUnit" | "unitConversion">,
  quantity: number,
  enteredUnit?: string
): { primaryQty: number; resolvedUnit: ProductUnit } {
  const unit = (enteredUnit || product.primaryUnit).toUpperCase() as ProductUnit;
  if (unit === product.primaryUnit) {
    return { primaryQty: round2(quantity), resolvedUnit: unit };
  }

  if (!areUnitsCompatible(product.primaryUnit, unit)) {
    throw new Error(
      `Unit '${unit}' is not dimensionally compatible with '${product.name}' primary unit '${product.primaryUnit}'.`
    );
  }

  // 1. Check product-configured conversion ratio
  if (
    product.unitConversion?.enabled &&
    product.unitConversion.baseUnit === unit &&
    product.unitConversion.conversionRatio &&
    product.unitConversion.conversionRatio > 0
  ) {
    const converted = round2(toPrimaryUnits(quantity, product.unitConversion.conversionRatio));
    if (converted <= 0) {
      throw new Error("Converted quantity in primary unit must be greater than 0.");
    }
    return { primaryQty: converted, resolvedUnit: unit };
  }

  // 2. Standard metric pairs (KG <-> G, L <-> ML)
  if (product.primaryUnit === "KG" && unit === "G") {
    return { primaryQty: round2(quantity / 1000), resolvedUnit: unit };
  }
  if (product.primaryUnit === "G" && unit === "KG") {
    return { primaryQty: round2(quantity * 1000), resolvedUnit: unit };
  }
  if (product.primaryUnit === "L" && unit === "ML") {
    return { primaryQty: round2(quantity / 1000), resolvedUnit: unit };
  }
  if (product.primaryUnit === "ML" && unit === "L") {
    return { primaryQty: round2(quantity * 1000), resolvedUnit: unit };
  }

  throw new Error(
    `Unit conversion from '${unit}' to '${product.primaryUnit}' is not configured for '${product.name}'. Please enter quantity in '${product.primaryUnit}'.`
  );
}

/**
 * Audited Opening Stock / Add Stock workflow for an existing active catalogue product.
 * Atomically updates Product.currentStock and Batch records without creating any Purchase record.
 */
export async function addOpeningOrManualStock(
  input: IOpeningStockInput,
  actor: ActorContext
): Promise<IStockAdjustment> {
  await connectDB();

  const trimmedIdempotencyKey = input.idempotencyKey?.trim() || undefined;
  const session = await mongoose.startSession();
  let resultAdjustment: IStockAdjustment | null = null;

  try {
    await session.withTransaction(async () => {
      if (trimmedIdempotencyKey) {
        const existingAdj = await StockAdjustment.findOne({
          idempotencyKey: trimmedIdempotencyKey,
        }).session(session);
        if (existingAdj) {
          resultAdjustment = existingAdj.toJSON() as unknown as IStockAdjustment;
          return;
        }
      }

      const product = await Product.findById(input.productId).session(session);
      if (!product) {
        throw new Error("Selected catalogue product not found.");
      }
      if (product.status !== "ACTIVE") {
        throw new Error(`Product '${product.name}' is ${product.status} and cannot receive opening stock.`);
      }

      const adjQtyInput = round2(input.quantity);
      if (adjQtyInput <= 0) {
        throw new Error("Quantity must be greater than 0.");
      }

      const { primaryQty, resolvedUnit } = resolvePrimaryQuantity(product, adjQtyInput, input.unit);
      if (primaryQty <= 0) {
        throw new Error("Resulting quantity in primary unit must be greater than 0.");
      }

      const normalizedBatchNumber = input.batchNumber.toUpperCase().trim();
      const now = new Date();
      const parsedMfg = input.manufacturingDate ? new Date(input.manufacturingDate) : undefined;
      const parsedExpiry = input.expiryDate ? new Date(input.expiryDate) : undefined;

      const startOfToday = getStartOfToday(now);
      if (parsedExpiry && parsedExpiry < startOfToday) {
        throw new Error(`Cannot add expired stock (expiry date ${parsedExpiry.toISOString().slice(0, 10)} is in the past).`);
      }
      if (parsedMfg && parsedExpiry && parsedExpiry < parsedMfg) {
        throw new Error("Expiry date must be on or after manufacturing date.");
      }

      const resolvedUnitCost = round2(
        input.unitCost !== undefined && input.unitCost >= 0 ? input.unitCost : product.purchasePrice || 0
      );
      const totalValue = round2(primaryQty * resolvedUnitCost);
      const reason = input.reason || "OPENING_STOCK";
      const retailLocCheck = await getRetailLocation(session);

      // Check existing batch
      let batch = await Batch.findOne({
        productId: product._id,
        batchNumber: normalizedBatchNumber,
      }).session(session);

      if (batch) {
        if (isBatchExpired(batch.expiryDate, batch.status)) {
          throw new Error(`Cannot add stock to expired batch '${normalizedBatchNumber}'.`);
        }
        const existingScopeQty = retailLocCheck
          ? round2(
              (
                await WarehouseStock.findOne({
                  locationId: retailLocCheck._id,
                  batchId: batch._id,
                })
                  .select("quantity")
                  .session(session)
                  .lean()
              )?.quantity || 0
            )
          : round2(batch.quantity || 0);
        if (reason === "OPENING_STOCK" && existingScopeQty > 0) {
          throw new Error(
            `Duplicate opening stock blocked: Batch '${normalizedBatchNumber}' already exists with ${existingScopeQty} ${product.primaryUnit}. Use a new batch number or Stock Adjustment.`
          );
        }
        if (
          parsedExpiry &&
          batch.expiryDate &&
          parsedExpiry.toISOString() !== new Date(batch.expiryDate).toISOString()
        ) {
          throw new Error(
            `Conflicting expiry date for existing batch '${normalizedBatchNumber}'.`
          );
        }

        if (!retailLocCheck) {
          batch.quantity = round2(batch.quantity + primaryQty);
        }
        if (resolvedUnitCost > 0) {
          batch.purchasePrice = resolvedUnitCost;
        }
        if (batch.status === "DEPLETED") {
          batch.status = "ACTIVE";
        }
        await batch.save({ session });
      } else {
        const retailLocCheck = await getRetailLocation(session);
        const [createdBatch] = await Batch.create(
          [
            {
              productId: product._id,
              batchNumber: normalizedBatchNumber,
              manufacturingDate: parsedMfg,
              expiryDate: parsedExpiry,
              quantity: retailLocCheck ? 0 : primaryQty,
              purchasePrice: resolvedUnitCost,
              status: "ACTIVE",
            },
          ],
          { session }
        );
        batch = createdBatch;
      }

      const retailLoc = retailLocCheck;
      let previousStock = round2(product.currentStock || 0);
      if (retailLoc) {
        const retailRows = await WarehouseStock.find({
          locationId: retailLoc._id,
          productId: product._id,
        })
          .select("quantity")
          .session(session)
          .lean();
        previousStock = round2(retailRows.reduce((s, r) => s + (r.quantity || 0), 0));
      }
      const resultingStock = round2(previousStock + primaryQty);
      if (retailLoc) {
        await adjustLocationStock({
          locationId: retailLoc._id,
          productId: product._id,
          batchId: batch._id,
          deltaAvailable: primaryQty,
          unit: product.primaryUnit,
          session,
        });
      } else {
        product.currentStock = resultingStock;
        await product.save({ session });
      }

      const adjustmentNumber = await generateAdjustmentNumber(session);
      const defaultExplanation =
        reason === "OPENING_STOCK"
          ? `Opening stock added for batch ${normalizedBatchNumber}`
          : `Manual stock addition for batch ${normalizedBatchNumber}`;
      const explanation = (input.explanation && input.explanation.trim()) || defaultExplanation;

      const [adjustment] = await StockAdjustment.create(
        [
          {
            adjustmentNumber,
            date: now,
            productId: product._id,
            productSnapshot: {
              name: product.name,
              sku: product.sku,
              primaryUnit: product.primaryUnit,
            },
            locationId: retailLoc ? retailLoc._id : undefined,
            locationName: retailLoc ? retailLoc.name : undefined,
            batchId: batch._id,
            batchNumber: batch.batchNumber,
            type: "INCREASE",
            previousQuantity: previousStock,
            adjustmentQuantity: primaryQty,
            newQuantity: resultingStock,
            reason,
            explanation,
            enteredQuantity: adjQtyInput,
            enteredUnit: resolvedUnit,
            unitCost: resolvedUnitCost,
            totalValue,
            expiryDate: parsedExpiry,
            idempotencyKey: trimmedIdempotencyKey,
            createdById: new mongoose.Types.ObjectId(actor.id),
            createdByName: actor.name,
          },
        ],
        { session }
      );

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "OPENING_STOCK_ADDED" as any,
        details: {
          resourceType: "PRODUCT",
          resourceId: product._id.toString(),
          adjustmentNumber,
          productName: product.name,
          sku: product.sku,
          batchNumber: batch.batchNumber,
          enteredQuantity: adjQtyInput,
          enteredUnit: resolvedUnit,
          primaryQuantityAdded: primaryQty,
          primaryUnit: product.primaryUnit,
          unitCost: resolvedUnitCost,
          totalValue,
          reason,
          resultingStock,
        },
        ipAddress: actor.ip,
        session,
      });

      resultAdjustment = adjustment.toJSON() as unknown as IStockAdjustment;
    });

    return resultAdjustment!;
  } finally {
    await session.endSession();
  }
}

/**
 * Atomically create a new active catalogue Product alongside its initial physical stock,
 * initial Batch record, and OPENING_STOCK StockAdjustment movement in a single transaction.
 * Never creates a Purchase record or supplier payable.
 */
export async function createProductWithOpeningStock(
  input: InventoryAddProductInput,
  actor: ActorContext
): Promise<{
  product: Record<string, unknown>;
  batch: Record<string, unknown> | null;
  adjustment: IStockAdjustment;
  deduplicated: boolean;
}> {
  await connectDB();

  const trimmedIdempotencyKey = input.idempotencyKey?.trim() || undefined;
  const session = await mongoose.startSession();
  let result: {
    product: Record<string, unknown>;
    batch: Record<string, unknown> | null;
    adjustment: IStockAdjustment;
    deduplicated: boolean;
  } | null = null;

  try {
    await session.withTransaction(async () => {
      if (trimmedIdempotencyKey) {
        const existingAdj = await StockAdjustment.findOne({
          idempotencyKey: trimmedIdempotencyKey,
        }).session(session);
        if (existingAdj) {
          const existingProduct = await Product.findById(existingAdj.productId).session(session);
          const existingBatch = existingAdj.batchId
            ? await Batch.findById(existingAdj.batchId).session(session)
            : null;
          if (existingProduct) {
            result = {
              product: existingProduct.toJSON() as unknown as Record<string, unknown>,
              batch: existingBatch ? (existingBatch.toJSON() as unknown as Record<string, unknown>) : null,
              adjustment: existingAdj.toJSON() as unknown as IStockAdjustment,
              deduplicated: true,
            };
            return;
          }
        }
      }

      const category = await Category.findById(input.categoryId).session(session);
      if (!category) {
        throw new Error("Selected category does not exist.");
      }
      if (category.status !== "ACTIVE") {
        throw new Error(
          `Category "${category.name}" is inactive. Activate it or choose another category.`
        );
      }

      let finalSku = input.sku ? input.sku.trim().toUpperCase() : "";
      if (!finalSku) {
        let collision = true;
        while (collision) {
          const timePart = Date.now().toString(36).toUpperCase();
          const randHex = crypto.randomBytes(3).toString("hex").toUpperCase();
          finalSku = `KASI-PRD-${timePart}-${randHex}`;
          const existing = await Product.findOne({ sku: finalSku }).session(session);
          if (!existing) {
            collision = false;
          }
        }
      } else {
        const escapedSku = finalSku.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const existingSku = await Product.findOne({
          sku: { $regex: `^${escapedSku}$`, $options: "i" },
        }).session(session);
        if (existingSku) {
          throw new Error(`A product with SKU "${finalSku}" already exists.`);
        }
      }

      const initialQty = round2(input.initialQuantity);
      if (initialQty <= 0) {
        throw new Error("Initial stock quantity must be greater than 0.");
      }

      const now = new Date();
      const parsedExpiry = input.expiryDate ? new Date(input.expiryDate) : undefined;
      if (parsedExpiry && parsedExpiry < now) {
        throw new Error(
          `Cannot add expired stock (expiry date ${parsedExpiry.toISOString().slice(0, 10)} is in the past).`
        );
      }

      const purchasePrice = round2(input.purchasePrice ?? 0);
      const sellingPrice = round2(input.sellingPrice);
      const batchNumber =
        input.batchNumber && input.batchNumber.trim()
          ? input.batchNumber.trim().toUpperCase()
          : `OPN-${finalSku.slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

      const retailLoc = await getRetailLocation(session);
      const [product] = await Product.create(
        [
          {
            name: input.name.trim(),
            sku: finalSku,
            brand: (input.brand || "General").trim(),
            categoryId: new mongoose.Types.ObjectId(input.categoryId),
            purchasePrice,
            sellingPrice,
            primaryUnit: input.primaryUnit,
            unitConversion: { enabled: false },
            minStockThreshold: 10,
            status: "ACTIVE",
            currentStock: retailLoc ? 0 : initialQty,
          },
        ],
        { session }
      );

      const [batch] = await Batch.create(
        [
          {
            productId: product._id,
            batchNumber,
            expiryDate: parsedExpiry,
            quantity: retailLoc ? 0 : initialQty,
            purchasePrice,
            status: "ACTIVE",
          },
        ],
        { session }
      );

      if (retailLoc) {
        await adjustLocationStock({
          locationId: retailLoc._id,
          productId: product._id,
          batchId: batch._id,
          deltaAvailable: initialQty,
          unit: product.primaryUnit,
          session,
        });
      }

      const adjustmentNumber = await generateAdjustmentNumber(session);
      const totalValue = round2(initialQty * purchasePrice);

      const [adjustment] = await StockAdjustment.create(
        [
          {
            adjustmentNumber,
            date: now,
            productId: product._id,
            productSnapshot: {
              name: product.name,
              sku: product.sku,
              primaryUnit: product.primaryUnit,
            },
            locationId: retailLoc ? retailLoc._id : undefined,
            locationName: retailLoc ? retailLoc.name : undefined,
            batchId: batch._id,
            batchNumber: batch.batchNumber,
            type: "INCREASE",
            previousQuantity: 0,
            adjustmentQuantity: initialQty,
            newQuantity: initialQty,
            reason: "OPENING_STOCK",
            explanation: `Initial stock entered during Inventory product creation (batch ${batch.batchNumber})`,
            enteredQuantity: initialQty,
            enteredUnit: product.primaryUnit,
            unitCost: purchasePrice,
            totalValue,
            expiryDate: parsedExpiry,
            idempotencyKey: trimmedIdempotencyKey,
            createdById: new mongoose.Types.ObjectId(actor.id),
            createdByName: actor.name,
          },
        ],
        { session }
      );

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "PRODUCT_CREATED" as any,
        targetUserId: product._id.toString(),
        targetUserName: product.name,
        details: {
          sku: product.sku,
          brand: product.brand,
          categoryId: input.categoryId,
          purchasePrice,
          sellingPrice,
          initialStock: initialQty,
          batchNumber: batch.batchNumber,
        },
        ipAddress: actor.ip,
        session,
      });

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "OPENING_STOCK_ADDED" as any,
        details: {
          resourceType: "PRODUCT",
          resourceId: product._id.toString(),
          adjustmentNumber,
          productName: product.name,
          sku: product.sku,
          batchNumber: batch.batchNumber,
          enteredQuantity: initialQty,
          enteredUnit: product.primaryUnit,
          primaryQuantityAdded: initialQty,
          primaryUnit: product.primaryUnit,
          unitCost: purchasePrice,
          totalValue,
          reason: "OPENING_STOCK",
          resultingStock: initialQty,
        },
        ipAddress: actor.ip,
        session,
      });

      result = {
        product: product.toJSON() as unknown as Record<string, unknown>,
        batch: batch.toJSON() as unknown as Record<string, unknown>,
        adjustment: adjustment.toJSON() as unknown as IStockAdjustment,
        deduplicated: false,
      };
    });

    return result!;
  } finally {
    await session.endSession();
  }
}

/**
 * Get adjustments list with pagination
 */
export async function getStockAdjustments(params: {
  productId?: string;
  reason?: string;
  type?: string;
  page?: number;
  limit?: number;
}): Promise<{ adjustments: IStockAdjustment[]; total: number; pages: number }> {
  await connectDB();

  const query: any = {};
  if (params.productId) query.productId = params.productId;
  if (params.reason) query.reason = params.reason;
  if (params.type) query.type = params.type;

  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    StockAdjustment.find(query).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit),
    StockAdjustment.countDocuments(query),
  ]);

  return {
    adjustments: docs.map((d) => d.toJSON() as unknown as IStockAdjustment),
    total,
    pages: Math.ceil(total / limit) || 1,
  };
}

/**
 * 5. Physical Stock Count Reconciliation Sessions
 */
export async function createStockCountSession(
  input: IStockCountCreateInput,
  actor: ActorContext
): Promise<IStockCountSession> {
  await connectDB();

  const prodQuery: any = { status: "ACTIVE" };
  if (input.categoryIds && input.categoryIds.length > 0) {
    prodQuery.categoryId = { $in: input.categoryIds };
  }

  const products = await Product.find(prodQuery)
    .populate("categoryId", "name")
    .sort({ name: 1 })
    .lean();

  let retailLoc = await getRetailLocation();
  if (!retailLoc && (await isMultiLocationConfigured())) {
    try {
      retailLoc = await ensureRetailLocation();
    } catch {
      // Business profile may not be configured yet
    }
  }
  const retailSnapshot = retailLoc
    ? await getRetailStockSnapshot(
        retailLoc._id,
        products.map((p: any) => p._id.toString())
      )
    : null;

  const items = products.map((p: any) => {
    const systemStock = retailSnapshot
      ? round2(retailSnapshot.productQtyMap.get(p._id.toString()) || 0)
      : round2(p.currentStock || 0);
    return {
      productId: p._id,
      productName: p.name,
      sku: p.sku,
      categoryName: p.categoryId?.name || "General",
      unit: p.primaryUnit || "PCS",
      systemStockAtStart: systemStock,
      countedStock: systemStock,
      variance: 0,
      notes: "",
    };
  });

  const sessionNumber = await generateSessionNumber();

  const sessionDoc = await StockCountSession.create({
    sessionNumber,
    title: input.title.trim(),
    locationId: retailLoc ? retailLoc._id : undefined,
    locationName: retailLoc ? retailLoc.name : undefined,
    status: "DRAFT",
    notes: input.notes?.trim(),
    categoryIds: input.categoryIds?.map((c) => new mongoose.Types.ObjectId(c)),
    items,
    createdById: new mongoose.Types.ObjectId(actor.id),
    createdByName: actor.name,
  });

  await logAuditEvent({
    userId: actor.id,
    userName: actor.name,
    action: "STOCK_COUNT_SESSION_CREATED",
    details: {
      resourceType: "PRODUCT",
      resourceId: sessionDoc._id.toString(),
      sessionNumber,
      title: sessionDoc.title,
      itemCount: items.length,
    },
    ipAddress: actor.ip,
  });

  return sessionDoc.toJSON() as unknown as IStockCountSession;
}

export async function updateStockCountSession(
  id: string,
  input: IStockCountUpdateInput,
  actor: ActorContext
): Promise<IStockCountSession> {
  await connectDB();

  const sessionDoc = await StockCountSession.findById(id);
  if (!sessionDoc) {
    throw new Error("Stock count session not found");
  }

  if (sessionDoc.status !== "DRAFT") {
    throw new Error(`Cannot update session with status '${sessionDoc.status}'`);
  }

  if (input.title) sessionDoc.title = input.title.trim();
  if (input.notes !== undefined) sessionDoc.notes = input.notes.trim();

  if (input.items && input.items.length > 0) {
    const inputMap = new Map<string, { countedStock: number; notes?: string }>();
    input.items.forEach((item) => {
      inputMap.set(item.productId, {
        countedStock: round2(item.countedStock),
        notes: item.notes?.trim(),
      });
    });

    sessionDoc.items.forEach((item) => {
      const pId = item.productId.toString();
      if (inputMap.has(pId)) {
        const update = inputMap.get(pId)!;
        item.countedStock = update.countedStock;
        item.variance = round2(update.countedStock - item.systemStockAtStart);
        if (update.notes !== undefined) item.notes = update.notes;
      }
    });
  }

  await sessionDoc.save();
  return sessionDoc.toJSON() as unknown as IStockCountSession;
}

export async function submitStockCountSession(
  id: string,
  actor: ActorContext
): Promise<IStockCountSession> {
  await connectDB();

  const sessionDoc = await StockCountSession.findById(id);
  if (!sessionDoc) {
    throw new Error("Stock count session not found");
  }

  if (sessionDoc.status !== "DRAFT") {
    throw new Error(`Only DRAFT sessions can be submitted (current: '${sessionDoc.status}')`);
  }

  sessionDoc.status = "SUBMITTED";
  sessionDoc.submittedAt = new Date();
  await sessionDoc.save();

  await logAuditEvent({
    userId: actor.id,
    userName: actor.name,
    action: "STOCK_COUNT_SESSION_SUBMITTED",
    details: {
      resourceType: "PRODUCT",
      resourceId: sessionDoc._id.toString(),
      sessionNumber: sessionDoc.sessionNumber,
      title: sessionDoc.title,
    },
    ipAddress: actor.ip,
  });

  return sessionDoc.toJSON() as unknown as IStockCountSession;
}

export async function approveStockCountSession(
  id: string,
  approvalNotes: string | undefined,
  actor: ActorContext
): Promise<IStockCountSession> {
  await connectDB();

  const dbSession = await mongoose.startSession();
  dbSession.startTransaction();

  try {
    const sessionDoc = await StockCountSession.findById(id).session(dbSession);
    if (!sessionDoc) {
      throw new Error("Stock count session not found");
    }

    if (sessionDoc.status !== "SUBMITTED") {
      throw new Error(`Only SUBMITTED sessions can be approved (current: '${sessionDoc.status}')`);
    }

    const retailLoc = await getRetailLocation(dbSession);
    const targetLocationId = (sessionDoc as any).locationId || retailLoc?._id;
    const productIds = sessionDoc.items.map((i) => i.productId);

    // Stale movement detection inside transaction
    if (targetLocationId) {
      const retailSnapshot = await getRetailStockSnapshot(
        targetLocationId,
        productIds.map((p) => p.toString()),
        dbSession
      );
      for (const item of sessionDoc.items) {
        if (item.variance !== 0) {
          const liveStock = round2(retailSnapshot.productQtyMap.get(item.productId.toString()) || 0);
          const baselineStock = round2(item.systemStockAtStart);
          if (liveStock !== baselineStock) {
            throw new Error(
              `Stale stock detected for product '${item.productName}'. System stock was ${baselineStock} at session start, but has changed to ${liveStock}. Please review or restart the count session.`
            );
          }
        }
      }
    } else {
      const currentProducts = await Product.find({ _id: { $in: productIds } }).session(dbSession);
      const currentProductMap = new Map<string, IProductDocument>();
      currentProducts.forEach((p) => currentProductMap.set(p._id.toString(), p));

      for (const item of sessionDoc.items) {
        if (item.variance !== 0) {
          const prod = currentProductMap.get(item.productId.toString());
          if (prod) {
            const liveStock = round2(prod.currentStock || 0);
            const baselineStock = round2(item.systemStockAtStart);
            if (liveStock !== baselineStock) {
              throw new Error(
                `Stale stock detected for product '${item.productName}'. System stock was ${baselineStock} at session start, but has changed to ${liveStock}. Please review or restart the count session.`
              );
            }
          }
        }
      }
    }

    for (const item of sessionDoc.items) {
      const variance = round2(item.variance);
      if (variance === 0) continue;

      const type = variance > 0 ? "INCREASE" : "DECREASE";
      const adjQty = Math.abs(variance);

      // Create stock adjustment in the same transaction session
      await createStockAdjustment(
        {
          productId: item.productId.toString(),
          type,
          adjustmentQuantity: adjQty,
          reason: "PHYSICAL_CORRECTION",
          explanation: `Physical Stock Count reconciliation session ${sessionDoc.sessionNumber}`,
        },
        actor,
        dbSession
      );
    }

    sessionDoc.status = "APPROVED";
    sessionDoc.approvedAt = new Date();
    sessionDoc.approvedById = new mongoose.Types.ObjectId(actor.id);
    sessionDoc.approvedByName = actor.name;
    sessionDoc.approvalNotes = approvalNotes?.trim();
    await sessionDoc.save({ session: dbSession });

    await logAuditEvent({
      userId: actor.id,
      userName: actor.name,
      action: "STOCK_COUNT_SESSION_APPROVED",
      details: {
        resourceType: "PRODUCT",
        resourceId: sessionDoc._id.toString(),
        sessionNumber: sessionDoc.sessionNumber,
        title: sessionDoc.title,
        adjustedItemsCount: sessionDoc.items.filter((i) => i.variance !== 0).length,
      },
      ipAddress: actor.ip,
      session: dbSession,
    });

    await dbSession.commitTransaction();
    return sessionDoc.toJSON() as unknown as IStockCountSession;
  } catch (error) {
    await dbSession.abortTransaction();
    throw error;
  } finally {
    dbSession.endSession();
  }
}

export async function rejectStockCountSession(
  id: string,
  rejectionNotes: string,
  actor: ActorContext
): Promise<IStockCountSession> {
  await connectDB();

  const sessionDoc = await StockCountSession.findById(id);
  if (!sessionDoc) {
    throw new Error("Stock count session not found");
  }

  if (sessionDoc.status !== "SUBMITTED" && sessionDoc.status !== "DRAFT") {
    throw new Error(`Cannot reject session with status '${sessionDoc.status}'`);
  }

  sessionDoc.status = "REJECTED";
  sessionDoc.approvalNotes = rejectionNotes.trim();
  await sessionDoc.save();

  await logAuditEvent({
    userId: actor.id,
    userName: actor.name,
    action: "STOCK_COUNT_SESSION_SUBMITTED",
    details: {
      resourceType: "PRODUCT",
      resourceId: sessionDoc._id.toString(),
      sessionNumber: sessionDoc.sessionNumber,
      action: "REJECTED",
      notes: rejectionNotes,
    },
    ipAddress: actor.ip,
  });

  return sessionDoc.toJSON() as unknown as IStockCountSession;
}

export async function getStockCountSessions(params: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<{ sessions: IStockCountSession[]; total: number; pages: number }> {
  await connectDB();

  const query: any = {};
  if (params.status) query.status = params.status;

  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    StockCountSession.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    StockCountSession.countDocuments(query),
  ]);

  return {
    sessions: docs.map((d) => d.toJSON() as unknown as IStockCountSession),
    total,
    pages: Math.ceil(total / limit) || 1,
  };
}

export async function getStockCountSessionById(id: string): Promise<IStockCountSession> {
  await connectDB();
  const sessionDoc = await StockCountSession.findById(id);
  if (!sessionDoc) {
    throw new Error("Stock count session not found");
  }
  return sessionDoc.toJSON() as unknown as IStockCountSession;
}

/**
 * 6. Inventory Valuation Report
 */
export async function getInventoryValuation(params?: {
  categoryId?: string;
}): Promise<IInventoryValuation> {
  await connectDB();

  const prodQuery: any = { status: "ACTIVE" };
  if (params?.categoryId) {
    prodQuery.categoryId = params.categoryId;
  }

  const products = await Product.find(prodQuery)
    .populate("categoryId", "name")
    .lean();

  let retailLoc = await getRetailLocation();
  if (!retailLoc && (await isMultiLocationConfigured())) {
    try {
      retailLoc = await ensureRetailLocation();
    } catch {
      // Business profile may not be configured yet
    }
  }
  const retailSnapshot = retailLoc
    ? await getRetailStockSnapshot(
        retailLoc._id,
        products.map((p: any) => p._id.toString())
      )
    : null;

  const batches = await Batch.find({
    status: "ACTIVE",
    quantity: { $gt: 0 },
  }).lean();

  // Map batches by product
  const batchesByProduct = new Map<string, any[]>();
  batches.forEach((b) => {
    const qty = retailSnapshot
      ? round2(retailSnapshot.batchQtyMap.get(b._id.toString()) || 0)
      : round2(b.quantity);
    if (retailSnapshot && qty <= 0) return;

    const pId = b.productId.toString();
    if (!batchesByProduct.has(pId)) batchesByProduct.set(pId, []);
    batchesByProduct.get(pId)!.push({ ...b, quantity: qty });
  });

  let totalValuation = 0;
  let totalQuantity = 0;
  const unitMap = new Map<string, { unit: string; totalQuantity: number; productCount: number; valuation: number }>();

  const categoryMap = new Map<
    string,
    { categoryId: string; categoryName: string; productCount: number; quantity: number; valuation: number }
  >();

  const byProduct = products.map((prod: any) => {
    const pId = prod._id.toString();
    const currentStock = retailSnapshot
      ? round2(retailSnapshot.productQtyMap.get(pId) || 0)
      : round2(prod.currentStock || 0);
    const prodBatches = batchesByProduct.get(pId) || [];

    let prodValuation = 0;
    let batchQtySum = 0;

    prodBatches.forEach((b) => {
      const q = round2(b.quantity);
      const cost = round2(b.purchasePrice || prod.purchasePrice || 0);
      prodValuation = round2(prodValuation + q * cost);
      batchQtySum = round2(batchQtySum + q);
    });

    // Residual stock not covered by active batches (only in legacy mode)
    const residual = retailSnapshot ? 0 : round2(Math.max(0, currentStock - batchQtySum));
    if (residual > 0) {
      const unitCost = round2(prod.purchasePrice || 0);
      prodValuation = round2(prodValuation + residual * unitCost);
    }

    const averageUnitCost = currentStock > 0 ? round2(prodValuation / currentStock) : round2(prod.purchasePrice || 0);

    totalValuation = round2(totalValuation + prodValuation);
    totalQuantity = round2(totalQuantity + currentStock);

    const unitKey = prod.primaryUnit || "PCS";
    const uEntry = unitMap.get(unitKey) || { unit: unitKey, totalQuantity: 0, productCount: 0, valuation: 0 };
    uEntry.totalQuantity = round2(uEntry.totalQuantity + currentStock);
    uEntry.productCount += 1;
    uEntry.valuation = round2(uEntry.valuation + prodValuation);
    unitMap.set(unitKey, uEntry);

    const catId = prod.categoryId?._id?.toString() || "unknown";
    const catName = prod.categoryId?.name || "General";

    if (!categoryMap.has(catId)) {
      categoryMap.set(catId, {
        categoryId: catId,
        categoryName: catName,
        productCount: 0,
        quantity: 0,
        valuation: 0,
      });
    }

    const catEntry = categoryMap.get(catId)!;
    catEntry.productCount += 1;
    catEntry.quantity = round2(catEntry.quantity + currentStock);
    catEntry.valuation = round2(catEntry.valuation + prodValuation);

    return {
      productId: pId,
      name: prod.name,
      sku: prod.sku,
      categoryName: catName,
      primaryUnit: prod.primaryUnit || "PCS",
      currentStock,
      averageUnitCost,
      valuation: prodValuation,
    };
  });

  // Sort products by valuation descending
  byProduct.sort((a, b) => b.valuation - a.valuation);

  const byCategory = Array.from(categoryMap.values()).sort((a, b) => b.valuation - a.valuation);

  return {
    totalValuation,
    totalQuantity,
    quantityByUnit: Array.from(unitMap.values()).sort((a, b) => a.unit.localeCompare(b.unit)),
    byCategory,
    byProduct,
  };
}

/**
 * 7. Unified Stock Movements Ledger
 */
export async function getStockMovements(params: {
  productId?: string;
  movementType?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}): Promise<{ movements: IStockMovement[]; total: number; pages: number }> {
  await connectDB();

  let retailLoc = await getRetailLocation();
  if (!retailLoc && (await isMultiLocationConfigured())) {
    try {
      retailLoc = await ensureRetailLocation();
    } catch {
      // Business profile may not be configured yet
    }
  }
  const retailLocIdStr = retailLoc ? retailLoc._id.toString() : null;

  const movements: IStockMovement[] = [];

  const dateFilter: any = {};
  if (params.startDate) dateFilter.$gte = new Date(params.startDate);
  if (params.endDate) dateFilter.$lte = new Date(params.endDate);
  const hasDateFilter = params.startDate || params.endDate;

  // 1. Purchase Inwards
  const purchaseQuery: any = {
    status: { $in: ["RECEIVED", "PARTIALLY_RECEIVED"] },
  };
  if (hasDateFilter) {
    purchaseQuery.purchaseDate = dateFilter;
  }
  if (params.productId) {
    purchaseQuery["items.productId"] = new mongoose.Types.ObjectId(params.productId);
  }

  const purchases = await Purchase.find(purchaseQuery)
    .sort({ purchaseDate: -1, updatedAt: -1 })
    .limit(200)
    .lean();

  purchases.forEach((pur: any) => {
    const itemById = new Map<string, any>();
    const itemByProductId = new Map<string, any>();
    (pur.items || []).forEach((it: any) => {
      if (it._id) itemById.set(it._id.toString(), it);
      if (it.productId) itemByProductId.set(it.productId.toString(), it);
    });

    if (pur.receipts && pur.receipts.length > 0) {
      pur.receipts.forEach((receipt: any) => {
        (receipt.items || []).forEach((rItem: any) => {
          if (!rItem.productId) return; // Exclude purchase-only manual items without catalogue product IDs
          if (
            retailLocIdStr &&
            rItem.destinationLocationId &&
            rItem.destinationLocationId.toString() !== retailLocIdStr
          ) {
            return; // Exclude warehouse-only inwards from retail inventory history
          }
          const prodIdStr = rItem.productId.toString();
          if (params.productId && prodIdStr !== params.productId) return;

          const qtyIn = round2(rItem.receivedQty || 0);
          if (qtyIn <= 0) return;

          const matchedLine =
            (rItem.itemId && itemById.get(rItem.itemId.toString())) ||
            itemByProductId.get(prodIdStr);

          movements.push({
            id: `PUR-${pur._id}-${receipt.receiptNumber}-${rItem.itemId || prodIdStr}`,
            date: receipt.receiptDate
              ? new Date(receipt.receiptDate).toISOString()
              : pur.purchaseDate
              ? new Date(pur.purchaseDate).toISOString()
              : new Date(pur.createdAt).toISOString(),
            productId: prodIdStr,
            productName: rItem.productName || matchedLine?.productSnapshot?.name || "Product",
            sku: matchedLine?.productSnapshot?.sku || "",
            unit: matchedLine?.unit || matchedLine?.productSnapshot?.primaryUnit || "PCS",
            batchNumber: rItem.batches?.[0]?.batchNumber || undefined,
            movementType: "PURCHASE_INWARD",
            quantityIn: qtyIn,
            quantityOut: 0,
            sourceReference: `${pur.purchaseNumber} (${receipt.receiptNumber})`,
            recordedByName: receipt.receivedByName || pur.supplierSnapshot?.name || "Purchase Inward",
            notes: `Receipt ${receipt.receiptNumber} from ${pur.supplierSnapshot?.name || "Supplier"}`,
          });
        });
      });
    } else {
      // Legacy fallback for purchases without receipt records
      (pur.items || []).forEach((it: any) => {
        if (!it.productId) return; // Exclude purchase-only manual items without catalogue product IDs
        const prodIdStr = it.productId.toString();
        if (params.productId && prodIdStr !== params.productId) return;

        const qtyIn = round2(it.receivedQty || 0);
        if (qtyIn <= 0) return;

        movements.push({
          id: `PUR-${pur._id}-${it._id || prodIdStr}`,
          date: pur.purchaseDate
            ? new Date(pur.purchaseDate).toISOString()
            : new Date(pur.createdAt).toISOString(),
          productId: prodIdStr,
          productName: it.productSnapshot?.name || "Product",
          sku: it.productSnapshot?.sku || "",
          unit: it.unit || it.productSnapshot?.primaryUnit || "PCS",
          batchNumber: it.batches?.[0]?.batchNumber || undefined,
          movementType: "PURCHASE_INWARD",
          quantityIn: qtyIn,
          quantityOut: 0,
          sourceReference: pur.purchaseNumber,
          recordedByName: pur.supplierSnapshot?.name || "Purchase Inward",
          notes: `Purchase order received from ${pur.supplierSnapshot?.name || "Supplier"}`,
        });
      });
    }
  });

  // 2. Sales Deductions & Cancellations
  const saleQuery: any = {};
  if (hasDateFilter) {
    saleQuery.createdAt = dateFilter;
  }
  if (params.productId) {
    saleQuery["items.productId"] = new mongoose.Types.ObjectId(params.productId);
  }

  const sales = await Sale.find(saleQuery).sort({ createdAt: -1 }).limit(200).lean();

  sales.forEach((s: any) => {
    (s.items || []).forEach((it: any) => {
      if (params.productId && it.productId?.toString() !== params.productId) return;
      const qtyOut = round2(it.quantity || 0);

      // Normal sale deduction
      movements.push({
        id: `SALE-${s._id}-${it.productId}`,
        date: s.saleDate ? new Date(s.saleDate).toISOString() : new Date(s.createdAt).toISOString(),
        productId: it.productId?.toString(),
        productName: it.productSnapshot?.name || "Product",
        sku: it.productSnapshot?.sku || "",
        unit: it.productSnapshot?.primaryUnit || "PCS",
        batchNumber: it.batchNumber || undefined,
        movementType: "SALE_DEDUCTION",
        quantityIn: 0,
        quantityOut: qtyOut,
        sourceReference: s.saleNumber,
        recordedByName: s.createdByName || "Sales Staff",
        notes: `Sale to ${s.customerSnapshot?.name || "Walk-in Customer"}`,
      });

      // If cancelled, there is a restoration movement
      if (s.status === "CANCELLED") {
        movements.push({
          id: `SALE-CANCEL-${s._id}-${it.productId}`,
          date: s.cancelledAt ? new Date(s.cancelledAt).toISOString() : new Date(s.updatedAt).toISOString(),
          productId: it.productId?.toString(),
          productName: it.productSnapshot?.name || "Product",
          sku: it.productSnapshot?.sku || "",
          unit: it.productSnapshot?.primaryUnit || "PCS",
          batchNumber: it.batchNumber || undefined,
          movementType: "SALE_CANCELLATION_RESTORE",
          quantityIn: qtyOut,
          quantityOut: 0,
          sourceReference: s.saleNumber,
          recordedByName: s.cancelledByName || "Manager",
          notes: `Restored due to cancellation: ${s.cancellationReason || "No reason specified"}`,
        });
      }
    });
  });

  // 3. Stock Adjustments
  const adjQuery: any = {};
  if (hasDateFilter) adjQuery.date = dateFilter;
  if (params.productId) adjQuery.productId = params.productId;
  if (retailLoc) {
    adjQuery.$or = [
      { locationId: retailLoc._id },
      { locationId: { $exists: false } },
      { locationId: null },
    ];
  }

  const adjustments = await StockAdjustment.find(adjQuery)
    .sort({ date: -1 })
    .limit(200)
    .lean();

  adjustments.forEach((adj: any) => {
    let movementType: any =
      adj.type === "INCREASE" ? "STOCK_ADJUSTMENT_INCREASE" : "STOCK_ADJUSTMENT_DECREASE";

    if (adj.reason === "OPENING_STOCK") {
      movementType = "OPENING_STOCK";
    } else if (adj.reason === "DAMAGED_GOODS") {
      movementType = "DAMAGE_WRITEOFF";
    } else if (adj.reason === "EXPIRED_GOODS") {
      movementType = "EXPIRED_WRITEOFF";
    }

    const qtyIn = adj.type === "INCREASE" ? adj.adjustmentQuantity : 0;
    const qtyOut = adj.type === "DECREASE" ? adj.adjustmentQuantity : 0;

    movements.push({
      id: `ADJ-${adj._id}`,
      date: new Date(adj.date || adj.createdAt).toISOString(),
      productId: adj.productId?.toString(),
      productName: adj.productSnapshot?.name || "Product",
      sku: adj.productSnapshot?.sku || "",
      unit: adj.productSnapshot?.primaryUnit || "PCS",
      batchNumber: adj.batchNumber || undefined,
      movementType,
      quantityIn: qtyIn,
      quantityOut: qtyOut,
      resultingQuantity: adj.newQuantity,
      sourceReference: adj.adjustmentNumber,
      recordedByName: adj.createdByName,
      notes: `${adj.reason}: ${adj.explanation}`,
    });
  });

  // Filter by movementType if provided
  let filtered = movements;
  if (params.movementType && params.movementType !== "ALL") {
    filtered = movements.filter((m) => m.movementType === params.movementType);
  }

  // Sort descending by date
  filtered.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const skip = (page - 1) * limit;

  const paginated = filtered.slice(skip, skip + limit);
  const total = filtered.length;

  return {
    movements: paginated,
    total,
    pages: Math.ceil(total / limit) || 1,
  };
}
