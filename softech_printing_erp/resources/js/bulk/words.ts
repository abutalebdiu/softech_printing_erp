/* The words of the bulk card page, and what is printed on the cards until the person writes their own. */
import type { CardKind } from './design';

export type KindText = { heading: string; signer: string; secondSigner: string; body: string };

const bn = {
    title: 'একসাথে কার্ড ও সার্টিফিকেট', privacy: 'নাম ও ছবি আপনার কম্পিউটারেই থাকে, সার্ভারে যায় না।', steps: 'ধাপ',
    stepNames: ['১. ধরন ও ডিজাইন', '২. নাম ও তথ্য', '৩. কাগজ ও সাজ', '৪. তৈরি করুন'], previous: 'আগের ধাপ', next: 'পরের ধাপ',
    what: 'কী বানাবেন?', kinds: { id: 'আইডি কার্ড', admit: 'প্রবেশপত্র', certificate: 'সার্টিফিকেট' } as Record<CardKind, string>,
    about: { id: 'ছাত্র বা কর্মীর পরিচয়পত্র', admit: 'পরীক্ষার অ্যাডমিট কার্ড', certificate: 'প্রশংসাপত্র বা অংশগ্রহণ সনদ' } as Record<CardKind, string>,
    org: 'প্রতিষ্ঠানের নাম', orgSample: 'প্রতিষ্ঠানের নাম', colour: 'রং', colours: ['নীল', 'সবুজ', 'লাল'],
    pick: 'ডিজাইন বাছুন', looks: ['সাধারণ', 'ঢেউ', 'পাশের দাগ', 'কোনাকুনি', 'ফ্রেম', 'হালকা'],
    heading: 'শিরোনাম', signer: 'স্বাক্ষরকারীর পদ', secondSigner: 'দ্বিতীয় স্বাক্ষরকারীর পদ', centre: 'পরীক্ষা কেন্দ্র', sentence: 'সনদের বাক্য', extraLabel: 'চতুর্থ ঘরের নাম',
    logo: 'লোগো দিন', signature: 'স্বাক্ষর দিন', design: 'নিজের ডিজাইন (ছবি) দিন', designHint: 'নিজের ডিজাইন দিলে তার ওপর শুধু নাম-তথ্য বসবে।', remove: 'সরান',
    places: 'লেখার জায়গা ঠিক করুন', placesHint: 'নমুনার ওপর লেখা বা ছবি টেনে জায়গায় বসান, বা বেছে নিয়ে তীর চাপুন।', show: 'দেখান', fieldSize: 'মাপ',
    fields: { photo: 'ছবি', name: 'নাম', roll: 'রোল', group: 'শ্রেণি', extra: 'চতুর্থ ঘর' }, move: 'সরাতে টানুন: :what',
    sample: 'নমুনা', ways: 'তথ্য দেওয়ার উপায়', hand: 'হাতে লিখুন', csv: 'CSV ফাইল থেকে', name: 'নাম', roll: 'রোল / আইডি', group: 'শ্রেণি / পদ', photo: 'ছবি', actions: 'করণীয়',
    addPhoto: 'ছবি বাছুন', drop: 'বাদ দিন', addRow: 'আরেকজন যোগ করুন', chooseCsv: 'CSV ফাইল বাছুন', useSample: 'নমুনা তথ্য দেখুন', template: 'খালি CSV ছাঁচ নামান',
    csvHint: 'Excel থেকে “CSV UTF-8” হিসেবে সেভ করলে বাংলা ঠিক থাকে।', mapping: 'কোন কলাম কোন ঘরে যাবে', noColumn: 'কোনোটি নয়', column: 'কলাম :number',
    found: ':count জনের তথ্য পাওয়া গেছে।', nameless: ':count জনের নাম ফাঁকা।',
    csvErrors: { encoding: 'ফাইলটি পড়া গেল না। Excel থেকে “CSV UTF-8” হিসেবে সেভ করে আবার দিন।', empty: 'ফাইলে কোনো তথ্য নেই।', tooMany: 'একবারে সর্বোচ্চ ৫০০ জন।' },
    allPhotos: 'সবার ছবি একসাথে দিন', photoHint: 'ছবির ফাইলের নাম রোল নম্বর হলে (101.jpg) নিজে থেকে মিলে যাবে।', matched: ':total টি ছবির :count টি রোলের সাথে মিলেছে।',
    firstSheet: 'প্রথম শিট', paper: 'কাগজ', papers: { a4: 'A4', '12x18': '১২ × ১৮ ইঞ্চি' }, cardSize: 'কার্ডের মাপ', standard: { id: '৫৪ × ৮৬ মিমি', admit: '১৪০ × ৯৭ মিমি (A4-এ ৪টি)', certificate: 'A4' } as Record<CardKind, string>,
    custom: 'নিজের মাপ', wide: 'চওড়া (মিমি)', tall: 'লম্বা (মিমি)', gap: 'দুই কার্ডের ফাঁক (মিমি)', marks: 'কাটার দাগ', both: 'দুই পিঠে ছাপা', backText: 'পেছনের লেখা (প্রতি লাইনে একটি)',
    backDesign: 'পেছনের ডিজাইন (থাকলে)', none: 'এই কাগজে একটি কার্ডও ধরে না। ছোট মাপ বা বড় কাগজ নিন।',
    duplex: 'দুই পিঠে ছাপলে প্রিন্টারে পাতা বাম-ডানে উল্টানো বাছুন।',
    kind: 'ধরন', total: 'মোট', perSheet: 'প্রতি শিটে', sheets: 'শিট লাগবে', pieces: ':count টি', noRows: 'অন্তত একজনের নাম দিন।',
    download: 'PDF নামান', print: 'সরাসরি ছাপুন', making: ':done / :total তৈরি হচ্ছে…', leave: 'দেওয়া নাম ও ছবিগুলো হারিয়ে যাবে। চলে যাবেন?', tooManyRows: 'একবারে সর্বোচ্চ ৫০০ জন।',
};

