import { useEffect, useState } from 'react';
import { releaseCanvas } from '../pdf/reader';
import { drawCanvas, type Shape } from './draw';

type Props<Id extends string> = {
    label: string;
    ids: readonly Id[];
    /** A name for each id, in the same order. */
    names: string[];
    value: Id;
    onChange: (id: Id) => void;
    size: { width: number; height: number };
    draw: (id: Id) => Shape[] | Promise<Shape[]>;
    /** What the drawings are made from; they are drawn again when any of it changes. */
    drawnFrom: unknown[];
};

/** Small drawings of the ready-made looks; touching one chooses it. */
export default function SamplePicker<Id extends string>({ label, ids, names, value, onChange, size, draw, drawnFrom }: Props<Id>) {
    const [pictures, setPictures] = useState<Partial<Record<Id, string>>>({});
    const landscape = size.width > size.height;

    useEffect(() => {
        let cancelled = false;
        const timer = window.setTimeout(async () => {
            const made: Partial<Record<Id, string>> = {};
            for (const id of ids) {
                const canvas = await drawCanvas(size, await draw(id), 280 / size.width * 25.4);
                made[id] = canvas.toDataURL('image/jpeg', 0.85);
                releaseCanvas(canvas);
                if (cancelled) return;
            }
            setPictures(made);
        }, 200);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, drawnFrom);

    return (
        <fieldset>
            <legend className="font-medium">{label}</legend>
            <div className={'mt-1 grid gap-2 ' + (landscape ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-3 sm:grid-cols-6')}>
                {ids.map((id, index) => (
                    <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
                        className={'flex min-h-11 flex-col justify-between gap-1 rounded-lg border-2 p-1.5 ' + (value === id ? 'border-blue-700 bg-blue-50' : 'border-line bg-white hover:border-blue-700')}>
                        {pictures[id]
                            ? <img src={pictures[id]} alt="" className="w-full border border-slate-300" />
                            : <span className="block w-full bg-slate-100" style={{ aspectRatio: size.width / size.height }} />}
                        <span className={'text-sm ' + (value === id ? 'font-bold' : '')}>{names[index]}</span>
                    </button>
                ))}
            </div>
        </fieldset>
    );
}
