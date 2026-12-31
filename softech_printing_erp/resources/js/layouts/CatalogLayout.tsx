import { usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import AccountLayout, { type SharedProps } from './AccountLayout';
import { namedInHeader, type FrameProps } from './ShopManagementLayout';
import { fieldControl } from './ui';

export type Entity = 'categories' | 'services';
export type Names = { name_bn: string; name_en: string | null };
export type Unit = 'page' | 'sheet' | 'item' | 'job' | 'hour';
export type Entry = Names & {
    id: number;
    code: string;
    active: boolean;
    archived: boolean;
    sort_order?: number;
    category_id?: number;
    unit?: Unit;
    base_price?: string;
    unit_cost?: string | null;
    is_public?: boolean;
};

export const catalogCopy = {
    bn: {
        categories: 'ক্যাটাগরি', services: 'সার্ভিস ও দাম', navigation: 'সার্ভিস তালিকা',
        categoryCreate: 'ক্যাটাগরি যোগ করুন', serviceCreate: 'সার্ভিস যোগ করুন',
        categoryEdit: 'ক্যাটাগরি সম্পাদনা', serviceEdit: 'সার্ভিস সম্পাদনা', edit: 'সম্পাদনা', archive: 'সংরক্ষণে পাঠান',
        restore: 'তালিকায় ফেরান', archiveTitle: 'সংরক্ষিত তালিকায় পাঠাবেন?', search: 'খুঁজুন',
        searchLabel: 'সার্ভিস বা ক্যাটাগরি খুঁজুন', state: 'অবস্থা', current: 'সব চলতি রেকর্ড', active: 'চালু',
        inactive: 'বন্ধ', archived: 'সংরক্ষিত', empty: 'এই তালিকায় কিছু পাওয়া যায়নি।',
        code: 'কোড (ঐচ্ছিক)', codeHint: 'খালি রাখলে নিজে থেকে বসবে। লিখলে ইংরেজি অক্ষর বা সংখ্যা দিন; মাঝে হাইফেন বা আন্ডারস্কোর দিতে পারেন।',
        nameBn: 'বাংলা নাম', nameEn: 'ইংরেজি নাম (ঐচ্ছিক)', sortOrder: 'দেখানোর ক্রম', unit: 'দামের একক',
        price: 'প্রতি এককের দাম (৳)', cost: 'প্রতি এককে আপনার খরচ (৳, ঐচ্ছিক)', costHint: 'কাগজ, কালি বা বাইরে থেকে করানোর খরচ। দিলে সার্ভিস অনুযায়ী লাভ দেখা যাবে। গ্রাহক এটি দেখেন না।', category: 'ক্যাটাগরি', chooseCategory: 'ক্যাটাগরি বাছুন',
        public: 'গ্রাহকের তালিকায় দেখানোর জন্য রাখুন', noCategory: 'সার্ভিস যোগ করার আগে একটি ক্যাটাগরি তৈরি করুন।',
        save: 'সেভ করুন', saving: 'সেভ হচ্ছে…', cancel: 'ফিরে যান', discard: 'সেভ না করে বের হবেন?',
        units: { page: 'পাতা', sheet: 'শিট', item: 'টি', job: 'কাজ', hour: 'ঘণ্টা' },
    },
    en: {
        categories: 'Categories', services: 'Services and pricing', navigation: 'Service catalog',
        categoryCreate: 'Add category', serviceCreate: 'Add service',
        categoryEdit: 'Edit category', serviceEdit: 'Edit service', edit: 'Edit', archive: 'Archive',
        restore: 'Restore', archiveTitle: 'Move this to the archive?', search: 'Search',
        searchLabel: 'Search services or categories', state: 'Status', current: 'All current records', active: 'Active',
        inactive: 'Inactive', archived: 'Archived', empty: 'There are no matching records.',
        code: 'Code (optional)', codeHint: 'Left empty, one is made for you. To write your own, use English letters or numbers; a hyphen or underscore can go between them.',
        nameBn: 'Bangla name', nameEn: 'English name (optional)', sortOrder: 'Display order', unit: 'Price unit',
        price: 'Price per unit (BDT)', cost: 'Your cost per unit (BDT, optional)', costHint: 'Paper, ink or what you pay someone else for it. With it, the profit of each service is shown. Customers never see it.', category: 'Category', chooseCategory: 'Choose a category',
        public: 'Include in the customer catalog', noCategory: 'Add a category before adding a service.',
        save: 'Save', saving: 'Saving…', cancel: 'Back', discard: 'Leave without saving?',
        units: { page: 'page', sheet: 'sheet', item: 'item', job: 'job', hour: 'hour' },
    },
};

export const control = fieldControl;

export function localizedName(names: Names, locale: 'bn' | 'en'): string {
    return locale === 'en' ? names.name_en ?? names.name_bn : names.name_bn;
}

function ShopLine({ shop }: { shop: string }) {
    const { locale, shopMenu } = usePage<SharedProps>().props;

    const named = namedInHeader(shopMenu?.heading?.[locale], shop);

    return <p className={'mb-4 text-sm font-medium text-slate-700' + (named ? ' hidden print:block' : '')}>{shop}</p>;
}

export default function CatalogLayout({ title, shop, wide, children, ...frame }: { title: string; shop: string; wide?: boolean; children: ReactNode } & FrameProps) {
    return (
        <AccountLayout title={title} wide={wide} {...frame}>
            <ShopLine shop={shop} />
            {children}
        </AccountLayout>
    );
}
