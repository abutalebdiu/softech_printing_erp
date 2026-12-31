import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import { IconAction, LinkButton, RowActions } from '../layouts/page';
import PlatformLayout from '../layouts/PlatformLayout';
import { tableCopy, type ListQuery } from '../layouts/table';
import { platformDate, shopEventCopy, shopStatusCopy, type ShopEvent, type ShopStatus } from '../layouts/shopStatus';
import { askConfirm } from '../layouts/confirm';
import { buttonClass, chipLink, EmptyState, IconLabel, Notice, StatusBadge, type BadgeTone } from '../layouts/ui';

type Shop = { name_bn: string; name_en: string | null; business_type: string };
type Queue = Page<Shop & { url: string; created_at: string }>;
type Action = { name: 'suspend' | 'reactivate' | 'archive'; url: string };
type Deletion = { url: string; dataUrl: string; invoices: number; customers: number; jobs: number; files: number; accounts: string[]; kept: string[] };
type Review = Shop & {
    slug: string;
    status: ShopStatus;
    verified_at: string | null;
    branch_bn: string | null;
    branch_en: string | null;
    registrant_email: string | null;
    verifyUrl: string;
    voterSlipUrl: string;
    insider: boolean;
    actions: Action[];
    deletion: Deletion | null;
    history: { event: ShopEvent; reason: string | null; actor: string | null; at: string }[];
};
type PageProps = { shop: Review } | { shop: null; shops: Queue; filters: { status: ShopStatus; q: string }; query: ListQuery; statuses: ShopStatus[] };
type ShopRow = Queue['data'][number];

const statusTone: Record<ShopStatus, BadgeTone> = { pending: 'info', active: 'success', suspended: 'warning', archived: 'muted' };

const listCopy = {
    bn: { hint: 'নাম বা লিংকের নাম', name: 'দোকান', registered: 'আবেদনের তারিখ', action: 'করণীয়', first: 'আগে আসা আগে', last: 'পরে আসা আগে', nameUp: 'নাম ধরে (শুরু থেকে)', nameDown: 'নাম ধরে (শেষ থেকে)' },
    en: { hint: 'Name or link name', name: 'Shop', registered: 'Registered', action: 'Action', first: 'Waiting longest first', last: 'Newest first', nameUp: 'Name, A to Z', nameDown: 'Name, Z to A' },
};

