import type { Terms } from './PlanTerms';

export type PaymentState = 'pending' | 'paid' | 'rejected';
export type Locale = 'bn' | 'en';
export type TermDates = { starts_at: string | null; ends_at: string | null };
export type Payment = TermDates & { id: number; amount: string; reference: string; submitted_at: string; terms: Terms };

export const billingCopy = {
    bn: {
        title: 'প্ল্যান কেনা ও নবায়ন', review: 'পেমেন্ট যাচাই', plan: 'প্ল্যান বাছুন', reference: 'পেমেন্ট রেফারেন্স',
        choose: 'একটি প্ল্যান বাছুন', noPlans: 'এখন কেনার জন্য কোনো প্ল্যান পাওয়া যাচ্ছে না।',
        instruction: 'নির্ধারিত মাধ্যমে পেমেন্ট করার পর লেনদেনের রেফারেন্স দিন।',
        submit: 'যাচাইয়ের জন্য পাঠান', pending: 'যাচাইয়ের অপেক্ষায়', paid: 'অনুমোদিত', rejected: 'বাতিল',
        pendingNote: 'একটি পেমেন্ট যাচাইয়ের অপেক্ষায় আছে। সিদ্ধান্ত নিচে দেখা যাবে।',
        next: 'পরের প্ল্যানের মেয়াদ', starts: 'শুরু', ends: 'শেষ', history: 'পেমেন্টের তালিকা',
        back: 'দোকানের প্ল্যানে ফিরুন', noPayments: 'এই তালিকায় কোনো পেমেন্ট নেই।',
        approve: 'অনুমোদন করুন', reject: 'বাতিল করুন', reviewAmount: 'যাচাই করা পরিমাণ (৳)',
        reviewed: 'পেমেন্ট রেকর্ডে দোকান, রেফারেন্স ও পুরো টাকার পরিমাণ মিলিয়েছি।',
        rejectPrompt: 'এই পেমেন্টের আবেদন বাতিল করবেন?',
    },
    en: {
        title: 'Buy or renew a plan', review: 'Payment review', plan: 'Plan', reference: 'Payment reference',
        choose: 'Choose a plan', noPlans: 'There are no plans available to buy.',
        instruction: 'Pay through the agreed channel and enter the transaction reference.',
        submit: 'Send for review', pending: 'Awaiting review', paid: 'Approved', rejected: 'Rejected',
        pendingNote: 'A payment is awaiting review. Its status will appear below.',
        next: 'Next subscription term', starts: 'Starts', ends: 'Ends', history: 'Payment history',
        back: 'Back to shop plans', noPayments: 'There are no payments in this list.',
        approve: 'Approve', reject: 'Reject', reviewAmount: 'Verified amount (BDT)',
        reviewed: 'I matched the shop, reference, and full amount against the payment record.',
        rejectPrompt: 'Reject this payment request?',
    },
};

export const billingInput = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3';

export function billingAmount(amount: string, locale: Locale): string {
    return '৳' + (locale === 'bn' ? amount.replace(/[0-9]/g, (digit) => '০১২৩৪৫৬৭৮৯'[Number(digit)]) : amount);
}

export function billingDate(value: string, locale: Locale): string {
    return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka',
    }).format(new Date(value.replace(' ', 'T') + 'Z'));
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
