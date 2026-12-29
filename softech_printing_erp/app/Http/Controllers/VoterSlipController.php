<?php

namespace App\Http\Controllers;

use App\Http\Requests\MakeVoterSlipsRequest;
use App\ShopSettings;
use App\SubscriptionAccess;
use App\UsageLog;
use App\VoterCandidates;
use App\VoterRecords;
use App\VoterSlips;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * M09: making slips (FR-09-10 to 09-15). The shop chooses a candidate, the voters, a design and the printer's line;
 * the server hands those voters to the browser, which draws the PDF. What is kept of a run is the choices and the
 * count, never a voter's name or details.
 */
class VoterSlipController extends Controller
{
    /** The most voters a search shows. */
    private const FOUND = 20;

    public function show(Request $request): Response
    {
        $workspace = $request->attributes->get('voterSlipWorkspace');
        $tenantId = (int) $workspace->tenant_id;
        $gate = VoterSlips::gate($tenantId);
        $runs = DB::table('voter_slip_runs')->where('tenant_id', $tenantId)->orderByDesc('id')->limit(30)
            ->get(['id', 'candidate_name', 'slip_count', 'part_count', 'options', 'created_at']);
        $lists = VoterRecords::lists($tenantId)->get()->map(VoterRecords::listRow(...));

        return Inertia::render('VoterSlips', [
            'gate' => $gate,
            'today' => VoterSlips::today(),
            'election' => (string) (VoterSlips::authorization($tenantId)['election'] ?? ''),
            'lists' => $lists,
            'centres' => DB::table('voter_centres')->where('tenant_id', $tenantId)->orderBy('name')->get(['id', 'name']),
            'candidates' => DB::table('voter_candidates')->where('tenant_id', $tenantId)->orderByDesc('id')->get()
                ->map(fn (object $candidate): array => [
                    ...VoterCandidates::describe($candidate),
                    'picturesUrl' => route('voter-slips.candidates.pictures', $candidate->id),
                ]),
            'runs' => $runs->map(fn (object $run): array => [
                'id' => (int) $run->id,
                'at' => $run->created_at,
                'candidate' => $run->candidate_name,
                'count' => (int) $run->slip_count,
                'size' => (int) (json_decode($run->options, true)['size'] ?? 0),
                'showUrl' => route('voter-slips.runs.show', $run->id),
                'againUrl' => route('voter-slips.show', ['run' => $run->id]),
            ]),
            'printer' => $this->printer($workspace, $runs->first()),
            'preset' => $this->preset($request, $tenantId, $gate['allowed'], $lists),
            'limits' => ['run' => VoterRecords::RUN_LIMIT, 'part' => VoterSlips::BATCH_LIMIT, 'picked' => VoterSlips::BATCH_LIMIT],
            'urls' => [
                'make' => route('voter-slips.runs.store'),
                'search' => route('voter-slips.voters.search'),
                'sample' => route('voter-slips.voters.sample'),
                'newList' => route('voter-slips.lists.create'),
                'newCandidate' => route('voter-slips.candidates.create'),
            ],
        ]);
    }

    /**
     * Gives the browser the voters of one run and writes the run down: the choices, the count, and for a candidate
     * their name (FR-09-11, 09-12, 09-15). The count goes to the usage record, one row for each PDF.
     */
    public function store(MakeVoterSlipsRequest $request): JsonResponse
    {
        $tenantId = (int) $request->attributes->get('voterSlipWorkspace')->tenant_id;
        $data = $request->validated();
        $voters = $this->chosen($tenantId, $data);
        if ($voters === []) {
            throw ValidationException::withMessages(['who' => __('voter_slips.no_voters')]);
        }
        $candidate = isset($data['candidate']) ? VoterCandidates::find($tenantId, (int) $data['candidate']) : null;
        $count = count($voters);
        $parts = (int) ceil($count / VoterSlips::BATCH_LIMIT);
        $subscriptionId = SubscriptionAccess::effective($tenantId)->id;

        $id = DB::transaction(function () use ($candidate, $count, $data, $parts, $request, $subscriptionId, $tenantId): int {
            $id = DB::table('voter_slip_runs')->insertGetId([
                'tenant_id' => $tenantId,
                'voter_candidate_id' => $candidate?->id,
                'candidate_name' => $candidate?->name,
                'user_id' => $request->user()->getKey(),
                'options' => json_encode($this->options($data), JSON_THROW_ON_ERROR),
                'slip_count' => $count,
                'part_count' => $parts,
                'created_at' => now(),
            ]);
            for ($part = 1; $part <= $parts; $part++) {
                $units = min(VoterSlips::BATCH_LIMIT, $count - ($part - 1) * VoterSlips::BATCH_LIMIT);
                UsageLog::record($tenantId, $subscriptionId, VoterSlips::METRIC, 'voter-slip:run:'.$id.':'.$part, (string) $units);
            }
            if ($candidate !== null) {
                VoterSlips::noteCandidate($tenantId, $request->user()->getKey(), $candidate->name);
            }

            return $id;
        });

        return response()->json([
            'run' => ['id' => $id, 'count' => $count, 'parts' => $parts, 'url' => route('voter-slips.runs.show', $id)],
            'voters' => $voters,
            'candidate' => $candidate === null ? null : [...VoterCandidates::describe($candidate), ...VoterCandidates::pictures($candidate)],
        ], 201);
    }

