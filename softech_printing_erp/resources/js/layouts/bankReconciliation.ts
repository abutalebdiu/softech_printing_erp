export type BankTransfer = {
    number: string; reference: string; amount: string; direction: 'receipt' | 'refund'; paidAt: string;
    statementDate: string | null; invoiceNumber: string; invoiceUrl: string; reviewUrl: string;
};

export const bankReconciliationCopy = {
    bn: {
        title: 'ব্যাংক হিসাব মেলান', pending: 'মেলানো বাকি', matched: 'মেলানো হয়েছে', review: 'লেনদেন মেলান', details: 'মিল দেখুন',
        noPending: 'এই শাখায় মেলানোর অপেক্ষায় কোনো ব্যাংক লেনদেন নেই।', noMatched: 'এই শাখায় এখনো কোনো ব্যাংক লেনদেন মেলানো হয়নি।',
        receipt: 'টাকা জমা', refund: 'টাকা ফেরত', reference: 'লেনদেনের রেফারেন্স', statementDate: 'স্টেটমেন্টের তারিখ',
        back: 'ব্যাংক লেনদেনের তালিকায় ফিরুন', recorded: 'অ্যাপে রেকর্ড করা লেনদেন', statement: 'স্টেটমেন্টের তথ্য',
        statementReference: 'স্টেটমেন্টের রেফারেন্স', statementAmount: 'স্টেটমেন্টের পরিমাণ (৳)',
        direction: 'স্টেটমেন্টে টাকার গতিপথ', choose: 'একটি বাছুন', bankIn: 'অ্যাকাউন্টে টাকা ঢুকেছে', bankOut: 'অ্যাকাউন্ট থেকে টাকা বের হয়েছে',
        confirm: 'মিল নিশ্চিত করুন', saving: 'মিল রেকর্ড হচ্ছে…',
    },
    en: {
        title: 'Bank reconciliation', pending: 'Unmatched', matched: 'Matched', review: 'Match transfer', details: 'View match',
        noPending: 'This branch has no unmatched bank transfers.', noMatched: 'This branch has no matched bank transfers yet.',
        receipt: 'Payment received', refund: 'Refund sent', reference: 'Transfer reference', statementDate: 'Statement date',
        back: 'Back to bank transfers', recorded: 'Recorded transfer', statement: 'Bank statement details',
        statementReference: 'Statement reference', statementAmount: 'Statement amount (BDT)',
        direction: 'Direction on statement', choose: 'Choose one', bankIn: 'Money into account', bankOut: 'Money out of account',
        confirm: 'Confirm match', saving: 'Recording match…',
    },
};
