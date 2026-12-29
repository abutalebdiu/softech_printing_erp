<?php

namespace App\Http\Requests;

use App\UploadMalwareScanner;
use App\VoterRecords;
use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * A new voter list: what it is called, the rows the browser read from the file, and the file itself. The rows come
 * as one JSON text so that a long list does not run into PHP's limit on form fields.
 *
 * The file is kept only with a clean verdict from the scanner. When the scanner does not answer, the list is still
 * saved and the file is left out; a file the scanner rejects refuses the whole request.
 */
class ImportVoterListRequest extends FormRequest
{
    /** @var list<array<string, mixed>> */
    private array $voters = [];

    private bool $scanned = true;

    public function authorize(): bool
    {
        $workspace = $this->attributes->get('voterSlipWorkspace');

        return $workspace !== null && VoterSlips::allows($workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        foreach (['voters', 'details'] as $field) {
            if (is_string($this->input($field))) {
                $this->merge([$field => json_decode($this->input($field), true)]);
            }
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $tenantId = $this->attributes->get('voterSlipWorkspace')->tenant_id;

        return [
            'title' => ['required', 'string', 'max:160'],
            'note' => ['nullable', 'string', 'max:500'],
            'voter_centre_id' => ['nullable', 'integer', Rule::exists('voter_centres', 'id')->where('tenant_id', $tenantId)],
            'details' => ['nullable', 'array'],
            'voters' => ['required', 'array', 'list', 'min:1', 'max:'.VoterRecords::LIST_LIMIT],
            'file' => ['nullable', 'file', 'max:'.VoterRecords::FILE_LIMIT_KB, 'extensions:pdf,csv,txt,tsv'],
        ];
    }

    /** @return list<callable> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }
            foreach ($this->input('voters') as $at => $voter) {
                $clean = VoterRecords::clean($voter);
                if ($clean === null) {
                    $validator->errors()->add('voters', __('voter_slips.bad_row', ['row' => $at + 1]));

                    return;
                }
                $this->voters[] = $clean;
            }
            if ($this->file('file') !== null) {
                $this->inspect($validator, $this->file('file'));
            }
        }];
    }

    /**
     * The rows, tidied and checked.
     *
     * @return list<array<string, mixed>>
     */
    public function voters(): array
    {
        return $this->voters;
    }

    /** The file to keep with the list, or null when none was sent or it could not be checked. */
    public function keptFile(): ?UploadedFile
    {
        return $this->scanned ? $this->file('file') : null;
    }

    public function fileLeftOut(): bool
    {
        return ! $this->scanned && $this->file('file') !== null;
    }

    private function inspect(Validator $validator, UploadedFile $file): void
    {
        if (strtolower($file->getClientOriginalExtension()) === 'pdf' && file_get_contents($file->getRealPath(), false, null, 0, 5) !== '%PDF-') {
            $validator->errors()->add('file', __('voter_slips.file_type'));

            return;
        }
        if (! UploadMalwareScanner::required()) {
            return;
        }
        $verdict = app(UploadMalwareScanner::class)->scan($file);
        if ($verdict === false) {
            $validator->errors()->add('file', __('transfer.rejected'));
        }
        $this->scanned = $verdict === true;
    }
}
