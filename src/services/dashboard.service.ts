import { connectDB } from "@/lib/db";
import { hasPermission } from "@/lib/auth";
import {
  getKolkataTodayYmd,
  getKolkataThisWeekRangeYmd,
  getKolkataThisMonthRangeYmd,
} from "@/lib/date-periods";
import { getShopSettings } from "@/services/settings.service";
import { getInventoryOverview } from "@/services/inventory.service";
import { getCashbookDashboardSnapshot } from "@/services/cashbook.service";
import { Sale } from "@/models/sale";
import { Customer } from "@/models/customer";
import { CustomerPayment } from "@/models/customer-payment";
import { Supplier } from "@/models/supplier";
import { SupplierPayment } from "@/models/supplier-payment";
import { Purchase } from "@/models/purchase";
import { Expense } from "@/models/expense";
import { EquipmentRental } from "@/models/equipment-rental";
import type { SafeUser, Permission } from "@/types/auth";

export type DashboardPeriod = "TODAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM";

function computeFinancialYearLabel(startMonth: number, todayYmd: string): string {
  const [yStr, mStr] = todayYmd.split("-");
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  const fyStart = month >= startMonth ? year : year - 1;
  const fyEndShort = String((fyStart + 1) % 100).padStart(2, "0");
  return `${fyStart}-${fyEndShort}`;
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function istRangeToDates(startYmd: string, endYmd: string): { start: Date; end: Date } {
  return {
    start: new Date(`${startYmd}T00:00:00.000+05:30`),
    end: new Date(`${endYmd}T23:59:59.999+05:30`),
  };
}

function resolveDashboardRange(params?: {
  period?: string;
  fromDate?: string;
  toDate?: string;
}): {
  period: DashboardPeriod;
  startYmd: string;
  endYmd: string;
  start: Date;
  end: Date;
} {
  const todayYmd = getKolkataTodayYmd();
  const rawPeriod = (params?.period || "TODAY").toUpperCase();

  if (
    rawPeriod === "CUSTOM" &&
    params?.fromDate &&
    params?.toDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.toDate)
  ) {
    const startYmd = params.fromDate <= params.toDate ? params.fromDate : params.toDate;
    const endYmd = params.fromDate <= params.toDate ? params.toDate : params.fromDate;
    const { start, end } = istRangeToDates(startYmd, endYmd);
    return { period: "CUSTOM", startYmd, endYmd, start, end };
  }

  if (rawPeriod === "THIS_WEEK") {
    const { startDate, endDate } = getKolkataThisWeekRangeYmd();
    const { start, end } = istRangeToDates(startDate, endDate);
    return { period: "THIS_WEEK", startYmd: startDate, endYmd: endDate, start, end };
  }

  if (rawPeriod === "THIS_MONTH") {
    const { startDate, endDate } = getKolkataThisMonthRangeYmd();
    const { start, end } = istRangeToDates(startDate, endDate);
    return { period: "THIS_MONTH", startYmd: startDate, endYmd: endDate, start, end };
  }

  const { start, end } = istRangeToDates(todayYmd, todayYmd);
  return { period: "TODAY", startYmd: todayYmd, endYmd: todayYmd, start, end };
}

async function aggregateSalesInRange(start: Date, end: Date, productOnly = false) {
  const match: Record<string, unknown> = {
    status: "COMPLETED",
    invoiceDate: { $gte: start, $lte: end },
  };
  if (productOnly) {
    match.invoiceType = { $ne: "EQUIPMENT_RENTAL" };
  }

  const [agg] = await Sale.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        totalSales: { $sum: "$grandTotal" },
        invoiceCount: { $sum: 1 },
        cashAmount: { $sum: { $ifNull: ["$payment.cashAmount", 0] } },
        upiAmount: { $sum: { $ifNull: ["$payment.upiAmount", 0] } },
        creditAmount: { $sum: { $ifNull: ["$payment.creditAmount", 0] } },
        outstandingAmount: { $sum: { $ifNull: ["$outstandingAmount", 0] } },
        advanceApplied: { $sum: { $ifNull: ["$payment.advanceApplied", 0] } },
      },
    },
  ]);

  return {
    totalSales: round2(agg?.totalSales || 0),
    invoiceCount: agg?.invoiceCount || 0,
    cashAmount: round2(agg?.cashAmount || 0),
    upiAmount: round2(agg?.upiAmount || 0),
    creditAmount: round2(agg?.creditAmount || 0),
    outstandingAmount: round2(agg?.outstandingAmount || 0),
    advanceApplied: round2(agg?.advanceApplied || 0),
  };
}

