import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { jobCopy, jobStatusTone, StageTrack, taka, type JobStatus } from '../layouts/jobs';
import { PageHeader } from '../layouts/PageTitle';
import ShopLayout from '../layouts/ShopLayout';
import { managementCopy, shopName, type Names } from '../layouts/ShopManagementLayout';
import { shopStatusCopy } from '../layouts/shopStatus';
import VoterSlipCard, { type VoterSlip } from '../layouts/VoterSlipCard';
import { shopCopy } from '../shop/copy';
import Icon, { type IconName } from '../shop/Icon';
import { quickTasks, type MenuUrls } from '../shop/menu';
import { colorClasses, formatTime, settingsCopy, type ShopColor } from '../shop/settingsCopy';
import { Button, buttonClass, EmptyState, Field, Notice, Select, StatusBadge, IconLabel } from '../layouts/ui';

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
    pageWaiting: boolean;
    supportAnswered: number | null;
    shopOverview: Overview | null;
    today: Today | null;
    recentJobs: RecentJob[];
    invitations: Invitation[];
    blockedShops: (Names & { slug: string; status: 'pending' | 'suspended' | 'archived' | 'access_stopped'; url: string | null })[];
    planNotice: { endedAt: string | null; startsAt: string | null; renewUrl: string | null } | null;
    firstServiceUrl: string | null;
    voterSlip: VoterSlip | null;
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
            <Field id="branch_id" label={copy.chooseBranch} error={form.errors.branch_id}>
                <Select id="branch_id" name="branch_id" required value={form.data.branch_id} onChange={(event) => form.setData('branch_id', event.target.value)}
                    aria-invalid={!!form.errors.branch_id} aria-describedby={form.errors.branch_id ? 'branch_id-error' : undefined}>
                    <option value="" disabled>{copy.selectPlaceholder}</option>
                    {branches.map((branch) => <option key={branch.id} value={branch.id}>{branchName(branch)}</option>)}
                </Select>
            </Field>
            <Button type="submit" disabled={form.processing || !form.data.branch_id}><IconLabel icon="check">{copy.selectBranch}</IconLabel></Button>
        </form>
    );

    // In the order a shopkeeper asks: what was sold, what came in, what is still owed, what is waiting.
    const tiles: { id: string; icon: IconName; label: string; value: string; href: string | null | undefined }[] = today === null ? [] : [
        today.salesToday === null ? null : { id: 'sales', icon: 'chart' as const, label: copy.salesToday, value: taka(today.salesToday, locale), href: urls.salesReport },
        today.receivedToday === null ? null : { id: 'received', icon: 'wallet' as const, label: copy.receivedToday, value: taka(today.receivedToday, locale), href: urls.salesReport },
        today.due === null ? null : { id: 'due', icon: 'clock' as const, label: copy.due, value: taka(today.due, locale), href: urls.duesReport },
        today.waitingJobs === null ? null : { id: 'waiting', icon: 'clipboard' as const, label: copy.waitingJobs, value: numbers.format(today.waitingJobs), href: null },
    ].filter((tile) => tile !== null);
    const date = new Intl.DateTimeFormat(bangla ? 'bn-BD' : 'en-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' }).format(new Date());

    return (
        <ShopLayout title={copy.title} showTitle={false}>
            <div className="mb-5">
                <PageHeader title={copy.title} subtitle={currentBranch ? date : undefined}
                    actions={currentBranch && newJobUrl
                        ? <Link href={newJobUrl} className={buttonClass('accent') + ' inline-flex items-center gap-2 text-lg'}><Icon name="plus" />{jobs.newJob}</Link>
                        : undefined} />
            </div>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {errors.invitation && <Notice tone="error" spaced>{errors.invitation}</Notice>}
            {supportUrl && (props.supportAnswered ?? 0) > 0 && (
                <Notice tone="neutral" spaced>
                    {settingsCopy[locale].supportAnswered.replace('{count}', numbers.format(props.supportAnswered ?? 0))}{' '}
                    <Link href={supportUrl} className="font-semibold text-blue-800 underline"><IconLabel icon="help">{settingsCopy[locale].supportOpen}</IconLabel></Link>
                </Notice>
            )}
            {blockedShops.map((shop) => (
                <p key={shop.slug} role="alert" className="mb-4 rounded-card border-2 border-warning bg-warning-tint p-4 text-warning">
                    <span className="font-bold">{shopName(shop, locale)} · {shop.status === 'access_stopped' ? copy.accessStopped : shopStatusCopy[locale][shop.status]}</span><br />
                    {shop.status === 'access_stopped' ? copy.accessStoppedHelp : shop.status === 'pending' ? copy.pendingShop : copy.blocked}
                    {shop.url && <> <Link href={shop.url} className={textLink}><IconLabel icon="eye">{copy.seeRegistration}</IconLabel></Link></>}
                </p>
            ))}
            {planNotice && (
                <section className="mb-5 space-y-2 rounded-card border-2 border-warning bg-warning-tint p-4">
                    <p className="font-bold text-warning">{planNotice.endedAt ? copy.planEnded.replace(':date', day(planNotice.endedAt)) : copy.noPlan}</p>
                    <p>{copy.planClosed}{urls.invoices && ' ' + copy.planKept}</p>
                    {planNotice.startsAt && <p>{copy.planNext.replace(':date', day(planNotice.startsAt))}</p>}
                    {!planNotice.renewUrl && <p>{copy.askOwnerToRenew}</p>}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        {planNotice.renewUrl && <Link href={planNotice.renewUrl} className={buttonClass('accent') + ' inline-flex items-center'}><IconLabel icon="wallet">{planNotice.endedAt ? copy.renewPlan : copy.choosePlan}</IconLabel></Link>}
                        {urls.invoices && <Link href={urls.invoices} className={textLink}><IconLabel icon="receipt">{copy.items.invoices}</IconLabel></Link>}
                        {urls.duesReport && <Link href={urls.duesReport} className={textLink}><IconLabel icon="chart">{copy.items.duesReport}</IconLabel></Link>}
                    </div>
                </section>
            )}
            {firstServiceUrl && (
                <section className="mb-5 space-y-2 rounded-card border border-blue-300 bg-blue-50 p-4">
                    <p>{copy.firstServiceHelp}</p>
                    <Link href={firstServiceUrl} className={buttonClass('primary') + ' inline-flex items-center'}><IconLabel icon="plus">{copy.firstService}</IconLabel></Link>
                </section>
            )}
            {invitations.length > 0 && (
                <section className="mb-5 rounded-card border border-line bg-white p-4">
                    <h2 className="text-xl font-bold">{management.invitationTitle}</h2>
                    <ul className="divide-y divide-line">
                        {invitations.map((invitation) => {
                            const name = shopName(invitation, locale);
                            const branch = invitation.branch_bn ? shopName({ name_bn: invitation.branch_bn, name_en: invitation.branch_en }, locale) : management.all;
                            return <li key={invitation.id} className="py-2">
                                <p className="break-words">{name} · {branch}</p>
                                <p className="text-sm text-muted">{management.role}: {invitation.role ? management[invitation.role] : management.unknown}</p>
                                <div className="flex flex-wrap gap-x-4">
                                    <Link href={invitation.acceptUrl} method="post" as="button" className={textLink} aria-label={management.accept + ' ' + name}><IconLabel icon="check">{management.accept}</IconLabel></Link>
                                    <Link href={invitation.declineUrl} method="post" as="button" className={textLink} aria-label={management.decline + ' ' + name}><IconLabel icon="close">{management.decline}</IconLabel></Link>
                                </div>
                            </li>;
                        })}
                    </ul>
                </section>
            )}
            {branches.length === 0 && blockedShops.length === 0 && invitations.length === 0 && (
                <EmptyState message={copy.noBranch} action={urls.newShop && <Link href={urls.newShop} className={buttonClass('accent') + ' inline-flex items-center'}><IconLabel icon="plus">{copy.registerShop}</IconLabel></Link>} />
            )}
            {branches.length > 0 && !currentBranch && (
                <section className="max-w-lg rounded-card border border-line bg-white p-5">
                    {props.pageWaiting && <Notice tone="neutral" spaced>{copy.pickToOpen}</Notice>}
                    <p className="mb-4 text-muted">{copy.pickBranchFirst}</p>
                    {branchForm}
                </section>
            )}
            {currentBranch && (
                <div className="space-y-7">
                    {overview && (
                        <section aria-label={shopText.editShop} className={'flex flex-wrap items-center gap-3 rounded-card border-l-8 p-4 ' + colorClasses[overview.color].band}>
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
                                {overview.phone && <p>{shopText.call} · <a href={'tel:' + overview.phone.replace(/[^+0-9]/g, '')} className="inline-flex min-h-11 items-center font-semibold underline"><IconLabel icon="phone">{overview.phone}</IconLabel></a></p>}
                            </div>
                            {shopSettingsUrl && <Link href={shopSettingsUrl} className={textLink + ' basis-full sm:basis-auto'}><IconLabel icon="pen">{shopText.editShop}</IconLabel></Link>}
                        </section>
                    )}
                    {tiles.length > 0 && (
                        <section aria-labelledby="today-heading">
                            <h2 id="today-heading" className="sr-only">{copy.today}</h2>
                            {/* The day's figures on one slip, torn into parts by its perforations. */}
                            <dl className="flex flex-wrap overflow-hidden rounded-card border border-line bg-white shadow-lift">
                                {tiles.map((tile) => (
                                    <div key={tile.id} className={'relative basis-full border-line p-4 not-first:border-t-2 not-first:border-dashed sm:basis-1/2 sm:nth-[2]:border-t-0 sm:even:border-l-2 sm:even:border-dashed xl:basis-0 xl:not-first:border-t-0 xl:not-first:border-l-2 '
                                        + (tile.id === 'sales' ? 'bg-blue-700 text-white sm:grow xl:grow-[1.4]' : 'sm:grow xl:grow')}>
                                        <dt className={'flex items-center gap-2 text-sm font-semibold ' + (tile.id === 'sales' ? 'text-blue-100' : tile.id === 'due' ? 'text-warning' : 'text-muted')}>
                                            <Icon name={tile.icon} className="size-5 shrink-0" />
                                            {tile.href
                                                ? <Link href={tile.href} className={'underline-offset-4 after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:-outline-offset-4 '
                                                    + (tile.id === 'sales' ? 'focus-visible:after:outline-accent' : 'focus-visible:after:outline-blue-700')}>{tile.label}</Link>
                                                : tile.label}
                                        </dt>
                                        <dd className={'wrap-anywhere mt-2 font-bold tabular-nums ' + (tile.id === 'sales' ? 'text-4xl' : tile.id === 'due' ? 'text-3xl text-warning' : 'text-3xl')}>{tile.value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    )}
                    {tasks.length > 0 && (
                        <section aria-labelledby="quick-heading">
                            <h2 id="quick-heading" className="mb-3 text-xl font-bold">{copy.quick}</h2>
                            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                                {tasks.map((task) => (
                                    <li key={task.id}>
                                        <Link href={urls[task.id] as string} className="flex h-full min-h-28 flex-col items-center justify-center gap-2 rounded-card border border-line bg-white p-3 text-center font-bold hover:border-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                                            <span className="grid size-12 place-items-center rounded-lg bg-blue-50 text-blue-700"><Icon name={task.icon} className="size-6" /></span>
                                            {copy.items[task.id]}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                    {props.voterSlip && <VoterSlipCard card={props.voterSlip} locale={locale} />}
                    {jobsUrl && (
                        <section aria-labelledby="recent-heading">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
                                <h2 id="recent-heading" className="text-xl font-bold">{copy.recent}</h2>
                                <Link href={jobsUrl} className={textLink}><IconLabel icon="list">{copy.allJobs}</IconLabel></Link>
                            </div>
                            {recentJobs.length === 0 ? (
                                <EmptyState message={copy.recentEmpty} action={newJobUrl && <Link href={newJobUrl} className={buttonClass('primary') + ' inline-flex items-center'}><IconLabel icon="plus">{copy.startJob}</IconLabel></Link>} />
                            ) : (
                                <ul className="space-y-2">
                                    {recentJobs.map((job) => (
                                        <li key={job.id} className="flex flex-col rounded-card border border-line bg-white sm:flex-row">
                                            <div className="flex items-center justify-between gap-2 border-b-2 border-dashed border-line px-4 py-3 sm:w-48 sm:shrink-0 sm:flex-col sm:items-start sm:justify-center sm:border-r-2 sm:border-b-0">
                                                <p className="text-lg font-bold tabular-nums"><bdi>{job.number}</bdi></p>
                                                <StatusBadge tone={jobStatusTone[job.status]}>{jobs.status[job.status]}</StatusBadge>
                                            </div>
                                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3">
                                                <div className="min-w-0 flex-1 basis-40">
                                                    <p className="break-words font-bold">{job.customer ?? copy.walkIn}</p>
                                                    <p className="break-words text-muted">
                                                        {job.service}{job.more > 0 && ' · ' + copy.moreServices.replace('{count}', numbers.format(job.more))}
                                                    </p>
                                                    {job.priority === 'urgent' && <p className="font-bold text-danger">{copy.urgent}</p>}
                                                </div>
                                                <StageTrack status={job.status} locale={locale} className="w-full md:w-60" />
                                                <Link href={job.url} className={buttonClass('secondary') + ' inline-flex min-w-20 items-center justify-center'} aria-label={copy.openJob + ' ' + job.number}><IconLabel icon="eye">{copy.openJob}</IconLabel></Link>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    )}
                    {branches.length > 1 && (
                        <details className="rounded-card border border-line bg-white p-4">
                            <summary className="min-h-11 cursor-pointer py-2 font-semibold text-blue-800"><IconLabel icon="store">{copy.changeBranch}</IconLabel></summary>
                            <div className="mt-3 max-w-lg">{branchForm}</div>
                        </details>
                    )}
                </div>
            )}
        </ShopLayout>
    );
}