    public function run(Request $request, int $run): Response
    {
        $tenantId = (int) $request->attributes->get('voterSlipWorkspace')->tenant_id;
        $record = DB::table('voter_slip_runs')->where('tenant_id', $tenantId)->where('id', $run)->first();
        abort_if($record === null, 404);
        $options = json_decode($record->options, true);

        return Inertia::render('VoterSlipRun', [
            'gate' => VoterSlips::gate($tenantId),
            'run' => [
                'id' => $run,
                'at' => $record->created_at,
                'candidate' => $record->candidate_name,
                'count' => (int) $record->slip_count,
                'parts' => (int) $record->part_count,
                'options' => array_diff_key($options, ['picked' => 1, 'printer' => 1]),
                'picked' => count($options['picked'] ?? []),
                'lists' => DB::table('voter_lists')->where('tenant_id', $tenantId)->whereIn('id', $options['lists'] ?? [])->pluck('title'),
            ],
            'againUrl' => route('voter-slips.show', ['run' => $run]),
            'backUrl' => route('voter-slips.show'),
        ]);
    }

    /** Voters of the chosen lists whose number, serial, name or address holds what was typed. */
    public function search(Request $request): JsonResponse
    {
        $tenantId = (int) $request->attributes->get('voterSlipWorkspace')->tenant_id;
        VoterSlips::ensureAllowed($tenantId);
        $term = mb_substr(trim((string) $request->query('q')), 0, 60);
        $digits = VoterRecords::latinDigits($term);
        if ($term === '') {
            return response()->json(['voters' => []]);
        }

        $query = DB::table('voters')->where('tenant_id', $tenantId)
            ->whereIn('voter_list_id', array_map('intval', array_slice((array) $request->query('lists'), 0, 200)))
            ->orderBy('voter_list_id')->orderBy('serial')->orderBy('id');
        if (ctype_digit($digits)) {
            $query->where(fn (Builder $group) => $group->where('voter_no', 'like', $digits.'%')->orWhere('serial', (int) substr($digits, 0, 9)));
        }
        $found = $query->cursor()
            ->map(fn (object $row): array => [...VoterRecords::open($row), 'listId' => (int) $row->voter_list_id])
            ->filter(fn (array $voter): bool => VoterRecords::matches($voter, $term))
            ->take(self::FOUND)
            ->map($this->picked(...))
            ->values()->all();

        return response()->json(['voters' => $found]);
    }

    /** The first voter of a list, for the picture of how a slip will look. */
    public function sample(Request $request): JsonResponse
    {
        $tenantId = (int) $request->attributes->get('voterSlipWorkspace')->tenant_id;
        VoterSlips::ensureAllowed($tenantId);
        $list = VoterRecords::list($tenantId, (int) $request->query('list'));
        $voter = VoterRecords::voters($tenantId, (int) $list->id)->first();
        $centre = (string) DB::table('voter_centres')->where('tenant_id', $tenantId)->where('id', $list->voter_centre_id)->value('name');

        return response()->json(['voter' => $voter === null ? null : $this->slipVoter($voter, $centre)]);
    }

    /**
     * The voters of a run, list by list in the order of their serial numbers. Every list they come from must have
     * a polling centre, because the slip says where to vote.
     *
     * @param  array<string, mixed>  $data
     * @return list<array<string, string>>
     */
    private function chosen(int $tenantId, array $data): array
    {
        $rows = DB::table('voters')->where('tenant_id', $tenantId)->orderBy('serial')->orderBy('id');
        if ($data['who'] === 'some') {
            $rows->whereIn('id', $data['picked']);
            $listIds = (clone $rows)->reorder()->distinct()->pluck('voter_list_id')->all();
        } else {
            $listIds = $data['lists'];
            $rows->whereIn('voter_list_id', $listIds);
            if ($data['who'] === 'range') {
                $rows->whereBetween('serial', [(int) $data['from'], (int) $data['to']]);
            }
        }
        if ((clone $rows)->reorder()->count() > VoterRecords::RUN_LIMIT) {
            throw ValidationException::withMessages(['who' => __('voter_slips.too_many', ['limit' => VoterRecords::RUN_LIMIT])]);
        }

        $lists = VoterRecords::lists($tenantId)->whereIn('voter_lists.id', $listIds)->get()->keyBy('id');
        $voters = [];
        foreach ($listIds as $listId) {
            $list = $lists->get($listId);
            if ($list === null) {
                continue;
            }
            if ($list->centre === null) {
                throw ValidationException::withMessages(['lists' => __('voter_slips.no_centre', ['title' => $list->title])]);
            }
            foreach ((clone $rows)->where('voter_list_id', $listId)->cursor() as $row) {
                $voters[] = $this->slipVoter(VoterRecords::open($row), $list->centre);
            }
        }

        return $voters;
    }

