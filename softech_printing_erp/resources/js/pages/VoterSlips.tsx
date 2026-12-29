import { usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { type SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import PageTitle from '../layouts/PageTitle';
import ToolFrame from '../layouts/ToolFrame';
import { Button, Card, fieldControl, Notice, StatusBadge, type BadgeTone } from '../layouts/ui';
import type { SlipKind } from '../voterslip/CandidatePanel';
import { emptyCandidate, readCandidate, type Candidate } from '../voterslip/candidate';
import { slipCopy, type SlipCopy } from '../voterslip/copy';
import Desk, { type Shop } from '../voterslip/Desk';
import LoadList from '../voterslip/LoadList';
import type { Voter } from '../voterslip/model';
import { send } from '../voterslip/send';
import { browserStore, destroy, isExpired, open, readMeta, VaultError, type VaultMeta, type VaultStore } from '../voterslip/vault';

type State = 'active' | 'scheduled' | 'expired' | 'revoked';
type Authorization = {
    state: State; reference: string | null; authority: string | null; election: string | null; scope: string | null;
    valid_from: string | null; valid_to: string | null; retention_days: number | null;
};
type Props = {
    shop: Shop;
    authorization: Authorization;
    allowed: boolean;
    planRunning: boolean;
    batches: { units: number; at: string }[];
    today: string;
    limits: { batch: number; rows: number };
    printedUrl: string;
    datasetUrl: string;
};
type Phase = 'checking' | 'none' | 'locked' | 'open' | 'unsupported';
type WipeReason = 'manual' | 'expired' | 'authorization_ended';

const IDLE_MS = 10 * 60 * 1000;
const dangerButton = 'inline-flex min-h-11 items-center justify-center rounded-control border-2 border-red-700 bg-white px-4 font-semibold text-red-800 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-60';
const stateTone: Record<State, BadgeTone> = { active: 'success', scheduled: 'info', expired: 'danger', revoked: 'danger' };

/** A part of the page that is read now and then: closed until asked for, so the work stays at the top. */
function Fold({ id, title, open: startOpen = false, ref, children }: { id?: string; title: string; open?: boolean; ref?: Ref<HTMLDetailsElement>; children: ReactNode }) {
    return (
        <details id={id} ref={ref} open={startOpen} className="scroll-mt-20 rounded-card border border-line bg-white">
            <summary className="min-h-12 cursor-pointer px-4 py-3 font-heading text-lg font-bold text-ink">{title}</summary>
            <div className="space-y-3 border-t-2 border-dashed border-line p-4 sm:p-5">{children}</div>
        </details>
    );
}

export default function VoterSlips({ shop, authorization, allowed, planRunning, batches, today, printedUrl, datasetUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = slipCopy[locale];
    const store = useMemo<VaultStore>(() => browserStore(shop.id), [shop.id]);
    const [phase, setPhase] = useState<Phase>('checking');
    const [meta, setMeta] = useState<VaultMeta | null>(null);
    const [voters, setVoters] = useState<Voter[] | null>(null);
    const [notice, setNotice] = useState<{ text: string; problem: boolean } | null>(null);
    const [busy, setBusy] = useState(false);
    const number = useMemo(() => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD'), [locale]);
    const day = (value: string) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' }).format(new Date(value + 'T12:00:00+06:00'));
    const noticeRef = useRef<HTMLDivElement>(null);
    const authRef = useRef<HTMLDetailsElement>(null);
    // The candidate is kept here, above the list, so locking the list does not lose what was typed and uploaded.
    const candidateKey = 'voter-slip-candidate-' + shop.id;
    const [kind, setKind] = useState<SlipKind>('plain');
    const [approved, setApproved] = useState(false);
    const [candidate, setCandidate] = useState<Candidate>(() => readCandidate(stored(candidateKey), locale));
    const [candidateSaved, setCandidateSaved] = useState(true);
    const changeCandidate = (change: Partial<Candidate>) => {
        setCandidate((current) => ({ ...current, ...change }));
        // Another name is another candidate, whose approval has not been given yet.
        if (change.name !== undefined && change.name !== candidate.name) setApproved(false);
    };

    useEffect(() => {
        try {
            window.localStorage.setItem(candidateKey, JSON.stringify(candidate));
            setCandidateSaved(true);
        } catch {
            setCandidateSaved(false);
        }
    }, [candidate, candidateKey]);

    function say(text: string, problem = false) {
        setNotice({ text, problem });
        window.setTimeout(() => noticeRef.current?.focus(), 0);
    }

    async function wipe(reason: WipeReason, found: VaultMeta): Promise<boolean> {
        setBusy(true);
        try {
            await destroy(store);
        } catch (error) {
            say(error instanceof VaultError && error.code === 'blocked' ? copy.local.blocked : copy.local.notDeleted, true);
            setBusy(false);

            return false;
        }
        setVoters(null);
        setMeta(null);
        setPhase('none');
        setBusy(false);
        setCandidate(emptyCandidate(locale));
        setApproved(false);
        setKind('plain');
        say(reason === 'expired' ? copy.local.wipedExpired : reason === 'authorization_ended' ? copy.local.wipedEnded : copy.local.wipedManual);
        void send(datasetUrl, { event: 'wiped', rows: found.rows, reason });

        return true;
    }

    useEffect(() => {
        let current = true;
        (async () => {
            try {
                const found = await readMeta(store);
                if (!current) return;
                if (found === null) return setPhase('none');
                if (isExpired(found, today)) return void (await wipe('expired', found));
                if (!allowed) return void (await wipe('authorization_ended', found));
                setMeta(found);
                setPhase('locked');
            } catch (error) {
                if (current) setPhase(error instanceof VaultError && error.code === 'unsupported' ? 'unsupported' : 'none');
            }
        })();

        return () => {
            current = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (phase !== 'open') return;
        const lock = () => {
            setVoters(null);
            setPhase('locked');
            say(copy.local.idleLocked);
        };
        let timer = window.setTimeout(lock, IDLE_MS);
        const restart = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(lock, IDLE_MS);
        };
        const events = ['pointerdown', 'keydown', 'scroll'] as const;
        events.forEach((name) => window.addEventListener(name, restart, { passive: true }));

        return () => {
            window.clearTimeout(timer);
            events.forEach((name) => window.removeEventListener(name, restart));
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phase, copy]);

    const name = locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn;
    const lapsed = !planRunning && authorization.state === 'active';
    const help = lapsed ? copy.auth.planLapsed : copy.auth.help[authorization.state];
    const badge: { tone: BadgeTone; text: string } = allowed
        ? { tone: 'success', text: copy.status.running + (authorization.valid_to ? ' · ' + copy.status.validUntil.replace(':date', day(authorization.valid_to)) : '') }
        : { tone: lapsed ? 'danger' : stateTone[authorization.state], text: lapsed ? copy.status.noPlan : copy.auth.states[authorization.state] };
    const summary = meta && number.format(meta.rows) + ' ' + copy.local.rows + ' · ' + copy.local.keepUntil + ' ' + day(meta.expiresOn) + ' ' + copy.local.until;
    const wipeButton = meta && (
        <button type="button" className={dangerButton} disabled={busy}
            onClick={() => void askConfirm(copy.local.wipeConfirm, { danger: true }).then((yes) => yes && wipe('manual', meta))}>{busy ? copy.local.wiping : copy.local.wipe}</button>
    );

    return (
        <ToolFrame title={copy.title} homeLabel={copy.workspace} width="max-w-6xl" className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                    <PageTitle>{copy.title}</PageTitle>
                    <p className="mt-1 font-medium text-blue-900 wrap-anywhere">{name}</p>
                </div>
                <a href="#voter-slip-auth" className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                    onClick={() => {
                        if (authRef.current) authRef.current.open = true;
                    }}>
                    <StatusBadge tone={badge.tone}>{badge.text}</StatusBadge>
                </a>
            </div>

            {!allowed && <Notice tone="error">{help}</Notice>}
            <div ref={noticeRef} tabIndex={-1} className="outline-none empty:hidden">{notice && <Notice tone={notice.problem ? 'error' : 'neutral'}>{notice.text}</Notice>}</div>

            {phase === 'checking' && <p className="text-muted">{copy.local.checking}</p>}
            {phase === 'unsupported' && <Notice tone="error">{copy.local.unsupported}</Notice>}

            {phase === 'none' && allowed && (
                <LoadList copy={copy} locale={locale} store={store} validTo={authorization.valid_to} retentionDays={authorization.retention_days} today={today} datasetUrl={datasetUrl}
                    onKept={(list, kept) => { setVoters(list); setMeta(kept); setPhase('open'); setNotice(null); }} />
            )}

            {phase === 'locked' && meta && (
                <Card title={copy.local.title}>
                    <div className="space-y-4">
                        <p className="font-medium text-ink">{summary}</p>
                        <Unlock copy={copy} store={store} onOpen={(list) => { setVoters(list); setPhase('open'); setNotice(null); }} />
                        <div>{wipeButton}</div>
                    </div>
                </Card>
            )}

            {phase === 'open' && meta && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-white px-4 py-3">
                    <p className="min-w-0 font-semibold text-ink">{summary}</p>
                    <div className="flex flex-wrap gap-3">
                        <Button variant="secondary" onClick={() => { setVoters(null); setPhase('locked'); }}>{copy.local.lock}</Button>
                        {wipeButton}
                    </div>
                </div>
            )}

            {phase === 'open' && voters && allowed && (
                <Desk copy={copy} locale={locale} shop={shop} voters={voters} election={authorization.election ?? ''} today={today} printedUrl={printedUrl}
                    kind={kind} onKind={setKind} candidate={candidate} onCandidate={changeCandidate} approved={approved} onApproved={setApproved} saved={candidateSaved} />
            )}

            <div className="space-y-3 border-t border-line pt-5">
                <Fold id="voter-slip-auth" ref={authRef} title={copy.auth.title} open={!allowed}>
                    <StatusBadge tone={badge.tone}>{copy.auth.states[authorization.state]}</StatusBadge>
                    <p className="text-ink">{help}</p>
                    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[14rem_1fr]">
                        <dt className="font-medium text-muted">{copy.auth.reference}</dt><dd dir="ltr" className="text-left">{authorization.reference}</dd>
                        <dt className="font-medium text-muted">{copy.auth.authority}</dt><dd>{authorization.authority}</dd>
                        <dt className="font-medium text-muted">{copy.auth.election}</dt><dd>{authorization.election}</dd>
                        <dt className="font-medium text-muted">{copy.auth.scope}</dt><dd>{authorization.scope}</dd>
                        <dt className="font-medium text-muted">{copy.auth.from}</dt><dd>{authorization.valid_from && day(authorization.valid_from)}</dd>
                        <dt className="font-medium text-muted">{copy.auth.to}</dt><dd>{authorization.valid_to && day(authorization.valid_to)}</dd>
                        <dt className="font-medium text-muted">{copy.auth.retention}</dt><dd>{number.format(authorization.retention_days ?? 0)} {copy.auth.days}</dd>
                    </dl>
                </Fold>

                <Fold title={copy.rulesTitle}>
                    <p className="max-w-3xl text-ink">{copy.lead}</p>
                    <ul className="list-disc space-y-1 ps-5 text-ink">{copy.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
                </Fold>

                <Fold title={copy.history.title}>
                    <p className="max-w-2xl text-muted">{copy.history.help}</p>
                    {batches.length === 0 ? <p className="text-ink">{copy.history.empty}</p> : (
                        <ul className="divide-y divide-line rounded-control border border-line">
                            {batches.map((batch, index) => (
                                <li key={index} className="flex flex-wrap justify-between gap-2 p-3">
                                    <span className="font-semibold text-ink">{number.format(batch.units)} {copy.history.slips}</span>
                                    <span className="text-muted">{new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(batch.at.replace(' ', 'T') + 'Z'))}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Fold>
            </div>
        </ToolFrame>
    );
}

function stored(key: string): string | null {
    try {
        return window.localStorage.getItem(key);
    } catch {
        return null;
    }
}

function Unlock({ copy, store, onOpen }: { copy: SlipCopy; store: VaultStore; onOpen: (voters: Voter[]) => void }) {
    const [passphrase, setPassphrase] = useState('');
    const [problem, setProblem] = useState<string | null>(null);
    const [working, setWorking] = useState(false);

    async function submit(event: FormEvent) {
        event.preventDefault();
        setWorking(true);
        setProblem(null);
        try {
            const list = await open(store, passphrase);
            setPassphrase('');
            onOpen(list);
        } catch (error) {
            setProblem(error instanceof VaultError && error.code === 'wrongPassphrase' ? copy.local.wrong : copy.local.damaged);
        } finally {
            setWorking(false);
        }
    }

    return (
        <form onSubmit={submit} className="max-w-md space-y-3" noValidate>
            <div>
                <label htmlFor="unlock-pass" className="block font-semibold text-ink">{copy.local.passphrase}</label>
                <input id="unlock-pass" type="password" autoComplete="off" className={fieldControl} value={passphrase} aria-invalid={problem !== null}
                    aria-describedby={problem ? 'unlock-problem' : 'unlock-hint'} onChange={(event) => setPassphrase(event.currentTarget.value)} />
                <p id="unlock-hint" className="mt-1 text-sm text-muted">{copy.local.passphraseHint}</p>
                {problem && <p id="unlock-problem" role="alert" className="mt-1 text-sm font-medium text-danger">{problem}</p>}
            </div>
            <Button type="submit" variant="accent" disabled={working || passphrase === ''}>{working ? copy.local.opening : copy.local.open}</Button>
        </form>
    );
}
