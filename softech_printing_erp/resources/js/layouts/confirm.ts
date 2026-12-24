/*
 * A question that can be asked from anywhere and answered later: `askConfirm('Archive this?')` resolves to true or
 * false once the person has chosen in the dialog (ConfirmHost). It replaces the browser's own confirm box, whose
 * buttons and look follow the browser's language and cannot be styled. Questions asked while one is open wait their turn.
 */

export type Question = { id: number; message: string; danger: boolean };
type Waiting = Question & { settle: (answer: boolean) => void };

const waiting: Waiting[] = [];
const listeners = new Set<() => void>();
let counter = 0;

function publish() {
    for (const listener of [...listeners]) listener();
}

/** Ask a yes or no question. `danger` is for questions about something that cannot easily be undone. */
export function askConfirm(message: string, options: { danger?: boolean } = {}): Promise<boolean> {
    return new Promise((settle) => {
        waiting.push({ id: ++counter, message, danger: options.danger ?? false, settle });
        publish();
    });
}

/** The question on screen now, the same object until it is answered. */
export function currentQuestion(): Question | null {
    return waiting[0] ?? null;
}

/** Answers the question on screen. Nothing happens when there is none. */
export function answerQuestion(answer: boolean): void {
    const first = waiting.shift();
    if (first === undefined) return;
    first.settle(answer);
    publish();
}

export function subscribeQuestions(listener: () => void): () => void {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}
