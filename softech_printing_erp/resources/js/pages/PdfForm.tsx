import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useDraftConfirmation } from '../layouts/chrome';
import FilePicker from '../layouts/FilePicker';
import { PanelTabs } from '../layouts/page';
import { columns, control, emptyNote, Field, panel, secondary, Swatches, Tick, ToolPage, useLocale, useTask } from '../layouts/toolKit';
import { Button, IconLabel, Notice } from '../layouts/ui';
import { openPdf, PdfInputError, pdfLimits } from '../pdf/pages';
import { createReader, releaseCanvas, type PdfReader } from '../pdf/reader';
import { downloadPhoto } from '../photo/exports';
import { freeSpot, itemColors, moved, newItem, sizeLimits, type Item, type ItemKind } from '../pdfform/items';
import { filledPdf } from '../pdfform/output';
import { itemPicture, loadInk, type ItemPicture, type Uploaded } from '../pdfform/pictures';
import type { IconName } from '../shop/Icon';

type PageView = { url: string; width: number; height: number };
type Loaded = { file: File; pages: number };

const bn = {
    title: 'PDF ফর্ম পূরণ', privacy: 'PDF আর স্বাক্ষর আপনার কম্পিউটারেই থাকে, সার্ভারে যায় না।', choose: 'PDF ফর্ম বাছুন', remove: 'ফাইল সরান',
    empty: 'গ্রাহকের দেওয়া PDF ফর্ম বাছুন। তারপর যেখানে লিখতে হবে সেখানে লেখা বসান।', previous: 'আগের পাতা', next: 'পরের পাতা', drawing: 'পাতা আঁকা হচ্ছে…',
    move: 'লেখা ধরে টেনে জায়গায় বসান, বা বেছে নিয়ে কিবোর্ডের তীর চাপুন।', drag: 'সরাতে টানুন: :what', work: 'কাজ', add: 'যোগ করুন', edit: 'বাছাই করা', save: 'নামান',
    kinds: { text: 'লেখা', check: 'টিক চিহ্ন', date: 'তারিখ', sign: 'স্বাক্ষর', image: 'ছবি বা সিল' }, typeHere: 'এখানে লিখুন', yourName: 'নাম',
    ink: 'স্বাক্ষর বা সিলের ছবি দিন', inkHint: 'স্বাক্ষরের ছবি দিলে সাদা অংশ নিজে থেকে স্বচ্ছ হবে।', pick: 'পাতার কোনো লেখায় চাপ দিন।',
    writing: 'লেখা', fontSize: 'অক্ষরের মাপ: :size', width: 'চওড়া: পাতার :size%', bold: 'মোটা অক্ষর', colour: 'রং', colours: ['কালো-নীল', 'নীল', 'কালো', 'লাল'], delete: 'এটি মুছুন',
    name: 'ফাইলের নাম', flatten: 'লেখা পাতার সঙ্গে স্থির করুন (পরে বদলানো যাবে না)', flattenOff: 'টিক না দিলে লেখাগুলো PDF পড়ার প্রোগ্রামে সরানো বা মোছা যাবে।',
    count: 'মোট :count টি লেখা ও চিহ্ন বসানো হয়েছে।', download: 'পূরণ করা PDF নামান', leave: 'ফর্মে বসানো লেখাগুলো হারিয়ে যাবে। চলে যাবেন?',
};

const en: typeof bn = {
    title: 'Fill a PDF form', privacy: 'The PDF and the signature stay on your computer and are not sent to the server.', choose: 'Choose the PDF form', remove: 'Remove the file',
    empty: 'Choose the customer\'s PDF form, then put writing where it is needed.', previous: 'Previous page', next: 'Next page', drawing: 'Drawing the page…',
    move: 'Drag writing into place, or select it and use the arrow keys.', drag: 'Drag to move: :what', work: 'Task', add: 'Add', edit: 'Selected', save: 'Download',
    kinds: { text: 'Writing', check: 'Tick', date: 'Date', sign: 'Signature', image: 'Picture or seal' }, typeHere: 'Type here', yourName: 'Name',
    ink: 'Add a picture of a signature or seal', inkHint: 'The white paper around a photographed signature turns see-through.', pick: 'Press any writing on the page.',
    writing: 'Writing', fontSize: 'Letter size: :size', width: 'Width: :size% of the page', bold: 'Bold', colour: 'Colour', colours: ['Blue-black', 'Blue', 'Black', 'Red'], delete: 'Delete this',
    name: 'File name', flatten: 'Fix the writing to the page (cannot be changed later)', flattenOff: 'Unticked, the writing can be moved or deleted in a PDF reader.',
    count: ':count pieces of writing and marks have been placed.', download: 'Download the filled PDF', leave: 'The writing on the form will be lost. Leave the page?',
};

