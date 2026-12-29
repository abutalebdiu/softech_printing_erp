import { Link, usePage } from '@inertiajs/react';
import { type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import { IconAction, RowActions } from '../layouts/page';
import PlatformLayout from '../layouts/PlatformLayout';
import { shopStatusCopy, type ShopStatus } from '../layouts/shopStatus';
import { tableCopy, type ListQuery } from '../layouts/table';
import { chipLink, EmptyState, StatusBadge, type BadgeTone, IconLabel } from '../layouts/ui';

type State = 'active' | 'scheduled' | 'expired' | 'revoked';
type Row = { name_bn: string; name_en: string | null; status: ShopStatus; state: State | null; valid_to: string | null; printed: number; url: string };
type View = 'all' | 'authorized';

const tones: Record<State, BadgeTone> = { active: 'success', scheduled: 'info', expired: 'muted', revoked: 'danger' };

const copy = {
    bn: {
        title: 'ভোটার স্লিপ',
        help: 'কোনো দোকানের লিখিত অনুমোদনপত্র দেখে এখানে অনুমোদন লিখলে তবেই সেই দোকানের প্যানেলে ভোটার স্লিপ দেখা যায়। তালিকা নেওয়া ও স্লিপ ছাপানো দোকানের কম্পিউটারেই হয়; ভোটারের কোনো তথ্য এখানে আসে না।',
        filter: 'কোন দোকান দেখবেন', views: { all: 'সব চালু দোকান', authorized: 'অনুমোদন লেখা হয়েছে' },
        search: 'নাম বা লিংক দিয়ে খুঁজুন', hint: 'নাম বা লিংকের নাম', shop: 'দোকান', state: 'অনুমোদন', until: 'শেষ দিন', printed: 'ছাপা স্লিপ', action: 'করণীয়',
        states: { active: 'চালু', scheduled: 'শুরু হয়নি', expired: 'মেয়াদ শেষ', revoked: 'বাতিল' }, none: 'নেই',
        record: 'অনুমোদন দিন', view: 'দেখুন',
        emptyAll: 'কোনো চালু দোকান নেই। আগে “দোকান” থেকে দোকান যাচাই করুন।', emptyAuthorized: 'এখনো কোনো দোকানের অনুমোদন লেখা হয়নি।',
        nameUp: 'নাম ধরে (শুরু থেকে)', nameDown: 'নাম ধরে (শেষ থেকে)', newest: 'নতুন দোকান আগে', oldest: 'পুরোনো দোকান আগে',
    },
    en: {
        title: 'Voter slips',
        help: 'A shop sees voter slips in its panel only after you have seen its written authorization and recorded it here. The list is loaded and the slips are printed on the shop computer; no voter information reaches this side.',
        filter: 'Which shops to show', views: { all: 'All active shops', authorized: 'With an authorization' },
        search: 'Search by name or link', hint: 'Name or link name', shop: 'Shop', state: 'Authorization', until: 'Last day', printed: 'Slips printed', action: 'Action',
        states: { active: 'Running', scheduled: 'Not started', expired: 'Expired', revoked: 'Ended' }, none: 'None',
        record: 'Record authorization', view: 'Open',
        emptyAll: 'There is no active shop. Verify a shop under “Shops” first.', emptyAuthorized: 'No shop has an authorization on record yet.',
        nameUp: 'Name, A to Z', nameDown: 'Name, Z to A', newest: 'Newest shop first', oldest: 'Oldest shop first',
    },
};

/** Every shop's voter slip standing in one list; a row opens the page where its authorization is recorded or ended. */
export default function PlatformVoterSlips({ shops, view, query }: { shops: Page<Row>; view: View; query: ListQuery }) {
    const { locale, links } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const day = (value: string) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' }).format(new Date(value + 'T12:00:00+06:00'));
    const name = (row: Row) => locale === 'en' ? row.name_en ?? row.name_bn : row.name_bn;
    const action = (row: Row) => row.state === null && row.status === 'active' ? labels.record : labels.view;

    const columns: Column<Row>[] = [
        { id: 'name', header: labels.shop, sortKey: 'name', startsIn: 'asc', cell: (row) => (
            <>
                <span className="wrap-anywhere font-semibold text-slate-950">{name(row)}</span>
                {row.status !== 'active' && <span className="ml-2 text-sm font-normal text-slate-600">({shopStatusCopy[locale][row.status]})</span>}
            </>
        ) },
        { id: 'state', header: labels.state, cell: (row) => <StatusBadge tone={row.state ? tones[row.state] : 'muted'}>{row.state ? labels.states[row.state] : labels.none}</StatusBadge> },
        { id: 'until', header: labels.until, cell: (row) => row.valid_to ? day(row.valid_to) : '—' },
        { id: 'printed', header: labels.printed, end: true, cell: (row) => number.format(row.printed) },
        { id: 'action', header: labels.action, end: true, cell: (row) => <RowActions><IconAction icon={row.state === null && row.status === 'active' ? 'pen' : 'eye'} label={`${action(row)}: ${name(row)}`} href={row.url} /></RowActions> },
    ];
    const choices: SortChoice[] = [
        { sort: 'name', dir: 'asc', label: labels.nameUp }, { sort: 'name', dir: 'desc', label: labels.nameDown },
        { sort: 'registered', dir: 'desc', label: labels.newest }, { sort: 'registered', dir: 'asc', label: labels.oldest },
    ];

    return (
        <PlatformLayout title={labels.title}>
            <p className="mb-4 max-w-2xl text-slate-800">{labels.help}</p>
            <nav aria-label={labels.filter} className="mb-4 flex flex-wrap gap-2">
                {(['all', 'authorized'] as const).map((choice) => (
                    <Link key={choice} href={links.platformVoterSlips} data={{ view: choice }} aria-current={choice === view ? 'page' : undefined} className={chipLink}><IconLabel icon={choice === 'all' ? 'store' : 'check'}>
                        {labels.views[choice]}
                    </IconLabel></Link>
                ))}
            </nav>
            <ListTools label={labels.search} hint={labels.hint} query={query} total={shops.total ?? shops.data.length} choices={choices} />
            {shops.data.length === 0
                ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : view === 'all' ? labels.emptyAll : labels.emptyAuthorized} />
                : <DataTable caption={labels.title} columns={columns} rows={shops.data} rowKey={(row) => row.url} query={query} />}
            <Pagination page={shops} locale={locale} />
        </PlatformLayout>
    );
}
