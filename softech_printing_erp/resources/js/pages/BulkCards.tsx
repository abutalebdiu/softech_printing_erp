import { useEffect, useMemo, useRef, useState } from 'react';
import { CsvError, fields, matchPhotos, readList, rowLimit, templateCsv, toPeople, type Field as PersonField, type Mapping, type Person } from '../bulk/csv';
import { backShapes, cardShapes, cardSizes, defaultPlaces, type CardKind, type CardText, type PlaceKey, type Places } from '../bulk/design';
import { cardStyles, type CardStyle } from '../bulk/looks';
import PlaceEditor from '../bulk/PlaceEditor';
import { bulkWords, kindTexts, printed, samplePeople, type KindText } from '../bulk/words';
import { useDraftConfirmation } from '../layouts/chrome';
import FilePicker from '../layouts/FilePicker';
import { IconAction, PanelTabs } from '../layouts/page';
import { Amount, Choice, control, Field, fileProblem, Marks, panel, PaperView, secondary, spot, Swatches, TextField, Tick, ToolPage, useLocale, useTask } from '../layouts/toolKit';
import { Button, IconLabel, Notice } from '../layouts/ui';
import { releaseCanvas } from '../pdf/reader';
import { loadInk } from '../pdfform/pictures';
import { canvasBlob } from '../photo/canvas';
import { downloadPhoto, imageDocumentPdf } from '../photo/exports';
import { decodeLocalImage } from '../photo/localImage';
import { drawCanvas, type Picture, type Shape } from '../press/draw';
import { bestGrid, cutMarks, mirrored, sheetPapers, type Box } from '../press/layout';
import { printSheets } from '../press/print';
import SamplePicker from '../press/SamplePicker';
import Icon, { type IconName } from '../shop/Icon';

type Row = Person & { id: number; own: ImageBitmap | null };
type Chosen = { name: string; picture: Picture };
type Art = 'logo' | 'signature' | 'design' | 'back';
type Step = 'design' | 'data' | 'layout' | 'create';
type List = { headings: string[]; rows: string[][]; mapping: Mapping };

const steps: Step[] = ['design', 'data', 'layout', 'create'];
const stepIcons: IconName[] = ['sliders', 'users', 'grid', 'download'];
const kindIcons: Record<CardKind, IconName> = { id: 'idCard', admit: 'clipboard', certificate: 'file' };
const colors = ['#174ea6', '#0b6b3a', '#9b1c1c'];
const margin = 5;
/** Sharp enough to print; a full A4 certificate needs fewer dots than a small card. */
const printDpi: Record<CardKind, number> = { id: 300, admit: 300, certificate: 220 };

/** A photo on a card is a few centimetres, so a large one is kept small to save the browser's memory. */
async function smallPhoto(file: File): Promise<ImageBitmap> {
    const bitmap = await decodeLocalImage(file);
    const longest = Math.max(bitmap.width, bitmap.height);
    if (longest <= 900) return bitmap;
    try {
        return await createImageBitmap(bitmap, { resizeWidth: Math.round(bitmap.width * 900 / longest), resizeHeight: Math.round(bitmap.height * 900 / longest), resizeQuality: 'high' });
    } finally {
        bitmap.close();
    }
}

