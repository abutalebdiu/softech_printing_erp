import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import { billingAmount } from '../layouts/BillingDetails';
import PlatformLayout from '../layouts/PlatformLayout';
import { ManagementField, fieldControl, fieldError, focusError } from '../layouts/ShopManagementLayout';
import { Notice } from '../layouts/ui';

type Coupon = {
    code: string; type: 'percent' | 'fixed'; value: string; max_uses: number | null; starts_on: string; ends_on: string; active: boolean; pending: number; paid: number;
};

const copy = {
    bn: {
        add: 'নতুন কুপন', edit: 'কুপন পরিবর্তন', code: 'কুপন কোড', codeHint: 'ইংরেজি বড় অক্ষর, সংখ্যা ও হাইফেন, ৩ থেকে ৪০ অক্ষর। সেভ করার পর বদলানো যায় না।',
        kind: 'ছাড়ের ধরন', percent: 'শতাংশ (%)', fixed: 'টাকার পরিমাণ (৳)', value: 'ছাড়', percentHint: 'যেমন ১০ লিখলে দামের ১০% কমবে। সর্বোচ্চ ৯০।', fixedHint: 'প্ল্যানের দামের চেয়ে কম টাকা দিন। দাম এর চেয়ে কম হলে সেই প্ল্যানে কুপন চলবে না।',
        starts: 'শুরুর দিন', ends: 'শেষ দিন', daysHint: 'বাংলাদেশের সময়ে শুরুর দিনের শুরু থেকে শেষ দিনের শেষ পর্যন্ত চলবে।',
        max: 'মোট কতবার ব্যবহার করা যাবে (ঐচ্ছিক)', maxHint: 'ফাঁকা রাখলে সীমা নেই। যাচাইয়ের অপেক্ষায় থাকা পেমেন্টও গণনায় ধরা হয়, বাতিল হলে সেটি ফিরে আসে। প্রতিটি দোকান একবারই ব্যবহার করতে পারে।',
        active: 'কুপন চালু', fixedNote: 'কোড, ছাড় ও শুরুর দিন সেভ করার পর বদলানো যায় না, যাতে দোকানকে যা কথা দেওয়া হয়েছে তা ঠিক থাকে। শেষ দিন, সীমা ও চালু-বন্ধ বদলানো যায়।',
        usage: 'এখন ব্যবহার', paid: 'অনুমোদিত', pending: 'যাচাইয়ের অপেক্ষায়', save: 'সেভ করুন', saving: 'সেভ হচ্ছে…', back: 'সব কুপন', discard: 'সেভ না করে বের হবেন?',
    },
    en: {
        add: 'New coupon', edit: 'Change coupon', code: 'Coupon code', codeHint: 'English capital letters, numbers and hyphens, 3 to 40 characters. It cannot be changed after saving.',
        kind: 'Kind of discount', percent: 'Percent (%)', fixed: 'Amount (BDT)', value: 'Discount', percentHint: 'For example, 10 takes 10% off the price. At most 90.', fixedHint: 'Give an amount below the plan price. A plan that costs this much or less cannot use the coupon.',
        starts: 'First day', ends: 'Last day', daysHint: 'In Bangladesh time, from the start of the first day to the end of the last day.',
        max: 'Times it can be used in total (optional)', maxHint: 'Leave empty for no limit. Payments waiting for review count too, and a rejected payment gives its use back. Each shop can use a coupon once.',
        active: 'Coupon is on', fixedNote: 'The code, the discount and the first day cannot be changed after saving, so what a shop was promised stays true. The last day, the limit and on/off can change.',
        usage: 'Used now', paid: 'approved', pending: 'waiting for review', save: 'Save', saving: 'Saving…', back: 'All coupons', discard: 'Leave without saving?',
    },
};

