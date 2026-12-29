/*
 * What an ID card, an admit card and a certificate look like, as shapes. Each design is drawn for a reference size and
 * stretched to the size asked for. With the shop's own background picture only the person's details are written, at
 * places the person can move.
 */
import type { Picture, Shape } from '../press/draw';
import { stretched } from '../press/stretch.ts';
import type { Person } from './csv.ts';

export type CardKind = 'id' | 'admit' | 'certificate';
export type Size = { width: number; height: number };

export const cardSizes: Record<CardKind, Size> = {
    id: { width: 54, height: 86 },
    // A little under A6, so that four fit on A4 with a margin the printer can keep.
    admit: { width: 140, height: 97 },
    certificate: { width: 297, height: 210 },
};

export type CardText = {
    org: string;
    heading: string;
    signer: string;
    secondSigner: string;
    /** The certificate's sentence after the name, or the admit card's centre. */
    body: string;
    extraLabel: string;
    photoWord: string;
    rollLabel: string;
    nameLabel: string;
    groupLabel: string;
    dateWord: string;
    intro: string;
    centreLabel: string;
};

export type PlaceKey = 'photo' | 'name' | 'roll' | 'group' | 'extra';
/** Shares of the card: the photo by its corner and width, a line of text by its middle point and letter height. */
export type Place = { x: number; y: number; size: number; show: boolean };
export type Places = Record<PlaceKey, Place>;

export const placeKeys: PlaceKey[] = ['photo', 'name', 'roll', 'group', 'extra'];

export function defaultPlaces(kind: CardKind): Places {
    const at = (x: number, y: number, size: number, show = true): Place => ({ x, y, size, show });
    if (kind === 'id') {
        return { photo: at(0.3, 0.19, 0.4), name: at(0.5, 0.57, 0.054), roll: at(0.5, 0.64, 0.037), group: at(0.5, 0.7, 0.037), extra: at(0.5, 0.76, 0.037) };
    }
    if (kind === 'admit') {
        return { photo: at(0.75, 0.29, 0.19), name: at(0.3, 0.34, 0.046), roll: at(0.3, 0.43, 0.04), group: at(0.3, 0.52, 0.04), extra: at(0.3, 0.61, 0.04, false) };
    }

    return { photo: at(0.44, 0.08, 0.12, false), name: at(0.5, 0.52, 0.055), roll: at(0.5, 0.62, 0.03), group: at(0.5, 0.68, 0.03), extra: at(0.5, 0.74, 0.03, false) };
}

export type CardInput = {
    kind: CardKind;
    size: Size;
    color: string;
    text: CardText;
    person: Person;
    photo: Picture | null;
    logo: Picture | null;
    signature: Picture | null;
    background: Picture | null;
    places: Places;
};

const ink = '#10254d';
const soft = '#475569';

export const photoRatio = 1.25;

/** The box a person's photo takes: the width comes from the place, the height is 4:5 of it. */
export function photoBox(size: Size, place: Place): { x: number; y: number; width: number; height: number } {
    const width = size.width * place.size;

    return { x: size.width * place.x, y: size.height * place.y, width, height: width * photoRatio };
}

function photoShapes(input: CardInput, box: { x: number; y: number; width: number; height: number }): Shape[] {
    if (input.photo) return [{ kind: 'image', ...box, picture: input.photo, fit: 'cover' }];

    return [
        { kind: 'rect', ...box, fill: '#f1f5f9', stroke: '#cbd5e1', line: 0.2 },
        { kind: 'text', x: box.x + box.width / 2, y: box.y + box.height / 2, text: input.text.photoWord, size: box.width * 0.18, color: '#64748b', align: 'center' },
    ];
}

/** The details written over the shop's own design. */
function overlay(input: CardInput): Shape[] {
    const { size, places, person, text } = input;
    const lines: Record<Exclude<PlaceKey, 'photo'>, string> = {
        name: person.name,
        roll: person.roll && `${text.rollLabel}: ${person.roll}`,
        group: person.group,
        extra: person.extra && `${text.extraLabel}: ${person.extra}`,
    };
    const shapes: Shape[] = [];
    if (input.background) shapes.push({ kind: 'image', x: 0, y: 0, ...size, picture: input.background, fit: 'cover' });
    if (places.photo.show) shapes.push(...photoShapes(input, photoBox(size, places.photo)));
    for (const key of ['name', 'roll', 'group', 'extra'] as const) {
        const place = places[key];
        if (!place.show) continue;
        shapes.push({
            kind: 'text', x: size.width * place.x, y: size.height * place.y, text: lines[key], size: size.height * place.size,
            color: ink, bold: key === 'name', align: 'center', max: size.width * 0.9,
        });
    }

    return shapes;
}

