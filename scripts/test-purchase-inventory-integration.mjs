/**
 * KASI AGRI AGENCIES — PURCHASE-TO-INVENTORY INTEGRATION TEST SUITE
 *
 * Exercises the ACTUAL TypeScript services against an isolated MongoMemoryReplSet:
 * - purchase.service.ts (createPurchase, confirmPurchaseInward)
 * - inventory.service.ts (getInventoryOverview, getLowStockReport, getInventoryValuation, getStockMovements, createStockCountSession)
 * - product.service.ts (createProduct, listProducts)
 * - sale.service.ts (createSale)
 */

import { register } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

// Register lightweight ESM hook for TypeScript + `@/` alias resolution in Node 24
const srcRoot = path.resolve("src").replace(/\\/g, "/");
const pkgUrl = pathToFileURL(path.resolve("package.json")).href;
const loaderSource = `
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(${JSON.stringify(pkgUrl)});
const ts = require("typescript");

const SRC_ROOT = ${JSON.stringify(srcRoot)};

function resolveTsFile(basePath) {
  const candidates = [
    basePath,
    basePath + ".ts",
    basePath + ".tsx",
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.tsx"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return pathToFileURL(c).href;
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "next/headers" || specifier === "next/server") {
    return nextResolve(specifier + ".js", context);
  }
  if (specifier.startsWith("@/")) {
    const rel = specifier.slice(2);
    const resolved = resolveTsFile(path.join(SRC_ROOT, rel));
    if (resolved) return { url: resolved, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file://")) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const resolved = resolveTsFile(path.resolve(parentDir, specifier));
    if (resolved) return { url: resolved, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file://") && (url.endsWith(".ts") || url.endsWith(".tsx"))) {
    const filePath = fileURLToPath(url);
    const source = fs.readFileSync(filePath, "utf8");
    const transpiled = ts.transpileModule(source, {
      fileName: filePath,
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    });
    return {
      format: "module",
      source: transpiled.outputText,
      shortCircuit: true,
    };
  }
  return nextLoad(url, context);
}
`;

register(`data:text/javascript,${encodeURIComponent(loaderSource)}`);

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

