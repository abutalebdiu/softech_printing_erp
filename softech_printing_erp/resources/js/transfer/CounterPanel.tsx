import { Link, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { type SharedProps } from '../layouts/AccountLayout';
import { transferCopy } from '../layouts/TransferCopy';
import { transferButton } from '../layouts/TransferLayout';
import { askConfirm } from '../layouts/confirm';
import { countText } from '../layouts/digits';
import { Button, Card, Notice, StatusBadge, IconLabel } from '../layouts/ui';
import useQrImage from '../layouts/useQrImage';

type Counter = {
    id: number; name: string; state: 'on' | 'off'; url: string | null; code: string | null; paused: boolean; renewed: number; received: number;
    filterUrl: string; renameUrl: string; replaceUrl: string; stateUrl: string; codeUrl: string; posterUrl: string;
    mode: 'file' | 'print' | 'auto'; autoMaxPages: number; modeUrl: string;
};

export type Counters = {
    canManage: boolean; ordersUrl: string | null; hasAgent: boolean; localOnly: boolean; dailyLimit: number; maxCounters: number; suggestedName: string;
    createUrl: string; list: Counter[];
};

/** Posts to one of the panel's addresses; `done` runs when the answer comes without an error. */
export type CounterAction = (url: string, data?: Record<string, string | boolean>, done?: () => void) => void;

function CounterQr({ name, url }: { name: string; url: string }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const image = useQrImage(url);

    return image && (
        <div className="grid justify-items-center gap-2">
            <img src={image} alt={`${copy.counterQr}: ${name}`} className="size-40 rounded-control border border-line bg-white [image-rendering:pixelated]" />
            <a href={image} download={`${name}.png`} className={transferButton}><IconLabel icon="download">{copy.saveQr}</IconLabel></a>
        </div>
    );
}

function NameForm({ id, initial, busy, error, save, onSave, onCancel }: {
    id: string; initial: string; busy: boolean; error?: string; save: string; onSave: (name: string) => void; onCancel: () => void;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const [name, setName] = useState(initial);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!busy) onSave(name);
    }

    return (
        <form onSubmit={submit} className="w-full space-y-2">
            <label htmlFor={id} className="block font-semibold">{copy.counterName}</label>
            <input id={id} type="text" required autoFocus maxLength={40} aria-invalid={error ? true : undefined}
                className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                value={name} onChange={(event) => setName(event.currentTarget.value)} />
            {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
            <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy}><IconLabel icon="check">{save}</IconLabel></Button>
                <Button variant="secondary" onClick={onCancel}><IconLabel icon="close">{copy.cancel}</IconLabel></Button>
            </div>
        </form>
    );
}

/** How long an order an auto counter prints without a person. */
function PageLimit({ counter, busy, error, onSave }: { counter: Counter; busy: boolean; error?: string; onSave: (pages: string) => void }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const [pages, setPages] = useState(String(counter.autoMaxPages));
    const id = `counter-limit-${counter.id}`;

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        const count = countText(pages);
        setPages(count);
        onSave(count);
    }

    return (
        <form onSubmit={submit} className="space-y-1">
            <label htmlFor={id} className="block font-semibold">{copy.autoLimit}</label>
            <div className="flex flex-wrap gap-2">
                <input id={id} type="text" inputMode="numeric" required maxLength={3} aria-invalid={error ? true : undefined}
                    className="min-h-11 w-24 rounded-control border border-field bg-white px-3 aria-invalid:border-danger"
                    value={pages} onChange={(event) => setPages(event.currentTarget.value)} />
                <Button type="submit" variant="secondary" disabled={busy}><IconLabel icon="check">{copy.autoLimitSave}</IconLabel></Button>
            </div>
            {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
            <p className="text-sm text-muted">{copy.autoDayHint}</p>
        </form>
    );
}

