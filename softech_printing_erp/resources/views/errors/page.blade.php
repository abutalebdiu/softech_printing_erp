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
        body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:1rem;background:#f8fafc;color:#10254d;font:1rem/1.6 Roboto,SolaimanLipi,system-ui,-apple-system,"Segoe UI","Kalpurush",sans-serif}
        main{width:100%;max-width:34rem;background:#fff;border:1px solid #c3d2ec;border-radius:.75rem;padding:1.5rem;box-shadow:0 1px 2px rgb(15 23 42/.06)}
        section+section{margin-top:1.5rem;padding-top:1.5rem;border-top:2px dashed #c3d2ec}
        .brand{margin:0 0 .75rem;font-weight:700;color:#174ea6}
        h1,h2{font-family:"Times New Roman",Tinos,SolaimanLipi,serif}
        .code{margin:0;color:#475569;font-size:.875rem}
        h1{margin:.25rem 0 .5rem;font-size:1.5rem;line-height:1.3}
        p.text{margin:0 0 1rem;color:#334155}
        .actions{display:flex;flex-wrap:wrap;gap:.5rem}
        a.button{display:inline-flex;align-items:center;min-height:2.75rem;padding:.5rem 1rem;border-radius:.5rem;border:1px solid #174ea6;color:#174ea6;font-weight:600;text-decoration:none;background:#fff}
        a.button.primary{background:#174ea6;color:#fff}
        a.button:hover{text-decoration:underline}
        a.button:focus-visible{outline:2px solid #174ea6;outline-offset:2px}
    </style>
</head>
<body>
<main>
    @foreach ($blocks as $block)
        <section lang="{{ $block['locale'] }}">
            <p class="brand">{{ __('site.brand', [], $block['locale']) }}</p>
            <p class="code">{{ $block['code'] }}</p>
            @if ($loop->first)
                <h1>{{ $block['title'] }}</h1>
            @else
                <h2 style="margin:.25rem 0 .5rem;font-size:1.5rem;line-height:1.3">{{ $block['title'] }}</h2>
            @endif
            <p class="text">{{ $block['text'] }}</p>
            <div class="actions">
                @foreach ($block['actions'] as $action)
                    <a class="button{{ $action['primary'] ? ' primary' : '' }}" href="{{ $action['href'] }}">{{ $action['label'] }}</a>
                @endforeach
            </div>
        </section>
    @endforeach
</main>
</body>
</html>
