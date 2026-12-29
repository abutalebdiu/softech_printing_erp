import { Link, router, usePage } from '@inertiajs/react';
import type { SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import PlaceSelect from '../layouts/PlaceSelect';
import type { District } from '../layouts/places';
import PlatformLayout from '../layouts/PlatformLayout';
import { platformDate } from '../layouts/shopStatus';
import { listHref, tableCopy, type ListQuery } from '../layouts/table';
import { chipLink, EmptyState, Field, IconLabel } from '../layouts/ui';

type Customer = {
    id: number; name: string; email: string; phone: string | null; address: string | null; created_at: string;
    district_bn: string | null; district_en: string | null; upazila_bn: string | null; upazila_en: string | null;
};
type Count = { id: number; bn: string; en: string; total: number };

const copy = {
    bn: {
        title: 'গ্রাহক', search: 'নাম, ইমেইল, ফোন বা ঠিকানা দিয়ে খুঁজুন', hint: 'যেমন: রহিম বা রোড ২', district: 'জেলা', upazila: 'থানা/উপজেলা',
        all: 'সব — লিখে খুঁজুন', first: 'আগে জেলা বেছে নিন', none: 'এই নামে কিছু পাওয়া যায়নি', clear: 'জায়গার বাছাই মুছুন',
        top: 'যেসব জেলা থেকে বেশি গ্রাহক', empty: 'কোনো গ্রাহক পাওয়া যায়নি।',
        name: 'নাম', contact: 'যোগাযোগ', address: 'ঠিকানা', joined: 'যোগ দিয়েছেন', newest: 'নতুন আগে', oldest: 'পুরনো আগে', nameUp: 'নাম ধরে (শুরু থেকে)', nameDown: 'নাম ধরে (শেষ থেকে)',
    },
    en: {
        title: 'Customers', search: 'Search by name, email, phone or address', hint: 'e.g. Rahim or Road 2', district: 'District', upazila: 'Thana/Upazila',
        all: 'All — type to search', first: 'Choose a district first', none: 'Nothing found by that name', clear: 'Clear the place filter',
        top: 'Districts with the most customers', empty: 'No customers found.',
        name: 'Name', contact: 'Contact', address: 'Address', joined: 'Joined', newest: 'Newest first', oldest: 'Oldest first', nameUp: 'Name (A to Z)', nameDown: 'Name (Z to A)',
    },
};

export default function PlatformCustomers({ customers, query, filters, locations, districtCounts }: {
    customers: Page<Customer>; query: ListQuery; filters: { district: number | null; upazila: number | null }; locations: District[]; districtCounts: Count[];
}) {
    const { url, props: { locale } } = usePage<SharedProps>();
    const labels = copy[locale];
    const areas = locations.find((district) => district.id === filters.district)?.areas ?? [];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');

    function filter(district: number | '', upazila: number | '') {
        router.get(listHref(url, { district: String(district), upazila: String(upazila) }), {}, { preserveScroll: true });
    }

    const columns: Column<Customer>[] = [
        { id: 'name', header: labels.name, sortKey: 'name', startsIn: 'asc', cell: (row) => <span className="wrap-anywhere font-semibold text-slate-950">{row.name}</span> },
        { id: 'contact', header: labels.contact, cell: (row) => <span className="wrap-anywhere">{row.email}{row.phone && <><br />{row.phone}</>}</span> },
        { id: 'district', header: labels.district, cell: (row) => (locale === 'bn' ? row.district_bn : row.district_en) ?? '—' },
        { id: 'upazila', header: labels.upazila, cell: (row) => (locale === 'bn' ? row.upazila_bn : row.upazila_en) ?? '—' },
        { id: 'address', header: labels.address, cell: (row) => <span className="wrap-anywhere">{row.address ?? '—'}</span> },
        { id: 'registered', header: labels.joined, sortKey: 'registered', startsIn: 'desc', cell: (row) => platformDate(row.created_at, locale) },
    ];
    const choices: SortChoice[] = [
        { sort: 'registered', dir: 'desc', label: labels.newest }, { sort: 'registered', dir: 'asc', label: labels.oldest },
        { sort: 'name', dir: 'asc', label: labels.nameUp }, { sort: 'name', dir: 'desc', label: labels.nameDown },
    ];

    return (
        <PlatformLayout title={labels.title}>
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
            <ListTools label={labels.search} hint={labels.hint} query={query} total={customers.total ?? customers.data.length} choices={choices} />
            {customers.data.length === 0
                ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : labels.empty} />
                : <DataTable caption={labels.title} columns={columns} rows={customers.data} rowKey={(row) => row.id} query={query} />}
            <Pagination page={customers} locale={locale} />
        </PlatformLayout>
    );
}
