import { usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { type SharedProps } from './AccountLayout';
import type { JobShop } from './jobs';
import ShopManagementLayout, { BranchLine, type FrameProps } from './ShopManagementLayout';

export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'bank';

export const paymentMethods = {
    bn: { cash: 'নগদ', bkash: 'বিকাশ', nagad: 'নগদ মোবাইল ব্যাংকিং', bank: 'ব্যাংক ট্রান্সফার' },
    en: { cash: 'Cash', bkash: 'bKash', nagad: 'Nagad', bank: 'Bank transfer' },
};

export const salesCopy = {
    bn: {
        invoices: 'বিলের তালিকা', jobs: 'বিল করার কাজ', back: 'কাজের পাতায় ফিরুন',
        preview: 'বিল দেখে নিন', issue: 'বিল তৈরি করুন', issuing: 'বিল তৈরি হচ্ছে…', open: 'বিল দেখুন',
        emptyInvoices: 'এই শাখায় এখনো বিল তৈরি হয়নি।', emptyJobs: 'এই শাখায় বিল করার মতো কাজ নেই।',
        due: 'বাকি', confirmed: 'বিল তৈরির পর এর দাম ও সার্ভিস স্থির থাকবে।',
        dueInvoices: 'বাকি বিল', emptyDue: 'এই শাখায় বাকি বিল নেই।',
        counterSale: 'কাউন্টার বিক্রি', newCounterSale: 'নতুন বিক্রি', confirmCounter: 'এই মোট টাকায় বিল তৈরি করবেন?',
        confirmTitle: 'বিল তৈরি করবেন?', confirm: 'হ্যাঁ, বিল তৈরি করুন', cancel: 'ফিরে যান',
        noPayment: 'এই ধাপে টাকা জমা হবে না।',
        voidInvoice: 'বিল বাতিল করুন', voided: 'বাতিল', voidReason: 'বাতিলের কারণ', exportCsv: 'সব বিল CSV নামান', exportExcel: 'সব বিল Excel নামান',
    },
    en: {
        invoices: 'Invoices', jobs: 'Jobs to bill', back: 'Back to workspace',
        preview: 'Review invoice', issue: 'Issue invoice', issuing: 'Issuing invoice…', open: 'View invoice',
        emptyInvoices: 'This branch has no invoices yet.', emptyJobs: 'This branch has no jobs ready for billing.',
        due: 'Amount due', confirmed: 'Issuing the invoice locks its services and prices.',
        dueInvoices: 'Unpaid balances', emptyDue: 'This branch has no unpaid balances.',
        counterSale: 'Counter sale', newCounterSale: 'New sale', confirmCounter: 'Issue an invoice for this total?',
        confirmTitle: 'Issue this invoice?', confirm: 'Yes, issue invoice', cancel: 'Back',
        noPayment: 'Payment is recorded separately.',
        voidInvoice: 'Void invoice', voided: 'Void', voidReason: 'Reason for voiding', exportCsv: 'Download all invoices (CSV)', exportExcel: 'Download all invoices (Excel)',
    },
};

export default function SalesInvoiceLayout({ shop, title, children, error, ...frame }: {
    shop: JobShop; title: string; children: ReactNode; error?: string;
} & FrameProps) {
    const { locale } = usePage<SharedProps>().props;
    return (
        <ShopManagementLayout title={title} shop={shop} wide error={error} {...frame}>
            <BranchLine shop={shop} />
            {children}
        </ShopManagementLayout>
    );
}
