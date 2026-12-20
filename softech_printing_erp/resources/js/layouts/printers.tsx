import { Link, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { textLink, type SharedProps } from './AccountLayout';
import type { JobShop } from './jobs';
import ShopManagementLayout, { managementCopy } from './ShopManagementLayout';

export type PrinterKind = 'document' | 'photo' | 'thermal';
export type ColorMode = 'color' | 'grayscale';
export type PrinterProfile = {
    id: number; version: number; code: string; name: string; kind: PrinterKind;
    paper_sizes: string[]; default_paper: string; copies: number; color_mode: ColorMode;
};

export const printerCopy = {
    bn: {
        title: 'প্রিন্টার প্রোফাইল', add: 'প্রিন্টার যোগ করুন', edit: 'প্রিন্টার সম্পাদনা', back: 'প্রিন্টারের তালিকায় ফিরুন',
        current: 'সক্রিয়', archived: 'সংরক্ষিত', archive: 'সংরক্ষণে পাঠান', restore: 'সক্রিয় তালিকায় ফেরান',
        empty: 'এই তালিকায় কোনো প্রিন্টার নেই।', confirmArchive: 'এই প্রিন্টারটি সংরক্ষিত তালিকায় পাঠাবেন?',
        confirmRestore: 'প্রিন্টারটি সক্রিয় তালিকায় ফেরাবেন?', code: 'প্রিন্টারের কোড', name: 'প্রিন্টারের নাম',
        kind: 'প্রিন্টারের ধরন', kinds: { document: 'ডকুমেন্ট', photo: 'ফটো', thermal: 'থার্মাল' },
        paperSizes: 'কাগজের মাপ', defaultPaper: 'ডিফল্ট কাগজ', copies: 'ডিফল্ট কপির সংখ্যা',
        colorMode: 'প্রিন্টের রং', colors: { color: 'রঙিন', grayscale: 'সাদাকালো' },
        choosePaper: 'কাগজের মাপ বাছুন',
    },
    en: {
        title: 'Printer profiles', add: 'Add printer', edit: 'Edit printer', back: 'Back to printers',
        current: 'Active', archived: 'Archived', archive: 'Archive', restore: 'Restore',
        empty: 'There are no printers in this list.', confirmArchive: 'Archive this printer profile?',
        confirmRestore: 'Restore this printer profile?', code: 'Printer code', name: 'Printer name',
        kind: 'Printer type', kinds: { document: 'Document', photo: 'Photo', thermal: 'Thermal' },
        paperSizes: 'Paper sizes', defaultPaper: 'Default paper', copies: 'Default copies',
        colorMode: 'Print color', colors: { color: 'Color', grayscale: 'Grayscale' },
        choosePaper: 'Choose a paper size',
    },
};

export function PrinterLayout({ shop, title, backUrl, error, children }: {
    shop: JobShop; title: string; backUrl?: string; error?: string; children: ReactNode;
}) {
    const { locale, links } = usePage<SharedProps>().props;
    return (
        <ShopManagementLayout title={title} shop={shop} error={error} wide>
            <p className="text-sm font-semibold text-slate-700">{locale === 'bn' ? shop.branch_bn : shop.branch_en ?? shop.branch_bn}</p>
            <Link href={backUrl ?? links.dashboard} className={textLink}>{backUrl ? printerCopy[locale].back : managementCopy[locale].workspace}</Link>
            {children}
        </ShopManagementLayout>
    );
}
