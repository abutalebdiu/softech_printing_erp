/** A lighter shade of an ink: `strength` 1 is the ink itself, 0 is white. In one-colour printing it is a screen of that ink. */
export function tint(color: string, strength: number): string {
    const value = parseInt(color.slice(1), 16);
    const mixed = [16, 8, 0].map((shift) => Math.round(255 - (255 - (value >> shift & 255)) * strength));

    return '#' + mixed.map((part) => part.toString(16).padStart(2, '0')).join('');
}
