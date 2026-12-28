<?php

use App\ErrorPage;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\SecurityHeaders;
use App\Http\Middleware\StartWebSession;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        // The shop PCs' print program, without the web group: no session and no CSRF token.
        then: function (): void {
            Route::prefix('agent')->name('agent.')->group(base_path('routes/agent.php'));
        },
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->append(SecurityHeaders::class);
        $middleware->web(append: [HandleInertiaRequests::class], replace: [StartSession::class => StartWebSession::class]);
        $middleware->redirectUsersTo(fn () => route('dashboard'));
        // A limit on repeated tries must not answer before the language and the shared page data are in place, or the
        // error page inside the app comes out blank.
        $middleware->prependToPriorityList(ThrottleRequests::class, HandleInertiaRequests::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontFlash(['authenticator_code', 'upload_pin', 'upload_code']);

        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*', 'agent/*') || $request->expectsJson(),
        );

        // A visit made from inside the app gets the error as an app page (same frame and menu, words in the person's
        // language) with the real status code. Everything else gets the plain Blade page in resources/views/errors.
        $exceptions->respond(function (Response $response, Throwable $exception, Request $request): Response {
            $status = $response->getStatusCode();

            if (! $request->header('X-Inertia') || ! in_array($status, ErrorPage::STATUSES, true) || $request->route() === null) {
                return $response;
            }

            if ($status >= 500 && config('app.debug')) {
                return $response;
            }

            try {
                $block = ErrorPage::blocks($status, $request)[0];

                return Inertia::render('Error', [
                    'code' => $block['code'],
                    'title' => $block['title'],
                    'text' => $block['text'],
                    'actions' => $block['actions'],
                ])->toResponse($request)->setStatusCode($status);
            } catch (Throwable) {
                return $response;
            }
        });
    })->create();
