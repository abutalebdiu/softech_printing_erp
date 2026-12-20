// QR Model 2 block parameters for medium error correction, versions 1–19.
const eccBytes = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26];
const blockCounts = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14];
const masks = [
    (x: number, y: number) => (x + y) % 2 === 0,
    (_x: number, y: number) => y % 2 === 0,
    (x: number) => x % 3 === 0,
    (x: number, y: number) => (x + y) % 3 === 0,
    (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x: number, y: number) => (x * y) % 2 + (x * y) % 3 === 0,
    (x: number, y: number) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
    (x: number, y: number) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

function totalBytes(version: number) {
    const alignmentCount = Math.floor(version / 7) + 2;
    const alignmentArea = version === 1 ? 0 : 25 * alignmentCount ** 2 - 10 * alignmentCount - 55;
    const versionArea = version < 7 ? 0 : 36;
    const modules = 16 * version ** 2 + 128 * version + 64 - alignmentArea - versionArea;
    return Math.floor(modules / 8);
}

function appendBits(bits: number[], value: number, length: number) {
    for (let shift = length - 1; shift >= 0; shift--) {
        bits.push((value >>> shift) & 1);
    }
}

function dataBytes(bytes: Uint8Array, capacity: number, countBits: number, utf8: boolean) {
    const bits: number[] = [];
    if (utf8) {
        appendBits(bits, 7, 4); // Extended Channel Interpretation mode.
        appendBits(bits, 26, 8); // UTF-8 assignment.
    }
    appendBits(bits, 4, 4); // Byte mode.
    appendBits(bits, bytes.length, countBits);
    for (const byte of bytes) appendBits(bits, byte, 8);
    appendBits(bits, 0, Math.min(4, capacity * 8 - bits.length));
    appendBits(bits, 0, (8 - bits.length % 8) % 8);

    const packed = new Uint8Array(capacity);
    for (let index = 0; index < bits.length; index++) {
        packed[index >>> 3] |= bits[index] << (7 - (index & 7));
    }
    for (let index = bits.length / 8; index < capacity; index++) {
        packed[index] = (index - bits.length / 8) % 2 === 0 ? 0xec : 0x11;
    }
    return packed;
}

function fieldProduct(left: number, right: number) {
    let result = 0;
    while (right) {
        if (right & 1) result ^= left;
        left <<= 1;
        if (left & 256) left ^= 0x11d;
        right >>>= 1;
    }
    return result;
}

function reedSolomonPolynomial(degree: number) {
    let polynomial = Uint8Array.of(1);
    let root = 1;
    for (let term = 0; term < degree; term++) {
        const next = new Uint8Array(polynomial.length + 1);
        polynomial.forEach((coefficient, index) => {
            next[index] ^= coefficient;
            next[index + 1] ^= fieldProduct(coefficient, root);
        });
        polynomial = next;
        root = fieldProduct(root, 2);
    }
    return polynomial;
}

function interleave(data: Uint8Array, blockCount: number, parityBytes: number) {
    const polynomial = reedSolomonPolynomial(parityBytes);
    const shortLength = Math.floor(data.length / blockCount);
    const shortBlocks = blockCount - data.length % blockCount;
    let offset = 0;
    const blocks = Array.from({ length: blockCount }, (_, index) => {
        const size = shortLength + Number(index >= shortBlocks);
        const block = data.subarray(offset, offset + size);
        offset += size;
        const remainder = new Uint8Array(size + parityBytes);
        remainder.set(block);
        for (let position = 0; position < size; position++) {
            const lead = remainder[position];
            for (let term = 1; term < polynomial.length; term++) {
                remainder[position + term] ^= fieldProduct(lead, polynomial[term]);
            }
        }
        return { block, parity: remainder.subarray(size) };
    });
    const result: number[] = [];
    for (let index = 0; index <= shortLength; index++) {
        for (const { block } of blocks) if (index < block.length) result.push(block[index]);
    }
    for (let index = 0; index < parityBytes; index++) {
        for (const { parity } of blocks) result.push(parity[index]);
    }
    return result;
}

function bch(value: number, generator: number, degree: number) {
    const original = value << degree;
    let remainder = original;
    for (let shift = 31 - Math.clz32(original) - degree; shift >= 0; shift--) {
        if ((remainder >>> (shift + degree)) & 1) remainder ^= generator << shift;
    }
    return original | remainder;
}

function writeFormat(grid: number[][], mask: number) {
    const edge = grid.length - 1;
    const value = bch(mask, 0x537, 10) ^ 0x5412; // Error correction level M has format bits 00.
    const nearFinder = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8],
        [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
    nearFinder.forEach(([x, y], index) => {
        const bit = (value >>> index) & 1;
        grid[y][x] = bit;
        if (index < 8) grid[8][edge - index] = bit;
        else grid[edge - (14 - index)][8] = bit;
    });
    grid[edge - 7][8] = 1;
}

function structure(version: number) {
    const size = 17 + 4 * version;
    const grid = Array.from({ length: size }, () => Array<number>(size).fill(-1));
    for (let index = 0; index < size; index++) {
        grid[index][6] = grid[6][index] = (index + 1) % 2;
    }
    for (const [centerX, centerY] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
        for (let y = Math.max(0, centerY - 4); y <= Math.min(size - 1, centerY + 4); y++) {
            for (let x = Math.max(0, centerX - 4); x <= Math.min(size - 1, centerX + 4); x++) {
                const ring = Math.max(Math.abs(x - centerX), Math.abs(y - centerY));
                grid[y][x] = Number(ring !== 2 && ring !== 4);
            }
        }
    }
    if (version > 1) {
        const count = Math.floor(version / 7) + 2;
        const step = 2 * Math.floor((8 * version + 3 * count + 5) / (4 * count - 4));
        const centers = [6, ...Array.from({ length: count - 1 }, (_, index) => size - 7 - step * (count - 2 - index))];
        for (const y of centers) {
            for (const x of centers) {
                if ((x === 6 && (y === 6 || y === size - 7)) || (x === size - 7 && y === 6)) continue;
                for (let dy = -2; dy <= 2; dy++) {
                    for (let dx = -2; dx <= 2; dx++) {
                        grid[y + dy][x + dx] = Number(Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
                    }
                }
            }
        }
    }
    writeFormat(grid, 0);
    if (version >= 7) {
        const value = bch(version, 0x1f25, 12);
        for (let index = 0; index < 18; index++) {
            const x = size - 11 + index % 3;
            const y = Math.floor(index / 3);
            grid[y][x] = grid[x][y] = (value >>> index) & 1;
        }
    }
    return grid;
}

function dataPositions(grid: number[][]) {
    const positions: [number, number][] = [];
    const size = grid.length;
    let upwards = true;
    for (let right = size - 1; right > 0; right -= 2) {
        if (right === 6) right--;
        for (let row = 0; row < size; row++) {
            const y = upwards ? size - 1 - row : row;
            for (const x of [right, right - 1]) {
                if (grid[y][x] === -1) positions.push([x, y]);
            }
        }
        upwards = !upwards;
    }
    return positions;
}

function linePenalty(line: number[]) {
    let score = 0;
    let run = 1;
    for (let index = 1; index < line.length; index++) {
        run = line[index] === line[index - 1] ? run + 1 : 1;
        if (run >= 5) score += run === 5 ? 3 : 1;
    }
    const padded = '0000' + line.join('') + '0000';
    for (let index = 0; index <= padded.length - 11; index++) {
        if (padded.startsWith('00001011101', index) || padded.startsWith('10111010000', index)) score += 40;
    }
    return score;
}

function maskPenalty(grid: number[][]) {
    let score = 0;
    let dark = 0;
    grid.forEach((row, y) => {
        score += linePenalty(row) + linePenalty(grid.map((otherRow) => otherRow[y]));
        row.forEach((value, x) => {
            dark += value;
            if (x && y && value === row[x - 1] && value === grid[y - 1][x] && value === grid[y - 1][x - 1]) score += 3;
        });
    });
    return score + 10 * Math.floor(Math.abs(100 * dark / grid.length ** 2 - 50) / 5);
}

export function qrModules(text: string): number[][] {
    const bytes = new TextEncoder().encode(text);
    const utf8 = bytes.some((byte) => byte >= 128);
    const version = eccBytes.findIndex((ecc, index) => {
        if (!index) return false;
        const capacity = totalBytes(index) - ecc * blockCounts[index];
        return capacity * 8 >= bytes.length * 8 + (index < 10 ? 12 : 20) + (utf8 ? 12 : 0);
    });
    if (version < 1) throw new RangeError('QR capacity');
    const capacity = totalBytes(version) - eccBytes[version] * blockCounts[version];
    const codewords = interleave(dataBytes(bytes, capacity, version < 10 ? 8 : 16, utf8), blockCounts[version], eccBytes[version]);
    const base = structure(version);
    const positions = dataPositions(base);
    let best = { score: Infinity, grid: base };
    masks.forEach((mask, index) => {
        const grid = base.map((row) => row.slice());
        positions.forEach(([x, y], position) => {
            const bit = ((codewords[position >>> 3] ?? 0) >>> (7 - position % 8)) & 1;
            grid[y][x] = bit ^ Number(mask(x, y));
        });
        writeFormat(grid, index);
        const score = maskPenalty(grid);
        if (score < best.score) best = { score, grid };
    });
    return best.grid;
}
