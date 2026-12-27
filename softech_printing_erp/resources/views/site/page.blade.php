@extends('site.layout')

@section('content')
    <article lang="{{ $page['lang'] }}">
        <x-site.page-head :title="$page['title']" width="max-w-3xl" class="pb-8 lg:pb-10" />
        <div class="mx-auto max-w-3xl space-y-4 px-4 py-10 text-lg text-slate-800 sm:px-6 lg:py-14">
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
