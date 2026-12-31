import { Link, router, usePage } from '@inertiajs/react';
import type { SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import PlaceSelect from '../layouts/PlaceSelect';
import type { District } from '../layouts/places';
import PlatformLayout from '../layouts/PlatformLayout';
import { platformDate } from '../layouts/shopStatus';
import { listHref, tableCopy, type ListQuery } from '../layouts/table';
import { buttonClass, chipLink, EmptyState, Field, IconLabel, Notice, StatusBadge, type BadgeTone } from '../layouts/ui';

type State = 'active' | 'waiting' | 'suspended';
type ActionName = 'approve' | 'verify-email' | 'resend-verification' | 'suspend' | 'reactivate' | 'delete';
type Customer = {
    id: number; name: string; email: string; phone: string | null; address: string | null; created_at: string;
    district_bn: string | null; district_en: string | null; upazila_bn: string | null; upazila_en: string | null;
    state: State; verified: boolean; actions: { name: ActionName; url: string }[];
};
type Count = { id: number; bn: string; en: string; total: number };

const copy = {
    bn: {
        title: 'গ্রাহক', search: 'নাম, ইমেইল, ফোন বা ঠিকানা দিয়ে খুঁজুন', hint: 'যেমন: রহিম বা রোড ২', district: 'জেলা', upazila: 'থানা/উপজেলা',
        all: 'সব — লিখে খুঁজুন', first: 'আগে জেলা বেছে নিন', none: 'এই নামে কিছু পাওয়া যায়নি', clear: 'জায়গার বাছাই মুছুন',
        top: 'যেসব জেলা থেকে বেশি গ্রাহক', empty: 'কোনো গ্রাহক পাওয়া যায়নি।',
        name: 'নাম', contact: 'যোগাযোগ ও ঠিকানা', joined: 'যোগ দিয়েছেন', newest: 'নতুন আগে', oldest: 'পুরনো আগে', nameUp: 'নাম ধরে (শুরু থেকে)', nameDown: 'নাম ধরে (শেষ থেকে)',
        state: 'অবস্থা', actions: 'কাজ', filter: 'অবস্থা অনুযায়ী', everyone: 'সবাই', unverified: 'ইমেইল যাচাই হয়নি', verified: 'ইমেইল যাচাই হয়েছে',
        states: { active: 'চালু', waiting: 'অনুমোদনের অপেক্ষায়', suspended: 'বন্ধ' },
        action: { approve: 'অনুমোদন দিন', 'verify-email': 'ইমেইল ভেরিফাই করে দিন', 'resend-verification': 'যাচাই মেইল আবার পাঠান', suspend: 'বন্ধ করুন', reactivate: 'আবার চালু করুন', delete: 'মুছে ফেলুন' },
        confirm: { 'verify-email': 'লিংকে চাপ না দিলেও এই ইমেইল যাচাই করা বলে ধরবেন?\n:email', suspend: 'এই অ্যাকাউন্ট বন্ধ করবেন? আর লগইন করতে পারবে না।\n:email', delete: 'এই অ্যাকাউন্ট চিরতরে মুছে ফেলবেন? আর ফেরানো যাবে না।\n:email' },
        removeNote: 'যে অ্যাকাউন্টের দোকান আছে, সেটি মুছতে আগে “দোকান যাচাই” থেকে দোকানটি মুছুন; তখন অ্যাকাউন্টও মুছে যাবে।',
    },
    en: {
        title: 'Customers', search: 'Search by name, email, phone or address', hint: 'e.g. Rahim or Road 2', district: 'District', upazila: 'Thana/Upazila',
        all: 'All — type to search', first: 'Choose a district first', none: 'Nothing found by that name', clear: 'Clear the place filter',
        top: 'Districts with the most customers', empty: 'No customers found.',
        name: 'Name', contact: 'Contact and address', joined: 'Joined', newest: 'Newest first', oldest: 'Oldest first', nameUp: 'Name (A to Z)', nameDown: 'Name (Z to A)',
        state: 'State', actions: 'Actions', filter: 'By state', everyone: 'Everyone', unverified: 'Email not verified', verified: 'Email verified',
        states: { active: 'Working', waiting: 'Waiting for approval', suspended: 'Stopped' },
        action: { approve: 'Approve', 'verify-email': 'Mark email verified', 'resend-verification': 'Send verification again', suspend: 'Stop account', reactivate: 'Start again', delete: 'Delete' },
        confirm: { 'verify-email': 'Count this address as verified although its link was not opened?\n:email', suspend: 'Stop this account? It can no longer sign in.\n:email', delete: 'Delete this account for good? This cannot be undone.\n:email' },
        removeNote: 'To delete an account that has a shop, delete the shop under “Shop verification”; the account goes with it.',
    },
};

const stateTone: Record<State, BadgeTone> = { active: 'success', waiting: 'warning', suspended: 'danger' };
const actionIcon = { approve: 'check', 'verify-email': 'mail', 'resend-verification': 'send', suspend: 'ban', reactivate: 'play', delete: 'trash' } as const;

export default function PlatformCustomers({ customers, query, filters, locations, districtCounts }: {
    customers: Page<Customer>; query: ListQuery; filters: { district: number | null; upazila: number | null; state: 'waiting' | 'unverified' | 'suspended' | null }; locations: District[]; districtCounts: Count[];
}) {
    const { url, props: { locale, status, errors } } = usePage<SharedProps>();
    const labels = copy[locale];
    const areas = locations.find((district) => district.id === filters.district)?.areas ?? [];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');

    function filter(district: number | '', upazila: number | '') {
        router.get(listHref(url, { district: String(district), upazila: String(upazila) }), {}, { preserveScroll: true });
    }

    async function act(customer: Customer, action: Customer['actions'][number]) {
        const question = action.name === 'verify-email' || action.name === 'suspend' || action.name === 'delete' ? labels.confirm[action.name] : null;
        if (question !== null && !(await askConfirm(question.replace(':email', customer.email), { danger: action.name !== 'verify-email' }))) return;
        router.post(action.url, {}, { preserveScroll: true });
    }

    const columns: Column<Customer>[] = [
        { id: 'name', header: labels.name, sortKey: 'name', startsIn: 'asc', cell: (row) => <span className="wrap-anywhere font-semibold text-slate-950">{row.name}</span> },
        {
            id: 'contact', header: labels.contact, cell: (row) => {
                const place = [row.address, locale === 'bn' ? row.upazila_bn : row.upazila_en, locale === 'bn' ? row.district_bn : row.district_en].filter(Boolean).join(', ');
                return (
                    <span className="wrap-anywhere md:inline-block md:min-w-64">
                        {row.email}{row.phone && <><br />{row.phone}</>}
                        {place !== '' && <span className="block text-sm text-muted">{place}</span>}
                    </span>
                );
            },
        },
        {
            id: 'state', header: labels.state, cell: (row) => (
                <span className="inline-flex flex-wrap justify-end gap-1 md:justify-start">
                    {/* An unverified account cannot be called working yet. */}
                    {(row.state !== 'active' || row.verified) && <StatusBadge tone={stateTone[row.state]}>{labels.states[row.state]}</StatusBadge>}
                    <StatusBadge tone={row.verified ? 'muted' : 'warning'}>{row.verified ? labels.verified : labels.unverified}</StatusBadge>
                </span>
            ),
        },
        { id: 'registered', header: labels.joined, sortKey: 'registered', startsIn: 'desc', cell: (row) => platformDate(row.created_at, locale) },
        {
            id: 'actions', header: labels.actions, cell: (row) => (row.actions.length === 0 ? '—' : (
                <span className="inline-flex flex-wrap justify-end gap-2 md:justify-start">
                    {row.actions.map((action) => (
                        <button key={action.name} type="button" className={buttonClass(action.name === 'approve' ? 'accent' : action.name === 'delete' ? 'danger' : 'secondary')} onClick={() => void act(row, action)}>
                            <IconLabel icon={actionIcon[action.name]}>{labels.action[action.name]}</IconLabel>
                        </button>
                    ))}
                </span>
            )),
        },
    ];
    const choices: SortChoice[] = [
        { sort: 'registered', dir: 'desc', label: labels.newest }, { sort: 'registered', dir: 'asc', label: labels.oldest },
        { sort: 'name', dir: 'asc', label: labels.nameUp }, { sort: 'name', dir: 'desc', label: labels.nameDown },
    ];
    const states = [[null, labels.everyone], ['waiting', labels.states.waiting], ['unverified', labels.unverified], ['suspended', labels.states.suspended]] as const;

    return (
        <PlatformLayout title={labels.title}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {errors?.account && <Notice tone="error" spaced>{errors.account}</Notice>}
            <div className="grid gap-4 sm:max-w-2xl sm:grid-cols-2">
                <Field id="filter-district" label={labels.district}>
                    <PlaceSelect key={filters.district ?? 'all'} id="filter-district" places={locations} value={filters.district ?? ''} locale={locale} placeholder={labels.all} empty={labels.none}
                        onChange={(district) => { if (district !== '') filter(district, ''); }} />
                </Field>
                <Field id="filter-upazila" label={labels.upazila}>
                    <PlaceSelect key={`${filters.district}:${filters.upazila}`} id="filter-upazila" places={areas} value={filters.upazila ?? ''} locale={locale} disabled={areas.length === 0} placeholder={areas.length === 0 ? labels.first : labels.all} empty={labels.none}
                        onChange={(upazila) => { if (upazila !== '') filter(filters.district ?? '', upazila); }} />
                </Field>
            </div>
            {filters.district !== null && <button type="button" onClick={() => filter('', '')} className={chipLink + ' mt-3'}><IconLabel icon="close">{labels.clear}</IconLabel></button>}
            {districtCounts.length > 0 && (
                <nav aria-label={labels.top} className="mt-4">
                    <p className="font-medium">{labels.top}</p>
                    <div className="mt-1 flex flex-wrap gap-2">
                        {districtCounts.map((district) => (
                            <Link key={district.id} href={listHref(url, { district: String(district.id), upazila: null })} aria-current={district.id === filters.district ? 'page' : undefined} className={chipLink}><IconLabel icon="pin">
                                {district[locale]} ({numbers.format(district.total)})
                            </IconLabel></Link>
                        ))}
                    </div>
                </nav>
            )}
            <nav aria-label={labels.filter} className="mt-4 flex flex-wrap gap-2">
                {states.map(([state, label]) => (
                    <Link key={state ?? 'all'} href={listHref(url, { state })} aria-current={state === filters.state ? 'page' : undefined} className={chipLink}>{label}</Link>
                ))}
            </nav>
            {customers.data.some((row) => row.actions.length > 0) && <p className="mt-3 text-sm text-muted">{labels.removeNote}</p>}
            <ListTools label={labels.search} hint={labels.hint} query={query} total={customers.total ?? customers.data.length} choices={choices} />
            {customers.data.length === 0
                ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : labels.empty} />
                : <DataTable caption={labels.title} columns={columns} rows={customers.data} rowKey={(row) => row.id} query={query} />}
            <Pagination page={customers} locale={locale} />
        </PlatformLayout>
    );
}
