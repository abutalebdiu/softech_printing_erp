<?php

namespace Tests\Feature;

use App\ErrorPage;
use App\Http\Middleware\HandleInertiaRequests;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;
use Tests\TestCase;

class ErrorPagesTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        config(['app.debug' => false]);

        foreach (ErrorPage::STATUSES as $status) {
            Route::middleware('web')->get('/test-error/'.$status, fn () => abort($status));
        }
        Route::middleware('web')->get('/test-error/418', fn () => abort(418));
        Route::middleware('web')->get('/test-error/crash', fn () => throw new \RuntimeException('secret-detail-do-not-show'));
    }

    public function test_each_error_status_has_words_in_the_persons_language(): void
    {
        foreach (ErrorPage::STATUSES as $status) {
            foreach (['bn', 'en'] as $locale) {
                $response = $this->withCookie('app_locale', $locale)->get('/test-error/'.$status)->assertStatus($status)
                    ->assertSee('<html lang="'.$locale.'">', false)
                    ->assertSee(e(trans('errors.codes.'.$status.'.title', [], $locale)), false)
                    ->assertSee(e(trans('errors.codes.'.$status.'.text', [], $locale)), false)
                    ->assertSee(e(trans('errors.code', ['code' => $status], $locale)), false)
                    ->assertSee('href="'.route('home').'"', false)
                    ->assertSee('href="'.route('login').'"', false);

                $this->assertSame(1, substr_count($response->getContent(), '<h1'));
                $this->assertStringNotContainsString('<script', $response->getContent());
                $this->assertStringNotContainsString('/build/', $response->getContent());
            }
        }
    }

    public function test_an_error_without_its_own_words_gets_the_general_words(): void
    {
        $this->withCookie('app_locale', 'en')->get('/test-error/418')->assertStatus(418)
            ->assertSee(e(trans('errors.codes.generic.title', [], 'en')), false)
            ->assertSee('Error code 418');
    }

    public function test_a_crash_never_shows_what_went_wrong_inside(): void
    {
        $this->withCookie('app_locale', 'en')->get('/test-error/crash')->assertStatus(500)
            ->assertSee(e(trans('errors.codes.500.title', [], 'en')), false)
            ->assertDontSee('secret-detail-do-not-show')->assertDontSee('RuntimeException')->assertDontSee('Stack trace');
    }

    public function test_an_unknown_address_shows_both_languages_because_no_one_has_chosen_yet(): void
    {
        $this->get('/there-is-no-such-page')->assertNotFound()
            ->assertSee(e(trans('errors.codes.404.title', [], 'bn')), false)
            ->assertSee(e(trans('errors.codes.404.title', [], 'en')), false)
            ->assertSee('<html lang="bn">', false);
    }

    public function test_a_signed_in_person_is_sent_to_their_work_page_not_the_login(): void
    {
        $this->actingAs(User::factory()->create())->withCookie('app_locale', 'en')->get('/test-error/403')->assertForbidden()
            ->assertSee('href="'.route('dashboard').'"', false)->assertDontSee('href="'.route('login').'"', false);
    }

    public function test_going_back_is_offered_only_to_a_page_on_this_site(): void
    {
        $this->withCookie('app_locale', 'en')->withHeader('Referer', route('login'))->get('/test-error/419')->assertStatus(419)
            ->assertSee('href="'.route('login').'"', false)->assertSee(e(trans('errors.back', [], 'en')), false);

        $this->withCookie('app_locale', 'en')->withHeader('Referer', 'https://elsewhere.example/page')->get('/test-error/419')->assertStatus(419)
            ->assertDontSee('elsewhere.example')->assertDontSee(e(trans('errors.back', [], 'en')), false);

        $this->withCookie('app_locale', 'en')->withHeader('Referer', route('login'))->get('/test-error/404')->assertNotFound()
            ->assertDontSee(e(trans('errors.back', [], 'en')), false);
    }

    public function test_a_visit_from_inside_the_app_gets_the_error_as_an_app_page_with_the_real_status(): void
    {
        foreach (ErrorPage::STATUSES as $status) {
            $this->withCookie('app_locale', 'en')->withHeaders($this->inertiaVisit())
                ->get('/test-error/'.$status)->assertStatus($status)
                ->assertHeader('X-Inertia', 'true')
                ->assertJsonPath('component', 'Error')
                ->assertJsonPath('props.title', trans('errors.codes.'.$status.'.title', [], 'en'))
                ->assertJsonPath('props.text', trans('errors.codes.'.$status.'.text', [], 'en'))
                ->assertJsonPath('props.code', trans('errors.code', ['code' => $status], 'en'))
                ->assertJsonPath('props.links.home', route('home'))
                ->assertJsonCount(2, 'props.actions');
        }
    }

    public function test_an_app_visit_in_bangla_uses_bangla_words(): void
    {
        $this->withHeaders($this->inertiaVisit())->get('/test-error/404')->assertNotFound()
            ->assertJsonPath('component', 'Error')->assertJsonPath('props.title', trans('errors.codes.404.title', [], 'bn'))->assertJsonPath('props.locale', 'bn');
    }

    public function test_too_many_tries_inside_the_app_still_gets_a_whole_error_page(): void
    {
        $try = fn () => $this->withCookie('app_locale', 'en')->withHeaders($this->inertiaVisit())
            ->post(route('password.email'), ['email' => 'nobody@example.test']);
        foreach (range(1, 6) as $attempt) {
            $try();
        }
        // A real request starts from nothing: the earlier ones must not lend this one their shared data or language.
        Inertia::flushShared();
        app()->setLocale('bn');

        // The page needs the shared words and links, which a limit that answers first would leave out.
        $try()->assertStatus(429)->assertJsonPath('component', 'Error')
            ->assertJsonPath('props.locale', 'en')->assertJsonPath('props.links.home', route('home'));
    }

    public function test_requests_that_ask_for_json_still_get_json(): void
    {
        $this->getJson('/test-error/404')->assertNotFound()->assertJsonStructure(['message']);
    }

    /** The headers of a link click inside the app, with the asset version the server expects (else it answers 409). */
    private function inertiaVisit(): array
    {
        return ['X-Inertia' => 'true', 'X-Inertia-Version' => (string) app(HandleInertiaRequests::class)->version(Request::create('/')), 'X-Requested-With' => 'XMLHttpRequest'];
    }
}
