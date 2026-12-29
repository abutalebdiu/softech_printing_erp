/* Dragging the photo and the lines of writing into place on the shop's own design. */
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { placeKeys, photoRatio, type PlaceKey, type Places, type Size } from './design';

type Words = { fields: Record<PlaceKey, string>; move: string; show: string; fieldSize: string };

export default function PlaceEditor({ preview, size, places, words, selected, onSelect, onChange }: {
    preview: string | null; size: Size; places: Places; words: Words; selected: PlaceKey; onSelect: (key: PlaceKey) => void; onChange: (places: Places) => void;
}) {
    const area = useRef<HTMLDivElement>(null);
    const grab = useRef<{ key: PlaceKey; x: number; y: number } | null>(null);
    const move = (key: PlaceKey, x: number, y: number) => onChange({ ...places, [key]: { ...places[key], x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) } });

    function share(event: PointerEvent) {
        const box = area.current!.getBoundingClientRect();

        return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
    }

    function keys(event: KeyboardEvent, key: PlaceKey) {
        const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!way) return;
        event.preventDefault();
        move(key, places[key].x + way[0] * 0.005, places[key].y + way[1] * 0.005);
    }

    /** The photo is placed by its corner; a line of writing by its middle. */
    function handle(key: PlaceKey) {
        const place = places[key];
        if (key === 'photo') {
            return { left: place.x, top: place.y, width: place.size, height: place.size * photoRatio * size.width / size.height, shift: '' };
        }

        return { left: place.x, top: place.y, width: 0.4, height: Math.max(0.05, place.size * 1.3), shift: 'translate(-50%, -50%)' };
    }

    return (
        <div className="space-y-3">
            <div ref={area} className="relative mx-auto w-full max-w-md select-none" style={{ aspectRatio: `${size.width} / ${size.height}` }}>
                {preview && <img src={preview} alt="" draggable={false} className="size-full border border-slate-300" />}
                {placeKeys.filter((key) => places[key].show).map((key) => {
                    const box = handle(key);

                    return (
                        <button key={key} type="button" aria-label={words.move.replace(':what', words.fields[key])} aria-pressed={selected === key}
                            onPointerDown={(event) => {
                                const at = share(event);
                                grab.current = { key, x: at.x - places[key].x, y: at.y - places[key].y };
                                event.currentTarget.setPointerCapture(event.pointerId);
                                onSelect(key);
                            }}
                            onPointerMove={(event) => { if (grab.current) { const at = share(event); move(grab.current.key, at.x - grab.current.x, at.y - grab.current.y); } }}
                            onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }} onKeyDown={(event) => keys(event, key)}
                            className={'absolute cursor-move touch-none rounded border border-dashed ' + (selected === key ? 'border-blue-700 bg-blue-500/20' : 'border-slate-500/60')}
                            style={{ left: `${box.left * 100}%`, top: `${box.top * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%`, transform: box.shift }} />
                    );
                })}
            </div>
            <ul className="space-y-1">
                {placeKeys.map((key) => (
                    <li key={key} className="flex flex-wrap items-center gap-3">
                        <label className="flex min-h-11 w-40 items-center gap-2 font-medium">
                            <input type="checkbox" className="size-5 accent-blue-700" checked={places[key].show} onChange={(event) => onChange({ ...places, [key]: { ...places[key], show: event.target.checked } })} />
                            {words.fields[key]}
                        </label>
                        <label className="flex min-w-40 flex-1 items-center gap-2 text-sm">{words.fieldSize}
                            <input type="range" className="h-11 w-full accent-blue-700" min={key === 'photo' ? 0.1 : 0.015} max={key === 'photo' ? 0.8 : 0.12} step={0.005}
                                value={places[key].size} disabled={!places[key].show}
                                onChange={(event) => onChange({ ...places, [key]: { ...places[key], size: Number(event.target.value) } })} />
                        </label>
                    </li>
                ))}
            </ul>
        </div>
    );
}
