import mongoose from "mongoose";
import { getNextFormattedNumber, getYearMonthPrefix } from "@/lib/counter";
import { areUnitsCompatible, toPrimaryUnits } from "@/lib/units";
import { getStartOfToday, isBatchExpired } from "@/lib/expiry";
import { Sale, ISaleDocument } from "@/models/sale";
import { Product } from "@/models/product";
import { Batch } from "@/models/batch";
import { Customer } from "@/models/customer";
import { CustomerPayment } from "@/models/customer-payment";
import { AuditLog } from "@/models/audit-log";
import { WarehouseStock } from "@/models/warehouse-stock";
import { EquipmentRental } from "@/models/equipment-rental";
import {
  adjustLocationStock,
  getRetailLocation,
} from "@/services/warehouse-stock.service";
import { ISaleCreateInput, ISalesFilterParams, ISalesDashboardKPIs } from "@/types/sale";

/**
 * High-precision two-decimal rounding (half-up)
 */
export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Generates sequential collision-proof invoice number (INV-YYYYMM-XXXX)
 */
export async function generateInvoiceNumber(): Promise<string> {
  const prefix = getYearMonthPrefix("INV");
  return getNextFormattedNumber({
    prefix,
    findMaxExistingSeq: async () => {
      const lastSale = await Sale.findOne(
        { invoiceNumber: { $regex: `^${prefix}` } },
        { invoiceNumber: 1 }
      )
        .sort({ invoiceNumber: -1 })
        .lean();
      if (!lastSale?.invoiceNumber) return 0;
      const parts = lastSale.invoiceNumber.split("-");
      const lastSeq = parseInt(parts[parts.length - 1], 10);
      return isNaN(lastSeq) ? 0 : lastSeq;
    },
  });
}

/**
 * Create a new sale with atomic stock deduction, customer credit accounting, and split payment
 */
