import { owedSatang } from "./due.ts";
import { type InstallmentStatus, MAX_PRINCIPAL_SATANG } from "./schedule.ts";

/** The largest single payment accepted: the same cap as a loan's principal. Bigger sums can be split. */
export const MAX_PAYMENT_SATANG = MAX_PRINCIPAL_SATANG;

/** What allocation needs to know about an instalment. */
export type AllocInput = { id: number; seq: number; amountSatang: number; paidSatang: number };

export type Allocation = { installmentId: number; seq: number; amountSatang: number };

export type AllocationResult = {
  allocations: Allocation[];
  /** Money left after the final instalment was paid in full. */
  overpaidSatang: number;
};

/**
 * Splits an approved payment across a loan's instalments: oldest unpaid (lowest `seq`) first, topping up a part-paid
 * one before moving on. Whatever is left after the final instalment is `overpaidSatang`, for the admin to deal with.
 * Pure: the caller writes the allocations and updates the instalments.
 */
export function allocatePayment(installments: readonly AllocInput[], amountSatang: number): AllocationResult {
  if (!Number.isSafeInteger(amountSatang) || amountSatang <= 0) {
    throw new RangeError(`payment must be positive whole satang, got ${amountSatang}`);
  }
  const allocations: Allocation[] = [];
  let left = amountSatang;
  for (const i of [...installments].sort((a, b) => a.seq - b.seq)) {
    if (left === 0) break;
    const take = Math.min(left, owedSatang(i));
    if (take === 0) continue;
    allocations.push({ installmentId: i.id, seq: i.seq, amountSatang: take });
    left -= take;
  }
  return { allocations, overpaidSatang: left };
}

/** Whether `amountSatang` is a payment the API accepts: positive whole satang, at most `MAX_PAYMENT_SATANG`. */
export function isValidPaymentAmount(amountSatang: number): boolean {
  return Number.isSafeInteger(amountSatang) && amountSatang > 0 && amountSatang <= MAX_PAYMENT_SATANG;
}

/** An instalment's status from how much of it has been paid. */
export function installmentStatus(amountSatang: number, paidSatang: number): InstallmentStatus {
  if (paidSatang >= amountSatang) return "paid";
  return paidSatang > 0 ? "partial" : "unpaid";
}
