import type { IconName } from './Icon';
import type { shopCopy } from './copy';

/**
 * The shop menu is defined here in source control; its sections follow the menu table in docs/UI_Menu_and_CRUD_V4.md
 * (section 2.3). A page that is not built yet is not listed. The server decides who may open each page (`ShopMenu`
 * in PHP): it sends a URL only for pages the signed-in person can use, and every route checks access again. Items
 * without a URL are hidden, and a section with no visible item is hidden.
 */
export type LinkKey =
    | 'today' | 'photoStudio' | 'photoResize' | 'signatureResize' | 'idCopy' | 'scanner' | 'pdfTools' | 'codes' | 'banglaTools' | 'cvBuilder' | 'voterLists' | 'voterCentres' | 'voterCandidates' | 'voterSlip' | 'voterBackup' | 'newJob' | 'jobs' | 'fileTransfer' | 'printOrders' | 'printDues'
    | 'printers' | 'printCost' | 'printQuotes' | 'printPrices' | 'templates' | 'customers' | 'counter' | 'invoices' | 'expenses' | 'payroll' | 'cashbook' | 'cashShifts' | 'bankReconciliation' | 'inventory'
    | 'daySummary' | 'salesReport' | 'duesReport' | 'incomeExpense' | 'serviceProfit' | 'management' | 'shopSettings' | 'catalog' | 'subscription' | 'support' | 'newShop' | 'platformHome' | 'platformShops' | 'platformCustomers'
    | 'platformRequests' | 'platformVoterSlips' | 'platformSupport' | 'platformPlans' | 'platformCoupons' | 'platformPages' | 'platformBilling' | 'platformMessaging' | 'platformMessages' | 'platformSettings'
    | 'pdfForm' | 'ageCalculator' | 'bulkCards' | 'memoBook' | 'photoSheet' | 'cardSheet' | 'booklet' | 'poster';

export type SectionId = keyof typeof shopCopy.bn.sections;

export type MenuSection = { id: SectionId; icon: IconName; items: LinkKey[] };

export const shopMenu: MenuSection[] = [
    { id: 'home', icon: 'home', items: ['today'] },
    { id: 'photo', icon: 'camera', items: ['photoStudio', 'photoResize', 'signatureResize', 'photoSheet'] },
    { id: 'documents', icon: 'file', items: ['idCopy', 'scanner', 'pdfTools', 'pdfForm', 'codes'] },
    { id: 'write', icon: 'pen', items: ['cvBuilder', 'banglaTools', 'templates', 'bulkCards', 'ageCalculator'] },
    { id: 'press', icon: 'grid', items: ['cardSheet', 'booklet', 'poster', 'memoBook'] },
    { id: 'jobs', icon: 'clipboard', items: ['newJob', 'jobs', 'fileTransfer', 'printOrders', 'printCost', 'printQuotes', 'printers', 'printPrices'] },
    { id: 'voter', icon: 'ballot', items: ['voterLists', 'voterCentres', 'voterCandidates', 'voterSlip', 'voterBackup'] },
    { id: 'customers', icon: 'users', items: ['customers'] },
    { id: 'money', icon: 'wallet', items: ['printDues', 'counter', 'invoices', 'expenses', 'payroll', 'cashbook', 'cashShifts', 'bankReconciliation', 'inventory'] },
    { id: 'reports', icon: 'chart', items: ['daySummary', 'salesReport', 'duesReport', 'incomeExpense', 'serviceProfit'] },
    { id: 'settings', icon: 'sliders', items: ['management', 'shopSettings', 'catalog', 'subscription', 'support', 'newShop'] },
    { id: 'platform', icon: 'shield', items: ['platformHome', 'platformRequests', 'platformShops', 'platformCustomers', 'platformVoterSlips', 'platformSupport', 'platformPlans', 'platformCoupons', 'platformPages', 'platformBilling', 'platformMessaging', 'platformMessages', 'platformSettings'] },
];

