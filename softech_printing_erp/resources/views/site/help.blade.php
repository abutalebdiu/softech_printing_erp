@extends('site.layout')

@php
    $digits = fn (int $n): string => \App\PublicSite::digits((string) $n, $locale);
@endphp

@section('content')
    <x-site.page-head :title="__('site.help.title')" :lead="__('site.help.lead')" class="pb-10 lg:pb-12" />

    <section class="bg-white" aria-labelledby="start-title">
        <div class="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
            <h2 id="start-title" class="text-3xl font-bold text-ink">{{ __('site.help.start_title') }}</h2>
            <ol class="mt-8 grid gap-8 md:grid-cols-3 md:gap-0">
                @foreach (trans('site.help.start_steps') as $i => $step)
                    <li class="group relative pt-12 md:px-5 md:first:pl-0">
                        <span class="absolute inset-x-0 top-4 border-t-[3px] border-dashed border-line" aria-hidden="true"></span>
                        <span class="absolute top-0 left-0 grid size-9 place-items-center rounded-full font-bold md:left-5 md:group-first:left-0 {{ $loop->last ? 'bg-accent text-on-accent' : 'bg-blue-700 text-white' }}" aria-hidden="true">{{ $digits($i + 1) }}</span>
                        <h3 class="text-xl font-bold text-ink">{{ $step['title'] }}</h3>
                        <p class="mt-1 text-muted">{{ $step['text'] }}</p>
                    </li>
                @endforeach
            </ol>
            <div class="mt-8">
                @auth
                    <x-site.button :href="route('dashboard')" variant="accent" icon="grid">{{ __('site.nav.dashboard') }}</x-site.button>
                @else
                    <x-site.button :href="route('register')" variant="accent" icon="userPlus">{{ __('site.nav.register') }}</x-site.button>
                @endauth
            </div>
        </div>
    </section>

    <section class="bg-carbon" aria-labelledby="tools-title">
        <div class="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
            <h2 id="tools-title" class="text-3xl font-bold text-ink">{{ __('site.help.tools_title') }}</h2>
            <x-site.tool-board :tools="$tools" class="mt-6" />
        </div>
    </section>

    <section class="bg-white" aria-labelledby="faq-title">
        <div class="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
            <h2 id="faq-title" class="mb-6 text-3xl font-bold text-ink">{{ __('site.help.faq_title') }}</h2>
            @include('site.faq-list', ['faq' => $faq])
        </div>
    </section>
@endsection