export async function createSale(
  input: ISaleCreateInput,
  userId: string,
  userName?: string,
  externalSession?: mongoose.ClientSession
): Promise<ISaleDocument> {
  const session = externalSession || (await mongoose.startSession());
  if (!externalSession) {
    session.startTransaction();
  }

  try {
    if (!input.items || input.items.length === 0) {
      throw new Error("Sale must contain at least one product item");
    }

    // 0. If linked to an Equipment Rental, validate rental eligibility & prevent duplicate invoices
    let linkedRental: any = null;
    if (input.rentalId && input.rentalId.trim()) {
      if (!mongoose.Types.ObjectId.isValid(input.rentalId)) {
        throw new Error("Invalid equipment rental ID");
      }
      linkedRental = await EquipmentRental.findById(input.rentalId).session(session);
      if (!linkedRental) {
        throw new Error("Linked equipment rental record not found");
      }
      if (linkedRental.status !== "RETURNED") {
        throw new Error(
          `Rental '${linkedRental.rentalNumber}' must be returned before generating an invoice`
        );
      }
      if (linkedRental.invoiceId) {
        const existingInv = await Sale.findById(linkedRental.invoiceId)
          .select("invoiceNumber status")
          .session(session)
          .lean();
        if (existingInv && existingInv.status !== "CANCELLED") {
          throw new Error(
            `Invoice '${existingInv.invoiceNumber}' has already been generated for rental '${linkedRental.rentalNumber}'`
          );
        }
      }
    }

    // 1. Resolve Customer if provided or if credit is extended
    let resolvedCustomer: any = null;
    let customerSnapshot: any = undefined;

    if (input.customerId && mongoose.Types.ObjectId.isValid(input.customerId)) {
      resolvedCustomer = await Customer.findById(input.customerId).session(session);
      if (!resolvedCustomer) {
        throw new Error("Selected customer not found");
      }
    } else if (input.customerPhone && input.customerPhone.trim()) {
      const cleanPhone = input.customerPhone.trim().replace(/[\s-]/g, "");
      resolvedCustomer = await Customer.findOne({ phone: cleanPhone }).session(session);
      if (!resolvedCustomer && input.customerName && input.customerName.trim()) {
        const [newCust] = await Customer.create(
          [
            {
              name: input.customerName.trim(),
              phone: cleanPhone,
              village: input.customerVillage?.trim() || undefined,
              outstandingCredit: 0,
              totalPurchases: 0,
              totalPaid: 0,
              status: "ACTIVE",
            },
          ],
          { session }
        );
        resolvedCustomer = newCust;
      }
    }

    if (resolvedCustomer) {
      customerSnapshot = {
        name: resolvedCustomer.name,
        phone: resolvedCustomer.phone,
        village: resolvedCustomer.village,
        address: resolvedCustomer.address,
        gstin: resolvedCustomer.gstin,
      };
    } else if (input.customerName && input.customerName.trim()) {
      customerSnapshot = {
        name: input.customerName.trim(),
        phone: input.customerPhone?.trim() || undefined,
        village: input.customerVillage?.trim() || undefined,
      };
    } else {
      customerSnapshot = {
        name: "Walk-in Customer",
      };
    }

    // 2. Validate line items, prices, batches, and deduct stock
    const calculatedItems: any[] = [];

    for (const itemInput of input.items) {
      const isRentalLine =
        itemInput.itemType === "RENTAL_SERVICE" || input.invoiceType === "EQUIPMENT_RENTAL";

      if (isRentalLine) {
        const requestedQty = round2(itemInput.quantity);
        if (requestedQty <= 0) {
          throw new Error("Rental duration must be greater than zero");
        }
        const unitSellingPrice = round2(itemInput.unitSellingPrice);
        const lineSubtotal = round2(requestedQty * unitSellingPrice);

        let discountAmount = 0;
        const discountType = itemInput.discountType || "FIXED";
        const discountVal = round2(itemInput.discountValue || 0);
        if (discountType === "PERCENT") {
          discountAmount = round2((lineSubtotal * discountVal) / 100);
        } else {
          discountAmount = discountVal;
        }
        discountAmount = Math.min(discountAmount, lineSubtotal);

        const taxableAmount = round2(lineSubtotal - discountAmount);
        const gstRate = round2(itemInput.gstRate || 0);
        const gstAmount = round2((taxableAmount * gstRate) / 100);
        const lineTotal = round2(taxableAmount + gstAmount);

        calculatedItems.push({
          itemType: "RENTAL_SERVICE",
          productSnapshot: {
            name: itemInput.name?.trim() || "Equipment Rental",
            sku: itemInput.sku?.trim() || linkedRental?.rentalNumber || "RENTAL",
            brand: "Equipment Rental",
            primaryUnit: (itemInput.unit || "DAYS").toUpperCase().trim(),
          },
          rentalDetails: itemInput.rentalDetails
            ? {
                equipmentId:
                  itemInput.rentalDetails.equipmentId &&
                  mongoose.Types.ObjectId.isValid(itemInput.rentalDetails.equipmentId)
                    ? new mongoose.Types.ObjectId(itemInput.rentalDetails.equipmentId)
                    : undefined,
                rentalDays: itemInput.rentalDetails.rentalDays,
                dailyRate: round2(itemInput.rentalDetails.dailyRate),
                returnDate: itemInput.rentalDetails.returnDate
                  ? new Date(itemInput.rentalDetails.returnDate)
                  : undefined,
                returnCondition: itemInput.rentalDetails.returnCondition,
              }
            : undefined,
          quantity: requestedQty,
          unit: (itemInput.unit || "DAYS").toUpperCase().trim(),
          unitSellingPrice,
          discountType,
          discountValue: discountVal,
          discountAmount,
          gstRate,
          taxableAmount,
          gstAmount,
          total: lineTotal,
        });
        continue;
      }

      if (!itemInput.productId || !mongoose.Types.ObjectId.isValid(itemInput.productId)) {
        throw new Error(`Invalid product ID: ${itemInput.productId}`);
      }

      const product = await Product.findById(itemInput.productId).session(session);
      if (!product) {
        throw new Error(`Product not found: ${itemInput.productId}`);
      }

      if (product.status !== "ACTIVE") {
        throw new Error(`Product '${product.name}' is not active`);
      }

      const requestedQty = round2(itemInput.quantity);
      if (requestedQty <= 0) {
        throw new Error(`Quantity for '${product.name}' must be greater than zero`);
      }

      const saleUnit = (itemInput.unit || product.primaryUnit).toUpperCase().trim() as any;
      const primaryUnit = product.primaryUnit;
      let deductPrimaryQty = requestedQty;

      if (saleUnit !== primaryUnit) {
        if (
          product.unitConversion?.enabled &&
          product.unitConversion.baseUnit?.toUpperCase() === saleUnit &&
          (product.unitConversion.conversionRatio || 0) > 0 &&
          areUnitsCompatible(primaryUnit, saleUnit)
        ) {
          deductPrimaryQty = round2(
            toPrimaryUnits(requestedQty, product.unitConversion.conversionRatio!)
          );
        } else {
          throw new Error(
            `Unit '${saleUnit}' is not compatible with product unit '${primaryUnit}' for '${product.name}'`
          );
        }
      }
      if (deductPrimaryQty <= 0) {
        throw new Error(`Converted primary quantity for '${product.name}' must be greater than zero`);
      }

      const retailLocation = await getRetailLocation(session);
      let selectedBatchId: mongoose.Types.ObjectId | undefined = undefined;
      let selectedBatchNumber: string | undefined = undefined;
      let selectedExpiryDate: Date | undefined = undefined;
      const batchAllocations: Array<{
        batchId: mongoose.Types.ObjectId;
        batchNumber: string;
        quantity: number;
      }> = [];

      if (retailLocation) {
        const retailStocks = await WarehouseStock.find({
          locationId: retailLocation._id,
          productId: product._id,
          quantity: { $gt: 0 },
        }).session(session);

        const retailQtyByBatch = new Map<string, number>();
        for (const r of retailStocks) {
          retailQtyByBatch.set(r.batchId.toString(), round2(r.quantity || 0));
        }

        if (itemInput.batchId && mongoose.Types.ObjectId.isValid(itemInput.batchId)) {
          const batch = await Batch.findById(itemInput.batchId).session(session);
          if (!batch) {
            throw new Error(`Batch not found for product '${product.name}'`);
          }
          if (batch.productId.toString() !== product._id.toString()) {
            throw new Error(`Batch '${batch.batchNumber}' does not belong to product '${product.name}'`);
          }
          if (isBatchExpired(batch.expiryDate, batch.status)) {
            throw new Error(`Batch '${batch.batchNumber}' has expired`);
          }

          const retailBatchQty = retailQtyByBatch.get(batch._id.toString()) || 0;
          if (retailBatchQty < deductPrimaryQty) {
            throw new Error(
              `Insufficient retail batch stock for '${product.name}' (Batch: ${batch.batchNumber}). Available at ${retailLocation.name}: ${retailBatchQty} ${product.primaryUnit}, Requested: ${deductPrimaryQty} ${product.primaryUnit}`
            );
          }

          await adjustLocationStock({
            locationId: retailLocation._id,
            productId: product._id,
            batchId: batch._id,
            deltaAvailable: -deductPrimaryQty,
            unit: product.primaryUnit,
            session,
          });

          selectedBatchId = batch._id as mongoose.Types.ObjectId;
          selectedBatchNumber = batch.batchNumber;
          selectedExpiryDate = batch.expiryDate;
          batchAllocations.push({
            batchId: batch._id as mongoose.Types.ObjectId,
            batchNumber: batch.batchNumber,
            quantity: deductPrimaryQty,
          });
        } else {
          const startOfToday = getStartOfToday();
          const candidateBatchIds = retailStocks.map((r) => r.batchId);

          const activeBatches = await Batch.find({
            _id: { $in: candidateBatchIds },
            productId: product._id,
            status: "ACTIVE",
            $or: [
              { expiryDate: { $exists: false } },
              { expiryDate: null },
              { expiryDate: { $gte: startOfToday } },
            ],
          }).session(session);

          // FEFO: expiring batches first (earliest expiryDate first), then non-expiring by createdAt
          activeBatches.sort((a, b) => {
            const aHasExp = Boolean(a.expiryDate);
            const bHasExp = Boolean(b.expiryDate);
            if (aHasExp && !bHasExp) return -1;
            if (!aHasExp && bHasExp) return 1;
            if (aHasExp && bHasExp) {
              const expDiff =
                new Date(a.expiryDate!).getTime() - new Date(b.expiryDate!).getTime();
              if (expDiff !== 0) return expDiff;
            }
            return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
          });

          const totalEligibleRetail = round2(
            activeBatches.reduce(
              (sum, b) => sum + (retailQtyByBatch.get(b._id.toString()) || 0),
              0
            )
          );

          if (totalEligibleRetail < deductPrimaryQty) {
            throw new Error(
              `Insufficient non-expired retail stock for '${product.name}' at ${retailLocation.name}. Available: ${totalEligibleRetail} ${product.primaryUnit}, Requested: ${deductPrimaryQty} ${product.primaryUnit}`
            );
          }

          let remainingToDeduct = deductPrimaryQty;
          for (const batch of activeBatches) {
            if (remainingToDeduct <= 0) break;
            const avail = retailQtyByBatch.get(batch._id.toString()) || 0;
            if (avail <= 0) continue;

            const take = round2(Math.min(remainingToDeduct, avail));
            if (take <= 0) continue;

            await adjustLocationStock({
              locationId: retailLocation._id,
              productId: product._id,
              batchId: batch._id,
              deltaAvailable: -take,
              unit: product.primaryUnit,
              session,
            });

            if (!selectedBatchId) {
              selectedBatchId = batch._id as mongoose.Types.ObjectId;
              selectedBatchNumber = batch.batchNumber;
              selectedExpiryDate = batch.expiryDate;
            }
            batchAllocations.push({
              batchId: batch._id as mongoose.Types.ObjectId,
              batchNumber: batch.batchNumber,
              quantity: take,
            });

            remainingToDeduct = round2(remainingToDeduct - take);
          }
        }
      } else {
        if (round2(product.currentStock) < deductPrimaryQty) {
          throw new Error(
            `Insufficient stock for '${product.name}'. Available: ${product.currentStock} ${product.primaryUnit}, Requested: ${deductPrimaryQty} ${product.primaryUnit}`
          );
        }

        // Handle batch deduction
        if (itemInput.batchId && mongoose.Types.ObjectId.isValid(itemInput.batchId)) {
          const batch = await Batch.findById(itemInput.batchId).session(session);
          if (!batch) {
            throw new Error(`Batch not found for product '${product.name}'`);
          }
          if (batch.productId.toString() !== product._id.toString()) {
            throw new Error(`Batch '${batch.batchNumber}' does not belong to product '${product.name}'`);
          }
          if (isBatchExpired(batch.expiryDate, batch.status)) {
            throw new Error(`Batch '${batch.batchNumber}' has expired`);
          }
          if (round2(batch.quantity) < deductPrimaryQty) {
            throw new Error(
              `Insufficient batch stock for '${product.name}' (Batch: ${batch.batchNumber}). Available: ${batch.quantity}, Requested: ${deductPrimaryQty}`
            );
          }

          batch.quantity = round2(batch.quantity - deductPrimaryQty);
          if (batch.quantity <= 0.0001) {
            batch.quantity = 0;
            batch.status = "DEPLETED";
          }
          await batch.save({ session });

          selectedBatchId = batch._id as mongoose.Types.ObjectId;
          selectedBatchNumber = batch.batchNumber;
          selectedExpiryDate = batch.expiryDate;
        } else {
          const startOfToday = getStartOfToday();
          const activeBatches = await Batch.find({
            productId: product._id,
            status: "ACTIVE",
            quantity: { $gt: 0 },
            $or: [
              { expiryDate: { $exists: false } },
              { expiryDate: null },
              { expiryDate: { $gte: startOfToday } },
            ],
          })
            .sort({ expiryDate: 1, createdAt: 1 })
            .session(session);

          if (activeBatches.length > 0) {
            let remainingLegacy = deductPrimaryQty;
            for (const b of activeBatches) {
              if (remainingLegacy <= 0) break;
              const take = round2(Math.min(remainingLegacy, b.quantity || 0));
              if (take <= 0) continue;
              b.quantity = round2(b.quantity - take);
              if (b.quantity <= 0.0001) {
                b.quantity = 0;
                b.status = "DEPLETED";
              }
              await b.save({ session });
              if (!selectedBatchId) {
                selectedBatchId = b._id as mongoose.Types.ObjectId;
                selectedBatchNumber = b.batchNumber;
                selectedExpiryDate = b.expiryDate;
              }
              batchAllocations.push({
                batchId: b._id as mongoose.Types.ObjectId,
                batchNumber: b.batchNumber,
                quantity: take,
              });
              remainingLegacy = round2(remainingLegacy - take);
            }
          }
        }

        // Atomically decrement product stock
        product.currentStock = round2(product.currentStock - deductPrimaryQty);
        await product.save({ session });
      }

      // Financial line item calculations
      const unitSellingPrice = round2(itemInput.unitSellingPrice);
      const lineSubtotal = round2(requestedQty * unitSellingPrice);

      let discountAmount = 0;
      const discountType = itemInput.discountType || "FIXED";
      const discountVal = round2(itemInput.discountValue || 0);

      if (discountType === "PERCENT") {
        discountAmount = round2((lineSubtotal * discountVal) / 100);
      } else {
        discountAmount = discountVal;
      }
      discountAmount = Math.min(discountAmount, lineSubtotal);

      const taxableAmount = round2(lineSubtotal - discountAmount);
      const gstRate = round2(itemInput.gstRate || 0);
      const gstAmount = round2((taxableAmount * gstRate) / 100);
      const lineTotal = round2(taxableAmount + gstAmount);

      calculatedItems.push({
        productId: product._id,
        productSnapshot: {
          name: product.name,
          sku: product.sku,
          brand: product.brand,
          primaryUnit: product.primaryUnit,
        },
        batchId: selectedBatchId,
        batchNumber: selectedBatchNumber,
        expiryDate: selectedExpiryDate,
        batchAllocations: batchAllocations.length > 0 ? batchAllocations : undefined,
        quantity: requestedQty,
        primaryQuantityDeducted: deductPrimaryQty,
        unit: saleUnit,
        unitSellingPrice,
        discountType,
        discountValue: discountVal,
        discountAmount,
        gstRate,
        taxableAmount,
        gstAmount,
        total: lineTotal,
      });
    }

    // 3. Invoice Level Calculations
    const subtotal = round2(
      calculatedItems.reduce((acc, it) => acc + round2(it.quantity * it.unitSellingPrice), 0)
    );
    const totalItemDiscount = round2(calculatedItems.reduce((acc, it) => acc + it.discountAmount, 0));
    const taxableAmount = round2(calculatedItems.reduce((acc, it) => acc + it.taxableAmount, 0));
    const totalGst = round2(calculatedItems.reduce((acc, it) => acc + it.gstAmount, 0));
    const invoiceDiscount = round2(input.invoiceDiscount || 0);
    const roundOff = round2(input.roundOff || 0);
    const grandTotal = round2(taxableAmount + totalGst - invoiceDiscount + roundOff);

    // 4. Advance Adjustment + Split Payment Validation
    const cashAmount = round2(input.payment.cashAmount || 0);
    const upiAmount = round2(input.payment.upiAmount || 0);
    const creditAmount = round2(input.payment.creditAmount || 0);
    const totalPaid = round2(cashAmount + upiAmount);
    const totalPaymentAllocated = round2(cashAmount + upiAmount + creditAmount);

    const availableAdvance = resolvedCustomer
      ? round2(Number(resolvedCustomer.advanceBalance ?? 0))
      : 0;
    const advanceApplied =
      resolvedCustomer && input.applyAdvance !== false && availableAdvance > 0
        ? round2(Math.min(availableAdvance, grandTotal))
        : 0;
    const remainingPayable = round2(grandTotal - advanceApplied);

    if (Math.abs(totalPaymentAllocated - remainingPayable) > 0.01) {
      throw new Error(
        advanceApplied > 0
          ? `Payment breakdown after ₹${advanceApplied.toFixed(2)} advance (₹${totalPaymentAllocated.toFixed(2)}) must equal remaining payable (₹${remainingPayable.toFixed(2)})`
          : `Payment breakdown sum (₹${totalPaymentAllocated.toFixed(2)}) must equal invoice grand total (₹${grandTotal.toFixed(2)})`
      );
    }

    // If credit is extended, customer MUST be identified
    if (creditAmount > 0) {
      if (!resolvedCustomer) {
        throw new Error("A valid customer record is mandatory when credit is extended");
      }
    }

    // 5. Generate Invoice Number & Update Customer balances atomically (prevents double-spend of advance)
    const invoiceNumber = await generateInvoiceNumber();
    const invoiceDateNow = new Date();
    const preAllocatedSaleId = new mongoose.Types.ObjectId();
    const advanceSources: Array<{
      paymentId: mongoose.Types.ObjectId;
      paymentNumber: string;
      amountUsed: number;
    }> = [];

    if (resolvedCustomer) {
      if (advanceApplied > 0) {
        const updatedCust = await Customer.findOneAndUpdate(
          {
            _id: resolvedCustomer._id,
            advanceBalance: { $gte: advanceApplied },
          },
          {
            $inc: {
              advanceBalance: -advanceApplied,
              outstandingCredit: creditAmount,
              totalPurchases: grandTotal,
              totalPaid: totalPaid,
            },
          },
          { session, returnDocument: "after" }
        );

        if (!updatedCust) {
          throw new Error(
            "Insufficient available advance balance (modified concurrently). Please review and try again."
          );
        }

        // Consume FIFO from ADVANCE_DEPOSIT CustomerPayment vouchers for full audit trail
        const depositVouchers = await CustomerPayment.find({
          customerId: resolvedCustomer._id,
          paymentType: "ADVANCE_DEPOSIT",
          status: "RECORDED",
          remainingAdvanceAmount: { $gt: 0 },
        })
          .sort({ paymentDate: 1, createdAt: 1 })
          .session(session);

        let remainingToConsume = advanceApplied;
        for (const dep of depositVouchers) {
          if (remainingToConsume <= 0) break;
          const avail = round2(Number(dep.remainingAdvanceAmount ?? 0));
          if (avail <= 0) continue;
          const take = round2(Math.min(remainingToConsume, avail));
          if (take <= 0) continue;

          dep.remainingAdvanceAmount = round2(avail - take);
          dep.advanceUsage.push({
            saleId: preAllocatedSaleId,
            invoiceNumber,
            invoiceDate: invoiceDateNow,
            amountUsed: take,
            usedAt: invoiceDateNow,
          });
          await dep.save({ session });

          advanceSources.push({
            paymentId: dep._id as mongoose.Types.ObjectId,
            paymentNumber: dep.paymentNumber,
            amountUsed: take,
          });

          remainingToConsume = round2(remainingToConsume - take);
        }
      } else {
        resolvedCustomer.outstandingCredit = round2(resolvedCustomer.outstandingCredit + creditAmount);
        resolvedCustomer.totalPurchases = round2(resolvedCustomer.totalPurchases + grandTotal);
        resolvedCustomer.totalPaid = round2(resolvedCustomer.totalPaid + totalPaid);
        await resolvedCustomer.save({ session });
      }
    }

    // 6. Create Sale Document
    const isWalkIn = input.isWalkIn ?? (!resolvedCustomer && creditAmount === 0 && advanceApplied === 0);
    const saleRetailLoc = await getRetailLocation(session);
    const effectivePaymentMethod =
      advanceApplied >= grandTotal - 0.001 && totalPaid === 0 && creditAmount === 0
        ? "ADVANCE"
        : input.payment.method;

    const [createdSale] = await Sale.create(
      [
        {
          _id: preAllocatedSaleId,
          invoiceNumber,
          invoiceDate: invoiceDateNow,
          invoiceType: input.invoiceType || (linkedRental ? "EQUIPMENT_RENTAL" : "PRODUCT"),
          rentalId: linkedRental?._id,
          rentalNumber: linkedRental?.rentalNumber,
          locationId: saleRetailLoc?._id,
          locationName: saleRetailLoc?.name,
          customerId: resolvedCustomer?._id,
          customerSnapshot,
          isWalkIn,
          items: calculatedItems,
          subtotal,
          totalDiscount: round2(totalItemDiscount + invoiceDiscount),
          taxableAmount,
          totalGst,
          invoiceDiscount,
          roundOff,
          grandTotal,
          payment: {
            method: effectivePaymentMethod,
            cashAmount,
            upiAmount,
            upiReference: input.payment.upiReference?.trim() || undefined,
            creditAmount,
            advanceApplied,
            totalPaid,
          },
          advanceSources,
          outstandingAmount: creditAmount,
          repaidAmount: 0,
          status: "COMPLETED",
          notes: input.notes?.trim() || undefined,
          createdBy: new mongoose.Types.ObjectId(userId),
        },
      ],
      { session }
    );

    // 6b. Atomically link invoice to EquipmentRental to prevent duplicate bills
    if (linkedRental) {
      const prevInvoiceId = linkedRental.invoiceId;
      const rentalFilter: Record<string, any> = prevInvoiceId
        ? { _id: linkedRental._id, status: "RETURNED", invoiceId: prevInvoiceId }
        : {
            _id: linkedRental._id,
            status: "RETURNED",
            $or: [{ invoiceId: { $exists: false } }, { invoiceId: null }],
          };
      const lockedRental = await EquipmentRental.findOneAndUpdate(
        rentalFilter,
        {
          $set: {
            invoiceId: createdSale._id,
            invoiceNumber: createdSale.invoiceNumber,
          },
        },
        { session, returnDocument: "after" }
      );
      if (!lockedRental) {
        throw new Error(
          `An invoice has already been generated for rental '${linkedRental.rentalNumber}'`
        );
      }
    }

    // 7. Audit Log
    await AuditLog.create(
      [
        {
          userId: new mongoose.Types.ObjectId(userId),
          userName: userName || "Staff",
          action: "SALE_CREATED",
          details: {
            invoiceNumber,
            grandTotal,
            paymentMethod: input.payment.method,
            creditAmount,
            customerId: resolvedCustomer?._id?.toString(),
            customerName: customerSnapshot.name,
          },
          timestamp: new Date(),
        },
      ],
      { session }
    );

    if (!externalSession) {
      await session.commitTransaction();
    }
    return createdSale;
  } catch (error) {
    if (!externalSession) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    if (!externalSession) {
      session.endSession();
    }
  }
}

