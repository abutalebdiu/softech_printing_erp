import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import ShopManagementLayout, { ManagementNav, managementCopy, shopName, type MembershipState, type Names, type StaffRole } from '../layouts/ShopManagementLayout';
import { ConfirmPost } from '../layouts/ConfirmHost';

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

type Props = { shop: Names; members: Page<Member>; branchUrl: string; settingsUrl: string; indexUrl: string; inviteUrl: string; remaining: number };

export default function ShopStaff({ shop, members, branchUrl, settingsUrl, indexUrl, inviteUrl, remaining }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = managementCopy[locale];
    const count = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(remaining);

    return (
        <ShopManagementLayout title={copy.staff} shop={shop} error={errors.staff} wide>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <ManagementNav branchUrl={branchUrl} staffUrl={indexUrl} settingsUrl={settingsUrl} current="staff" />
                <Link href={inviteUrl} className={'inline-flex items-center ' + primaryButton}>{copy.invite}</Link>
            </div>
            <p className="text-sm text-slate-700">{copy.staffSeats} · {count}</p>
            <ul className="mt-3 divide-y divide-slate-200">
                {members.data.map((member) => <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0 break-words">
                        <h2 className="font-semibold text-slate-950">{member.name}</h2>
                        <p className="text-sm text-slate-700">{member.email}</p>
                        <p className="text-sm text-slate-700">{member.role ? copy[member.role] : copy.unknown} · {copy[member.status]}</p>
                        <p className="text-sm text-slate-700">{member.branch ? shopName(member.branch, locale) : copy.all}</p>
                    </div>
                    <div className="flex flex-wrap gap-x-4">
                        {member.editUrl && <Link href={member.editUrl} className={textLink} aria-label={copy.edit + ' ' + member.name}>{copy.edit}</Link>}
                        {member.actions.map((action) => action.name === 'resume'
                            ? <Link key={action.name} href={action.url} method="post" as="button" preserveScroll className={textLink} aria-label={copy[action.name] + ' ' + member.name}>
                                {copy[action.name]}
                            </Link>
                            : <ConfirmPost key={action.name} href={action.url} preserveScroll className={textLink} label={copy[action.name] + ' ' + member.name}
                                message={member.name + '\n' + (action.name === 'suspend' ? copy.confirmSuspend : copy.confirmRevoke)}>
                                {copy[action.name]}
                            </ConfirmPost>)}
                    </div>
                </li>)}
            </ul>
            <Pagination page={members} locale={locale} />
        </ShopManagementLayout>
    );
}
