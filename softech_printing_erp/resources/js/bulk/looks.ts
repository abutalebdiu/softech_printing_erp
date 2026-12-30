/*
 * Six looks for each kind of card. Each is drawn for the kind's own size, says the same things as the others and
 * takes its shades from the one colour chosen.
 */
import type { Picture, Shape } from '../press/draw';
import { area, box, curve, outline, rule, say } from '../press/shapes.ts';
import { tint } from '../press/tint.ts';
import type { CardInput, CardKind } from './design';
import { ink, photoShapes, soft } from './parts.ts';

export const cardStyles = ['classic', 'wave', 'side', 'slant', 'frame', 'clean'] as const;
export type CardStyle = (typeof cardStyles)[number];

type Look = (input: CardInput) => Shape[];

const white = '#ffffff';
const edge = '#cbd5e1';

const picture = (value: Picture, x: number, y: number, width: number, height: number): Shape => ({ kind: 'image', x, y, width, height, picture: value, fit: 'contain' });

/** The logo on a white patch, so that it reads on any ground. */
function badge(logo: Picture | null, x: number, y: number, side: number, radius = 1): Shape[] {
    if (!logo) return [];
    const inset = radius * 2 >= side ? side * 0.12 : 0.5;

    return [box(x, y, side, side, white, radius), picture(logo, x + inset, y + inset, side - 2 * inset, side - 2 * inset)];
}

/** A signature over a line, with the post of who signs under it. `centre` is the middle of the line. */
function signing(signature: Picture | null, label: string, centre: number, y: number, width: number, height: number, size: number): Shape[] {
    if (!label) return [];
    const shapes: Shape[] = [rule(centre - width / 2, y, centre + width / 2, y, soft), say(centre, y + size, label, size, soft, { max: width })];
    if (signature) shapes.push(picture(signature, centre - width / 2, y - height - 0.5, width, height));

    return shapes;
}

const extraOf = ({ person, text }: CardInput) => person.extra && `${text.extraLabel}: ${person.extra}`;
const detailsOf = ({ person, text }: CardInput) => [person.roll && `${text.rollLabel}: ${person.roll}`, person.group].filter(Boolean).join(' · ');

/** The name of an ID card's holder with the two lines under it. */
const holder = (input: CardInput, centre: number, y: number, max: number): Shape[] => [
    say(centre, y, input.person.name, 4.6, ink, { bold: true, max }),
    say(centre, y + 6.5, detailsOf(input), 3.2, soft, { max }),
    say(centre, y + 11.5, extraOf(input), 3.2, soft, { max }),
];

/* ID cards, 54 × 86. */

const idOrg = (input: CardInput, y: number, size: number, color: string, centre: number, max: number): Shape =>
    say(centre, y, input.text.org, size, color, { bold: true, max });

