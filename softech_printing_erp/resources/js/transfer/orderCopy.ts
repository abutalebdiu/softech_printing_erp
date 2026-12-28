/** Words of the print-order screen, in both languages. */
const bn = {
    title: 'প্রিন্ট অর্ডার', list: 'অর্ডারের তালিকা', sound: 'নতুন অর্ডারে শব্দ', none: 'এই তালিকায় কোনো অর্ডার নেই।',
    start: 'কাউন্টারকে প্রিন্ট অর্ডার মোডে দিলে গ্রাহকের পাঠানো ফাইল এখানে টোকেন নম্বরসহ আসবে।', studio: 'কাউন্টার QR ঠিক করুন',
    tabs: { open: 'চলছে', new: 'নতুন', ready: 'তৈরি', done: 'দেওয়া হয়েছে' },
    states: { new: 'নতুন', printing: 'প্রিন্ট হচ্ছে', ready: 'তৈরি', done: 'দেওয়া হয়েছে' },
    token: 'টোকেন', noMobile: 'মোবাইল দেননি', files: 'টা ফাইল',
    open: 'খুলুন ও ছাপুন', view: 'দেখুন', handOver: 'দিয়ে দিয়েছি', close: 'বন্ধ করুন',
    print: 'ছাপা', preview: 'প্রিভিউ', include: 'ছাপব', pages: 'পাতা', reading: 'পড়া হচ্ছে…',
    black: 'সাদাকালো', colour: 'রঙিন', colourGroup: 'রং', copies: 'কপি', fewer: 'এক কপি কমান', more: 'এক কপি বাড়ান',
    range: 'কোন পাতা', allPages: 'সব', rangeWrong: '"কোন পাতা" ঘরটা ঠিক করুন, যেমন 1-2 বা 3।',
    paper: 'কাগজ', sidesGroup: 'কাগজের পিঠ', oneSide: 'এক পিঠে', twoSides: 'দুই পিঠে',
    sum: 'সাদাকালো :black পাতা · রঙিন :colour পাতা · কাগজ লাগবে :sheets টা',
    printBlack: 'সাদাকালো ছাপুন (:pages পাতা)', printColour: 'রঙিন ছাপুন (:pages পাতা)',
    asChosen: 'রং ও কপি গ্রাহক যেমন চেয়েছেন তেমন দেওয়া আছে। দরকার হলে বদলান।',
    printerHint: 'বোতাম চাপলে প্রিন্ট window খুলবে। প্রিন্টার সেখানে বাছবেন। দুই পিঠে ছাপতে সেখানেও Two-sided চালু করবেন।',
    preparing: 'পাতা তৈরি হচ্ছে: :done / :total', printFailed: 'ছাপার জন্য পাতা তৈরি করা যায়নি। ফাইলটি নামিয়ে ছাপুন।',
    tooMany: 'একবারে সর্বোচ্চ :limit পাতা ছাপা যায়। কপি বা পাতা কমান, অথবা ফাইলটি নামিয়ে ছাপুন।',
    ask: 'টোকেন :token: :kind :pages পাতা ঠিকমতো ছাপা হয়েছে?', yes: 'হ্যাঁ, ছাপা হয়েছে', no: 'না, আবার ছাপব',
    printed: 'ছাপা হয়েছে', gone: 'ফাইল মুছে গেছে (২৪ ঘণ্টা পার হয়েছে)।', unscanned: 'ভাইরাস পরীক্ষা হয়নি',
    password: 'পাসওয়ার্ড দেওয়া PDF এখানে ছাপা যায় না। নামিয়ে ছাপুন।', unreadable: 'PDF পড়া গেল না। নামিয়ে ছাপুন।',
    download: 'ডাউনলোড', outside: 'নামিয়ে ছেপেছি', previous: 'আগের পাতা', next: 'পরের পাতা', noPreview: 'দেখানোর কিছু নেই।',
};

const en: typeof bn = {
    title: 'Print orders', list: 'Order list', sound: 'Sound for a new order', none: 'No order in this list.',
    start: 'Set a counter to print orders, and what customers send will arrive here with a token number.', studio: 'Set up the counter QR',
    tabs: { open: 'Open', new: 'New', ready: 'Ready', done: 'Handed over' },
    states: { new: 'New', printing: 'Printing', ready: 'Ready', done: 'Handed over' },
    token: 'Token', noMobile: 'No mobile given', files: 'file(s)',
    open: 'Open and print', view: 'View', handOver: 'Handed over', close: 'Close',
    print: 'Printing', preview: 'Preview', include: 'Print', pages: 'pages', reading: 'Reading…',
    black: 'Black and white', colour: 'Colour', colourGroup: 'Colour', copies: 'Copies', fewer: 'One copy fewer', more: 'One copy more',
    range: 'Which pages', allPages: 'All', rangeWrong: 'Correct the "which pages" box, for example 1-2 or 3.',
    paper: 'Paper', sidesGroup: 'Sides of the paper', oneSide: 'One side', twoSides: 'Both sides',
    sum: 'Black and white: :black pages · Colour: :colour pages · Sheets of paper: :sheets',
    printBlack: 'Print black and white (:pages pages)', printColour: 'Print colour (:pages pages)',
    asChosen: 'Colour and copies are set as the customer asked. Change them if needed.',
    printerHint: 'A print window opens. Choose the printer there. For both sides, turn on Two-sided there as well.',
    preparing: 'Preparing pages: :done / :total', printFailed: 'The pages could not be prepared. Download the file and print it.',
    tooMany: 'At most :limit pages print at once. Lower the copies or pages, or download the file and print it.',
    ask: 'Token :token: did the :pages :kind pages come out properly?', yes: 'Yes, printed', no: 'No, print again',
    printed: 'Printed', gone: 'The file has been removed (more than 24 hours have passed).', unscanned: 'Not checked for viruses',
    password: 'A password-protected PDF cannot be printed here. Download it and print.', unreadable: 'The PDF could not be read. Download it and print.',
    download: 'Download', outside: 'I printed the download', previous: 'Previous page', next: 'Next page', noPreview: 'Nothing to show.',
};

export const orderCopy = { bn, en };
export type OrderCopy = typeof bn;
