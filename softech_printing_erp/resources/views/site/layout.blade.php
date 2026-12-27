@php
    $other = $locale === 'bn' ? 'en' : 'bn';
    $returnTo = parse_url($meta['alternates'][$other], PHP_URL_PATH);
    $home = route('site.home', $locale);
    $links = [
        ['label' => __('site.nav.tools'), 'href' => $home.'#tools'],
        ['label' => __('site.nav.pricing'), 'href' => route('site.pricing', $locale)],
        ['label' => __('site.nav.help'), 'href' => route('site.help', $locale)],
    ];
    $linkClass = 'inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';
@endphp
<!DOCTYPE html>
<html lang="{{ $locale }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" href="{{ asset('favicon.ico') }}" sizes="any">
    <title>{{ $meta['title'] }}</title>
    <meta name="description" content="{{ $meta['description'] }}">
    <link rel="canonical" href="{{ $meta['canonical'] }}">
    @foreach ($meta['alternates'] as $language => $href)
        <link rel="alternate" hreflang="{{ $language }}" href="{{ $href }}">
    @endforeach
    <link rel="alternate" hreflang="x-default" href="{{ $meta['alternates']['bn'] }}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="{{ __('site.brand') }}">
    <meta property="og:title" content="{{ $meta['title'] }}">
    <meta property="og:description" content="{{ $meta['description'] }}">
    <meta property="og:url" content="{{ $meta['canonical'] }}">
    <meta property="og:locale" content="{{ $locale === 'bn' ? 'bn_BD' : 'en_US' }}">
    <meta property="og:locale:alternate" content="{{ $locale === 'bn' ? 'en_US' : 'bn_BD' }}">
    <meta name="twitter:card" content="summary">
    @foreach ($meta['schemas'] as $schema)
        <script type="application/ld+json">{!! json_encode($schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_THROW_ON_ERROR) !!}</script>
    @endforeach
    @if (file_exists(public_path('build/manifest.json')) || file_exists(public_path('hot')))
        @vite('resources/css/app.css')
    @endif
</head>
<body class="bg-white text-slate-900 antialiased {{ $locale === 'bn' ? 'leading-8' : 'leading-7' }}">
    <a href="#main" class="sr-only rounded-lg bg-white px-4 py-3 font-semibold text-blue-900 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50">{{ __('site.nav.skip') }}</a>

    <header class="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div class="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
            <a href="{{ $home }}" class="inline-flex min-h-11 items-center gap-2.5 text-lg font-bold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                <span class="hidden size-9 place-items-center rounded-xl bg-blue-700 text-white sm:grid"><x-site.icon name="camera" class="size-5" /></span>
                {{ __('site.brand') }}
            </a>
            <nav aria-label="{{ __('site.nav.label') }}" class="hidden items-center gap-1 lg:flex">
                @foreach ($links as $link)
                    <a href="{{ $link['href'] }}" class="{{ $linkClass }}">{{ $link['label'] }}</a>
                @endforeach
            </nav>
            <div class="flex items-center gap-2">
                <form method="POST" action="{{ route('language') }}">
                    @csrf
                    @method('PUT')
                    <input type="hidden" name="locale" value="{{ $other }}">
                    <input type="hidden" name="return_to" value="{{ $returnTo }}">
                    <button type="submit" lang="{{ $other }}" class="min-h-11 rounded-full border border-slate-300 px-4 font-medium hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">{{ $other === 'en' ? 'English' : 'বাংলা' }}</button>
                </form>
                <div class="hidden items-center gap-2 lg:flex">
                    @auth
                        <x-site.button :href="route('dashboard')">{{ __('site.nav.dashboard') }}</x-site.button>
                    @else
                        <x-site.button :href="route('login')" variant="ghost">{{ __('site.nav.login') }}</x-site.button>
                        <x-site.button :href="route('register')">{{ __('site.nav.register') }}</x-site.button>
                    @endauth
                </div>
                <details class="group relative lg:hidden">
                    <summary class="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border border-slate-300 px-4 font-medium hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 [&::-webkit-details-marker]:hidden">
                        <x-site.icon name="menu" class="group-open:hidden" />
                        <x-site.icon name="close" class="hidden group-open:block" />
                        {{ __('site.nav.menu') }}
                    </summary>
                    <div class="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                        @foreach ($links as $link)
                            <a href="{{ $link['href'] }}" class="{{ $linkClass }} w-full">{{ $link['label'] }}</a>
                        @endforeach
                        <div class="mt-2 grid gap-2 border-t border-slate-200 pt-3">
                            @auth
                                <x-site.button :href="route('dashboard')">{{ __('site.nav.dashboard') }}</x-site.button>
                            @else
                                <x-site.button :href="route('register')">{{ __('site.nav.register') }}</x-site.button>
                                <x-site.button :href="route('login')" variant="secondary">{{ __('site.nav.login') }}</x-site.button>
                            @endauth
                        </div>
                    </div>
                </details>
            </div>
        </div>
    </header>

    <main id="main">
        @yield('content')
    </main>

    <footer class="bg-slate-950 text-slate-300">
        <div class="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-12">
            <div class="md:col-span-5">
                <p class="text-lg font-bold text-white">{{ __('site.brand') }}</p>
                <p class="mt-2 max-w-sm">{{ __('site.footer.tagline') }}</p>
            </div>
            <nav aria-label="{{ __('site.nav.tools') }}" class="md:col-span-4">
                <p class="font-semibold text-white">{{ __('site.nav.tools') }}</p>
                <ul class="mt-2">
                    @foreach (\App\PublicSite::tools() as $tool)
                        <li><a href="{{ route($tool['route']) }}" class="inline-flex min-h-11 min-w-11 items-center hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{{ __('site.tools.'.$tool['key'].'.name') }}</a></li>
                    @endforeach
                </ul>
            </nav>
            <nav aria-label="{{ __('site.footer.links') }}" class="md:col-span-3">
                <p class="font-semibold text-white">{{ __('site.footer.links') }}</p>
                <ul class="mt-2">
                    <li><a href="{{ route('site.pricing', $locale) }}" class="inline-flex min-h-11 min-w-11 items-center hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{{ __('site.nav.pricing') }}</a></li>
                    <li><a href="{{ route('site.help', $locale) }}" class="inline-flex min-h-11 min-w-11 items-center hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{{ __('site.nav.help') }}</a></li>
                    @foreach (\App\SitePages::footer($locale) as $footerPage)
                        <li><a href="{{ route('site.page', [$locale, $footerPage['slug']]) }}" class="inline-flex min-h-11 min-w-11 items-center hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{{ $footerPage['title'] }}</a></li>
                    @endforeach
                    @guest
                        <li><a href="{{ route('login') }}" class="inline-flex min-h-11 min-w-11 items-center hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{{ __('site.nav.login') }}</a></li>
                    @endguest
                </ul>
            </nav>
        </div>
        <div class="border-t border-white/10">
            <p class="mx-auto max-w-6xl px-4 py-4 text-sm text-slate-400 sm:px-6">{{ __('site.footer.copy', ['year' => \App\PublicSite::digits((string) now()->year, $locale), 'brand' => __('site.brand')]) }}</p>
        </div>
    </footer>
</body>
</html>
