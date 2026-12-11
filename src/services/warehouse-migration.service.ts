import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { StockLocation } from "@/models/stock-location";
import { WarehouseStock } from "@/models/warehouse-stock";
import { Product } from "@/models/product";
import { Batch } from "@/models/batch";
import { Purchase } from "@/models/purchase";
import { AuditLog } from "@/models/audit-log";
import { logAuditEvent } from "@/lib/auth";
import type { ActorContext } from "@/services/inventory.service";

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export interface MigrationPreviewItem {
  productId: string;
  productName: string;
  sku: string;
  primaryUnit: string;
  productCurrentStock: number;
  batchId: string;
  batchNumber: string;
  batchQuantity: number;
  allocatedQuantity: number;
  inTransitQuantity: number;
  unallocatedQuantity: number;
  allocationStatus: "UNALLOCATED" | "PARTIAL" | "ALLOCATED";
  purchaseReferences: string[];
}

export interface ProductBatchDiscrepancy {
  productId: string;
  productName: string;
  sku: string;
  productCurrentStock: number;
  totalBatchQuantity: number;
  difference: number;
}

export async function previewWarehouseMigration() {
  await connectDB();

  const [locations, products, batches, stockRows, purchases] = await Promise.all([
    StockLocation.find({}).sort({ type: 1, name: 1 }).lean(),
    Product.find({ status: { $ne: "ARCHIVED" } })
      .select("name sku primaryUnit currentStock")
      .lean(),
    Batch.find({}).lean(),
    WarehouseStock.find({}).lean(),
    Purchase.find({ status: { $in: ["RECEIVED", "PARTIALLY_RECEIVED"] } })
      .select("purchaseNumber receipts.receiptNumber receipts.items.productId receipts.items.batches.batchNumber")
      .lean(),
  ]);

  const retailLocation = locations.find((l) => l.type === "RETAIL") || null;
  const warehouses = locations.filter((l) => l.type === "WAREHOUSE");

  // Map purchase/GRN references by (productId + batchNumber)
  const purchaseRefsByBatchKey = new Map<string, Set<string>>();
  for (const pur of purchases as any[]) {
    for (const r of pur.receipts || []) {
      for (const it of r.items || []) {
        if (!it.productId) continue;
        const pid = it.productId.toString();
        for (const b of it.batches || []) {
          const key = `${pid}:${String(b.batchNumber || "").toUpperCase().trim()}`;
          if (!purchaseRefsByBatchKey.has(key)) {
            purchaseRefsByBatchKey.set(key, new Set());
          }
          purchaseRefsByBatchKey.get(key)!.add(`${pur.purchaseNumber} (${r.receiptNumber})`);
        }
      }
    }
  }

  // Batch.quantity reflects available stock (excluding inTransitQuantity),
  // so compare against WarehouseStock.quantity only.
  const allocatedByBatch = new Map<string, number>();
  const inTransitByBatch = new Map<string, number>();
  for (const row of stockRows) {
    const bid = row.batchId.toString();
    allocatedByBatch.set(
      bid,
      round2((allocatedByBatch.get(bid) || 0) + (row.quantity || 0))
    );
    inTransitByBatch.set(
      bid,
      round2((inTransitByBatch.get(bid) || 0) + (row.inTransitQuantity || 0))
    );
  }

  const batchSumByProduct = new Map<string, number>();
  for (const b of batches) {
    const pid = b.productId.toString();
    batchSumByProduct.set(
      pid,
      round2((batchSumByProduct.get(pid) || 0) + (b.quantity || 0))
    );
  }

  const productMap = new Map(products.map((p) => [p._id.toString(), p]));
  const unallocatedBatches: MigrationPreviewItem[] = [];

  for (const b of batches) {
    if ((b.quantity || 0) <= 0) continue;
    const prod = productMap.get(b.productId.toString());
    if (!prod) continue;
    const allocated = allocatedByBatch.get(b._id.toString()) || 0;
    const inTransit = inTransitByBatch.get(b._id.toString()) || 0;
    const unallocated = round2((b.quantity || 0) - allocated);
    if (unallocated > 0) {
      const refKey = `${prod._id.toString()}:${String(b.batchNumber || "").toUpperCase().trim()}`;
      const refs = Array.from(purchaseRefsByBatchKey.get(refKey) || []);
      unallocatedBatches.push({
        productId: prod._id.toString(),
        productName: prod.name,
        sku: prod.sku,
        primaryUnit: prod.primaryUnit,
        productCurrentStock: round2(prod.currentStock || 0),
        batchId: b._id.toString(),
        batchNumber: b.batchNumber,
        batchQuantity: b.quantity,
        allocatedQuantity: allocated,
        inTransitQuantity: inTransit,
        unallocatedQuantity: unallocated,
        allocationStatus: allocated > 0 ? "PARTIAL" : "UNALLOCATED",
        purchaseReferences: refs,
      });
    }
  }

  const productBatchDiscrepancies: ProductBatchDiscrepancy[] = [];
  for (const prod of products) {
    const pid = prod._id.toString();
    const productCurrentStock = round2(prod.currentStock || 0);
    const totalBatchQuantity = round2(batchSumByProduct.get(pid) || 0);
    const difference = round2(productCurrentStock - totalBatchQuantity);
    if (Math.abs(difference) > 0.009) {
      productBatchDiscrepancies.push({
        productId: pid,
        productName: prod.name,
        sku: prod.sku,
        productCurrentStock,
        totalBatchQuantity,
        difference,
      });
    }
  }

  return {
    hasRetailLocation: Boolean(retailLocation),
    retailLocation: retailLocation
      ? { ...retailLocation, id: retailLocation._id.toString(), _id: retailLocation._id.toString() }
      : null,
    warehouseCount: warehouses.length,
    warehouses: warehouses.map((w) => ({
      ...w,
      id: w._id.toString(),
      _id: w._id.toString(),
    })),
    totalActiveProductsWithStock: products.filter((p) => (p.currentStock || 0) > 0).length,
    unallocatedBatchCount: unallocatedBatches.length,
    unallocatedBatches,
    productBatchDiscrepancyCount: productBatchDiscrepancies.length,
    productBatchDiscrepancies,
    requiresSetup: !retailLocation || warehouses.length === 0,
    requiresAllocationDecision: unallocatedBatches.length > 0 || productBatchDiscrepancies.length > 0,
  };
}

