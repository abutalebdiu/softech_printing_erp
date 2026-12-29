import { useEffect, useMemo, useRef, useState } from 'react';
import { useDraftConfirmation } from '../layouts/chrome';
import FilePicker from '../layouts/FilePicker';
import { IconAction, PanelTabs } from '../layouts/page';
import { Amount, Choice, columns, control, emptyNote, fileProblem, panel, PaperView, spot, Tick, ToolPage, useLocale, useTask } from '../layouts/toolKit';
import { Button, IconLabel, Notice } from '../layouts/ui';
import { canvasBlob, renderPhoto } from '../photo/canvas';
import { downloadPhoto, imageDocumentPdf } from '../photo/exports';
import { frameHead, headGuide } from '../photo/framing';
import { pixels, type Line } from '../photo/geometry';
import { decodeLocalImage } from '../photo/localImage';
import { findPerson } from '../photo/removeBackground';
import { releaseCanvas } from '../pdf/reader';
import { sheetPapers } from '../press/layout';
import { pack, type Packed, type Packing } from '../press/pack';

const sizes = {
    stamp: { width: 20, height: 25 },
    '40x50': { width: 40, height: 50 },
    '35x45': { width: 35, height: 45 },
    '45x55': { width: 45, height: 55 },
    '2r': { width: 63, height: 89 },
    '3r': { width: 89, height: 127 },
    '4r': { width: 102, height: 152 },
};
type SizeId = keyof typeof sizes;
type PaperChoice = 'a4' | '4r' | '5r' | '12x18';
type Frame = { zoom: number; panX: number; panY: number };
type Photo = { id: number; name: string; bitmap: ImageBitmap; size: SizeId; copies: number; frame: Frame };

const centred: Frame = { zoom: 100, panX: 0, panY: 0 };
const previewDpi = 110;
const printDpi = 300;
const photoLimit = 30;

const bn = {
    title: 'ছবি সাজিয়ে ছাপা', privacy: 'ছবি আপনার কম্পিউটারেই থাকে, সার্ভারে যায় না।', tabs: 'সাজানো', photos: 'ছবি', paper: 'কাগজ',
    add: 'ছবি যোগ করুন', none: 'ছবি যোগ করে মাপ আর কয় কপি লিখুন।', size: 'মাপ', copies: ':count কপি', less: 'এক কপি কমান', more: 'এক কপি বাড়ান', remove: 'ছবি সরান',
    crop: 'কাটার জায়গা ঠিক করুন', zoom: 'বড় করুন', across: 'ডানে-বামে সরান', down: 'ওপরে-নিচে সরান', face: 'মুখ মাঝে রেখে কাটুন', facing: 'মুখ খোঁজা হচ্ছে…',
    noFace: ':name: মুখ পাওয়া যায়নি, হাতে ঠিক করুন।', faceFailed: 'মুখ খোঁজা গেল না। হাতে ঠিক করুন।',
    paperSize: 'কাগজ', margin: 'চারপাশে ফাঁক (মিমি)', gap: 'ছবির ফাঁক (মিমি)', rotate: 'জায়গা না হলে ঘুরিয়ে বসান', marks: 'কাটার দাগ',
    left: ':count টি ছবি এই কাগজের চেয়ে বড়, তাই বসেনি। বড় কাগজ বাছুন।', sheet: 'শিট :number / :total', download: 'PDF নামান (:count শিট)',
    small: ':name ছবিটি ছোট; এই মাপে ছাপলে ঝাপসা হতে পারে।', leave: 'যোগ করা ছবিগুলো হারিয়ে যাবে। চলে যাবেন?', tooMany: 'একবারে সর্বোচ্চ :count টি ছবি।',
    sizes: { stamp: 'স্ট্যাম্প ২০×২৫ মিমি', '40x50': 'পাসপোর্ট ৪০×৫০ মিমি', '35x45': 'পাসপোর্ট ৩৫×৪৫ মিমি', '45x55': 'পাসপোর্ট ৪৫×৫৫ মিমি', '2r': '2R (৬৩×৮৯ মিমি)', '3r': '3R (৮৯×১২৭ মিমি)', '4r': '4R (১০২×১৫২ মিমি)' },
    papers: { a4: 'A4', '4r': '4R', '5r': '5R', '12x18': '১২×১৮ ইঞ্চি' },
};