const copy = {
    bn: {
        title: 'দোকান', review: 'তথ্য দেখুন', search: 'নাম বা লিংক দিয়ে খুঁজুন', filter: 'দোকানের অবস্থা',
        empty: 'এই তালিকায় কোনো দোকান নেই।', type: 'দোকানের ধরন', link: 'লিংকের নাম', branch: 'প্রথম শাখা', email: 'আবেদনকারীর ইমেইল',
        confirmed: 'দোকানের তথ্য আমি যাচাই করেছি।', submit: 'যাচাই সম্পন্ন করুন', back: 'দোকানের তালিকা', other: 'অন্যান্য',
        manage: 'দোকান চালু বা বন্ধ করুন', reason: 'কারণ লিখুন', reasonHelp: 'কারণটি শুধু প্ল্যাটফর্ম পরিচালকরা দেখবেন।',
        insider: 'আপনি এই দোকানের সদস্য, তাই এর অবস্থা বদলাতে পারবেন না।', history: 'আগের পরিবর্তন', voterSlip: 'ভোটার স্লিপের অনুমোদন',
        actions: { suspend: 'সাময়িক বন্ধ করুন', reactivate: 'আবার চালু করুন', archive: 'স্থায়ীভাবে বন্ধ করুন' },
        confirm: {
            suspend: 'দোকানটি সাময়িক বন্ধ করবেন? মালিক ও কর্মীরা দোকানে ঢুকতে পারবেন না।',
            reactivate: 'দোকানটি আবার চালু করবেন?',
            archive: 'দোকানটি স্থায়ীভাবে বন্ধ করবেন? এই পাতা থেকে আর চালু করা যাবে না।',
        },
        remove: {
            title: 'দোকান মুছে ফেলুন',
            warning: 'দোকান ও তার সব তথ্য চিরতরে মুছে যাবে: বিল, টাকার হিসাব, গ্রাহক, কাজ, ফাইল, ভোটার তালিকা আর প্ল্যানের পেমেন্ট। এটি আর ফেরানো যাবে না।',
            invoices: 'বিল', customers: 'গ্রাহক', jobs: 'কাজ', files: 'ফাইল', accounts: 'যেসব অ্যাকাউন্ট মুছে যাবে', kept: 'যেসব অ্যাকাউন্ট থেকে যাবে', none: 'কোনোটি নয়',
            type: 'নিশ্চিত করতে দোকানের লিংকের নাম লিখুন:', button: 'দোকান ও সব তথ্য মুছে ফেলুন', copyFirst: 'মোছার আগে সব তথ্য Excel-এ নামিয়ে রাখুন',
        },
        types: { studio: 'ডিজিটাল স্টুডিও', computer_shop: 'কম্পিউটারের দোকান', photocopy_shop: 'ফটোকপির দোকান', printing_press: 'প্রিন্টিং প্রেস' },
    },
    en: {
        title: 'Shops', review: 'Review details', search: 'Search by name or link', filter: 'Shop status',
        empty: 'There are no shops in this list.', type: 'Business type', link: 'Shop link name', branch: 'First branch', email: 'Registrant email',
        confirmed: 'I have reviewed the shop details.', submit: 'Verify shop', back: 'Shop list', other: 'Other',
        manage: 'Open or close the shop', reason: 'Reason', reasonHelp: 'Only platform administrators can see the reason.',
        insider: 'You are a member of this shop, so you cannot change its status.', history: 'Past changes', voterSlip: 'Voter slip authorization',
        actions: { suspend: 'Suspend shop', reactivate: 'Reactivate shop', archive: 'Archive shop' },
        confirm: {
            suspend: 'Suspend this shop? Its owner and staff will lose access.',
            reactivate: 'Reactivate this shop?',
            archive: 'Archive this shop? It cannot be reactivated from this page.',
        },
        remove: {
            title: 'Delete the shop',
            warning: 'The shop and everything in it is removed for good: bills, money records, customers, jobs, files, voter lists and plan payments. This cannot be undone.',
            invoices: 'Bills', customers: 'Customers', jobs: 'Jobs', files: 'Files', accounts: 'Accounts that will be deleted', kept: 'Accounts that will stay', none: 'None',
            type: 'To confirm, type the shop link name:', button: 'Delete the shop and everything in it', copyFirst: 'Before deleting, download everything as Excel',
        },
        types: { studio: 'Digital studio', computer_shop: 'Computer shop', photocopy_shop: 'Photocopy shop', printing_press: 'Printing press' },
    },
};

export default function PlatformShops(props: PageProps) {
    const { locale } = usePage<SharedProps>().props;
    const labels = copy[locale];

    function shopName(shop: Shop) {
        return locale === 'en' ? shop.name_en ?? shop.name_bn : shop.name_bn;
    }

    return props.shop
        ? <ShopReview shop={props.shop} title={shopName(props.shop)} />
        : <ShopList shops={props.shops} filters={props.filters} query={props.query} statuses={props.statuses} title={labels.title} shopName={shopName} />;
}

function ShopList({ shops, filters, query, statuses, title, shopName }: {
    shops: Queue; filters: { status: ShopStatus; q: string }; query: ListQuery; statuses: ShopStatus[]; title: string; shopName: (shop: Shop) => string;
}) {
    const { locale, links, status: done } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const words = listCopy[locale];
    const businessTypes: Record<string, string> = labels.types;
    const columns: Column<ShopRow>[] = [
        { id: 'name', header: words.name, sortKey: 'name', startsIn: 'asc', cell: (shop) => <span className="wrap-anywhere font-semibold text-slate-950">{shopName(shop)}</span> },
        { id: 'type', header: labels.type, cell: (shop) => businessTypes[shop.business_type] ?? labels.other },
        { id: 'registered', header: words.registered, sortKey: 'registered', startsIn: 'asc', cell: (shop) => platformDate(shop.created_at, locale) },
        { id: 'action', header: words.action, end: true, cell: (shop) => <RowActions><IconAction icon="eye" label={`${labels.review} ${shopName(shop)}`} href={shop.url} /></RowActions> },
    ];
    const choices: SortChoice[] = [
        { sort: 'registered', dir: 'asc', label: words.first }, { sort: 'registered', dir: 'desc', label: words.last },
        { sort: 'name', dir: 'asc', label: words.nameUp }, { sort: 'name', dir: 'desc', label: words.nameDown },
    ];

    return (
        <PlatformLayout title={title}>
            {done && <Notice tone="success" spaced>{done}</Notice>}
            <nav aria-label={labels.filter} className="mb-4 flex flex-wrap gap-2">
                {statuses.map((status) => (
                    <Link key={status} href={links.platformShops} data={{ status }} aria-current={status === filters.status ? 'page' : undefined} className={chipLink}><IconLabel icon={({ pending: 'clock', active: 'check', suspended: 'pause', archived: 'archive' } as const)[status]}>
                        {shopStatusCopy[locale][status]}
                    </IconLabel></Link>
                ))}
            </nav>
            <ListTools label={labels.search} hint={words.hint} query={query} total={shops.total ?? shops.data.length} choices={choices} />
            {shops.data.length === 0
                ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : labels.empty} />
                : <DataTable caption={title} columns={columns} rows={shops.data} rowKey={(shop) => shop.url} query={query} />}
            <Pagination page={shops} locale={locale} />
        </PlatformLayout>
    );
}