/**
 * Explicitly creates the configured RETAIL location and initial WAREHOUSE locations.
 * Must only be triggered intentionally by an authorized OWNER.
 */
export async function initializeWarehouseLocations(
  input: {
    retailLocation: { name: string; code: string; address?: string; contactPerson?: string; contactNumber?: string };
    warehouses: Array<{ name: string; code: string; address?: string; contactPerson?: string; contactNumber?: string }>;
  },
  actor: ActorContext
) {
  await connectDB();

  if (!input.warehouses || input.warehouses.length === 0) {
    throw new Error("At least one warehouse location is required when initializing the warehouse network.");
  }

  const session = await mongoose.startSession();
  try {
    let createdDocs: any[] = [];
    await session.withTransaction(async () => {
      const existingRetail = await StockLocation.findOne({ type: "RETAIL" }).session(session);
      if (existingRetail) {
        throw new Error(`Retail location '${existingRetail.name}' is already configured.`);
      }

      createdDocs = await StockLocation.insertMany(
        [
          {
            name: input.retailLocation.name.trim(),
            code: input.retailLocation.code.trim().toUpperCase(),
            type: "RETAIL",
            address: input.retailLocation.address?.trim(),
            contactPerson: input.retailLocation.contactPerson?.trim(),
            contactNumber: input.retailLocation.contactNumber?.trim(),
            status: "ACTIVE",
          },
          ...input.warehouses.map((w) => ({
            name: w.name.trim(),
            code: w.code.trim().toUpperCase(),
            type: "WAREHOUSE" as const,
            address: w.address?.trim(),
            contactPerson: w.contactPerson?.trim(),
            contactNumber: w.contactNumber?.trim(),
            status: "ACTIVE" as const,
          })),
        ],
        { session }
      );

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "STOCK_LOCATION_CREATED" as any,
        details: {
          initializedCount: createdDocs.length,
          codes: createdDocs.map((c) => c.code),
        },
        ipAddress: actor.ip,
        session,
      });
    });

    return createdDocs.map((c) => c.toJSON());
  } finally {
    await session.endSession();
  }
}