    /**
     * A voter as the drawing code in the browser takes one.
     *
     * @param  array<string, mixed>  $voter
     * @return array<string, string>
     */
    private function slipVoter(array $voter, string $centre): array
    {
        return [
            'serial' => (string) $voter['serial'],
            'name' => $voter['name'],
            'voterNo' => $voter['voter_no'],
            'centre' => $centre,
            'area' => $voter['area'],
            'father' => $voter['father'],
            'mother' => $voter['mother'],
            'address' => $voter['address'],
            'birthDate' => $voter['birth_date'],
        ];
    }

    /**
     * @param  array<string, mixed>  $voter
     * @return array{id: int, listId: int, serial: ?int, name: string, voterNo: string}
     */
    private function picked(array $voter): array
    {
        return ['id' => $voter['id'], 'listId' => $voter['listId'], 'serial' => $voter['serial'], 'name' => $voter['name'], 'voterNo' => $voter['voter_no']];
    }

    /**
     * The choices of a run as they are kept. Voters are named by their row numbers only.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function options(array $data): array
    {
        $who = $data['who'];

        return [
            'lists' => array_map('intval', $data['lists'] ?? []),
            'who' => $who,
            'from' => $who === 'range' ? (int) $data['from'] : null,
            'to' => $who === 'range' ? (int) $data['to'] : null,
            'picked' => $who === 'some' ? array_map('intval', $data['picked']) : [],
            'sort' => $data['sort'],
            'design' => isset($data['candidate']) ? $data['design'] : null,
            'size' => (int) $data['size'],
            'language' => $data['language'],
            'fields' => array_values($data['fields']),
            'printer' => ['name' => $data['printer_name'], 'address' => $data['printer_address'], 'phone' => $data['printer_phone']],
        ];
    }

    /**
     * What the printer's line starts with: what was typed last time, or else the shop's own name, address and phone.
     *
     * @return array{name: string, address: string, phone: string}
     */
    private function printer(object $workspace, ?object $lastRun): array
    {
        $last = $lastRun === null ? [] : (json_decode($lastRun->options, true)['printer'] ?? []);
        if ($last !== []) {
            return ['name' => $last['name'], 'address' => $last['address'], 'phone' => $last['phone']];
        }
        $branch = DB::table('branches')->where('tenant_id', $workspace->tenant_id)->where('id', $workspace->branch_id)->value('address');
        $profile = ShopSettings::letterhead($workspace);
        $bangla = app()->getLocale() === 'bn';

        return [
            'name' => (string) ($bangla ? ($workspace->name_bn ?: $workspace->name_en) : ($workspace->name_en ?: $workspace->name_bn)),
            'address' => (string) ($branch ?: ($bangla ? ($profile['address_bn'] ?? $profile['address_en']) : ($profile['address_en'] ?? $profile['address_bn']))),
            'phone' => (string) $profile['phone'],
        ];
    }

    /**
     * What the page starts with when it was opened from a list, a centre, a candidate, a voter or an earlier run.
     * Anything in the address that is not the shop's own is ignored.
     *
     * @param  Collection<int, array<string, mixed>>  $lists
     * @return array<string, mixed>
     */
    private function preset(Request $request, int $tenantId, bool $allowed, Collection $lists): array
    {
        $number = fn (string $key): int => (int) (is_string($request->query($key)) ? $request->query($key) : 0);
        $preset = [];
        if (($run = $number('run')) > 0) {
            $record = DB::table('voter_slip_runs')->where('tenant_id', $tenantId)->where('id', $run)->first(['options', 'voter_candidate_id']);
            if ($record !== null) {
                $preset = array_diff_key(json_decode($record->options, true), ['printer' => 1]);
                $preset = [...$preset, 'candidate' => $record->voter_candidate_id, 'step' => 4];
            }
        }
        if (($candidate = $number('candidate')) > 0) {
            $preset['candidate'] = $candidate;
        }
        if (($list = $number('list')) > 0) {
            $preset['lists'] = [$list];
        }
        if (($centre = $number('centre')) > 0) {
            $preset['lists'] = $lists->where('centreId', $centre)->pluck('id')->all();
        }
        if (($voter = $number('voter')) > 0) {
            $preset['who'] = 'some';
            $preset['picked'] = [$voter];
        }
        if (isset($preset['lists'])) {
            $preset['lists'] = array_values(array_intersect($preset['lists'], $lists->pluck('id')->all()));
        }
        $picked = $preset['picked'] ?? [];
        $preset['picked'] = $allowed && $picked !== []
            ? DB::table('voters')->where('tenant_id', $tenantId)->whereIn('id', $picked)->orderBy('serial')->get()
                ->map(fn (object $row): array => $this->picked([...VoterRecords::open($row), 'listId' => (int) $row->voter_list_id]))->all()
            : [];

        return $preset;
    }
}
