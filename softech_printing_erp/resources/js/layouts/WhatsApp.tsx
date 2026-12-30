/** WhatsApp's mark: a speech bubble with a handset in it. Drawn in the colour of the text around it. */
export function WhatsAppMark({ className = 'size-6' }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
            <path d="M3.4 20.6l1.24-4.35A8.5 8.5 0 1 1 8.41 19.7z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <path fill="currentColor" d="M9.3 7.7c.3-.1.7-.1.9.2l1 2.3c.1.2 0 .4-.1.6l-.5.6c-.1.2-.1.3 0 .5.7 1.3 1.8 2.3 3.1 2.9.2.1.4.1.5-.1l.7-.8c.1-.2.3-.2.5-.1l2.1 1c.2.1.3.2.3.4 0 1-.8 1.9-1.9 2-2.1.2-6-1.5-7.7-5-.7-1.6-.3-3.6 1.1-4.5z" />
        </svg>
    );
}

/** The round button in the corner of the website's pages that opens a chat with support. */
export function WhatsAppFloat({ href, label }: { href: string; label: string }) {
    return (
        <a href={href} target="_blank" rel="noopener" aria-label={label} title={label}
            className="fixed right-4 bottom-4 z-40 inline-flex size-14 items-center justify-center rounded-full bg-whatsapp text-white shadow-lift hover:bg-whatsapp-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 print:hidden">
            <WhatsAppMark className="size-8" />
        </a>
    );
}