const idLooks: Record<CardStyle, Look> = {
    classic: (input) => [
        box(0, 0, 54, 13, input.color),
        ...badge(input.logo, 2, 2.5, 8),
        idOrg(input, 6.5, 4.2, white, input.logo ? 32 : 27, input.logo ? 41 : 50),
        ...photoShapes(input, { x: 16, y: 16, width: 22, height: 27.5 }),
        ...holder(input, 27, 49, 50),
        ...signing(input.signature, input.text.signer, 41, 76.5, 20, 8.5, 2.5),
        box(0, 82.5, 54, 3.5, input.color),
        outline(0.1, 0.1, 53.8, 85.8, edge, 0.2),
    ],
    wave: (input) => [
        area(tint(input.color, 0.35), [0, 0], [54, 0], ...curve([54, 25], [0, 31], 4)),
        area(input.color, [0, 0], [54, 0], ...curve([54, 21], [0, 28], 4)),
        ...badge(input.logo, 2, 2, 8, 4),
        idOrg(input, 6, 4, white, input.logo ? 32 : 27, input.logo ? 41 : 50),
        box(14, 12, 26, 26, white, 13),
        ...photoShapes(input, { x: 15, y: 13, width: 24, height: 24 }, 12),
        ...holder(input, 27, 44.5, 50),
        ...signing(input.signature, input.text.signer, 41, 73, 20, 8, 2.5),
        area(input.color, ...curve([0, 80], [54, 82], 2), [54, 86], [0, 86]),
        outline(0.1, 0.1, 53.8, 85.8, edge, 0.2),
    ],
    side: (input) => [
        box(0, 0, 9, 86, input.color),
        box(9, 0, 1.5, 86, tint(input.color, 0.35)),
        ...badge(input.logo, 1, 3, 7),
        idOrg(input, 8, 4, input.color, 32.25, 41),
        ...photoShapes(input, { x: 21.25, y: 15, width: 22, height: 27.5 }),
        ...holder(input, 32.25, 49, 41),
        ...signing(input.signature, input.text.signer, 39, 76.5, 20, 8.5, 2.5),
        outline(0.1, 0.1, 53.8, 85.8, edge, 0.2),
    ],
    slant: (input) => [
        area(tint(input.color, 0.35), [0, 0], [54, 0], [54, 18], [0, 34]),
        area(input.color, [0, 0], [54, 0], [54, 14], [0, 30]),
        ...badge(input.logo, 2, 2, 8),
        idOrg(input, 6.5, 4, white, input.logo ? 32 : 27, input.logo ? 41 : 50),
        box(15, 17, 24, 29.5, white),
        ...photoShapes(input, { x: 16, y: 18, width: 22, height: 27.5 }),
        ...holder(input, 27, 52, 50),
        area(tint(input.color, 0.25), [54, 68], [54, 86], [32, 86]),
        area(input.color, [54, 76], [54, 86], [42, 86]),
        ...signing(input.signature, input.text.signer, 14, 76.5, 20, 8, 2.5),
        outline(0.1, 0.1, 53.8, 85.8, edge, 0.2),
    ],
    frame: (input) => [
        box(0, 0, 54, 86, input.color),
        box(3, 14, 48, 69, white, 3),
        ...badge(input.logo, 3, 3, 8),
        idOrg(input, 7, 4.2, white, input.logo ? 32.5 : 27, input.logo ? 39 : 48),
        ...photoShapes(input, { x: 16, y: 18, width: 22, height: 27.5 }),
        ...holder(input, 27, 51, 44),
        ...signing(input.signature, input.text.signer, 37, 75.5, 20, 8, 2.5),
    ],
    clean: (input) => [
        outline(1.5, 1.5, 51, 83, input.color, 0.6, 3),
        ...badge(input.logo, 23, 4, 8),
        idOrg(input, input.logo ? 15.5 : 10, 4, input.color, 27, 46),
        box(14.5, 19, 25, 25, input.color, 12.5),
        box(15.3, 19.8, 23.4, 23.4, white, 11.7),
        ...photoShapes(input, { x: 16, y: 20.5, width: 22, height: 22 }, 11),
        box(6, 47, 42, 7.5, input.color, 3.75),
        say(27, 50.75, input.person.name, 4.2, white, { bold: true, max: 38 }),
        say(27, 60, detailsOf(input), 3.2, soft, { max: 46 }),
        say(27, 65, extraOf(input), 3.2, soft, { max: 46 }),
        ...signing(input.signature, input.text.signer, 39, 76.5, 20, 8, 2.5),
    ],
};

/* Admit cards, 140 × 97. */

/** The lines of an admit card that have something to say. */
const admitRows = ({ person, text }: CardInput): [string, string][] => ([
    [text.nameLabel, person.name], [text.rollLabel, person.roll], [text.groupLabel, person.group],
    [text.centreLabel, text.body], [text.extraLabel, person.extra],
] as [string, string][]).filter(([, value]) => value !== '');

const admitList = (input: CardInput, x: number, top: number, step: number, max: number): Shape[] =>
    admitRows(input).map(([label, value], index) => say(x, top + index * step, `${label}: ${value}`, 4.3, ink, { align: 'left', bold: index === 0, max }));

/** The second signer, who signs by hand, on the left and the signer on the right. */
const admitSigning = (input: CardInput, left: number, right: number, y: number): Shape[] => [
    ...signing(null, input.text.secondSigner, left, y, 36, 10, 3),
    ...signing(input.signature, input.text.signer, right, y, 36, 10, 3),
];

const admitPhoto = (input: CardInput, y: number) => photoShapes(input, { x: 105, y, width: 27, height: 33.75 });

