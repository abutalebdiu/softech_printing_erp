import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import ShopManagementLayout, { type Names } from '../layouts/ShopManagementLayout';
import { platformDate } from '../layouts/shopStatus';
import { StatusBadge, type BadgeTone } from '../layouts/ui';
import { stateLabel, supportCopy, type TicketState } from '../support/copy';

type Ticket = { id: number; subject: string; state: TicketState; priority: 'normal' | 'urgent'; last_message_at: string; url: string };
const tone: Record<TicketState, BadgeTone> = { open: 'info', answered: 'success', closed: 'muted' };

export default function SupportTickets({ shop, tickets, createUrl }: { shop: Names; tickets: Page<Ticket>; createUrl: string }) {
    const { locale, links } = usePage<SharedProps>().props;
    const copy = supportCopy[locale];

    return (
        <ShopManagementLayout title={copy.title} shop={shop} wide>
            <p className="mb-4 text-slate-700">{copy.intro}</p>
            <Link href={createUrl} className={'mb-4 inline-flex items-center ' + primaryButton}>{copy.newRequest}</Link>
            {tickets.data.length === 0 && <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{copy.none}</p>}
            <ul className="divide-y divide-slate-200">
                {tickets.data.map((ticket) => (
                    <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="min-w-0 break-words">
                            <h2 className="font-semibold text-slate-950">{ticket.subject}</h2>
                            <p className="text-sm text-slate-700">{copy.lastMessage} · {platformDate(ticket.last_message_at, locale)}{ticket.priority === 'urgent' && <span className="font-semibold text-red-800"> · {copy.urgent}</span>}</p>
                        </div>
                        <div className="flex items-center gap-3">
                            <StatusBadge tone={tone[ticket.state]}>{stateLabel(copy, ticket.state)}</StatusBadge>
                            <Link href={ticket.url} className={textLink} aria-label={ticket.subject}>{copy.reply}</Link>
                        </div>
                    </li>
                ))}
            </ul>
            <Pagination page={tickets} locale={locale} />
            <Link href={links.dashboard} className={textLink + ' mt-3'}>{copy.workspace}</Link>
        </ShopManagementLayout>
    );
}
