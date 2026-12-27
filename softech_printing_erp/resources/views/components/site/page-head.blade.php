@props(['title', 'lead' => null, 'width' => 'max-w-6xl'])
{{-- The top of an inner page: the header's navy carries on behind the title. Extra classes pad the bottom further. --}}
<div class="on-navy bg-blue-700 text-white">
    <div {{ $attributes->class(['mx-auto px-4 pt-6 sm:px-6 lg:pt-8', $width]) }}>
        <h1 class="text-4xl font-bold break-words sm:text-5xl">{{ $title }}</h1>
        @if ($lead !== null)
            <p class="mt-3 max-w-2xl text-lg text-blue-100">{{ $lead }}</p>
        @endif
    </div>
</div>
