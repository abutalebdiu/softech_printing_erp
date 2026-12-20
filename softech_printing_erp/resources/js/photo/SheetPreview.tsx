import { trimLines, type Sheet } from './geometry';

export default function SheetPreview({ sheet, thumbnail, marks, label }: { sheet: Sheet; thumbnail: string; marks: boolean; label: string }) {
    const xPercent = (mm: number) => mm * 100 / sheet.paper.width + '%';
    const yPercent = (mm: number) => mm * 100 / sheet.paper.height + '%';

    return (
        <figure aria-label={label} className="rounded-xl border border-slate-200 bg-slate-100 p-5">
            <div className="relative mx-auto w-full max-w-54 bg-white shadow-sm" style={{ aspectRatio: sheet.paper.width / sheet.paper.height }}>
                {sheet.positions.map(({ x, y }) => <img key={x + '_' + y} alt="" src={thumbnail} className="absolute"
                    style={{ left: xPercent(x), top: yPercent(y), width: xPercent(sheet.photo.width), height: yPercent(sheet.photo.height) }} />)}
                {marks && trimLines(sheet).map(({ from, to }, index) => <span key={index} aria-hidden="true"
                    className="absolute bg-slate-500"
                    style={{ left: xPercent(from.x), top: yPercent(from.y), width: from.x === to.x ? 1 : xPercent(to.x - from.x),
                        height: from.y === to.y ? 1 : yPercent(to.y - from.y) }} />)}
            </div>
        </figure>
    );
}
