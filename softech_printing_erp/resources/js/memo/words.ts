/* The words of the memo book page, and the words printed on a leaf. */
import type { MemoSize, MemoWords } from './design';

export const printedWords: Record<'bn' | 'en', MemoWords> = {
    bn: {
        kinds: { memo: 'ক্যাশ মেমো', bill: 'বিল', challan: 'চালান', receipt: 'টাকার রসিদ' },
        duplicate: 'ডুপ্লিকেট', phone: 'মোবাইল', serial: 'ক্রমিক', date: 'তারিখ', name: 'নাম', address: 'ঠিকানা',
        no: 'নং', details: 'বিবরণ', quantity: 'পরিমাণ', price: 'দর', amount: 'টাকা', total: 'মোট', inWords: 'কথায়',
        buyer: 'ক্রেতার স্বাক্ষর', seller: 'বিক্রেতার স্বাক্ষর',
        receipt: ['যাঁর কাছ থেকে পেলাম:', 'টাকা (কথায়):', 'কী বাবদ:'],
        taka: '৳',
    },
    en: {
        kinds: { memo: 'Cash memo', bill: 'Bill', challan: 'Delivery challan', receipt: 'Money receipt' },
        duplicate: 'Duplicate', phone: 'Mobile', serial: 'No', date: 'Date', name: 'Name', address: 'Address',
        no: 'SL', details: 'Description', quantity: 'Qty', price: 'Rate', amount: 'Amount', total: 'Total', inWords: 'In words',
        buyer: 'Customer', seller: 'Seller',
        receipt: ['Received with thanks from:', 'The sum of (in words):', 'On account of:'],
        taka: 'Tk',
    },
};

const sizes: Record<'bn' | 'en', Record<MemoSize, string>> = {
    bn: { a5: 'A5 (বড়)', a6: 'A6 (ছোট)', demy8: '১/৮ ডিমাই' },
    en: { a5: 'A5 (large)', a6: 'A6 (small)', demy8: '1/8 demy' },
};

export const memoPageWords = {
    bn: {
        title: 'ক্যাশ মেমো ও বিল বই',
        privacy: 'দোকানের নামে মেমো বানিয়ে প্রেসে দেওয়ার মতো PDF নিন। ডিজাইন সেভ করলে পরে আবার ছাপা যায়।',
        parts: 'মেমোর অংশ', shop: 'দোকান', table: 'ছক ও রং', book: 'বই ও ছাপা',
        fields: { name: 'দোকানের নাম', tagline: 'কিসের দোকান', owner: 'মালিক', address: 'ঠিকানা', phone: 'মোবাইল', note: 'নিচের লাইন' },
        note: 'বিক্রীত মাল ফেরত নেওয়া হয় না।',
        logo: 'লোগো', removeLogo: 'লোগো সরান',
        kind: 'কিসের বই', rows: 'ছকে কয়টি সারি', rate: 'দরের ঘর', inWords: 'কথায় লেখার লাইন',
        colour: 'কালির রং (এক রঙে ছাপা)', colours: ['নীল', 'সবুজ', 'লাল', 'কালো'],
        size: 'পাতার মাপ', sizes: sizes.bn,
        serial: 'ক্রমিক শুরু', leaves: 'প্রতি বইয়ে পাতা', books: 'কয়টি বই',
        copies: 'কপি', one: 'শুধু মূল কপি', two: 'মূল + ডুপ্লিকেট (কার্বন)',
        range: 'ক্রমিক', paper: 'কাগজ', sheets: ':countটি শিট (:paper)',
        papers: { a5: 'A4, আড়াআড়ি', a6: 'A4', demy8: 'ডিমাই, ২২½ × ১৭½ ইঞ্চি' } as Record<MemoSize, string>,
        tooMany: 'একবারে সর্বোচ্চ :limitটি পাতা। বই বা পাতার সংখ্যা কমান।',
        stacking: 'PDF-এ আগে সব মূল কপি, তারপর সব ডুপ্লিকেট। শিটের ক্রম না ভেঙে কাটুন, তারপর প্রথম ঘরের গাদা সবার উপরে রেখে পরের গাদাগুলো ক্রমে নিচে দিন। নম্বর পরপর থাকবে।',
        download: 'প্রেসের PDF নামান',
        sample: ':size মাপের নমুনা পাতা',
        saved: 'সেভ করা ডিজাইন', fresh: 'নতুন ডিজাইন', designName: 'ডিজাইনের নাম', save: 'ডিজাইন সেভ করুন',
        saveHint: 'আগের কোনো নামে সেভ করলে সেটি বদলে যাবে।',
        needNames: 'সেভ করতে দোকানের নাম ও ডিজাইনের নাম দিন।',
        remove: 'ডিজাইনটি মুছুন', confirmRemove: '“:name” ডিজাইনটি মুছে ফেলবেন?',
        lastRun: 'সেভ করা ক্রমিক :first – :last।', carryOn: ':next থেকে শুরু করুন',
        leave: 'সেভ না করা পরিবর্তন হারিয়ে যাবে। চালিয়ে যাবেন?',
    },
    en: {
        title: 'Cash memo & bill book',
        privacy: 'Make a memo in a shop’s name and take a PDF ready for the press. A saved design can be printed again later.',
        parts: 'Parts of the memo', shop: 'Shop', table: 'Table & colour', book: 'Books & printing',
        fields: { name: 'Shop name', tagline: 'What the shop sells', owner: 'Owner', address: 'Address', phone: 'Mobile', note: 'Line at the foot' },
        note: 'Goods once sold are not taken back.',
        logo: 'Logo', removeLogo: 'Remove the logo',
        kind: 'Kind of book', rows: 'Rows in the table', rate: 'Rate column', inWords: 'Line for the amount in words',
        colour: 'Ink colour (one-colour printing)', colours: ['Blue', 'Green', 'Red', 'Black'],
        size: 'Leaf size', sizes: sizes.en,
        serial: 'First number', leaves: 'Leaves in a book', books: 'Number of books',
        copies: 'Copies', one: 'Original only', two: 'Original + duplicate (carbon)',
        range: 'Numbers', paper: 'Paper', sheets: ':count sheets (:paper)',
        papers: { a5: 'A4, landscape', a6: 'A4', demy8: 'demy, 22½ × 17½ inch' } as Record<MemoSize, string>,
        tooMany: 'At most :limit leaves at a time. Make fewer books or leaves.',
        stacking: 'The PDF holds all originals first, then all duplicates. Cut the pile without changing its order, then put the first place’s stack on top and the others under it in turn. The numbers will run on.',
        download: 'Download the press PDF',
        sample: 'A sample :size leaf',
        saved: 'Saved designs', fresh: 'A new design', designName: 'Name of the design', save: 'Save the design',
        saveHint: 'Saving under a name already used replaces that design.',
        needNames: 'Give the shop name and a name for the design to save it.',
        remove: 'Delete the design', confirmRemove: 'Delete the design “:name”?',
        lastRun: 'Saved numbers :first – :last.', carryOn: 'Start from :next',
        leave: 'Changes that are not saved will be lost. Carry on?',
    },
};