const admitLooks: Record<CardStyle, Look> = {
    classic: (input) => [
        outline(2, 2, 136, 93, input.color, 0.7),
        say(70, 11, input.text.org, 6, input.color, { bold: true, max: input.logo ? 102 : 126 }),
        box(25, 16.5, 90, 8, input.color, 4),
        say(70, 20.5, input.text.heading, 4, white, { bold: true, max: 84 }),
        ...(input.logo ? [picture(input.logo, 6, 5, 12, 12)] : []),
        ...admitList(input, 9, 34, 8.5, 90),
        ...admitPhoto(input, 29),
        ...admitSigning(input, 27, 113, 85),
    ],
    wave: (input) => [
        area(tint(input.color, 0.35), [0, 0], [140, 0], ...curve([140, 24], [0, 29], 4)),
        area(input.color, [0, 0], [140, 0], ...curve([140, 20], [0, 25], 4)),
        ...badge(input.logo, 5, 4, 13, 6.5),
        say(input.logo ? 78 : 70, 10.5, input.text.org, 6, white, { bold: true, max: input.logo ? 112 : 130 }),
        say(70, 34, input.text.heading, 4.4, input.color, { bold: true, max: 130 }),
        ...admitList(input, 9, 42, 8, 90),
        ...admitPhoto(input, 40),
        ...admitSigning(input, 27, 113, 88.5),
        box(0, 94.5, 140, 2.5, input.color),
        outline(0.1, 0.1, 139.8, 96.8, edge, 0.2),
    ],
    side: (input) => [
        box(0, 0, 22, 97, input.color),
        box(22, 0, 2, 97, tint(input.color, 0.35)),
        ...badge(input.logo, 4, 6, 14, 7),
        say(82, 10, input.text.org, 6, input.color, { bold: true, max: 108 }),
        box(41, 16, 82, 8, tint(input.color, 0.14), 4),
        say(82, 20, input.text.heading, 4, input.color, { bold: true, max: 78 }),
        ...admitList(input, 29, 34, 8.5, 72),
        ...admitPhoto(input, 29),
        ...admitSigning(input, 47, 113, 85),
        outline(0.1, 0.1, 139.8, 96.8, edge, 0.2),
    ],
    slant: (input) => [
        area(tint(input.color, 0.35), [0, 0], [40, 0], [0, 30]),
        area(input.color, [0, 0], [30, 0], [0, 22]),
        area(tint(input.color, 0.35), [140, 97], [110, 97], [140, 73]),
        area(input.color, [140, 97], [120, 97], [140, 81]),
        outline(0.3, 0.3, 139.4, 96.4, input.color, 0.3),
        say(input.logo ? 78 : 70, 11, input.text.org, 6, input.color, { bold: true, max: input.logo ? 104 : 110 }),
        box(25, 16.5, 90, 8, input.color, 1),
        say(70, 20.5, input.text.heading, 4, white, { bold: true, max: 84 }),
        ...badge(input.logo, 5, 4, 13),
        ...admitList(input, 9, 34, 8.5, 90),
        ...admitPhoto(input, 29),
        ...admitSigning(input, 27, 88, 85),
    ],
    frame: (input) => [
        outline(2, 2, 136, 93, input.color, 0.8),
        outline(3.5, 3.5, 133, 90, input.color, 0.25),
        box(5, 5, 130, 20, tint(input.color, 0.12)),
        ...(input.logo ? [picture(input.logo, 8, 8, 14, 14)] : []),
        say(70, 11.5, input.text.org, 5.6, input.color, { bold: true, max: input.logo ? 96 : 122 }),
        say(70, 19.5, input.text.heading, 4, ink, { bold: true, max: input.logo ? 96 : 122 }),
        ...admitRows(input).flatMap(([label, value], index): Shape[] => {
            const y = 29 + index * 8.4;

            return [
                box(9, y, 28, 8.4, tint(input.color, 0.12)),
                outline(9, y, 90, 8.4, tint(input.color, 0.5), 0.2),
                say(11, y + 4.2, label, 3.6, ink, { align: 'left', max: 25 }),
                say(39, y + 4.2, value, 3.8, ink, { align: 'left', bold: index === 0, max: 58 }),
            ];
        }),
        ...admitPhoto(input, 29),
        ...admitSigning(input, 27, 113, 85),
    ],
    clean: (input) => [
        box(0, 0, 140, 3, input.color),
        ...(input.logo ? [picture(input.logo, 8, 7, 13, 13)] : []),
        say(input.logo ? 25 : 9, 11, input.text.org, 6, input.color, { align: 'left', bold: true, max: input.logo ? 106 : 122 }),
        say(input.logo ? 25 : 9, 18.5, input.text.heading, 4, ink, { align: 'left', max: input.logo ? 106 : 122 }),
        rule(9, 24, 131, 24, input.color, 0.5),
        ...admitList(input, 9, 33, 8.5, 90),
        ...admitPhoto(input, 29),
        ...admitSigning(input, 27, 113, 85),
        box(0, 94, 140, 3, input.color),
    ],
};

/* Certificates, 297 × 210. */

const detailLine = ({ person, text }: CardInput) =>
    [person.roll && `${text.rollLabel} ${person.roll}`, person.group, person.extra && `${text.extraLabel} ${person.extra}`].filter(Boolean).join(', ');

/** The sentence about the person, from "this is to certify" to the reason, centred on `centre`. */
const citation = (input: CardInput, centre: number, max: number): Shape[] => [
    say(centre, 93, input.text.intro, 6, soft, { max }),
    say(centre, 108, input.person.name, 11, ink, { bold: true, max }),
    say(centre, 123, detailLine(input), 5.6, soft, { max }),
    say(centre, 137, input.text.body, 6, soft, { max: max - 20, lines: 3 }),
];

const certificateSigning = (input: CardInput, date: number, signer: number): Shape[] => [
    ...signing(null, input.text.dateWord, date, 176, 60, 17, 5),
    ...signing(input.signature, input.text.signer, signer, 176, 60, 17, 5),
];

