import type { IconName } from './Icon';
import type { shopCopy } from './copy';

/**
 * The shop menu is defined here in source control; its sections follow the menu table in docs/UI_Menu_and_CRUD_V4.md
 * (section 2.3). A page that is not built yet is not listed. The server decides who may open each page (`ShopMenu`
 * in PHP): it sends a URL only for pages the signed-in person can use, and every route checks access again. Items
 * without a URL are hidden, and a section with no visible item is hidden.
 */
export type LinkKey =
    | 'today' | 'photoStudio' | 'photoResize' | 'signatureResize' | 'idCopy' | 'scanner' | 'pdfTools' | 'codes' | 'banglaTools' | 'cvBuilder' | 'voterSlip' | 'newJob' | 'jobs' | 'fileTransfer'
    | 'printers' | 'printCost' | 'printQuotes' | 'printPrices' | 'templates' | 'customers' | 'counter' | 'invoices' | 'expenses' | 'cashbook' | 'cashShifts' | 'bankReconciliation' | 'inventory'
    | 'salesReport' | 'duesReport' | 'incomeExpense' | 'management' | 'shopSettings' | 'catalog' | 'subscription' | 'support' | 'newShop' | 'platformHome' | 'platformShops' | 'platformPlans'
    | 'platformBilling';

export type SectionId = keyof typeof shopCopy.bn.sections;

export type MenuSection = { id: SectionId; icon: IconName; items: LinkKey[] };

export const shopMenu: MenuSection[] = [
    { id: 'home', icon: 'home', items: ['today'] },
    { id: 'photo', icon: 'camera', items: ['photoStudio', 'photoResize', 'signatureResize'] },
    { id: 'documents', icon: 'file', items: ['idCopy', 'scanner', 'pdfTools', 'codes'] },
    { id: 'write', icon: 'pen', items: ['cvBuilder', 'banglaTools', 'templates'] },
    { id: 'jobs', icon: 'clipboard', items: ['newJob', 'jobs', 'fileTransfer', 'printCost', 'printQuotes', 'printers', 'printPrices'] },
    { id: 'online', icon: 'globe', items: ['voterSlip'] },
    { id: 'customers', icon: 'users', items: ['customers'] },
    { id: 'money', icon: 'wallet', items: ['counter', 'invoices', 'expenses', 'cashbook', 'cashShifts', 'bankReconciliation', 'inventory'] },
    { id: 'reports', icon: 'chart', items: ['salesReport', 'duesReport', 'incomeExpense'] },
    { id: 'settings', icon: 'sliders', items: ['management', 'shopSettings', 'catalog', 'subscription', 'support', 'newShop'] },
    { id: 'platform', icon: 'shield', items: ['platformHome', 'platformShops', 'platformPlans', 'platformBilling'] },
];

/** The six tasks shown as large cards, in this order. A card appears only when its page is available. */
export const quickTasks: { id: LinkKey; icon: IconName }[] = [
    { id: 'photoStudio', icon: 'camera' },
    { id: 'idCopy', icon: 'idCard' },
    { id: 'signatureResize', icon: 'pen' },
    { id: 'pdfTools', icon: 'file' },
    { id: 'newJob', icon: 'clipboard' },
    { id: 'counter', icon: 'receipt' },
];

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
    let best: { id: LinkKey; length: number } | null = null;
    for (const section of sections) {
        for (const item of section.items) {
            const path = pathOf(item.href);
            const matches = current === path || (item.id !== 'today' && current.startsWith(path + '/'));
            if (matches && (best === null || path.length > best.length)) {
                best = { id: item.id, length: path.length };
            }
        }
    }

    return best?.id ?? null;
}
