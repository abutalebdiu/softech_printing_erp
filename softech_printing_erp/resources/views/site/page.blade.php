@extends('site.layout')

@section('content')
    <article lang="{{ $page['lang'] }}" class="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
        <h1 class="text-3xl font-bold leading-snug text-slate-950 sm:text-4xl">{{ $page['title'] }}</h1>
        <div class="mt-6 space-y-4 text-lg text-slate-800">
            @foreach ($page['blocks'] as $block)
                @if ($block['type'] === 'heading')
                    <h2 class="pt-4 text-2xl font-bold text-slate-950">{{ $block['text'] }}</h2>
                @else
                    <p class="whitespace-pre-line break-words">{{ $block['text'] }}</p>
                @endif
            @endforeach
        </div>
    </article>
@endsection