/**
 * Cancel an invoice: safely restores inventory batches, product stock, and reverses customer credit
 */
export async function cancelSale(
  saleId: string,
  reason: string,
  userId: string,
  userName?: string
): Promise<ISaleDocument> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    if (!mongoose.Types.ObjectId.isValid(saleId)) {
      throw new Error("Invalid sale ID");
    }

    const sale = await Sale.findById(saleId).session(session);
    if (!sale) {
      throw new Error("Sale invoice not found");
    }

    if (sale.status === "CANCELLED") {
      throw new Error(`Invoice ${sale.invoiceNumber} is already cancelled`);
    }

    if (sale.repaidAmount && sale.repaidAmount > 0) {
      throw new Error(
        `Cannot cancel invoice ${sale.invoiceNumber} with active repayments (₹${sale.repaidAmount.toFixed(2)}). Reverse repayment vouchers first.`
      );
    }

    // 1. Restore product stock and batches atomically (skip rental service lines)
    const restoreLoc = (sale as any).locationId || (await getRetailLocation(session))?._id;
    for (const item of sale.items) {
      if ((item as any).itemType === "RENTAL_SERVICE" || !item.productId) {
        continue;
      }
      const restoredPrimaryQty = round2(
        (item as any).primaryQuantityDeducted ?? item.quantity
      );
      const allocations = (item as any).batchAllocations as
        | Array<{ batchId: mongoose.Types.ObjectId; quantity: number }>
        | undefined;

      if (restoreLoc && allocations && allocations.length > 0) {
        for (const alloc of allocations) {
          await adjustLocationStock({
            locationId: restoreLoc,
            productId: item.productId,
            batchId: alloc.batchId,
            deltaAvailable: round2(alloc.quantity),
            unit: item.productSnapshot?.primaryUnit || item.unit,
            session,
          });
        }
      } else if (restoreLoc && item.batchId) {
        await adjustLocationStock({
          locationId: restoreLoc,
          productId: item.productId,
          batchId: item.batchId,
          deltaAvailable: restoredPrimaryQty,
          unit: item.productSnapshot?.primaryUnit || item.unit,
          session,
        });
      } else if (restoreLoc) {
        // Legacy sale item without batchId/batchAllocations when multi-location retail is configured
        let fallbackBatch = await Batch.findOne({ productId: item.productId })
          .sort({ createdAt: -1 })
          .session(session);
        if (!fallbackBatch) {
          const [createdBatch] = await Batch.create(
            [
              {
                productId: item.productId,
                batchNumber: `RET-CAN-${sale.invoiceNumber.slice(-4)}`,
                quantity: 0,
                purchasePrice: 0,
                status: "ACTIVE",
              },
            ],
            { session }
          );
          fallbackBatch = createdBatch;
        }
        await adjustLocationStock({
          locationId: restoreLoc,
          productId: item.productId,
          batchId: fallbackBatch._id,
          deltaAvailable: restoredPrimaryQty,
          unit: item.productSnapshot?.primaryUnit || item.unit,
          session,
        });
      } else {
        // Legacy pre-migration mode
        await Product.findByIdAndUpdate(
          item.productId,
          { $inc: { currentStock: restoredPrimaryQty } },
          { session }
        );

        if (item.batchId) {
          const batch = await Batch.findById(item.batchId).session(session);
          if (batch) {
            batch.quantity = round2(batch.quantity + restoredPrimaryQty);
            if (batch.status === "DEPLETED" && batch.quantity > 0) {
              batch.status = "ACTIVE";
            }
            await batch.save({ session });
          }
        }
      }
    }

    // 2. Reverse customer credit, advance applied, and balances
    if (sale.customerId) {
      const customer = await Customer.findById(sale.customerId).session(session);
      if (customer) {
        const advanceUsed = round2(Number((sale.payment as any)?.advanceApplied ?? 0));
        customer.outstandingCredit = Math.max(
          0,
          round2(customer.outstandingCredit - sale.payment.creditAmount)
        );
        customer.advanceBalance = round2((customer.advanceBalance || 0) + advanceUsed);
        customer.totalPurchases = Math.max(
          0,
          round2(customer.totalPurchases - sale.grandTotal)
        );
        customer.totalPaid = Math.max(
          0,
          round2(customer.totalPaid - sale.payment.totalPaid)
        );
        await customer.save({ session });
      }
    }

    // 2a. Restore ADVANCE_DEPOSIT voucher remaining balances
    const advSources = (sale as any).advanceSources as
      | Array<{ paymentId: mongoose.Types.ObjectId; amountUsed: number }>
      | undefined;
    if (advSources && advSources.length > 0) {
      for (const src of advSources) {
        await CustomerPayment.findByIdAndUpdate(
          src.paymentId,
          {
            $inc: { remainingAdvanceAmount: round2(src.amountUsed) },
            $pull: { advanceUsage: { saleId: sale._id } },
          },
          { session }
        );
      }
    }

    // 2b. Unlink EquipmentRental if this was a rental invoice so a corrected bill can be issued
    if ((sale as any).rentalId) {
      await EquipmentRental.findOneAndUpdate(
        { _id: (sale as any).rentalId, invoiceId: sale._id },
        { $unset: { invoiceId: "", invoiceNumber: "" } },
        { session }
      );
    }

    // 3. Mark sale as CANCELLED
    sale.status = "CANCELLED";
    sale.cancelledAt = new Date();
    sale.cancelledBy = new mongoose.Types.ObjectId(userId);
    sale.cancellationReason = reason.trim();
    await sale.save({ session });

    // 4. Record Audit Log
    await AuditLog.create(
      [
        {
          userId: new mongoose.Types.ObjectId(userId),
          userName: userName || "Staff",
          action: "SALE_CANCELLED",
          details: {
            invoiceNumber: sale.invoiceNumber,
            reason: reason.trim(),
            grandTotal: sale.grandTotal,
            creditReversed: sale.payment.creditAmount,
            customerId: sale.customerId?.toString(),
          },
          timestamp: new Date(),
        },
      ],
      { session }
    );

    await session.commitTransaction();
    return sale;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
}