/** The picture beside each page in the menu. */
export const itemIcons: Record<LinkKey, IconName> = {
    today: 'home', photoStudio: 'camera', photoResize: 'image', signatureResize: 'pen', idCopy: 'idCard', scanner: 'scan', pdfTools: 'file',
    codes: 'qr', banglaTools: 'globe', cvBuilder: 'cv', templates: 'clipboard', newJob: 'plus', jobs: 'board', fileTransfer: 'upload',
    printOrders: 'printer', printCost: 'calculator', printQuotes: 'file', printers: 'printer', printPrices: 'tag', voterLists: 'list',
    voterCentres: 'pin', voterCandidates: 'users', voterSlip: 'printer', voterBackup: 'save', customers: 'users', printDues: 'cash',
    counter: 'receipt', invoices: 'file', expenses: 'wallet', payroll: 'cash', cashbook: 'book', cashShifts: 'clock', bankReconciliation: 'bank',
    inventory: 'box', daySummary: 'calendar', salesReport: 'chart', duesReport: 'clock', incomeExpense: 'chart', serviceProfit: 'target', management: 'users', shopSettings: 'sliders',
    catalog: 'tag', subscription: 'calendar', support: 'help', newShop: 'store', platformHome: 'chart', platformShops: 'store',
    platformCustomers: 'users', platformRequests: 'check', platformVoterSlips: 'ballot', platformSupport: 'help', platformPlans: 'calendar', platformCoupons: 'tag',
    platformPages: 'file', platformBilling: 'cash', platformMessaging: 'send', platformMessages: 'mail', platformSettings: 'sliders', pdfForm: 'pen', ageCalculator: 'calendar', bulkCards: 'idCard', memoBook: 'receipt',
    photoSheet: 'grid', cardSheet: 'crop', booklet: 'book', poster: 'zoom',
};

/**
 * Other words people use for a page, so the menu search finds it by what they call it. Bangla and English words sit
 * together, because a shopkeeper types whichever comes first to mind.
 */
