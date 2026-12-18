import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { getNextFormattedNumber, getYearMonthPrefix } from "@/lib/counter";
import { Expense, IExpenseDocument } from "@/models/expense";
import {
  ExpenseCategory,
  IExpenseCategoryDocument,
  DEFAULT_EXPENSE_CATEGORIES,
} from "@/models/expense-category";
import { AuditLog } from "@/models/audit-log";
import type { SafeUser } from "@/types/auth";
import type {
  IExpenseCategoryInput,
  IExpenseCreateInput,
  IExpenseUpdateInput,
  IExpenseFilter,
  IExpenseSummary,
  IExpense,
  IExpenseCategory,
} from "@/types/expense";

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Ensures default expense categories exist in the database.
 */
export async function ensureDefaultCategories(): Promise<void> {
  await connectDB();
  const count = await ExpenseCategory.countDocuments();
  if (count === 0) {
    const toInsert = DEFAULT_EXPENSE_CATEGORIES.map((cat) => ({
      name: cat.name,
      description: cat.description,
      isActive: true,
    }));
    await ExpenseCategory.insertMany(toInsert);
  }
}

/**
 * List expense categories with active status and aggregated usage counts.
 */
export async function getExpenseCategories(
  includeInactive: boolean = false
): Promise<IExpenseCategory[]> {
  await connectDB();
  await ensureDefaultCategories();

  const filter = includeInactive ? {} : { isActive: true };
  const categories = await ExpenseCategory.find(filter).sort({ name: 1 }).lean();

  // Aggregate active expense totals per category
  const aggregates = await Expense.aggregate([
    { $match: { status: "RECORDED" } },
    {
      $group: {
        _id: "$categoryId",
        count: { $sum: 1 },
        totalAmount: { $sum: "$amount" },
      },
    },
  ]);

  const statsMap = new Map<string, { count: number; totalAmount: number }>();
  for (const agg of aggregates) {
    if (agg._id) {
      statsMap.set(agg._id.toString(), {
        count: agg.count,
        totalAmount: round2(agg.totalAmount),
      });
    }
  }

  return categories.map((cat: any) => {
    const stats = statsMap.get(cat._id.toString()) || { count: 0, totalAmount: 0 };
    return {
      _id: cat._id.toString(),
      name: cat.name,
      description: cat.description || "",
      isActive: cat.isActive,
      expenseCount: stats.count,
      totalAmount: stats.totalAmount,
      createdAt: cat.createdAt ? new Date(cat.createdAt).toISOString() : "",
      updatedAt: cat.updatedAt ? new Date(cat.updatedAt).toISOString() : "",
    };
  });
}

/**
 * Create a new expense category.
 */
