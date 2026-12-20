import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import PlatformLayout from '../layouts/PlatformLayout';

type Shop = { name_bn: string; name_en: string | null; business_type: string };
type Queue = {
    data: (Shop & { url: string; created_at: string })[];
    prev_page_url: string | null;
    next_page_url: string | null;
};
type Review = Shop & {
    slug: string;
    status: 'pending' | 'active';
    verified_at: string | null;
    branch_bn: string | null;
    branch_en: string | null;
    registrant_email: string | null;
    verifyUrl: string;
};
type PageProps = { shop: Review } | { shop: null; pending: Queue };

const copy = {
    bn: {
        title: 'দোকান যাচাই', empty: 'যাচাইয়ের অপেক্ষায় কোনো দোকান নেই।', review: 'তথ্য দেখুন',
        type: 'দোকানের ধরন', link: 'লিংকের নাম', branch: 'প্রথম শাখা', email: 'আবেদনকারীর ইমেইল',
        pending: 'যাচাইয়ের অপেক্ষায়', verified: 'যাচাই সম্পন্ন', active: 'দোকান চালু আছে',
        confirmed: 'দোকানের তথ্য আমি যাচাই করেছি।', submit: 'যাচাই সম্পন্ন করুন', back: 'অপেক্ষমাণ দোকানের তালিকা',
        previous: 'আগের পাতা', next: 'পরের পাতা', other: 'অন্যান্য',
        types: { studio: 'ডিজিটাল স্টুডিও', computer_shop: 'কম্পিউটারের দোকান', photocopy_shop: 'ফটোকপির দোকান', printing_press: 'প্রিন্টিং প্রেস' },
    },
    en: {
        title: 'Shop verification', empty: 'No shops are awaiting verification.', review: 'Review details',
        type: 'Business type', link: 'Shop link name', branch: 'First branch', email: 'Registrant email',
        pending: 'Awaiting verification', verified: 'Verified', active: 'Shop is active',
        confirmed: 'I have reviewed the shop details.', submit: 'Verify shop', back: 'Pending shops',
        previous: 'Previous page', next: 'Next page', other: 'Other',
        types: { studio: 'Digital studio', computer_shop: 'Computer shop', photocopy_shop: 'Photocopy shop', printing_press: 'Printing press' },
    },
};

export default function PlatformShops(props: PageProps) {
    const { locale, links } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const form = useForm({ reviewed: false });
    const businessTypes: Record<string, string> = labels.types;
    const dateFormatter = new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' });

    function shopName(shop: Shop) {
        return locale === 'en' ? shop.name_en ?? shop.name_bn : shop.name_bn;
    }

    if (props.shop) {
        const { shop } = props;
        const branch = locale === 'en' ? shop.branch_en ?? shop.branch_bn : shop.branch_bn;

        function verify(event: FormEvent<HTMLFormElement>) {
            event.preventDefault();
            form.post(shop.verifyUrl);
        }

        return (
            <PlatformLayout title={shopName(shop)}>
                <section className="max-w-xl rounded-xl border border-slate-200 bg-white p-6">
                    <p role="status" className="mb-5 inline-flex rounded-lg bg-blue-50 px-3 py-2 font-semibold text-blue-950">
                        {shop.status === 'pending' ? labels.pending : shop.verified_at ? labels.verified : labels.active}
                    </p>
                    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                        <div><dt className="text-sm text-slate-600">{labels.type}</dt><dd className="font-medium">{businessTypes[shop.business_type] ?? labels.other}</dd></div>
                        <div><dt className="text-sm text-slate-600">{labels.link}</dt><dd className="break-all font-medium">{shop.slug}</dd></div>
                        {branch && <div><dt className="text-sm text-slate-600">{labels.branch}</dt><dd className="font-medium">{branch}</dd></div>}
                        {shop.registrant_email && <div><dt className="text-sm text-slate-600">{labels.email}</dt><dd className="break-all font-medium">{shop.registrant_email}</dd></div>}
                    </dl>
                    {shop.status === 'pending' && (
                        <form onSubmit={verify} className="mt-6 border-t border-slate-200 pt-4">
                            <label className="flex min-h-11 cursor-pointer items-center gap-3" htmlFor="reviewed">
                                <input type="checkbox" id="reviewed" name="reviewed" required checked={form.data.reviewed} onChange={(event) => form.setData('reviewed', event.target.checked)} className="h-5 w-5 accent-blue-700" />
                                {labels.confirmed}
                            </label>
                            {form.errors.reviewed && <p role="alert" className="text-sm text-red-700">{form.errors.reviewed}</p>}
                            <button type="submit" disabled={form.processing || !form.data.reviewed} className={`${primaryButton} mt-3`}>{labels.submit}</button>
                        </form>
                    )}
                </section>
                <Link href={links.platformShops} className="mt-3 inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline">{labels.back}</Link>
            </PlatformLayout>
        );
    }

    const { pending } = props;

    return (
        <PlatformLayout title={labels.title}>
            {pending.data.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-white p-6 text-slate-700">{labels.empty}</p>
            ) : (
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                    {pending.data.map((shop) => (
                        <li key={shop.url} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                            <div>
                                <p className="font-semibold text-slate-950">{shopName(shop)}</p>
                                <p className="mt-1 text-sm text-slate-600">
                                    {businessTypes[shop.business_type] ?? labels.other} · {dateFormatter.format(new Date(shop.created_at.replace(' ', 'T') + 'Z'))}
                                </p>
                            </div>
                            <Link href={shop.url} className="inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline">{labels.review}</Link>
                        </li>
                    ))}
                </ul>
            )}
            <nav className="mt-3 flex gap-4" aria-label={labels.back}>
                {pending.prev_page_url && <Link href={pending.prev_page_url} className="inline-flex min-h-11 items-center text-blue-800 hover:underline">{labels.previous}</Link>}
                {pending.next_page_url && <Link href={pending.next_page_url} className="inline-flex min-h-11 items-center text-blue-800 hover:underline">{labels.next}</Link>}
            </nav>
        </PlatformLayout>
    );
}
