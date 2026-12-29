import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import PlatformLayout from '../layouts/PlatformLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import { IconAction, RowActions } from '../layouts/page';
import { shopName } from '../layouts/ShopManagementLayout';
import { platformDate } from '../layouts/shopStatus';
import { tableCopy, type ListQuery } from '../layouts/table';
import { chipLink, EmptyState, Notice, StatusBadge, IconLabel } from '../layouts/ui';
import Thread from '../support/Thread';
import { stateLabel, supportCopy, type TicketMessage, type TicketState } from '../support/copy';
import { ConfirmPost } from '../layouts/ConfirmHost';

type Row = { id: number; subject: string; priority: 'normal' | 'urgent'; last_message_at: string; name_bn: string; name_en: string | null; shop_code: string; assignee: string | null; mine: boolean; url: string };
type Detail = {
    id: number; subject: string; state: TicketState; priority: 'normal' | 'urgent'; created_at: string; name_bn: string; name_en: string | null; shop_code: string; shopUrl: string;
    opener: string; assignee: string | null; mine: boolean; messages: TicketMessage[];
    replyUrl: string | null; closeUrl: string | null; assignUrl: string | null; priorityUrl: string | null; indexUrl: string;
};
type Props = { state: TicketState; tickets: Page<Row> | null; ticket: Detail | null; query?: ListQuery };

const listCopy = {
    bn: { search: 'অনুরোধ খুঁজুন', hint: 'বিষয়, দোকানের নাম বা লিংক', subject: 'বিষয়', action: 'করণীয়', queue: 'কাজের ক্রমে (জরুরি আগে)', latest: 'নতুন বার্তা আগে', oldest: 'পুরোনো বার্তা আগে' },
    en: { search: 'Find a request', hint: 'Subject, shop name or link', subject: 'Subject', action: 'Action', queue: 'Work order (urgent first)', latest: 'Latest message first', oldest: 'Oldest message first' },
};

const states: TicketState[] = ['open', 'answered', 'closed'];

export default function PlatformSupport({ state, tickets, ticket, query }: Props) {
    const { locale, links, status } = usePage<SharedProps>().props;
    const copy = supportCopy[locale];
    const tabs = { open: copy.tabOpen, answered: copy.tabAnswered, closed: copy.tabClosed };

    if (ticket) {
        return (
            <PlatformLayout title={ticket.subject} back={ticket.indexUrl} backLabel={copy.back}>
                {status && <Notice tone="success" spaced>{status}</Notice>}
                <dl className="mb-4 grid gap-x-6 gap-y-2 rounded-card border border-line bg-white p-4 sm:grid-cols-2">
                    <div><dt className="text-sm text-slate-600">{copy.shop}</dt><dd className="font-medium"><Link href={ticket.shopUrl} className={textLink}>{shopName(ticket, locale)} · {ticket.shop_code}</Link></dd></div>
                    <div><dt className="text-sm text-slate-600">{copy.openedBy}</dt><dd className="font-medium">{ticket.opener} · {platformDate(ticket.created_at, locale)}</dd></div>
                    <div><dt className="text-sm text-slate-600">{copy.assignedTo}</dt><dd className="font-medium">{ticket.mine ? copy.mine : ticket.assignee ?? copy.nobody}</dd></div>
                    <div><dt className="text-sm text-slate-600">{copy.priority}</dt><dd className="flex flex-wrap items-center gap-2 font-medium">
                        {ticket.priority === 'urgent' ? <span className="text-red-800">{copy.urgent}</span> : copy.normal}
                        <StatusBadge tone={ticket.state === 'closed' ? 'muted' : ticket.state === 'answered' ? 'success' : 'info'}>{stateLabel(copy, ticket.state)}</StatusBadge>
                    </dd></div>
                </dl>
                <div className="mb-5 flex flex-wrap gap-x-4">
                    {ticket.assignUrl && <Link href={ticket.assignUrl} method="post" as="button" className={textLink}><IconLabel icon={ticket.mine ? 'undo' : 'check'}>{ticket.mine ? copy.release : copy.take}</IconLabel></Link>}
                    {ticket.priorityUrl && <Link href={ticket.priorityUrl} method="post" as="button" data={{ priority: ticket.priority === 'urgent' ? 'normal' : 'urgent' }} className={textLink}><IconLabel icon={ticket.priority === 'urgent' ? 'down' : 'up'}>
                        {ticket.priority === 'urgent' ? copy.makeNormal : copy.makeUrgent}</IconLabel></Link>}
                    {ticket.closeUrl && <ConfirmPost href={ticket.closeUrl} className={textLink} message={copy.confirmClose}><IconLabel icon="close">{copy.close}</IconLabel></ConfirmPost>}
                </div>
                <Thread locale={locale} messages={ticket.messages} replyUrl={ticket.replyUrl} platformView discard={copy.platformDiscard} />
            </PlatformLayout>
        );
    }

    const words = listCopy[locale];
    const columns: Column<Row>[] = [
        {
            id: 'subject', header: words.subject,
            cell: (row) => <>
                <span className="wrap-anywhere font-semibold text-slate-950">{row.subject}</span>
                {row.priority === 'urgent' && <span className="block text-sm font-semibold text-red-800">{copy.urgent}</span>}
            </>,
        },
        { id: 'shop', header: copy.shop, cell: (row) => <>{shopName(row, locale)} · <bdi>{row.shop_code}</bdi></> },
        { id: 'latest', header: copy.lastMessage, sortKey: 'latest', startsIn: 'desc', cell: (row) => platformDate(row.last_message_at, locale) },
        { id: 'assigned', header: copy.assignedTo, cell: (row) => row.mine ? copy.mine : row.assignee ?? copy.nobody },
        { id: 'action', header: words.action, end: true, cell: (row) => <RowActions><IconAction icon="send" label={`${copy.reply}: ${row.subject}`} href={row.url} /></RowActions> },
    ];
    const choices: SortChoice[] = [
        { sort: 'queue', dir: 'asc', label: words.queue },
        { sort: 'latest', dir: 'desc', label: words.latest }, { sort: 'latest', dir: 'asc', label: words.oldest },
    ];

    return (
        <PlatformLayout title={copy.platformTitle}>
            <nav className="mb-4 flex flex-wrap gap-2" aria-label={copy.platformTitle}>
                {states.map((tab) => (
                    <Link key={tab} href={links.platformSupport} data={{ state: tab }} className={chipLink} aria-current={tab === state ? 'page' : undefined}><IconLabel icon={({ open: 'clock', answered: 'send', closed: 'check' } as const)[tab]}>{tabs[tab]}</IconLabel></Link>
                ))}
            </nav>
            {tickets && query && <>
                <ListTools label={words.search} hint={words.hint} query={query} total={tickets.total ?? tickets.data.length} choices={choices} />
                {tickets.data.length === 0
                    ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : copy.noTickets} />
                    : <DataTable caption={copy.platformTitle} columns={columns} rows={tickets.data} rowKey={(row) => row.id} query={query} />}
            </>}
            {tickets && <Pagination page={tickets} locale={locale} />}
        </PlatformLayout>
    );
}
