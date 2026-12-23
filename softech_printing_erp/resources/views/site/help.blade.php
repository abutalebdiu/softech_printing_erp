@extends('site.layout')

@php
    $tight = $locale === 'en' ? 'tracking-tight' : '';
    $digits = fn (int $n): string => \App\PublicSite::digits((string) $n, $locale);
@endphp

@section('content')
    <section class="bg-gradient-to-b from-blue-50 to-white">
        <div class="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
            <h1 class="text-4xl font-bold leading-snug text-slate-950 sm:text-5xl {{ $tight }}">{{ __('site.help.title') }}</h1>
            <p class="mt-4 max-w-2xl text-lg text-slate-700">{{ __('site.help.lead') }}</p>
        </div>
    </section>

    <section class="mx-auto max-w-6xl px-4 pb-14 sm:px-6" aria-labelledby="start-title">
        <h2 id="start-title" class="text-2xl font-bold text-slate-950 sm:text-3xl">{{ __('site.help.start_title') }}</h2>
        <ol class="mt-6 grid gap-4 md:grid-cols-3">
            @foreach (trans('site.help.start_steps') as $i => $step)
                <li class="rounded-2xl border border-slate-200 bg-white p-5">
                    <span class="grid size-10 place-items-center rounded-full bg-blue-700 text-lg font-bold text-white" aria-hidden="true">{{ $digits($i + 1) }}</span>
                    <h3 class="mt-4 text-lg font-bold text-slate-950">{{ $step['title'] }}</h3>
                    <p class="mt-1 text-slate-700">{{ $step['text'] }}</p>
                </li>
            @endforeach
        </ol>
        <div class="mt-6">
            @auth
                <x-site.button :href="route('dashboard')">{{ __('site.nav.dashboard') }}</x-site.button>
            @else
                <x-site.button :href="route('register')">{{ __('site.nav.register') }}</x-site.button>
            @endauth
        </div>
    </section>

    <section class="bg-slate-50" aria-labelledby="tools-title">
        <div class="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <h2 id="tools-title" class="text-2xl font-bold text-slate-950 sm:text-3xl">{{ __('site.help.tools_title') }}</h2>
            <ul class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                @foreach ($tools as $tool)
                    <li class="flex flex-col rounded-2xl border border-slate-200 bg-white p-5">
                        <span class="grid size-10 place-items-center rounded-xl bg-blue-50 text-blue-800"><x-site.icon :name="$tool['icon']" class="size-6" /></span>
                        <h3 class="mt-3 text-lg font-bold text-slate-950">{{ __('site.tools.'.$tool['key'].'.name') }}</h3>
                        <p class="mt-1 text-slate-700">{{ __('site.tools.'.$tool['key'].'.text') }}</p>
                        <a href="{{ route($tool['route']) }}" class="mt-auto inline-flex min-h-11 items-center gap-2 pt-3 font-semibold text-blue-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700" aria-label="{{ __('site.tools.open') }}: {{ __('site.tools.'.$tool['key'].'.name') }}">{{ __('site.tools.open') }} <x-site.icon name="arrow" /></a>
                    </li>
                @endforeach
            </ul>
        </div>
    </section>

    <section class="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:py-20" aria-labelledby="faq-title">
        <h2 id="faq-title" class="mb-6 text-2xl font-bold text-slate-950 sm:text-3xl">{{ __('site.help.faq_title') }}</h2>
        @include('site.faq-list', ['faq' => $faq])
    </section>
@endsection
