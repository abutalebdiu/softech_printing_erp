import { Link } from '@inertiajs/react';
import { useEffect, useRef, type ComponentProps, type ReactNode, type RefObject, type SelectHTMLAttributes } from 'react';
import Icon, { type IconName } from '../shop/Icon';

/*
 * The shared building blocks. The look is a studio's delivery slip: white paper with a ruled edge, a perforated
 * (dashed) line under a heading, and a stamp for a status. Colours come from the tokens in app.css.
 */

export type ButtonVariant = 'accent' | 'primary' | 'secondary' | 'danger';

const buttonBase = 'min-h-11 rounded-control px-4 py-2.5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60';

const buttonVariant: Record<ButtonVariant, string> = {
    // Marigold is for the one main action of a screen.
    accent: 'bg-accent text-on-accent shadow-sm hover:bg-accent-strong',
    primary: 'bg-blue-700 text-white hover:bg-blue-800',
    secondary: 'border-2 border-line bg-white text-blue-800 hover:border-blue-700',
    danger: 'bg-red-700 text-white hover:bg-red-800',
};

/** The look of a button for something that has to be another element, such as a <Link>. It does not set the display. */
export function buttonClass(variant: ButtonVariant = 'primary'): string {
    return buttonBase + ' ' + buttonVariant[variant];
}

export function Button({ variant = 'primary', className = '', type = 'button', ...props }: ComponentProps<'button'> & { variant?: ButtonVariant }) {
    return <button type={type} className={'inline-flex items-center justify-center gap-2 ' + buttonClass(variant) + (className ? ' ' + className : '')} {...props} />;
}

/** A sheet of the slip: an optional heading above a perforated line, then the content. */
export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
    return (
        <section className={'rounded-card border border-line bg-white' + (className ? ' ' + className : '')}>
            {title !== undefined && (
                <header className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-dashed border-line px-4 py-3 sm:px-5">
                    <h2 className="min-w-0 break-words text-xl font-bold text-ink">{title}</h2>
                    {actions}
                </header>
            )}
            <div className="p-4 sm:p-5">{children}</div>
        </section>
    );
}

/** The look of a text field, a number field or a select, set under its label. */
export const fieldControl = 'mt-1 min-h-11 w-full rounded-control border border-field bg-white px-3 focus-visible:outline-2 focus-visible:outline-blue-700 aria-invalid:border-danger disabled:bg-slate-100';

/** A label, its field, and what is wrong with it. Give the field `fieldError(id, error)` so the two are linked. */
export function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
    return (
        <div>
            <label htmlFor={id} className="block font-medium">{label}</label>
            {hint && <p id={id + '-hint'} className="text-sm text-muted">{hint}</p>}
            {children}
            {error && <p id={id + '-error'} className="mt-1 text-sm text-danger" role="alert">{error}</p>}
        </div>
    );
}

export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
    return <select className={fieldControl + (className ? ' ' + className : '')} {...props} />;
}

export type NoticeTone = 'success' | 'error' | 'neutral';

const noticeTone: Record<NoticeTone, { role: 'status' | 'alert'; icon: IconName; style: string }> = {
    success: { role: 'status', icon: 'check', style: 'border-success/30 bg-success-tint text-success' },
    error: { role: 'alert', icon: 'alert', style: 'border-danger/30 bg-danger-tint text-danger' },
    neutral: { role: 'status', icon: 'info', style: 'border-line bg-carbon text-ink' },
};

/** A boxed message (an alert). Errors are announced at once; everything else politely (status). */
export function Notice({ tone, spaced = false, className = '', children }: { tone: NoticeTone; spaced?: boolean; className?: string; children: ReactNode }) {
    const { role, icon, style } = noticeTone[tone];

    return (
        <p role={role} className={[spaced ? 'mb-4' : '', 'flex items-start gap-2 rounded-control border p-3', style, className].filter(Boolean).join(' ')}>
            <Icon name={icon} className="mt-0.5 size-5 shrink-0" />
            <span className="min-w-0 break-words">{children}</span>
        </p>
    );
}

export type BadgeTone = 'neutral' | 'info' | 'success' | 'muted' | 'warning' | 'danger';

