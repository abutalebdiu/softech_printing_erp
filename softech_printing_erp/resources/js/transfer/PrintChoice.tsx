import { usePage } from '@inertiajs/react';
import { useState } from 'react';
import type { SharedProps } from '../layouts/AccountLayout';
import Icon from '../shop/Icon';
import { Button, IconLabel } from '../layouts/ui';
import { MAX_COPIES, typedCopies } from './printPlan';

/** One of a few choices shown side by side, the chosen one filled. */
export const segment = 'min-h-11 border-2 border-line px-3 font-semibold first:rounded-l-control last:rounded-r-control aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

/** Black and white or colour. Used by the customer before sending and by staff before printing. */
export function ColourChoice({ colour, onChange, labels }: {
    colour: boolean; onChange: (colour: boolean) => void; labels: { colourGroup: string; black: string; colour: string };
}) {
    return (
        <div className="inline-flex" role="group" aria-label={labels.colourGroup}>
            <button type="button" className={segment} aria-pressed={!colour} onClick={() => onChange(false)}><IconLabel icon="contrast">{labels.black}</IconLabel></button>
            <button type="button" className={segment} aria-pressed={colour} onClick={() => onChange(true)}><IconLabel icon="drop">{labels.colour}</IconLabel></button>
        </div>
    );
}

/** How many copies: a step at a time, or typed, in Bangla or English digits, when there are many. */
export function Copies({ value, onChange, labels }: {
    value: number; onChange: (copies: number) => void; labels: { copies: string; fewer: string; more: string };
}) {
    const { locale } = usePage<SharedProps>().props;
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    // What is in the box while it is being typed in, which may be empty for a moment.
    const [typed, setTyped] = useState<string | null>(null);

    return (
        <div className="inline-flex items-center gap-2" role="group" aria-label={labels.copies}>
            <span className="font-semibold">{labels.copies}</span>
            <Button variant="secondary" className="min-w-11" aria-label={labels.fewer} disabled={value <= 1} onClick={() => onChange(value - 1)}><Icon name="minus" /></Button>
            <input type="text" inputMode="numeric" autoComplete="off" aria-label={labels.copies} data-copies
                className="min-h-11 w-14 rounded-control border border-field bg-white text-center text-xl font-bold tabular-nums"
                value={typed === null ? numbers.format(value) : typed === '' ? '' : numbers.format(Number(typed))}
                onFocus={(event) => event.currentTarget.select()}
                // A click would otherwise drop the selection, and the typed digit would join the old number.
                onMouseUp={(event) => event.preventDefault()}
                onChange={(event) => {
                    const digits = typedCopies(event.currentTarget.value);
                    setTyped(digits);
                    if (Number(digits) >= 1) onChange(Number(digits));
                }}
                onBlur={() => setTyped(null)}
                onKeyDown={(event) => {
                    // Enter here must not send the form around it.
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        event.currentTarget.blur();
                    }
                }} />
            <Button variant="secondary" className="min-w-11" aria-label={labels.more} disabled={value >= MAX_COPIES} onClick={() => onChange(value + 1)}><Icon name="plus" /></Button>
        </div>
    );
}