/** The branch's printed counter QRs on the studio page: each with its QR, today's PIN and, for an owner or manager, its switches. */
export default function CounterPanel({ counters, busy, error, limitError, onAction, onOpenName }: {
    counters: Counters; busy: boolean; error?: string; limitError?: string; onAction: CounterAction; onOpenName: () => void;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    // Which name is being written: a new counter's, or an existing one's.
    const [naming, setNaming] = useState<'new' | number | null>(null);
    // Whose page limit was sent last, so that a refusal is shown beside it.
    const [limited, setLimited] = useState<number | null>(null);
    const on = counters.list.filter((counter) => counter.state === 'on');
    const off = counters.list.filter((counter) => counter.state === 'off');
    const canAdd = counters.canManage && counters.list.length < counters.maxCounters;

    function open(which: 'new' | number) {
        onOpenName();
        setNaming(which);
    }

    const close = () => setNaming(null);

    function replace(counter: Counter) {
        void askConfirm(copy.replaceAsk, { danger: true }).then((yes) => yes && onAction(counter.replaceUrl));
    }

    function switchOff(counter: Counter) {
        void askConfirm(copy.offAsk, { danger: true }).then((yes) => yes && onAction(counter.stateUrl, { active: false }));
    }

    const rename = (counter: Counter) => (
        <NameForm id={`counter-name-${counter.id}`} initial={counter.name} busy={busy} error={error} save={copy.saveName}
            onSave={(name) => onAction(counter.renameUrl, { name }, close)} onCancel={close} />
    );

    return (
        <Card title={copy.counterTitle} actions={canAdd && counters.list.length > 0 && naming !== 'new'
            && <Button disabled={busy} onClick={() => open('new')}><IconLabel icon="plus">{copy.counterAdd}</IconLabel></Button>}>
            <div className="space-y-4">
                {counters.list.length === 0 && <>
                    <p>{copy.counterIntro}</p>
                    {!counters.canManage && <p className="text-muted">{copy.counterAskOwner}</p>}
                    {canAdd && naming !== 'new' && <Button disabled={busy} onClick={() => open('new')}><IconLabel icon="check">{copy.counterCreate}</IconLabel></Button>}
                </>}
                {naming === 'new' && <NameForm id="counter-name-new" initial={counters.suggestedName} busy={busy} error={error} save={copy.counterAdd}
                    onSave={(name) => onAction(counters.createUrl, { name }, close)} onCancel={close} />}
                {counters.localOnly && on.length > 0 && <Notice tone="error">{copy.counterLocal}</Notice>}

                {on.length > 0 && <ul className="grid items-start gap-4 lg:grid-cols-2">
                    {on.map((counter) => (
                        <li key={counter.id} className="space-y-3 rounded-card border border-line p-4" data-counter={counter.id}>
                            {naming === counter.id ? rename(counter) : (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="min-w-0 break-words text-lg font-bold"><bdi>{counter.name}</bdi></h3>
                                    <StatusBadge tone="success">{copy.active}</StatusBadge>
                                </div>
                            )}
                            {counters.ordersUrl !== null && (counters.canManage ? <div className="space-y-1">
                                <p className="font-semibold" id={`counter-mode-${counter.id}`}>{copy.modeTitle}</p>
                                <div className="flex flex-wrap" role="group" aria-labelledby={`counter-mode-${counter.id}`}>
                                    {(['file', 'print', 'auto'] as const).map((mode) => <button key={mode} type="button" aria-pressed={counter.mode === mode} disabled={busy}
                                        className="min-h-11 border-2 border-line px-3 font-semibold first:rounded-l-control last:rounded-r-control aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                                        onClick={() => counter.mode !== mode && onAction(counter.modeUrl, { mode })}><IconLabel icon={({ file: 'file', print: 'printer', auto: 'wand' } as const)[mode]}>{copy.modes[mode]}</IconLabel></button>)}
                                </div>
                                <p className="text-sm text-muted">{copy.modeHint[counter.mode]}</p>
                                {counter.mode === 'auto' && <>
                                    {!counters.hasAgent && <Notice tone="error">{copy.noAgent}</Notice>}
                                    <PageLimit counter={counter} busy={busy} error={limited === counter.id ? limitError : undefined}
                                        onSave={(pages) => {
                                            setLimited(counter.id);
                                            onAction(counter.modeUrl, { mode: 'auto', auto_max_pages: pages });
                                        }} />
                                </>}
                            </div> : counter.mode !== 'file' && <StatusBadge tone="info">{copy.modes[counter.mode]}</StatusBadge>)}
                            {counter.paused && <Notice tone="error">{copy.counterPaused}</Notice>}
                            {!counter.paused && counter.renewed > 0 && <Notice tone="neutral">{copy.counterRenewed.replace(':count', numbers.format(counter.renewed))}</Notice>}
                            {counter.received >= counters.dailyLimit && <Notice tone="neutral">{copy.counterFullStudio}</Notice>}
                            {counter.url === null && <Notice tone="error">{copy.counterLost}</Notice>}
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="space-y-2">
                                    <p className="font-semibold">{copy.todayCode}</p>
                                    <p dir="ltr" className="font-mono text-4xl font-bold tracking-widest tabular-nums" data-counter-code>{counter.code}</p>
                                    <p className="text-sm">{copy.counterToday}: {numbers.format(counter.received)} / {numbers.format(counters.dailyLimit)}</p>
                                    <Button variant="secondary" disabled={busy} onClick={() => onAction(counter.codeUrl)}><IconLabel icon="rotate">{copy.newCode}</IconLabel></Button>
                                </div>
                                {counter.url !== null && <CounterQr name={counter.name} url={counter.url} />}
                            </div>
                            <div className="flex flex-wrap gap-2 border-t-2 border-dashed border-line pt-3">
                                {counter.url !== null && <Link href={counter.posterUrl} className={transferButton}><IconLabel icon="printer">{copy.poster}</IconLabel></Link>}
                                {counters.canManage && <>
                                    <Button variant="secondary" disabled={busy} onClick={() => open(counter.id)}><IconLabel icon="pen">{copy.rename}</IconLabel></Button>
                                    <Button variant="secondary" disabled={busy} onClick={() => replace(counter)}><IconLabel icon="rotate">{copy.counterReplace}</IconLabel></Button>
                                    <Button variant="secondary" disabled={busy} onClick={() => switchOff(counter)}><IconLabel icon="pause">{copy.counterOff}</IconLabel></Button>
                                </>}
                            </div>
                        </li>
                    ))}
                </ul>}
                {on.length > 0 && <p className="text-sm text-muted">{copy.codeHint}</p>}
                {counters.ordersUrl !== null && on.some((counter) => counter.mode !== 'file') && <Link href={counters.ordersUrl} className={transferButton}><IconLabel icon="list">{copy.openOrders}</IconLabel></Link>}

                {off.length > 0 && <ul className="divide-y divide-slate-200 rounded-card border border-line">
                    {off.map((counter) => (
                        <li key={counter.id} className="flex flex-wrap items-center justify-between gap-3 p-3" data-counter={counter.id}>
                            {naming === counter.id ? rename(counter) : <>
                                <span className="flex min-w-0 flex-wrap items-center gap-2">
                                    <strong className="break-words"><bdi>{counter.name}</bdi></strong>
                                    <StatusBadge tone="warning">{copy.revoked}</StatusBadge>
                                </span>
                                {counters.canManage && <span className="flex flex-wrap gap-2">
                                    <Button disabled={busy} onClick={() => onAction(counter.stateUrl, { active: true })}><IconLabel icon="play">{copy.counterOn}</IconLabel></Button>
                                    <Button variant="secondary" disabled={busy} onClick={() => open(counter.id)}><IconLabel icon="pen">{copy.rename}</IconLabel></Button>
                                    <Button variant="secondary" disabled={busy} onClick={() => replace(counter)}><IconLabel icon="rotate">{copy.counterReplace}</IconLabel></Button>
                                </span>}
                            </>}
                        </li>
                    ))}
                </ul>}
            </div>
        </Card>
    );
}
