/*
 * What an ID card, an admit card and a certificate look like, as shapes. Each design is drawn for a reference size and
 * stretched to the size asked for. With the shop's own background picture only the person's details are written, at
 * places the person can move.
 */
import type { Picture, Shape } from '../press/draw';
import { stretched } from '../press/stretch.ts';
import type { Person } from './csv.ts';
import { looks, type CardStyle } from './looks.ts';
import { ink, photoShapes } from './parts.ts';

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
    /** Which of the ready-made looks. */
    style: CardStyle;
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

export const photoRatio = 1.25;

/** The box a person's photo takes: the width comes from the place, the height is 4:5 of it. */
export function photoBox(size: Size, place: Place): { x: number; y: number; width: number; height: number } {
    const width = size.width * place.size;

    return { x: size.width * place.x, y: size.height * place.y, width, height: width * photoRatio };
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

export function cardShapes(input: CardInput): Shape[] {
    if (input.background) return overlay(input);
    return stretched(looks[input.kind][input.style](input), cardSizes[input.kind], input.size);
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