const badgeTone: Record<BadgeTone, string> = {
    neutral: 'bg-slate-100 text-slate-700',
    info: 'bg-blue-50 text-blue-800',
    success: 'bg-success-tint text-success',
    muted: 'bg-white text-slate-600',
    warning: 'bg-warning-tint text-warning',
    danger: 'bg-danger-tint text-danger',
};

/** The picture that goes with a tone, so a badge is not told apart by colour alone. The other tones have none. */
const badgeIcon: Partial<Record<BadgeTone, IconName>> = { success: 'check', warning: 'alert', danger: 'alert', info: 'info' };

/** A short status, like a stamp on a slip. The meaning is always carried by the text; icon and colour only help. */
export function StatusBadge({ tone, children, className = '' }: { tone: BadgeTone; children: ReactNode; className?: string }) {
    const icon = badgeIcon[tone];

    return (
        <span className={'inline-flex items-center gap-1.5 rounded-md border-2 border-current px-2.5 py-0.5 text-sm font-semibold ' + badgeTone[tone] + (className ? ' ' + className : '')}>
            {icon && <Icon name={icon} className="size-4 shrink-0" />}
            {children}
        </span>
    );
}

/** The look of one choice in a row of filter links. Give the chosen one `aria-current`. */
export const chipLink = 'inline-flex min-h-11 items-center rounded-full border-2 border-line bg-white px-4 font-semibold text-blue-800 hover:border-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 aria-[current]:border-blue-700 aria-[current]:bg-blue-700 aria-[current]:text-white';

/** A button or link label with a picture in front of it. The picture is decoration; the words say what it does. */
export function IconLabel({ icon, children }: { icon: IconName; children: ReactNode }) {
    return <span className="inline-flex items-center gap-2"><Icon name={icon} className="size-5 shrink-0" />{children}</span>;
}

/** What a list shows when there is nothing to list yet, with an optional way to start. */
export function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
    return (
        <div className="rounded-card border-2 border-dashed border-line bg-white p-5">
            <p className={action ? 'mb-3 text-muted' : 'text-muted'}>{message}</p>
            {action}
        </div>
    );
}

/** One figure with its name. `strong` marks the one figure of a group that matters most. */
export function StatCard({ label, value, href, data, strong = false }: { label: string; value: ReactNode; href?: string; data?: Record<string, string>; strong?: boolean }) {
    const style = 'block rounded-card border p-4 ' + (strong ? 'border-blue-700 bg-blue-700 text-white' : 'border-line bg-white text-ink');
    const body = (
        <>
            <span className={'block text-sm ' + (strong ? 'text-blue-100' : 'text-muted')}>{label}</span>
            <span className="wrap-anywhere mt-1 block text-xl font-bold tabular-nums sm:text-2xl">{value}</span>
        </>
    );

    return href
        ? <Link href={href} data={data} className={style + ' focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ' + (strong ? 'hover:bg-blue-800' : 'hover:border-blue-700')}>{body}</Link>
        : <div className={style}>{body}</div>;
}

/**
 * A native modal dialog. It opens when it is drawn and closes when it is taken away: the page behind cannot be used,
 * Escape and a click outside call `onClose`, and the focus goes back to where it was. `wide` is for something to look
 * at: it has no padding of its own, so only a click outside the content closes it.
 */
export function Dialog({ onClose, initialFocus, role, labelledBy, describedBy, wide = false, children }: {
    onClose: () => void; initialFocus?: RefObject<HTMLElement | null>; role?: 'alertdialog'; labelledBy: string; describedBy?: string; wide?: boolean; children: ReactNode;
}) {
    const dialog = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const element = dialog.current;
        if (element === null) return;
        const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (!element.open) element.showModal();
        initialFocus?.current?.focus();

        return () => {
            if (element.open) element.close();
            before?.focus();
        };
    }, [initialFocus]);

    return (
        <dialog ref={dialog} role={role} aria-labelledby={labelledBy} aria-describedby={describedBy}
            className={'m-auto rounded-card border border-line bg-white text-ink shadow-xl backdrop:bg-blue-950/50 ' + (wide ? 'w-[min(96vw,48rem)] p-0' : 'w-[min(92vw,26rem)] p-5')}
            onCancel={(event) => {
                event.preventDefault();
                onClose();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}>
            {children}
        </dialog>
    );
}
