import { router } from '@inertiajs/react';

/** What became of a message to the server: `refused` when it says no, which is not the same as not reaching it. */
export type Unsent = { refused: boolean; message: string | null };

/** Sends a count or a date to the server, and gives null when it was accepted. Never a voter. */
export function send(url: string, data: Record<string, string | number>): Promise<Unsent | null> {
    return new Promise((resolve) => {
        router.post(url, data, {
            preserveScroll: true, preserveState: true, only: ['batches'],
            onSuccess: () => resolve(null),
            onError: (errors) => resolve({ refused: true, message: Object.values(errors)[0] ?? null }),
            // The page says what happened in its own words, so the framework's error window is not shown.
            onHttpException: (response) => {
                resolve({ refused: response.status === 403 || response.status === 409, message: null });

                return false;
            },
            onNetworkError: () => {
                resolve({ refused: false, message: null });

                return false;
            },
            onFinish: () => resolve({ refused: false, message: null }),
        });
    });
}
