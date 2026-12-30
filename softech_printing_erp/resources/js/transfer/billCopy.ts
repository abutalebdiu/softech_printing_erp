/** Words of the bill box of a print order and of the list of money still due, in both languages. */
const bn = {
    title: 'বিল ও টাকা', duesTitle: 'প্রিন্টের টাকা বাকি', duesList: 'ছাপা হয়েছে, পুরো টাকা আসেনি', none: 'কোনো প্রিন্টের টাকা বাকি নেই।',
    noMobile: 'মোবাইল দেননি', pages: 'পাতা', pagesUnknown: 'পাতা জানা নেই', takeMoney: 'টাকা নিন',
    token: 'টোকেন', unbilled: 'বিল হয়নি', owes: 'বাকি', paid: 'পরিশোধিত', more: 'বিলের পরে আরও ছাপা', moreHelp: 'বিল করার পরে আবার ছাপা চিহ্নিত হয়েছে; সেটা এই বিলে ধরা নেই। টাকা নিতে হলে কাউন্টার বিক্রিতে নিন।',
    printFirst: 'আগে ছাপুন। ছাপা হলে এখানে বিল আসবে।',
    closedNote: 'গ্রাহক আসেননি বলে অর্ডারটা বন্ধ করা আছে।', reopen: 'আবার খুলুন',
    unprinted: ':count টা ফাইল এখনো ছাপা হয়নি। বিলে শুধু ছাপা পাতা ধরা হয়েছে।',
    what: 'কিসের জন্য', quantity: 'পরিমাণ', price: 'দর', remove: 'বাদ দিন',
    addMore: 'আরও কিছু যোগ করুন', custom: 'নিজে লিখুন',
    incomplete: 'সব লাইনে পরিমাণ আর দর দিন।',
    total: 'মোট', method: 'টাকা নেওয়ার উপায়', reference: 'লেনদেন নম্বর', received: 'পেলাম',
    badReceived: 'টাকার পরিমাণটা ঠিক করে লিখুন।', tooMuch: 'মোট টাকার বেশি লিখবেন না। ফেরত টাকা হাতে দিন।',
    dueLeft: 'বাকি থাকবে', discount: 'ছাড়', saveCustomer: 'নাম ও মোবাইল গ্রাহক তালিকায় রাখুন, যাতে বাকির হিসাবে নাম থাকে',
    taken: { cash: 'নগদ নিলাম', bkash: 'বিকাশে পেলাম', nagad: 'নগদ মোবাইল ব্যাংকিং-এ পেলাম', bank: 'ব্যাংকে পেলাম' },
    given: 'কাগজ দিলাম', giveDue: 'বিল করে কাগজ দিলাম, টাকা বাকি', billOnly: 'শুধু বিল করুন, টাকা পরে',
    noShow: 'গ্রাহক আসেননি', noShowAsk: 'এই অর্ডার বন্ধ করবেন? এর কোনো বিল হবে না।',
    invoiceNo: 'বিল নম্বর', customer: 'গ্রাহক', soFar: 'পাওয়া গেছে', due: 'বাকি', settled: 'পুরো টাকা পাওয়া গেছে।',
    print: 'বিল ছাপুন', view: 'বিল দেখুন',
    prices: 'বিলে প্রিন্টের দাম (প্রতি পাতা)', priceOnce: 'দাম একবার ঠিক করে রাখলে পরের বিলে নিজে থেকে বসবে।', setPrice: 'দাম ঠিক করে রাখুন', pricesHint: 'প্রতি পাতার দাম। খালি রাখলে বিল করার সময় লিখে দেওয়া যাবে।',
    black: 'সাদাকালো', colour: 'রঙিন', paper: 'কাগজ', save: 'দাম সংরক্ষণ করুন', saved: 'দাম সংরক্ষণ হয়েছে।',
};

const en: typeof bn = {
    title: 'Bill and money', duesTitle: 'Money due for prints', duesList: 'Printed and not fully paid', none: 'No money is due for any print.',
    noMobile: 'No mobile given', pages: 'pages', pagesUnknown: 'Pages not known', takeMoney: 'Take money',
    token: 'Token', unbilled: 'Not billed', owes: 'Due', paid: 'Paid', more: 'Printed after the bill', moreHelp: 'Something was printed after the bill was made and is not in it. If it is to be paid for, take it as a counter sale.',
    printFirst: 'Print first. The bill appears here once something is printed.',
    closedNote: 'The order is closed because the customer did not come.', reopen: 'Open again',
    unprinted: ':count file(s) are not printed yet. The bill has only the printed pages.',
    what: 'What for', quantity: 'Quantity', price: 'Rate', remove: 'Remove',
    addMore: 'Add something more', custom: 'Type it in',
    incomplete: 'Give a quantity and a rate on every line.',
    total: 'Total', method: 'Payment method', reference: 'Transaction number', received: 'Received',
    badReceived: 'Correct the amount of money.', tooMuch: 'Do not enter more than the total. Hand the change back.',
    dueLeft: 'Still due', discount: 'Discount', saveCustomer: 'Keep the name and mobile as a customer, so the dues carry a name',
    taken: { cash: 'cash taken', bkash: 'received by bKash', nagad: 'received by Nagad', bank: 'received by bank' },
    given: 'prints given', giveDue: 'Bill and give the prints, money due', billOnly: 'Bill only, money later',
    noShow: 'Customer did not come', noShowAsk: 'Close this order? No bill will be made for it.',
    invoiceNo: 'Invoice number', customer: 'Customer', soFar: 'Received', due: 'Due', settled: 'Paid in full.',
    print: 'Print the bill', view: 'View the bill',
    prices: 'Print prices on bills (per page)', priceOnce: 'Set the price once and later bills fill it in.', setPrice: 'Set the price', pricesHint: 'Price of one page. A price left empty can be typed when the bill is made.',
    black: 'Black and white', colour: 'Colour', paper: 'Paper', save: 'Save prices', saved: 'Prices saved.',
};

export const billCopy = { bn, en };
export type BillCopy = typeof bn;
