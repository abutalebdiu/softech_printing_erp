<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\Http\Requests\ImportVoterListRequest;
use App\Http\Requests\SaveVoterListRequest;
use App\ListQuery;
use App\VoterRecords;
use App\VoterSlips;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Pagination\Paginator;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * M09: the voter lists of a shop. A list is read from its file in the browser and saved here with its voters; the
 * file is kept encrypted beside them. Typing, saving and downloading need a running authorization. Deleting does not.
 */
class VoterListController extends Controller
{
    private const PER_PAGE = 20;

    public function index(Request $request): Response
    {
        $tenantId = $this->tenant($request);
        $term = ListQuery::term($request);
        $centre = $request->query('centre');
        $lists = ListQuery::contains(VoterRecords::lists($tenantId), $term, ['voter_lists.title'])
            ->when($centre === 'none', fn (Builder $query) => $query->whereNull('voter_lists.voter_centre_id'))
            ->when(is_string($centre) && ctype_digit($centre), fn (Builder $query) => $query->where('voter_lists.voter_centre_id', (int) $centre));

        return Inertia::render('VoterLists', [
            'gate' => VoterSlips::gate($tenantId),
            'lists' => $lists->paginate(25)->withQueryString()->through(VoterRecords::listRow(...)),
            'centres' => DB::table('voter_centres')->where('tenant_id', $tenantId)->orderBy('name')->get(['id', 'name']),
            'query' => ['q' => $term, 'centre' => is_string($centre) ? $centre : ''],
            'currentUrl' => route('voter-slips.lists.index'),
            'createUrl' => route('voter-slips.lists.create'),
        ]);
    }

    public function create(Request $request): Response
    {
        $tenantId = $this->tenant($request);
        VoterSlips::ensureAllowed($tenantId);

        return Inertia::render('VoterListNew', [
            'centres' => DB::table('voter_centres')->where('tenant_id', $tenantId)->orderBy('name')->get(['id', 'name']),
            'limits' => ['voters' => VoterRecords::LIST_LIMIT, 'fileKb' => VoterRecords::FILE_LIMIT_KB],
            'storeUrl' => route('voter-slips.lists.store'),
            'indexUrl' => route('voter-slips.lists.index'),
            'centreStoreUrl' => route('voter-slips.centres.store'),
        ]);
    }

    public function store(ImportVoterListRequest $request): JsonResponse
    {
        $data = $request->validated();
        $id = VoterRecords::create($this->tenant($request), $request->user()->getKey(), [
            'title' => $data['title'],
            'note' => $data['note'] ?? null,
            'voter_centre_id' => $data['voter_centre_id'] ?? null,
            'details' => VoterRecords::details($data['details'] ?? []),
        ], $request->voters(), $request->keptFile());
        $request->session()->flash('status', __($request->fileLeftOut() ? 'voter_slips.list_saved_without_file' : 'voter_slips.list_saved'));

        return response()->json(['url' => route('voter-slips.lists.show', $id)], 201);
    }

    public function show(Request $request, int $list): Response
    {
        $tenantId = $this->tenant($request);
        $record = VoterRecords::list($tenantId, $list);
        $gate = VoterSlips::gate($tenantId);
        $term = ListQuery::term($request);
        $centre = $record->voter_centre_id === null ? null
            : DB::table('voter_centres')->where('tenant_id', $tenantId)->where('id', $record->voter_centre_id)->value('name');

        return Inertia::render('VoterList', [
            'gate' => $gate,
            'list' => [
                ...VoterRecords::listRow((object) [...(array) $record, 'centre' => $centre]),
                'details' => json_decode($record->details, true) ?: [],
                'fileName' => $record->original_name,
            ],
            'voters' => $gate['allowed'] ? $this->voters($request, $tenantId, $list, $term) : null,
            'query' => ['q' => $term],
            'currentUrl' => route('voter-slips.lists.show', $list),
            'addUrl' => route('voter-slips.voters.create', $list),
            'indexUrl' => route('voter-slips.lists.index'),
        ]);
    }

    public function edit(Request $request, int $list): Response
    {
        $tenantId = $this->tenant($request);
        VoterSlips::ensureAllowed($tenantId);
        $record = VoterRecords::list($tenantId, $list);

        return Inertia::render('VoterListEdit', [
            'list' => [
                'id' => (int) $record->id,
                'title' => $record->title,
                'note' => $record->note,
                'centreId' => $record->voter_centre_id === null ? null : (int) $record->voter_centre_id,
                'details' => VoterRecords::details(json_decode($record->details, true)),
            ],
            'centres' => DB::table('voter_centres')->where('tenant_id', $tenantId)->orderBy('name')->get(['id', 'name']),
            'saveUrl' => route('voter-slips.lists.update', $list),
            'backUrl' => route('voter-slips.lists.show', $list),
            'newCentreUrl' => route('voter-slips.centres.create'),
        ]);
    }

    public function update(SaveVoterListRequest $request, int $list): RedirectResponse
    {
        $tenantId = $this->tenant($request);
        VoterRecords::list($tenantId, $list);
        $data = $request->validated();
        DB::table('voter_lists')->where('tenant_id', $tenantId)->where('id', $list)->update([
            'title' => $data['title'],
            'note' => $data['note'] ?? null,
            'voter_centre_id' => $data['voter_centre_id'] ?? null,
            'details' => json_encode(VoterRecords::details($data['details']), JSON_THROW_ON_ERROR),
            'updated_at' => now(),
        ]);

        return to_route('voter-slips.lists.show', $list)->with('status', __('voter_slips.list_saved'));
    }

