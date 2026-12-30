import { usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { type SharedProps } from './AccountLayout';
import { askConfirm } from './confirm';
import ShopManagementLayout, { type Names, BranchLine } from './ShopManagementLayout';
import { StatusBadge, type BadgeTone } from './ui';

export type JobStatus = 'received' | 'processing' | 'ready' | 'delivered' | 'cancelled';
export const jobStatusTone: Record<JobStatus, BadgeTone> = { received: 'neutral', processing: 'info', ready: 'success', delivered: 'muted', cancelled: 'danger' };
export type Priority = 'normal' | 'urgent';
export type JobShop = Names & { branch_bn: string; branch_en: string | null };
export type Assignee = { id: number; name: string; eligible: boolean };
export type Worker = { id: number; name: string };
export type JobPayment = { state: 'unbilled' | 'due' | 'paid'; amount: string };
export const jobPaymentTone: Record<JobPayment['state'], BadgeTone> = { unbilled: 'warning', due: 'danger', paid: 'success' };
export type Job = { number: string; id: number; customer: string | null; status: JobStatus; priority: Priority; due: string | null; created: string; overdue?: boolean;
    url: string; assignee: Assignee | null; payment?: JobPayment | null };
export type ServiceChoice = Names & { id: number; code: string; unit: string; price: string; category?: string | null };
export type CustomerChoice = { id: number; name: string; phone: string | null };
export type Options<T> = { entries: T[]; hasMore: boolean };

export const jobCopy = {
    bn: {
        jobs: 'কাজের তালিকা', back: 'স্টুডিওতে ফিরুন', newJob: 'নতুন কাজ', all: 'সব কাজ', empty: 'কোনো কাজ পাওয়া যায়নি।',
        number: 'কাজ নম্বর', walkIn: 'সরাসরি গ্রাহক', customer: 'গ্রাহক', due: 'সময়সীমা', dhaka: 'ঢাকার সময়',
        status: { received: 'গ্রহণ করা হয়েছে', processing: 'কাজ চলছে', ready: 'তৈরি', delivered: 'হস্তান্তর হয়েছে', cancelled: 'বাতিল' },
        stages: ['গ্রহণ', 'চলছে', 'তৈরি', 'হস্তান্তর'],
        priority: { normal: 'সাধারণ', urgent: 'জরুরি' }, priorityLabel: 'অগ্রাধিকার',
        services: 'সার্ভিস', service: 'সার্ভিস', taken: 'কাজ নেওয়া হয়েছে', billTitle: 'বিলের হিসাব', cancelJob: 'কাজ বাতিল করুন', keepJob: 'বাতিল করব না',
        advance: { processing: 'কাজ শুরু করুন', ready: 'কাজ তৈরি হয়েছে', delivered: 'হস্তান্তর করুন' },
        search: 'খুঁজুন', noMatches: 'কিছু পাওয়া যায়নি।',
        refine: 'আরও ফল আছে। আরও নির্দিষ্ট করে খুঁজুন।', lookupFailed: 'খোঁজা যায়নি। আবার চেষ্টা করুন।',
        remove: 'সরান', itemLimit: 'এক কাজে সর্বোচ্চ ২০টি সার্ভিস যোগ করা যাবে।',
        selected: 'যোগ করা সার্ভিস', quantity: 'পরিমাণ', amount: 'মোট', subtotal: 'সার্ভিসের মোট',
        units: { page: 'পৃষ্ঠা', sheet: 'শিট', item: 'টি', job: 'কাজ', hour: 'ঘণ্টা' },
        notes: 'কাজের নোট', notesHint: 'কাজের নির্দেশনা লিখুন…', details: 'কাজের বিবরণ', day: 'তারিখ', time: 'সময়', billNow: 'এখনই বিল তৈরি করুন', save: 'কাজ সেভ করুন', saving: 'সংরক্ষণ হচ্ছে…', leave: 'সংরক্ষণ না করে এই পৃষ্ঠা ছেড়ে যাবেন?',
        history: 'স্ট্যাটাসের ইতিহাস', change: 'স্ট্যাটাস বদলান',
        note: 'স্ট্যাটাসের নোট', noService: 'দোকানে এখনো কোনো সার্ভিস ও দাম লেখা হয়নি।', addService: 'প্রথম সার্ভিস যোগ করুন', askOwnerForService: 'দোকানের মালিককে সার্ভিস যোগ করতে বলুন।',
        cancelConfirm: 'এই কাজ বাতিল করবেন?', billedLocked: 'বিল হয়ে গেছে, তাই কাজটি বদলানো বা বাতিল করা যাচ্ছে না। আগে বিল বাতিল করতে হবে।', cancelReason: 'বাতিলের কারণ',
        edit: 'কাজ সংশোধন করুন', editJob: 'কাজ সংশোধন', saveChanges: 'বদল সংরক্ষণ করুন', backToJob: 'কাজের পাতায় ফিরুন', edited: 'সংশোধন করা হয়েছে',
        keptPrice: 'কাজে থাকা সার্ভিসে আগে ঠিক করা দাম বসানো আছে; চাইলে বদলাতে পারবেন।', rate: 'দর', saveAndBill: 'কাজ ও বিল সেভ করুন',
        added: 'যোগ হয়েছে', removed: 'সরানো হয়েছে', noDue: 'সময়সীমা নেই', notesChanged: 'কাজের নোট বদলানো হয়েছে',
        overdue: 'সময় পার হয়েছে', pastDue: 'সময়সীমাটি পার হয়ে গেছে। এই সময়ই রাখবেন?', clearFilter: 'সব গ্রাহকের কাজ',
        fromFile: 'ফাইলটি কাজের সঙ্গে রাখা হয় না। মুছে যাওয়ার আগে “ফাইল নিন” পাতা থেকে নামিয়ে রাখুন।',
        fromQuote: 'কোটেশনের দাম কাজে নিজে থেকে বসে না। সার্ভিস ও পরিমাণ বেছে নিন।',
        board: 'কাজের বোর্ড', move: 'পরের ধাপ:', assignee: 'বরাদ্দ কর্মী', unassigned: 'বরাদ্দ নেই', inactiveWorker: 'এখন বরাদ্দযোগ্য নন',
        assign: 'কর্মী বরাদ্দ করুন', saveAssignment: 'বরাদ্দ সংরক্ষণ করুন', searchWorker: 'কর্মীর নামের শুরু',
        customerLink: 'গ্রাহকের লিংক', linkHint: 'এই লিংক পেলে গ্রাহক login ছাড়াই কাজের অবস্থা ও বাকি টাকা দেখতে পারবেন।',
        linkMake: 'লিংক তৈরি করুন', linkRemake: 'নতুন লিংক তৈরি করুন', linkStop: 'লিংক বন্ধ করুন', linkActive: 'একটি লিংক চালু আছে।', linkUntil: 'চলবে {date} পর্যন্ত।',
        linkOnce: 'লিংকটি এখনই কপি করে গ্রাহককে দিন। পরে আর দেখা যাবে না; হারালে নতুন লিংক বানাতে হবে।',
        linkLabel: 'গ্রাহকের লিংকের ঠিকানা', linkCopy: 'লিংক কপি করুন', linkCopied: 'লিংক কপি হয়েছে।', linkCopyFailed: 'কপি করা যায়নি। ঠিকানাটি বেছে নিয়ে নিজে কপি করুন।',
        linkQr: 'গ্রাহকের লিংকের QR', linkQrHint: 'গ্রাহক ফোনের ক্যামেরায় এই QR ধরলে পাতাটি খুলবে।',
        linkRemakeConfirm: 'নতুন লিংক বানালে আগের লিংকটি আর চলবে না। বানাবেন?', linkStopConfirm: 'লিংকটি বন্ধ করবেন? গ্রাহক আর দেখতে পাবেন না।',
        linkClosed: 'কাজটি ৩০ দিনের বেশি আগে শেষ হয়েছে, তাই আর লিংক বানানো যাবে না।',
        payment: { unbilled: 'বিল হয়নি', due: 'বাকি', paid: 'পরিশোধিত' }, notBilled: 'হস্তান্তর হয়েছে, বিল হয়নি',
        deliverUnbilled: 'এই কাজের বিল হয়নি ({amount})। বিল ছাড়াই হস্তান্তর করবেন?', deliverDue: 'এই কাজের {amount} বাকি আছে। বাকি রেখেই হস্তান্তর করবেন?',
    },
    en: {
        jobs: 'Jobs', back: 'Back to studio', newJob: 'New job', all: 'All jobs', empty: 'No jobs found.',
        number: 'Job number', walkIn: 'Walk-in customer', customer: 'Customer', due: 'Deadline', dhaka: 'Dhaka time',
        status: { received: 'Received', processing: 'Processing', ready: 'Ready', delivered: 'Delivered', cancelled: 'Cancelled' },
        stages: ['Received', 'Processing', 'Ready', 'Delivered'],
        priority: { normal: 'Normal', urgent: 'Urgent' }, priorityLabel: 'Priority',
        services: 'Services', service: 'Service', taken: 'Taken', billTitle: 'Bill', cancelJob: 'Cancel the job', keepJob: 'Keep the job',
        advance: { processing: 'Start the work', ready: 'Mark as ready', delivered: 'Hand it over' },
        search: 'Search', noMatches: 'No matches found.',
        refine: 'More results match. Enter a more specific search.', lookupFailed: 'The search failed. Try again.',
        remove: 'Remove', itemLimit: 'Add up to 20 services to a job.',
        selected: 'Services added', quantity: 'Quantity', amount: 'Amount', subtotal: 'Service subtotal',
        units: { page: 'page', sheet: 'sheet', item: 'item', job: 'job', hour: 'hour' },
        notes: 'Job notes', notesHint: 'Write the instructions for the work…', details: 'Job details', day: 'Date', time: 'Time', billNow: 'Make the bill now', save: 'Save job', saving: 'Saving…', leave: 'Leave this page without saving the job?',
        history: 'Status history', change: 'Change status',
        note: 'Status note', noService: 'This shop has no service and price yet.', addService: 'Add the first service', askOwnerForService: 'Ask the shop owner to add a service.',
        cancelConfirm: 'Cancel this job?', billedLocked: 'This job has an invoice, so it cannot be changed or cancelled. Void the invoice first.', cancelReason: 'Reason for cancelling',
        edit: 'Edit the job', editJob: 'Edit job', saveChanges: 'Save changes', backToJob: 'Back to the job', edited: 'Edited',
        keptPrice: 'Services already on the job show the price agreed for them. You can change it.', rate: 'Rate', saveAndBill: 'Save job and bill',
        added: 'added', removed: 'removed', noDue: 'no deadline', notesChanged: 'The job notes were changed',
        overdue: 'Overdue', pastDue: 'That deadline is already past. Keep it?', clearFilter: 'Jobs for all customers',
        fromFile: 'The file is not kept with the job. Download it from the received files before it is removed.',
        fromQuote: 'The quoted price is not put on the job by itself. Choose the services and quantities.',
        board: 'Job board', move: 'Move to', assignee: 'Assigned worker', unassigned: 'Unassigned', inactiveWorker: 'Unavailable for assignment',
        assign: 'Assign worker', saveAssignment: 'Save assignment', searchWorker: 'Start of worker name',
        customerLink: 'Customer link', linkHint: 'With this link the customer can see the work and what is due, without signing in.',
        linkMake: 'Make a link', linkRemake: 'Make a new link', linkStop: 'Turn the link off', linkActive: 'A link is on.', linkUntil: 'It runs until {date}.',
        linkOnce: 'Copy the link and give it to the customer now. It cannot be shown again; if it is lost, make a new one.',
        linkLabel: 'Address of the customer link', linkCopy: 'Copy the link', linkCopied: 'Link copied.', linkCopyFailed: 'It could not be copied. Select the address and copy it yourself.',
        linkQr: 'QR code of the customer link', linkQrHint: 'The page opens when the customer points a phone camera at this code.',
        linkRemakeConfirm: 'The old link stops working when you make a new one. Make it?', linkStopConfirm: 'Turn the link off? The customer will no longer see the page.',
        linkClosed: 'This work was closed more than 30 days ago, so a link cannot be made for it.',
        payment: { unbilled: 'Not billed', due: 'Due', paid: 'Paid' }, notBilled: 'Delivered, not billed',
        deliverUnbilled: 'This job is not billed ({amount}). Hand it over without a bill?', deliverDue: '{amount} is still due on this job. Hand it over anyway?',
    },
};

export const jobButton = 'min-h-11 rounded-control border-2 border-line bg-white px-3 py-2 font-semibold text-blue-900 hover:border-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';

const stageOrder: JobStatus[] = ['received', 'processing', 'ready', 'delivered'];

/**
 * A job's place on the way from the counter to handover, drawn as on a delivery slip. It is only a picture: the status
 * stamp beside it says the same in words, so screen readers skip it. A cancelled job has no place on the way.
 */
export function StageTrack({ status, locale, className = '' }: { status: JobStatus; locale: 'bn' | 'en'; className?: string }) {
    const at = stageOrder.indexOf(status);
    if (at < 0) return null;

    return (
        <ol aria-hidden="true" className={'grid grid-cols-4 gap-1 text-center text-xs ' + className}>
            {stageOrder.map((stage, index) => (
                <li key={stage} className={'before:mb-1 before:block before:h-2 before:rounded '
                    + (index < at ? 'text-muted before:bg-blue-900' : index === at ? 'font-bold text-ink before:bg-accent' : 'text-muted before:bg-blue-100')}>
                    {jobCopy[locale].stages[index]}
                </li>
            ))}
        </ol>
    );
}

export function taka(value: string, locale: 'bn' | 'en') {
    const negative = value.startsWith('-');
    const [whole, fraction = '00'] = (negative ? value.slice(1) : value).split('.');
    const group = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(BigInt(whole));
    const decimals = locale === 'bn' ? fraction.replace(/[0-9]/g, (digit) => '০১২৩৪৫৬৭৮৯'[Number(digit)]) : fraction;
    return (negative ? '−' : '') + '৳' + group + '.' + decimals;
}

export function JobPaymentBadge({ payment, locale }: { payment: JobPayment; locale: 'bn' | 'en' }) {
    return <StatusBadge tone={jobPaymentTone[payment.state]}>
        {jobCopy[locale].payment[payment.state]}{payment.state !== 'paid' && ' ' + taka(payment.amount, locale)}
    </StatusBadge>;
}

/** Asks before work leaves the shop unbilled or unpaid. Resolves to the fields to send, or null when the person says no. */
export async function confirmDelivery(payment: JobPayment | null | undefined, locale: 'bn' | 'en'): Promise<{ confirm_unpaid: boolean } | null> {
    if (!payment || payment.state === 'paid') return { confirm_unpaid: false };
    const question = payment.state === 'due' ? jobCopy[locale].deliverDue : jobCopy[locale].deliverUnbilled;

    return await askConfirm(question.replace('{amount}', taka(payment.amount, locale)), { danger: true }) ? { confirm_unpaid: true } : null;
}

export function jobDate(value: string, locale: 'bn' | 'en') {
    return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka',
    }).format(new Date(value));
}

export function JobLayout({ shop, title, backUrl, children, error, ...frame }: {
    shop: JobShop; title: string; backUrl: string; children: ReactNode; error?: string; plain?: boolean; back?: string; backLabel?: string; actions?: ReactNode;
}) {
    const { locale, links } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    return (
        <ShopManagementLayout title={title} shop={shop} wide error={error} back={backUrl === links.dashboard ? undefined : backUrl} backLabel={copy.jobs} {...frame}>
            <BranchLine shop={shop} />
            {children}
        </ShopManagementLayout>
    );
}
