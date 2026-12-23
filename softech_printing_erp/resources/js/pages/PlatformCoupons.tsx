import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { billingAmount } from '../layouts/BillingDetails';
import PlatformLayout from '../layouts/PlatformLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import { Notice, StatusBadge, type BadgeTone } from '../layouts/ui';

type CouponState = 'on' | 'off' | 'scheduled' | 'expired' | 'used_up';
type Row = {
    id: number; code: string; type: 'percent' | 'fixed'; value: string; max_uses: number | null; pending: number; paid: number;
    starts_on: string; ends_on: string; state: CouponState; editUrl: string;
};

const copy = {
    bn: {
        title: 'কুপন', intro: 'প্ল্যান কেনার সময় দোকান কুপন কোড দিলে দাম থেকে ছাড় পায়। কুপন কখনো পুরো দাম মাফ করতে পারে না, কারণ প্রতিটি পেমেন্ট রসিদের সাথে মিলিয়ে দেখা হয়।',
        add: 'নতুন কুপন', none: 'এখনো কোনো কুপন নেই।', remaining: 'আরও কুপন যোগ করা যাবে', edit: 'পরিবর্তন', off: 'বন্ধ', on: 'চালু', scheduled: 'এখনো শুরু হয়নি',
        expired: 'মেয়াদ শেষ', used_up: 'সীমা শেষ', days: 'চালু থাকবে', used: 'ব্যবহার', limit: 'সীমা', pending: 'যাচাইয়ের অপেক্ষায়', unlimited: 'সীমা নেই', percentOff: 'ছাড়', amountOff: 'ছাড়',
    },
    en: {
        title: 'Coupons', intro: 'A shop that enters a coupon code when it buys a plan gets a discount on the price. A coupon can never make a plan free, because every payment is checked against a receipt.',
        add: 'New coupon', none: 'There are no coupons yet.', remaining: 'More coupons can be added', edit: 'Change', off: 'Off', on: 'On', scheduled: 'Not started yet',
        expired: 'Expired', used_up: 'Fully used', days: 'Valid', used: 'Used', limit: 'Limit', pending: 'waiting for review', unlimited: 'No limit', percentOff: 'off', amountOff: 'off',
    },
};

const tones: Record<CouponState, BadgeTone> = { on: 'success', off: 'muted', scheduled: 'info', expired: 'muted', used_up: 'neutral' };

export default function PlatformCoupons({ coupons, createUrl, remaining }: { coupons: Page<Row>; createUrl: string; remaining: number }) {
    const { locale, status } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const day = (value: string) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' }).format(new Date(value + 'T12:00:00+06:00'));
    const discount = (row: Row) => (row.type === 'percent' ? number.format(Number(row.value)) + '%' : billingAmount(row.value, locale)) + ' ' + (row.type === 'percent' ? labels.percentOff : labels.amountOff);

    return (
        <PlatformLayout title={labels.title}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            <p className="mb-4 max-w-3xl text-slate-700">{labels.intro}</p>
            <div className="mb-4 flex flex-wrap items-center gap-4">
                {remaining > 0 && <Link href={createUrl} className={'inline-flex items-center ' + primaryButton}>{labels.add}</Link>}
                <span className="text-sm text-slate-700">{labels.remaining} · {number.format(remaining)}</span>
            </div>
            {coupons.data.length === 0 && <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{labels.none}</p>}
            <ul className="divide-y divide-slate-200">
                {coupons.data.map((coupon) => (
                    <li key={coupon.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="min-w-0 break-words">
                            <h2 dir="ltr" className="text-left font-semibold text-slate-950">{coupon.code}</h2>
                            <p className="text-sm text-slate-800">{discount(coupon)}</p>
                            <p className="text-sm text-slate-700">{labels.days} · {day(coupon.starts_on)} – {day(coupon.ends_on)}</p>
                            <p className="text-sm text-slate-700">
                                {labels.used} · {number.format(coupon.paid + coupon.pending)} · {coupon.max_uses === null ? labels.unlimited : labels.limit + ' ' + number.format(coupon.max_uses)}
                                {coupon.pending > 0 && ' · ' + number.format(coupon.pending) + ' ' + labels.pending}
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4">
                            <StatusBadge tone={tones[coupon.state]}>{labels[coupon.state]}</StatusBadge>
                            <Link href={coupon.editUrl} className={textLink} aria-label={labels.edit + ' ' + coupon.code}>{labels.edit}</Link>
                        </div>
                    </li>
                ))}
            </ul>
            <Pagination page={coupons} locale={locale} />
        </PlatformLayout>
    );
}
