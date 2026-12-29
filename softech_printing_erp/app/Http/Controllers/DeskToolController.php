<?php

namespace App\Http\Controllers;

use App\DeskTool;
use App\Http\Requests\SaveMemoDesignRequest;
use App\MemoDesigns;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DeskToolController extends Controller
{
    public function studio(Request $request, string $tool): Response
    {
        $tool = DeskTool::from($tool);
        $workspace = $tool->workspace($request);

        return Inertia::render($tool->page(), [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            ...match ($tool) {
                DeskTool::PhotoSheet => ['segmentationBase' => asset('segmentation')],
                DeskTool::MemoBook => ['designs' => MemoDesigns::list($workspace->tenant_id), 'designsUrl' => route('memo-book.designs.store')],
                default => [],
            },
        ]);
    }

    public function storeDesign(SaveMemoDesignRequest $request): RedirectResponse
    {
        $input = $request->validated();
        MemoDesigns::save(DeskTool::MemoBook->workspace($request), $request->user(), $input['name'], $input['design']);

        return to_route('memo-book.studio')->with('status', __('memo.saved'));
    }

    public function destroyDesign(Request $request, int $design): RedirectResponse
    {
        MemoDesigns::delete(DeskTool::MemoBook->workspace($request), $request->user(), $design);

        return to_route('memo-book.studio')->with('status', __('memo.deleted'));
    }
}
