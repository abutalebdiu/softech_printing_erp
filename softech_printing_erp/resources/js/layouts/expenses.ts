import { paymentMethods, type PaymentMethod } from './SalesInvoiceLayout';

export type ExpenseMethod = PaymentMethod | 'owner';

/** How an expense was paid: the same ways as a sale, and the owner's own money that never was in the drawer. */
export const expenseMethods: Record<'bn' | 'en', Record<ExpenseMethod, string>> = {
    bn: { cash: 'নগদ (ড্রয়ার থেকে)', owner: 'মালিকের নিজের টাকা', bkash: paymentMethods.bn.bkash, nagad: paymentMethods.bn.nagad, bank: paymentMethods.bn.bank },
    en: { cash: 'Cash from the drawer', owner: 'Owner’s own money', bkash: paymentMethods.en.bkash, nagad: paymentMethods.en.nagad, bank: paymentMethods.en.bank },
};

export const expenseCopy = {
    bn: {
        title: 'দোকানের খরচ', add: 'খরচ লিখুন', category: 'খরচের ধরন', choose: 'ধরন বাছুন', date: 'তারিখ',
        description: 'খরচের বিবরণ', amount: 'খরচের পরিমাণ (৳)', method: 'টাকা দেওয়ার মাধ্যম', back: 'খরচের তালিকা',
        review: 'খরচের তথ্য দেখুন', confirm: 'খরচ নিশ্চিত করুন', edit: 'তথ্য বদলান', saving: 'খরচ জমা হচ্ছে…',
        empty: 'এই শাখায় কোনো খরচ লেখা হয়নি।', cashbook: 'ক্যাশবুক', showDay: 'দিনের হিসাব দেখুন', excel: 'এই দিনের হিসাব Excel ফাইলে নামান',
        opening: 'দিনের শুরুর হিসাব', received: 'নগদ জমা', spent: 'নগদ খরচ', closing: 'দিনের শেষের হিসাব',
        ownerHint: 'দোকানের ড্রয়ারের টাকা খরচ না হলে “মালিকের নিজের টাকা” বাছুন। তাহলে ক্যাশবুক আর শিফটের হিসাব থেকে এটি কাটা যাবে না।',
        overDrawer: 'খোলা শিফটের ড্রয়ারে এখন থাকার কথা :expected। এই খরচ তার চেয়ে বেশি।', overDrawerKeep: 'তবুও ড্রয়ার থেকেই লিখুন',
        noEntries: 'এই দিনে কোনো নগদ লেনদেন নেই।', cashEntry: 'নগদ লেনদেন', receipt: 'জমা', expense: 'খরচ', refund: 'ফেরত', reversal: 'খরচ বাতিল',
    },
    en: {
        title: 'Shop expenses', add: 'Record expense', category: 'Expense category', choose: 'Choose a category', date: 'Date',
        description: 'Expense description', amount: 'Amount spent (BDT)', method: 'Payment method', back: 'Expense list',
        review: 'Review expense', confirm: 'Confirm expense', edit: 'Edit details', saving: 'Recording expense…',
        empty: 'This branch has no recorded expenses.', cashbook: 'Cashbook', showDay: 'Show day', excel: 'Download this day as Excel',
        opening: 'Recorded opening balance', received: 'Cash received', spent: 'Cash spent', closing: 'Recorded closing balance',
        ownerHint: 'If the money did not come out of the shop’s drawer, choose “Owner’s own money”. It is then left out of the cashbook and the shift count.',
        overDrawer: 'The open shift’s drawer should hold :expected now. This expense is more than that.', overDrawerKeep: 'Still record it from the drawer',
        noEntries: 'There are no cash transactions for this day.', cashEntry: 'Cash transaction', receipt: 'Receipt', expense: 'Expense', refund: 'Refund', reversal: 'Cancelled expense',
    },
};

export function expenseDate(value: string, locale: 'bn' | 'en') {
    return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' })
        .format(new Date(value + 'T00:00:00+06:00'));
}