export async function createExpenseCategory(
  input: IExpenseCategoryInput,
  user: SafeUser
): Promise<IExpenseCategory> {
  await connectDB();

  const trimmedName = input.name.trim();
  const existing = await ExpenseCategory.findOne({
    name: { $regex: new RegExp(`^${trimmedName}$`, "i") },
  });

  if (existing) {
    throw new Error(`Expense category '${trimmedName}' already exists`);
  }

  const category = await ExpenseCategory.create({
    name: trimmedName,
    description: input.description?.trim() || "",
    isActive: input.isActive !== undefined ? input.isActive : true,
  });

  await AuditLog.create({
    userId: new mongoose.Types.ObjectId(user.id),
    userName: user.name,
    action: "EXPENSE_CATEGORY_CREATED",
    details: {
      categoryId: category._id.toString(),
      name: category.name,
    },
    timestamp: new Date().toISOString(),
  });

  return {
    _id: category._id.toString(),
    name: category.name,
    description: category.description,
    isActive: category.isActive,
    expenseCount: 0,
    totalAmount: 0,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

/**
 * Update an existing expense category.
 */
export async function updateExpenseCategory(
  id: string,
  input: Partial<IExpenseCategoryInput>,
  user: SafeUser
): Promise<IExpenseCategory> {
  await connectDB();

  const category = await ExpenseCategory.findById(id);
  if (!category) {
    throw new Error("Expense category not found");
  }

  if (input.name && input.name.trim() !== category.name) {
    const trimmedName = input.name.trim();
    const existing = await ExpenseCategory.findOne({
      _id: { $ne: category._id },
      name: { $regex: new RegExp(`^${trimmedName}$`, "i") },
    });
    if (existing) {
      throw new Error(`Expense category '${trimmedName}' already exists`);
    }
    category.name = trimmedName;
  }

  if (input.description !== undefined) {
    category.description = input.description.trim();
  }

  if (input.isActive !== undefined) {
    category.isActive = input.isActive;
  }

  await category.save();

  await AuditLog.create({
    userId: new mongoose.Types.ObjectId(user.id),
    userName: user.name,
    action: "EXPENSE_CATEGORY_UPDATED",
    details: {
      categoryId: category._id.toString(),
      name: category.name,
      isActive: category.isActive,
    },
    timestamp: new Date().toISOString(),
  });

  return {
    _id: category._id.toString(),
    name: category.name,
    description: category.description,
    isActive: category.isActive,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

/**
 * Safely delete an expense category.
 * Prevents deletion if any expense records reference it; advises deactivation instead.
 */
export async function deleteExpenseCategory(id: string): Promise<void> {
  await connectDB();

  const category = await ExpenseCategory.findById(id);
  if (!category) {
    throw new Error("Expense category not found");
  }

  const inUseCount = await Expense.countDocuments({ categoryId: category._id });
  if (inUseCount > 0) {
    throw new Error(
      `Cannot delete category '${category.name}' because it is in use by ${inUseCount} expense record(s). Deactivate the category instead.`
    );
  }

  await ExpenseCategory.findByIdAndDelete(id);
}

/**
 * Generates sequential collision-proof expense number (EXP-YYYYMM-XXXX)
 */
export async function generateExpenseNumber(_session?: mongoose.ClientSession): Promise<string> {
  const prefix = getYearMonthPrefix("EXP");
  return getNextFormattedNumber({
    prefix,
    findMaxExistingSeq: async () => {
      const lastExpense = await Expense.findOne(
        { expenseNumber: { $regex: `^${prefix}` } },
        { expenseNumber: 1 }
      )
        .sort({ expenseNumber: -1 })
        .lean();
      if (!lastExpense?.expenseNumber) return 0;
      const parts = lastExpense.expenseNumber.split("-");
      const lastSeq = parseInt(parts[parts.length - 1], 10);
      return isNaN(lastSeq) ? 0 : lastSeq;
    },
  });
}

/**
 * Record a new daily business expense.
 */
export async function createExpense(
  input: IExpenseCreateInput,
  user: SafeUser
): Promise<IExpenseDocument> {
  await connectDB();

  const category = await ExpenseCategory.findById(input.categoryId);
  if (!category) {
    throw new Error("Invalid expense category: Category not found");
  }
  if (!category.isActive) {
    throw new Error(`Expense category '${category.name}' is inactive and cannot receive new expenses`);
  }

  const amount = round2(input.amount);
  if (amount <= 0) {
    throw new Error("Expense amount must be greater than zero");
  }

  const expenseDate = input.expenseDate ? new Date(input.expenseDate) : new Date();
  const expenseNumber = await generateExpenseNumber();

  const session = await mongoose.startSession();
  let createdExpense: IExpenseDocument | null = null;
  try {
    await session.withTransaction(async () => {
      const [expense] = await Expense.create(
        [
          {
            expenseNumber,
            expenseDate,
            categoryId: category._id,
            categoryName: category.name,
            description: input.description.trim(),
            amount,
            paymentMethod: input.paymentMethod,
            paymentReference: input.paymentReference?.trim() || "",
            paidTo: input.paidTo?.trim() || "",
            notes: input.notes?.trim() || "",
            attachmentUrl: input.attachmentUrl?.trim() || "",
            status: "RECORDED",
            createdById: new mongoose.Types.ObjectId(user.id),
            createdByName: user.name,
            auditHistory: [],
          },
        ],
        { session }
      );

      await AuditLog.create(
        [
          {
            userId: new mongoose.Types.ObjectId(user.id),
            userName: user.name,
            action: "EXPENSE_CREATED",
            details: {
              expenseId: expense._id.toString(),
              expenseNumber: expense.expenseNumber,
              amount: expense.amount,
              categoryName: category.name,
              paymentMethod: expense.paymentMethod,
            },
            timestamp: new Date().toISOString(),
          },
        ],
        { session }
      );

      createdExpense = expense;
    });
  } finally {
    await session.endSession();
  }

  return createdExpense!;
}

/**
 * Edit an existing expense with required reason and full audit trail preservation.
 */
export async function updateExpense(
  id: string,
  input: IExpenseUpdateInput,
  user: SafeUser
): Promise<IExpenseDocument> {
  await connectDB();

  const expense = await Expense.findById(id);
  if (!expense) {
    throw new Error("Expense record not found");
  }
  if (expense.status === "REVERSED") {
    throw new Error("Cannot edit a reversed expense record");
  }

  const reason = input.reason.trim();
  if (!reason || reason.length < 3) {
    throw new Error("A valid reason is required to modify this financial expense record");
  }

  // Snapshot current state for audit history
  const previousData = {
    expenseDate: expense.expenseDate,
    categoryId: expense.categoryId,
    categoryName: expense.categoryName,
    description: expense.description,
    amount: expense.amount,
    paymentMethod: expense.paymentMethod,
    paymentReference: expense.paymentReference,
    paidTo: expense.paidTo,
    notes: expense.notes,
  };

  if (input.categoryId && input.categoryId !== expense.categoryId.toString()) {
    const category = await ExpenseCategory.findById(input.categoryId);
    if (!category) {
      throw new Error("Target expense category not found");
    }
    expense.categoryId = category._id;
    expense.categoryName = category.name;
  }

  if (input.expenseDate) {
    expense.expenseDate = new Date(input.expenseDate);
  }
  if (input.description) {
    expense.description = input.description.trim();
  }
  if (input.amount !== undefined) {
    const amt = round2(input.amount);
    if (amt <= 0) throw new Error("Amount must be greater than zero");
    expense.amount = amt;
  }
  if (input.paymentMethod) {
    expense.paymentMethod = input.paymentMethod;
  }
  if (input.paymentReference !== undefined) {
    expense.paymentReference = input.paymentReference.trim();
  }
  if (input.paidTo !== undefined) {
    expense.paidTo = input.paidTo.trim();
  }
  if (input.notes !== undefined) {
    expense.notes = input.notes.trim();
  }
  if (input.attachmentUrl !== undefined) {
    expense.attachmentUrl = input.attachmentUrl.trim();
  }

  expense.auditHistory.push({
    editedAt: new Date(),
    editedById: new mongoose.Types.ObjectId(user.id),
    editedByName: user.name,
    reason,
    previousData,
  });

  await expense.save();

  await AuditLog.create({
    userId: new mongoose.Types.ObjectId(user.id),
    userName: user.name,
    action: "EXPENSE_UPDATED",
    details: {
      expenseId: expense._id.toString(),
      expenseNumber: expense.expenseNumber,
      reason,
      newAmount: expense.amount,
    },
    timestamp: new Date().toISOString(),
  });

  return expense;
}

/**
 * Reverses an expense record with mandatory reason.
 * Financial records are NEVER silently deleted.
 */
export async function reverseExpense(
  id: string,
  reason: string,
  user: SafeUser
): Promise<IExpenseDocument> {
  await connectDB();

  const trimmedReason = reason.trim();
  if (!trimmedReason || trimmedReason.length < 5) {
    throw new Error("A detailed reversal reason (at least 5 characters) is required");
  }

  const expense = await Expense.findOneAndUpdate(
    { _id: id, status: "RECORDED" },
    {
      $set: {
        status: "REVERSED",
        reversal: {
          reason: trimmedReason,
          reversedAt: new Date(),
          reversedById: new mongoose.Types.ObjectId(user.id),
          reversedByName: user.name,
        },
      },
    },
    { new: true }
  );

  if (!expense) {
    const existing = await Expense.findById(id);
    if (!existing) throw new Error("Expense record not found");
    if (existing.status === "REVERSED") throw new Error("Expense record is already reversed");
    throw new Error("Failed to reverse expense");
  }

  await AuditLog.create({
    userId: new mongoose.Types.ObjectId(user.id),
    userName: user.name,
    action: "EXPENSE_REVERSED",
    details: {
      expenseId: expense._id.toString(),
      expenseNumber: expense.expenseNumber,
      amount: expense.amount,
      reason: trimmedReason,
    },
    timestamp: new Date().toISOString(),
  });

  return expense;
}

/**
 * Fetch a single expense by ID with full details.
 */
export async function getExpenseById(id: string): Promise<IExpense | null> {
  await connectDB();
  const expense = await Expense.findById(id).lean();
  if (!expense) return null;

  return {
    _id: (expense as any)._id.toString(),
    expenseNumber: (expense as any).expenseNumber,
    expenseDate: new Date((expense as any).expenseDate).toISOString(),
    categoryId: (expense as any).categoryId.toString(),
    categoryName: (expense as any).categoryName,
    description: (expense as any).description,
    amount: (expense as any).amount,
    paymentMethod: (expense as any).paymentMethod,
    paymentReference: (expense as any).paymentReference || "",
    paidTo: (expense as any).paidTo || "",
    notes: (expense as any).notes || "",
    attachmentUrl: (expense as any).attachmentUrl || "",
    status: (expense as any).status,
    reversal: (expense as any).reversal
      ? {
          reason: (expense as any).reversal.reason,
          reversedAt: new Date((expense as any).reversal.reversedAt).toISOString(),
          reversedById: (expense as any).reversal.reversedById.toString(),
          reversedByName: (expense as any).reversal.reversedByName,
        }
      : undefined,
    auditHistory: ((expense as any).auditHistory || []).map((h: any) => ({
      editedAt: new Date(h.editedAt).toISOString(),
      editedById: h.editedById.toString(),
      editedByName: h.editedByName,
      reason: h.reason,
      previousData: h.previousData,
    })),
    createdById: (expense as any).createdById.toString(),
    createdByName: (expense as any).createdByName,
    createdAt: new Date((expense as any).createdAt).toISOString(),
    updatedAt: new Date((expense as any).updatedAt).toISOString(),
  };
}

/**
 * Filtered, paginated listing of expenses.
 */
export async function getExpenses(filter: IExpenseFilter): Promise<{
  expenses: IExpense[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  analytics: {
    recordedTotal: number;
    recordedCount: number;
    reversedCount: number;
    categoryBreakdown: Array<{
      categoryId: string;
      categoryName: string;
      totalAmount: number;
      count: number;
      percentage: number;
    }>;
    paymentMethodBreakdown: Array<{
      paymentMethod: string;
      totalAmount: number;
      count: number;
    }>;
  };
}> {
  await connectDB();

  const query: any = {};

  if (filter.search && filter.search.trim()) {
    const s = filter.search.trim();
    query.$or = [
      { expenseNumber: { $regex: s, $options: "i" } },
      { description: { $regex: s, $options: "i" } },
      { paidTo: { $regex: s, $options: "i" } },
      { paymentReference: { $regex: s, $options: "i" } },
      { categoryName: { $regex: s, $options: "i" } },
    ];
  }

  if (filter.categoryId) {
    query.categoryId = new mongoose.Types.ObjectId(filter.categoryId);
  }

  if (filter.paymentMethod) {
    query.paymentMethod = filter.paymentMethod;
  }

  if (filter.status) {
    query.status = filter.status;
  }

  if (filter.createdById) {
    query.createdById = new mongoose.Types.ObjectId(filter.createdById);
  }

  if (filter.startDate || filter.endDate) {
    query.expenseDate = {};
    if (filter.startDate) {
      query.expenseDate.$gte = /^\d{4}-\d{2}-\d{2}$/.test(filter.startDate.trim())
        ? new Date(`${filter.startDate.trim()}T00:00:00.000+05:30`)
        : new Date(filter.startDate);
    }
    if (filter.endDate) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(filter.endDate.trim())) {
        query.expenseDate.$lte = new Date(`${filter.endDate.trim()}T23:59:59.999+05:30`);
      } else {
        const eod = new Date(filter.endDate);
        eod.setHours(23, 59, 59, 999);
        query.expenseDate.$lte = eod;
      }
    }
  }

  const sortSpec: Record<string, 1 | -1> =
    filter.sortBy === "date_asc"
      ? { expenseDate: 1, createdAt: 1 }
      : filter.sortBy === "amount_desc"
        ? { amount: -1, expenseDate: -1 }
        : filter.sortBy === "amount_asc"
          ? { amount: 1, expenseDate: -1 }
          : { expenseDate: -1, createdAt: -1 };

  const page = filter.page && filter.page > 0 ? filter.page : 1;
  const limit = filter.limit && filter.limit > 0 ? filter.limit : 20;
  const skip = (page - 1) * limit;

  // Recorded totals exclude REVERSED expenses
  const recordedQuery = filter.status ? query : { ...query, status: "RECORDED" };

  const [expenses, total, facetAgg, reversedCount] = await Promise.all([
    Expense.find(query).sort(sortSpec).skip(skip).limit(limit).lean(),
    Expense.countDocuments(query),
    filter.status === "REVERSED"
      ? Promise.resolve([])
      : Expense.aggregate([
          { $match: recordedQuery },
          {
            $facet: {
              totals: [{ $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } }],
              byCategory: [
                {
                  $group: {
                    _id: { categoryId: "$categoryId", categoryName: "$categoryName" },
                    totalAmount: { $sum: "$amount" },
                    count: { $sum: 1 },
                  },
                },
                { $sort: { totalAmount: -1 } },
              ],
              byMethod: [
                {
                  $group: {
                    _id: "$paymentMethod",
                    totalAmount: { $sum: "$amount" },
                    count: { $sum: 1 },
                  },
                },
                { $sort: { totalAmount: -1 } },
              ],
            },
          },
        ]),
    Expense.countDocuments({ ...query, status: "REVERSED" }),
  ]);

  const facet = facetAgg[0] || { totals: [], byCategory: [], byMethod: [] };
  const recordedTotal = round2(facet.totals[0]?.total || 0);
  const recordedCount = facet.totals[0]?.count || 0;

  const categoryBreakdown = (facet.byCategory || []).map((c: any) => ({
    categoryId: c._id.categoryId.toString(),
    categoryName: c._id.categoryName,
    totalAmount: round2(c.totalAmount),
    count: c.count,
    percentage: recordedTotal > 0 ? round2((c.totalAmount / recordedTotal) * 100) : 0,
  }));

  const paymentMethodBreakdown = (facet.byMethod || []).map((m: any) => ({
    paymentMethod: m._id || "OTHER",
    totalAmount: round2(m.totalAmount),
    count: m.count,
  }));

  const mapped: IExpense[] = expenses.map((e: any) => ({
    _id: e._id.toString(),
    expenseNumber: e.expenseNumber,
    expenseDate: new Date(e.expenseDate).toISOString(),
    categoryId: e.categoryId.toString(),
    categoryName: e.categoryName,
    description: e.description,
    amount: e.amount,
    paymentMethod: e.paymentMethod,
    paymentReference: e.paymentReference || "",
    paidTo: e.paidTo || "",
    notes: e.notes || "",
    attachmentUrl: e.attachmentUrl || "",
    status: e.status,
    reversal: e.reversal
      ? {
          reason: e.reversal.reason,
          reversedAt: new Date(e.reversal.reversedAt).toISOString(),
          reversedById: e.reversal.reversedById.toString(),
          reversedByName: e.reversal.reversedByName,
        }
      : undefined,
    auditHistory: (e.auditHistory || []).map((h: any) => ({
      editedAt: new Date(h.editedAt).toISOString(),
      editedById: h.editedById.toString(),
      editedByName: h.editedByName,
      reason: h.reason,
      previousData: h.previousData,
    })),
    createdById: e.createdById.toString(),
    createdByName: e.createdByName,
    createdAt: new Date(e.createdAt).toISOString(),
    updatedAt: new Date(e.updatedAt).toISOString(),
  }));

  return {
    expenses: mapped,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    analytics: {
      recordedTotal,
      recordedCount,
      reversedCount,
      categoryBreakdown,
      paymentMethodBreakdown,
    },
  };
}

/**
 * Summary calculations: daily, monthly, yearly, category breakdown, recent expenses.
 */
export async function getExpenseSummary(
  startDate?: string,
  endDate?: string
): Promise<IExpenseSummary> {
  await connectDB();

  const todayYmd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [y, m] = todayYmd.split("-").map(Number);
  const startOfToday = new Date(`${todayYmd}T00:00:00.000+05:30`);
  const endOfToday = new Date(`${todayYmd}T23:59:59.999+05:30`);
  const startOfMonth = new Date(`${y}-${String(m).padStart(2, "0")}-01T00:00:00.000+05:30`);
  const startOfYear = new Date(`${y}-01-01T00:00:00.000+05:30`);

  const [todayAgg, monthAgg, yearAgg, lifetimeAgg, catAgg, recent] = await Promise.all([
    Expense.aggregate([
      {
        $match: {
          status: "RECORDED",
          expenseDate: { $gte: startOfToday, $lte: endOfToday },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
    Expense.aggregate([
      { $match: { status: "RECORDED" } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    Expense.aggregate([
      {
        $match: {
          status: "RECORDED",
          expenseDate: { $gte: startOfMonth },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
    Expense.aggregate([
      { $match: { status: "RECORDED" } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    Expense.aggregate([
      {
        $match: {
          status: "RECORDED",
          expenseDate: { $gte: startOfYear },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
    Expense.aggregate([
      { $match: { status: "RECORDED" } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    Expense.aggregate([
      {
        $match: {
          status: "RECORDED",
          ...(startDate || endDate
            ? {
                expenseDate: {
                  ...(startDate ? { $gte: new Date(startDate) } : {}),
                  ...(endDate
                    ? {
                        $lte: (() => {
                          const e = new Date(endDate);
                          e.setHours(23, 59, 59, 999);
                          return e;
                        })(),
                      }
                    : {}),
                },
              }
            : { expenseDate: { $gte: startOfMonth } }),
        },
      },
      {
        $group: {
          _id: { categoryId: "$categoryId", categoryName: "$categoryName" },
          totalAmount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { totalAmount: -1 } },
    ]),
    Expense.find({ status: "RECORDED" })
      .sort({ expenseDate: -1, createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  const todayTotal = todayAgg[0] ? round2(todayAgg[0].total) : 0;
  const todayCount = todayAgg[0] ? todayAgg[0].count : 0;
  const monthTotal = monthAgg[0] ? round2(monthAgg[0].total) : 0;
  const monthCount = monthAgg[0] ? monthAgg[0].count : 0;
  const yearTotal = yearAgg[0] ? round2(yearAgg[0].total) : 0;
  const yearCount = yearAgg[0] ? yearAgg[0].count : 0;
  const lifetimeTotal = lifetimeAgg[0] ? round2(lifetimeAgg[0].total) : 0;
  const lifetimeCount = lifetimeAgg[0] ? lifetimeAgg[0].count : 0;

  const totalFilteredMonth = catAgg.reduce((acc, curr) => acc + curr.totalAmount, 0);

  const categoryBreakdown = catAgg.map((c) => ({
    categoryId: c._id.categoryId.toString(),
    categoryName: c._id.categoryName,
    totalAmount: round2(c.totalAmount),
    count: c.count,
    percentage:
      totalFilteredMonth > 0 ? round2((c.totalAmount / totalFilteredMonth) * 100) : 0,
  }));

  const recentExpenses: IExpense[] = recent.map((e: any) => ({
    _id: e._id.toString(),
    expenseNumber: e.expenseNumber,
    expenseDate: new Date(e.expenseDate).toISOString(),
    categoryId: e.categoryId.toString(),
    categoryName: e.categoryName,
    description: e.description,
    amount: e.amount,
    paymentMethod: e.paymentMethod,
    paymentReference: e.paymentReference || "",
    paidTo: e.paidTo || "",
    notes: e.notes || "",
    attachmentUrl: e.attachmentUrl || "",
    status: e.status,
    createdById: e.createdById.toString(),
    createdByName: e.createdByName,
    createdAt: new Date(e.createdAt).toISOString(),
    updatedAt: new Date(e.updatedAt).toISOString(),
  }));

  return {
    todayTotal,
    todayCount,
    monthTotal,
    monthCount,
    yearTotal,
    yearCount,
    lifetimeTotal,
    lifetimeCount,
    categoryBreakdown,
    recentExpenses,
  };
}

