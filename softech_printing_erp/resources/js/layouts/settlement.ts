/*
 * What becomes of a bill's total when money is handed over for it, in whole poisha. The server works out the same
 * figures (SalesInvoices::discountFor): money above the total is change, and a short payment leaves the rest either
 * forgiven or due. With no money at all the whole bill is due.
 */
import { poisha } from '../transfer/billMath.ts';

export type Rest = 'discount' | 'due';
export type Settlement = { paid: bigint; discount: bigint; due: bigint; change: bigint; short: bigint };

/** Null while what was typed is not an amount. An empty box is no money. */
export function settle(total: bigint, received: string, rest: Rest): Settlement | null {
    const given = received.trim() === '' ? 0n : poisha(received);
    if (given === null) return null;
    const paid = given > total ? total : given;
    // The part of the bill that was not paid, when some of it was: what there is a choice about.
    const short = paid > 0n ? total - paid : 0n;
    const discount = rest === 'discount' ? short : 0n;

    return { paid, discount, due: total - paid - discount, change: given - paid, short };
}
