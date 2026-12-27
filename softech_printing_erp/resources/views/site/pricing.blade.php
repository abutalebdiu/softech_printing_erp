@extends('site.layout')

@php
    $tight = $locale === 'en' ? 'tracking-tight' : '';
@endphp

@section('content')
    <section class="bg-gradient-to-b from-blue-50 to-white">
        <div class="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
            <h1 class="text-4xl font-bold leading-snug text-slate-950 sm:text-5xl {{ $tight }}">{{ __('site.pricing.title') }}</h1>
            <p class="mt-4 max-w-2xl text-lg text-slate-700">{{ __('site.pricing.lead') }}</p>
        </div>
    </section>

    <section class="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24" aria-label="{{ __('site.pricing.title') }}">
        @if ($plans === [])
            <div class="max-w-2xl rounded-2xl border border-dashed border-slate-300 bg-white p-6">
                <h2 class="text-xl font-bold text-slate-950">{{ __('site.pricing.empty_title') }}</h2>
                <p class="mt-2 text-slate-700">{{ __('site.pricing.empty_text') }}</p>
                <div class="mt-5">
                    <x-site.button :href="route('site.home', $locale).'#tools'">{{ __('site.home.cta_tools') }}</x-site.button>
                </div>
            </div>
        @else
            <ul class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                @foreach ($plans as $plan)
                    <li class="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                        <h2 class="text-xl font-bold text-slate-950">{{ $plan['name'] }}</h2>
                        <p class="mt-3"><span class="text-4xl font-bold text-slate-950">৳{{ $plan['price'] }}</span> <span class="text-slate-600">/ {{ __('site.pricing.term', ['days' => $plan['term_days']]) }}</span></p>
                        @if ($plan['trial_days'])
                            <p class="mt-3 inline-flex self-start rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-900 ring-1 ring-blue-200">{{ __('site.pricing.trial', ['days' => $plan['trial_days']]) }}</p>
                        @endif
                        <dl class="mt-5 grid {{ $plan['storage'] === null ? 'grid-cols-2' : 'grid-cols-3' }} gap-2 border-y border-slate-200 py-4 text-center">
                            <div><dt class="text-sm text-slate-600">{{ __('site.pricing.branches') }}</dt><dd class="font-bold text-slate-950">{{ $plan['branches'] }}</dd></div>
                            <div><dt class="text-sm text-slate-600">{{ __('site.pricing.staff') }}</dt><dd class="font-bold text-slate-950">{{ $plan['staff'] }}</dd></div>
                            @if ($plan['storage'] !== null)
                                <div><dt class="text-sm text-slate-600">{{ __('site.pricing.storage') }}</dt><dd class="font-bold text-slate-950">{{ $plan['storage'] }}</dd></div>
                            @endif
                        </dl>
                        @if ($plan['modules'] !== [])
                            <p class="mt-4 text-sm font-semibold text-slate-800">{{ __('site.pricing.includes') }}</p>
                            <ul class="mt-2 flex flex-wrap gap-2">
                                @foreach ($plan['modules'] as $module)
                                    <li class="rounded-md bg-slate-100 px-2.5 py-1 text-sm text-slate-700">{{ $module }}</li>
                                @endforeach
                            </ul>
                        @endif
                        <div class="mt-auto pt-6">
                            @auth
                                <x-site.button :href="route('dashboard')" class="w-full">{{ __('site.nav.dashboard') }}</x-site.button>
                            @else
                                <x-site.button :href="route('register')" class="w-full">{{ __('site.pricing.start') }}</x-site.button>
                            @endauth
                        </div>
                    </li>
                @endforeach
            </ul>
        @endif
    </section>
@endsection
