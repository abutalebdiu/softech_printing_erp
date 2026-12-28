import { Link, usePage } from '@inertiajs/react';
import { type SharedProps } from '../layouts/AccountLayout';
import { transferCopy } from '../layouts/TransferCopy';
import { transferButton } from '../layouts/TransferLayout';
import { askConfirm } from '../layouts/confirm';
import { Button, Card, Notice } from '../layouts/ui';
import useQrImage from '../layouts/useQrImage';

export type Counter = {
    canManage: boolean; state: 'none' | 'on' | 'off'; url: string | null; code: string | null;
    paused: boolean; localOnly: boolean; received: number; dailyLimit: number;
    createUrl: string; replaceUrl: string; stateUrl: string; codeUrl: string; posterUrl: string;
};

function CounterQr({ url }: { url: string }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const image = useQrImage(url);

    return image && (
        <div className="grid justify-items-center gap-2">
            <img src={image} alt={copy.counterQr} className="size-48 rounded-control border border-line bg-white [image-rendering:pixelated]" />
            <a href={image} download="counter-qr.png" className={transferButton}>{copy.saveQr}</a>
        </div>
    );
}

/** The branch's printed counter QR on the studio page: the QR, today's code and, for an owner or manager, its switches. */
export default function CounterPanel({ counter, busy, onAction }: {
    counter: Counter; busy: boolean; onAction: (url: string, data?: Record<string, boolean>) => void;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');

    function replace() {
        void askConfirm(copy.replaceAsk, { danger: true }).then((yes) => yes && onAction(counter.replaceUrl));
    }

    const replaceButton = <Button variant="secondary" disabled={busy} onClick={replace}>{copy.counterReplace}</Button>;

    return (
        <Card title={copy.counterTitle}>
            {counter.state === 'none' && (
                <div className="space-y-3">
                    <p>{copy.counterIntro}</p>
                    {counter.canManage
                        ? <Button disabled={busy} onClick={() => onAction(counter.createUrl)}>{copy.counterCreate}</Button>
                        : <p className="text-muted">{copy.counterAskOwner}</p>}
                </div>
            )}
            {counter.state === 'off' && (
                <div className="space-y-3">
                    <Notice tone="neutral">{copy.counterOffNote}</Notice>
                    {counter.canManage && (
                        <div className="flex flex-wrap gap-2">
                            <Button disabled={busy} onClick={() => onAction(counter.stateUrl, { active: true })}>{copy.counterOn}</Button>
                            {replaceButton}
                        </div>
                    )}
                </div>
            )}
            {counter.state === 'on' && (
                <div className="space-y-4">
                    {counter.localOnly && <Notice tone="error">{copy.counterLocal}</Notice>}
                    {counter.paused && <Notice tone="error">{copy.counterPaused}</Notice>}
                    {counter.received >= counter.dailyLimit && <Notice tone="neutral">{copy.counterFullStudio}</Notice>}
                    {counter.url === null && <Notice tone="error">{copy.counterLost}</Notice>}
                    <div className="grid items-start gap-4 sm:grid-cols-[1fr_auto]">
                        <div className="space-y-3 text-center sm:text-start">
                            <p className="font-semibold">{copy.todayCode}</p>
                            <p dir="ltr" className="font-mono text-5xl font-bold tracking-widest tabular-nums" data-counter-code>{counter.code}</p>
                            <p className="text-sm text-muted">{copy.codeHint}</p>
                            <Button variant="secondary" disabled={busy} onClick={() => onAction(counter.codeUrl)}>{copy.newCode}</Button>
                            <p className="text-sm">{copy.counterToday}: {numbers.format(counter.received)} / {numbers.format(counter.dailyLimit)}</p>
                        </div>
                        {counter.url !== null && <CounterQr url={counter.url} />}
                    </div>
                    <div className="flex flex-wrap gap-2 border-t-2 border-dashed border-line pt-4">
                        {counter.url !== null && <Link href={counter.posterUrl} className={transferButton}>{copy.poster}</Link>}
                        {counter.canManage && <>
                            {replaceButton}
                            <Button variant="secondary" disabled={busy}
                                onClick={() => void askConfirm(copy.offAsk, { danger: true }).then((yes) => yes && onAction(counter.stateUrl, { active: false }))}>
                                {copy.counterOff}
                            </Button>
                        </>}
                    </div>
                </div>
            )}
        </Card>
    );
}