export default function PlatformCouponForm({ coupon, today, saveUrl, indexUrl }: { coupon: Coupon | null; today: string; saveUrl: string; indexUrl: string }) {
    const { locale, status } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const form = useForm({
        code: '', discount_type: 'percent', value: '', starts_on: today, ends_on: coupon?.ends_on ?? '', max_uses: coupon?.max_uses ? String(coupon.max_uses) : '', active: coupon?.active ?? true,
    });
    useDraftConfirmation(form.isDirty && !form.processing, labels.discard);
    const percent = (coupon ? coupon.type : form.data.discount_type) === 'percent';
    const day = (value: string) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' }).format(new Date(value + 'T12:00:00+06:00'));

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.submit(coupon ? 'put' : 'post', saveUrl, { onError: focusError });
    }

    return (
        <PlatformLayout title={coupon ? labels.edit : labels.add}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            <form onSubmit={save} className="form-columns max-w-4xl space-y-4 rounded-card border border-line bg-white p-4 sm:p-6" noValidate>
                {coupon ? (
                    <div className="col-span-full rounded-control border border-line bg-carbon p-3">
                        <p dir="ltr" className="text-left text-lg font-semibold text-slate-950">{coupon.code}</p>
                        <p className="text-slate-800">{percent ? number.format(Number(coupon.value)) + '%' : billingAmount(coupon.value, locale)} · {labels.starts} {day(coupon.starts_on)}</p>
                        <p className="text-sm text-slate-700">{labels.usage} · {number.format(coupon.paid)} {labels.paid} · {number.format(coupon.pending)} {labels.pending}</p>
                        <p className="mt-2 text-sm text-slate-700">{labels.fixedNote}</p>
                    </div>
                ) : (
                    <>
                        <ManagementField id="code" label={labels.code} error={form.errors.code}>
                            <input id="code" name="code" dir="ltr" autoComplete="off" className={fieldControl + ' uppercase'} required maxLength={40} value={form.data.code} {...fieldError('code', form.errors.code, 'code-hint')}
                                onChange={(event) => form.setData('code', event.target.value)} />
                            <p className="mt-1 text-sm text-slate-600" id="code-hint">{labels.codeHint}</p>
                        </ManagementField>
                        <fieldset>
                            <legend className="font-medium">{labels.kind}</legend>
                            {(['percent', 'fixed'] as const).map((kind) => (
                                <label key={kind} className="flex min-h-11 items-center gap-3">
                                    <input type="radio" name="discount_type" className="size-5" value={kind} checked={form.data.discount_type === kind} onChange={() => form.setData('discount_type', kind)} />
                                    {labels[kind]}
                                </label>
                            ))}
                            {form.errors.discount_type && <p className="text-sm text-red-700" role="alert">{form.errors.discount_type}</p>}
                        </fieldset>
                        <ManagementField id="value" label={labels.value} error={form.errors.value}>
                            <input id="value" name="value" dir="ltr" inputMode="decimal" className={fieldControl + ' max-w-xs'} required maxLength={19} value={form.data.value} {...fieldError('value', form.errors.value, 'value-hint')}
                                onChange={(event) => form.setData('value', event.target.value)} />
                            <p className="mt-1 text-sm text-slate-600" id="value-hint">{percent ? labels.percentHint : labels.fixedHint}</p>
                        </ManagementField>
                        <ManagementField id="starts_on" label={labels.starts} error={form.errors.starts_on}>
                            <input id="starts_on" name="starts_on" type="date" className={fieldControl + ' max-w-xs'} required value={form.data.starts_on} {...fieldError('starts_on', form.errors.starts_on)}
                                onChange={(event) => form.setData('starts_on', event.target.value)} />
                        </ManagementField>
                    </>
                )}
                <ManagementField id="ends_on" label={labels.ends} error={form.errors.ends_on}>
                    <input id="ends_on" name="ends_on" type="date" className={fieldControl + ' max-w-xs'} required value={form.data.ends_on} {...fieldError('ends_on', form.errors.ends_on, 'days-hint')}
                        onChange={(event) => form.setData('ends_on', event.target.value)} />
                    <p className="mt-1 text-sm text-slate-600" id="days-hint">{labels.daysHint}</p>
                </ManagementField>
                <ManagementField id="max_uses" label={labels.max} error={form.errors.max_uses}>
                    <input id="max_uses" name="max_uses" dir="ltr" inputMode="numeric" className={fieldControl + ' max-w-xs'} maxLength={7} value={form.data.max_uses} {...fieldError('max_uses', form.errors.max_uses, 'max-hint')}
                        onChange={(event) => form.setData('max_uses', event.target.value)} />
                    <p className="mt-1 text-sm text-slate-600" id="max-hint">{labels.maxHint}</p>
                </ManagementField>
                <label className="flex min-h-11 items-center gap-3 font-medium">
                    <input type="checkbox" id="active" name="active" className="size-5" checked={form.data.active} onChange={(event) => form.setData('active', event.target.checked)} />
                    {labels.active}
                </label>
                <button type="submit" className={primaryButton} disabled={form.processing}>{form.processing ? labels.saving : labels.save}</button>
            </form>
            <div className="mt-4"><Link href={indexUrl} className={textLink}>{labels.back}</Link></div>
        </PlatformLayout>
    );
}