    public function destroy(Request $request, int $list): RedirectResponse
    {
        $tenantId = $this->tenant($request);
        VoterRecords::delete($tenantId, $request->user()->getKey(), VoterRecords::list($tenantId, $list), 'manual');

        return to_route('voter-slips.lists.index')->with('status', __('voter_slips.list_deleted'));
    }

    /**
     * The voters of a list as a CSV file that Excel opens. The voter number is written in Bangla digits, because
     * Excel turns twelve Latin digits into a number like 5.9E+11; the list page reads it back either way.
     */
    public function csv(Request $request, int $list): StreamedResponse
    {
        $tenantId = $this->tenant($request);
        VoterSlips::ensureAllowed($tenantId);
        $record = VoterRecords::list($tenantId, $list);
        $centre = (string) DB::table('voter_centres')->where('tenant_id', $tenantId)->where('id', $record->voter_centre_id)->value('name');
        $header = app()->getLocale() === 'bn'
            ? ['ক্রমিক', 'নাম', 'ভোটার নং', 'পিতা', 'মাতা', 'ঠিকানা', 'ভোটার এলাকা', 'জন্ম তারিখ', 'ভোট কেন্দ্র']
            : ['Serial', 'Name', 'Voter No', 'Father', 'Mother', 'Address', 'Area', 'Date of Birth', 'Centre'];
        $this->note($request, $tenantId, ['list' => $list, 'kind' => 'csv', 'rows' => (int) $record->voter_count]);
        $bangla = str_split('0123456789');

        return response()->streamDownload(function () use ($bangla, $centre, $header, $list, $tenantId): void {
            $file = fopen('php://output', 'wb');
            // Without the byte order mark, Excel reads Bangla as nonsense.
            fwrite($file, "\xEF\xBB\xBF");
            fputcsv($file, $header, escape: '');
            foreach (VoterRecords::voters($tenantId, $list) as $voter) {
                fputcsv($file, array_map($this->safeCell(...), [
                    (string) $voter['serial'], $voter['name'], str_replace($bangla, mb_str_split('০১২৩৪৫৬৭৮৯'), $voter['voter_no']),
                    $voter['father'], $voter['mother'], $voter['address'], $voter['area'], $voter['birth_date'], $centre,
                ]), escape: '');
            }
            fclose($file);
        }, 'voter-list-'.$list.'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** The file a list was read from, as it was uploaded. */
    public function file(Request $request, int $list): StreamedResponse
    {
        $tenantId = $this->tenant($request);
        VoterSlips::ensureAllowed($tenantId);
        $record = VoterRecords::list($tenantId, $list);
        abort_if($record->original_path === null || ! VoterRecords::hasFile($record->original_path), 404);
        $this->note($request, $tenantId, ['list' => $list, 'kind' => 'file']);

        return response()->streamDownload(
            fn () => VoterRecords::streamFile($record->original_path),
            preg_replace('/[\/\\\\]+/', '-', $record->original_name),
            ['Content-Type' => 'application/octet-stream'],
        );
    }

    /**
     * One page of a list's voters. Names and addresses are encrypted, so a search by words opens every row of the
     * list; a search by number is answered by the database.
     */
    private function voters(Request $request, int $tenantId, int $list, string $term): LengthAwarePaginator
    {
        $query = DB::table('voters')->where('tenant_id', $tenantId)->where('voter_list_id', $list)->orderBy('serial')->orderBy('id');
        $digits = VoterRecords::latinDigits($term);
        if ($term !== '' && ctype_digit($digits)) {
            $query->where(fn (Builder $group) => $group->where('voter_no', 'like', $digits.'%')->orWhere('serial', (int) substr($digits, 0, 9)));
        }
        $page = Paginator::resolveCurrentPage();

        if ($term === '' || ctype_digit($digits)) {
            $total = (clone $query)->count();
            $voters = $query->forPage($page, self::PER_PAGE)->get()->map(VoterRecords::open(...));
        } else {
            $found = $query->cursor()->map(VoterRecords::open(...))->filter(fn (array $voter): bool => VoterRecords::matches($voter, $term))->collect()->values();
            $total = $found->count();
            $voters = $found->forPage($page, self::PER_PAGE)->values();
        }

        return (new LengthAwarePaginator(
            $voters->map(fn (array $voter): array => [
                ...$voter,
                'showUrl' => route('voter-slips.voters.show', [$list, $voter['id']]),
                'editUrl' => route('voter-slips.voters.edit', [$list, $voter['id']]),
                'deleteUrl' => route('voter-slips.voters.destroy', [$list, $voter['id']]),
            ]),
            $total,
            self::PER_PAGE,
            $page,
            ['path' => route('voter-slips.lists.show', $list)],
        ))->appends($term === '' ? [] : ['q' => $term]);
    }

    /** A cell that a spreadsheet would run as a formula is written as text. */
    private function safeCell(string $value): string
    {
        return preg_match('/\A[=+\-@\t\r]/', $value) === 1 ? "'".$value : $value;
    }

    /** @param array<string, mixed> $details */
    private function note(Request $request, int $tenantId, array $details): void
    {
        AuditLog::append(VoterSlips::DOWNLOADED, VoterSlips::DATASET, $tenantId, $tenantId, $request->user()->getKey(), $details);
    }

    private function tenant(Request $request): int
    {
        return (int) $request->attributes->get('voterSlipWorkspace')->tenant_id;
    }
}
