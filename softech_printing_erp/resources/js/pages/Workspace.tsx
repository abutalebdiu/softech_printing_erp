import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { jobCopy, jobStatusTone, taka, type JobStatus } from '../layouts/jobs';
import ShopLayout from '../layouts/ShopLayout';
import { managementCopy, shopName, type Names } from '../layouts/ShopManagementLayout';
import { shopStatusCopy } from '../layouts/shopStatus';
import { shopCopy } from '../shop/copy';
import Icon from '../shop/Icon';
import { quickTasks, type MenuUrls } from '../shop/menu';
import { colorClasses, formatTime, settingsCopy, type ShopColor } from '../shop/settingsCopy';
import { EmptyState, Notice, StatusBadge } from '../layouts/ui';

type Branch = {
    id: number;
    branch_bn: string;
    branch_en: string | null;
    shop_bn: string;
    shop_en: string | null;
};

type Invitation = Names & { id: number; role: 'manager' | 'operator' | 'cashier' | 'accountant' | null; branch_bn: string | null; branch_en: string | null; acceptUrl: string; declineUrl: string };
type RecentJob = {
    id: number;
    number: string;
    customer: string | null;
    service: string | null;
    more: number;
    status: JobStatus;
    priority: 'normal' | 'urgent';
    due: string | null;
    url: string;
};
type Overview = { color: ShopColor; logoUrl: string | null; phone: string | null; hours: { state: 'open' | 'closed'; open: string | null; close: string | null } | null; cards: string[] };
type Today = { salesToday: string | null; receivedToday: string | null; due: string | null; waitingJobs: number | null };
type Props = {
    branches: Branch[];
    selectedBranch: number | null;
    supportAnswered: number | null;
    shopOverview: Overview | null;
    today: Today | null;
    recentJobs: RecentJob[];
    invitations: Invitation[];
    blockedShops: (Names & { slug: string; status: 'pending' | 'suspended' | 'archived' | 'access_stopped'; url: string | null })[];
    planNotice: { endedAt: string | null; startsAt: string | null; renewUrl: string | null } | null;
    firstServiceUrl: string | null;
};