const en: typeof bn = {
    title: 'Cards and certificates in bulk', privacy: 'Names and photos stay on your computer and are not sent to the server.', steps: 'Steps',
    stepNames: ['1. Kind and design', '2. Names and details', '3. Paper and layout', '4. Make'], previous: 'Previous step', next: 'Next step',
    what: 'What to make?', kinds: { id: 'ID card', admit: 'Admit card', certificate: 'Certificate' },
    about: { id: 'For students or staff', admit: 'For an examination', certificate: 'Of merit or taking part' },
    org: 'Name of the organisation', orgSample: 'Organisation name', colour: 'Colour', colours: ['Blue', 'Green', 'Red'],
    pick: 'Choose a design', looks: ['Classic', 'Wave', 'Side band', 'Corners', 'Frame', 'Light'],
    heading: 'Heading', signer: 'Who signs', secondSigner: 'Who else signs', centre: 'Examination centre', sentence: 'Certificate sentence', extraLabel: 'Name of the fourth field',
    logo: 'Add a logo', signature: 'Add a signature', design: 'Use my own design (picture)', designHint: 'On your own design only the names and details are written.', remove: 'Remove',
    places: 'Place the writing', placesHint: 'Drag the writing or photo on the sample, or select it and use the arrow keys.', show: 'Show', fieldSize: 'Size',
    fields: { photo: 'Photo', name: 'Name', roll: 'Roll', group: 'Class', extra: 'Fourth field' }, move: 'Drag to move: :what',
    sample: 'Sample', ways: 'How to give the details', hand: 'Type them', csv: 'From a CSV file', name: 'Name', roll: 'Roll / ID', group: 'Class / post', photo: 'Photo', actions: 'Actions',
    addPhoto: 'Choose a photo', drop: 'Remove', addRow: 'Add another person', chooseCsv: 'Choose a CSV file', useSample: 'See sample details', template: 'Download an empty CSV',
    csvHint: 'In Excel, save as “CSV UTF-8” to keep Bangla letters.', mapping: 'Which column goes where', noColumn: 'None', column: 'Column :number',
    found: 'Details of :count people found.', nameless: ':count have no name.',
    csvErrors: { encoding: 'The file could not be read. Save it from Excel as “CSV UTF-8”.', empty: 'The file has no details.', tooMany: 'At most 500 people at a time.' },
    allPhotos: 'Add everyone\'s photos at once', photoHint: 'A photo named after the roll number (101.jpg) is matched by itself.', matched: ':count of :total photos match a roll.',
    firstSheet: 'First sheet', paper: 'Paper', papers: { a4: 'A4', '12x18': '12 × 18 inch' }, cardSize: 'Card size', standard: { id: '54 × 86 mm', admit: '140 × 97 mm (4 on A4)', certificate: 'A4' },
    custom: 'My own size', wide: 'Width (mm)', tall: 'Height (mm)', gap: 'Gap between cards (mm)', marks: 'Cut marks', both: 'Print both sides', backText: 'Writing on the back (one per line)',
    backDesign: 'Back design (if any)', none: 'Not even one card fits on this paper. Choose a smaller size or larger paper.',
    duplex: 'For both sides, set the printer to flip the page left to right.',
    kind: 'Kind', total: 'Total', perSheet: 'To a sheet', sheets: 'Sheets needed', pieces: ':count', noRows: 'Give at least one name.',
    download: 'Download PDF', print: 'Print directly', making: 'Making :done of :total…', leave: 'The names and photos given will be lost. Leave the page?', tooManyRows: 'At most 500 people at a time.',
};

