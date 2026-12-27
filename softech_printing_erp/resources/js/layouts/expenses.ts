export const expenseCopy = {
    bn: {
        title: 'দোকানের খরচ', add: 'খরচ লিখুন', category: 'খরচের ধরন', choose: 'ধরন বাছুন', date: 'তারিখ',
        description: 'খরচের বিবরণ', amount: 'খরচের পরিমাণ (৳)', method: 'টাকা দেওয়ার মাধ্যম', back: 'খরচের তালিকা',
        review: 'খরচের তথ্য দেখুন', confirm: 'খরচ নিশ্চিত করুন', edit: 'তথ্য বদলান', saving: 'খরচ জমা হচ্ছে…',
        empty: 'এই শাখায় কোনো খরচ লেখা হয়নি।', cashbook: 'ক্যাশবুক', showDay: 'দিনের হিসাব দেখুন',
        opening: 'দিনের শুরুর হিসাব', received: 'নগদ জমা', spent: 'নগদ খরচ', closing: 'দিনের শেষের হিসাব',
        noEntries: 'এই দিনে কোনো নগদ লেনদেন নেই।', cashEntry: 'নগদ লেনদেন', receipt: 'জমা', expense: 'খরচ', refund: 'ফেরত', reversal: 'খরচ বাতিল',
    },
    en: {
        title: 'Shop expenses', add: 'Record expense', category: 'Expense category', choose: 'Choose a category', date: 'Date',
        description: 'Expense description', amount: 'Amount spent (BDT)', method: 'Payment method', back: 'Expense list',
        review: 'Review expense', confirm: 'Confirm expense', edit: 'Edit details', saving: 'Recording expense…',
        empty: 'This branch has no recorded expenses.', cashbook: 'Cashbook', showDay: 'Show day',
        opening: 'Recorded opening balance', received: 'Cash received', spent: 'Cash spent', closing: 'Recorded closing balance',
        noEntries: 'There are no cash transactions for this day.', cashEntry: 'Cash transaction', receipt: 'Receipt', expense: 'Expense', refund: 'Refund', reversal: 'Cancelled expense',
    },
};

export function expenseDate(value: string, locale: 'bn' | 'en') {
    return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' })
        .format(new Date(value + 'T00:00:00+06:00'));
}
