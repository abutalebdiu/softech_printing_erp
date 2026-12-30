/* What every card design shares: the inks of the writing and the person's photo. */
import type { Shape } from '../press/draw';
import type { CardInput } from './design';

export const ink = '#10254d';
export const soft = '#475569';

/** The photo, or a marked empty place for it. `radius` rounds it; half the width of a square box makes a circle. */
export function photoShapes(input: CardInput, box: { x: number; y: number; width: number; height: number }, radius = 0): Shape[] {
    if (input.photo) return [{ kind: 'image', ...box, picture: input.photo, fit: 'cover', radius }];

    return [
        { kind: 'rect', ...box, fill: '#f1f5f9', stroke: '#cbd5e1', line: 0.2, radius },
        { kind: 'text', x: box.x + box.width / 2, y: box.y + box.height / 2, text: input.text.photoWord, size: box.width * 0.18, color: '#64748b', align: 'center' },
    ];
}
