import type { SignatureFormat } from '../signature/raster';

export type FormTarget = { width: number; height: number; minKB: number | null; maxKB: number | null; format: SignatureFormat };
export type FormPresetId = 'jobTeletalk' | 'admissionCuet' | 'admissionDu' | 'visaUs';
export type FormPresetGroup = 'job' | 'admission' | 'visa';
export type FormPreset = { id: FormPresetId; group: FormPresetGroup; photo: FormTarget | null; signature: FormTarget | null };

/** The day the numbers below were compared with the published instructions they come from. */
export const presetsCheckedOn = '2026-12-23';

/**
 * Examples taken from published instructions, not rules. Every notice sets its own size and file limit, so the
 * pages show these numbers next to the form and tell people to match them with their own instructions.
 * The Teletalk figures come from a guide that quotes the 2023 Directorate General of Food circular; the other
 * three come from the CUET admission manual, the University of Dhaka postgraduate portal and the US State Department.
 */
export const formPresets: FormPreset[] = [
    {
        id: 'jobTeletalk', group: 'job',
        photo: { width: 300, height: 300, minKB: null, maxKB: 100, format: 'image/jpeg' },
        signature: { width: 300, height: 80, minKB: null, maxKB: 60, format: 'image/jpeg' },
    },
    {
        id: 'admissionCuet', group: 'admission',
        photo: { width: 300, height: 300, minKB: null, maxKB: 300, format: 'image/jpeg' },
        signature: { width: 300, height: 80, minKB: null, maxKB: 100, format: 'image/jpeg' },
    },
    {
        id: 'admissionDu', group: 'admission',
        photo: { width: 460, height: 600, minKB: 10, maxKB: 500, format: 'image/jpeg' },
        signature: { width: 300, height: 80, minKB: 5, maxKB: 500, format: 'image/jpeg' },
    },
    {
        id: 'visaUs', group: 'visa',
        photo: { width: 600, height: 600, minKB: null, maxKB: 240, format: 'image/jpeg' },
        signature: null,
    },
];

export const presetGroups: FormPresetGroup[] = ['job', 'admission', 'visa'];

export function presetsFor(kind: 'photo' | 'signature'): FormPreset[] {
    return formPresets.filter((preset) => preset[kind] !== null);
}
