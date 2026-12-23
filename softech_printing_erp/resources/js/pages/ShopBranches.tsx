import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import ShopManagementLayout, { ManagementNav, managementCopy, shopName, type Names } from '../layouts/ShopManagementLayout';

type Branch = Names & { id: number; code: string; address: string | null; phone: string | null; status: string; editUrl: string | null; stateUrl: string | null };
type Props = {
    shop: Names;
    branches: Page<Branch>;
    createUrl: string | null;
    indexUrl: string;
    staffUrl: string | null;
    settingsUrl: string | null;
    archivedUrl: string | null;
    archived: boolean;
    remaining: number | null;
};

export default function ShopBranches({ shop, branches, createUrl, indexUrl, staffUrl, settingsUrl, archivedUrl, archived, remaining }: Props) {
    const { locale, links, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = managementCopy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');

    return (
        <ShopManagementLayout title={copy.branches} shop={shop} error={errors.branch} wide>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <ManagementNav branchUrl={indexUrl} staffUrl={staffUrl} settingsUrl={settingsUrl} current="branches" />
                {createUrl && <Link href={createUrl} className={'inline-flex items-center ' + primaryButton}>{copy.branchAdd}</Link>}
            </div>
            {remaining !== null && <p className="text-sm text-slate-700">{copy.branchSeats} · {number.format(remaining)}</p>}
            {archivedUrl && <Link href={archived ? indexUrl : archivedUrl} className={textLink}>{archived ? copy.current : copy.archived}</Link>}
            {branches.data.length === 0 && <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{copy.noBranches}</p>}
            <ul className="divide-y divide-slate-200">
                {branches.data.map((branch) => {
                    const name = shopName(branch, locale);
                    return (
                        <li key={branch.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div className="min-w-0 break-words">
                                <h2 className="font-semibold text-slate-950">{name}</h2>
                                <p className="text-sm text-slate-700">{branch.code === 'MAIN' ? copy.main : branch.status === 'active' ? copy.active : copy.branchInactive}</p>
                                {branch.address && <p className="mt-1 text-sm text-slate-700">{branch.address}</p>}
                                {branch.phone && <p className="text-sm text-slate-700">{branch.phone}</p>}
                            </div>
                            <div className="flex flex-wrap gap-4">
                                {branch.editUrl && <Link href={branch.editUrl} className={textLink} aria-label={copy.edit + ' ' + name}>{copy.edit}</Link>}
                                {branch.stateUrl && <Link href={branch.stateUrl} method="post" as="button" className={textLink}
                                    aria-label={(archived ? copy.restore : copy.archive) + ' ' + name}
                                    onBefore={() => archived || window.confirm(name + '\n' + copy.confirmArchive)}>{archived ? copy.restore : copy.archive}</Link>}
                            </div>
                        </li>
                    );
                })}
            </ul>
            <Pagination page={branches} locale={locale} />
            <Link href={links.dashboard} className={textLink + ' mt-3'}>{copy.workspace}</Link>
        </ShopManagementLayout>
    );
}