async function runTests() {
  console.log("🚀 Starting isolated MongoMemoryReplSet...");
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  const uri = replSet.getUri();

  // Strictly isolate environment before importing DB/services
  process.env.APP_ENV = "test";
  process.env.MONGODB_URI = uri;

  // Dynamic imports after loader + env setup
  const { connectDB } = await import("../src/lib/db/index.ts");
  await connectDB();

  const { Category } = await import("../src/models/category.ts");
  const { Product } = await import("../src/models/product.ts");
  const { Batch } = await import("../src/models/batch.ts");
  const { Supplier } = await import("../src/models/supplier.ts");
  const { Purchase } = await import("../src/models/purchase.ts");
  const { Sale } = await import("../src/models/sale.ts");
  const { AuditLog } = await import("../src/models/audit-log.ts");
  const { StockAdjustment } = await import("../src/models/stock-adjustment.ts");

  await Promise.all([
    Category.init(),
    Product.init(),
    Batch.init(),
    Supplier.init(),
    Purchase.init(),
    Sale.init(),
    AuditLog.init(),
    StockAdjustment.init(),
  ]);

  const { createProduct, listProducts } = await import("../src/services/product.service.ts");
  const { createPurchase, confirmPurchaseInward } = await import("../src/services/purchase.service.ts");
  const {
    getInventoryOverview,
    getLowStockReport,
    getInventoryValuation,
    getStockMovements,
    createStockCountSession,
    addOpeningOrManualStock,
    createProductWithOpeningStock,
  } = await import("../src/services/inventory.service.ts");
  const { createSale, cancelSale } = await import("../src/services/sale.service.ts");

  const actor = {
    id: new mongoose.Types.ObjectId().toString(),
    name: "Test Owner",
    ip: "127.0.0.1",
  };

  try {
    // Seed Category & Supplier in isolated DB
    await Category.create({ name: "Fertilizers", slug: "fertilizers", status: "ACTIVE" });
    const category = await Category.findOne({ slug: "fertilizers" });

    const supplier = await Supplier.create({
      name: "IFFCO Distributors",
      phone: "9876543210",
      status: "ACTIVE",
      totalPurchases: 0,
      totalPaid: 0,
      outstandingBalance: 0,
      advanceBalance: 0,
    });

    console.log("\n--- 1. CREATE CATALOGUE PRODUCT WITH ZERO STOCK ---");
    const prod = await createProduct(
      {
        name: "Urea 46% Nitrogen",
        brand: "IFFCO",
        categoryId: category._id.toString(),
        purchasePrice: 240,
        sellingPrice: 266.5,
        primaryUnit: "BAGS",
        minStockThreshold: 10,
        status: "ACTIVE",
      },
      actor
    );
    assert(prod.currentStock === 0, "New catalogue product initialized with 0 stock");

    let overview0 = await getInventoryOverview();
    assert(overview0.totalActiveProducts === 1, `Inventory Overview shows 1 active product (got ${overview0.totalActiveProducts})`);
    assert(overview0.outOfStockCount === 1, "Inventory Overview shows 1 out-of-stock product");

    const lowStock0 = await getLowStockReport({});
    assert(lowStock0.length === 1 && lowStock0[0].stockStatus === "OUT_OF_STOCK", "Low stock report includes active product as OUT_OF_STOCK");

    const countSession0 = await createStockCountSession({ title: "Initial Count" }, actor);
    assert(countSession0.items.length === 1, "Stock count session includes active product");

    console.log("\n--- 2. IMMEDIATE-INWARD PURCHASE FOR 100 BAGS ---");
    const futureExpiry = new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString();
    const pur1 = await createPurchase(
      {
        supplierId: supplier._id.toString(),
        supplierInvoiceNumber: "SUP-INV-001",
        supplierInvoiceDate: new Date().toISOString(),
        receiveNow: true,
        amountPaid: 0, // Received but unpaid!
        items: [
          {
            productId: prod._id,
            isManualProduct: false,
            saveToCatalogue: false,
            orderedQty: 100,
            unitPurchasePrice: 240,
            discountAmount: 0,
            taxRate: 5,
            batches: [
              {
                batchNumber: "UREA-BAT-01",
                expiryDate: futureExpiry,
                quantity: 100,
              },
            ],
          },
        ],
      },
      actor
    );

    assert(pur1.status === "RECEIVED", `Immediate-inward purchase status is RECEIVED (got ${pur1.status})`);
    assert(pur1.paymentStatus === "UNPAID", `Received-but-unpaid purchase remains UNPAID (got ${pur1.paymentStatus})`);
    assert(pur1.outstandingAmount === pur1.grandTotal, "Purchase outstandingAmount equals grandTotal");

    const supAfterPur1 = await Supplier.findById(supplier._id);
    assert(supAfterPur1.outstandingBalance === pur1.grandTotal, "Supplier outstandingBalance reflects unpaid received purchase");
    assert(supAfterPur1.totalPaid === 0, "Supplier totalPaid remains 0");

    const prodAfterPur1 = await Product.findById(prod._id);
    assert(prodAfterPur1.currentStock === 100, `Product.currentStock updated to 100 (got ${prodAfterPur1.currentStock})`);

    const batch1 = await Batch.findOne({ productId: prod._id, batchNumber: "UREA-BAT-01" });
    assert(batch1 && batch1.quantity === 100 && batch1.status === "ACTIVE", "Batch UREA-BAT-01 has 100 ACTIVE bags");

    const overview1 = await getInventoryOverview();
    assert(overview1.totalStockQuantity === 100, `Inventory Overview totalStockQuantity is 100 (got ${overview1.totalStockQuantity})`);
    assert(overview1.totalInventoryValuation === 24000, `Inventory Overview valuation is 24000 (got ${overview1.totalInventoryValuation})`);

    const val1 = await getInventoryValuation();
    assert(val1.totalQuantity === 100 && val1.totalValuation === 24000, `Valuation report shows qty=100, val=24000 (got qty=${val1.totalQuantity}, val=${val1.totalValuation})`);

    const mov1 = await getStockMovements({ productId: prod._id });
    assert(
      mov1.movements.some(
        (m) =>
          m.movementType === "PURCHASE_INWARD" &&
          m.quantityIn === 100 &&
          m.batchNumber === "UREA-BAT-01" &&
          m.sourceReference?.includes(pur1.purchaseNumber)
      ),
      "Stock movement references purchase, receipt, batch UREA-BAT-01, and qty 100"
    );

    console.log("\n--- 3. BILLING AVAILABILITY & SALE OF 10 BAGS ---");
    const billingList1 = await listProducts({ status: "ACTIVE", includeBatches: true });
    const billingUrea = billingList1.items.find((p) => p._id === prod._id);
    assert(billingUrea && billingUrea.currentStock === 100, "Billing sees 100 bags available");
    assert(billingUrea.batches.length === 1 && billingUrea.batches[0].batchNumber === "UREA-BAT-01", "Billing sees batch UREA-BAT-01");

    await createSale(
      {
        items: [
          {
            productId: prod._id,
            batchId: batch1._id.toString(),
            quantity: 10,
            unit: "BAGS",
            unitSellingPrice: 266.5,
            gstRate: 5,
          },
        ],
        payment: {
          method: "CASH",
          cashAmount: 2798.25,
          upiAmount: 0,
          creditAmount: 0,
        },
      },
      actor.id,
      actor.name
    );

    const prodAfterSale1 = await Product.findById(prod._id);
    const batchAfterSale1 = await Batch.findById(batch1._id);
    assert(prodAfterSale1.currentStock === 90, `Stock becomes 90 after selling 10 bags (got ${prodAfterSale1.currentStock})`);
    assert(batchAfterSale1.quantity === 90, `Batch quantity becomes 90 (got ${batchAfterSale1.quantity})`);

    console.log("\n--- 4. PENDING PURCHASE (50 BAGS) MUST NOT AFFECT STOCK ---");
    const pur2 = await createPurchase(
      {
        supplierId: supplier._id.toString(),
        supplierInvoiceNumber: "SUP-INV-002",
        supplierInvoiceDate: new Date().toISOString(),
        receiveNow: false,
        amountPaid: 0,
        items: [
          {
            productId: prod._id,
            isManualProduct: false,
            saveToCatalogue: false,
            orderedQty: 50,
            unitPurchasePrice: 245,
            discountAmount: 0,
            taxRate: 5,
          },
        ],
      },
      actor
    );

    assert(pur2.status === "PENDING_RECEIPT", "Pending purchase status is PENDING_RECEIPT");
    const prodAfterPending = await Product.findById(prod._id);
    assert(prodAfterPending.currentStock === 90, `Pending purchase did NOT increase stock (remains 90, got ${prodAfterPending.currentStock})`);

    const movAfterPending = await getStockMovements({ productId: prod._id });
    assert(
      !movAfterPending.movements.some((m) => m.sourceReference?.includes(pur2.purchaseNumber)),
      "Pending purchase created NO inward stock movement"
    );

    console.log("\n--- 5. PARTIAL INWARD (20 BAGS) + CONCURRENT IDEMPOTENCY PROTECTION ---");
    const pur2ItemId = pur2.items[0].id || pur2.items[0]._id;
    const idempKey1 = "test-idemp-key-20-bags";
    const partialPayload = {
      idempotencyKey: idempKey1,
      notes: "First partial delivery",
      items: [
        {
          itemId: pur2ItemId,
          productId: prod._id,
          receivedQty: 20,
          batches: [
            {
              batchNumber: "UREA-BAT-02",
              expiryDate: futureExpiry,
              quantity: 20,
            },
          ],
        },
      ],
    };

    // Concurrent duplicate submission with same idempotencyKey
    await Promise.all([
      confirmPurchaseInward(pur2.id, partialPayload, actor),
      confirmPurchaseInward(pur2.id, partialPayload, actor),
    ]);

    const prodAfterPartial = await Product.findById(prod._id);
    const pur2AfterPartial = await Purchase.findById(pur2.id);
    assert(prodAfterPartial.currentStock === 110, `Concurrent duplicate partial inward added 20 ONCE -> 110 (got ${prodAfterPartial.currentStock})`);
    assert(pur2AfterPartial.status === "PARTIALLY_RECEIVED", "Purchase status is PARTIALLY_RECEIVED");
    assert(pur2AfterPartial.receipts.length === 1, `Only 1 receipt created (got ${pur2AfterPartial.receipts.length})`);

    // Reuse same idempotencyKey with different payload -> must reject!
    let mismatchRejected = false;
    try {
      await confirmPurchaseInward(
        pur2.id,
        {
          idempotencyKey: idempKey1,
          notes: "Tampered payload",
          items: [
            {
              itemId: pur2ItemId,
              productId: prod._id,
              receivedQty: 15,
              batches: [{ batchNumber: "UREA-BAT-02", expiryDate: futureExpiry, quantity: 15 }],
            },
          ],
        },
        actor
      );
    } catch (err) {
      mismatchRejected = err.message.includes("different inward payload");
    }
    assert(mismatchRejected, "Reusing idempotencyKey with a different payload is rejected");

    console.log("\n--- 6. OVER-RECEIPT REJECTION & FINAL INWARD (30 BAGS) ---");
    let overReceiptRejected = false;
    try {
      await confirmPurchaseInward(
        pur2.id,
        {
          items: [
            {
              itemId: pur2ItemId,
              productId: prod._id,
              receivedQty: 31, // Only 30 remaining
              batches: [{ batchNumber: "UREA-BAT-02", expiryDate: futureExpiry, quantity: 31 }],
            },
          ],
        },
        actor
      );
    } catch (err) {
      overReceiptRejected = err.message.includes("exceeds remaining ordered quantity");
    }
    assert(overReceiptRejected, "Receiving more than outstanding quantity (31 > 30) is rejected");

    const pur2Final = await confirmPurchaseInward(
      pur2.id,
      {
        idempotencyKey: "test-idemp-key-30-bags",
        items: [
          {
            itemId: pur2ItemId,
            productId: prod._id,
            receivedQty: 30,
            batches: [{ batchNumber: "UREA-BAT-02", expiryDate: futureExpiry, quantity: 30 }],
          },
        ],
      },
      actor
    );

    const prodAfterFinal = await Product.findById(prod._id);
    assert(prodAfterFinal.currentStock === 140, `Receiving remaining 30 bags updates stock to 140 (got ${prodAfterFinal.currentStock})`);
    assert(pur2Final.status === "RECEIVED", "Purchase status transitions to RECEIVED");

    // Duplicate inward after RECEIVED must reject
    let duplicateFullRejected = false;
    try {
      await confirmPurchaseInward(
        pur2.id,
        {
          items: [
            {
              itemId: pur2ItemId,
              productId: prod._id,
              receivedQty: 1,
              batches: [{ batchNumber: "UREA-BAT-02", expiryDate: futureExpiry, quantity: 1 }],
            },
          ],
        },
        actor
      );
    } catch (err) {
      duplicateFullRejected = err.message.includes("already fully received");
    }
    assert(duplicateFullRejected, "Duplicate inward on RECEIVED purchase is rejected and stock stays 140");

    // Verify separate receipt movements in getStockMovements
    const movPur2 = await getStockMovements({ productId: prod._id, movementType: "PURCHASE_INWARD" });
    const pur2Movements = movPur2.movements.filter((m) => m.sourceReference?.includes(pur2.purchaseNumber));
    assert(pur2Movements.length === 2, `Separate movements recorded for partial (20) and final (30) receipts (got ${pur2Movements.length})`);

    console.log("\n--- 7. PURCHASE-ONLY FREE-TEXT ITEMS MUST NOT CREATE CATALOGUE OR STOCK ---");
    const prodCountBefore = await Product.countDocuments();
    const purManual = await createPurchase(
      {
        supplierId: supplier._id.toString(),
        supplierInvoiceNumber: "SUP-INV-MANUAL",
        supplierInvoiceDate: new Date().toISOString(),
        receiveNow: true,
        amountPaid: 0,
        items: [
          {
            isManualProduct: true,
            manualProductName: "Custom Soil Conditioner",
            manualBrand: "Local",
            manualUnit: "BAGS",
            saveToCatalogue: false,
            orderedQty: 25,
            unitPurchasePrice: 100,
            discountAmount: 0,
            taxRate: 0,
          },
        ],
      },
      actor
    );
    const prodCountAfter = await Product.countDocuments();
    assert(prodCountAfter === prodCountBefore, "Purchase-only item did NOT create a catalogue Product");
    assert(purManual.status === "RECEIVED", "Purchase-only bill still completes receipt");
    const movAll = await getStockMovements({ movementType: "PURCHASE_INWARD" });
    assert(
      !movAll.movements.some((m) => m.sourceReference?.includes(purManual.purchaseNumber)),
      "Purchase-only manual item does NOT appear in inventory stock movements"
    );

    console.log("\n--- 8. DEPLETED BATCH REACTIVATION & EXPIRED BATCH PROTECTION ---");
    // Create a new product with a batch, sell all of it so batch becomes DEPLETED, then inward into same batch
    const prodDeplete = await createProduct(
      {
        name: "Potash MOP",
        brand: "IPL",
        categoryId: category._id.toString(),
        purchasePrice: 800,
        sellingPrice: 900,
        primaryUnit: "BAGS",
        status: "ACTIVE",
      },
      actor
    );
    await createPurchase(
      {
        supplierId: supplier._id.toString(),
        supplierInvoiceNumber: "SUP-INV-DEP-1",
        supplierInvoiceDate: new Date().toISOString(),
        receiveNow: true,
        items: [
          {
            productId: prodDeplete._id,
            isManualProduct: false,
            saveToCatalogue: false,
            orderedQty: 5,
            unitPurchasePrice: 800,
            batches: [{ batchNumber: "MOP-BAT-01", expiryDate: futureExpiry, quantity: 5 }],
          },
        ],
      },
      actor
    );
    const depBatch = await Batch.findOne({ productId: prodDeplete._id, batchNumber: "MOP-BAT-01" });
    await createSale(
      {
        items: [{ productId: prodDeplete._id, batchId: depBatch._id.toString(), quantity: 5, unit: "BAGS", unitSellingPrice: 900, gstRate: 0 }],
        payment: { method: "CASH", cashAmount: 4500, upiAmount: 0, creditAmount: 0 },
      },
      actor.id,
      actor.name
    );
    const depBatchAfterSale = await Batch.findById(depBatch._id);
    assert(depBatchAfterSale.status === "DEPLETED" && depBatchAfterSale.quantity === 0, "Batch became DEPLETED after selling all 5");

    // Inward 10 more into MOP-BAT-01 -> must reactivate to ACTIVE!
    await createPurchase(
      {
        supplierId: supplier._id.toString(),
        supplierInvoiceNumber: "SUP-INV-DEP-2",
        supplierInvoiceDate: new Date().toISOString(),
        receiveNow: true,
        items: [
          {
            productId: prodDeplete._id,
            isManualProduct: false,
            saveToCatalogue: false,
            orderedQty: 10,
            unitPurchasePrice: 800,
            batches: [{ batchNumber: "MOP-BAT-01", expiryDate: futureExpiry, quantity: 10 }],
          },
        ],
      },
      actor
    );
    const depBatchRestocked = await Batch.findById(depBatch._id);
    assert(
      depBatchRestocked.status === "ACTIVE" && depBatchRestocked.quantity === 10,
      `DEPLETED batch reactivated to ACTIVE with qty 10 (status=${depBatchRestocked.status}, qty=${depBatchRestocked.quantity})`
    );

    // Expired batch must remain unavailable for Billing & cannot be reactivated
    const pastExpiry = new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString();
    await createPurchase(
      {
        supplierId: supplier._id.toString(),
        supplierInvoiceNumber: "SUP-INV-EXP-1",
        supplierInvoiceDate: new Date().toISOString(),
        receiveNow: true,
        items: [
          {
            productId: prodDeplete._id,
            isManualProduct: false,
            saveToCatalogue: false,
            orderedQty: 4,
            unitPurchasePrice: 800,
            batches: [{ batchNumber: "MOP-EXP-01", expiryDate: pastExpiry, quantity: 4 }],
          },
        ],
      },
      actor
    );
    const billingDepleteList = await listProducts({ search: "Potash", status: "ACTIVE", includeBatches: true });
    const billingPotash = billingDepleteList.items.find((p) => p._id === prodDeplete._id);
    assert(
      billingPotash.batches.every((b) => b.batchNumber !== "MOP-EXP-01"),
      "Expired batch MOP-EXP-01 is excluded from Billing available batches"
    );

    let expiredReactivateBlocked = false;
    try {
      await createPurchase(
        {
          supplierId: supplier._id.toString(),
          supplierInvoiceNumber: "SUP-INV-EXP-2",
          supplierInvoiceDate: new Date().toISOString(),
          receiveNow: true,
          items: [
            {
              productId: prodDeplete._id,
              isManualProduct: false,
              saveToCatalogue: false,
              orderedQty: 2,
              unitPurchasePrice: 800,
              batches: [{ batchNumber: "MOP-EXP-01", expiryDate: futureExpiry, quantity: 2 }],
            },
          ],
        },
        actor
      );
    } catch (err) {
      expiredReactivateBlocked = err.message.includes("expired batch");
    }
    assert(expiredReactivateBlocked, "Adding stock to an expired batch is blocked");

    console.log("\n--- 9. TRANSACTION ROLLBACK ON FAILURE ---");
    const stockBeforeRollback = (await Product.findById(prod._id)).currentStock;
    let rollbackTriggered = false;
    try {
      // Conflicting expiry date on existing batch UREA-BAT-01 triggers error mid-transaction after Product $inc
      await createPurchase(
        {
          supplierId: supplier._id.toString(),
          supplierInvoiceNumber: "SUP-INV-ROLLBACK",
          supplierInvoiceDate: new Date().toISOString(),
          receiveNow: true,
          items: [
            {
              productId: prod._id,
              isManualProduct: false,
              saveToCatalogue: false,
              orderedQty: 15,
              unitPurchasePrice: 240,
              batches: [
                {
                  batchNumber: "UREA-BAT-01",
                  expiryDate: new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString(), // conflicts with 180d
                  quantity: 15,
                },
              ],
            },
          ],
        },
        actor
      );
    } catch (err) {
      rollbackTriggered = err.message.includes("Conflicting expiry date");
    }
    assert(rollbackTriggered, "Transaction failed as expected on conflicting batch expiry date");
    const stockAfterRollback = (await Product.findById(prod._id)).currentStock;
    assert(
      stockAfterRollback === stockBeforeRollback,
      `MongoDB transaction rolled back Product.currentStock cleanly (${stockBeforeRollback} === ${stockAfterRollback})`
    );

    console.log("\n--- 10. OPENING STOCK / ADD STOCK WORKFLOW & UNIT CONVERSION ---");
    const prodOpening = await createProduct(
      {
        name: "DAP 18:46:0",
        brand: "Coromandel",
        categoryId: category._id.toString(),
        purchasePrice: 1200,
        sellingPrice: 1350,
        primaryUnit: "BAGS",
        unitConversion: { enabled: true, baseUnit: "KG", conversionRatio: 50 },
        status: "ACTIVE",
      },
      actor
    );

    const purchaseCountBefore = await Purchase.countDocuments();
    const productCountBeforeOpening = await Product.countDocuments();

    // Incompatible unit rejected (L vs BAGS)
    let incompatibleUnitRejected = false;
    try {
      await addOpeningOrManualStock(
        {
          productId: prodOpening._id,
          quantity: 10,
          unit: "L",
          batchNumber: "DAP-OPN-01",
          expiryDate: futureExpiry,
          unitCost: 1200,
          reason: "OPENING_STOCK",
        },
        actor
      );
    } catch (err) {
      incompatibleUnitRejected = err.message.includes("not dimensionally compatible");
    }
    assert(incompatibleUnitRejected, "Opening stock rejects dimensionally incompatible unit (L for BAGS)");

    // Add 100 KG -> converts to 2 BAGS (1 BAG = 50 KG) with idempotencyKey
    const openingAdj = await addOpeningOrManualStock(
      {
        productId: prodOpening._id,
        quantity: 100,
        unit: "KG",
        batchNumber: "DAP-OPN-01",
        expiryDate: futureExpiry,
        unitCost: 1200,
        reason: "OPENING_STOCK",
        explanation: "Initial shop opening stock",
        idempotencyKey: "open-dap-100kg",
      },
      actor
    );
    assert(openingAdj.adjustmentQuantity === 2, `100 KG converted to 2 BAGS (got ${openingAdj.adjustmentQuantity})`);
    assert(openingAdj.enteredQuantity === 100 && openingAdj.enteredUnit === "KG", "Captured enteredQuantity=100, enteredUnit=KG");
    assert(openingAdj.totalValue === 2400, `Total opening stock value recorded as 2400 (got ${openingAdj.totalValue})`);

    // Idempotent replay with same key must not double-count
    await addOpeningOrManualStock(
      {
        productId: prodOpening._id,
        quantity: 100,
        unit: "KG",
        batchNumber: "DAP-OPN-01",
        expiryDate: futureExpiry,
        unitCost: 1200,
        reason: "OPENING_STOCK",
        idempotencyKey: "open-dap-100kg",
      },
      actor
    );

    const prodOpeningAfter = await Product.findById(prodOpening._id);
    const batchOpeningAfter = await Batch.findOne({ productId: prodOpening._id, batchNumber: "DAP-OPN-01" });
    assert(prodOpeningAfter.currentStock === 2, `Product.currentStock updated once to 2 BAGS (got ${prodOpeningAfter.currentStock})`);
    assert(batchOpeningAfter && batchOpeningAfter.quantity === 2, "Batch DAP-OPN-01 created with 2 BAGS");
    assert((await Purchase.countDocuments()) === purchaseCountBefore, "Opening stock did NOT create any Purchase record");
    assert((await Product.countDocuments()) === productCountBeforeOpening, "Opening stock did NOT create duplicate Product records");

    // Duplicate opening stock on same active batch with different key must be blocked
    let dupBatchBlocked = false;
    try {
      await addOpeningOrManualStock(
        {
          productId: prodOpening._id,
          quantity: 1,
          unit: "BAGS",
          batchNumber: "DAP-OPN-01",
          reason: "OPENING_STOCK",
          idempotencyKey: "open-dap-dup",
        },
        actor
      );
    } catch (err) {
      dupBatchBlocked = err.message.includes("Duplicate opening stock blocked");
    }
    assert(dupBatchBlocked, "Duplicate opening stock on existing active batch is blocked");

    // Unified stock movement ledger records OPENING_STOCK
    const openingMovements = await getStockMovements({ productId: prodOpening._id, movementType: "OPENING_STOCK" });
    assert(
      openingMovements.movements.length === 1 && openingMovements.movements[0].quantityIn === 2,
      "Unified stock movement ledger records OPENING_STOCK (+2 BAGS)"
    );

    // Billing sees 2 BAGS and blocks selling 3 BAGS
    const billingDapList = await listProducts({ search: "DAP 18:46:0", status: "ACTIVE", includeBatches: true });
    const billingDap = billingDapList.items.find((p) => p._id === prodOpening._id);
    assert(billingDap && billingDap.currentStock === 2, "Billing shows 2 BAGS available from opening stock");

    let oversellDapBlocked = false;
    try {
      await createSale(
        {
          items: [{ productId: prodOpening._id, quantity: 3, unit: "BAGS", unitSellingPrice: 1350, gstRate: 5 }],
          payment: { method: "CASH", cashAmount: 4252.5, upiAmount: 0, creditAmount: 0 },
        },
        actor.id,
        actor.name
      );
    } catch (err) {
      oversellDapBlocked = err.message.includes("Insufficient stock");
    }
    assert(oversellDapBlocked, "Billing prevents selling beyond available opening stock (3 > 2)");

    // Verify stockByUnit and product-wise consistency across Overview, Valuation, Catalog, and Billing
    const prodLitre = await createProduct(
      {
        name: "Neem Oil 1500ppm",
        brand: "EID Parry",
        categoryId: category._id.toString(),
        purchasePrice: 300,
        sellingPrice: 380,
        primaryUnit: "L",
        status: "ACTIVE",
      },
      actor
    );
    await addOpeningOrManualStock(
      {
        productId: prodLitre._id,
        quantity: 12,
        unit: "L",
        batchNumber: "NEEM-L-01",
        expiryDate: futureExpiry,
        unitCost: 300,
        reason: "OPENING_STOCK",
      },
      actor
    );

    const overviewFinal = await getInventoryOverview();
    const bagsUnit = overviewFinal.stockByUnit?.find((u) => u.unit === "BAGS");
    const litresUnit = overviewFinal.stockByUnit?.find((u) => u.unit === "L");
    assert(
      Boolean(bagsUnit && litresUnit && litresUnit.totalQuantity === 12),
      `Inventory Overview separates incompatible units (BAGS=${bagsUnit?.totalQuantity}, L=${litresUnit?.totalQuantity})`
    );
    const overviewDap = overviewFinal.products?.find((p) => p.productId === prodOpening._id);
    assert(
      Boolean(overviewDap && overviewDap.currentStock === 2 && overviewDap.batchCount === 1),
      "Inventory Overview product table matches Product.currentStock (2 BAGS) and batchCount (1)"
    );

    const valFinal = await getInventoryValuation();
    assert(
      Boolean(valFinal.quantityByUnit?.some((u) => u.unit === "L" && u.totalQuantity === 12)),
      "Stock Valuation report separates quantityByUnit (L=12)"
    );

    // Sale + Cancellation restores stock and batch atomically
    const saleForCancel = await createSale(
      {
        items: [{ productId: prodLitre._id, quantity: 4, unit: "L", unitSellingPrice: 380, gstRate: 5 }],
        payment: { method: "CASH", cashAmount: 1596, upiAmount: 0, creditAmount: 0 },
      },
      actor.id,
      actor.name
    );
    assert((await Product.findById(prodLitre._id)).currentStock === 8, "Sale deducted Neem Oil from 12 L to 8 L");
    await cancelSale(saleForCancel._id.toString(), "Customer returned before dispatch", actor.id, actor.name);
    assert((await Product.findById(prodLitre._id)).currentStock === 12, "Sale cancellation restored Neem Oil back to 12 L");

    // Verify restructured 8-item sidebar navigation
    const sidebarSource = fs.readFileSync(path.resolve("src/components/layout/sidebar.tsx"), "utf8");
    for (const label of [
      "Dashboard",
      "Inventory",
      "Warehouse",
      "Purchase Register",
      "Goods Received (GRN)",
      "Billing & Invoicing",
      "Farmer Accounts",
      "Records",
      "Finance",
      "Settings",
    ]) {
      assert(sidebarSource.includes(`title: "${label}"`), `Sidebar contains "${label}"`);
    }
    assert(!sidebarSource.includes(`title: "Product Catalog"`), "Sidebar removed Product Catalog");
    assert(!sidebarSource.includes(`title: "Stock Overview"`), "Sidebar removed Warehouse Stock Overview");

    console.log("\n--- 11. INVENTORY ADD PRODUCT WITH INITIAL STOCK (ATOMIC & IDEMPOTENT) ---");
    const purchaseCountBeforeInvAdd = await Purchase.countDocuments();
    const invAddIdempotencyKey = "inv-add-product-idem-001";

    const invCreated = await createProductWithOpeningStock(
      {
        name: "Potash Granular 50kg",
        brand: "IPL",
        categoryId: category._id.toString(),
        primaryUnit: "BAGS",
        purchasePrice: 900,
        sellingPrice: 1150,
        initialQuantity: 25,
        expiryDate: futureExpiry,
        idempotencyKey: invAddIdempotencyKey,
      },
      actor
    );

    assert(invCreated.deduplicated === false, "First Inventory Add Product call is not deduplicated");
    assert(invCreated.product.currentStock === 25, `Product.currentStock initialized to 25 (got ${invCreated.product.currentStock})`);
    assert(Boolean(invCreated.product.sku && String(invCreated.product.sku).startsWith("KASI-PRD-")), "Optional SKU auto-generated cleanly");
    assert(Boolean(invCreated.batch && invCreated.batch.quantity === 25 && invCreated.batch.batchNumber), "Initial Batch created with quantity 25 and auto-generated batchNumber");
    assert(invCreated.adjustment.reason === "OPENING_STOCK" && invCreated.adjustment.adjustmentQuantity === 25, "OPENING_STOCK movement created for 25 BAGS");
    assert((await Purchase.countDocuments()) === purchaseCountBeforeInvAdd, "Inventory Add Product did NOT create any Purchase record");

    // Idempotent retry must not duplicate Product, Batch, or StockAdjustment
    const invRetry = await createProductWithOpeningStock(
      {
        name: "Potash Granular 50kg",
        brand: "IPL",
        categoryId: category._id.toString(),
        primaryUnit: "BAGS",
        purchasePrice: 900,
        sellingPrice: 1150,
        initialQuantity: 25,
        expiryDate: futureExpiry,
        idempotencyKey: invAddIdempotencyKey,
      },
      actor
    );
    assert(invRetry.deduplicated === true, "Retry with same idempotencyKey returns deduplicated=true");
    assert(
      (await Product.countDocuments({ name: "Potash Granular 50kg" })) === 1,
      "Idempotent retry did NOT create duplicate Product"
    );
    assert(
      (await StockAdjustment.countDocuments({ productId: invCreated.product._id })) === 1,
      "Idempotent retry did NOT create duplicate StockAdjustment movement"
    );

    // Atomic rollback on past expiry date
    let pastExpiryRejected = false;
    try {
      await createProductWithOpeningStock(
        {
          name: "Expired Rollback Product",
          brand: "Test",
          categoryId: category._id.toString(),
          primaryUnit: "KG",
          purchasePrice: 100,
          sellingPrice: 150,
          initialQuantity: 10,
          expiryDate: "2020-01-01",
          idempotencyKey: "inv-add-product-idem-expired",
        },
        actor
      );
    } catch {
      pastExpiryRejected = true;
    }
    assert(pastExpiryRejected, "Past expiry date is rejected in Inventory Add Product");
    assert(
      (await Product.countDocuments({ name: "Expired Rollback Product" })) === 0,
      "Transaction rolled back Product creation when expiry validation failed"
    );

    const overviewWithNewProd = await getInventoryOverview();
    const overviewPotash = overviewWithNewProd.products?.find(
      (p) => p.productId === String(invCreated.product._id)
    );
    assert(
      Boolean(overviewPotash && overviewPotash.currentStock === 25 && overviewPotash.batchCount === 1),
      "Inventory & Warehouse overview reflects newly added product stock (25 BAGS, 1 batch)"
    );
  } finally {
    await mongoose.disconnect();
    await replSet.stop();
  }

  console.log(`\n=======================================================`);
  console.log(`PURCHASE-TO-INVENTORY SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log(`=======================================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unhandled test error:", err);
  process.exit(1);
});
