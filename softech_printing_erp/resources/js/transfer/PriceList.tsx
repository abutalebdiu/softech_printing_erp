import { router, usePage } from '@inertiajs/react';
import { Fragment, useState, type FormEvent } from 'react';
import type { SharedProps } from '../layouts/AccountLayout';
import { Button, fieldControl, Notice, IconLabel } from '../layouts/ui';
import { billCopy } from './billCopy';

export type Prices = { values: Record<string, string>; kinds: string[]; saveUrl: string };

/** The shop's price of one printed page for each paper, black and white or colour. A bill works without it. */
export default function PriceList({ prices }: { prices: Prices }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = billCopy[locale];
    const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(prices.kinds.map((kind) => [kind, prices.values[kind] ?? ''])));
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);
    const papers = [...new Set(prices.kinds.map((kind) => kind.split('_')[0]))];

    function submit(event: FormEvent) {
        event.preventDefault();
        setSaving(true);
        setProblem(null);
        setSaved(false);
        router.post(prices.saveUrl, { prices: values }, {
            preserveScroll: true, preserveState: true,
            onSuccess: () => setSaved(true),
            onError: (errors) => setProblem([...new Set(Object.values(errors))].join(' ')),
            onFinish: () => setSaving(false),
        });
    }

    return (
        <details className="rounded-card border border-line bg-white" data-prices>
            <summary className="flex min-h-11 cursor-pointer items-center px-4 py-2 font-bold sm:px-5"><IconLabel icon="tag">{copy.prices}</IconLabel></summary>
            <form className="space-y-3 border-t-2 border-dashed border-line p-4 sm:p-5" onSubmit={submit}>
                <p className="text-muted">{copy.pricesHint}</p>
                <div className="grid max-w-md grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
                    <span className="font-semibold">{copy.paper}</span>
                    <span className="font-semibold">{copy.black}</span>
                    <span className="font-semibold">{copy.colour}</span>
                    {papers.map((paper) => (
                        <Fragment key={paper}>
                            <span>{paper}</span>
                            {[['bw', copy.black], ['colour', copy.colour]].map(([tone, name]) => {
                                const kind = `${paper}_${tone}`;

                                return <input key={kind} type="text" inputMode="decimal" maxLength={12} aria-label={`${paper} ${name}`} name={kind}
                                    className={fieldControl + ' mt-0'} value={values[kind] ?? ''}
                                    onChange={(event) => {
                                        const value = event.currentTarget.value;
                                        setValues((all) => ({ ...all, [kind]: value }));
                                        setSaved(false);
                                    }} />;
                            })}
                        </Fragment>
                    ))}
                </div>
                {problem && <Notice tone="error">{problem}</Notice>}
                {saved && <Notice tone="success">{copy.saved}</Notice>}
                <Button type="submit" disabled={saving}><IconLabel icon="check">{copy.save}</IconLabel></Button>
            </form>
        </details>
    );
}
