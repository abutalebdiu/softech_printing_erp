export const salesReportCopy = {
    bn: {
        title: 'বিক্রির রিপোর্ট', from: 'শুরুর তারিখ', to: 'শেষের তারিখ', show: 'রিপোর্ট দেখুন', print: 'রিপোর্ট ছাপুন',
        scope: 'বিক্রি মানে এই সময়ে তৈরি করা বিলের মোট। জমা মানে এই সময়ে হাতে পাওয়া টাকা, পুরোনো বিলের বাকি আদায়ও এতে ধরা হয়। দিন ধরা হয় বাংলাদেশের সময়ে।',
        invoices: 'বিলের সংখ্যা', sales: 'মোট বিক্রি', net: 'নিট জমা', stillDue: 'এই বিলগুলোতে এখনো বাকি',
        received: 'জমা', refunded: 'ফেরত', byMethod: 'টাকা নেওয়ার মাধ্যম অনুযায়ী', byDay: 'দিন অনুযায়ী',
        noActivity: 'এই সময়ে কোনো বিল বা জমা নেই।', billCount: 'বিল: :count', salesOf: 'বিক্রি', netOf: 'নিট জমা', dues: 'বাকির রিপোর্ট দেখুন',
        today: 'আজ', thisMonth: 'এই মাস',
    },
    en: {
        title: 'Sales report', from: 'Start date', to: 'End date', show: 'Show report', print: 'Print report',
        scope: 'Sales is the total of the invoices issued in this period. Received is the money taken in this period, including payments on older invoices. Days are Bangladesh time.',
        invoices: 'Invoices', sales: 'Total sales', net: 'Net received', stillDue: 'Still unpaid on these invoices',
        received: 'Received', refunded: 'Refunded', byMethod: 'By payment method', byDay: 'By day',
        noActivity: 'There are no invoices or payments in this period.', billCount: 'Invoices: :count', salesOf: 'Sales', netOf: 'Net received', dues: 'Open the dues report',
        today: 'Today', thisMonth: 'This month',
    },
};

export const duesReportCopy = {
    bn: {
        title: 'বাকির রিপোর্ট', print: 'রিপোর্ট ছাপুন', asOf: ':date পর্যন্ত বাকির হিসাব',
        scope: 'যাদের বিলের টাকা এখনো পুরো জমা হয়নি, বেশি বাকি যার তার নাম আগে। বাকির দিন ধরা হয় বিল তৈরির তারিখ থেকে।',
        total: 'মোট বাকি', customers: 'গ্রাহক', invoices: 'বাকি বিল', walkIn: 'কাউন্টারের গ্রাহক (নাম ছাড়া)', since: 'সবচেয়ে পুরোনো বিল', due: 'বাকি', billTotal: 'বিলের মোট',
        empty: 'এই শাখায় কোনো বাকি নেই।', limit: 'সবচেয়ে বেশি বাকির :shown জন দেখানো হয়েছে, মোট :all জন গ্রাহকের বাকি আছে। মোট বাকির অঙ্কে সবার হিসাব ধরা।',
        call: 'ফোন করুন', sales: 'বিক্রির রিপোর্ট দেখুন',
    },
    en: {
        title: 'Dues report', print: 'Print report', asOf: 'Balances as of :date',
        scope: 'People who have not paid in full, the biggest balance first. Age counts from the day the invoice was issued.',
        total: 'Total unpaid', customers: 'Customers', invoices: 'Unpaid invoices', walkIn: 'Counter customer (no name)', since: 'Oldest invoice', due: 'Unpaid', billTotal: 'Invoice total',
        empty: 'This branch has nothing unpaid.', limit: 'Showing the :shown customers who owe the most, out of :all with a balance. The total above includes everyone.',
        call: 'Call', sales: 'Open the sales report',
    },
};

/** A calendar day in Bangladesh for an instant, as `YYYY-MM-DD` text (used to show a bill date without a time). */
export function dhakaDay(instant: string): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant));
}
