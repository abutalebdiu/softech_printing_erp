import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { ConfirmPost } from '../layouts/ConfirmHost';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import ShopManagementLayout, { ManagementNav, managementCopy, shopName, type MembershipState, type Names, type StaffRole } from '../layouts/ShopManagementLayout';
import { tableCopy, type ListQuery } from '../layouts/table';
import { StatusBadge, type BadgeTone } from '../layouts/ui';

type Member = {
    id: number;
    name: string;
    email: string;
    status: MembershipState;
    role: StaffRole | 'owner' | null;
    branch: Names | null;
    editUrl: string | null;
    actions: { name: 'suspend' | 'resume' | 'revoke'; url: string }[];
};

type Props = { shop: Names; members: Page<Member>; query: ListQuery; branchUrl: string; settingsUrl: string; indexUrl: string; inviteUrl: string; remaining: number };

const tone: Record<MembershipState, BadgeTone> = { active: 'success', invited: 'info', suspended: 'warning', revoked: 'muted' };

const listCopy = {
    bn: {
        search: 'কর্মী খুঁজুন', hint: 'নাম বা ইমেইল', member: 'কর্মী', role: 'ভূমিকা', branch: 'শাখা', status: 'অবস্থা', action: 'করণীয়',
        added: 'যোগ করার ক্রমে', latest: 'নতুন আগে', nameUp: 'নাম ধরে (শুরু থেকে)', nameDown: 'নাম ধরে (শেষ থেকে)',
    },
    en: {
        search: 'Find a member', hint: 'Name or email', member: 'Member', role: 'Role', branch: 'Branch', status: 'Status', action: 'Action',
        added: 'Order added', latest: 'Newest first', nameUp: 'Name, A to Z', nameDown: 'Name, Z to A',
    },
};

export default function ShopStaff({ shop, members, query, branchUrl, settingsUrl, indexUrl, inviteUrl, remaining }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = managementCopy[locale];
    const words = listCopy[locale];
    const count = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(remaining);

    const columns: Column<Member>[] = [
        {
            id: 'member', header: words.member, sortKey: 'name', startsIn: 'asc',
            cell: (member) => <>
                <span className="block break-words font-semibold text-slate-950">{member.name}</span>
                <span className="block break-words text-sm text-slate-700">{member.email}</span>
            </>,
        },
        { id: 'role', header: words.role, cell: (member) => member.role ? copy[member.role] : copy.unknown },
        { id: 'branch', header: words.branch, cell: (member) => member.branch ? shopName(member.branch, locale) : copy.all },
        { id: 'status', header: words.status, cell: (member) => <StatusBadge tone={tone[member.status]} className="whitespace-nowrap">{copy[member.status]}</StatusBadge> },
        {
            id: 'action', header: words.action, end: true,
            cell: (member) => <span className="inline-flex flex-wrap justify-end gap-x-4 md:flex-nowrap md:whitespace-nowrap">
                {member.editUrl && <Link href={member.editUrl} className={textLink} aria-label={copy.edit + ' ' + member.name}>{copy.edit}</Link>}
                {member.actions.map((action) => action.name === 'resume'
                    ? <Link key={action.name} href={action.url} method="post" as="button" preserveScroll className={textLink} aria-label={copy[action.name] + ' ' + member.name}>
                        {copy[action.name]}
                    </Link>
                    : <ConfirmPost key={action.name} href={action.url} preserveScroll className={textLink} label={copy[action.name] + ' ' + member.name}
                        message={member.name + '\n' + (action.name === 'suspend' ? copy.confirmSuspend : copy.confirmRevoke)}>
                        {copy[action.name]}
                    </ConfirmPost>)}
            </span>,
        },
    ];
    const choices: SortChoice[] = [
        { sort: 'added', dir: 'asc', label: words.added }, { sort: 'added', dir: 'desc', label: words.latest },
        { sort: 'name', dir: 'asc', label: words.nameUp }, { sort: 'name', dir: 'desc', label: words.nameDown },
    ];

    return (
        <ShopManagementLayout title={copy.staff} shop={shop} error={errors.staff} wide>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <ManagementNav branchUrl={branchUrl} staffUrl={indexUrl} settingsUrl={settingsUrl} current="staff" />
                <Link href={inviteUrl} className={'inline-flex items-center ' + primaryButton}>{copy.invite}</Link>
            </div>
            <p className="text-sm text-slate-700">{copy.staffSeats} · {count}</p>
            <ListTools label={words.search} hint={words.hint} query={query} total={members.total ?? members.data.length} choices={choices} />
            {members.data.length === 0
                ? <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{tableCopy[locale].noMatch}</p>
                : <DataTable caption={copy.staff} columns={columns} rows={members.data} rowKey={(member) => member.id} query={query} />}
            <Pagination page={members} locale={locale} />
        </ShopManagementLayout>
    );
}
