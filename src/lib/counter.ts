import { connectDB } from "@/lib/db";
import { Counter } from "@/models/counter";

/**
 * Generates a collision-proof sequential document number using an atomic MongoDB Counter.
 * On first use for a prefix, seeds the counter from the highest existing document sequence
 * (via findMaxExistingSeq) without ever renumbering existing records.
 */
export async function getNextFormattedNumber(params: {
  prefix: string;
  padLength?: number;
  findMaxExistingSeq: () => Promise<number>;
}): Promise<string> {
  await connectDB();
  const { prefix, padLength = 4, findMaxExistingSeq } = params;

  const existingCounter = await Counter.findById(prefix).lean();
  if (!existingCounter) {
    const maxExisting = Math.max(0, Math.floor(await findMaxExistingSeq()));
    await Counter.findOneAndUpdate(
      { _id: prefix },
      { $setOnInsert: { seq: maxExisting } },
      { upsert: true, new: true }
    );
  }

  const updated = await Counter.findOneAndUpdate(
    { _id: prefix },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  );

  const seq = updated?.seq || 1;
  return `${prefix}${String(seq).padStart(padLength, "0")}`;
}

export function getYearMonthPrefix(base: string, date: Date = new Date()): string {
  const ym = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
  return `${base}-${ym}-`;
}

