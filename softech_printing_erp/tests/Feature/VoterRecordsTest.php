<?php

namespace Tests\Feature;

use App\Models\User;
use App\UploadMalwareScanner;
use App\VoterRecords;
use App\VoterSlips;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Mockery\MockInterface;
use Tests\Support\VoterShops;
use Tests\TestCase;

/**
 * M09: what a shop saves (lists, voters, centres, candidates) and what it makes from them. Every name, number and
 * address below is invented.
 */
class VoterRecordsTest extends TestCase
{
    use LazilyRefreshDatabase;
    use VoterShops;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Storage::fake('local');
    }

    public function test_a_list_is_saved_with_its_voters_and_its_file_encrypted(): void
    {
        [$tenant, $owner] = $this->authorizedShop('save-shop');
        $this->scanner(true);
        $file = UploadedFile::fake()->createWithContent('list.pdf', '%PDF-1.4 an invented list');

        $response = $this->post(route('voter-slips.lists.store'), [
            'title' => 'নমুনা ওয়ার্ড ৭', 'note' => 'নমুনা বিবরণ',
            'details' => json_encode(['district' => 'নমুনা', 'total' => 'ignored']),
            'voters' => json_encode([$this->voter(1), $this->voter(2), $this->voter(2, ['name' => 'নমুনা আবার'])]),
            'file' => $file,
        ], ['Accept' => 'application/json'])->assertCreated();

        $list = DB::table('voter_lists')->sole();
        $response->assertJson(['url' => route('voter-slips.lists.show', $list->id)]);
        $this->assertSame([$tenant, 'নমুনা ওয়ার্ড ৭', 2, 'list.pdf', $owner->id], [(int) $list->tenant_id, $list->title, (int) $list->voter_count, $list->original_name, (int) $list->created_by]);
        $this->assertSame('নমুনা', json_decode($list->details, true)['district']);
        $this->assertArrayNotHasKey('total', json_decode($list->details, true));

        $rows = DB::table('voters')->orderBy('serial')->get();
        $this->assertCount(2, $rows, 'a voter number seen twice is kept once');
        foreach (VoterRecords::SECRET as $column) {
            $this->assertStringNotContainsString('নমুনা', $rows[0]->{$column});
            $this->assertStringNotContainsString('1970', $rows[0]->{$column});
        }
        $this->assertSame('নমুনা ভোটার 1', Crypt::decryptString($rows[0]->name));
        $this->assertSame('999999900001', $rows[0]->voter_no);
        $this->assertStringNotContainsString('%PDF', Storage::disk('local')->get($list->original_path));

        $download = $this->get(route('voter-slips.lists.file', $list->id))->assertOk()->assertDownload('list.pdf');
        $this->assertSame('%PDF-1.4 an invented list', $download->streamedContent());
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', VoterSlips::IMPORTED)->count());
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', VoterSlips::DOWNLOADED)->count());
        $this->assertStringNotContainsString('নমুনা', DB::table('audit_logs')->where('subject_type', VoterSlips::DATASET)->pluck('changes')->implode(''));
    }

    public function test_a_row_that_cannot_be_kept_refuses_the_whole_list(): void
    {
        $this->authorizedShop('bad-shop');

        foreach ([
            ['voter_no' => '1234567890'],
            ['voter_no' => ''],
            ['name' => ''],
            ['name' => str_repeat('ক', 121)],
            ['address' => 'ফোন 01700000000'],
            ['birth_date' => '1970-02-30'],
            ['birth_date' => '01/01/1970'],
            ['serial' => 'abc'],
        ] as $change) {
            $this->postJson(route('voter-slips.lists.store'), ['title' => 'নমুনা', 'voters' => json_encode([$this->voter(1), $this->voter(2, $change)])])
                ->assertStatus(422)->assertJsonValidationErrors('voters');
        }
        $this->postJson(route('voter-slips.lists.store'), ['title' => 'নমুনা', 'voters' => '[]'])->assertJsonValidationErrors('voters');
        $this->postJson(route('voter-slips.lists.store'), ['title' => '', 'voters' => json_encode([$this->voter(1)])])->assertJsonValidationErrors('title');
        $this->assertSame(0, DB::table('voter_lists')->count());
        $this->assertSame(0, DB::table('voters')->count());
    }

    public function test_the_file_is_kept_only_with_a_clean_verdict_from_the_scanner(): void
    {
        $this->authorizedShop('scan-shop');
        $send = fn () => $this->post(route('voter-slips.lists.store'), [
            'title' => 'নমুনা', 'voters' => json_encode([$this->voter(1)]),
            'file' => UploadedFile::fake()->createWithContent('list.pdf', '%PDF-1.4 invented'),
        ], ['Accept' => 'application/json']);

        $this->scanner(false);
        $send()->assertStatus(422)->assertJsonValidationErrors('file');
        $this->assertSame(0, DB::table('voter_lists')->count());

        $this->scanner(null);
        $send()->assertCreated();
        $this->assertNull(DB::table('voter_lists')->value('original_path'));
        $this->assertSame([], Storage::disk('local')->allFiles('voter-lists'));

        $this->post(route('voter-slips.lists.store'), [
            'title' => 'নমুনা', 'voters' => json_encode([$this->voter(1)]),
            'file' => UploadedFile::fake()->createWithContent('list.pdf', 'not a pdf'),
        ], ['Accept' => 'application/json'])->assertJsonValidationErrors('file');
    }

    public function test_voters_are_searched_added_changed_and_removed(): void
    {
        [$tenant] = $this->authorizedShop('edit-shop');
        $list = $this->makeList($tenant, [$this->voter(1), $this->voter(2, ['name' => 'নমুনা রহিম', 'address' => 'নমুনা বাজার']), $this->voter(3)]);
        $show = route('voter-slips.lists.show', $list);

        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->component('VoterList', shouldExist: false)
            ->has('voters.data', 3)->where('voters.data.0.name', 'নমুনা ভোটার 1')->where('voters.data.0.voter_no', '999999900001')->where('list.count', 3));
        foreach (['রহিম', 'বাজার', '999999900002', '২'] as $term) {
            $this->get($show.'?q='.urlencode($term))->assertInertia(fn (AssertableInertia $page) => $page
                ->has('voters.data', 1)->where('voters.data.0.name', 'নমুনা রহিম'));
        }

        $this->post(route('voter-slips.voters.store', $list), $this->voter(4))->assertRedirect($show);
        $this->assertSame(4, (int) DB::table('voter_lists')->value('voter_count'));
        $this->from($show)->post(route('voter-slips.voters.store', $list), $this->voter(4))->assertSessionHasErrors('voter_no');
        $this->from($show)->post(route('voter-slips.voters.store', $list), $this->voter(5, ['voter_no' => '1234567890123']))->assertSessionHasErrors('voter_no');

        $voter = (int) DB::table('voters')->where('voter_no', '999999900004')->value('id');
        $this->put(route('voter-slips.voters.update', [$list, $voter]), $this->voter(4, ['name' => 'নমুনা বদল', 'voter_no' => '৯৯৯৯৯৯৯০০০০৪']))->assertRedirect($show);
        $this->get(route('voter-slips.voters.show', [$list, $voter]))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('VoterShow', shouldExist: false)->where('voter.name', 'নমুনা বদল')->where('voter.birth_date', '1970-01-02'));

        $this->delete(route('voter-slips.voters.destroy', [$list, $voter]))->assertRedirect($show);
        $this->assertSame(3, (int) DB::table('voter_lists')->value('voter_count'));
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', VoterSlips::VOTER_REMOVED)->count());
    }

    public function test_the_csv_download_is_written_down_and_cannot_run_a_formula(): void
    {
        [$tenant] = $this->authorizedShop('csv-shop');
        $list = $this->makeList($tenant, [$this->voter(1, ['name' => '=1+1'])]);

        $csv = $this->get(route('voter-slips.lists.csv', $list))->assertOk()->streamedContent();

        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $this->assertStringContainsString("'=1+1", $csv);
        $this->assertStringContainsString('৯৯৯৯৯৯৯০০০০১', $csv);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', VoterSlips::DOWNLOADED)->count());
    }

    public function test_a_polling_centre_is_typed_once_set_on_lists_and_deleting_it_keeps_them(): void
    {
        [$tenant] = $this->authorizedShop('centre-shop');
        $first = $this->makeList($tenant, [$this->voter(1)]);
        $second = $this->makeList($tenant, [$this->voter(2)]);

        $this->post(route('voter-slips.centres.store'), ['name' => 'নমুনা স্কুল', 'address' => 'নমুনাপুর', 'lists' => [$first, $second]])->assertRedirect();
        $centre = (int) DB::table('voter_centres')->value('id');
        $this->assertSame(2, DB::table('voter_lists')->where('voter_centre_id', $centre)->count());
        $this->from(route('voter-slips.centres.create'))->post(route('voter-slips.centres.store'), ['name' => 'নমুনা স্কুল'])->assertSessionHasErrors('name');

        $this->put(route('voter-slips.centres.update', $centre), ['name' => 'নমুনা স্কুল', 'lists' => [$second]])->assertRedirect();
        $this->assertNull(DB::table('voter_lists')->where('id', $first)->value('voter_centre_id'));
        $this->get(route('voter-slips.centres.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('VoterCentres', shouldExist: false)->where('centres.0.lists', 1)->where('centres.0.voters', 1));

        $this->delete(route('voter-slips.centres.destroy', $centre))->assertRedirect();
        $this->assertSame(2, DB::table('voter_lists')->count());
        $this->assertNull(DB::table('voter_lists')->where('id', $second)->value('voter_centre_id'));
    }

    public function test_a_centre_added_from_inside_another_page_answers_with_its_number(): void
    {
        $this->authorizedShop('inline-shop');

        $response = $this->postJson(route('voter-slips.centres.store'), ['name' => 'নমুনা স্কুল'])->assertCreated();
        $response->assertExactJson(['id' => (int) DB::table('voter_centres')->value('id'), 'name' => 'নমুনা স্কুল']);
        $this->postJson(route('voter-slips.centres.store'), ['name' => 'নমুনা স্কুল'])->assertJsonValidationErrors('name');
    }

    public function test_a_candidate_keeps_pictures_encrypted_and_needs_no_approval_tick(): void
    {
        [$tenant] = $this->authorizedShop('face-shop');
        $picture = 'data:image/png;base64,'.base64_encode('invented picture');
        $form = ['name' => 'নমুনা প্রার্থী', 'role' => 'member', 'ward' => '৭', 'phone' => '০১৭০০০০০০০০', 'photo' => $picture];

        $this->post(route('voter-slips.candidates.store'), $form)->assertRedirect();
        $candidate = DB::table('voter_candidates')->sole();
        $this->assertSame('01700000000', $candidate->phone);
        $this->assertStringNotContainsString('data:image', $candidate->photo);
        $this->getJson(route('voter-slips.candidates.pictures', $candidate->id))->assertExactJson(['photo' => $picture, 'symbol' => '', 'poster' => '']);

        $without = array_diff_key($form, ['photo' => 1]);
        $this->put(route('voter-slips.candidates.update', $candidate->id), [...$without, 'role' => 'chairman'])->assertRedirect();
        $this->assertNull(DB::table('voter_candidates')->value('ward'), 'a chairman has no ward');
        $this->assertNotNull(DB::table('voter_candidates')->value('photo'), 'a picture that was not sent stays');
        $this->put(route('voter-slips.candidates.update', $candidate->id), [...$form, 'photo' => ''])->assertRedirect();
        $this->assertNull(DB::table('voter_candidates')->value('photo'));

        $from = route('voter-slips.candidates.create');
        $this->from($from)->post(route('voter-slips.candidates.store'), ['name' => 'নমুনা', 'role' => 'member'])->assertSessionHasErrors('ward');
        $this->from($from)->post(route('voter-slips.candidates.store'), [...$form, 'photo' => 'data:text/html;base64,PGI+'])->assertSessionHasErrors('photo');
        $this->from($from)->post(route('voter-slips.candidates.store'), [...$form, 'role' => 'king'])->assertSessionHasErrors('role');

        $this->delete(route('voter-slips.candidates.destroy', $candidate->id))->assertRedirect();
        $this->assertSame(0, DB::table('voter_candidates')->where('tenant_id', $tenant)->count());
    }

    public function test_making_slips_hands_over_the_voters_and_keeps_only_the_choices(): void
    {
        [$tenant] = $this->authorizedShop('make-shop');
        $list = $this->makeList($tenant, [$this->voter(1), $this->voter(2), $this->voter(3)]);
        $candidate = $this->makeCandidate($tenant);

        $this->postJson(route('voter-slips.runs.store'), $this->choices([$list]))->assertJsonValidationErrors('lists');
        $this->setCentre($tenant, $list, 'নমুনা স্কুল');

        $response = $this->postJson(route('voter-slips.runs.store'), [...$this->choices([$list]), 'candidate' => $candidate, 'design' => 'tall'])
            ->assertCreated()->assertJsonCount(3, 'voters')->assertJsonPath('voters.0.voterNo', '999999900001')
            ->assertJsonPath('voters.0.centre', 'নমুনা স্কুল')->assertJsonPath('voters.0.birthDate', '1970-01-02')
            ->assertJsonPath('candidate.name', 'নমুনা প্রার্থী')->assertJsonPath('run.parts', 1);

        $run = DB::table('voter_slip_runs')->sole();
        $this->assertSame([3, 'নমুনা প্রার্থী', $response->json('run.id')], [(int) $run->slip_count, $run->candidate_name, (int) $run->id]);
        $this->assertStringNotContainsString('নমুনা ভোটার', $run->options);
        $this->assertStringNotContainsString('999999900001', $run->options);
        $usage = DB::table('usage_logs')->where('metric', VoterSlips::METRIC)->sole();
        $this->assertSame([$tenant, 3, 'voter-slip:run:'.$run->id.':1'], [(int) $usage->tenant_id, (int) $usage->units, $usage->event_key]);

        $this->postJson(route('voter-slips.runs.store'), [...$this->choices([$list]), 'who' => 'range', 'from' => '২', 'to' => '3', 'candidate' => $candidate, 'design' => 'wide'])
            ->assertCreated()->assertJsonCount(2, 'voters');
        $noted = DB::table('audit_logs')->where('tenant_id', $tenant)->where('event_code', VoterSlips::CANDIDATE_PRINTED)->sole();
        $this->assertEquals(['candidate' => 'নমুনা প্রার্থী'], json_decode($noted->changes, true));

        $picked = DB::table('voters')->where('serial', 2)->value('id');
        $this->postJson(route('voter-slips.runs.store'), [...$this->choices([]), 'who' => 'some', 'picked' => [$picked]])
            ->assertCreated()->assertJsonCount(1, 'voters')->assertJsonPath('voters.0.serial', '2')->assertJsonPath('candidate', null);
        $this->postJson(route('voter-slips.runs.store'), [...$this->choices([$list]), 'who' => 'range', 'from' => 50, 'to' => 60])->assertJsonValidationErrors('who');
        $this->postJson(route('voter-slips.runs.store'), [...$this->choices([$list]), 'size' => 7])->assertJsonValidationErrors('size');
        $this->postJson(route('voter-slips.runs.store'), [...$this->choices([$list]), 'printer_phone' => ''])->assertJsonValidationErrors('printer_phone');

        $this->get(route('voter-slips.show'))->assertInertia(fn (AssertableInertia $page) => $page->component('VoterSlips', shouldExist: false)
            ->has('runs', 3)->has('lists', 1)->has('candidates', 1)->where('printer.name', 'নমুনা প্রিন্টিং')->where('printer.phone', '01700000000'));
        $this->get(route('voter-slips.show', ['run' => $run->id]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('preset.step', 4)->where('preset.lists', [$list])->where('preset.candidate', $candidate));
        $this->get(route('voter-slips.show', ['list' => $list, 'voter' => $picked]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('preset.who', 'some')->where('preset.picked.0.id', $picked)->where('preset.picked.0.serial', 2));
        $this->get(route('voter-slips.runs.show', $run->id))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('VoterSlipRun', shouldExist: false)->where('run.count', 3)->missing('run.options.printer'));
    }

    public function test_voters_are_found_by_name_or_number_to_pick_for_a_run(): void
    {
        [$tenant] = $this->authorizedShop('find-shop');
        $list = $this->makeList($tenant, [$this->voter(1), $this->voter(2, ['name' => 'নমুনা রহিম'])]);

        $this->getJson(route('voter-slips.voters.search', ['lists' => [$list], 'q' => 'রহিম']))->assertOk()
            ->assertJsonCount(1, 'voters')->assertJsonPath('voters.0.serial', 2)->assertJsonMissingPath('voters.0.father');
        $this->getJson(route('voter-slips.voters.search', ['lists' => [$list], 'q' => '999999900001']))->assertJsonPath('voters.0.serial', 1);
        $this->getJson(route('voter-slips.voters.search', ['lists' => [$list], 'q' => '']))->assertExactJson(['voters' => []]);
        $this->getJson(route('voter-slips.voters.sample', ['list' => $list]))->assertOk()->assertJsonPath('voter.name', 'নমুনা ভোটার 1');
    }

    public function test_one_shop_never_reaches_what_another_shop_saved(): void
    {
        [$theirs] = $this->authorizedShop('their-shop');
        $list = $this->makeList($theirs, [$this->voter(1)]);
        $this->setCentre($theirs, $list, 'তাদের কেন্দ্র');
        $centre = (int) DB::table('voter_centres')->value('id');
        $candidate = $this->makeCandidate($theirs);
        $voter = (int) DB::table('voters')->value('id');
        $run = (int) $this->postJson(route('voter-slips.runs.store'), $this->choices([$list]))->assertCreated()->json('run.id');

        [$mine] = $this->authorizedShop('my-shop');
        foreach ([
            route('voter-slips.lists.show', $list), route('voter-slips.lists.edit', $list), route('voter-slips.lists.csv', $list),
            route('voter-slips.voters.show', [$list, $voter]), route('voter-slips.voters.create', $list),
            route('voter-slips.centres.show', $centre), route('voter-slips.candidates.show', $candidate),
            route('voter-slips.candidates.pictures', $candidate), route('voter-slips.runs.show', $run),
            route('voter-slips.voters.sample', ['list' => $list]),
        ] as $url) {
            $this->get($url)->assertNotFound();
        }
        $this->delete(route('voter-slips.lists.destroy', $list))->assertNotFound();
        $this->delete(route('voter-slips.voters.destroy', [$list, $voter]))->assertNotFound();
        $this->delete(route('voter-slips.centres.destroy', $centre))->assertNotFound();
        $this->delete(route('voter-slips.candidates.destroy', $candidate))->assertNotFound();
        $this->postJson(route('voter-slips.runs.store'), $this->choices([$list]))->assertJsonValidationErrors('lists.0');
        $this->postJson(route('voter-slips.runs.store'), [...$this->choices([]), 'who' => 'some', 'picked' => [$voter]])->assertJsonValidationErrors('who');
        $this->getJson(route('voter-slips.voters.search', ['lists' => [$list], 'q' => '999999900001']))->assertExactJson(['voters' => []]);
        $this->get(route('voter-slips.show', ['list' => $list, 'voter' => $voter]))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('lists', 0)->has('preset.picked', 0)->where('preset.lists', []));
        $this->getJson(route('voter-slips.backup.data'))->assertOk()->assertJsonCount(0, 'lists')->assertJsonCount(0, 'centres');

        $this->assertSame(1, DB::table('voters')->where('tenant_id', $theirs)->count());
        $this->assertSame(0, DB::table('voters')->where('tenant_id', $mine)->count());
    }

    public function test_a_list_is_deleted_when_the_days_the_reviewer_allowed_are_over(): void
    {
        [$tenant] = $this->authorizedShop('old-shop', retention: 10, days: 100);
        $this->makeList($tenant, [$this->voter(1)]);

        $this->travel(10)->days();
        $this->artisan('voter-slips:prune')->assertSuccessful();
        $this->assertSame(1, DB::table('voter_lists')->count(), 'the last day is still inside');

        $this->travel(1)->days();
        $this->artisan('voter-slips:prune')->assertSuccessful();
        $this->assertSame(0, DB::table('voter_lists')->count());
        $this->assertSame(0, DB::table('voters')->count());
        $wiped = DB::table('audit_logs')->where('event_code', VoterSlips::WIPED)->sole();
        $this->assertSame('expired', json_decode($wiped->changes, true)['reason']);
    }

    public function test_an_ended_authorization_deletes_the_lists_and_their_files_on_the_next_visit(): void
    {
        [$tenant] = $this->authorizedShop('gone-shop');
        $this->scanner(true);
        $this->post(route('voter-slips.lists.store'), [
            'title' => 'নমুনা', 'voters' => json_encode([$this->voter(1)]),
            'file' => UploadedFile::fake()->createWithContent('list.pdf', '%PDF-1.4 invented'),
        ], ['Accept' => 'application/json'])->assertCreated();
        $this->makeCandidate($tenant);
        $this->assertCount(1, Storage::disk('local')->allFiles('voter-lists'));

        $this->revoke($tenant);
        $this->get(route('voter-slips.lists.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('lists.data', 0)->where('gate.allowed', false));

        $this->assertSame(0, DB::table('voters')->count());
        $this->assertSame([], Storage::disk('local')->allFiles('voter-lists'));
        $this->assertSame(1, DB::table('voter_candidates')->count(), 'a candidate is not voter data');
    }

    public function test_without_a_running_plan_nothing_is_read_or_typed_but_everything_can_be_deleted(): void
    {
        [$tenant] = $this->authorizedShop('lapsed-shop');
        $list = $this->makeList($tenant, [$this->voter(1), $this->voter(2)]);
        $candidate = $this->makeCandidate($tenant);
        $voter = (int) DB::table('voters')->value('id');
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);

        $this->get(route('voter-slips.lists.show', $list))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('gate.allowed', false)->where('gate.planRunning', false)->where('voters', null)->where('list.count', 2));
        $this->get(route('voter-slips.voters.show', [$list, $voter]))->assertForbidden();
        $this->get(route('voter-slips.lists.csv', $list))->assertForbidden();
        $this->get(route('voter-slips.lists.create'))->assertForbidden();
        $this->getJson(route('voter-slips.backup.data'))->assertForbidden();
        $this->getJson(route('voter-slips.voters.search', ['lists' => [$list], 'q' => '999999900001']))->assertForbidden();
        $this->postJson(route('voter-slips.lists.store'), ['title' => 'নমুনা', 'voters' => json_encode([$this->voter(3)])])->assertForbidden();
        $this->post(route('voter-slips.voters.store', $list), $this->voter(3))->assertForbidden();
        $this->post(route('voter-slips.centres.store'), ['name' => 'নমুনা'])->assertForbidden();
        $this->post(route('voter-slips.candidates.store'), ['name' => 'নমুনা', 'role' => 'chairman'])->assertForbidden();
        $this->postJson(route('voter-slips.runs.store'), $this->choices([$list]))->assertForbidden();

        $this->delete(route('voter-slips.voters.destroy', [$list, $voter]))->assertRedirect();
        $this->delete(route('voter-slips.candidates.destroy', $candidate))->assertRedirect();
        $this->delete(route('voter-slips.lists.destroy', $list))->assertRedirect();
        $this->assertSame(0, DB::table('voters')->count());
    }

    public function test_a_backup_brings_back_what_is_missing_without_doubling(): void
    {
        [$tenant] = $this->authorizedShop('backup-shop');
        $list = $this->makeList($tenant, [$this->voter(1), $this->voter(2)]);
        $this->setCentre($tenant, $list, 'নমুনা স্কুল');
        $this->makeCandidate($tenant);
        $copy = $this->getJson(route('voter-slips.backup.data'))->assertOk()->assertJsonPath('lists.0.voters.0.name', 'নমুনা ভোটার 1')->json();

        $this->postJson(route('voter-slips.backup.restore'), $copy)->assertOk()
            ->assertExactJson(['centres' => 0, 'lists' => 0, 'voters' => 0, 'candidates' => 0, 'skipped' => 2]);

        $this->delete(route('voter-slips.lists.destroy', $list))->assertRedirect();
        DB::table('voter_candidates')->delete();
        DB::table('voter_centres')->delete();
        $copy['lists'][0]['voters'][] = ['voter_no' => '1234567890', 'name' => 'নমুনা বাদ'];

        $this->postJson(route('voter-slips.backup.restore'), $copy)->assertOk()
            ->assertExactJson(['centres' => 1, 'lists' => 1, 'voters' => 2, 'candidates' => 1, 'skipped' => 0]);
        $this->assertSame(DB::table('voter_centres')->value('id'), DB::table('voter_lists')->value('voter_centre_id'));
        $this->postJson(route('voter-slips.backup.restore'), ['version' => 2, 'centres' => [], 'lists' => [], 'candidates' => []])->assertJsonValidationErrors('version');
    }

    public function test_more_lists_candidates_and_runs_do_not_add_queries(): void
    {
        [$tenant] = $this->authorizedShop('query-shop');
        $list = $this->makeList($tenant, [$this->voter(1)]);
        $this->setCentre($tenant, $list, 'নমুনা স্কুল');
        $this->makeCandidate($tenant);
        // Before the first run the printer's line is read from the shop's own details, which takes two queries more.
        $this->postJson(route('voter-slips.runs.store'), $this->choices([$list]))->assertCreated();
        $count = function (string $url): int {
            $queries = 0;
            DB::listen(function (QueryExecuted $query) use (&$queries): void {
                $queries++;
            });
            $this->get($url)->assertOk();

            return $queries;
        };
        $pages = [route('voter-slips.show'), route('voter-slips.lists.index'), route('voter-slips.centres.index'), route('voter-slips.candidates.index')];
        foreach ($pages as $url) {
            $this->get($url);
        }
        $before = array_map($count, $pages);

        foreach (range(2, 5) as $serial) {
            $more = $this->makeList($tenant, [$this->voter($serial)]);
            $this->setCentre($tenant, $more, 'কেন্দ্র '.$serial);
            $this->makeCandidate($tenant, 'নমুনা '.Str::random(5));
            $this->postJson(route('voter-slips.runs.store'), $this->choices([$more]))->assertCreated();
        }

        $this->assertSame($before, array_map($count, $pages));
        $this->assertLessThanOrEqual(25, max($before));
    }

    private function scanner(?bool $verdict): void
    {
        $this->mock(UploadMalwareScanner::class, fn (MockInterface $mock) => $mock->shouldReceive('scan')->andReturn($verdict));
    }

    /**
     * An authorized shop with a running plan, its owner signed in.
     *
     * @return array{int, User}
     */
    private function authorizedShop(string $slug, int $retention = 30, int $days = 30): array
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner($slug);
        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays($days)->format('Y-m-d'), $retention);
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()->addDays($days + 1)]);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);

        return [$tenant, $owner];
    }

    /**
     * @param  array<string, mixed>  $change
     * @return array<string, mixed>
     */
    private function voter(int $serial, array $change = []): array
    {
        return [
            'serial' => $serial, 'voter_no' => '9999999'.str_pad((string) $serial, 5, '0', STR_PAD_LEFT), 'name' => 'নমুনা ভোটার '.$serial,
            'father' => 'নমুনা পিতা', 'mother' => 'নমুনা মাতা', 'address' => 'নমুনাপুর', 'birth_date' => '1970-01-02', 'area' => 'নমুনা এলাকা',
            ...$change,
        ];
    }

    /** @param list<array<string, mixed>> $voters */
    private function makeList(int $tenant, array $voters): int
    {
        return VoterRecords::create($tenant, null, ['title' => 'তালিকা '.Str::random(6), 'note' => null, 'voter_centre_id' => null, 'details' => VoterRecords::details([])], $voters);
    }

    private function setCentre(int $tenant, int $list, string $name): void
    {
        $centre = DB::table('voter_centres')->insertGetId(['tenant_id' => $tenant, 'name' => $name, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('voter_lists')->where('id', $list)->update(['voter_centre_id' => $centre]);
    }

    private function makeCandidate(int $tenant, string $name = 'নমুনা প্রার্থী'): int
    {
        return DB::table('voter_candidates')->insertGetId(['tenant_id' => $tenant, 'name' => $name, 'role' => 'member', 'ward' => '৭', 'created_at' => now(), 'updated_at' => now()]);
    }

    /**
     * @param  list<int>  $lists
     * @return array<string, mixed>
     */
    private function choices(array $lists): array
    {
        return [
            'lists' => $lists, 'who' => 'all', 'sort' => 'serial', 'size' => 4, 'language' => 'bn', 'fields' => ['father', 'address'],
            'printer_name' => 'নমুনা প্রিন্টিং', 'printer_address' => 'নমুনা বাজার', 'printer_phone' => '01700000000', 'printed_on' => now('Asia/Dhaka')->format('Y-m-d'),
        ];
    }
}
