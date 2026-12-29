@props(['name'])
@php
    $circle = fn (int $x, int $y): string => 'M'.($x + 2).' '.$y.'a2 2 0 1 1-4 0 2 2 0 0 1 4 0z';
    $paths = [
        'camera' => 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
        'idCard' => 'M3 6h18v12H3zM6 16c.6-2.2 5.4-2.2 6 0M14 10h4M14 14h4'.$circle(9, 11),
        'pen' => 'M4 20h16M5 16l9-9 3 3-9 9H5z',
        'cv' => 'M6 3h12v18H6zM9.5 10.5h5M9.5 14h5M9.5 17.5h3M12 6.2a1.3 1.3 0 1 0 0 .01',
        'image' => 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',
        'file' => 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
        'scan' => 'M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M7 12h10',
        'qr' => 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z',
        'check' => 'M5 12.5l4.5 4.5L19 7.5',
        'chevron' => 'M6 9l6 6 6-6',
        'arrow' => 'M5 12h14M13 6l6 6-6 6',
        'menu' => 'M4 6h16M4 12h16M4 18h16',
        'back' => 'M19 12H5M11 6l-6 6 6 6',
        'home' => 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
        'grid' => 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
        'globe' => 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3z',
        'help' => 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01',
        'login' => 'M14 4h5v16h-5M9 8l4 4-4 4M13 12H3',
        'userPlus' => 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.5 3-5 6-5s6 1.5 6 5M18 8v6M15 11h6',
        'tag' => 'M3 12V4h8l10 10-8 8zM7.5 7.5h.01',
        'close' => 'M6 6l12 12M18 6L6 18',
        'search' => 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5',
        'phone' => 'M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4c0 1-1 2-2 2C10 21 3 14 3 6c0-1 1-2 2-2z',
        'clock' => 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
        'clipboard' => 'M9 4h6v3H9zM7 5H5v16h14V5h-2M9 12h6M9 16h4',
        'receipt' => 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
        'wallet' => 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-3v3M16 14h3',
        'chart' => 'M4 20h16M7 20v-8M12 20V6M17 20v-5',
        'printer' => 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z',
        'users' => 'M2.5 20a6.5 6.5 0 0 1 13 0M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.5a5.5 5.5 0 0 1 3.5 5.5'.$circle(9, 8),
    ];
@endphp
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" {{ $attributes->class(['size-5']) }}><path d="{{ $paths[$name] }}"/></svg>
