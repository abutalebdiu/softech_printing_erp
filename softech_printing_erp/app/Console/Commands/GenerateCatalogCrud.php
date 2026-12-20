<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('app:crud {entity} {--module=} {--tenant} {--dry-run}')]
#[Description('Generate the validation fields for an approved tenant catalog resource')]
class GenerateCatalogCrud extends Command
{
    public function handle(): int
    {
        $manifest = json_decode(file_get_contents(resource_path('stubs/catalog/fields.json')), true, flags: JSON_THROW_ON_ERROR);
        $entity = $this->argument('entity');
        if ($this->option('module') !== 'Catalog' || ! $this->option('tenant') || ! isset($manifest[$entity])) {
            $this->error('Expected a tenant resource from the Catalog manifest.');

            return self::FAILURE;
        }

        $definition = $manifest[$entity];
        $class = $entity.'Fields';
        $relative = 'app/'.$class.'.php';
        $path = base_path($relative);
        $this->line($relative);
        if ($this->option('dry-run')) {
            return self::SUCCESS;
        }

        $lines = [];
        foreach ($definition['fields'] as $field => $rules) {
            $rules = array_map(fn (string $rule): string => var_export($rule, true), $rules);
            $lines[] = '        '.var_export($field, true).' => ['.implode(', ', $rules).'],';
        }
        $content = strtr(file_get_contents(resource_path('stubs/catalog/fields.stub')), [
            '{{ class }}' => $class,
            '{{ table }}' => $definition['table'],
            '{{ fields }}' => implode("\n", $lines),
        ]);

        $file = @fopen($path, 'xb');
        if ($file === false) {
            $this->error('The file already exists or could not be created.');

            return self::FAILURE;
        }

        try {
            return fwrite($file, $content) === strlen($content) ? self::SUCCESS : self::FAILURE;
        } finally {
            fclose($file);
        }
    }
}
