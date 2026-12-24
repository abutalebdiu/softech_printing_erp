<?php

namespace Tests\Feature;

use App\Http\Middleware\SecurityHeaders;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Tests\TestCase;

class SecurityHeadersTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_every_kind_of_page_carries_the_basic_headers(): void
    {
        $signedOut = [route('home'), route('site.help', 'en'), route('pdf.free'), route('login'), '/there-is-no-such-page', route('site.sitemap')];

        foreach ($signedOut as $url) {
            $this->get($url)
                ->assertHeader('X-Content-Type-Options', 'nosniff')
                ->assertHeader('X-Frame-Options', 'SAMEORIGIN')
                ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
                ->assertHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()');
        }

        $this->actingAs(User::factory()->create())->get(route('dashboard'))->assertHeader('X-Frame-Options', 'SAMEORIGIN');
        $this->post(route('logout'))->assertHeader('X-Content-Type-Options', 'nosniff');
    }

    public function test_a_header_a_page_set_itself_is_not_replaced(): void
    {
        $this->get(route('password.reset', ['token' => str_repeat('a', 64)]))->assertHeader('Referrer-Policy', 'no-referrer');
    }

    public function test_strict_transport_security_is_sent_only_over_https(): void
    {
        $this->get('http://localhost/')->assertHeaderMissing('Strict-Transport-Security');
        $this->get('https://localhost/')->assertHeader('Strict-Transport-Security', 'max-age=15552000');

        config(['security.hsts_max_age' => 0]);
        $this->get('https://localhost/')->assertHeaderMissing('Strict-Transport-Security');
    }

    public function test_the_content_security_policy_can_be_enforced_watched_or_switched_off(): void
    {
        if (file_exists(public_path('hot'))) {
            $this->markTestSkipped('The Vite dev server is running; the policy is left off while it runs.');
        }

        config(['security.csp' => 'enforce']);
        $response = $this->get(route('pdf.free'))->assertHeader('Content-Security-Policy', SecurityHeaders::policy())->assertHeaderMissing('Content-Security-Policy-Report-Only');

        config(['security.csp' => 'report-only']);
        $this->get(route('pdf.free'))->assertHeader('Content-Security-Policy-Report-Only', SecurityHeaders::policy())->assertHeaderMissing('Content-Security-Policy');

        config(['security.csp' => 'off']);
        $this->get(route('pdf.free'))->assertHeaderMissing('Content-Security-Policy')->assertHeaderMissing('Content-Security-Policy-Report-Only');

        $this->assertNotNull($response);
    }

    public function test_the_policy_allows_only_this_site_and_nothing_risky(): void
    {
        $policy = SecurityHeaders::policy();

        foreach (["default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"] as $directive) {
            $this->assertStringContainsString($directive, $policy);
        }

        $this->assertStringNotContainsString('unsafe-eval', str_replace('wasm-unsafe-eval', '', $policy));
        $this->assertStringNotContainsString('http:', $policy);
        $this->assertStringNotContainsString('https:', $policy);
        $this->assertDoesNotMatchRegularExpression('/(^|\s)\*(\s|;|$)/', $policy);
        $this->assertStringNotContainsString('upgrade-insecure-requests', $policy);
        $this->assertStringContainsString('upgrade-insecure-requests', SecurityHeaders::policy(true));
    }
}