/**
 * Safely allocates existing unallocated Batch quantities to owner-selected StockLocations
 * inside a single MongoDB transaction without creating or losing any stock.
 */
export async function executeStockAllocationMigration(
  allocations: Array<{
    batchId: string;
    targetLocationId: string;
    quantity: number;
  }>,
  actor: ActorContext,
  idempotencyKey?: string
) {
  await connectDB();
  if (!allocations || allocations.length === 0) {
    throw new Error("At least one stock allocation mapping is required.");
  }

  for (const alloc of allocations) {
    if (!Number.isFinite(alloc.quantity) || round2(alloc.quantity) <= 0) {
      throw new Error("All allocation quantities must be finite positive numbers greater than 0.");
    }
  }

  const session = await mongoose.startSession();
  try {
    let result = { migratedLines: 0, idempotentReplay: false };
    await session.withTransaction(async () => {
      if (idempotencyKey) {
        const priorMigration = await AuditLog.findOne({
          action: "WAREHOUSE_STOCK_MIGRATED",
          "details.idempotencyKey": idempotencyKey,
        }).session(session);
        if (priorMigration) {
          result = {
            migratedLines: Number(priorMigration.details?.allocatedLines || 0),
            idempotentReplay: true,
          };
          return;
        }
      }

      for (const alloc of allocations) {
        const qty = round2(alloc.quantity);

        const batch = await Batch.findById(alloc.batchId).session(session);
        const location = await StockLocation.findById(alloc.targetLocationId).session(session);

        if (!batch) throw new Error(`Batch '${alloc.batchId}' not found.`);
        if (!location || location.status !== "ACTIVE") {
          throw new Error(`Target location '${alloc.targetLocationId}' is missing or inactive.`);
        }

        const product = await Product.findById(batch.productId).session(session);
        if (!product) throw new Error(`Product for batch '${batch.batchNumber}' not found.`);

        const existingRows = await WarehouseStock.find({ batchId: batch._id }).session(session);
        const alreadyAllocated = existingRows.reduce(
          (sum, r) => round2(sum + (r.quantity || 0)),
          0
        );
        const remainingUnallocated = round2((batch.quantity || 0) - alreadyAllocated);

        if (qty > remainingUnallocated) {
          throw new Error(
            `Cannot allocate ${qty} for batch '${batch.batchNumber}': only ${remainingUnallocated} unallocated.`
          );
        }

        await WarehouseStock.findOneAndUpdate(
          { locationId: location._id, batchId: batch._id },
          {
            $setOnInsert: {
              locationId: location._id,
              productId: product._id,
              batchId: batch._id,
              unit: product.primaryUnit,
              inTransitQuantity: 0,
            },
            $inc: { quantity: qty },
          },
          { upsert: true, new: true, runValidators: true, session }
        );
      }

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "WAREHOUSE_STOCK_MIGRATED" as any,
        details: {
          allocatedLines: allocations.length,
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
        ipAddress: actor.ip,
        session,
      });

      result = { migratedLines: allocations.length, idempotentReplay: false };
    });

    return result;
  } finally {
    await session.endSession();
  }
}

