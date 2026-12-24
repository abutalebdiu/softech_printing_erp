import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import PlatformLayout from '../layouts/PlatformLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import { shopName } from '../layouts/ShopManagementLayout';
import { platformDate } from '../layouts/shopStatus';
import { Notice, StatusBadge } from '../layouts/ui';
import Thread from '../support/Thread';
import { stateLabel, supportCopy, type TicketMessage, type TicketState } from '../support/copy';
import { ConfirmPost } from '../layouts/ConfirmHost';

type Row = { id: number; subject: string; priority: 'normal' | 'urgent'; last_message_at: string; name_bn: string; name_en: string | null; shop_code: string; assignee: string | null; mine: boolean; url: string };
type Detail = {
    id: number; subject: string; state: TicketState; priority: 'normal' | 'urgent'; created_at: string; name_bn: string; name_en: string | null; shop_code: string; shopUrl: string;
    opener: string; assignee: string | null; mine: boolean; messages: TicketMessage[];
    replyUrl: string | null; closeUrl: string | null; assignUrl: string | null; priorityUrl: string | null; indexUrl: string;
};
type Props = { state: TicketState; tickets: Page<Row> | null; ticket: Detail | null };

const states: TicketState[] = ['open', 'answered', 'closed'];

export default function PlatformSupport({ state, tickets, ticket }: Props) {
    const { locale, links, status } = usePage<SharedProps>().props;
    const copy = supportCopy[locale];
    const tabs = { open: copy.tabOpen, answered: copy.tabAnswered, closed: copy.tabClosed };

    if (ticket) {
        return (
            <PlatformLayout title={ticket.subject}>
                {status && <Notice tone="success" spaced>{status}</Notice>}
                <dl className="mb-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                    <div><dt className="text-sm text-slate-600">{copy.shop}</dt><dd className="font-medium"><Link href={ticket.shopUrl} className={textLink}>{shopName(ticket, locale)} · {ticket.shop_code}</Link></dd></div>
                    <div><dt className="text-sm text-slate-600">{copy.openedBy}</dt><dd className="font-medium">{ticket.opener} · {platformDate(ticket.created_at, locale)}</dd></div>
                    <div><dt className="text-sm text-slate-600">{copy.assignedTo}</dt><dd className="font-medium">{ticket.mine ? copy.mine : ticket.assignee ?? copy.nobody}</dd></div>
                    <div><dt className="text-sm text-slate-600">{copy.priority}</dt><dd className="flex flex-wrap items-center gap-2 font-medium">
                        {ticket.priority === 'urgent' ? <span className="text-red-800">{copy.urgent}</span> : copy.normal}
                        <StatusBadge tone={ticket.state === 'closed' ? 'muted' : ticket.state === 'answered' ? 'success' : 'info'}>{stateLabel(copy, ticket.state)}</StatusBadge>
                    </dd></div>
                </dl>
                <div className="mb-5 flex flex-wrap gap-x-4">
                    {ticket.assignUrl && <Link href={ticket.assignUrl} method="post" as="button" className={textLink}>{ticket.mine ? copy.release : copy.take}</Link>}
                    {ticket.priorityUrl && <Link href={ticket.priorityUrl} method="post" as="button" data={{ priority: ticket.priority === 'urgent' ? 'normal' : 'urgent' }} className={textLink}>
                        {ticket.priority === 'urgent' ? copy.makeNormal : copy.makeUrgent}</Link>}
                    {ticket.closeUrl && <ConfirmPost href={ticket.closeUrl} className={textLink} message={copy.confirmClose}>{copy.close}</ConfirmPost>}
                </div>
                <Thread locale={locale} messages={ticket.messages} replyUrl={ticket.replyUrl} platformView discard={copy.platformDiscard} />
                <Link href={ticket.indexUrl} className={textLink + ' mt-4'}>{copy.back}</Link>
            </PlatformLayout>
        );
    }

    return (
        <PlatformLayout title={copy.platformTitle}>
            <nav className="mb-4 flex flex-wrap gap-x-4" aria-label={copy.platformTitle}>
                {states.map((tab) => (
                    <Link key={tab} href={links.platformSupport} data={{ state: tab }} className={textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4'}
                        aria-current={tab === state ? 'page' : undefined}>{tabs[tab]}</Link>
                ))}
            </nav>
            {tickets && tickets.data.length === 0 && <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{copy.noTickets}</p>}
            <ul className="divide-y divide-slate-200">
                {tickets?.data.map((row) => (
                    <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="min-w-0 break-words">
                            <h2 className="font-semibold text-slate-950">{row.priority === 'urgent' && <span className="text-red-800">{copy.urgent} · </span>}{row.subject}</h2>
                            <p className="text-sm text-slate-700">{shopName(row, locale)} · {row.shop_code} · {platformDate(row.last_message_at, locale)}</p>
                            <p className="text-sm text-slate-700">{copy.assignedTo} · {row.mine ? copy.mine : row.assignee ?? copy.nobody}</p>
                        </div>
                        <Link href={row.url} className={textLink} aria-label={row.subject}>{copy.reply}</Link>
                    </li>
                ))}
            </ul>
            {tickets && <Pagination page={tickets} locale={locale} />}
        </PlatformLayout>
    );
}
