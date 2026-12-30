import { router, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { memoInks, memoKinds, memoLimits, memoPlan, memoShapes, memoSizes, serialSpot, type MemoDesign, type MemoShop, type MemoSize } from '../memo/design';
import { memoStyles, type MemoStyle } from '../memo/looks';
import { memoPdf, serialColor } from '../memo/output';
import { memoPageWords, printedWords } from '../memo/words';
import { useDraftConfirmation, type SharedProps } from '../layouts/chrome';
import { askConfirm } from '../layouts/confirm';
import FilePicker from '../layouts/FilePicker';
import { IconAction, PanelTabs } from '../layouts/page';
import { Amount, Choice, columns, fileProblem, panel, secondary, TextField, Tick, ToolPage, useLocale, useTask } from '../layouts/toolKit';
import { Button, IconLabel, Notice } from '../layouts/ui';
import { releaseCanvas } from '../pdf/reader';
import { downloadPhoto } from '../photo/exports';
import { decodeLocalImage } from '../photo/localImage';
import { drawCanvas, type Picture, type Shape } from '../press/draw';
import SamplePicker from '../press/SamplePicker';

type Book = { serial: number; leaves: number; books: number; copies: 1 | 2 };
type Draft = MemoDesign & Book;
type Saved = { id: number; name: string; design: Omit<Draft, 'shop'> & { shop: Record<keyof MemoShop, string | null> } };
type Props = { shop: { name_bn: string; name_en: string | null }; designs: Saved[]; designsUrl: string };
type Tab = 'shop' | 'table' | 'book';

const shopFields: (keyof MemoShop)[] = ['name', 'tagline', 'owner', 'address', 'phone', 'note'];
const fieldLimits: Record<keyof MemoShop, number> = { name: 120, tagline: 160, owner: 120, address: 200, phone: 60, note: 160 };
/** The server takes a logo of at most this many characters inside a design. */
const logoLimit = 300000;

/** A saved design as the form holds it: what was left empty comes back as empty text. */
function opened({ shop, style, kind, rows, rate, words, color, size, logo, serial, leaves, books, copies }: Saved['design']): Draft {
    return {
        shop: Object.fromEntries(shopFields.map((field) => [field, shop[field] ?? ''])) as MemoShop,
        // A design saved before there were looks to choose from has the classic one.
        style: style ?? 'classic', kind, rows: Number(rows), rate: Boolean(rate), words: Boolean(words), color, size, logo: logo ?? null,
        serial: Number(serial), leaves: Number(leaves), books: Number(books), copies: Number(copies) === 2 ? 2 : 1,
    };
}

async function decoded(address: string): Promise<HTMLImageElement> {
    const image = new Image();
    image.src = address;
    await image.decode();

    return image;
}

/** A logo is printed a centimetre or two wide and travels inside the saved design, so it is kept small. */
async function smallLogo(file: File): Promise<string> {
    const bitmap = await decodeLocalImage(file);
    try {
        for (let longest = 400; ; longest = Math.round(longest * 0.7)) {
            const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            const address = canvas.toDataURL('image/png');
            releaseCanvas(canvas);
            if (address.length <= logoLimit || longest < 100) return address;
        }
    } finally {
        bitmap.close();
    }
}

export default function MemoBook({ shop, designs, designsUrl }: Props) {
    const { locale, number, shared } = useLocale();
    const { status } = usePage<SharedProps>().props;
    const words = memoPageWords[locale];
    const printed = printedWords[locale];
    const [draft, setDraft] = useState<Draft>(() => ({
        shop: { name: (locale === 'en' && shop.name_en) || shop.name_bn, tagline: '', owner: '', address: '', phone: '', note: words.note },
        style: 'classic', kind: 'memo', rows: 12, rate: true, words: true, color: memoInks[0], size: 'a5', logo: null,
        serial: 1, leaves: 100, books: 5, copies: 2,
    }));
    const [baseline, setBaseline] = useState(() => JSON.stringify(draft));
    const [tab, setTab] = useState<Tab>('shop');
    const [chosen, setChosen] = useState<number | null>(null);
    const [name, setName] = useState('');
    const [logoName, setLogoName] = useState<string | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [refused, setRefused] = useState<string | null>(null);
    const task = useTask();
    const dirty = JSON.stringify(draft) !== baseline;
    useDraftConfirmation(dirty, words.leave);

    const plan = memoPlan(draft.size, draft.books, draft.leaves, draft.serial, draft.copies);
    const tooMany = plan.total > memoLimits.total;
    const serial = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { useGrouping: false, minimumIntegerDigits: 4 });
    const written = (value: number) => serial.format(value);
    const saved = designs.find((entry) => entry.id === chosen);
    const receipt = draft.kind === 'receipt';
    const canSave = name.trim() !== '' && draft.shop.name.trim() !== '';
    const change = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));

    /** The leaf as it will look, with its first number. */
    async function leaf(style: MemoStyle): Promise<Shape[]> {
        const logo: Picture | null = draft.logo ? await decoded(draft.logo).catch(() => null) : null;
        const spot = serialSpot(draft.size);

        return [
            ...memoShapes({ ...draft, style }, printed, logo, 'original'),
            { kind: 'text', x: spot.x, y: spot.y, size: spot.size, color: serialColor, bold: true, text: written(draft.serial) },
        ];
    }

    // The sample leaf is drawn a moment after the last change.
    useEffect(() => {
        let cancelled = false;
        const timer = window.setTimeout(async () => {
            const canvas = await drawCanvas(memoSizes[draft.size], await leaf(draft.style), 150);
            if (!cancelled) setPreview(canvas.toDataURL('image/png'));
            releaseCanvas(canvas);
        }, 120);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [draft, locale]);

    async function chooseLogo(file: File | undefined) {
        if (!file) return;
        await task.run(async () => {
            change({ logo: await smallLogo(file) });
            setLogoName(file.name);
        });
    }

    async function open(value: string) {
        const entry = designs.find((design) => String(design.id) === value);
        if (dirty && !(await askConfirm(words.leave, { danger: true }))) return;
        setRefused(null);
        setLogoName(null);
        setChosen(entry?.id ?? null);
        setName(entry?.name ?? '');
        const next = entry ? opened(entry.design) : draft;
        setDraft(next);
        setBaseline(JSON.stringify(next));
    }

    function save() {
        const title = name.trim();
        setRefused(null);
        setSaving(true);
        router.post(designsUrl, { name: title, design: draft }, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: (page) => {
                setBaseline(JSON.stringify(draft));
                const made = (page.props as unknown as Props).designs.find((entry) => entry.name.toLowerCase() === title.toLowerCase());
                setChosen(made?.id ?? null);
            },
            onError: (errors) => setRefused(Object.values(errors)[0] ?? shared.failed),
            onFinish: () => setSaving(false),
        });
    }

    async function remove() {
        if (!saved || !(await askConfirm(words.confirmRemove.replace(':name', saved.name), { danger: true }))) return;
        router.delete(`${designsUrl}/${saved.id}`, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                setChosen(null);
                setName('');
            },
        });
    }

    const download = () => task.run(async () => {
        const logo = draft.logo ? await decoded(draft.logo) : null;
        downloadPhoto(await memoPdf({ design: draft, words: printed, logo, plan, copies: draft.copies, number: written }), `${draft.kind}-book.pdf`);
    });

    // The numbers a saved design was last saved with, so that the next book does not repeat them.
    const lastRun = saved ? memoPlan(saved.design.size, Number(saved.design.books), Number(saved.design.leaves), Number(saved.design.serial), 1) : null;
    const next = lastRun && lastRun.last < memoLimits.serial.max ? lastRun.last + 1 : null;

    return (
        <ToolPage title={words.title} privacy={words.privacy}>
            {status && <Notice tone="success" className="mt-3">{status}</Notice>}
            {(task.problem || refused) && <Notice tone="error" className="mt-3">{task.problem ?? refused}</Notice>}

            <div className={columns}>
                <section className={panel + ' min-w-0'}>
                    {preview && <img src={preview} alt={words.sample.replace(':size', words.sizes[draft.size])} className="mx-auto w-full max-w-md border border-slate-300 shadow-sm" />}
                    <p className="text-center text-sm text-muted">{words.sample.replace(':size', words.sizes[draft.size])}</p>
                    <SamplePicker label={words.pick} ids={memoStyles} names={words.looks} value={draft.style} onChange={(style) => change({ style })}
                        size={memoSizes[draft.size]} draw={leaf}
                        drawnFrom={[draft.shop, draft.kind, draft.rows, draft.rate, draft.words, draft.color, draft.size, draft.logo, draft.serial, locale]} />
                </section>

                <div className="min-w-0 space-y-3">
                    {designs.length > 0 && (
                        <div className={panel}>
                            <div className="flex items-end gap-2">
                                <div className="min-w-0 flex-1">
                                    <Choice label={words.saved} value={String(chosen ?? '')} onChange={(value) => void open(value)}
                                        options={[['', words.fresh], ...designs.map((entry): [string, string] => [String(entry.id), entry.name])]} />
                                </div>
                                {saved && <IconAction icon="trash" label={words.remove} danger onClick={() => void remove()} />}
                            </div>
                            {lastRun && (
                                <div className="flex flex-wrap items-center gap-3">
                                    <p className="text-sm text-muted">{words.lastRun.replace(':first', written(lastRun.first)).replace(':last', written(lastRun.last))}</p>
                                    {next !== null && draft.serial !== next && (
                                        <button type="button" className={secondary} onClick={() => change({ serial: next })}>
                                            <IconLabel icon="forward">{words.carryOn.replace(':next', written(next))}</IconLabel>
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    <PanelTabs label={words.parts} current={tab} onChange={setTab}
                        tabs={[{ id: 'shop', label: words.shop, icon: 'store' }, { id: 'table', label: words.table, icon: 'list' }, { id: 'book', label: words.book, icon: 'book' }]} />

                    <section id="panel-shop" role="tabpanel" hidden={tab !== 'shop'} className={panel}>
                        {shopFields.map((field) => (
                            <TextField key={field} label={words.fields[field]} value={draft.shop[field]} maxLength={fieldLimits[field]}
                                onChange={(value) => change({ shop: { ...draft.shop, [field]: value } })} />
                        ))}
                        <div className="space-y-1">
                            <label htmlFor="memo-logo" className="block font-medium">{words.logo}</label>
                            <div className="flex flex-wrap items-center gap-3">
                                <FilePicker id="memo-logo" names={logoName ? [logoName] : null} accept="image/jpeg,image/png,image/webp"
                                    onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void chooseLogo(file); }} />
                                {draft.logo && <IconAction icon="trash" label={words.removeLogo} danger onClick={() => { change({ logo: null }); setLogoName(null); }} />}
                            </div>
                        </div>
                    </section>

                    <section id="panel-table" role="tabpanel" hidden={tab !== 'table'} className={panel}>
                        <Choice label={words.kind} value={draft.kind} onChange={(kind) => change({ kind })} options={memoKinds.map((kind) => [kind, printed.kinds[kind]])} />
                        {!receipt && (
                            <>
                                <Amount label={words.rows} value={draft.rows} onChange={(rows) => change({ rows })} min={memoLimits.rows.min} max={memoLimits.rows.max} />
                                <Tick label={words.rate} checked={draft.rate} onChange={(rate) => change({ rate })} />
                                <Tick label={words.inWords} checked={draft.words} onChange={(inWords) => change({ words: inWords })} />
                            </>
                        )}
                        <Choice label={words.colour} value={draft.color} onChange={(color) => change({ color })} options={memoInks.map((ink, index) => [ink, words.colours[index]])} />
                    </section>

                    <section id="panel-book" role="tabpanel" hidden={tab !== 'book'} className={panel}>
                        <Choice label={words.size} value={draft.size} onChange={(size: MemoSize) => change({ size })}
                            options={(Object.keys(memoSizes) as MemoSize[]).map((size) => [size, words.sizes[size]])} />
                        <div className="grid grid-cols-2 gap-3">
                            <Amount label={words.serial} value={draft.serial} onChange={(value) => change({ serial: value })} min={memoLimits.serial.min} max={memoLimits.serial.max} />
                            <Amount label={words.leaves} value={draft.leaves} onChange={(leaves) => change({ leaves })} min={memoLimits.leaves.min} max={memoLimits.leaves.max} />
                            <Amount label={words.books} value={draft.books} onChange={(books) => change({ books })} min={memoLimits.books.min} max={memoLimits.books.max} />
                        </div>
                        <Choice label={words.copies} value={draft.copies === 2 ? 'two' : 'one'} onChange={(value) => change({ copies: value === 'two' ? 2 : 1 })}
                            options={[['one', words.one], ['two', words.two]]} />
                        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1 rounded-lg bg-slate-50 p-3">
                            <dt className="text-muted">{words.range}</dt><dd>{written(plan.first)} – {written(plan.last)}</dd>
                            <dt className="text-muted">{words.paper}</dt><dd>{words.sheets.replace(':count', number(plan.sheets)).replace(':paper', words.papers[draft.size])}</dd>
                        </dl>
                        {tooMany && <Notice tone="error">{words.tooMany.replace(':limit', number(memoLimits.total))}</Notice>}
                        <Button variant="accent" className="w-full" disabled={tooMany || task.busy} onClick={() => void download()}>
                            <IconLabel icon="download">{task.busy ? shared.working : words.download}</IconLabel>
                        </Button>
                        <p className="text-sm text-muted">{words.stacking}</p>
                        <div className="space-y-3 border-t-2 border-dashed border-line pt-3">
                            <TextField label={words.designName} value={name} onChange={setName} maxLength={100} hint={canSave ? words.saveHint : words.needNames} />
                            <Button variant="secondary" className="w-full" disabled={!canSave || saving} onClick={save}>
                                <IconLabel icon="save">{words.save}</IconLabel>
                            </Button>
                        </div>
                    </section>
                </div>
            </div>
        </ToolPage>
    );
}