const en: typeof bn = {
    title: 'Photo sheets', privacy: 'The photos stay on your computer and are not sent to the server.', tabs: 'Layout', photos: 'Photos', paper: 'Paper',
    add: 'Add photos', none: 'Add photos, then choose a size and how many copies.', size: 'Size', copies: ':count copies', less: 'One copy fewer', more: 'One copy more', remove: 'Remove photo',
    crop: 'Adjust the crop', zoom: 'Zoom', across: 'Move left or right', down: 'Move up or down', face: 'Crop with the face centred', facing: 'Looking for faces…',
    noFace: ':name: no face found, adjust it by hand.', faceFailed: 'Faces could not be looked for. Adjust by hand.',
    paperSize: 'Paper', margin: 'Margin around (mm)', gap: 'Gap between photos (mm)', rotate: 'Turn a photo when it does not fit', marks: 'Cut lines',
    left: ':count photos are larger than this paper and were not placed. Choose larger paper.', sheet: 'Sheet :number of :total', download: 'Download PDF (:count sheets)',
    small: ':name is a small picture; it may print blurred at this size.', leave: 'The added photos will be lost. Leave the page?', tooMany: 'At most :count photos at a time.',
    sizes: { stamp: 'Stamp 20 × 25 mm', '40x50': 'Passport 40 × 50 mm', '35x45': 'Passport 35 × 45 mm', '45x55': 'Passport 45 × 55 mm', '2r': '2R (63 × 89 mm)', '3r': '3R (89 × 127 mm)', '4r': '4R (102 × 152 mm)' },
    papers: { a4: 'A4', '4r': '4R', '5r': '5R', '12x18': '12 × 18 inch' },
};

/** The photo cropped to its size and, when it lies on its side on the sheet, turned. */
function cropped(photo: Photo, turned: boolean, dpi: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    renderPhoto(canvas, photo.bitmap, pixels(sizes[photo.size], dpi), {
        rotation: 0, ...photo.frame, brightness: 100, contrast: 100, background: '#ffffff', replaceBackground: false, tolerance: 0,
    });
    if (!turned) return canvas;
    const side = document.createElement('canvas');
    side.width = canvas.height;
    side.height = canvas.width;
    const context = side.getContext('2d');
    if (!context) throw new Error('canvas');
    context.translate(side.width, 0);
    context.rotate(Math.PI / 2);
    context.drawImage(canvas, 0, 0);
    releaseCanvas(canvas);

    return side;
}

const versionOf = (photo: Photo, turned: boolean) => [photo.id, photo.size, photo.frame.zoom, photo.frame.panX, photo.frame.panY, turned].join(':');

function outlines(spots: Packed[]): Line[] {
    return spots.flatMap(({ x, y, width, height }) => [
        { from: { x, y }, to: { x: x + width, y } }, { from: { x, y: y + height }, to: { x: x + width, y: y + height } },
        { from: { x, y }, to: { x, y: y + height } }, { from: { x: x + width, y }, to: { x: x + width, y: y + height } },
    ]);
}

