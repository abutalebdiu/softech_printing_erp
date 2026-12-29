export const salesReportCopy = {
    bn: {
        title: 'বিক্রির রিপোর্ট', from: 'শুরুর তারিখ', to: 'শেষের তারিখ', show: 'রিপোর্ট দেখুন', print: 'রিপোর্ট ছাপুন', excel: 'Excel ফাইল নামান',
        scope: 'বিক্রি মানে এই সময়ে তৈরি করা বিলের মোট। জমা মানে এই সময়ে হাতে পাওয়া টাকা, পুরোনো বিলের বাকি আদায়ও এতে ধরা হয়। বাতিল করা বিল বাতিলের দিনে বিক্রি থেকে বাদ যায়। দিন ধরা হয় বাংলাদেশের সময়ে।',
        invoices: 'বিলের সংখ্যা', sales: 'মোট বিক্রি', net: 'নিট জমা', stillDue: 'এই বিলগুলোতে এখনো বাকি',
        received: 'জমা', refunded: 'ফেরত', byMethod: 'টাকা নেওয়ার মাধ্যম অনুযায়ী', byDay: 'দিন অনুযায়ী',
        byService: 'সেবা অনুযায়ী বিক্রি', quantityOf: 'পরিমাণ :quantity', noActivity: 'এই সময়ে কোনো বিল বা জমা নেই।', billCount: 'বিল: :count', salesOf: 'বিক্রি', netOf: 'নিট জমা', dues: 'বাকির রিপোর্ট দেখুন',
        today: 'আজ', thisMonth: 'এই মাস', voidedNote: 'বাতিল বিল (:count) বাদ', voidedDay: 'বাতিল',
    },
    en: {
        title: 'Sales report', from: 'Start date', to: 'End date', show: 'Show report', print: 'Print report', excel: 'Download as Excel',
        scope: 'Sales is the total of the invoices issued in this period. Received is the money taken in this period, including payments on older invoices. A voided invoice is taken off on the day it was voided. Days are Bangladesh time.',
        invoices: 'Invoices', sales: 'Total sales', net: 'Net received', stillDue: 'Still unpaid on these invoices',
        received: 'Received', refunded: 'Refunded', byMethod: 'By payment method', byDay: 'By day',
        byService: 'Sales by service', quantityOf: 'Quantity :quantity', noActivity: 'There are no invoices or payments in this period.', billCount: 'Invoices: :count', salesOf: 'Sales', netOf: 'Net received', dues: 'Open the dues report',
        today: 'Today', thisMonth: 'This month', voidedNote: 'After voided invoices (:count)', voidedDay: 'Voided',
    },
};

export const duesReportCopy = {
    bn: {
        title: 'বাকির রিপোর্ট', print: 'রিপোর্ট ছাপুন', asOf: ':date পর্যন্ত বাকির হিসাব',
        scope: 'যাদের বিলের টাকা এখনো পুরো জমা হয়নি, বেশি বাকি যার তার নাম আগে। বাকির দিন ধরা হয় বিল তৈরির তারিখ থেকে।',
        total: 'মোট বাকি', customers: 'গ্রাহক', invoices: 'বাকি বিল', walkIn: 'কাউন্টারের গ্রাহক (নাম ছাড়া)', since: 'সবচেয়ে পুরোনো বিল', due: 'বাকি', billTotal: 'বিলের মোট',
        empty: 'এই শাখায় কোনো বাকি নেই।', moreBills: 'আরও :count টি বাকি বিল আছে — সব দেখুন', limit: 'মোট :all জন গ্রাহকের বাকি আছে। এই পাতায় বেশি বাকির ক্রমে :from থেকে :to নম্বর। ওপরের মোট অঙ্কে সবার হিসাব ধরা, ছাপলে শুধু এই পাতাটি ছাপা হবে।',
        call: 'ফোন করুন', sales: 'বিক্রির রিপোর্ট দেখুন', exportCsv: 'বাকির তালিকা CSV নামান', exportExcel: 'বাকির তালিকা Excel নামান',
    },
    en: {
        title: 'Dues report', print: 'Print report', asOf: 'Balances as of :date',
        scope: 'People who have not paid in full, the biggest balance first. Age counts from the day the invoice was issued.',
        total: 'Total unpaid', customers: 'Customers', invoices: 'Unpaid invoices', walkIn: 'Counter customer (no name)', since: 'Oldest invoice', due: 'Unpaid', billTotal: 'Invoice total',
        empty: 'This branch has nothing unpaid.', moreBills: ':count more unpaid bills — see all', limit: ':all customers owe money. This page lists numbers :from to :to, the biggest balance first. The totals above include everyone; printing prints this page only.',
        call: 'Call', sales: 'Open the sales report', exportCsv: 'Download the dues (CSV)', exportExcel: 'Download the dues (Excel)',
    },
};
