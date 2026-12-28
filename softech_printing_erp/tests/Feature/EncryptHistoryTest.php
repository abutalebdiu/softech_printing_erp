<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Tests\TestCase;

class EncryptHistoryTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_history_is_encrypted_except_on_a_plain_network_address_during_local_work(): void
    {
        $this->withoutVite();

        $this->assertTrue($this->encrypts('http://192.168.1.5/tools/cv'), 'outside local work it stays on');

        $this->app['env'] = 'local';
        $this->assertFalse($this->encrypts('http://192.168.1.5/tools/cv'));
        $this->assertTrue($this->encrypts('http://localhost/tools/cv'));
        $this->assertTrue($this->encrypts('http://127.0.0.1/tools/cv'));
        $this->assertTrue($this->encrypts('https://192.168.1.5/tools/cv'));
    }

    private function encrypts(string $url): bool
    {
        return (bool) ($this->get($url)->assertOk()->viewData('page')['encryptHistory'] ?? false);
    }
}
