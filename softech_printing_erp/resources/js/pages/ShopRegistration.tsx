import { Link, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import AccountLayout, { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { shopStatusCopy, shopStatusStyle, type ShopStatus } from '../layouts/shopStatus';
import { IconLabel } from '../layouts/ui';

type BusinessType = 'studio' | 'computer_shop' | 'photocopy_shop' | 'printing_press';

type ShopName = { name_bn: string; name_en: string | null };

type Registration = ShopName & {
    status: ShopStatus;
    branch_bn: string | null;
    branch_en: string | null;
};

type PageProps =
    | { shop: Registration }
    | { shop: null; businessTypes: BusinessType[]; pendingShops: (ShopName & { url: string })[] };

const copy = {
    bn: {
        title: 'দোকান নিবন্ধন', name: 'দোকানের বাংলা নাম', nameEn: 'দোকানের ইংরেজি নাম (ঐচ্ছিক)',
        slug: 'দোকানের লিংকের নাম', slugHelp: 'ইংরেজি নাম লিখলে নিজে থেকে বসবে। বদলাতে চাইলে ইংরেজি অক্ষর ও সংখ্যা দিন, যেমন studio-01',
        type: 'দোকানের ধরন', chooseType: 'দোকানের ধরন বাছুন', branch: 'প্রথম শাখার বাংলা নাম',
        branchEn: 'শাখার ইংরেজি নাম (ঐচ্ছিক)', submit: 'নিবন্ধন জমা দিন', back: 'কাজের পাতায় ফিরুন',
        recent: 'সাম্প্রতিক অপেক্ষমাণ আবেদন',
        next: 'যাচাই শেষ হলে কাজের পাতায় এই দোকানের শাখা দেখা যাবে।',
        blocked: 'এই দোকানে এখন কাজ করা যাবে না। প্ল্যাটফর্ম কর্তৃপক্ষের সাথে যোগাযোগ করুন।',
        types: { studio: 'ডিজিটাল স্টুডিও', computer_shop: 'কম্পিউটারের দোকান', photocopy_shop: 'ফটোকপির দোকান', printing_press: 'প্রিন্টিং প্রেস' },
    },
    en: {
        title: 'Shop registration', name: 'Shop name in Bangla', nameEn: 'Shop name in English (optional)',
        slug: 'Shop link name', slugHelp: 'Filled in from the English name. To change it, use English letters and numbers, for example studio-01.',
        type: 'Business type', chooseType: 'Choose a business type', branch: 'First branch name in Bangla',
        branchEn: 'Branch name in English (optional)', submit: 'Submit registration', back: 'Back to workspace',
        recent: 'Recent pending registrations',
        next: 'Your branch will appear in the workspace once the shop is verified.',
        blocked: 'You cannot work in this shop now. Contact the platform team.',
        types: { studio: 'Digital studio', computer_shop: 'Computer shop', photocopy_shop: 'Photocopy shop', printing_press: 'Printing press' },
    },
};

/** The link name an English shop name would have: small letters and numbers with single hyphens between. */
const linkName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 100).replace(/^-+|-+$/g, '');

const inputClass = 'mt-1 block min-h-11 w-full rounded-lg border border-field bg-white px-3 py-2 focus:outline-2 focus:outline-blue-700 aria-invalid:border-red-600';

export default function ShopRegistration(props: PageProps) {
    const { locale, links } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const form = useForm({ name_bn: '', name_en: '', slug: '', business_type: '', branch_name_bn: 'প্রধান শাখা', branch_name_en: '' });

    // Follows the English name until the person writes a link name of their own.
    const [ownLink, setOwnLink] = useState(false);

    function change(key: keyof typeof form.data, value: string) {
        if (key === 'slug') setOwnLink(value !== '');
        form.setData((data) => ({ ...data, [key]: value, ...(key === 'name_en' && !ownLink ? { slug: linkName(value) } : {}) }));
    }

    function shopName(shop: ShopName) {
        return locale === 'en' ? shop.name_en ?? shop.name_bn : shop.name_bn;
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(links.shopRegistration);
    }

    if (props.shop) {
        const { shop } = props;
        const branch = locale === 'en' ? shop.branch_en ?? shop.branch_bn : shop.branch_bn;

        return (
            <AccountLayout title={shopName(shop)}>
                <p role="status" className={'inline-block rounded-lg px-3 py-2 font-semibold ' + shopStatusStyle[shop.status]}>
                    {shopStatusCopy[locale][shop.status]}
                </p>
                {branch && <p className="mt-4 font-medium text-slate-800">{branch}</p>}
                {shop.status === 'pending' && <p className="mt-2 text-slate-700">{labels.next}</p>}
                {(shop.status === 'suspended' || shop.status === 'archived') && <p className="mt-2 text-slate-700">{labels.blocked}</p>}
                <Link href={links.dashboard} className={`${primaryButton} mt-6 inline-flex items-center`}><IconLabel icon="back">{labels.back}</IconLabel></Link>
            </AccountLayout>
        );
    }

    const fields = [
        { key: 'name_bn', label: labels.name, maxLength: 160, required: true },
        { key: 'name_en', label: labels.nameEn, maxLength: 160, required: false },
        { key: 'slug', label: labels.slug, maxLength: 100, required: true, help: labels.slugHelp },
        { key: 'branch_name_bn', label: labels.branch, maxLength: 120, required: true },
        { key: 'branch_name_en', label: labels.branchEn, maxLength: 120, required: false },
    ] as const;

    return (
        <AccountLayout title={labels.title}>
            <form onSubmit={submit} className="form-columns space-y-4">
                {fields.map((field) => {
                    const error = form.errors[field.key];
                    const help = 'help' in field ? field.help : undefined;
                    return (
                        <div key={field.key}>
                            <label htmlFor={field.key} className="font-medium">{field.label}</label>
                            <input id={field.key} name={field.key} required={field.required} maxLength={field.maxLength} value={form.data[field.key]} onChange={(event) => change(field.key, event.target.value)} className={inputClass} aria-invalid={!!error} aria-describedby={error ? `${field.key}-error` : help ? `${field.key}-help` : undefined} />
                            {help && <p id={`${field.key}-help`} className="mt-1 text-sm text-slate-600">{help}</p>}
                            {error && <p id={`${field.key}-error`} role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
                        </div>
                    );
                })}
                <div>
                    <label htmlFor="business_type" className="font-medium">{labels.type}</label>
                    <select id="business_type" name="business_type" required value={form.data.business_type} onChange={(event) => form.setData('business_type', event.target.value)} className={inputClass} aria-invalid={!!form.errors.business_type} aria-describedby={form.errors.business_type ? 'business-type-error' : undefined}>
                        <option value="" disabled>{labels.chooseType}</option>
                        {props.businessTypes.map((type) => <option value={type} key={type}>{labels.types[type]}</option>)}
                    </select>
                    {form.errors.business_type && <p id="business-type-error" role="alert" className="mt-1 text-sm text-red-700">{form.errors.business_type}</p>}
                </div>
                <button type="submit" disabled={form.processing} className={`${primaryButton} w-full`}><IconLabel icon="send">{labels.submit}</IconLabel></button>
            </form>
            {props.pendingShops.length > 0 && (
                <section className="mt-6 border-t border-slate-200 pt-4">
                    <h2 className="font-semibold">{labels.recent}</h2>
                    <ul>
                        {props.pendingShops.map((shop) => (
                            <li key={shop.url}>
                                <Link href={shop.url} className="inline-flex min-h-11 items-center text-blue-800 hover:underline"><IconLabel icon="store">{shopName(shop)}</IconLabel></Link>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </AccountLayout>
    );
}
