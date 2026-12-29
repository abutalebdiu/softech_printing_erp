import { usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { type SharedProps } from './AccountLayout';
import type { JobShop } from './jobs';
import SalesInvoiceLayout from './SalesInvoiceLayout';
import type { FrameProps } from './ShopManagementLayout';
import { Tabs } from './page';

export type InventoryTab = 'stock' | 'suppliers' | 'purchases';
export type InventoryLinks = Record<InventoryTab, string>;

export const inventoryCopy = {
    bn: {
        stock: 'স্টক', suppliers: 'সরবরাহকারী', purchases: 'ক্রয় গ্রহণ', addProduct: 'পণ্য যোগ করুন', editProduct: 'পণ্যের তথ্য বদলান',
        addSupplier: 'সরবরাহকারী যোগ করুন', editSupplier: 'সরবরাহকারীর তথ্য বদলান', receive: 'ক্রয় গ্রহণ করুন',
        emptyStock: 'এই দোকানে কোনো পণ্য যোগ করা হয়নি।', emptySuppliers: 'কোনো সরবরাহকারী যোগ করা হয়নি।', emptyPurchases: 'এই শাখায় কোনো ক্রয় গ্রহণ করা হয়নি।',
        sku: 'পণ্যের কোড', nameBn: 'পণ্যের বাংলা নাম', nameEn: 'পণ্যের ইংরেজি নাম (ঐচ্ছিক)', unit: 'স্টকের একক',
        reorder: 'কম স্টকের সীমা', onHand: 'শাখার স্টক', low: 'স্টক কম', active: 'চালু', inactive: 'বন্ধ', archived: 'আর্কাইভে',
        name: 'সরবরাহকারীর নাম', phone: 'ফোন (ঐচ্ছিক)', email: 'ইমেইল (ঐচ্ছিক)', address: 'ঠিকানা (ঐচ্ছিক)',
        save: 'সংরক্ষণ করুন', saving: 'সংরক্ষণ হচ্ছে…', archive: 'আর্কাইভ করুন', restore: 'ফিরিয়ে আনুন', confirmArchive: 'এই সরবরাহকারীকে আর্কাইভ করবেন?',
        supplier: 'সরবরাহকারী', product: 'পণ্য', select: 'বেছে নিন', search: 'খুঁজুন', more: 'আরও নির্দিষ্ট করে খুঁজুন।', searchFailed: 'খোঁজা যায়নি। আবার চেষ্টা করুন।',
        receivedOn: 'পণ্য পাওয়ার তারিখ', reference: 'সরবরাহকারীর রেফারেন্স (ঐচ্ছিক)', quantity: 'পরিমাণ', unitCost: 'একক ক্রয়দর (৳)',
        addLine: 'পণ্য যোগ করুন', remove: 'সরান', purchaseItems: 'প্রাপ্ত পণ্য', confirmReceive: 'এই পণ্যগুলো স্টকে যোগ করবেন?',
        notInAccounts: 'ক্রয় গ্রহণ করলে শুধু স্টক বাড়ে। আয়-ব্যয়ের রিপোর্ট বা ক্যাশবুকে কিছু লেখা হয় না। টাকা দিলে সেটি খরচ হিসেবেও লিখুন।',
        recordPayment: 'খরচ লিখুন', open: 'বিস্তারিত দেখুন',
        movements: 'স্টকের লেনদেন', noMovements: 'এই শাখায় এই পণ্যের স্টক লেনদেন নেই।',
        issue: 'স্টক থেকে বের করুন', count: 'গোনা স্টক মিলান', received: 'ক্রয়ে যোগ হয়েছে', voided: 'ক্রয় বাতিল', adjusted: 'গুনে সমন্বয়', issued: 'বের করা হয়েছে',
        issuedQuantity: 'বের করার পরিমাণ', countedQuantity: 'গুনে পাওয়া পরিমাণ', reason: 'কারণ (ঐচ্ছিক)',
        before: 'আগের স্টক', after: 'পরের স্টক', confirmIssue: 'এই পরিমাণ স্টক থেকে বের করবেন?', confirmCount: 'গোনা পরিমাণ অনুযায়ী স্টক মিলাবেন?',
        units: { item: 'টি', pack: 'প্যাক', ream: 'রিম', sheet: 'শিট', roll: 'রোল', box: 'বাক্স', kg: 'কেজি', litre: 'লিটার' },
    },
    en: {
        stock: 'Stock', suppliers: 'Suppliers', purchases: 'Purchase receipts', addProduct: 'Add product', editProduct: 'Edit product',
        addSupplier: 'Add supplier', editSupplier: 'Edit supplier', receive: 'Receive a purchase',
        emptyStock: 'This shop has no products yet.', emptySuppliers: 'There are no suppliers yet.', emptyPurchases: 'This branch has no purchase receipts.',
        sku: 'Product code', nameBn: 'Bangla product name', nameEn: 'English product name (optional)', unit: 'Stock unit',
        reorder: 'Low-stock threshold', onHand: 'Branch stock', low: 'Low stock', active: 'Active', inactive: 'Inactive', archived: 'Archived',
        name: 'Supplier name', phone: 'Phone (optional)', email: 'Email (optional)', address: 'Address (optional)',
        save: 'Save', saving: 'Saving…', archive: 'Archive', restore: 'Restore', confirmArchive: 'Archive this supplier?',
        supplier: 'Supplier', product: 'Product', select: 'Select', search: 'Search', more: 'Enter a more specific search.', searchFailed: 'Search failed. Try again.',
        receivedOn: 'Date goods arrived', reference: 'Supplier reference (optional)', quantity: 'Quantity', unitCost: 'Unit cost (BDT)',
        addLine: 'Add product', remove: 'Remove', purchaseItems: 'Goods received', confirmReceive: 'Add these goods to stock?',
        notInAccounts: 'Receiving goods only adds them to stock. Nothing is written to the income and expense report or the cashbook. Record what you pay as an expense too.',
        recordPayment: 'Record an expense', open: 'View details',
        movements: 'Stock movements', noMovements: 'This product has no stock movements in this branch.',
        issue: 'Issue stock', count: 'Reconcile stock count', received: 'Purchase receipt', voided: 'Purchase voided', adjusted: 'Count adjustment', issued: 'Stock issue',
        issuedQuantity: 'Quantity to issue', countedQuantity: 'Counted quantity', reason: 'Reason (optional)',
        before: 'Stock before', after: 'Stock after', confirmIssue: 'Issue this quantity from stock?', confirmCount: 'Adjust stock to the counted quantity?',
        units: { item: 'item', pack: 'pack', ream: 'ream', sheet: 'sheet', roll: 'roll', box: 'box', kg: 'kg', litre: 'litre' },
    },
};

export type StockUnit = keyof typeof inventoryCopy.en.units;

export function inventoryQuantity(value: string, locale: 'bn' | 'en') {
    const negative = value.startsWith('-');
    const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
    const places = fraction.replace(/0+$/, '');
    const integer = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(BigInt(whole));
    const digits = locale === 'bn' ? places.replace(/[0-9]/g, (digit) => '০১২৩৪৫৬৭৮৯'[Number(digit)]) : places;

    return (negative ? '−' : '') + (places ? `${integer}.${digits}` : integer);
}

export default function InventoryLayout({ shop, title, tab, nav, error, children, ...frame }: {
    shop: JobShop; title: string; tab: InventoryTab; nav: InventoryLinks; error?: string; children: ReactNode;
} & FrameProps) {
    const { locale } = usePage<SharedProps>().props;
    const copy = inventoryCopy[locale];
    const links: InventoryTab[] = ['stock', 'suppliers', 'purchases'];

    return (
        <SalesInvoiceLayout shop={shop} title={title} error={error} {...frame}>
            <Tabs label={copy.stock} tabs={links.map((key) => ({
                href: nav[key], label: copy[key], icon: ({ stock: 'box', suppliers: 'truck', purchases: 'receipt' } as const)[key], current: tab === key,
            }))} />
            {children}
        </SalesInvoiceLayout>
    );
}