export default function Workspace(props: Props) {
    const { branches, selectedBranch, today, recentJobs, invitations, blockedShops, planNotice, firstServiceUrl } = props;
    const { locale, links, shopMenu, status, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const urls: MenuUrls = shopMenu?.urls ?? {};
    const { newJob: newJobUrl, jobs: jobsUrl, shopSettings: shopSettingsUrl, support: supportUrl } = urls;
    const bangla = locale === 'bn';
    const copy = shopCopy[locale];
    const management = managementCopy[locale];
    const jobs = jobCopy[locale];
    const numbers = new Intl.NumberFormat(bangla ? 'bn-BD' : 'en-BD');
    const form = useForm({ branch_id: selectedBranch?.toString() ?? '' });
    const currentBranch = branches.find((branch) => branch.id === selectedBranch);
    const overview = props.shopOverview;
    const tasks = (overview ? overview.cards.flatMap((id) => quickTasks.filter((task) => task.id === id)) : quickTasks).filter((task) => urls[task.id]);
    const shopText = settingsCopy[locale];
    const day = (value: string) => new Intl.DateTimeFormat(bangla ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' }).format(new Date(value));

    function branchName(branch: Branch) {
        const shop = bangla ? branch.shop_bn : branch.shop_en ?? branch.shop_bn;
        const name = bangla ? branch.branch_bn : branch.branch_en ?? branch.branch_bn;

        return `${shop} · ${name}`;
    }

    function selectBranch(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(links.workspace);
    }

    const branchForm = (
        <form onSubmit={selectBranch} className="space-y-4">
            <label htmlFor="branch_id" className="block font-medium">{copy.chooseBranch}</label>
            <select id="branch_id" name="branch_id" required value={form.data.branch_id} onChange={(event) => form.setData('branch_id', event.target.value)} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" aria-invalid={!!form.errors.branch_id} aria-describedby={form.errors.branch_id ? 'branch-error' : undefined}>
                <option value="" disabled>{copy.selectPlaceholder}</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branchName(branch)}</option>)}
            </select>
            {form.errors.branch_id && <p id="branch-error" role="alert" className="text-sm text-red-700">{form.errors.branch_id}</p>}
            <button type="submit" disabled={form.processing || !form.data.branch_id} className={primaryButton}>{copy.selectBranch}</button>
        </form>
    );

    const tiles = today === null ? [] : [
        today.salesToday === null ? null : { id: 'sales', label: copy.salesToday, value: taka(today.salesToday, locale), href: urls.salesReport },
        today.receivedToday === null ? null : { id: 'received', label: copy.receivedToday, value: taka(today.receivedToday, locale), href: urls.salesReport },
        today.waitingJobs === null ? null : { id: 'waiting', label: copy.waitingJobs, value: numbers.format(today.waitingJobs), href: null },
        today.due === null ? null : { id: 'due', label: copy.due, value: taka(today.due, locale), href: urls.duesReport },
    ].filter((tile) => tile !== null);

    return (
        <ShopLayout title={copy.title}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {errors.invitation && <Notice tone="error" spaced>{errors.invitation}</Notice>}
            {supportUrl && (props.supportAnswered ?? 0) > 0 && (
                <Notice tone="neutral" spaced>
                    {settingsCopy[locale].supportAnswered.replace('{count}', numbers.format(props.supportAnswered ?? 0))}{' '}
                    <Link href={supportUrl} className="font-semibold text-blue-800 underline">{settingsCopy[locale].supportOpen}</Link>
                </Notice>
            )}
            {blockedShops.map((shop) => (
                <p key={shop.slug} role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-amber-950">
                    <span className="font-semibold">{shopName(shop, locale)} · {shop.status === 'access_stopped' ? copy.accessStopped : shopStatusCopy[locale][shop.status]}</span><br />
                    {shop.status === 'access_stopped' ? copy.accessStoppedHelp : shop.status === 'pending' ? copy.pendingShop : copy.blocked}
                    {shop.url && <> <Link href={shop.url} className={textLink}>{copy.seeRegistration}</Link></>}
                </p>
            ))}
            {planNotice && (
                <section className="mb-5 space-y-2 rounded-xl border border-amber-400 bg-amber-50 p-4 text-amber-950">
                    <p className="font-semibold">{planNotice.endedAt ? copy.planEnded.replace(':date', day(planNotice.endedAt)) : copy.noPlan}</p>
                    <p>{copy.planClosed}{urls.invoices && ' ' + copy.planKept}</p>
                    {planNotice.startsAt && <p>{copy.planNext.replace(':date', day(planNotice.startsAt))}</p>}
                    {!planNotice.renewUrl && <p>{copy.askOwnerToRenew}</p>}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        {planNotice.renewUrl && <Link href={planNotice.renewUrl} className={primaryButton + ' inline-flex items-center'}>{planNotice.endedAt ? copy.renewPlan : copy.choosePlan}</Link>}
                        {urls.invoices && <Link href={urls.invoices} className={textLink}>{copy.items.invoices}</Link>}
                        {urls.duesReport && <Link href={urls.duesReport} className={textLink}>{copy.items.duesReport}</Link>}
                    </div>
                </section>
            )}
            {firstServiceUrl && (
                <section className="mb-5 space-y-2 rounded-xl border border-blue-300 bg-blue-50 p-4">
                    <p>{copy.firstServiceHelp}</p>
                    <Link href={firstServiceUrl} className={primaryButton + ' inline-flex items-center'}>{copy.firstService}</Link>
                </section>
            )}
            {invitations.length > 0 && (
                <section className="mb-5 rounded-lg border border-slate-200 bg-white p-3">
                    <h2 className="font-semibold">{management.invitationTitle}</h2>
                    <ul className="divide-y divide-slate-200">
                        {invitations.map((invitation) => {
                            const name = shopName(invitation, locale);
                            const branch = invitation.branch_bn ? shopName({ name_bn: invitation.branch_bn, name_en: invitation.branch_en }, locale) : management.all;
                            return <li key={invitation.id} className="py-2">
                                <p className="break-words text-slate-800">{name} · {branch}</p>
                                <p className="text-sm text-slate-600">{management.role}: {invitation.role ? management[invitation.role] : management.unknown}</p>
                                <div className="flex flex-wrap gap-x-4">
                                    <Link href={invitation.acceptUrl} method="post" as="button" className={textLink} aria-label={management.accept + ' ' + name}>{management.accept}</Link>
                                    <Link href={invitation.declineUrl} method="post" as="button" className={textLink} aria-label={management.decline + ' ' + name}>{management.decline}</Link>
                                </div>
                            </li>;
                        })}
                    </ul>
                </section>
            )}
            {branches.length === 0 && blockedShops.length === 0 && invitations.length === 0 && (
                <EmptyState message={copy.noBranch} action={urls.newShop && <Link href={urls.newShop} className={primaryButton + ' inline-flex items-center'}>{copy.registerShop}</Link>} />
            )}
            {branches.length > 0 && !currentBranch && (
                <section className="max-w-lg rounded-xl border border-slate-200 bg-white p-5">
                    <p className="mb-4 text-slate-700">{copy.pickBranchFirst}</p>
                    {branchForm}
                </section>
            )}
            {currentBranch && (
                <div className="space-y-8">
                    {overview && (
                        <section aria-label={shopText.editShop} className={'flex flex-wrap items-center gap-3 rounded-xl border-l-8 p-4 ' + colorClasses[overview.color].band}>
                            {overview.logoUrl && <img src={overview.logoUrl} alt={shopText.logoAlt} className="size-14 rounded-lg bg-white object-contain" />}
                            <div className="min-w-0 flex-1 basis-48">
                                <p className="break-words text-lg font-bold">{branchName(currentBranch)}</p>
                                {overview.hours && (
                                    <p>
                                        <span className="font-semibold">{overview.hours.state === 'open' ? shopText.openNow : shopText.closedNow}</span>
                                        {' · '}
                                        {overview.hours.open && overview.hours.close
                                            ? shopText.todayHours.replace('{open}', formatTime(overview.hours.open, locale)).replace('{close}', formatTime(overview.hours.close, locale))
                                            : shopText.closedToday}
                                    </p>
                                )}
                                {overview.phone && <p>{shopText.call} · <a href={'tel:' + overview.phone.replace(/[^+0-9]/g, '')} className="inline-flex min-h-11 items-center font-semibold underline">{overview.phone}</a></p>}
                            </div>
                            {shopSettingsUrl && <Link href={shopSettingsUrl} className={textLink + ' basis-full sm:basis-auto'}>{shopText.editShop}</Link>}
                        </section>
                    )}
                    {tiles.length > 0 && (
                        <section aria-labelledby="today-heading">
                            <h2 id="today-heading" className="mb-3 text-lg font-semibold text-slate-900">{copy.today}</h2>
                            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                {tiles.map((tile) => (
                                    <div key={tile.id} className="rounded-xl border border-slate-200 bg-white p-4">
                                        <dt className="text-slate-700">{tile.href ? <Link href={tile.href} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-blue-700">{tile.label}</Link> : <span className="inline-flex min-h-11 items-center">{tile.label}</span>}</dt>
                                        <dd className="mt-1 text-2xl font-bold text-slate-900">{tile.value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    )}
                    {tasks.length > 0 && (
                        <section aria-labelledby="quick-heading">
                            <h2 id="quick-heading" className="mb-3 text-lg font-semibold text-slate-900">{copy.quick}</h2>
                            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
                                {tasks.map((task) => (
                                    <li key={task.id}>
                                        <Link href={urls[task.id] as string} className="flex min-h-28 h-full flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-center font-semibold text-slate-900 shadow-sm hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                                            <span className="flex size-12 items-center justify-center rounded-full bg-blue-50 text-blue-800"><Icon name={task.icon} className="size-6" /></span>
                                            {copy.items[task.id]}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                    {jobsUrl && (
                        <section aria-labelledby="recent-heading">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
                                <h2 id="recent-heading" className="text-lg font-semibold text-slate-900">{copy.recent}</h2>
                                <Link href={jobsUrl} className={textLink}>{copy.allJobs}</Link>
                            </div>
                            {recentJobs.length === 0 ? (
                                <EmptyState message={copy.recentEmpty} action={newJobUrl && <Link href={newJobUrl} className={primaryButton + ' inline-flex items-center'}>{copy.startJob}</Link>} />
                            ) : (
                                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                                    {recentJobs.map((job) => (
                                        <li key={job.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-3 sm:p-4">
                                            <div className="min-w-0">
                                                <p className="break-words font-semibold text-slate-900">{job.customer ?? copy.walkIn}<span className="font-normal text-slate-600"> · {job.number}</span></p>
                                                <p className="break-words text-slate-700">
                                                    {job.service}{job.more > 0 && ' · ' + copy.moreServices.replace('{count}', numbers.format(job.more))}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                {job.priority === 'urgent' && <span className="font-semibold text-red-800">{copy.urgent}</span>}
                                                <StatusBadge tone={jobStatusTone[job.status]}>{jobs.status[job.status]}</StatusBadge>
                                                <Link href={job.url} className={`${textLink} min-w-11 justify-center`} aria-label={copy.openJob + ' ' + job.number}>{copy.openJob}</Link>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    )}
                    {branches.length > 1 && (
                        <details className="rounded-xl border border-slate-200 bg-white p-4">
                            <summary className="min-h-11 cursor-pointer py-2 font-semibold text-blue-800">{copy.changeBranch}</summary>
                            <div className="mt-3 max-w-lg">{branchForm}</div>
                        </details>
                    )}
                </div>
            )}
        </ShopLayout>
    );
}
