@props(['href', 'variant' => 'primary'])
@php
    $styles = [
        'primary' => 'bg-blue-700 text-white hover:bg-blue-800 focus-visible:outline-blue-700',
        'secondary' => 'border border-slate-300 bg-white text-slate-900 hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-blue-700',
        'light' => 'bg-white text-blue-900 hover:bg-blue-50 focus-visible:outline-white',
        'outline-light' => 'border border-white/50 text-white hover:bg-white/10 focus-visible:outline-white',
        'ghost' => 'text-slate-800 hover:bg-slate-100 focus-visible:outline-blue-700',
    ];
@endphp
<a href="{{ $href }}" {{ $attributes->class(['inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-6 py-2.5 font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2', $styles[$variant]]) }}>{{ $slot }}</a>
