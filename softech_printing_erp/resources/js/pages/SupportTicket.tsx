import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import ShopManagementLayout, { type Names } from '../layouts/ShopManagementLayout';
import { StatusBadge } from '../layouts/ui';
import Thread from '../support/Thread';
import { stateLabel, supportCopy, type TicketMessage, type TicketState } from '../support/copy';
import { ConfirmPost } from '../layouts/ConfirmHost';

type Props = {
    shop: Names;
    ticket: { id: number; subject: string; state: TicketState; priority: 'normal' | 'urgent' };
    messages: TicketMessage[];
    replyUrl: string | null;
    closeUrl: string | null;
    indexUrl: string;
    createUrl: string;
};

export default function SupportTicket({ shop, ticket, messages, replyUrl, closeUrl, indexUrl, createUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = supportCopy[locale];

    return (
        <ShopManagementLayout title={ticket.subject} shop={shop} wide>
            <div className="mb-4 flex flex-wrap items-center gap-3">
                <StatusBadge tone={ticket.state === 'closed' ? 'muted' : ticket.state === 'answered' ? 'success' : 'info'}>{stateLabel(copy, ticket.state)}</StatusBadge>
                {ticket.priority === 'urgent' && <span className="font-semibold text-red-800">{copy.urgent}</span>}
            </div>
            <Thread locale={locale} messages={messages} replyUrl={replyUrl} discard={copy.discard} />
            <div className="mt-4 flex flex-wrap items-center gap-x-4">
                <Link href={indexUrl} className={textLink}>{copy.back}</Link>
                {closeUrl && <ConfirmPost href={closeUrl} className={textLink} message={copy.confirmClose}>{copy.close}</ConfirmPost>}
                {!closeUrl && <Link href={createUrl} className={textLink}>{copy.newRequest}</Link>}
            </div>
        </ShopManagementLayout>
    );
}
