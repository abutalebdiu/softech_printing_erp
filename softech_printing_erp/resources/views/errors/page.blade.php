{{-- One error page for every status. No scripts and no build files: it must still work when the app itself is broken. --}}
@php($blocks = \App\ErrorPage::blocks($status, request()))
<!DOCTYPE html>
<html lang="{{ $blocks[0]['locale'] }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>{{ $blocks[0]['title'] }} — {{ __('site.brand', [], $blocks[0]['locale']) }}</title>
    <style>
        *{box-sizing:border-box}
        body{margin:0;min-height:100vh;display:flex;align-items:flex-start;justify-content:center;padding:3rem 1rem;background:#eef8f4 linear-gradient(#0f6e56,#0f6e56) top/100% 9rem no-repeat;color:#0f1923;font:1rem/1.6 Roboto,SolaimanLipi,system-ui,-apple-system,"Segoe UI","Kalpurush",sans-serif}
        main{width:100%;max-width:34rem;background:#fff;border:1px solid #c4e3d8;border-radius:.75rem;box-shadow:0 2px 4px rgb(12 42 35/.08),0 14px 32px -14px rgb(12 42 35/.28)}
        section+section{border-top:2px dashed #c4e3d8}
        .stub{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem;padding:1rem 1.5rem;border-bottom:2px dashed #c4e3d8}
        .body{padding:1.25rem 1.5rem 1.5rem}
        h1,h2,.brand{font-family:"Times New Roman",Tinos,SolaimanLipi,serif}
        .brand{margin:0;font-size:1.2rem;font-weight:700;color:#0f6e56}
        .code{margin:0;padding:0 .5rem;border:2px solid currentColor;border-radius:.375rem;color:#46605a;font-size:.875rem;font-weight:700}
        h1,h2{margin:0 0 .5rem;font-size:1.6rem;line-height:1.35}
        p.text{margin:0 0 1.25rem}
        .actions{display:flex;flex-wrap:wrap;gap:.5rem}
        a.button{display:inline-flex;align-items:center;gap:.5rem;min-height:2.75rem;padding:.5rem 1rem;border-radius:.625rem;border:2px solid #c4e3d8;color:#0b5443;font-weight:700;text-decoration:none;background:#fff}
        a.button svg{width:1.25rem;height:1.25rem;flex:none}
        a.button.primary{border-color:#f59e0b;background:#f59e0b;color:#221600}
        a.button:hover{text-decoration:underline}
        a.button:focus-visible{outline:3px solid #0f6e56;outline-offset:2px}
    </style>
</head>
<body>
<main>
    @foreach ($blocks as $block)
        <section lang="{{ $block['locale'] }}">
            <div class="stub">
                <p class="brand">{{ __('site.brand', [], $block['locale']) }}</p>
                <p class="code">{{ $block['code'] }}</p>
            </div>
            <div class="body">
                @if ($loop->first)
                    <h1>{{ $block['title'] }}</h1>
                @else
                    <h2>{{ $block['title'] }}</h2>
                @endif
                <p class="text">{{ $block['text'] }}</p>
                <div class="actions">
                    @foreach ($block['actions'] as $action)
                        <a class="button{{ $action['primary'] ? ' primary' : '' }}" href="{{ $action['href'] }}"><x-site.icon :name="$action['icon']" />{{ $action['label'] }}</a>
                    @endforeach
                </div>
            </div>
        </section>
    @endforeach
</main>
</body>
</html>