export const menuWords: Record<LinkKey, string> = {
    today: 'dashboard home হোম ড্যাশবোর্ড আজ',
    photoStudio: 'passport stamp visa পাসপোর্ট স্ট্যাম্প ভিসা ছবি',
    photoResize: 'resize compress kb রিসাইজ কেবি ছবি ছোট',
    signatureResize: 'sign signature সাক্ষর স্বাক্ষর সিগনেচার সই',
    idCopy: 'nid national id photocopy এনআইডি পরিচয়পত্র আইডি ফটোকপি ভোটার আইডি',
    scanner: 'scan scanner স্ক্যান',
    pdfTools: 'pdf merge split পিডিএফ জোড়া ভাগ',
    codes: 'qr barcode কিউআর বারকোড',
    banglaTools: 'bijoy unicode converter বিজয় ইউনিকোড কনভার্টার',
    cvBuilder: 'cv resume biodata সিভি বায়োডাটা',
    voterLists: 'voter list pdf ভোটার তালিকা লিস্ট',
    voterCentres: 'polling centre center ভোট কেন্দ্র',
    voterCandidates: 'candidate chairman member symbol প্রার্থী চেয়ারম্যান মেম্বার প্রতীক মার্কা',
    voterSlip: 'voter slip print ভোটার স্লিপ ছাপা তৈরি',
    voterBackup: 'voter backup restore ভোটার ব্যাকআপ ফেরত',
    newJob: 'new order job অর্ডার নতুন কাজ',
    jobs: 'job order list অর্ডার কাজের তালিকা',
    fileTransfer: 'upload mobile file আপলোড মোবাইল ফাইল',
    printOrders: 'print order token প্রিন্ট অর্ডার টোকেন ছাপা',
    printDues: 'print money due token প্রিন্ট টাকা বাকি টোকেন বিল',
    printers: 'printer প্রিন্টার',
    printCost: 'price estimate calculator দাম হিসাব খরচ',
    printQuotes: 'quotation quote estimate কোটেশন',
    printPrices: 'rate price রেট দাম',
    templates: 'template letter application টেমপ্লেট চিঠি আবেদন',
    customers: 'customer client কাস্টমার খরিদ্দার',
    counter: 'sale sell pos receive money বিক্রি টাকা নিন বিল',
    invoices: 'bill invoice receipt due বিল রসিদ বাকি',
    expenses: 'expense cost খরচ ব্যয়',
    payroll: 'salary attendance advance wage staff বেতন হাজিরা অগ্রিম মজুরি কর্মী',
    cashbook: 'cash ক্যাশ নগদ',
    cashShifts: 'shift drawer শিফট ড্রয়ার',
    bankReconciliation: 'bank reconcile ব্যাংক মেলান',
    inventory: 'stock inventory purchase supplier paper মজুত স্টক ক্রয় সরবরাহকারী কাগজ',
    daySummary: 'day closing daily summary দিনশেষ আজকের হিসাব ক্লোজিং',
    salesReport: 'sales report বিক্রি রিপোর্ট',
    duesReport: 'due receivable বাকি পাওনা',
    incomeExpense: 'profit loss income লাভ ক্ষতি আয় ব্যয়',
    serviceProfit: 'service profit cost margin সার্ভিস লাভ খরচ',
    management: 'staff employee branch কর্মী শাখা',
    shopSettings: 'setting logo address সেটিং লোগো ঠিকানা',
    catalog: 'service price category সার্ভিস দাম ক্যাটাগরি',
    subscription: 'plan subscription payment প্ল্যান মেয়াদ',
    support: 'help support ticket সাহায্য সমস্যা',
    newShop: 'register shop দোকান নিবন্ধন',
    platformHome: 'platform dashboard প্ল্যাটফর্ম',
    platformShops: 'shop verify দোকান যাচাই',
    platformRequests: 'approve request registration payment অনুমোদন আবেদন নিবন্ধন পেমেন্ট',
    platformCustomers: 'account user registered অ্যাকাউন্ট ব্যবহারকারী গ্রাহক',
    platformVoterSlips: 'voter slip authorisation ভোটার স্লিপ অনুমোদন',
    platformSupport: 'support ticket সহায়তা অনুরোধ',
    platformPlans: 'plan প্ল্যান',
    platformCoupons: 'coupon discount কুপন ছাড়',
    platformPages: 'website page terms ওয়েবসাইট পাতা শর্তাবলী',
    platformMessaging: 'email mail smtp sms gateway ইমেইল মেইল এসএমএস',
    platformMessages: 'mail sms history log resend failed হিস্ট্রি ইতিহাস আবার পাঠান যায়নি মেইল এসএমএস',
    platformSettings: 'settings auto approve trial whatsapp support অনুমোদন ট্রায়াল অটো হোয়াটসঅ্যাপ সাপোর্ট সেটিং',
    platformBilling: 'payment review পেমেন্ট যাচাই',
    pdfForm: 'pdf form fill sign পিডিএফ ফরম ফর্ম পূরণ স্বাক্ষর',
    ageCalculator: 'age birth date job বয়স জন্ম তারিখ চাকরি',
    bulkCards: 'id card admit certificate csv bulk আইডি কার্ড প্রবেশপত্র অ্যাডমিট সার্টিফিকেট সনদ',
    memoBook: 'cash memo bill challan receipt book ক্যাশ মেমো বিল বই চালান রসিদ',
    photoSheet: 'photo sheet stamp passport 3r 4r ছবি শিট স্ট্যাম্প পাসপোর্ট সাজানো',
    cardSheet: 'visiting card imposition cut marks ভিজিটিং কার্ড সাজানো কাটার দাগ',
    booklet: 'booklet n-up fold বুকলেট বই ভাঁজ',
    poster: 'poster tile banner পোস্টার ব্যানার ভাগ',
};

type MenuNames = { sections: Record<SectionId, string>; items: Record<LinkKey, string> };

/** The same letters can be stored in two ways in Bangla, so both sides are normalised before they are compared. */
const plain = (text: string) => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

