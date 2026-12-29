<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    /**
     * A cached configuration ignores phpunit.xml, and the database traits would then empty the developer's own
     * database. So nothing touches a database unless the application really is in the testing environment.
     *
     * @return array<class-string, int>
     */
    protected function setUpTraits()
    {
        if (! $this->app->environment('testing')) {
            throw new RuntimeException('Tests must run in the testing environment. Run "php artisan config:clear" first.');
        }

        return parent::setUpTraits();
    }
}