function checkAnyPermission(user: SafeUser | undefined, perms: Permission[]): boolean {
  if (!user) return true;
  return perms.some((p) => hasPermission(user, p));
}

export async function getDashboardData(params?: {
  period?: string;
  fromDate?: string;
  toDate?: string;
  user?: SafeUser;
}) {
  await connectDB();

  const user = params?.user;
  const permissions = {
    sales: checkAnyPermission(user, ["billing:view"]),
    inventory: checkAnyPermission(user, ["inventory:view", "inventory:read"]),
    customers: checkAnyPermission(user, ["farmers:view", "ledger:view"]),
    suppliers: checkAnyPermission(user, ["suppliers:view"]),
    purchases: checkAnyPermission(user, ["suppliers:view", "inventory:view", "warehouse:inward"]),
    expenses: checkAnyPermission(user, ["expenses:view"]),
    cashbook: checkAnyPermission(user, ["cashbook:view"]),
    rentals: checkAnyPermission(user, ["billing:view", "settings:view"]),
  };

  const todayYmd = getKolkataTodayYmd();
  const weekRange = getKolkataThisWeekRangeYmd();
  const monthRange = getKolkataThisMonthRangeYmd();

  const todayDates = istRangeToDates(todayYmd, todayYmd);
  const weekDates = istRangeToDates(weekRange.startDate, weekRange.endDate);
  const monthDates = istRangeToDates(monthRange.startDate, monthRange.endDate);
  const selectedRange = resolveDashboardRange(params);

  const [
    settings,
    todaySalesAgg,
    weeklySalesAgg,
    monthlySalesAgg,
    periodSalesAgg,
    inventoryOverview,
    customerStatsAgg,
    supplierStatsAgg,
    pendingPurchasesCount,
    recentPurchasesRaw,
    todayExpenseAgg,
    periodExpenseAgg,
    cashbookSnapshot,
    recentSalesRaw,
    recentCustPayRaw,
    recentSupPayRaw,
    recentExpensesRaw,
    recentRentalsRaw,
    periodProductSalesAgg,
    periodAllSalesAgg,
    periodCustPayCollectedAgg,
    liveProductOutstandingAgg,
    liveRentalOutstandingAgg,
    rentalIssuedCount,
    rentalReturnedAgg,
    activeRentalsCount,
    recentProductBillsRaw,
  ] = await Promise.all([
    getShopSettings().catch(() => null),
    permissions.sales ? aggregateSalesInRange(todayDates.start, todayDates.end) : Promise.resolve(null),
    permissions.sales ? aggregateSalesInRange(weekDates.start, weekDates.end) : Promise.resolve(null),
    permissions.sales ? aggregateSalesInRange(monthDates.start, monthDates.end) : Promise.resolve(null),
    permissions.sales ? aggregateSalesInRange(selectedRange.start, selectedRange.end) : Promise.resolve(null),
    permissions.inventory ? getInventoryOverview() : Promise.resolve(null),
    permissions.customers
      ? Customer.aggregate([
          {
            $group: {
              _id: null,
              totalCustomers: { $sum: 1 },
              activeCustomers: { $sum: { $cond: [{ $eq: ["$status", "ACTIVE"] }, 1, 0] } },
              outstandingBalance: { $sum: { $ifNull: ["$outstandingCredit", 0] } },
              availableAdvance: { $sum: { $ifNull: ["$advanceBalance", 0] } },
            },
          },
        ])
      : Promise.resolve(null),
    permissions.suppliers
      ? Supplier.aggregate([
          { $match: { status: { $ne: "ARCHIVED" } } },
          {
            $group: {
              _id: null,
              totalSuppliers: { $sum: 1 },
              activeSuppliers: { $sum: { $cond: [{ $eq: ["$status", "ACTIVE"] }, 1, 0] } },
              outstandingBalance: { $sum: { $ifNull: ["$outstandingBalance", 0] } },
            },
          },
        ])
      : Promise.resolve(null),
    permissions.purchases
      ? Purchase.countDocuments({
          status: { $in: ["PENDING_RECEIPT", "PARTIALLY_RECEIVED"] },
        })
      : Promise.resolve(0),
    permissions.purchases
      ? Purchase.find({ status: { $ne: "CANCELLED" } })
          .sort({ purchaseDate: -1, createdAt: -1 })
          .limit(5)
          .select("purchaseNumber supplierSnapshot grandTotal status purchaseDate")
          .lean()
      : Promise.resolve([]),
    permissions.expenses || permissions.cashbook
      ? Expense.aggregate([
          {
            $match: {
              status: "RECORDED",
              expenseDate: { $gte: todayDates.start, $lte: todayDates.end },
            },
          },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ])
      : Promise.resolve([]),
    permissions.expenses || permissions.cashbook
      ? Expense.aggregate([
          {
            $match: {
              status: "RECORDED",
              expenseDate: { $gte: selectedRange.start, $lte: selectedRange.end },
            },
          },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ])
      : Promise.resolve([]),
    permissions.cashbook
      ? getCashbookDashboardSnapshot({
          todayStart: todayDates.start.toISOString(),
          todayEnd: todayDates.end.toISOString(),
          periodStart: selectedRange.start.toISOString(),
          periodEnd: selectedRange.end.toISOString(),
          recentLimit: 5,
        })
      : Promise.resolve(null),
    permissions.sales
      ? Sale.find({ status: "COMPLETED" })
          .sort({ invoiceDate: -1, createdAt: -1 })
          .limit(5)
          .select("invoiceNumber invoiceDate invoiceType customerSnapshot grandTotal payment.method")
          .lean()
      : Promise.resolve([]),
    permissions.customers
      ? CustomerPayment.find({ status: "RECORDED" })
          .sort({ paymentDate: -1, createdAt: -1 })
          .limit(5)
          .select("paymentNumber paymentType paymentDate customerId customerSnapshot amount paymentMethod")
          .lean()
      : Promise.resolve([]),
    permissions.suppliers
      ? SupplierPayment.find({ status: "RECORDED" })
          .sort({ paymentDate: -1, createdAt: -1 })
          .limit(5)
          .select("paymentNumber paymentDate supplierId supplierSnapshot amount paymentMethod")
          .lean()
      : Promise.resolve([]),
    permissions.expenses
      ? Expense.find({ status: "RECORDED" })
          .sort({ expenseDate: -1, createdAt: -1 })
          .limit(5)
          .select("expenseNumber expenseDate categoryName description amount paymentMethod")
          .lean()
      : Promise.resolve([]),
    permissions.rentals
      ? EquipmentRental.find({})
          .sort({ updatedAt: -1, createdAt: -1 })
          .limit(5)
          .select("rentalNumber customerName status dailyRate totalAmount issueDate returnDate items")
          .lean()
      : Promise.resolve([]),
    permissions.sales
      ? aggregateSalesInRange(selectedRange.start, selectedRange.end, true)
      : Promise.resolve(null),
    permissions.sales
      ? aggregateSalesInRange(selectedRange.start, selectedRange.end, false)
      : Promise.resolve(null),
    permissions.sales || permissions.customers
      ? CustomerPayment.aggregate([
          {
            $match: {
              status: "RECORDED",
              paymentDate: { $gte: selectedRange.start, $lte: selectedRange.end },
            },
          },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ])
      : Promise.resolve([]),
    permissions.sales
      ? Sale.aggregate([
          {
            $match: {
              status: "COMPLETED",
              invoiceType: { $ne: "EQUIPMENT_RENTAL" },
              outstandingAmount: { $gt: 0 },
            },
          },
          { $group: { _id: null, total: { $sum: "$outstandingAmount" } } },
        ])
      : Promise.resolve([]),
    permissions.rentals
      ? Sale.aggregate([
          {
            $match: {
              status: "COMPLETED",
              invoiceType: "EQUIPMENT_RENTAL",
              outstandingAmount: { $gt: 0 },
            },
          },
          { $group: { _id: null, total: { $sum: "$outstandingAmount" } } },
        ])
      : Promise.resolve([]),
    permissions.rentals
      ? EquipmentRental.countDocuments({
          issueDate: { $gte: selectedRange.start, $lte: selectedRange.end },
        })
      : Promise.resolve(0),
    permissions.rentals
      ? EquipmentRental.aggregate([
          {
            $match: {
              status: "RETURNED",
              returnDate: { $gte: selectedRange.start, $lte: selectedRange.end },
            },
          },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              totalCharges: { $sum: { $ifNull: ["$totalAmount", 0] } },
            },
          },
        ])
      : Promise.resolve([]),
    permissions.rentals
      ? EquipmentRental.countDocuments({ status: "ACTIVE" })
      : Promise.resolve(0),
    permissions.sales
      ? Sale.find({
          status: "COMPLETED",
          invoiceType: { $ne: "EQUIPMENT_RENTAL" },
        })
          .sort({ invoiceDate: -1, createdAt: -1 })
          .limit(5)
          .select("invoiceNumber invoiceDate customerSnapshot isWalkIn grandTotal outstandingAmount")
          .lean()
      : Promise.resolve([]),
  ]);

  const custStats = customerStatsAgg?.[0] || {
    totalCustomers: 0,
    activeCustomers: 0,
    outstandingBalance: 0,
    availableAdvance: 0,
  };
  const supStats = supplierStatsAgg?.[0] || {
    totalSuppliers: 0,
    activeSuppliers: 0,
    outstandingBalance: 0,
  };

  // Build unified chronological Recent Activity feed filtered by user's permissions
  const activities: Array<{
    id: string;
    type:
      | "SALE"
      | "CUSTOMER_PAYMENT"
      | "ADVANCE_DEPOSIT"
      | "PURCHASE"
      | "SUPPLIER_PAYMENT"
      | "EXPENSE"
      | "RENTAL";
    label: string;
    title: string;
    subtitle: string;
    amount: number;
    timestamp: string;
    href: string;
  }> = [];

  for (const s of recentSalesRaw as any[]) {
    activities.push({
      id: `sale-${s._id}`,
      type: "SALE",
      label: s.invoiceType === "EQUIPMENT_RENTAL" ? "Rental Bill" : "Sale",
      title: `Invoice ${s.invoiceNumber}`,
      subtitle: `${s.customerSnapshot?.name || "Walk-in Customer"} • ${s.payment?.method || "CASH"}`,
      amount: round2(s.grandTotal || 0),
      timestamp: new Date(s.invoiceDate).toISOString(),
      href: `/billing/${s._id.toString()}`,
    });
  }

  for (const cp of recentCustPayRaw as any[]) {
    const isAdv = cp.paymentType === "ADVANCE_DEPOSIT";
    activities.push({
      id: `cp-${cp._id}`,
      type: isAdv ? "ADVANCE_DEPOSIT" : "CUSTOMER_PAYMENT",
      label: isAdv ? "Advance Deposit" : "Customer Payment",
      title: `${cp.paymentNumber}`,
      subtitle: `${cp.customerSnapshot?.name || "Customer"} • ${cp.paymentMethod}`,
      amount: round2(cp.amount || 0),
      timestamp: new Date(cp.paymentDate).toISOString(),
      href: `/customers/${cp.customerId.toString()}`,
    });
  }

  for (const p of recentPurchasesRaw as any[]) {
    activities.push({
      id: `pur-${p._id}`,
      type: "PURCHASE",
      label: "Purchase",
      title: `Purchase ${p.purchaseNumber}`,
      subtitle: `${p.supplierSnapshot?.name || "Supplier"} • ${p.status.replace(/_/g, " ")}`,
      amount: round2(p.grandTotal || 0),
      timestamp: new Date(p.purchaseDate).toISOString(),
      href: `/purchases/${p._id.toString()}`,
    });
  }

  for (const sp of recentSupPayRaw as any[]) {
    activities.push({
      id: `sp-${sp._id}`,
      type: "SUPPLIER_PAYMENT",
      label: "Supplier Payment",
      title: `${sp.paymentNumber}`,
      subtitle: `${sp.supplierSnapshot?.name || "Supplier"} • ${sp.paymentMethod}`,
      amount: round2(sp.amount || 0),
      timestamp: new Date(sp.paymentDate).toISOString(),
      href: sp.supplierId ? `/suppliers/${sp.supplierId.toString()}` : "/suppliers",
    });
  }

  for (const ex of recentExpensesRaw as any[]) {
    activities.push({
      id: `exp-${ex._id}`,
      type: "EXPENSE",
      label: "Expense",
      title: `${ex.categoryName} (${ex.expenseNumber})`,
      subtitle: `${ex.description || "Expense"} • ${ex.paymentMethod}`,
      amount: round2(ex.amount || 0),
      timestamp: new Date(ex.expenseDate).toISOString(),
      href: "/expenses",
    });
  }

  for (const r of recentRentalsRaw as any[]) {
    const dt = r.status === "RETURNED" && r.returnDate ? r.returnDate : r.issueDate;
    activities.push({
      id: `rnt-${r._id}`,
      type: "RENTAL",
      label: r.status === "RETURNED" ? "Rental Returned" : "Rental Issued",
      title: `Rental ${r.rentalNumber}`,
      subtitle: `${r.customerName} • ${
        r.items?.length ? `${r.items.length} item(s)` : "Equipment"
      }`,
      amount: round2(r.status === "RETURNED" ? r.totalAmount || 0 : r.dailyRate || 0),
      timestamp: new Date(dt).toISOString(),
      href: "/rentals",
    });
  }

  activities.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  return {
    business: {
      shopName: settings?.businessProfile?.shopName || "KASI Agri Agencies",
      financialYear: computeFinancialYearLabel(
        settings?.preferences?.financialYearStartMonth || 4,
        todayYmd
      ),
    },
    permissions,
    dateRange: {
      period: selectedRange.period,
      startDate: selectedRange.startYmd,
      endDate: selectedRange.endYmd,
    },
    cards: {
      todaySales: permissions.sales && todaySalesAgg ? todaySalesAgg.totalSales : null,
      todayInvoiceCount: permissions.sales && todaySalesAgg ? todaySalesAgg.invoiceCount : null,
      todayOutstanding: permissions.sales && todaySalesAgg ? todaySalesAgg.outstandingAmount : null,
      periodSales: permissions.sales && periodSalesAgg ? periodSalesAgg.totalSales : null,
      periodInvoiceCount: permissions.sales && periodSalesAgg ? periodSalesAgg.invoiceCount : null,
      periodOutstanding: permissions.sales && periodSalesAgg ? periodSalesAgg.outstandingAmount : null,
      monthlySales: permissions.sales && monthlySalesAgg ? monthlySalesAgg.totalSales : null,
      retailStockByUnit: permissions.inventory && inventoryOverview ? inventoryOverview.stockByUnit || [] : null,
      retailActiveProducts: permissions.inventory && inventoryOverview ? inventoryOverview.totalActiveProducts : null,
      customerOutstandingBalance: permissions.customers ? round2(custStats.outstandingBalance) : null,
      customerAvailableAdvance: permissions.customers ? round2(custStats.availableAdvance) : null,
      supplierOutstandingBalance: permissions.suppliers ? round2(supStats.outstandingBalance) : null,
      todayExpenses: permissions.expenses ? round2(todayExpenseAgg[0]?.total || 0) : null,
      cashbookBalance:
        permissions.cashbook && cashbookSnapshot
          ? round2(cashbookSnapshot.fullSummary.closingBalances.total)
          : null,
    },
    salesOverview:
      permissions.sales && todaySalesAgg && weeklySalesAgg && monthlySalesAgg && periodSalesAgg
        ? {
            daily: todaySalesAgg,
            weekly: weeklySalesAgg,
            monthly: monthlySalesAgg,
            selectedPeriod: periodSalesAgg,
          }
        : null,
    inventoryOverview:
      permissions.inventory && inventoryOverview
        ? {
            totalActiveProducts: inventoryOverview.totalActiveProducts,
            lowStockCount: inventoryOverview.lowStockCount,
            outOfStockCount: inventoryOverview.outOfStockCount,
            nearExpiryBatchesCount: inventoryOverview.nearExpiryBatchesCount,
            expiredBatchesCount: inventoryOverview.expiredBatchesCount,
            totalInventoryValuation: inventoryOverview.totalInventoryValuation,
            stockByUnit: inventoryOverview.stockByUnit || [],
          }
        : null,
    customerOverview: permissions.customers
      ? {
          totalCustomers: custStats.totalCustomers,
          activeCustomers: custStats.activeCustomers,
          outstandingBalance: round2(custStats.outstandingBalance),
          availableAdvance: round2(custStats.availableAdvance),
        }
      : null,
    supplierOverview:
      permissions.suppliers || permissions.purchases
        ? {
            totalSuppliers: permissions.suppliers ? supStats.totalSuppliers : null,
            activeSuppliers: permissions.suppliers ? supStats.activeSuppliers : null,
            outstandingBalance: permissions.suppliers ? round2(supStats.outstandingBalance) : null,
            pendingReceiptsCount: permissions.purchases ? pendingPurchasesCount : null,
            recentPurchases: permissions.purchases
              ? (recentPurchasesRaw as any[]).map((p) => ({
                  id: p._id.toString(),
                  purchaseNumber: p.purchaseNumber,
                  supplierName: p.supplierSnapshot?.name || "Supplier",
                  grandTotal: round2(p.grandTotal || 0),
                  status: p.status,
                  purchaseDate: new Date(p.purchaseDate).toISOString(),
                }))
              : [],
          }
        : null,
    cashbookOverview:
      permissions.cashbook && cashbookSnapshot
        ? {
            cashBalance: round2(cashbookSnapshot.fullSummary.closingBalances.cash),
            upiBalance: round2(cashbookSnapshot.fullSummary.closingBalances.upi),
            bankBalance: round2(cashbookSnapshot.fullSummary.closingBalances.bank),
            totalBalance: round2(cashbookSnapshot.fullSummary.closingBalances.total),
            todayInflow: round2(cashbookSnapshot.todaySummary.periodInflows.total),
            todayOutflow: round2(cashbookSnapshot.todaySummary.periodOutflows.total),
            todayExpenses: round2(todayExpenseAgg[0]?.total || 0),
            periodInflow: round2(cashbookSnapshot.periodSummary.periodInflows.total),
            periodOutflow: round2(cashbookSnapshot.periodSummary.periodOutflows.total),
            periodExpenses: round2(periodExpenseAgg[0]?.total || 0),
            recentTransactions: cashbookSnapshot.recentEntries.map((t) => ({
              id: t.id,
              date: t.date,
              reference: t.reference,
              description: t.description,
              paymentMethod: t.paymentMethod,
              inflow: t.inflow,
              outflow: t.outflow,
            })),
          }
        : null,
    recentActivity: activities.slice(0, 12),
    unifiedKpis: {
      salesAmount:
        permissions.sales && periodProductSalesAgg
          ? periodProductSalesAgg.totalSales
          : null,
      salesBills:
        permissions.sales && periodProductSalesAgg
          ? periodProductSalesAgg.invoiceCount
          : null,
      rentalCharges: permissions.rentals
        ? round2(rentalReturnedAgg?.[0]?.totalCharges || 0)
        : null,
      rentalsIssued: permissions.rentals ? rentalIssuedCount : null,
      rentalReturns: permissions.rentals
        ? rentalReturnedAgg?.[0]?.count || 0
        : null,
      amountCollected:
        permissions.sales && periodAllSalesAgg
          ? round2(
              periodAllSalesAgg.cashAmount +
                periodAllSalesAgg.upiAmount +
                Number(periodCustPayCollectedAgg?.[0]?.total || 0)
            )
          : null,
      salesOutstanding: permissions.sales
        ? round2(liveProductOutstandingAgg?.[0]?.total || 0)
        : null,
      rentalOutstanding: permissions.rentals
        ? round2(liveRentalOutstandingAgg?.[0]?.total || 0)
        : null,
      retailStockByUnit:
        permissions.inventory && inventoryOverview
          ? inventoryOverview.stockByUnit || []
          : null,
      retailActiveProducts:
        permissions.inventory && inventoryOverview
          ? inventoryOverview.totalActiveProducts
          : null,
      activeRentals: permissions.rentals ? activeRentalsCount : null,
    },
    recentProductBills: permissions.sales
      ? (recentProductBillsRaw as any[]).map((s) => ({
          _id: s._id.toString(),
          invoiceNumber: s.invoiceNumber,
          invoiceDate: new Date(s.invoiceDate).toISOString(),
          customerName: s.customerSnapshot?.name || "Walk-in Buyer",
          isWalkIn: Boolean(s.isWalkIn),
          grandTotal: round2(s.grandTotal || 0),
          outstandingAmount: round2(s.outstandingAmount || 0),
        }))
      : [],
    recentRentalActivity: permissions.rentals
      ? (recentRentalsRaw as any[]).map((r) => ({
          _id: r._id.toString(),
          rentalNumber: r.rentalNumber,
          customerName: r.customerName || "Customer",
          status: r.status as "ACTIVE" | "RETURNED",
          itemCount: Array.isArray(r.items) && r.items.length > 0 ? r.items.length : 1,
          amount: round2(r.status === "RETURNED" ? r.totalAmount || 0 : r.dailyRate || 0),
          timestamp: new Date(
            r.status === "RETURNED" && r.returnDate ? r.returnDate : r.issueDate
          ).toISOString(),
        }))
      : [],
  };
}