/** The pages whose name, section or other word contains every word typed, in either language. */
export function searchMenu(sections: ResolvedSection[], query: string, names: MenuNames[]) {
    const words = plain(query).split(' ').filter(Boolean);
    if (words.length === 0) return [];

    return sections.flatMap((section) => section.items
        .filter((item) => {
            const text = plain([...names.flatMap((name) => [name.items[item.id], name.sections[section.id]]), menuWords[item.id]].join(' '));

            return words.every((word) => text.includes(word));
        })
        .map((item) => ({ ...item, section: section.id })));
}

/** The six tasks shown as large cards, in this order. A card appears only when its page is available. */
export const quickTasks: { id: LinkKey; icon: IconName }[] = [
    { id: 'photoStudio', icon: 'camera' },
    { id: 'idCopy', icon: 'idCard' },
    { id: 'signatureResize', icon: 'pen' },
    { id: 'pdfTools', icon: 'file' },
    { id: 'newJob', icon: 'clipboard' },
    { id: 'counter', icon: 'receipt' },
];

/** The tasks the phone's bottom bar may hold, the most used first. */
const barOrder: { id: LinkKey; icon: IconName }[] = [
    { id: 'today', icon: 'home' }, { id: 'newJob', icon: 'plus' }, { id: 'jobs', icon: 'clipboard' }, { id: 'counter', icon: 'receipt' },
    { id: 'customers', icon: 'users' }, { id: 'invoices', icon: 'file' }, { id: 'photoStudio', icon: 'camera' }, { id: 'idCopy', icon: 'idCard' },
    // For an account that only runs the platform and has no shop.
    { id: 'platformHome', icon: 'chart' }, { id: 'platformRequests', icon: 'check' }, { id: 'platformShops', icon: 'home' }, { id: 'platformSupport', icon: 'help' }, { id: 'platformBilling', icon: 'wallet' },
];

/** The first four of them the person may open. The bar's fifth place is the menu button. */
export function barItems(urls: MenuUrls): { id: LinkKey; icon: IconName; href: string }[] {
    return barOrder.flatMap(({ id, icon }) => {
        const href = urls[id];

        return href ? [{ id, icon, href }] : [];
    }).slice(0, 4);
}

export type MenuUrls = Partial<Record<LinkKey, string | null>>;
export type ResolvedSection = { id: SectionId; icon: IconName; items: { id: LinkKey; href: string }[] };

export function resolveMenu(urls: MenuUrls): ResolvedSection[] {
    return shopMenu
        .map((section) => ({
            id: section.id,
            icon: section.icon,
            items: section.items.flatMap((id) => {
                const href = urls[id];

                return href ? [{ id, href }] : [];
            }),
        }))
        .filter((section) => section.items.length > 0);
}

export function pathOf(url: string): string {
    try {
        return new URL(url, 'http://localhost').pathname.replace(/\/+$/, '') || '/';
    } catch {
        return url;
    }
}

/** The icon of the menu section the current page belongs to, or null when the page is not in the menu. */
export function activeSectionIcon(sections: ResolvedSection[], currentUrl: string): IconName | null {
    const item = activeItem(sections, currentUrl);

    return sections.find((section) => section.items.some((entry) => entry.id === item))?.icon ?? null;
}

/** Finds the menu item that matches the current page. The longest matching path wins. */
export function activeItem(sections: ResolvedSection[], currentUrl: string): LinkKey | null {
    const current = pathOf(currentUrl);
    // One shop's voter slip page sits under that shop's address but belongs to the voter slip entry.
    if (/^\/admin\/shops\/[^/]+\/voter-slips$/.test(current) && sections.some((section) => section.items.some((item) => item.id === 'platformVoterSlips'))) {
        return 'platformVoterSlips';
    }
    let best: { id: LinkKey; length: number } | null = null;
    for (const section of sections) {
        for (const item of section.items) {
            const path = pathOf(item.href);
            const matches = current === path || (item.id !== 'today' && item.id !== 'platformHome' && current.startsWith(path + '/'));
            if (matches && (best === null || path.length > best.length)) {
                best = { id: item.id, length: path.length };
            }
        }
    }

    return best?.id ?? null;
}