const kindIcons: Record<Exclude<ItemKind, 'image'>, IconName> = { text: 'pen', check: 'check', date: 'calendar', sign: 'wand' };
const pictureKey = (item: Item, width: number) => [item.kind, item.text, item.size, item.bold, item.color, item.picture, width].join('|');

export default function PdfForm() {
    const { locale, number, shared } = useLocale();
    const words = locale === 'bn' ? bn : en;
    const [loaded, setLoaded] = useState<Loaded | null>(null);
    const [views, setViews] = useState<Record<number, PageView>>({});
    const [page, setPage] = useState(0);
    const [items, setItems] = useState<Item[]>([]);
    const [selected, setSelected] = useState<number | null>(null);
    const [tab, setTab] = useState<'add' | 'edit' | 'save'>('add');
    const [flatten, setFlatten] = useState(true);
    const [name, setName] = useState('');
    const [pictures, setPictures] = useState<Map<number, ItemPicture>>(new Map());
    const reader = useRef<PdfReader | null>(null);
    const uploads = useRef<Uploaded[]>([]);
    const cache = useRef(new Map<string, ItemPicture>());
    const nextId = useRef(1);
    const grab = useRef<{ id: number; x: number; y: number } | null>(null);
    const paper = useRef<HTMLDivElement>(null);
    const task = useTask();
    useDraftConfirmation(items.length > 0, words.leave);

    useEffect(() => () => { void reader.current?.close(); }, []);

    const view = views[page];
    const item = items.find((entry) => entry.id === selected) ?? null;

    // The page on screen is drawn when it is first looked at.
    useEffect(() => {
        if (!loaded || views[page] || !reader.current) return;
        let cancelled = false;
        void reader.current.draw(loaded.file, page, 0, 110).then((drawn) => {
            // Read now: a state update runs later, when the canvas has already been let go.
            const made = { url: drawn.canvas.toDataURL('image/jpeg', 0.9), width: drawn.width, height: drawn.height };
            releaseCanvas(drawn.canvas);
            if (!cancelled) setViews((all) => ({ ...all, [page]: made }));
        }).catch(() => { if (!cancelled) task.setProblem(shared.invalidPdf); });

        return () => { cancelled = true; };
    }, [loaded, page, views]);

    /** The picture of each item, drawn again only when what it shows changes. */
    async function drawn(list: Item[], widths: (index: number) => number | undefined): Promise<Map<number, ItemPicture>> {
        const made = new Map<number, ItemPicture>();
        for (const entry of list) {
            const width = widths(entry.page);
            if (!width) continue;
            const key = pictureKey(entry, width);
            const picture = cache.current.get(key) ?? await itemPicture(entry, width, uploads.current);
            if (picture) {
                cache.current.set(key, picture);
                made.set(entry.id, picture);
            }
        }

        return made;
    }

    useEffect(() => {
        let cancelled = false;
        void drawn(items, (index) => views[index]?.width).then((made) => { if (!cancelled) setPictures(made); });

        return () => { cancelled = true; };
    }, [items, views]);

    async function open(file: File | undefined) {
        if (!file) return;
        await task.run(async () => {
            const source = await openPdf(file);
            const pages = source.getPageCount();
            if (!pages) throw new PdfInputError('invalidPdf');
            if (pages > pdfLimits.pages) throw new PdfInputError('pageLimit');
            await reader.current?.close();
            reader.current = await createReader();
            cache.current.clear();
            setViews({});
            setItems([]);
            setSelected(null);
            setPage(0);
            setTab('add');
            setName(file.name.replace(/\.pdf$/i, '') + '-filled');
            setLoaded({ file, pages });
        });
    }

    function close() {
        void reader.current?.close();
        reader.current = null;
        setLoaded(null);
        setViews({});
        setItems([]);
        setSelected(null);
    }

    function insert(kind: ItemKind, picture?: number) {
        const today = new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
        const text = kind === 'text' ? words.typeHere : kind === 'date' ? today : kind === 'sign' ? words.yourName : words.kinds[kind];
        const made = freeSpot(items, newItem(nextId.current++, kind, page, text, picture));
        setItems((all) => [...all, made]);
        setSelected(made.id);
        setTab('edit');
    }

    async function addInk(file: File | undefined) {
        if (!file) return;
        await task.run(async () => {
            uploads.current.push(await loadInk(file));
            insert('image', uploads.current.length - 1);
        });
    }

    const change = (id: number, patch: Partial<Item>) => setItems((all) => all.map((entry) => entry.id === id ? { ...entry, ...patch } : entry));
    const move = (id: number, x: number, y: number) => setItems((all) => all.map((entry) => entry.id === id ? moved(entry, x, y) : entry));

    function turnTo(next: number) {
        setPage(next);
        setSelected(null);
    }

    function remove(id: number) {
        setItems((all) => all.filter((entry) => entry.id !== id));
        setSelected(null);
    }

    function share(event: PointerEvent) {
        const area = paper.current!.getBoundingClientRect();

        return { x: (event.clientX - area.left) / area.width, y: (event.clientY - area.top) / area.height };
    }

    function press(event: PointerEvent<HTMLButtonElement>, entry: Item) {
        const at = share(event);
        grab.current = { id: entry.id, x: at.x - entry.x, y: at.y - entry.y };
        event.currentTarget.setPointerCapture(event.pointerId);
        setSelected(entry.id);
        setTab('edit');
    }

    function drag(event: PointerEvent) {
        if (!grab.current) return;
        const at = share(event);
        move(grab.current.id, at.x - grab.current.x, at.y - grab.current.y);
    }

    function keys(event: KeyboardEvent, entry: Item) {
        if (event.key === 'Delete') {
            remove(entry.id);
            return;
        }
        const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!way) return;
        event.preventDefault();
        const step = event.shiftKey ? 0.02 : 0.004;
        move(entry.id, entry.x + way[0] * step, entry.y + way[1] * step);
    }

    const download = () => task.run(async () => {
        const widths: Record<number, number> = {};
        for (const index of new Set(items.map((entry) => entry.page))) {
            const drawnPage = views[index] ?? await reader.current!.draw(loaded!.file, index, 0, 20);
            widths[index] = drawnPage.width;
        }
        const blob = await filledPdf(loaded!.file, items, await drawn(items, (index) => widths[index]), flatten);
        downloadPhoto(blob, (name.trim().replace(/\.pdf$/i, '') || 'form') + '.pdf');
    });

    return (
        <ToolPage title={words.title} privacy={words.privacy} chosen={loaded !== null}>
            <div className={columns}>
                <section className={panel + ' min-w-0'}>
                    <label htmlFor="form-file" className="block font-medium">{words.choose}</label>
                    <div className="flex flex-wrap items-center gap-3">
                        <FilePicker id="form-file" names={loaded ? [loaded.file.name] : []} accept="application/pdf"
                            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void open(file); }} />
                        {loaded && <Button variant="secondary" onClick={close}><IconLabel icon="trash">{words.remove}</IconLabel></Button>}
                    </div>
                    {task.problem && <Notice tone="error">{task.problem}</Notice>}
                    {!loaded ? <p className={emptyNote}>{words.empty}</p> : (
                        <>
                            {loaded.pages > 1 && (
                                <div className="flex items-center justify-center gap-2">
                                    <Button variant="secondary" disabled={page === 0} onClick={() => turnTo(page - 1)}><IconLabel icon="back">{words.previous}</IconLabel></Button>
                                    <span className="font-semibold">{number(page + 1)} / {number(loaded.pages)}</span>
                                    <Button variant="secondary" disabled={page === loaded.pages - 1} onClick={() => turnTo(page + 1)}><IconLabel icon="forward">{words.next}</IconLabel></Button>
                                </div>
                            )}
                            {!view ? <p role="status">{words.drawing}</p> : (
                                <div ref={paper} className="relative mx-auto w-full max-w-3xl overflow-hidden border border-slate-300 bg-white shadow-sm select-none" style={{ aspectRatio: `${view.width} / ${view.height}` }}>
                                    <img src={view.url} alt="" draggable={false} className="size-full" />
                                    {items.filter((entry) => entry.page === page).map((entry) => {
                                        const picture = pictures.get(entry.id);

                                        return (
                                            <button key={entry.id} type="button" aria-label={words.drag.replace(':what', entry.kind === 'image' || entry.kind === 'check' ? words.kinds[entry.kind] : entry.text)}
                                                aria-pressed={entry.id === selected} onPointerDown={(event) => press(event, entry)} onPointerMove={drag}
                                                onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }} onKeyDown={(event) => keys(event, entry)}
                                                className={'absolute block cursor-move touch-none ' + (entry.id === selected ? 'bg-blue-50/40 outline-2 outline-dashed outline-blue-700' : 'hover:outline-1 hover:outline-dashed hover:outline-blue-400')}
                                                style={{
                                                    left: `${entry.x * 100}%`, top: `${entry.y * 100}%`,
                                                    width: picture ? `${picture.width / view.width * 100}%` : '8%', height: picture ? `${picture.height / view.height * 100}%` : '2%',
                                                }}>
                                                {picture && <img src={picture.url} alt="" draggable={false} className="size-full" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                            <p className="text-sm text-muted">{words.move}</p>
                        </>
                    )}
                </section>
                <div className="min-w-0 space-y-3">
                    <PanelTabs label={words.work} current={tab} onChange={setTab} tabs={[{ id: 'add', label: words.add, icon: 'plus' }, { id: 'edit', label: words.edit, icon: 'sliders' }, { id: 'save', label: words.save, icon: 'download' }]} />
                    <section id="panel-add" role="tabpanel" hidden={tab !== 'add'} className={panel}>
                        <div className="grid grid-cols-2 gap-2">
                            {(Object.keys(kindIcons) as (keyof typeof kindIcons)[]).map((kind) => (
                                <button key={kind} type="button" className={secondary} disabled={!loaded} onClick={() => insert(kind)}><IconLabel icon={kindIcons[kind]}>{words.kinds[kind]}</IconLabel></button>
                            ))}
                        </div>
                        <label htmlFor="form-ink" className="block font-medium">{words.ink}</label>
                        <FilePicker id="form-ink" names={null} accept="image/jpeg,image/png,image/webp" disabled={!loaded}
                            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void addInk(file); }} />
                        <p className="text-sm text-muted">{words.inkHint}</p>
                    </section>
                    <section id="panel-edit" role="tabpanel" hidden={tab !== 'edit'} className={panel}>
                        {!item ? <p className="text-slate-700">{words.pick}</p> : (
                            <>
                                {(item.kind === 'text' || item.kind === 'date' || item.kind === 'sign') && (
                                    <Field label={words.writing}><input className={control} value={item.text} maxLength={200} onChange={(event) => change(item.id, { text: event.target.value })} /></Field>
                                )}
                                <Field label={(item.kind === 'image' ? words.width : words.fontSize).replace(':size', number(item.size))}>
                                    <input type="range" className="mt-1 block h-11 w-full accent-blue-700" {...sizeLimits[item.kind === 'image' ? 'image' : 'text']} value={item.size}
                                        onChange={(event) => change(item.id, { size: Number(event.target.value) })} />
                                </Field>
                                {item.kind !== 'image' && (
                                    <>
                                        <Tick label={words.bold} checked={item.bold} onChange={(bold) => change(item.id, { bold })} />
                                        <Swatches label={words.colour} colors={itemColors} names={words.colours} value={item.color} onChange={(color) => change(item.id, { color })} />
                                    </>
                                )}
                                <Button variant="secondary" onClick={() => remove(item.id)}><IconLabel icon="trash">{words.delete}</IconLabel></Button>
                            </>
                        )}
                    </section>
                    <section id="panel-save" role="tabpanel" hidden={tab !== 'save'} className={panel}>
                        <Field label={words.name}><input className={control} value={name} maxLength={100} onChange={(event) => setName(event.target.value)} /></Field>
                        <Tick label={words.flatten} checked={flatten} onChange={setFlatten} />
                        {!flatten && <p className="text-sm text-muted">{words.flattenOff}</p>}
                        <p className="text-sm text-muted">{words.count.replace(':count', number(items.length))}</p>
                        <Button variant="accent" className="w-full" disabled={!loaded || items.length === 0 || task.busy} onClick={() => void download()}>
                            <IconLabel icon="download">{task.busy ? shared.working : words.download}</IconLabel>
                        </Button>
                    </section>
                </div>
            </div>
        </ToolPage>
    );
}