function identity({ text, person, color, logo, signature, ...input }: CardInput): Shape[] {
    const shapes: Shape[] = [{ kind: 'rect', x: 0, y: 0, width: 54, height: 13, fill: color }];
    if (logo) {
        shapes.push({ kind: 'rect', x: 2, y: 2.5, width: 8, height: 8, fill: '#ffffff', radius: 1 });
        shapes.push({ kind: 'image', x: 2.5, y: 3, width: 7, height: 7, picture: logo, fit: 'contain' });
    }
    shapes.push({ kind: 'text', x: logo ? 32 : 27, y: 6.5, text: text.org, size: 4.2, color: '#ffffff', bold: true, align: 'center', max: logo ? 41 : 50 });
    shapes.push(...photoShapes({ text, person, color, logo, signature, ...input }, { x: 16, y: 16, width: 22, height: 27.5 }));
    shapes.push({ kind: 'text', x: 27, y: 49, text: person.name, size: 4.6, color: ink, bold: true, align: 'center', max: 50 });
    const details = [person.roll && `${text.rollLabel}: ${person.roll}`, person.group].filter(Boolean).join(' · ');
    shapes.push({ kind: 'text', x: 27, y: 55.5, text: details, size: 3.2, color: soft, align: 'center', max: 50 });
    shapes.push({ kind: 'text', x: 27, y: 60.5, text: person.extra && `${text.extraLabel}: ${person.extra}`, size: 3.2, color: soft, align: 'center', max: 50 });
    if (signature) shapes.push({ kind: 'image', x: 31, y: 67.5, width: 20, height: 8.5, picture: signature, fit: 'contain' });
    shapes.push({ kind: 'line', x1: 31, y1: 76.5, x2: 51, y2: 76.5, stroke: soft, line: 0.2 });
    shapes.push({ kind: 'text', x: 41, y: 79, text: text.signer, size: 2.5, color: soft, align: 'center', max: 22 });
    shapes.push({ kind: 'rect', x: 0, y: 82.5, width: 54, height: 3.5, fill: color });
    shapes.push({ kind: 'rect', x: 0.1, y: 0.1, width: 53.8, height: 85.8, stroke: '#cbd5e1', line: 0.2 });

    return shapes;
}

function admit({ text, person, color, logo, signature, ...input }: CardInput): Shape[] {
    const shapes: Shape[] = [
        { kind: 'rect', x: 2, y: 2, width: 136, height: 93, stroke: color, line: 0.7 },
        { kind: 'text', x: 70, y: 11, text: text.org, size: 6, color, bold: true, align: 'center', max: logo ? 102 : 126 },
        { kind: 'rect', x: 25, y: 16.5, width: 90, height: 8, fill: color, radius: 4 },
        { kind: 'text', x: 70, y: 20.5, text: text.heading, size: 4, color: '#ffffff', bold: true, align: 'center', max: 84 },
    ];
    if (logo) shapes.push({ kind: 'image', x: 6, y: 5, width: 12, height: 12, picture: logo, fit: 'contain' });
    const rows = [
        [text.nameLabel, person.name], [text.rollLabel, person.roll], [text.groupLabel, person.group],
        [text.centreLabel, text.body], [text.extraLabel, person.extra],
    ].filter(([, value]) => value !== '');
    rows.forEach(([label, value], index) => {
        shapes.push({ kind: 'text', x: 9, y: 34 + index * 8.5, text: `${label}: ${value}`, size: 4.3, color: ink, bold: index === 0, max: 90 });
    });
    shapes.push(...photoShapes({ text, person, color, logo, signature, ...input }, { x: 105, y: 29, width: 27, height: 33.75 }));
    if (signature) shapes.push({ kind: 'image', x: 97, y: 74, width: 34, height: 10, picture: signature, fit: 'contain' });
    for (const [left, label] of [[9, text.secondSigner], [95, text.signer]] as const) {
        if (!label) continue;
        shapes.push({ kind: 'line', x1: left, y1: 85, x2: left + 36, y2: 85, stroke: soft, line: 0.2 });
        shapes.push({ kind: 'text', x: left + 18, y: 88.5, text: label, size: 3, color: soft, align: 'center', max: 36 });
    }

    return shapes;
}

