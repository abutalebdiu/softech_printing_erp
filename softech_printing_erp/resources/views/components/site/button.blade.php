@props(['href', 'variant' => 'primary', 'big' => false, 'icon' => null])
@php
    // The same looks as buttonClass() in resources/js/layouts/ui.tsx. Marigold is for the one main action of a screen.
    $styles = [
        'accent' => 'bg-accent text-on-accent shadow-sm hover:bg-accent-strong',
        'primary' => 'bg-blue-700 text-white hover:bg-blue-800',
        'secondary' => 'border-2 border-line bg-white text-blue-800 hover:border-blue-700',
        'outline-light' => 'border-2 border-white/50 text-white hover:bg-white/10',
    ];
@endphp
<a href="{{ $href }}" {{ $attributes->class(['inline-flex items-center justify-center gap-2 rounded-control px-5 text-center font-bold', $big ? 'min-h-14 py-3 text-lg' : 'min-h-11 py-2.5', $styles[$variant]]) }}>@if ($icon)<x-site.icon :name="$icon" />@endif{{ $slot }}</a>
