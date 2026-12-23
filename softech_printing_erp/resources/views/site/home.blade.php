@extends('site.layout')

@php
    $tight = $locale === 'en' ? 'tracking-tight' : '';
    $digits = fn (int $n): string => \App\PublicSite::digits(sprintf('%02d', $n), $locale);
@endphp

@section('content')
    {{-- Hero: the message on the left, a working tool launcher on the right so the first screen already does something. --}}
    <section class="relative overflow-hidden bg-gradient-to-b from-blue-50 to-white">
        <div class="pointer-events-none absolute inset-0 opacity-60 [background-image:radial-gradient(circle_at_1px_1px,#bfdbfe_1.2px,transparent_0)] [background-size:24px_24px]" aria-hidden="true"></div>
        <div class="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-20">
            <div class="lg:col-span-7">
                <p class="inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-blue-900 ring-1 ring-blue-200">
                    <span class="size-2 rounded-full bg-amber-400" aria-hidden="true"></span>{{ __('site.home.eyebrow') }}
                </p>
                <h1 class="mt-5 text-4xl font-bold leading-snug text-slate-950 sm:text-5xl {{ $tight }}">{{ __('site.home.title') }}</h1>
                <p class="mt-5 max-w-xl text-lg text-slate-700">{{ __('site.home.lead') }}</p>
                <div class="mt-8 flex flex-wrap gap-3">
                    @auth
                        <x-site.button :href="route('dashboard')">{{ __('site.nav.dashboard') }} <x-site.icon name="arrow" /></x-site.button>
                    @else
                        <x-site.button :href="route('register')">{{ __('site.home.cta_start') }} <x-site.icon name="arrow" /></x-site.button>
                    @endauth
                    <x-site.button href="#tools" variant="secondary">{{ __('site.home.cta_tools') }}</x-site.button>
                </div>
                <ul class="mt-8 grid gap-2 text-slate-800 sm:grid-cols-3 lg:max-w-2xl">
                    @foreach (trans('site.home.trust') as $point)
                        <li class="flex items-start gap-2"><x-site.icon name="check" class="mt-1.5 size-5 shrink-0 text-blue-700" /><span>{{ $point }}</span></li>
                    @endforeach
                </ul>
            </div>

            <div id="tools" class="scroll-mt-24 lg:col-span-5">
                <div class="rounded-3xl border border-slate-200 bg-white p-4 shadow-xl shadow-blue-900/10 sm:p-5">
                    <h2 class="text-xl font-bold text-slate-950">{{ __('site.home.launcher_title') }}</h2>
                    <p class="text-slate-600">{{ __('site.home.launcher_note') }}</p>
                    <ul class="mt-4 grid grid-cols-2 gap-3">
                        @foreach ($tools as $tool)
                            <li>
                                <a href="{{ route($tool['route']) }}" class="group flex h-full min-h-11 flex-col gap-2 rounded-2xl border border-slate-200 p-3 transition hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                                    <span class="grid size-10 place-items-center rounded-xl bg-blue-50 text-blue-800 group-hover:bg-white"><x-site.icon :name="$tool['icon']" class="size-6" /></span>
                                    <span class="font-semibold text-slate-950">{{ __('site.tools.'.$tool['key'].'.name') }}</span>
                                    <span class="text-sm leading-6 text-slate-600">{{ __('site.tools.'.$tool['key'].'.text') }}</span>
                                </a>
                            </li>
                        @endforeach
                    </ul>
                </div>
            </div>
        </div>
    </section>

    {{-- For shop owners: one job followed from the counter to the cash book. --}}
    <section class="bg-slate-50" aria-labelledby="shop-title">
        <div class="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
            <div class="lg:col-span-4">
                <div class="lg:sticky lg:top-28">
                    <p class="text-sm font-semibold uppercase text-blue-800 {{ $locale === 'en' ? 'tracking-widest' : '' }}">{{ __('site.home.shop_eyebrow') }}</p>
                    <h2 id="shop-title" class="mt-2 text-3xl font-bold leading-snug text-slate-950 sm:text-4xl {{ $tight }}">{{ __('site.home.shop_title') }}</h2>
                    <p class="mt-3 text-lg text-slate-700">{{ __('site.home.shop_lead') }}</p>
                    <div class="mt-6">
                        <x-site.button :href="route('site.pricing', $locale)" variant="secondary">{{ __('site.nav.pricing') }}</x-site.button>
                    </div>
                </div>
            </div>
            <ol class="divide-y divide-slate-200 border-y border-slate-200 lg:col-span-8">
                @foreach (trans('site.home.steps') as $i => $step)
                    <li class="grid grid-cols-[auto_1fr] gap-5 py-6 sm:gap-8 sm:py-8">
                        <span class="w-14 text-4xl font-bold text-blue-300 sm:w-20 sm:text-5xl" aria-hidden="true">{{ $digits($i + 1) }}</span>
                        <div>
                            <h3 class="text-xl font-bold text-slate-950">{{ $step['title'] }}</h3>
                            <p class="mt-1 max-w-2xl text-slate-700">{{ $step['text'] }}</p>
                        </div>
                    </li>
                @endforeach
            </ol>
        </div>
    </section>

    {{-- Privacy: the single most useful fact about the free tools, said plainly on a dark band. --}}
    <section class="bg-slate-900 text-white" aria-labelledby="privacy-title">
        <div class="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:py-20">
            <div>
                <h2 id="privacy-title" class="text-3xl font-bold leading-snug sm:text-4xl {{ $tight }}">{{ __('site.home.privacy_title') }}</h2>
                <p class="mt-4 max-w-lg text-lg text-slate-200">{{ __('site.home.privacy_lead') }}</p>
            </div>
            <ul class="space-y-4">
                @foreach (trans('site.home.privacy_points') as $point)
                    <li class="flex items-start gap-3 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                        <span class="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-amber-300 text-slate-900"><x-site.icon name="check" class="size-4" /></span>
                        <span class="text-slate-100">{{ $point }}</span>
                    </li>
                @endforeach
            </ul>
        </div>
    </section>

    @if ($plans !== [])
        <section aria-labelledby="plans-title">
            <div class="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
                <div class="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <h2 id="plans-title" class="text-3xl font-bold leading-snug text-slate-950 sm:text-4xl {{ $tight }}">{{ __('site.home.plans_title') }}</h2>
                        <p class="mt-2 text-lg text-slate-700">{{ __('site.home.plans_lead') }}</p>
                    </div>
                    <x-site.button :href="route('site.pricing', $locale)" variant="secondary">{{ __('site.home.plans_all') }}</x-site.button>
                </div>
                <ul class="mt-8 grid gap-4 md:grid-cols-3">
                    @foreach ($plans as $plan)
                        <li class="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                            <h3 class="text-lg font-bold text-slate-950">{{ $plan['name'] }}</h3>
                            <p class="mt-3"><span class="text-4xl font-bold text-slate-950">৳{{ $plan['price'] }}</span> <span class="text-slate-600">/ {{ __('site.pricing.term', ['days' => $plan['term_days']]) }}</span></p>
                            @if ($plan['trial_days'])
                                <p class="mt-3 inline-flex self-start rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-900 ring-1 ring-blue-200">{{ __('site.pricing.trial', ['days' => $plan['trial_days']]) }}</p>
                            @endif
                        </li>
                    @endforeach
                </ul>
            </div>
        </section>
    @endif

    <section class="bg-slate-50" aria-labelledby="faq-title">
        <div class="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
            <div class="lg:col-span-4">
                <h2 id="faq-title" class="text-3xl font-bold leading-snug text-slate-950 sm:text-4xl {{ $tight }}">{{ __('site.home.faq_title') }}</h2>
                <p class="mt-3 text-lg text-slate-700">{{ __('site.home.faq_lead') }}</p>
                <p class="mt-4"><a href="{{ route('site.help', $locale) }}" class="inline-flex min-h-11 items-center gap-2 font-semibold text-blue-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">{{ __('site.nav.help') }} <x-site.icon name="arrow" /></a></p>
            </div>
            <div class="lg:col-span-8">
                @include('site.faq-list', ['faq' => $faq])
            </div>
        </div>
    </section>

    <section class="px-4 py-14 sm:px-6 lg:py-20">
        <div class="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-blue-800 to-blue-950 px-6 py-12 text-white sm:px-12">
            <div class="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-blue-500/20" aria-hidden="true"></div>
            <div class="pointer-events-none absolute -bottom-24 right-24 size-56 rounded-full bg-amber-300/10" aria-hidden="true"></div>
            <div class="relative max-w-2xl">
                <h2 class="text-3xl font-bold leading-snug sm:text-4xl {{ $tight }}">{{ __('site.home.final_title') }}</h2>
                <p class="mt-3 text-lg text-blue-100">{{ __('site.home.final_lead') }}</p>
                <div class="mt-8 flex flex-wrap gap-3">
                    @auth
                        <x-site.button :href="route('dashboard')" variant="light">{{ __('site.nav.dashboard') }}</x-site.button>
                    @else
                        <x-site.button :href="route('register')" variant="light">{{ __('site.home.cta_start') }}</x-site.button>
                        <x-site.button :href="route('login')" variant="outline-light">{{ __('site.nav.login') }}</x-site.button>
                    @endauth
                </div>
            </div>
        </div>
    </section>
@endsection