export const bulkWords = { bn, en };

/* A card that has no use for a field leaves it out here; it starts empty. */
const starting: Record<'bn' | 'en', Record<CardKind, Partial<KindText>>> = {
    bn: {
        id: { signer: 'প্রধান শিক্ষক' },
        admit: { heading: 'প্রবেশপত্র · বার্ষিক পরীক্ষা', signer: 'প্রধান শিক্ষক', secondSigner: 'শ্রেণি শিক্ষক', body: 'প্রধান ভবন' },
        certificate: { heading: 'প্রশংসাপত্র', signer: 'প্রধান শিক্ষক', body: 'কৃতিত্বের স্বীকৃতিস্বরূপ তাকে এই সনদ দেওয়া হলো।' },
    },
    en: {
        id: { signer: 'Head teacher' },
        admit: { heading: 'Admit card · Annual examination', signer: 'Head teacher', secondSigner: 'Class teacher', body: 'Main building' },
        certificate: { heading: 'Certificate of merit', signer: 'Head teacher', body: 'This certificate is given in recognition of their achievement.' },
    },
};

const blank: KindText = { heading: '', signer: '', secondSigner: '', body: '' };
const filled = (kinds: Record<CardKind, Partial<KindText>>): Record<CardKind, KindText> => ({
    id: { ...blank, ...kinds.id }, admit: { ...blank, ...kinds.admit }, certificate: { ...blank, ...kinds.certificate },
});

export const kindTexts: Record<'bn' | 'en', Record<CardKind, KindText>> = { bn: filled(starting.bn), en: filled(starting.en) };

/** What is written on the card itself, apart from the shop's own words. */
export const printed = {
    bn: { extraLabel: 'রক্তের গ্রুপ', photoWord: 'ছবি', rollLabel: 'রোল', nameLabel: 'নাম', groupLabel: 'শ্রেণি', dateWord: 'তারিখ', intro: 'এই মর্মে জানানো যাচ্ছে যে', centreLabel: 'কেন্দ্র' },
    en: { extraLabel: 'Blood group', photoWord: 'Photo', rollLabel: 'Roll', nameLabel: 'Name', groupLabel: 'Class', dateWord: 'Date', intro: 'This is to certify that', centreLabel: 'Centre' },
};

/** Made-up people, to try the page with. */
export const samplePeople = {
    bn: [
        { name: 'রহিম উদ্দিন', roll: '১০১', group: 'দশম · ক', extra: 'B+' },
        { name: 'করিমা খাতুন', roll: '১০২', group: 'দশম · ক', extra: 'O+' },
        { name: 'সাদিয়া আক্তার', roll: '১০৩', group: 'দশম · খ', extra: 'A+' },
        { name: 'তানভীর হাসান', roll: '১০৪', group: 'দশম · খ', extra: 'AB+' },
        { name: 'নুসরাত জাহান', roll: '১০৫', group: 'নবম · ক', extra: 'B-' },
        { name: 'আরিফ হোসেন', roll: '১০৬', group: 'নবম · ক', extra: 'O+' },
    ],
    en: [
        { name: 'Rahim Uddin', roll: '101', group: 'Ten · A', extra: 'B+' },
        { name: 'Karima Khatun', roll: '102', group: 'Ten · A', extra: 'O+' },
        { name: 'Sadia Akter', roll: '103', group: 'Ten · B', extra: 'A+' },
        { name: 'Tanvir Hasan', roll: '104', group: 'Ten · B', extra: 'AB+' },
        { name: 'Nusrat Jahan', roll: '105', group: 'Nine · A', extra: 'B-' },
        { name: 'Arif Hossain', roll: '106', group: 'Nine · A', extra: 'O+' },
    ],
};