export default function BulkCards() {
    const { locale, number, shared } = useLocale();
    const words = bulkWords[locale];
    const [step, setStep] = useState<Step>('design');
    const [kind, setKind] = useState<CardKind>('id');
    const [styles, setStyles] = useState<Record<CardKind, CardStyle>>({ id: 'classic', admit: 'classic', certificate: 'classic' });
    const [color, setColor] = useState(colors[0]);
    const [org, setOrg] = useState('');
    const [texts, setTexts] = useState<Record<CardKind, KindText>>(() => kindTexts[locale]);
    const [extraLabel, setExtraLabel] = useState(printed[locale].extraLabel);
    const [art, setArt] = useState<Partial<Record<Art, Chosen>>>({});
    const [places, setPlaces] = useState<Record<CardKind, Places>>(() => ({ id: defaultPlaces('id'), admit: defaultPlaces('admit'), certificate: defaultPlaces('certificate') }));
    const [placing, setPlacing] = useState<PlaceKey>('name');
    const [rows, setRows] = useState<Row[]>([]);
    const [source, setSource] = useState<'hand' | 'csv'>('hand');
    const [list, setList] = useState<(List & { name: string }) | null>(null);
    const [listError, setListError] = useState<string | null>(null);
    const [photos, setPhotos] = useState<{ name: string; bitmap: ImageBitmap }[]>([]);
    const [paper, setPaper] = useState<'a4' | '12x18'>('a4');
    const [sizing, setSizing] = useState<'standard' | 'custom'>('standard');
    const [custom, setCustom] = useState({ width: 60, height: 90 });
    const [gap, setGap] = useState(3);
    const [marks, setMarks] = useState(true);
    const [both, setBoth] = useState(false);
    const [backText, setBackText] = useState('');
    const [sample, setSample] = useState<string | null>(null);
    const [sheetPreview, setSheetPreview] = useState<string[]>([]);
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
    const nextId = useRef(1);
    const task = useTask();
    useDraftConfirmation(rows.length > 0, words.leave);

    const size = sizing === 'custom' ? custom : cardSizes[kind];
    const grid = bestGrid(sheetPapers[paper], size, { margin, gap, turnPaper: true });
    const per = grid.positions.length;
    const named = rows.filter((row) => fields.some((field) => row[field].trim() !== ''));
    const sheets = per ? Math.ceil(named.length / per) : 0;
    const matched = useMemo(() => matchPhotos(rows, photos.map((photo) => photo.name)), [rows, photos]);
    const photoOf = (row: Row) => {
        const at = matched[rows.indexOf(row)];

        return row.own ?? (at === null || at === undefined ? null : photos[at].bitmap);
    };

    const text: CardText = { ...printed[locale], ...texts[kind], org, extraLabel };

    function shapesFor(person: Person, photo: Picture | null, style: CardStyle = styles[kind]): Shape[] {
        // Only the made-up sample shows where the organisation's name will go; a real card stays blank there.
        const written = !org && person === samplePeople[locale][0] ? { ...text, org: words.orgSample } : text;

        return cardShapes({
            kind, style, size, color, text: written, person, photo,
            logo: art.logo?.picture ?? null, signature: art.signature?.picture ?? null, background: art.design?.picture ?? null, places: places[kind],
        });
    }

    const shown = (row: Row | undefined) => row ? shapesFor(row, photoOf(row)) : shapesFor(samplePeople[locale][0], null);
    const drawnFrom = [kind, styles, color, org, texts, extraLabel, art, places, size.width, size.height, rows, photos, locale];

    // The sample beside the design, and the first sheet, are drawn a moment after the last change.
    useEffect(() => {
        let cancelled = false;
        const timer = window.setTimeout(() => {
            void drawCanvas(size, shown(named[0]), 600 / size.width * 25.4).then((canvas) => {
                if (!cancelled) setSample(canvas.toDataURL('image/jpeg', 0.9));
                releaseCanvas(canvas);
            });
        }, 120);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, drawnFrom);

    useEffect(() => {
        if (step !== 'layout') return;
        let cancelled = false;
        const timer = window.setTimeout(async () => {
            const pictures: string[] = [];
            const people = named.length ? named.slice(0, Math.min(per, 25)) : [undefined];
            for (const row of people) {
                const canvas = await drawCanvas(size, shown(row), 220 / size.width * 25.4);
                pictures.push(canvas.toDataURL('image/jpeg', 0.85));
                releaseCanvas(canvas);
                if (cancelled) return;
            }
            setSheetPreview(pictures);
        }, 150);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [step, per, ...drawnFrom]);

    const edit = (id: number, key: PersonField, value: string) => setRows((all) => all.map((row) => row.id === id ? { ...row, [key]: value } : row));
    const person = (entry: Person): Row => ({ ...entry, id: nextId.current++, own: null });

    async function choose(which: Art, file: File | undefined) {
        if (!file) return;
        await task.run(async () => {
            const picture = which === 'signature' ? (await loadInk(file)).canvas : await decodeLocalImage(file);
            setArt((all) => ({ ...all, [which]: { name: file.name, picture } }));
        });
    }

    async function chooseList(file: File | undefined) {
        if (!file) return;
        setListError(null);
        try {
            const read = readList(new Uint8Array(await file.arrayBuffer()));
            setList({ ...read, name: file.name });
            setRows(toPeople(read.rows, read.mapping).map(person));
        } catch (error) {
            setListError(error instanceof CsvError ? words.csvErrors[error.code] : fileProblem(error, locale));
        }
    }

    function remap(field: PersonField, column: number) {
        if (!list) return;
        const mapping = { ...list.mapping, [field]: column };
        setList({ ...list, mapping });
        setRows(toPeople(list.rows, mapping).map(person));
    }

    async function addPhotos(files: File[]) {
        task.setProblem(null);
        const added: { name: string; bitmap: ImageBitmap }[] = [];
        for (const file of files.slice(0, rowLimit)) {
            try {
                added.push({ name: file.name, bitmap: await smallPhoto(file) });
            } catch (error) {
                task.setProblem(file.name + ': ' + fileProblem(error, locale));
            }
        }
        setPhotos((all) => [...all.filter((photo) => !added.some((entry) => entry.name === photo.name)), ...added]);
    }

    async function ownPhoto(id: number, file: File | undefined) {
        if (!file) return;
        await task.run(async () => {
            const bitmap = await smallPhoto(file);
            setRows((all) => all.map((row) => row.id === id ? { ...row, own: bitmap } : row));
        });
    }

    async function jpeg(shapes: Shape[]): Promise<{ blob: Blob; width: number; height: number }> {
        const canvas = await drawCanvas(size, shapes, printDpi[kind]);
        const made = { blob: await canvasBlob(canvas, 'image/jpeg', 0.92), width: canvas.width, height: canvas.height };
        releaseCanvas(canvas);

        return made;
    }

    /** Every card drawn, then laid out: a sheet of fronts, followed by its sheet of backs when both sides are printed. */
    async function make() {
        const fronts: Awaited<ReturnType<typeof jpeg>>[] = [];
        for (const [index, row] of named.entries()) {
            setProgress({ done: index, total: named.length });
            await new Promise((resolve) => setTimeout(resolve));
            fronts.push(await jpeg(shapesFor(row, photoOf(row))));
        }
        const back = both ? await jpeg(backShapes(size, color, org, backText, art.back?.picture ?? null)) : null;
        const pages: { cards: { card: (typeof fronts)[number]; box: Box }[]; positions: Box[] }[] = [];
        for (let start = 0; start < fronts.length; start += per) {
            const group = fronts.slice(start, start + per);
            pages.push({ positions: grid.positions, cards: group.map((card, index) => ({ card, box: grid.positions[index] })) });
            if (back) {
                const positions = grid.positions.map((box) => mirrored(box, grid.paper));
                pages.push({ positions, cards: group.map((_, index) => ({ card: back, box: positions[index] })) });
            }
        }

        return pages;
    }

    const download = () => task.run(async () => {
        const pages = await make();
        const bytes = new Map<Blob, ArrayBuffer>();
        for (const page of pages) {
            for (const { card } of page.cards) {
                if (!bytes.has(card.blob)) bytes.set(card.blob, await card.blob.arrayBuffer());
            }
        }
        const blob = imageDocumentPdf(pages.map((page) => ({
            paper: grid.paper,
            marks: marks ? cutMarks(page.positions, grid.paper) : [],
            images: page.cards.map(({ card, box }) => ({ jpeg: bytes.get(card.blob)!, size: { width: card.width, height: card.height }, boxes: [box] })),
        })));
        downloadPhoto(blob, `${kind}-cards.pdf`);
        setProgress(null);
    });

    const print = () => task.run(async () => {
        const pages = await make();
        const urls = new Map<Blob, string>();
        const urlOf = (blob: Blob) => urls.get(blob) ?? urls.set(blob, URL.createObjectURL(blob)).get(blob)!;
        await printSheets(pages.map((page) => ({
            marks: marks ? cutMarks(page.positions, grid.paper) : [],
            images: page.cards.map(({ card, box }) => ({ ...box, url: urlOf(card.blob) })),
        })), grid.paper, words.title);
        // The pictures are decoded before the print window opens, so their addresses can be let go after it.
        window.setTimeout(() => urls.forEach((url) => URL.revokeObjectURL(url)), 60_000);
        setProgress(null);
    });

    const at = steps.indexOf(step);
    const kindField = (key: keyof KindText, label: string) => (
        <TextField label={label} value={texts[kind][key]} maxLength={200} onChange={(value) => setTexts({ ...texts, [kind]: { ...texts[kind], [key]: value } })} />
    );
    const artField = (which: Art, label: string) => (
        <div className="space-y-1">
            <label htmlFor={'art-' + which} className="block font-medium">{label}</label>
            <div className="flex flex-wrap items-center gap-3">
                <FilePicker id={'art-' + which} names={art[which] ? [art[which].name] : []} accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void choose(which, file); }} />
                {art[which] && <IconAction icon="trash" label={words.remove} danger onClick={() => setArt(({ [which]: dropped, ...rest }) => rest)} />}
            </div>
        </div>
    );
    const busyText = progress ? words.making.replace(':done', number(progress.done + 1)).replace(':total', number(progress.total)) : shared.working;

    return (
        <ToolPage title={words.title} privacy={words.privacy}>
            <div className="mt-4">
                <PanelTabs label={words.steps} current={step} onChange={setStep} tabs={steps.map((id, index) => ({ id, label: words.stepNames[index], icon: stepIcons[index] }))} />
            </div>
            {task.problem && <Notice tone="error" className="mt-3">{task.problem}</Notice>}

            <div id="panel-design" role="tabpanel" hidden={step !== 'design'} className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_28rem]">
                <section className={panel}>
                    <h2 className="text-lg font-semibold">{words.what}</h2>
                    <div className="grid gap-3 sm:grid-cols-3">
                        {(Object.keys(kindIcons) as CardKind[]).map((entry) => (
                            <button key={entry} type="button" aria-pressed={kind === entry} onClick={() => setKind(entry)}
                                className={'flex min-h-11 flex-col items-center gap-2 rounded-card border-2 p-4 text-center ' + (kind === entry ? 'border-blue-700 bg-blue-50' : 'border-line bg-white hover:border-blue-700')}>
                                <Icon name={kindIcons[entry]} className="size-8 text-blue-700" /><span className="font-bold">{words.kinds[entry]}</span><span className="text-sm text-muted">{words.about[entry]}</span>
                            </button>
                        ))}
                    </div>
                    {!art.design && (
                        <>
                            <TextField label={words.org} value={org} onChange={setOrg} />
                            <Swatches label={words.colour} colors={colors} names={words.colours} value={color} onChange={setColor} />
                            <SamplePicker key={kind} label={words.pick} ids={cardStyles} names={words.looks} value={styles[kind]}
                                onChange={(style) => setStyles({ ...styles, [kind]: style })} size={size}
                                draw={(style) => shapesFor(samplePeople[locale][0], null, style)}
                                drawnFrom={[color, org, texts, extraLabel, art.logo, art.signature, size.width, size.height, locale]} />
                            <div className="grid gap-3 sm:grid-cols-2">
                                {kind !== 'id' && kindField('heading', words.heading)}
                                {kindField('signer', words.signer)}
                                {kind === 'admit' && kindField('secondSigner', words.secondSigner)}
                                {kind === 'admit' && kindField('body', words.centre)}
                            </div>
                            {kind === 'certificate' && kindField('body', words.sentence)}
                        </>
                    )}
                    <TextField label={words.extraLabel} value={extraLabel} onChange={setExtraLabel} maxLength={40} />
                    <div className="grid gap-3 sm:grid-cols-2">
                        {!art.design && artField('logo', words.logo)}
                        {!art.design && artField('signature', words.signature)}
                        {artField('design', words.design)}
                    </div>
                    <p className="text-sm text-muted">{words.designHint}</p>
                </section>
                <section className={panel}>
                    <h2 className="text-lg font-semibold">{art.design ? words.places : words.sample}</h2>
                    {art.design ? (
                        <>
                            <p className="text-sm text-muted">{words.placesHint}</p>
                            <PlaceEditor preview={sample} size={size} places={places[kind]} words={words} selected={placing} onSelect={setPlacing} onChange={(next) => setPlaces({ ...places, [kind]: next })} />
                        </>
                    ) : sample && <img src={sample} alt="" className={'mx-auto w-full border border-slate-300 ' + (kind === 'id' ? 'max-w-56' : '')} />}
                </section>
            </div>

            <div id="panel-data" role="tabpanel" hidden={step !== 'data'} className={panel + ' mt-5'}>
                <PanelTabs label={words.ways} current={source} onChange={setSource} panel="source-panel" tabs={[{ id: 'hand', label: words.hand, icon: 'pen' }, { id: 'csv', label: words.csv, icon: 'upload' }]} />
                <div id="source-panel" className="space-y-3">
                    {source === 'csv' && (
                        <>
                            <label htmlFor="list-file" className="block font-medium">{words.chooseCsv}</label>
                            <div className="flex flex-wrap items-center gap-3">
                                <FilePicker id="list-file" names={list ? [list.name] : []} accept=".csv,text/csv,.txt"
                                    onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void chooseList(file); }} />
                                <button type="button" className={secondary} onClick={() => { setList(null); setRows(samplePeople[locale].map(person)); setSource('hand'); }}>
                                    <IconLabel icon="file">{words.useSample}</IconLabel>
                                </button>
                                <button type="button" className={secondary} onClick={() => downloadPhoto(new Blob([templateCsv([words.name, words.roll, words.group, extraLabel])], { type: 'text/csv' }), 'list.csv')}>
                                    <IconLabel icon="download">{words.template}</IconLabel>
                                </button>
                            </div>
                            <p className="text-sm text-muted">{words.csvHint}</p>
                            {listError && <Notice tone="error">{listError}</Notice>}
                            {list && (
                                <>
                                    <h2 className="text-lg font-semibold">{words.mapping}</h2>
                                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                        {fields.map((field) => (
                                            <Choice key={field} label={{ name: words.name, roll: words.roll, group: words.group, extra: extraLabel }[field]} value={String(list.mapping[field])}
                                                onChange={(value) => remap(field, Number(value))}
                                                options={[['-1', words.noColumn], ...list.headings.map((heading, index): [string, string] => [String(index), heading || words.column.replace(':number', number(index + 1))])]} />
                                        ))}
                                    </div>
                                    <Notice tone="success">{words.found.replace(':count', number(rows.length))}</Notice>
                                    {rows.some((row) => !row.name) && <Notice tone="error">{words.nameless.replace(':count', number(rows.filter((row) => !row.name).length))}</Notice>}
                                </>
                            )}
                        </>
                    )}
                    {rows.length > 0 && (
                        <div className="max-h-128 overflow-auto">
                            <table className="w-full min-w-2xl border-collapse">
                                <thead>
                                    <tr className="border-b-2 border-line text-left text-sm text-muted">
                                        <th className="p-2">{words.name}</th><th className="p-2">{words.roll}</th><th className="p-2">{words.group}</th><th className="p-2">{extraLabel}</th>
                                        <th className="p-2">{words.photo}</th><th className="p-2"><span className="sr-only">{words.actions}</span></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((row) => (
                                        <tr key={row.id} className="border-b border-line">
                                            {fields.map((key) => (
                                                <td key={key} className="p-1">
                                                    <input aria-label={{ name: words.name, roll: words.roll, group: words.group, extra: extraLabel }[key]} className={control} value={row[key]} maxLength={100}
                                                        onChange={(event) => edit(row.id, key, event.target.value)} />
                                                </td>
                                            ))}
                                            <td className="p-1">
                                                <label title={words.addPhoto} className={'inline-flex size-11 cursor-pointer items-center justify-center rounded-lg border-2 ' + (photoOf(row) ? 'border-success text-success' : 'border-line text-blue-800')}>
                                                    <Icon name={photoOf(row) ? 'check' : 'image'} />
                                                    <span className="sr-only">{words.addPhoto}</span>
                                                    <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp"
                                                        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void ownPhoto(row.id, file); }} />
                                                </label>
                                            </td>
                                            <td className="p-1 text-right"><IconAction icon="trash" label={words.drop} danger onClick={() => setRows(rows.filter((entry) => entry.id !== row.id))} /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    {source === 'hand' && (
                        <div className="flex flex-wrap gap-2">
                            <button type="button" className={secondary} disabled={rows.length >= rowLimit} onClick={() => setRows([...rows, person({ name: '', roll: '', group: '', extra: '' })])}>
                                <IconLabel icon="plus">{words.addRow}</IconLabel>
                            </button>
                            {rows.length === 0 && (
                                <button type="button" className={secondary} onClick={() => setRows(samplePeople[locale].map(person))}><IconLabel icon="file">{words.useSample}</IconLabel></button>
                            )}
                        </div>
                    )}
                    <div className="space-y-1 border-t-2 border-dashed border-line pt-3">
                        <label htmlFor="all-photos" className="block font-medium">{words.allPhotos}</label>
                        <FilePicker id="all-photos" names={photos.map((photo) => photo.name)} multiple accept="image/jpeg,image/png,image/webp"
                            onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; void addPhotos(files); }} />
                        <p className="text-sm text-muted">{words.photoHint}</p>
                        {photos.length > 0 && <Notice tone="neutral" className="text-sm">{words.matched.replace(':count', number(matched.filter((value) => value !== null).length)).replace(':total', number(photos.length))}</Notice>}
                    </div>
                </div>
            </div>

            <div id="panel-layout" role="tabpanel" hidden={step !== 'layout'} className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_28rem]">
                <section className={panel}>
                    <h2 className="text-lg font-semibold">{words.firstSheet}</h2>
                    <PaperView width={grid.paper.width} height={grid.paper.height} label={words.papers[paper]}>
                        {grid.positions.slice(0, sheetPreview.length === 1 && named.length === 0 ? per : sheetPreview.length).map((box, index) => (
                            <div key={index} style={spot(box, grid.paper)}>
                                {sheetPreview.length > 0 && <img src={sheetPreview[index % sheetPreview.length]} alt="" className="size-full" />}
                            </div>
                        ))}
                        {marks && <Marks lines={cutMarks(grid.positions, grid.paper)} paper={grid.paper} />}
                    </PaperView>
                </section>
                <section className={panel}>
                    <Choice label={words.paper} value={paper} onChange={setPaper} options={[['a4', words.papers.a4], ['12x18', words.papers['12x18']]]} />
                    <Choice label={words.cardSize} value={sizing} onChange={setSizing} options={[['standard', words.standard[kind]], ['custom', words.custom]]} />
                    {sizing === 'custom' && (
                        <div className="grid grid-cols-2 gap-3">
                            <Amount label={words.wide} value={custom.width} onChange={(width) => setCustom({ ...custom, width })} min={20} max={420} />
                            <Amount label={words.tall} value={custom.height} onChange={(height) => setCustom({ ...custom, height })} min={20} max={420} />
                        </div>
                    )}
                    <Amount label={words.gap} value={gap} onChange={setGap} max={20} />
                    <Tick label={words.marks} checked={marks} onChange={setMarks} />
                    <Tick label={words.both} checked={both} onChange={setBoth} />
                    {both && (
                        <>
                            <Field label={words.backText}><textarea className={control + ' min-h-28 py-2'} value={backText} maxLength={500} onChange={(event) => setBackText(event.target.value)} /></Field>
                            {artField('back', words.backDesign)}
                            <p className="text-sm text-muted">{words.duplex}</p>
                        </>
                    )}
                    {per === 0 && <Notice tone="error">{words.none}</Notice>}
                </section>
            </div>

            <div id="panel-create" role="tabpanel" hidden={step !== 'create'} className={panel + ' mx-auto mt-5 max-w-xl'}>
                <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2">
                    <dt className="font-medium text-muted">{words.kind}</dt><dd>{words.kinds[kind]}</dd>
                    <dt className="font-medium text-muted">{words.total}</dt><dd>{words.pieces.replace(':count', number(named.length))}</dd>
                    <dt className="font-medium text-muted">{words.perSheet}</dt><dd>{words.pieces.replace(':count', number(per))}</dd>
                    <dt className="font-medium text-muted">{words.sheets}</dt><dd className="font-bold">{words.pieces.replace(':count', number(sheets))}</dd>
                </dl>
                {named.length === 0 && <Notice tone="neutral">{words.noRows}</Notice>}
                {per === 0 && <Notice tone="error">{words.none}</Notice>}
                <Button variant="accent" className="w-full" disabled={!named.length || !per || task.busy} onClick={() => void download()}>
                    <IconLabel icon="download">{task.busy ? busyText : words.download}</IconLabel>
                </Button>
                <Button variant="secondary" className="w-full" disabled={!named.length || !per || task.busy} onClick={() => void print()}>
                    <IconLabel icon="printer">{words.print}</IconLabel>
                </Button>
            </div>

            <div className="mt-4 flex justify-between gap-2">
                <Button variant="secondary" disabled={at === 0} onClick={() => setStep(steps[at - 1])}><IconLabel icon="back">{words.previous}</IconLabel></Button>
                {at < steps.length - 1 && <Button variant="accent" onClick={() => setStep(steps[at + 1])}><IconLabel icon="forward">{words.next}</IconLabel></Button>}
            </div>
        </ToolPage>
    );
}