function certificate({ text, person, color, logo, signature, photo }: CardInput): Shape[] {
    const shapes: Shape[] = [
        { kind: 'rect', x: 9, y: 9, width: 279, height: 192, stroke: color, line: 1.6 },
        { kind: 'rect', x: 12.5, y: 12.5, width: 272, height: 185, stroke: color, line: 0.5 },
        { kind: 'text', x: 148.5, y: 50, text: text.org, size: 11, color, bold: true, align: 'center', max: 250 },
        { kind: 'text', x: 148.5, y: 72, text: text.heading, size: 15, color: ink, bold: true, align: 'center', max: 250 },
        { kind: 'text', x: 148.5, y: 93, text: text.intro, size: 6, color: soft, align: 'center', max: 240 },
        { kind: 'text', x: 148.5, y: 108, text: person.name, size: 11, color: ink, bold: true, align: 'center', max: 250 },
        {
            kind: 'text', x: 148.5, y: 123, size: 5.6, color: soft, align: 'center', max: 250,
            text: [person.roll && `${text.rollLabel} ${person.roll}`, person.group, person.extra && `${text.extraLabel} ${person.extra}`].filter(Boolean).join(', '),
        },
        { kind: 'text', x: 148.5, y: 137, text: text.body, size: 6, color: soft, align: 'center', max: 230, lines: 3 },
        { kind: 'line', x1: 40, y1: 176, x2: 100, y2: 176, stroke: soft, line: 0.3 },
        { kind: 'text', x: 70, y: 182, text: text.dateWord, size: 5, color: soft, align: 'center' },
        { kind: 'line', x1: 197, y1: 176, x2: 257, y2: 176, stroke: soft, line: 0.3 },
        { kind: 'text', x: 227, y: 182, text: text.signer, size: 5, color: soft, align: 'center', max: 60 },
    ];
    if (logo) shapes.push({ kind: 'image', x: 136, y: 18, width: 25, height: 24, picture: logo, fit: 'contain' });
    if (signature) shapes.push({ kind: 'image', x: 200, y: 158, width: 54, height: 17, picture: signature, fit: 'contain' });
    if (photo) shapes.push({ kind: 'image', x: 244, y: 22, width: 26, height: 32.5, picture: photo, fit: 'cover' });

    return shapes;
}

export function cardShapes(input: CardInput): Shape[] {
    if (input.background) return overlay(input);
    const reference = cardSizes[input.kind];
    const draw = input.kind === 'id' ? identity : input.kind === 'admit' ? admit : certificate;

    return stretched(draw(input), reference, input.size);
}

/** The back of a card: the organisation's name over the lines typed for the back, or the shop's own back picture. */
export function backShapes(size: Size, color: string, org: string, lines: string, background: Picture | null): Shape[] {
    if (background) return [{ kind: 'image', x: 0, y: 0, ...size, picture: background, fit: 'cover' }];
    const unit = Math.min(size.width, size.height);
    const shapes: Shape[] = [
        { kind: 'rect', x: 0.1, y: 0.1, width: size.width - 0.2, height: size.height - 0.2, stroke: '#cbd5e1', line: 0.2 },
        { kind: 'rect', x: 0, y: 0, width: size.width, height: unit * 0.16, fill: color },
        { kind: 'text', x: size.width / 2, y: unit * 0.08, text: org, size: unit * 0.075, color: '#ffffff', bold: true, align: 'center', max: size.width * 0.92 },
    ];
    lines.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 8).forEach((line, index) => {
        shapes.push({ kind: 'text', x: size.width / 2, y: unit * 0.3 + index * unit * 0.1, text: line, size: unit * 0.06, color: ink, align: 'center', max: size.width * 0.9 });
    });

    return shapes;
}