function ShopReview({ shop, title }: { shop: Review; title: string }) {
    const { locale, links } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const verification = useForm({ reviewed: false });
    const removal = useForm({ confirm: '' });
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const lifecycle = useForm({ reason: '' });
    const businessTypes: Record<string, string> = labels.types;
    const branch = locale === 'en' ? shop.branch_en ?? shop.branch_bn : shop.branch_bn;

    function verify(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        verification.post(shop.verifyUrl);
    }

    function remove(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (shop.deletion) removal.delete(shop.deletion.url);
    }

    async function change(action: Action) {
        if (lifecycle.processing || !(await askConfirm(labels.confirm[action.name], { danger: true }))) return;
        lifecycle.post(action.url, { preserveScroll: true, onSuccess: () => lifecycle.reset() });
    }

    return (
        <PlatformLayout title={title} back={links.platformShops + '?status=' + shop.status} backLabel={labels.back}
            actions={shop.status === 'active' ? <LinkButton href={shop.voterSlipUrl} icon="ballot">{labels.voterSlip}</LinkButton> : undefined}>
            {/* On a wide screen the shop and what can be done with it stand beside what has happened to it. */}
            <div className="grid items-start gap-5 xl:grid-cols-2">
            <section className="rounded-card border border-line bg-white p-4 sm:p-6">
                <p role="status" className="mb-5"><StatusBadge tone={statusTone[shop.status]}>{shopStatusCopy[locale][shop.status]}</StatusBadge></p>
                <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                    <div><dt className="text-sm text-slate-600">{labels.type}</dt><dd className="font-medium">{businessTypes[shop.business_type] ?? labels.other}</dd></div>
                    <div><dt className="text-sm text-slate-600">{labels.link}</dt><dd className="break-all font-medium">{shop.slug}</dd></div>
                    {branch && <div><dt className="text-sm text-slate-600">{labels.branch}</dt><dd className="font-medium">{branch}</dd></div>}
                    {shop.registrant_email && <div><dt className="text-sm text-slate-600">{labels.email}</dt><dd className="break-all font-medium">{shop.registrant_email}</dd></div>}
                </dl>
                {shop.status === 'pending' && (
                    <form onSubmit={verify} className="mt-6 border-t border-slate-200 pt-4">
                        <label className="flex min-h-11 cursor-pointer items-center gap-3" htmlFor="reviewed">
                            <input type="checkbox" id="reviewed" name="reviewed" required checked={verification.data.reviewed} onChange={(event) => verification.setData('reviewed', event.target.checked)} className="h-5 w-5 accent-blue-700" />
                            {labels.confirmed}
                        </label>
                        {verification.errors.reviewed && <p role="alert" className="text-sm text-red-700">{verification.errors.reviewed}</p>}
                        <button type="submit" disabled={verification.processing || !verification.data.reviewed} className={`${primaryButton} mt-3`}><IconLabel icon="check">{labels.submit}</IconLabel></button>
                    </form>
                )}
                {shop.insider && <p className="mt-6 border-t border-slate-200 pt-4 text-slate-700">{labels.insider}</p>}
                {shop.actions.length > 0 && (
                    <form onSubmit={(event) => event.preventDefault()} className="mt-6 border-t border-slate-200 pt-4">
                        <h2 className="font-semibold text-slate-950">{labels.manage}</h2>
                        <label className="mt-3 block text-sm font-medium text-slate-700" htmlFor="reason">{labels.reason}</label>
                        <textarea id="reason" rows={3} maxLength={500} value={lifecycle.data.reason} onChange={(event) => lifecycle.setData('reason', event.target.value)}
                            aria-invalid={!!lifecycle.errors.reason} aria-describedby="reason-help"
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 aria-invalid:border-red-600" />
                        <p id="reason-help" className="mt-1 text-sm text-slate-600">{labels.reasonHelp}</p>
                        {lifecycle.errors.reason && <p role="alert" className="text-sm text-red-700">{lifecycle.errors.reason}</p>}
                        <div className="mt-3 flex flex-wrap gap-3">
                            {shop.actions.map((action) => (
                                <button key={action.name} type="button" onClick={() => change(action)} disabled={lifecycle.processing || lifecycle.data.reason.trim().length < 5}
                                    className={action.name === 'reactivate' ? primaryButton : 'min-h-11 rounded-lg border border-red-700 px-4 font-semibold text-red-800 hover:bg-red-50 disabled:opacity-60'}><IconLabel icon={({ suspend: 'pause', reactivate: 'play', archive: 'archive' } as const)[action.name]}>
                                    {labels.actions[action.name]}
                                </IconLabel></button>
                            ))}
                        </div>
                    </form>
                )}
            </section>
            {shop.history.length > 0 && (
                <section className="rounded-card border border-line bg-white px-4 py-4 sm:px-6">
                    <h2 className="font-semibold text-slate-950">{labels.history}</h2>
                    <ol className="mt-2 divide-y divide-slate-200">
                        {shop.history.map((entry, index) => (
                            <li key={index} className="py-3">
                                <p className="font-medium">{shopEventCopy[locale][entry.event]}</p>
                                <p className="text-sm text-slate-600">{platformDate(entry.at, locale)}{entry.actor && <> · {entry.actor}</>}</p>
                                {entry.reason && <p className="wrap-anywhere mt-1 text-slate-800">{entry.reason}</p>}
                            </li>
                        ))}
                    </ol>
                </section>
            )}
            </div>
            {shop.deletion && (
                <section className="mt-5 rounded-card border-2 border-red-700 bg-white p-4 sm:p-6">
                    <h2 className="font-semibold text-red-800"><IconLabel icon="trash">{labels.remove.title}</IconLabel></h2>
                    <p className="mt-2 text-slate-800">{labels.remove.warning}</p>
                    <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                        {(['invoices', 'customers', 'jobs', 'files'] as const).map((key) => (
                            <div key={key} className="flex gap-2"><dt className="text-slate-600">{labels.remove[key]}</dt><dd className="font-semibold">{numbers.format(shop.deletion?.[key] ?? 0)}</dd></div>
                        ))}
                    </dl>
                    <p className="wrap-anywhere mt-3"><span className="text-slate-600">{labels.remove.accounts}:</span> {shop.deletion.accounts.join(', ') || labels.remove.none}</p>
                    {shop.deletion.kept.length > 0 && <p className="wrap-anywhere mt-1"><span className="text-slate-600">{labels.remove.kept}:</span> {shop.deletion.kept.join(', ')}</p>}
                    <p className="mt-3"><a href={shop.deletion.dataUrl} className={textLink}><IconLabel icon="download">{labels.remove.copyFirst}</IconLabel></a></p>
                    <form onSubmit={remove} className="mt-4 max-w-xl">
                        <label htmlFor="confirm-delete" className="block font-medium">{labels.remove.type} <bdi className="break-all font-bold">{shop.slug}</bdi></label>
                        <input id="confirm-delete" name="confirm" autoComplete="off" autoCapitalize="none" spellCheck={false} value={removal.data.confirm}
                            onChange={(event) => removal.setData('confirm', event.target.value)} aria-invalid={!!removal.errors.confirm}
                            className="mt-1 block min-h-11 w-full rounded-control border border-field bg-white px-3 py-2 aria-invalid:border-red-600" />
                        {removal.errors.confirm && <p role="alert" className="text-sm text-red-700">{removal.errors.confirm}</p>}
                        <button type="submit" disabled={removal.processing || removal.data.confirm.trim() !== shop.slug} className={buttonClass('danger') + ' mt-3'}>
                            <IconLabel icon="trash">{labels.remove.button}</IconLabel>
                        </button>
                    </form>
                </section>
            )}
        </PlatformLayout>
    );
}
