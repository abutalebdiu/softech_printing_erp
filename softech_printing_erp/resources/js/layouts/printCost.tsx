import { Link, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { textLink, type SharedProps } from './AccountLayout';
import { taka, type JobShop } from './jobs';
import ShopManagementLayout from './ShopManagementLayout';

export type Locale = 'bn' | 'en';
export type SizeRates = { bw: string | null; color: string | null; papers: { gsm: number; price: string }[]; lamination: { matt: string | null; gloss: string | null } };
export type BindingRate = { code: string; name_bn: string; name_en: string | null; price: string };
export type Rules = {
    sizes: Record<string, SizeRates>; binding: BindingRate[]; discounts: { min_sides: number; percent: string }[];
    minimum: string; urgent: { percent: string; flat: string };
};
export type JobInput = {
    size: string; gsm: number; color: 'bw' | 'color'; duplex: boolean; lamination: 'none' | 'matt' | 'gloss'; binding: string | null;
    pages: number; copies: number; urgent: boolean;
};
export type Line = {
    key: 'print' | 'paper' | 'lamination' | 'binding'; quantity: number; rate: string; amount: string;
    gsm?: number; type?: 'matt' | 'gloss'; name_bn?: string; name_en?: string | null;
};
export type Result = {
    sides: number; sheets: number; lines: Line[]; subtotal: string; discount_percent: string; discount: string;
    minimum_adjustment: string; urgent: string; total: string;
};
export type Nav = { calculator: string; quotes: string; rates: string | null };
export type SavedQuote = {
    id: number; number: string; note: string | null; total: string; created: string; author: string | null;
    snapshot: Result & { rate_version: number; input: JobInput }; url: string; jobUrl: string | null;
};

export const printCostCopy = {
    bn: {
        title: 'প্রিন্টের খরচ', quotes: 'সেভ করা কোটেশন', prices: 'দাম ঠিক করুন', calculator: 'হিসাব', navLabel: 'প্রিন্টের খরচের পাতা',
        size: 'কাগজের মাপ', gsm: 'কাগজের GSM', color: 'প্রিন্টের রং', colors: { bw: 'সাদাকালো', color: 'রঙিন' }, duplex: 'দুই পিঠে প্রিন্ট',
        lamination: 'ল্যামিনেশন', laminations: { none: 'নেই', matt: 'ম্যাট', gloss: 'গ্লস' }, binding: 'বাইন্ডিং', noBinding: 'নেই',
        pages: 'প্রতি কপিতে কত পাতা', copies: 'কত কপি', urgent: 'জরুরি কাজ', calculate: 'হিসাব করুন',
        sizeNote: 'পাতা মানে এক পিঠ। দুই পিঠে প্রিন্ট হলে দুই পাতা এক শিটে যায়।',
        result: 'হিসাব', total: 'মোট', subtotal: 'উপমোট', stale: 'ফর্ম বদলেছে। নতুন করে হিসাব না করা পর্যন্ত নিচের হিসাব পুরোনো।',
        lines: { print: 'প্রিন্ট', paper: 'কাগজ', lamination: 'ল্যামিনেশন', binding: 'বাইন্ডিং', discount: 'পরিমাণে ছাড়', minimum: 'সর্বনিম্ন চার্জ পূরণ', urgent: 'জরুরি চার্জ' },
        units: { sides: 'পাতা', sheets: 'শিট', copies: 'কপি' },
        note: 'নোট (ঐচ্ছিক)', noteHint: 'যেমন কার জন্য বা কীসের কাজ। এখানে ফোন নম্বর বা ঠিকানা লিখবেন না।', saveQuote: 'কোটেশন সেভ করুন', saving: 'সেভ হচ্ছে…',
        saveHint: 'সেভ করলে এই দাম ও হিসাব যেমন আছে তেমনই থেকে যায়, পরে দাম বদলালেও বদলায় না।',
        noRates: 'এই দোকানের প্রিন্টের দাম এখনো ঠিক করা হয়নি।', askManager: 'মালিক বা ম্যানেজারকে দাম ঠিক করতে বলুন।', setPrices: 'দাম ঠিক করুন',
        quote: 'কোটেশন', open: 'দেখুন ও ছাপুন', print: 'কোটেশন ছাপুন', useForJob: 'এই কোটেশন থেকে কাজ খুলুন', quoteDate: 'তারিখ', quoteNumber: 'নম্বর',
        emptyQuotes: 'এই শাখায় এখনো কোনো কোটেশন সেভ করা হয়নি।', by: 'সেভ করেছেন', rateVersion: 'দামের সংস্করণ', details: 'হিসাব দেখুন',
        emptyResult: 'ফর্ম পূরণ করে "হিসাব করুন" চাপুন।',
    },
    en: {
        title: 'Print cost', quotes: 'Saved quotes', prices: 'Set prices', calculator: 'Calculator', navLabel: 'Print cost pages',
        size: 'Paper size', gsm: 'Paper GSM', color: 'Print colour', colors: { bw: 'Black and white', color: 'Colour' }, duplex: 'Print on both sides',
        lamination: 'Lamination', laminations: { none: 'None', matt: 'Matt', gloss: 'Gloss' }, binding: 'Binding', noBinding: 'None',
        pages: 'Pages in each copy', copies: 'Number of copies', urgent: 'Urgent job', calculate: 'Calculate',
        sizeNote: 'A page is one side. When printing on both sides, two pages share one sheet.',
        result: 'Price', total: 'Total', subtotal: 'Subtotal', stale: 'The form has changed. The price below is out of date until you calculate again.',
        lines: { print: 'Printing', paper: 'Paper', lamination: 'Lamination', binding: 'Binding', discount: 'Quantity discount', minimum: 'Raised to the minimum charge', urgent: 'Urgent charge' },
        units: { sides: 'pages', sheets: 'sheets', copies: 'copies' },
        note: 'Note (optional)', noteHint: 'For example who it is for or what the job is. Do not write a phone number or address here.', saveQuote: 'Save quote', saving: 'Saving…',
        saveHint: 'A saved quote keeps this price and breakdown as they are, even if the prices change later.',
        noRates: 'This shop has not set its print prices yet.', askManager: 'Ask the owner or a manager to set the prices.', setPrices: 'Set prices',
        quote: 'Quote', open: 'Open and print', print: 'Print quote', useForJob: 'Open a job from this quote', quoteDate: 'Date', quoteNumber: 'Number',
        emptyQuotes: 'No quotes have been saved in this branch yet.', by: 'Saved by', rateVersion: 'Price version', details: 'Show breakdown',
        emptyResult: 'Fill in the form and press Calculate.',
    },
};

export const printRatesCopy = {
    bn: {
        title: 'প্রিন্টের দাম ঠিক করুন', version: 'বর্তমান সংস্করণ', unset: 'এখনো দাম ঠিক করা হয়নি।',
        intro: 'দোকানের দাম এখানে একবার ঠিক করুন। হিসাবের পাতা এই দাম দিয়েই চলে। সেভ করলে নতুন সংস্করণ তৈরি হয়; আগে সেভ করা কোটেশন বদলায় না।',
        sizesTitle: 'কাগজের মাপ ও প্রিন্টের দাম', offer: 'এই মাপে কাজ করি', bw: 'সাদাকালো, প্রতি পাতায় (টাকা)', color: 'রঙিন, প্রতি পাতায় (টাকা)',
        sizeHint: 'পাতা মানে এক পিঠ। যে রঙের কাজ করেন না, তার ঘর ফাঁকা রাখুন।',
        papers: 'কাগজ, প্রতি শিটে', gsm: 'GSM', paperPrice: 'দাম (টাকা)', paperHint: 'কাগজের দাম প্রিন্টের দামেই ধরা থাকলে ০ লিখুন।', addPaper: 'আরেকটি GSM যোগ করুন', remove: 'বাদ দিন',
        lamination: 'ল্যামিনেশন, প্রতি শিটে (টাকা)', matt: 'ম্যাট', gloss: 'গ্লস', laminationHint: 'যে ধরন করেন না, তার ঘর ফাঁকা রাখুন।',
        bindingTitle: 'বাইন্ডিং', bindingHint: 'প্রতি কপিতে একবার ধরা হয়।', bindingBn: 'নাম (বাংলায়)', bindingEn: 'নাম (ইংরেজিতে, ঐচ্ছিক)', bindingPrice: 'দাম, প্রতি কপি (টাকা)', addBinding: 'বাইন্ডিং যোগ করুন',
        discountsTitle: 'পরিমাণে ছাড়', discountsHint: 'মোট পাতা (পাতা × কপি) এই সংখ্যায় পৌঁছালে উপমোট থেকে এই শতাংশ কাটা হয়। বেশি পাতায় ছাড় বেশি হতে হবে। পয়সার নিচের অংশ বাদ যায়।',
        minSides: 'মোট পাতা কমপক্ষে', percent: 'ছাড় (%)', addTier: 'ধাপ যোগ করুন',
        chargesTitle: 'সর্বনিম্ন ও জরুরি চার্জ', minimum: 'সর্বনিম্ন চার্জ (টাকা)', minimumHint: 'ছাড়ের পরে মোট এর কম হলে এই টাকা নেওয়া হয়। না চাইলে ০ লিখুন।',
        urgentPercent: 'জরুরি কাজে অতিরিক্ত (%)', urgentFlat: 'জরুরি কাজে অতিরিক্ত নির্দিষ্ট টাকা', urgentHint: 'সর্বনিম্ন চার্জ ধরার পরের টাকার উপর শতাংশ, তার সাথে নির্দিষ্ট টাকা যোগ হয়।',
        save: 'দাম সেভ করুন', saving: 'সেভ হচ্ছে…',
    },
    en: {
        title: 'Set print prices', version: 'Current version', unset: 'The prices have not been set yet.',
        intro: 'Set the shop prices here once. The calculator uses them. Saving makes a new version; quotes saved earlier do not change.',
        sizesTitle: 'Paper sizes and print prices', offer: 'We work in this size', bw: 'Black and white, per page (taka)', color: 'Colour, per page (taka)',
        sizeHint: 'A page is one side. Leave a colour empty if you do not offer it.',
        papers: 'Paper, per sheet', gsm: 'GSM', paperPrice: 'Price (taka)', paperHint: 'Write 0 when the paper is already in the print price.', addPaper: 'Add another GSM', remove: 'Remove',
        lamination: 'Lamination, per sheet (taka)', matt: 'Matt', gloss: 'Gloss', laminationHint: 'Leave a type empty if you do not offer it.',
        bindingTitle: 'Binding', bindingHint: 'Charged once for each copy.', bindingBn: 'Name (Bangla)', bindingEn: 'Name (English, optional)', bindingPrice: 'Price per copy (taka)', addBinding: 'Add binding',
        discountsTitle: 'Quantity discounts', discountsHint: 'When the total pages (pages × copies) reach this number, this percent is taken off the subtotal. A higher page count needs a bigger discount. Amounts below one poisha are dropped.',
        minSides: 'Total pages at least', percent: 'Discount (%)', addTier: 'Add a step',
        chargesTitle: 'Minimum and urgent charges', minimum: 'Minimum charge (taka)', minimumHint: 'When the total after the discount is lower than this, this amount is charged. Write 0 for none.',
        urgentPercent: 'Extra for urgent jobs (%)', urgentFlat: 'Extra flat amount for urgent jobs', urgentHint: 'The percent is taken on the amount after the minimum charge, and the flat amount is added to it.',
        save: 'Save prices', saving: 'Saving…',
    },
};

/** The price lines of a job, from the first line to the total. It shows a saved quote exactly as it was saved. */
/** The job a quote was made for, in one line. */
export function jobSummary(input: JobInput, locale: Locale) {
    const copy = printCostCopy[locale];
    const count = (value: number) => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(value);

    return [
        input.size, `${count(input.gsm)} GSM`, copy.colors[input.color], input.duplex ? copy.duplex : null,
        `${count(input.pages)} ${copy.units.sides} × ${count(input.copies)} ${copy.units.copies}`,
        input.lamination === 'none' ? null : `${copy.lamination}: ${copy.laminations[input.lamination]}`,
        input.urgent ? copy.urgent : null, input.binding === null ? null : copy.binding,
    ].filter(Boolean).join(' · ');
}

export function Breakdown({ result, locale }: { result: Result; locale: Locale }) {
    const copy = printCostCopy[locale];
    const count = (value: number) => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(value);
    const zero = (value: string) => Number(value) === 0;
    const adjusted = !zero(result.discount) || !zero(result.minimum_adjustment) || !zero(result.urgent);
    const row = (key: string, label: string, amount: string, detail?: string, strong = false) => (
        <li key={key} className={'flex items-baseline justify-between gap-4 py-2 ' + (strong ? 'border-t-2 border-slate-300 text-lg font-bold' : '')}>
            <span className="min-w-0">
                <span className="block">{label}</span>
                {detail && <span className="block text-sm font-normal text-slate-600">{detail}</span>}
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{taka(amount, locale)}</span>
        </li>
    );
    const unit = { print: copy.units.sides, paper: copy.units.sheets, lamination: copy.units.sheets, binding: copy.units.copies };

    return (
        <ul className="divide-y divide-slate-200">
            {result.lines.map((line) => {
                const name = locale === 'bn' ? line.name_bn : line.name_en ?? line.name_bn;
                const label = line.key === 'paper' ? `${copy.lines.paper} (${count(line.gsm ?? 0)} GSM)`
                    : line.key === 'lamination' ? `${copy.lines.lamination} (${copy.laminations[line.type ?? 'matt']})`
                        : line.key === 'binding' ? `${copy.lines.binding}: ${name}` : copy.lines.print;

                return row(line.key, label, line.amount, `${count(line.quantity)} ${unit[line.key]} × ${taka(line.rate, locale)}`);
            })}
            {adjusted && row('subtotal', copy.subtotal, result.subtotal)}
            {!zero(result.discount) && row('discount', `${copy.lines.discount} (${count(Number(result.discount_percent))}%)`, '-' + result.discount)}
            {!zero(result.minimum_adjustment) && row('minimum', copy.lines.minimum, result.minimum_adjustment)}
            {!zero(result.urgent) && row('urgent', copy.lines.urgent, result.urgent)}
            {row('total', copy.total, result.total, undefined, true)}
        </ul>
    );
}

export function PrintCostLayout({ shop, title, nav, current, children, error }: {
    shop: JobShop; title: string; nav: Nav; current: 'calculator' | 'quotes' | 'rates'; children: ReactNode; error?: string;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = printCostCopy[locale];
    const item = textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4';

    return (
        <ShopManagementLayout title={title} shop={shop} error={error} wide>
            <p className="text-sm font-semibold text-slate-700">{locale === 'bn' ? shop.branch_bn : shop.branch_en ?? shop.branch_bn}</p>
            <nav className="mb-2 flex flex-wrap gap-x-4" aria-label={copy.navLabel}>
                <Link href={nav.calculator} className={item} aria-current={current === 'calculator' ? 'page' : undefined}>{copy.calculator}</Link>
                <Link href={nav.quotes} className={item} aria-current={current === 'quotes' ? 'page' : undefined}>{copy.quotes}</Link>
                {nav.rates && <Link href={nav.rates} className={item} aria-current={current === 'rates' ? 'page' : undefined}>{copy.prices}</Link>}
            </nav>
            {children}
        </ShopManagementLayout>
    );
}
