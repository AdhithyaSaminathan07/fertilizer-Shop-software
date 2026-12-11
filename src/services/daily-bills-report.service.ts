import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { Sale } from "@/models/sale";
import { CustomerPayment } from "@/models/customer-payment";
import { Expense } from "@/models/expense";
import { SalesReturn } from "@/models/sales-return";
import { getCashbookLedger } from "@/services/cashbook.service";
import { getKolkataTodayYmd } from "@/lib/date-periods";
import type { ICashbookBalances } from "@/types/expense";

function round2(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

function normalizeMethodKey(method?: string): "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE" {
  const upper = (method || "CASH").toUpperCase();
  if (upper === "UPI") return "UPI";
  if (upper === "BANK_TRANSFER" || upper === "BANK" || upper === "NEFT" || upper === "RTGS" || upper === "IMPS") {
    return "BANK_TRANSFER";
  }
  if (upper === "CHEQUE" || upper === "CHECK") return "CHEQUE";
  return "CASH";
}

export type DailyBillType = "PRODUCT" | "EQUIPMENT_RENTAL" | "MIXED";

export interface IDailyBillItem {
  itemType: "PRODUCT" | "RENTAL_SERVICE";
  name: string;
  sku: string;
  brand?: string;
  quantity: number;
  unit: string;
  unitSellingPrice: number;
  discountAmount: number;
  gstRate: number;
  taxableAmount: number;
  gstAmount: number;
  total: number;
  rentalDays?: number;
  dailyRate?: number;
}

export interface IDailyBillAllocation {
  paymentId: string;
  paymentNumber: string;
  paymentDate: string;
  paymentType: string;
  paymentMethod: string;
  allocatedAmount: number;
}

export interface IDailyBillRecord {
  _id: string;
  invoiceNumber: string;
  invoiceDate: string;
  billType: DailyBillType;
  rentalNumber?: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  customerVillage?: string;
  isWalkIn: boolean;
  itemCount: number;
  subtotal: number;
  totalDiscount: number;
  invoiceDiscount: number;
  taxableAmount: number;
  totalGst: number;
  roundOff: number;
  grandTotal: number;
  paymentMethod: string;
  cashPaid: number;
  upiPaid: number;
  upiReference?: string;
  bankChequePaid: number;
  advanceApplied: number;
  creditAmount: number;
  outstandingAmount: number;
  repaidAmount: number;
  paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "CANCELLED";
  status: "COMPLETED" | "CANCELLED";
  cancelledAt?: string;
  cancellationReason?: string;
  notes?: string;
  items: IDailyBillItem[];
  allocations: IDailyBillAllocation[];
}

export interface IMethodBreakdown {
  cash: number;
  upi: number;
  bankTransfer: number;
  cheque: number;
  total: number;
}

export interface IDailyBillsReportData {
  dateRange: {
    startDate: string;
    endDate: string;
    timezone: "Asia/Kolkata";
  };
  permissions: {
    canViewCustomerPayments: boolean;
    canViewExpenses: boolean;
    canViewCashbook: boolean;
  };
  summary: {
    completedBillsCount: number;
    totalBilledSalesValue: number;
    totalAmountCollected: number;
    cashCollection: number;
    upiCollection: number;
    bankChequeCollection: number;
    customerCreditCreated: number;
    customerAdvanceApplied: number;
    outstandingAmount: number;
    cancelledBillsCount: number;
    cancelledBillsValue: number;
  };
  bills: IDailyBillRecord[];
  reconciliation: {
    available: boolean;
    billingTime: IMethodBreakdown;
    creditRepayments: IMethodBreakdown;
    advanceDeposits: IMethodBreakdown;
    totalMoneyReceived: IMethodBreakdown;
    advanceAppliedToBills: number;
  };
  endOfDay: {
    sales: {
      completedBillsCount: number;
      completedBillValue: number;
      cancelledBillsCount: number;
      cancelledBillsValue: number;
    };
    collections: {
      cashReceived: number;
      upiReceived: number;
      bankChequeReceived: number;
      creditRepaymentsReceived: number;
      advanceDepositsReceived: number;
      totalReceived: number;
    };
    adjustments: {
      customerAdvancesApplied: number;
      outstandingCreditCreated: number;
      salesReturnRefundsCount: number;
      salesReturnRefundsPaid: number;
      reversedPaymentsCount: number;
      reversedPaymentsAmount: number;
    };
    expenses: {
      available: boolean;
      cash: number;
      upi: number;
      bankCheque: number;
      total: number;
      count: number;
    };
    closingBalances: {
      available: boolean;
      opening: ICashbookBalances | null;
      inflows: ICashbookBalances | null;
      outflows: ICashbookBalances | null;
      closing: ICashbookBalances | null;
      note: string;
    };
  };
}

function emptyBreakdown(): IMethodBreakdown {
  return { cash: 0, upi: 0, bankTransfer: 0, cheque: 0, total: 0 };
}

function addToBreakdown(target: IMethodBreakdown, method: "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE", amount: number) {
  const val = round2(amount);
  if (method === "CASH") target.cash = round2(target.cash + val);
  else if (method === "UPI") target.upi = round2(target.upi + val);
  else if (method === "BANK_TRANSFER") target.bankTransfer = round2(target.bankTransfer + val);
  else target.cheque = round2(target.cheque + val);
  target.total = round2(target.cash + target.upi + target.bankTransfer + target.cheque);
}

function classifyBillType(sale: {
  invoiceType?: string;
  items?: Array<{ itemType?: string }>;
}): DailyBillType {
  const items = sale.items || [];
  const hasRentalItem = items.some((i) => i.itemType === "RENTAL_SERVICE");
  const hasProductItem = items.some((i) => !i.itemType || i.itemType === "PRODUCT");
  if (hasRentalItem && hasProductItem) return "MIXED";
  if (hasRentalItem || sale.invoiceType === "EQUIPMENT_RENTAL") return "EQUIPMENT_RENTAL";
  return "PRODUCT";
}

function derivePaymentStatus(sale: {
  status: string;
  grandTotal: number;
  outstandingAmount: number;
}): "PAID" | "PARTIAL" | "UNPAID" | "CANCELLED" {
  if (sale.status === "CANCELLED") return "CANCELLED";
  const outstanding = round2(sale.outstandingAmount || 0);
  if (outstanding <= 0.009) return "PAID";
  if (outstanding < round2(sale.grandTotal || 0)) return "PARTIAL";
  return "UNPAID";
}

export async function getDailyBillsReport(params: {
  startDate?: string;
  endDate?: string;
  canViewCustomerPayments: boolean;
  canViewExpenses: boolean;
  canViewCashbook: boolean;
}): Promise<IDailyBillsReportData> {
  await connectDB();

  const todayYmd = getKolkataTodayYmd();
  const startDate =
    params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate)
      ? params.startDate
      : todayYmd;
  const endDate =
    params.endDate && /^\d{4}-\d{2}-\d{2}$/.test(params.endDate)
      ? params.endDate
      : startDate;

  const startBound = new Date(`${startDate}T00:00:00.000+05:30`);
  const endBound = new Date(`${endDate}T23:59:59.999+05:30`);

  const [salesDocs, periodPayments, reversedPayments, periodExpenses, settledRefunds, cashbookLedger] =
    await Promise.all([
      Sale.find({
        invoiceDate: { $gte: startBound, $lte: endBound },
      })
        .sort({ invoiceDate: -1 })
        .lean(),

      params.canViewCustomerPayments
        ? CustomerPayment.find({
            status: "RECORDED",
            paymentDate: { $gte: startBound, $lte: endBound },
          })
            .select("paymentNumber paymentType paymentDate amount paymentMethod")
            .lean()
        : Promise.resolve([]),

      params.canViewCustomerPayments
        ? CustomerPayment.find({
            status: "REVERSED",
            "reversal.reversedAt": { $gte: startBound, $lte: endBound },
          })
            .select("amount")
            .lean()
        : Promise.resolve([]),

      params.canViewExpenses
        ? Expense.find({
            status: "RECORDED",
            expenseDate: { $gte: startBound, $lte: endBound },
          })
            .select("amount paymentMethod")
            .lean()
        : Promise.resolve([]),

      SalesReturn.find({
        status: "APPROVED",
        refundSettledAmount: { $gt: 0 },
        refundSettledAt: { $gte: startBound, $lte: endBound },
      })
        .select("refundSettledAmount")
        .lean(),

      params.canViewCashbook
        ? getCashbookLedger({ startDate, endDate, limit: 1 })
        : Promise.resolve(null),
    ]);

  // Load CustomerPayment allocations linked to the selected day's bills
  const saleIds = salesDocs.map((s) => s._id as mongoose.Types.ObjectId);
  const allocationsBySaleId = new Map<string, IDailyBillAllocation[]>();

  if (params.canViewCustomerPayments && saleIds.length > 0) {
    const linkedPayments = await CustomerPayment.find({
      status: "RECORDED",
      "allocations.saleId": { $in: saleIds },
    })
      .select("paymentNumber paymentDate paymentType paymentMethod allocations")
      .lean();

    for (const cp of linkedPayments as any[]) {
      for (const alloc of cp.allocations || []) {
        const sid = alloc.saleId?.toString();
        if (!sid) continue;
        const arr = allocationsBySaleId.get(sid) || [];
        arr.push({
          paymentId: cp._id.toString(),
          paymentNumber: cp.paymentNumber,
          paymentDate: new Date(cp.paymentDate).toISOString(),
          paymentType: cp.paymentType || "CREDIT_REPAYMENT",
          paymentMethod: cp.paymentMethod,
          allocatedAmount: round2(alloc.allocatedAmount),
        });
        allocationsBySaleId.set(sid, arr);
      }
    }
  }

  let completedBillsCount = 0;
  let totalBilledSalesValue = 0;
  let customerCreditCreated = 0;
  let customerAdvanceApplied = 0;
  let outstandingAmount = 0;
  let cancelledBillsCount = 0;
  let cancelledBillsValue = 0;

  const billingTime = emptyBreakdown();

  const bills: IDailyBillRecord[] = (salesDocs as any[]).map((s) => {
    const billType = classifyBillType(s);
    const cashPaid = round2(s.payment?.cashAmount || 0);
    const upiPaid = round2(s.payment?.upiAmount || 0);
    const advanceApplied = round2(s.payment?.advanceApplied || 0);
    const creditAmount = round2(s.payment?.creditAmount || 0);
    const currentOutstanding = round2(s.outstandingAmount || 0);
    const grandTotal = round2(s.grandTotal || 0);

    if (s.status === "CANCELLED") {
      cancelledBillsCount += 1;
      cancelledBillsValue = round2(cancelledBillsValue + grandTotal);
    } else {
      completedBillsCount += 1;
      totalBilledSalesValue = round2(totalBilledSalesValue + grandTotal);
      customerCreditCreated = round2(customerCreditCreated + creditAmount);
      customerAdvanceApplied = round2(customerAdvanceApplied + advanceApplied);
      outstandingAmount = round2(outstandingAmount + currentOutstanding);

      if (cashPaid > 0) addToBreakdown(billingTime, "CASH", cashPaid);
      if (upiPaid > 0) addToBreakdown(billingTime, "UPI", upiPaid);
    }

    return {
      _id: s._id.toString(),
      invoiceNumber: s.invoiceNumber,
      invoiceDate: new Date(s.invoiceDate).toISOString(),
      billType,
      rentalNumber: s.rentalNumber || undefined,
      customerId: s.customerId ? s.customerId.toString() : undefined,
      customerName: s.customerSnapshot?.name || (s.isWalkIn ? "Walk-in Customer" : "Customer"),
      customerPhone: s.customerSnapshot?.phone || undefined,
      customerVillage: s.customerSnapshot?.village || undefined,
      isWalkIn: Boolean(s.isWalkIn),
      itemCount: (s.items || []).length,
      subtotal: round2(s.subtotal || 0),
      totalDiscount: round2(s.totalDiscount || 0),
      invoiceDiscount: round2(s.invoiceDiscount || 0),
      taxableAmount: round2(s.taxableAmount || 0),
      totalGst: round2(s.totalGst || 0),
      roundOff: round2(s.roundOff || 0),
      grandTotal,
      paymentMethod: s.payment?.method || "CASH",
      cashPaid,
      upiPaid,
      upiReference: s.payment?.upiReference || undefined,
      bankChequePaid: 0,
      advanceApplied,
      creditAmount,
      outstandingAmount: currentOutstanding,
      repaidAmount: round2(s.repaidAmount || 0),
      paymentStatus: derivePaymentStatus(s),
      status: s.status === "CANCELLED" ? "CANCELLED" : "COMPLETED",
      cancelledAt: s.cancelledAt ? new Date(s.cancelledAt).toISOString() : undefined,
      cancellationReason: s.cancellationReason || undefined,
      notes: s.notes || undefined,
      items: (s.items || []).map((it: any) => ({
        itemType: it.itemType === "RENTAL_SERVICE" ? "RENTAL_SERVICE" : "PRODUCT",
        name: it.productSnapshot?.name || "Item",
        sku: it.productSnapshot?.sku || "-",
        brand: it.productSnapshot?.brand || undefined,
        quantity: Number(it.quantity || 0),
        unit: it.unit || it.productSnapshot?.primaryUnit || "PCS",
        unitSellingPrice: round2(it.unitSellingPrice || 0),
        discountAmount: round2(it.discountAmount || 0),
        gstRate: Number(it.gstRate || 0),
        taxableAmount: round2(it.taxableAmount || 0),
        gstAmount: round2(it.gstAmount || 0),
        total: round2(it.total || 0),
        rentalDays: it.rentalDetails?.rentalDays,
        dailyRate: it.rentalDetails?.dailyRate,
      })),
      allocations: allocationsBySaleId.get(s._id.toString()) || [],
    };
  });

  // Payment reconciliation for the selected date range
  const creditRepayments = emptyBreakdown();
  const advanceDeposits = emptyBreakdown();

  for (const cp of periodPayments as any[]) {
    const method = normalizeMethodKey(cp.paymentMethod);
    const amount = round2(cp.amount || 0);
    if (cp.paymentType === "ADVANCE_DEPOSIT") {
      addToBreakdown(advanceDeposits, method, amount);
    } else {
      addToBreakdown(creditRepayments, method, amount);
    }
  }

  const totalMoneyReceived: IMethodBreakdown = {
    cash: round2(billingTime.cash + creditRepayments.cash + advanceDeposits.cash),
    upi: round2(billingTime.upi + creditRepayments.upi + advanceDeposits.upi),
    bankTransfer: round2(
      billingTime.bankTransfer + creditRepayments.bankTransfer + advanceDeposits.bankTransfer
    ),
    cheque: round2(billingTime.cheque + creditRepayments.cheque + advanceDeposits.cheque),
    total: 0,
  };
  totalMoneyReceived.total = round2(
    totalMoneyReceived.cash +
      totalMoneyReceived.upi +
      totalMoneyReceived.bankTransfer +
      totalMoneyReceived.cheque
  );

  // Expenses breakdown
  let cashExpenses = 0;
  let upiExpenses = 0;
  let bankChequeExpenses = 0;
  for (const exp of periodExpenses as any[]) {
    const m = normalizeMethodKey(exp.paymentMethod);
    const amt = round2(exp.amount || 0);
    if (m === "CASH") cashExpenses = round2(cashExpenses + amt);
    else if (m === "UPI") upiExpenses = round2(upiExpenses + amt);
    else bankChequeExpenses = round2(bankChequeExpenses + amt);
  }
  const totalExpenses = round2(cashExpenses + upiExpenses + bankChequeExpenses);

  // Refunds & Reversals
  const salesReturnRefundsPaid = round2(
    (settledRefunds as any[]).reduce((s, r) => s + Number(r.refundSettledAmount || 0), 0)
  );
  const reversedPaymentsAmount = round2(
    (reversedPayments as any[]).reduce((s, r) => s + Number(r.amount || 0), 0)
  );

  const bankChequeTotal = round2(totalMoneyReceived.bankTransfer + totalMoneyReceived.cheque);

  return {
    dateRange: {
      startDate,
      endDate,
      timezone: "Asia/Kolkata",
    },
    permissions: {
      canViewCustomerPayments: params.canViewCustomerPayments,
      canViewExpenses: params.canViewExpenses,
      canViewCashbook: params.canViewCashbook,
    },
    summary: {
      completedBillsCount,
      totalBilledSalesValue,
      totalAmountCollected: totalMoneyReceived.total,
      cashCollection: totalMoneyReceived.cash,
      upiCollection: totalMoneyReceived.upi,
      bankChequeCollection: bankChequeTotal,
      customerCreditCreated,
      customerAdvanceApplied,
      outstandingAmount,
      cancelledBillsCount,
      cancelledBillsValue,
    },
    bills,
    reconciliation: {
      available: params.canViewCustomerPayments,
      billingTime,
      creditRepayments,
      advanceDeposits,
      totalMoneyReceived,
      advanceAppliedToBills: customerAdvanceApplied,
    },
    endOfDay: {
      sales: {
        completedBillsCount,
        completedBillValue: totalBilledSalesValue,
        cancelledBillsCount,
        cancelledBillsValue,
      },
      collections: {
        cashReceived: totalMoneyReceived.cash,
        upiReceived: totalMoneyReceived.upi,
        bankChequeReceived: bankChequeTotal,
        creditRepaymentsReceived: creditRepayments.total,
        advanceDepositsReceived: advanceDeposits.total,
        totalReceived: totalMoneyReceived.total,
      },
      adjustments: {
        customerAdvancesApplied: customerAdvanceApplied,
        outstandingCreditCreated: customerCreditCreated,
        salesReturnRefundsCount: settledRefunds.length,
        salesReturnRefundsPaid,
        reversedPaymentsCount: reversedPayments.length,
        reversedPaymentsAmount,
      },
      expenses: {
        available: params.canViewExpenses,
        cash: cashExpenses,
        upi: upiExpenses,
        bankCheque: bankChequeExpenses,
        total: totalExpenses,
        count: periodExpenses.length,
      },
      closingBalances: {
        available: Boolean(cashbookLedger),
        opening: cashbookLedger ? cashbookLedger.summary.openingBalances : null,
        inflows: cashbookLedger ? cashbookLedger.summary.periodInflows : null,
        outflows: cashbookLedger ? cashbookLedger.summary.periodOutflows : null,
        closing: cashbookLedger ? cashbookLedger.summary.closingBalances : null,
        note: cashbookLedger
          ? "Derived from Cashbook opening balances plus all authoritative inflows and outflows through the selected end date."
          : "Cashbook permission required to view closing account balances.",
      },
    },
  };
}