const headline = (input: CardInput, centre: number, orgY: number, headingY: number, max: number): Shape[] => [
    say(centre, orgY, input.text.org, 11, input.color, { bold: true, max }),
    say(centre, headingY, input.text.heading, 15, ink, { bold: true, max }),
];

const topLogo = (input: CardInput): Shape[] => input.logo ? [picture(input.logo, 136, 18, 25, 24)] : [];
const cornerPhoto = (input: CardInput, x: number, y: number): Shape[] =>
    input.photo ? [{ kind: 'image', x, y, width: 26, height: 32.5, picture: input.photo, fit: 'cover' }] : [];

const certificateLooks: Record<CardStyle, Look> = {
    classic: (input) => [
        outline(9, 9, 279, 192, input.color, 1.6),
        outline(12.5, 12.5, 272, 185, input.color, 0.5),
        ...headline(input, 148.5, 50, 72, 250),
        ...citation(input, 148.5, 250),
        ...certificateSigning(input, 70, 227),
        ...topLogo(input),
        ...cornerPhoto(input, 244, 22),
    ],
    wave: (input) => [
        area(tint(input.color, 0.3), [0, 0], [297, 0], ...curve([297, 36], [0, 54], 10)),
        area(input.color, [0, 0], [297, 0], ...curve([297, 30], [0, 46], 10)),
        say(148.5, 18, input.text.org, 11, white, { bold: true, max: 220 }),
        ...badge(input.logo, 134.5, 30, 28, 14),
        say(148.5, 74, input.text.heading, 15, ink, { bold: true, max: 250 }),
        ...citation(input, 148.5, 250),
        ...certificateSigning(input, 70, 227),
        area(input.color, ...curve([0, 196], [297, 190], 6), [297, 210], [0, 210]),
        ...(input.photo ? [box(262, 7, 28, 34.5, white), ...cornerPhoto(input, 263, 8)] : []),
    ],
    side: (input) => [
        box(0, 0, 52, 210, input.color),
        box(52, 0, 4, 210, tint(input.color, 0.35)),
        ...badge(input.logo, 11, 20, 30, 15),
        ...headline(input, 176.5, 44, 70, 220),
        ...citation(input, 176.5, 220),
        ...certificateSigning(input, 106, 247),
        ...(input.photo ? [box(12, 148, 28, 34.5, white), ...cornerPhoto(input, 13, 149)] : []),
    ],
    slant: (input) => [
        area(tint(input.color, 0.35), [0, 0], [84, 0], [0, 84]),
        area(input.color, [0, 0], [62, 0], [0, 62]),
        area(tint(input.color, 0.35), [297, 210], [229, 210], [297, 142]),
        area(input.color, [297, 210], [249, 210], [297, 162]),
        outline(6, 6, 285, 198, input.color, 0.6),
        ...headline(input, 148.5, 52, 74, 190),
        ...citation(input, 148.5, 230),
        ...certificateSigning(input, 80, 210),
        ...topLogo(input),
        ...cornerPhoto(input, 252, 16),
    ],
    frame: (input) => [
        outline(7, 7, 283, 196, input.color, 2.5),
        outline(11.5, 11.5, 274, 187, input.color, 0.4),
        outline(13.5, 13.5, 270, 183, input.color, 0.4),
        ...[[11.5, 11.5], [277.5, 11.5], [11.5, 190.5], [277.5, 190.5]].map(([x, y]) => box(x, y, 8, 8, input.color)),
        ...headline(input, 148.5, 52, 74, 240),
        ...citation(input, 148.5, 240),
        ...certificateSigning(input, 70, 227),
        ...topLogo(input),
        ...cornerPhoto(input, 244, 24),
    ],
    clean: (input) => [
        box(20, 40, 3, 104, input.color),
        ...(input.logo ? [picture(input.logo, 30, 12, 22, 22)] : []),
        say(30, 46, input.text.org, 11, input.color, { align: 'left', bold: true, max: 200 }),
        say(30, 68, input.text.heading, 18, ink, { align: 'left', bold: true, max: 200 }),
        say(30, 92, input.text.intro, 6, soft, { align: 'left', max: 220 }),
        say(30, 108, input.person.name, 13, ink, { align: 'left', bold: true, max: 220 }),
        rule(30, 118, 200, 118, input.color, 0.6),
        say(30, 128, detailLine(input), 5.6, soft, { align: 'left', max: 220 }),
        say(30, 141, input.text.body, 6, soft, { align: 'left', max: 220, lines: 3 }),
        ...certificateSigning(input, 60, 227),
        box(0, 204, 297, 6, input.color),
        ...cornerPhoto(input, 244, 30),
    ],
};

export const looks: Record<CardKind, Record<CardStyle, Look>> = { id: idLooks, admit: admitLooks, certificate: certificateLooks };
