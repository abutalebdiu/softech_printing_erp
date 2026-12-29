import { taka } from './jobs';
import type { Terms } from './PlanTerms';

export type PaymentState = 'pending' | 'paid' | 'rejected';
export type Locale = 'bn' | 'en';
export type TermDates = { starts_at: string | null; ends_at: string | null };
export type PaymentCoupon = { code: string; discount: string; list: string };
export type Payment = TermDates & { id: number; amount: string; reference: string; wallet: Wallet | null; sender: string | null; submitted_at: string; terms: Terms; coupon: PaymentCoupon | null };

export const walletNames = {
    bkash: { bn: 'বিকাশ', en: 'bKash' },
    nagad: { bn: 'নগদ', en: 'Nagad' },
    rocket: { bn: 'রকেট', en: 'Rocket' },
    upay: { bn: 'উপায়', en: 'Upay' },
};
export type Wallet = keyof typeof walletNames;

export const billingCopy = {
    bn: {
        title: 'প্ল্যান কেনা ও নবায়ন', review: 'পেমেন্ট যাচাই', plan: 'প্ল্যান বাছুন', reference: 'ট্রানজেকশন নম্বর (TrxID)',
        wallet: 'কোন অ্যাপে পাঠিয়েছেন', chooseWallet: 'অ্যাপ বাছুন', sender: 'যে নম্বর থেকে পাঠিয়েছেন', senderHint: 'যেমন 01XXXXXXXXX',
        choose: 'একটি প্ল্যান বাছুন', noPlans: 'এখন কেনার জন্য কোনো প্ল্যান পাওয়া যাচ্ছে না।',
        instruction: 'টাকা পাঠানোর পর অ্যাপে বা SMS-এ যে TrxID পেয়েছেন সেটি লিখুন।',
        submit: 'যাচাইয়ের জন্য পাঠান', pending: 'যাচাইয়ের অপেক্ষায়', paid: 'অনুমোদিত', rejected: 'বাতিল',
        pendingNote: 'একটি পেমেন্ট যাচাইয়ের অপেক্ষায় আছে। সিদ্ধান্ত নিচে দেখা যাবে।',
        next: 'পরের প্ল্যানের মেয়াদ', starts: 'শুরু', ends: 'শেষ', history: 'পেমেন্টের তালিকা',
        back: 'দোকানের প্ল্যানে ফিরুন', noPayments: 'এই তালিকায় কোনো পেমেন্ট নেই।',
        approve: 'অনুমোদন করুন', reject: 'বাতিল করুন', reviewAmount: 'যাচাই করা পরিমাণ (৳)',
        reviewed: 'পেমেন্ট রেকর্ডে প্রেরকের নম্বর, ট্রানজেকশন নম্বর ও পুরো টাকার পরিমাণ মিলিয়েছি।',
        rejectPrompt: 'এই পেমেন্টের আবেদন বাতিল করবেন?',
        coupon: 'কুপন কোড (ঐচ্ছিক)', couponHint: 'কোড লিখে "প্রয়োগ করুন" চাপলে ছাড়ের পর কত টাকা দিতে হবে তা দেখা যাবে।', apply: 'প্রয়োগ করুন', applying: 'দেখা হচ্ছে…',
        clearCoupon: 'কুপন সরান', applyFirst: 'কুপন কোড লিখেছেন। আগে "প্রয়োগ করুন" চাপুন অথবা কোডটি মুছে দিন।', notForPlan: 'এই প্ল্যানে এই কুপন ব্যবহার করা যাবে না।',
        couponApplied: 'কুপন প্রয়োগ হয়েছে', listPrice: 'প্ল্যানের দাম', discount: 'কুপনের ছাড়', youPay: 'আপনাকে দিতে হবে', couponUsed: 'কুপন',
    },
    en: {
        title: 'Buy or renew a plan', review: 'Payment review', plan: 'Plan', reference: 'Transaction number (TrxID)',
        wallet: 'App you paid with', chooseWallet: 'Choose an app', sender: 'Number you sent from', senderHint: 'For example 01XXXXXXXXX',
        choose: 'Choose a plan', noPlans: 'There are no plans available to buy.',
        instruction: 'After sending the money, enter the TrxID shown in the app or the SMS.',
        submit: 'Send for review', pending: 'Awaiting review', paid: 'Approved', rejected: 'Rejected',
        pendingNote: 'A payment is awaiting review. Its status will appear below.',
        next: 'Next subscription term', starts: 'Starts', ends: 'Ends', history: 'Payment history',
        back: 'Back to shop plans', noPayments: 'There are no payments in this list.',
        approve: 'Approve', reject: 'Reject', reviewAmount: 'Verified amount (BDT)',
        reviewed: 'I matched the sender number, transaction number, and full amount against the payment record.',
        rejectPrompt: 'Reject this payment request?',
        coupon: 'Coupon code (optional)', couponHint: 'Enter the code and press Apply to see how much you pay after the discount.', apply: 'Apply', applying: 'Checking…',
        clearCoupon: 'Remove coupon', applyFirst: 'You typed a coupon code. Press Apply first, or clear the code.', notForPlan: 'This coupon cannot be used on this plan.',
        couponApplied: 'Coupon applied', listPrice: 'Plan price', discount: 'Coupon discount', youPay: 'You pay', couponUsed: 'Coupon',
    },
};

export const billingInput = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3';

export function billingAmount(amount: string, locale: Locale): string {
    return taka(amount, locale);
}

export function billingDate(value: string, locale: Locale): string {
    return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka',
    }).format(new Date(value.replace(' ', 'T') + 'Z'));
}

export function SenderLine({ payment, locale }: { payment: Payment; locale: Locale }) {
    if (!payment.wallet || !payment.sender) return null;

    return <p className="break-all text-sm text-slate-700">{walletNames[payment.wallet][locale]} · <span dir="ltr">{payment.sender}</span></p>;
}

export function TermPeriod({ dates, locale }: { dates: TermDates; locale: Locale }) {
    if (!dates.starts_at || !dates.ends_at) return null;
    const labels = billingCopy[locale];

    return (
        <div className="mt-2 text-sm text-slate-700">
            <p>{labels.starts} · {billingDate(dates.starts_at, locale)}</p>
            <p>{labels.ends} · {billingDate(dates.ends_at, locale)}</p>
        </div>
    );
}

export function CouponLine({ coupon, locale }: { coupon: PaymentCoupon | null; locale: Locale }) {
    if (!coupon) return null;
    const labels = billingCopy[locale];

    return <p className="break-words text-sm text-slate-700">{labels.couponUsed} {coupon.code} · {labels.listPrice} {billingAmount(coupon.list, locale)} · {labels.discount} −{billingAmount(coupon.discount, locale)}</p>;
}
