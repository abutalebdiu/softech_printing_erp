const circle = (x: number, y: number) => `M${x + 2} ${y}a2 2 0 1 1-4 0 2 2 0 0 1 4 0z`;

const paths = {
    home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    idCard: `M3 6h18v12H3zM6 16c.6-2.2 5.4-2.2 6 0M14 10h4M14 14h4${circle(9, 11)}`,
    pen: 'M4 20h16M5 16l9-9 3 3-9 9H5z',
    image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',
    file: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
    clipboard: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M12 11v6M9 14h6',
    receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
    users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.5 3-5 6-5s6 1.5 6 5M17 11a2.5 2.5 0 1 0 0-5M17 15c2.5 0 4 1.3 4 4',
    wallet: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-3v3M16 14h3',
    chart: 'M4 20h16M7 20v-8M12 20V6M17 20v-5',
    sliders: `M4 6h5M13 6h7M4 12h9M17 12h3M4 18h3M11 18h9${circle(11, 6)}${circle(15, 12)}${circle(9, 18)}`,
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
    globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3z',
    menu: 'M4 6h16M4 12h16M4 18h16',
    close: 'M6 6l12 12M18 6L6 18',
    chevron: 'M6 9l6 6 6-6',
    logout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
    plus: 'M12 5v14M5 12h14',
    printer: 'M7 9V4h10v5M7 17H5v-6h14v6h-2M7 14h10v6H7z',
    download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5',
    help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01',
    check: 'M5 12l5 5 9-10',
    alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01',
    board: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z',
    list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10',
    qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h3v-3',
    cv: `M6 3h12v18H6zM9 15c.5-2 5.5-2 6 0M9 18h6${circle(12, 9)}`,
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
    rotate: 'M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5',
    back: 'M19 12H5M11 6l-6 6 6 6',
    forward: 'M5 12h14M13 6l6 6-6 6',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
    cover: 'M4 5h16v14H4zM7 10h10M7 12h10M7 14h10',
    send: 'M4 12l16-8-5 16-3.5-6.5zM11.5 13.5L20 4',
    eye: `M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z${circle(12, 12)}`,
    pin: `M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z${circle(12, 9.5)}`,
    upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
    ballot: 'M4 12h16v8H4zM8 12V4h8v8M10.5 8l1.3 1.3L14 7M8 16h8',
} as const;

export type IconName = keyof typeof paths;

export default function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
            <path d={paths[name]} />
        </svg>
    );
}