export default function PhotoSheet({ segmentationBase }: { segmentationBase: string }) {
    const { locale, number, shared } = useLocale();
    const words = locale === 'bn' ? bn : en;
    const [photos, setPhotos] = useState<Photo[]>([]);
    const [tab, setTab] = useState<'photos' | 'paper'>('photos');
    const [paper, setPaper] = useState<PaperChoice>('a4');
    const [margin, setMargin] = useState(5);
    const [gap, setGap] = useState(2);
    const [rotate, setRotate] = useState(true);
    const [marks, setMarks] = useState(true);
    const [previews, setPreviews] = useState<Record<string, string>>({});
    const [looking, setLooking] = useState(false);
    const [notes, setNotes] = useState<string[]>([]);
    const nextId = useRef(1);
    const held = useRef<Photo[]>([]);
    const task = useTask();
    held.current = photos;
    useDraftConfirmation(photos.length > 0, words.leave);
    useEffect(() => () => held.current.forEach((photo) => photo.bitmap.close()), []);

    const sheet = sheetPapers[paper];
    const packing = useMemo<Packing>(() => pack(
        photos.flatMap((photo) => Array.from({ length: photo.copies }, () => ({ key: String(photo.id), ...sizes[photo.size] }))),
        sheet, { margin, gap, rotate },
    ), [photos, sheet, margin, gap, rotate]);
    const used = useMemo(() => {
        const found = new Map<string, { photo: Photo; turned: boolean }>();
        for (const spotted of packing.pages.flat()) {
            const photo = photos.find((entry) => String(entry.id) === spotted.key);
            if (photo) found.set(versionOf(photo, spotted.turned), { photo, turned: spotted.turned });
        }

        return found;
    }, [packing, photos]);

    // A small picture of every crop on the sheets, redrawn when a size or a crop changes.
    useEffect(() => {
        const timer = window.setTimeout(() => {
            setPreviews((old) => {
                const next: Record<string, string> = {};
                for (const [version, { photo, turned }] of used) {
                    if (old[version]) {
                        next[version] = old[version];
                        continue;
                    }
                    const canvas = cropped(photo, turned, previewDpi);
                    next[version] = canvas.toDataURL('image/jpeg', 0.85);
                    releaseCanvas(canvas);
                }

                return next;
            });
        }, 60);

        return () => window.clearTimeout(timer);
    }, [used]);

    const change = (id: number, patch: Partial<Photo>) => setPhotos((all) => all.map((photo) => photo.id === id ? { ...photo, ...patch } : photo));

    async function add(files: File[]) {
        task.setProblem(null);
        setNotes([]);
        const added: Photo[] = [];
        for (const file of files) {
            if (photos.length + added.length >= photoLimit) {
                task.setProblem(words.tooMany.replace(':count', number(photoLimit)));
                break;
            }
            try {
                added.push({ id: nextId.current++, name: file.name, bitmap: await decodeLocalImage(file), size: '40x50', copies: 4, frame: centred });
            } catch (error) {
                task.setProblem(file.name + ': ' + fileProblem(error, locale));
            }
        }
        setPhotos((all) => [...all, ...added]);
    }

    function remove(photo: Photo) {
        photo.bitmap.close();
        setPhotos((all) => all.filter((entry) => entry.id !== photo.id));
    }

    async function frameFaces() {
        setLooking(true);
        setNotes([]);
        const missing: string[] = [];
        try {
            for (const photo of held.current) {
                const heads = await findPerson(photo.bitmap, segmentationBase);
                if (!heads) {
                    missing.push(words.noFace.replace(':name', photo.name));
                    continue;
                }
                const size = sizes[photo.size];
                const framing = frameHead(photo.bitmap, heads.head, size, headGuide(photo.size, size));
                change(photo.id, { frame: { zoom: framing.zoom, panX: framing.panX, panY: framing.panY } });
            }
            setNotes(missing);
        } catch {
            setNotes([words.faceFailed]);
        } finally {
            setLooking(false);
        }
    }

    async function download() {
        const written = new Map<string, { jpeg: ArrayBuffer; size: { width: number; height: number } }>();
        for (const [version, { photo, turned }] of used) {
            const canvas = cropped(photo, turned, printDpi);
            const blob = await canvasBlob(canvas, 'image/jpeg', 0.95);
            written.set(version, { jpeg: await blob.arrayBuffer(), size: { width: canvas.width, height: canvas.height } });
            releaseCanvas(canvas);
        }
        const pages = packing.pages.map((spots) => {
            const boxes = new Map<string, Packed[]>();
            for (const spotted of spots) {
                const photo = photos.find((entry) => String(entry.id) === spotted.key)!;
                const version = versionOf(photo, spotted.turned);
                boxes.set(version, [...(boxes.get(version) ?? []), spotted]);
            }

            return { paper: sheet, marks: marks ? outlines(spots) : [], images: [...boxes].map(([version, places]) => ({ ...written.get(version)!, boxes: places })) };
        });
        downloadPhoto(imageDocumentPdf(pages), 'photo-sheet.pdf');
    }

    // Fewer than 150 dots to the inch in the part that is shown looks soft on paper.
    const blurred = photos.filter((photo) => {
        const size = sizes[photo.size];

        return Math.min(photo.bitmap.width, photo.bitmap.height * size.width / size.height) * 100 / photo.frame.zoom < pixels(size, 150).width;
    });

    return (
        <ToolPage title={words.title} privacy={words.privacy} chosen={photos.length > 0}>
            <div className={columns}>
                <section className={panel + ' min-w-0'}>
                    {packing.left.length > 0 && <Notice tone="error">{words.left.replace(':count', number(packing.left.length))}</Notice>}
                    {packing.pages.length === 0 ? <p className={emptyNote}>{words.none}</p> : packing.pages.map((spots, index) => (
                        <PaperView key={index} width={sheet.width} height={sheet.height} label={words.sheet.replace(':number', number(index + 1)).replace(':total', number(packing.pages.length))}>
                            {spots.map((spotted, at) => {
                                const photo = photos.find((entry) => String(entry.id) === spotted.key);
                                const source = photo && previews[versionOf(photo, spotted.turned)];

                                return (
                                    <div key={at} style={spot(spotted, sheet)} className={'bg-slate-100 ' + (marks ? 'outline outline-slate-400' : '')}>
                                        {source && <img src={source} alt="" className="size-full" />}
                                    </div>
                                );
                            })}
                        </PaperView>
                    ))}
                </section>
                <div className="min-w-0 space-y-3 max-lg:order-first">
                    <PanelTabs label={words.tabs} current={tab} onChange={setTab} tabs={[{ id: 'photos', label: words.photos, icon: 'image' }, { id: 'paper', label: words.paper, icon: 'sliders' }]} />
                    <section id="panel-photos" role="tabpanel" hidden={tab !== 'photos'} className={panel}>
                        <label htmlFor="photo-files" className="block font-medium">{words.add}</label>
                        <FilePicker id="photo-files" names={photos.map((photo) => photo.name)} multiple accept="image/jpeg,image/png,image/webp"
                            onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; void add(files); }} />
                        {task.problem && <Notice tone="error">{task.problem}</Notice>}
                        {photos.length > 0 && (
                            <ul className="space-y-3">
                                {photos.map((photo) => (
                                    <li key={photo.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
                                        <p className="font-semibold wrap-anywhere">{photo.name}</p>
                                        <select aria-label={words.size} className={control} value={photo.size} onChange={(event) => change(photo.id, { size: event.target.value as SizeId, frame: centred })}>
                                            {(Object.keys(sizes) as SizeId[]).map((id) => <option key={id} value={id}>{words.sizes[id]}</option>)}
                                        </select>
                                        <div className="flex items-center gap-2">
                                            <IconAction icon="minus" label={words.less} disabled={photo.copies <= 1} onClick={() => change(photo.id, { copies: photo.copies - 1 })} />
                                            <span className="min-w-16 text-center font-bold">{words.copies.replace(':count', number(photo.copies))}</span>
                                            <IconAction icon="plus" label={words.more} disabled={photo.copies >= 100} onClick={() => change(photo.id, { copies: photo.copies + 1 })} />
                                            <span className="ml-auto"><IconAction icon="trash" label={words.remove} danger onClick={() => remove(photo)} /></span>
                                        </div>
                                        <details>
                                            <summary className="min-h-11 cursor-pointer py-2 font-medium text-blue-800">{words.crop}</summary>
                                            {([['zoom', words.zoom, 100, 350], ['panX', words.across, -100, 100], ['panY', words.down, -100, 100]] as const).map(([key, label, min, max]) => (
                                                <label key={key} className="block text-sm font-medium">{label}
                                                    <input type="range" className="block h-11 w-full accent-blue-700" min={min} max={max} value={photo.frame[key]}
                                                        onChange={(event) => change(photo.id, { frame: { ...photo.frame, [key]: Number(event.target.value) } })} />
                                                </label>
                                            ))}
                                        </details>
                                        {blurred.includes(photo) && <p className="text-sm text-warning">{words.small.replace(':name', photo.name)}</p>}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {photos.length > 0 && (
                            <Button variant="secondary" disabled={looking} onClick={() => void frameFaces()}><IconLabel icon="crop">{looking ? words.facing : words.face}</IconLabel></Button>
                        )}
                        {notes.map((note) => <Notice key={note} tone="error" className="text-sm">{note}</Notice>)}
                    </section>
                    <section id="panel-paper" role="tabpanel" hidden={tab !== 'paper'} className={panel}>
                        <Choice label={words.paperSize} value={paper} onChange={setPaper} options={(['a4', '4r', '5r', '12x18'] as const).map((id) => [id, words.papers[id]])} />
                        <div className="grid grid-cols-2 gap-3">
                            <Amount label={words.margin} value={margin} onChange={setMargin} max={20} />
                            <Amount label={words.gap} value={gap} onChange={setGap} max={20} />
                        </div>
                        <Tick label={words.rotate} checked={rotate} onChange={setRotate} />
                        <Tick label={words.marks} checked={marks} onChange={setMarks} />
                    </section>
                    <Button variant="accent" className="w-full" disabled={packing.pages.length === 0 || task.busy} onClick={() => void task.run(download)}>
                        <IconLabel icon="download">{task.busy ? shared.working : words.download.replace(':count', number(packing.pages.length))}</IconLabel>
                    </Button>
                </div>
            </div>
        </ToolPage>
    );
}
