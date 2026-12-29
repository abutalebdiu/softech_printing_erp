import { usePage } from '@inertiajs/react';
import { type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import { IconAction, LinkButton, RowActions } from '../layouts/page';
import ShopManagementLayout, { type Names } from '../layouts/ShopManagementLayout';
import { platformDate } from '../layouts/shopStatus';
import { tableCopy, type ListQuery } from '../layouts/table';
import { StatusBadge, type BadgeTone } from '../layouts/ui';
import { stateLabel, supportCopy, type TicketState } from '../support/copy';

type Ticket = { id: number; subject: string; state: TicketState; priority: 'normal' | 'urgent'; last_message_at: string; url: string };
const tone: Record<TicketState, BadgeTone> = { open: 'info', answered: 'success', closed: 'muted' };

const listCopy = {
    bn: { search: 'অনুরোধ খুঁজুন', hint: 'বিষয়', subject: 'বিষয়', state: 'অবস্থা', action: 'করণীয়', newest: 'নতুন বার্তা আগে', oldest: 'পুরোনো বার্তা আগে', nameUp: 'বিষয় ধরে (শুরু থেকে)', nameDown: 'বিষয় ধরে (শেষ থেকে)' },
    en: { search: 'Find a request', hint: 'Subject', subject: 'Subject', state: 'Status', action: 'Action', newest: 'Latest message first', oldest: 'Oldest message first', nameUp: 'Subject, A to Z', nameDown: 'Subject, Z to A' },
};

export default function SupportTickets({ shop, tickets, query, createUrl }: { shop: Names; tickets: Page<Ticket>; query: ListQuery; createUrl: string }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = supportCopy[locale];
    const words = listCopy[locale];

    const columns: Column<Ticket>[] = [
        {
            id: 'subject', header: words.subject, sortKey: 'subject', startsIn: 'asc',
            cell: (ticket) => <>
                <span className="wrap-anywhere font-semibold text-slate-950">{ticket.subject}</span>
                {ticket.priority === 'urgent' && <span className="block text-sm font-semibold text-red-800">{copy.urgent}</span>}
            </>,
        },
        { id: 'latest', header: copy.lastMessage, sortKey: 'latest', startsIn: 'desc', cell: (ticket) => platformDate(ticket.last_message_at, locale) },
        { id: 'state', header: words.state, cell: (ticket) => <StatusBadge tone={tone[ticket.state]} className="whitespace-nowrap">{stateLabel(copy, ticket.state)}</StatusBadge> },
        { id: 'action', header: words.action, end: true, cell: (ticket) => <RowActions><IconAction icon="send" label={`${copy.reply}: ${ticket.subject}`} href={ticket.url} /></RowActions> },
    ];
    const choices: SortChoice[] = [
        { sort: 'latest', dir: 'desc', label: words.newest }, { sort: 'latest', dir: 'asc', label: words.oldest },
        { sort: 'subject', dir: 'asc', label: words.nameUp }, { sort: 'subject', dir: 'desc', label: words.nameDown },
    ];

    return (
        <ShopManagementLayout title={copy.title} shop={shop} wide plain actions={<LinkButton href={createUrl} icon="plus" variant="accent">{copy.newRequest}</LinkButton>}>
            <p className="mb-4 text-slate-700">{copy.intro}</p>
            <ListTools label={words.search} hint={words.hint} query={query} total={tickets.total ?? tickets.data.length} choices={choices} />
            {tickets.data.length === 0
                ? <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{query.q !== '' ? tableCopy[locale].noMatch : copy.none}</p>
                : <DataTable caption={copy.title} columns={columns} rows={tickets.data} rowKey={(ticket) => ticket.id} query={query} />}
            <Pagination page={tickets} locale={locale} />
        </ShopManagementLayout>
    );
}