/**
 * Get sale by ID with populated references
 */
export async function getSaleById(saleId: string) {
  if (!mongoose.Types.ObjectId.isValid(saleId)) {
    return null;
  }

  return Sale.findById(saleId)
    .populate("customerId")
    .populate("createdBy", "name username role")
    .populate("cancelledBy", "name username role")
    .lean();
}

/**
 * Filtered, paginated sales register
 */
export async function getSales(params: ISalesFilterParams) {
  const {
    search,
    customerId,
    paymentMethod,
    paymentStatus,
    status,
    productOnly,
    fromDate,
    toDate,
    page = 1,
    limit = 20,
  } = params;

  const filter: any = {};

  if (productOnly) {
    filter.items = { $not: { $elemMatch: { itemType: "RENTAL_SERVICE" } } };
  }

  if (search && search.trim()) {
    const term = search.trim();
    filter.$or = [
      { invoiceNumber: { $regex: term, $options: "i" } },
      { "customerSnapshot.name": { $regex: term, $options: "i" } },
      { "customerSnapshot.phone": { $regex: term, $options: "i" } },
      { "payment.upiReference": { $regex: term, $options: "i" } },
    ];
  }

  if (customerId && mongoose.Types.ObjectId.isValid(customerId)) {
    filter.customerId = new mongoose.Types.ObjectId(customerId);
  }

  if (paymentMethod && paymentMethod !== "ALL") {
    filter["payment.method"] = paymentMethod;
  }

  if (paymentStatus && paymentStatus !== "ALL") {
    if (paymentStatus === "PAID") {
      filter.status = { $ne: "CANCELLED" };
      filter.outstandingAmount = { $lte: 0.009 };
    } else if (paymentStatus === "PARTIALLY_PAID") {
      filter.status = { $ne: "CANCELLED" };
      filter.outstandingAmount = { $gt: 0.009 };
      filter.$expr = { $lt: ["$outstandingAmount", "$grandTotal"] };
    } else if (paymentStatus === "UNPAID") {
      filter.status = { $ne: "CANCELLED" };
      filter.outstandingAmount = { $gt: 0.009 };
      filter.$expr = { $gte: ["$outstandingAmount", "$grandTotal"] };
    }
  }

  if (status && status !== "ALL") {
    filter.status = status;
  }

  if (fromDate || toDate) {
    filter.invoiceDate = {};
    if (fromDate) {
      filter.invoiceDate.$gte = /^\d{4}-\d{2}-\d{2}$/.test(fromDate.trim())
        ? new Date(`${fromDate.trim()}T00:00:00.000+05:30`)
        : new Date(fromDate);
    }
    if (toDate) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(toDate.trim())) {
        filter.invoiceDate.$lte = new Date(`${toDate.trim()}T23:59:59.999+05:30`);
      } else {
        const end = new Date(toDate);
        end.setHours(23, 59, 59, 999);
        filter.invoiceDate.$lte = end;
      }
    }
  }

  const skip = (page - 1) * limit;

  const summaryMatch = { ...filter, status: "COMPLETED" };

  const [sales, total, summaryAgg] = await Promise.all([
    Sale.find(filter)
      .sort({ invoiceDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("customerId", "name phone village")
      .populate("createdBy", "name username")
      .lean(),
    Sale.countDocuments(filter),
    Sale.aggregate([
      { $match: summaryMatch },
      {
        $group: {
          _id: null,
          totalSales: { $sum: { $ifNull: ["$grandTotal", 0] } },
          totalBills: { $sum: 1 },
          outstandingBalance: { $sum: { $ifNull: ["$outstandingAmount", 0] } },
        },
      },
    ]),
  ]);

  const agg = summaryAgg[0] || {
    totalSales: 0,
    totalBills: 0,
    outstandingBalance: 0,
  };
  const totalSales = round2(agg.totalSales || 0);
  const outstandingBalance = round2(agg.outstandingBalance || 0);
  const amountCollected = Math.max(0, round2(totalSales - outstandingBalance));

  return {
    sales,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
    summary: {
      totalSales,
      totalBills: agg.totalBills || 0,
      amountCollected,
      outstandingBalance,
    },
  };
}

/**
 * Sales Dashboard KPIs (Today's statistics & overall credit)
 */
export async function getSalesDashboardKPIs(): Promise<ISalesDashboardKPIs> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);

  const [todayAgg, creditAgg] = await Promise.all([
    Sale.aggregate([
      {
        $match: {
          invoiceDate: { $gte: startOfDay, $lte: endOfDay },
          status: "COMPLETED",
        },
      },
      {
        $group: {
          _id: null,
          todaySalesCount: { $sum: 1 },
          todaySalesAmount: { $sum: "$grandTotal" },
          todayCashAmount: { $sum: "$payment.cashAmount" },
          todayUpiAmount: { $sum: "$payment.upiAmount" },
          todayCreditAmount: { $sum: "$payment.creditAmount" },
        },
      },
    ]),
    Customer.aggregate([
      {
        $group: {
          _id: null,
          totalOutstandingCredit: { $sum: "$outstandingCredit" },
        },
      },
    ]),
  ]);

  const todayStats = todayAgg[0] || {
    todaySalesCount: 0,
    todaySalesAmount: 0,
    todayCashAmount: 0,
    todayUpiAmount: 0,
    todayCreditAmount: 0,
  };

  const totalOutstandingCredit = creditAgg[0]?.totalOutstandingCredit || 0;

  return {
    todaySalesCount: todayStats.todaySalesCount || 0,
    todaySalesAmount: round2(todayStats.todaySalesAmount || 0),
    todayCashAmount: round2(todayStats.todayCashAmount || 0),
    todayUpiAmount: round2(todayStats.todayUpiAmount || 0),
    todayCreditAmount: round2(todayStats.todayCreditAmount || 0),
    totalOutstandingCredit: round2(totalOutstandingCredit),
  };
}

