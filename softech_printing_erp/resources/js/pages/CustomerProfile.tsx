import { Link, router, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import { customerCopy } from '../layouts/customerCopy';
import Pagination, { type Page } from '../layouts/Pagination';
import ShopManagementLayout, { fieldControl, fieldError, ManagementField, type Names } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';
import { LinkButton } from '../layouts/page';

type Profile = { id: number; name: string; phone: string | null; email: string | null; address: string | null;
    archived: boolean; revision: string; archiveUrl: string; restoreUrl: string; consentUrl: string; jobsUrl: string; createJobUrl: string | null };
type Decision = { id: number; decision: boolean };
type Event = Decision & { occurredAt: string };
type Props = { shop: Names; indexUrl: string; actionUrl: string; profile: Profile | null; latest: Decision | null; history: Page<Event> | null };

const secondaryButton = 'min-h-11 rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';

function values(profile: Profile | null) {
    return { name: profile?.name ?? '', phone: profile?.phone ?? '', email: profile?.email ?? '',
        address: profile?.address ?? '', revision: profile?.revision ?? '' };
}

export default function CustomerProfile(props: Props) {
    return <ProfileEditor key={props.profile ? props.profile.id + ':' + props.profile.archived : 'new'} {...props} />;
}

function ProfileEditor({ shop, indexUrl, actionUrl, profile, latest, history }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = customerCopy[locale];
    const form = useForm(values(profile));
    const [changingArchive, setChangingArchive] = useState(false);
    const leave = useDraftConfirmation(form.isDirty, copy.leave);
    const archived = profile?.archived ?? false;
    const readOnly = archived || form.processing || changingArchive;
    // Set when another profile already has the number: the address of that profile.
    const duplicate = (form.errors as Record<string, string>).duplicate;

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        store(false);
    }

    function store(sharedPhone: boolean) {
        form.transform((data) => ({ ...data, confirm_duplicate: sharedPhone }));
        form.submit(profile ? 'put' : 'post', actionUrl, {
            preserveScroll: true,
            onSuccess: (page) => {
                const saved = values(page.props.profile as Profile);
                form.setData(saved);
                form.setDefaults(saved);
            },
        });
    }

    async function archive() {
        if (!profile || (!archived && !(await askConfirm(copy.archiveAsk, { danger: true }))) || !(await leave())) return;
        router.post(archived ? profile.restoreUrl : profile.archiveUrl, {}, {
            preserveScroll: true,
            onStart: () => setChangingArchive(true),
            onFinish: () => setChangingArchive(false),
        });
    }

    return (
        <ShopManagementLayout title={profile ? copy.profile : copy.create} shop={shop} wide error={form.errors.revision} back={indexUrl} backLabel={copy.list}
            actions={profile ? <>
                {profile.createJobUrl && <LinkButton href={profile.createJobUrl} icon="plus" variant="accent">{locale === 'bn' ? 'নতুন কাজ' : 'New job'}</LinkButton>}
                <LinkButton href={profile.jobsUrl} icon="clipboard">{locale === 'bn' ? 'এই গ্রাহকের কাজ' : 'Customer jobs'}</LinkButton>
            </> : undefined}>
            {archived && <p className="my-2 rounded-lg bg-slate-100 px-3 py-2 text-slate-800">{copy.archivedProfile}</p>}
            <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <form onSubmit={save} className="form-columns min-w-0 space-y-4">
                    <ManagementField id="name" label={copy.name} error={form.errors.name}>
                        <input id="name" className={fieldControl} required maxLength={160} readOnly={readOnly} value={form.data.name}
                            onChange={(event) => form.setData('name', event.currentTarget.value)} {...fieldError('name', form.errors.name)} />
                    </ManagementField>
                    <ManagementField id="phone" label={copy.phone} error={form.errors.phone}>
                        <input id="phone" className={fieldControl} type="tel" maxLength={32} readOnly={readOnly} value={form.data.phone}
                            onChange={(event) => form.setData('phone', event.currentTarget.value)} {...fieldError('phone', form.errors.phone)} />
                    </ManagementField>
                    {duplicate && <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
                        <Link href={duplicate} className={textLink}><IconLabel icon="eye">{copy.viewProfile}</IconLabel></Link>
                        <button type="button" className={secondaryButton} disabled={form.processing} onClick={() => store(true)}><IconLabel icon="check">{copy.saveAnyway}</IconLabel></button>
                    </div>}
                    <ManagementField id="email" label={copy.email} error={form.errors.email}>
                        <input id="email" className={fieldControl} type="email" maxLength={191} readOnly={readOnly} value={form.data.email}
                            onChange={(event) => form.setData('email', event.currentTarget.value)} {...fieldError('email', form.errors.email)} />
                    </ManagementField>
                    <ManagementField id="address" label={copy.address} error={form.errors.address}>
                        <textarea id="address" className={fieldControl + ' py-2'} rows={3} maxLength={500} readOnly={readOnly}
                            value={form.data.address} onChange={(event) => form.setData('address', event.currentTarget.value)}
                            {...fieldError('address', form.errors.address)} />
                    </ManagementField>
                    <div className="flex flex-wrap gap-2">
                        {!archived && <button className={primaryButton} type="submit" disabled={form.processing || changingArchive}><IconLabel icon="check">
                            {form.processing ? copy.saving : copy.save}
                        </IconLabel></button>}
                        {profile && <button className={secondaryButton} type="button" disabled={form.processing || changingArchive} onClick={archive}><IconLabel icon={archived ? 'restore' : 'archive'}>
                            {archived ? copy.restore : copy.archive}
                        </IconLabel></button>}
                    </div>
                </form>
                {profile && history && <ConsentPanel profile={profile} latest={latest} history={history} />}
            </div>
        </ShopManagementLayout>
    );
}

function ConsentPanel({ profile, latest, history }: { profile: Profile; latest: Decision | null; history: Page<Event> }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = customerCopy[locale];
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const date = new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });

    function record(decision: boolean) {
        setError(null);
        router.post(profile.consentUrl, { decision, previous: latest?.id ?? 0 }, {
            preserveScroll: true,
            onStart: () => setPending(true),
            onError: (errors) => setError(errors.decision ?? copy.recordError),
            onFinish: () => setPending(false),
        });
    }

    return (
        <section className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-lg font-semibold text-slate-950">{copy.consent}</h2>
            <p className="text-slate-700">{copy.consentNotice}</p>
            <p className="font-semibold">{latest ? copy[latest.decision ? 'agreed' : 'declined'] : copy.noConsent}</p>
            <div className="flex flex-wrap gap-2">
                {!profile.archived && <button type="button" className={secondaryButton} disabled={pending || latest?.decision === true}
                    onClick={() => record(true)}><IconLabel icon="check">{copy.grant}</IconLabel></button>}
                <button type="button" className={secondaryButton} disabled={pending || latest?.decision === false} onClick={() => record(false)}><IconLabel icon="ban">{copy.withdraw}</IconLabel></button>
            </div>
            {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
            {history.data.length > 0 && <div>
                <h3 className="font-semibold">{copy.consentHistory}</h3>
                <ul className="divide-y divide-slate-200">
                    {history.data.map((event) => <li key={event.id} className="py-2 text-sm">
                        {copy[event.decision ? 'agreed' : 'declined']} · <time dateTime={event.occurredAt}>{date.format(new Date(event.occurredAt))}</time>
                    </li>)}
                </ul>
                <Pagination page={history} locale={locale} />
            </div>}
        </section>
    );
}
