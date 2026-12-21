<script lang="ts">
  import { untrack } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import {
    runEnrichment,
    ALL_ENRICHMENT_KINDS,
    ENRICHMENT_KINDS,
    type EnrichmentKind,
    type EnrichmentResult,
  } from '$lib/enrichment';
  import { getGeneNames, getPanelMembers, type PanelMember } from '$lib/queries';
  import EnrichmentDotPlot from '$lib/components/EnrichmentDotPlot.svelte';
  import EnrichmentHeatmap from '$lib/components/EnrichmentHeatmap.svelte';
  import GenePill from '$lib/components/GenePill.svelte';
  import PlotExportMenu from '$lib/components/PlotExportMenu.svelte';
  import { Card, CardContent } from '$lib/components/ui/card';
  import { Badge } from '$lib/components/ui/badge';
  import { Button } from '$lib/components/ui/button';
  import { cn } from '$lib/utils';
  import Download from 'lucide-svelte/icons/download';
  import TableIcon from 'lucide-svelte/icons/table';
  import CircleDot from 'lucide-svelte/icons/circle-dot';
  import Share2 from 'lucide-svelte/icons/share-2';
  import LayoutGrid from 'lucide-svelte/icons/layout-grid';
  import EnrichmentCnetplot from '$lib/components/EnrichmentCnetplot.svelte';
  import { toast } from 'svelte-sonner';
  import { datasets } from '$lib/stores/datasets.svelte';
  import ControlHint from '$lib/components/ControlHint.svelte';
  import { resolve } from '$app/paths';
  import X from 'lucide-svelte/icons/x';
  import { fmtP } from '$lib/format';
  import { termHref } from '$lib/term-link';
  import { parseGeneList } from '$lib/gene-parse';
  import { downloadTsv } from '$lib/download';
  import {
    loadGoSemData,
    revigoReduce,
    goAdapter,
    geneSetAdapter,
    REVIGO_MAX_TERMS,
    type CollapseGroup,
    type GoSemData,
  } from '$lib/go-revigo';
  import ChevronRight from 'lucide-svelte/icons/chevron-right';
  import ChevronDown from 'lucide-svelte/icons/chevron-down';

  let {
    ids,
    imported,
    onHighlight,
    onResults,
    onActive,
    initialBackground = null,
  }: {
    ids: string[];
    imported?: Partial<Record<EnrichmentKind, EnrichmentResult[]>>;
    // Called on row click; parent uses this to spotlight term members on a sibling visual
    // (e.g. the volcano on /enrichment). Null clears the highlight.
    onHighlight?: (sel: { term_id: string; kind: EnrichmentKind } | null) => void;
    // Called whenever live results change so the parent can stash them in a saved Session
    // for restore without recomputing.
    onResults?: (results: Partial<Record<EnrichmentKind, EnrichmentResult[]>>) => void;
    /** Fires with the kind whose tab is showing, for the methods text. */
    onActive?: (kind: EnrichmentKind) => void;
    // Null leaves the ORA default, the full annotated genome.
    initialBackground?: { genes: string[]; label: string } | null;
  } = $props();

  let highlightedRow = $state<string | null>(null);
  function toggleHighlight(r: EnrichmentResult) {
    if (!onHighlight) return;
    const key = active + ':' + r.term_id;
    if (highlightedRow === key) {
      highlightedRow = null;
      onHighlight(null);
    } else {
      highlightedRow = key;
      onHighlight({ term_id: r.term_id, kind: active });
    }
  }

  const isImported = $derived(!!imported);

  // Bubble result changes to parent for session-blob capture; drop null/empty kinds.
  $effect(() => {
    if (!onResults) return;
    const out: Partial<Record<EnrichmentKind, EnrichmentResult[]>> = {};
    for (const k of Object.keys(results) as EnrichmentKind[]) {
      const r = results[k];
      if (r && r.length > 0) out[k] = r;
    }
    onResults(out);
  });

  const ALL_KINDS = ALL_ENRICHMENT_KINDS;
  const KINDS = ENRICHMENT_KINDS;

  let active = $state<EnrichmentKind>('go');
  $effect(() => onActive?.(active));
  let viewMode = $state<'table' | 'plot' | 'cnet' | 'heatmap'>('table');
  // Lazy name resolution: a bulk upfront query over all overlaps froze the page on large input
  // sets (5-20k tokens in the fuzzy SQL path). Resolve only on expand, scoped to that term's hits.
  const geneNameMap: Map<string, string> = new SvelteMap();
  const resolvedTerms: Set<string> = new SvelteSet();
  function geneLabel(id: string): string {
    return geneNameMap.get(id) ?? id;
  }
  async function resolveOverlap(term_id: string, ids: string[]) {
    if (resolvedTerms.has(term_id)) return;
    resolvedTerms.add(term_id);
    if (ids.length === 0) return;
    const missing = ids.filter((id) => !geneNameMap.has(id));
    if (missing.length === 0) return;
    const meta = await getGeneNames(missing);
    for (const id of missing) {
      const m = meta.get(id);
      geneNameMap.set(id, m?.gene_name || m?.sequence_name || id);
    }
  }
  // On heatmap view, pre-resolve names for the top-25 rows; runs once per (active, kind) pair.
  $effect(() => {
    if (viewMode !== 'heatmap') return;
    const rows = activeResults;
    if (rows.length === 0) return;
    const top = rows
      .slice()
      .sort((a, b) => a.p - b.p || a.q - b.q)
      .slice(0, 25);
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const ids = new Set<string>();
    for (const r of top) for (const g of r.overlap) ids.add(g);
    untrack(() => {
      void resolveOverlap(`__heatmap:${active}`, [...ids]);
    });
  });
  let results = $state<Record<EnrichmentKind, EnrichmentResult[] | null>>({
    go: null,
    phenotype: null,
    wormcat: null,
    neuronal: null,
    tissue: null,
    disease: null,
    domain: null,
    'cell-type': null,
    synaptogenesis: null,
    pathway: null,
  });
  let loading = $state<Record<EnrichmentKind, boolean>>({
    go: false,
    phenotype: false,
    wormcat: false,
    neuronal: false,
    tissue: false,
    disease: false,
    domain: false,
    'cell-type': false,
    synaptogenesis: false,
    pathway: false,
  });
  let elapsed = $state<Record<EnrichmentKind, number>>({
    go: 0,
    phenotype: 0,
    wormcat: 0,
    neuronal: 0,
    tissue: 0,
    disease: 0,
    domain: 0,
    'cell-type': 0,
    synaptogenesis: 0,
    pathway: 0,
  });
  let loadToken = 0;
  let plotSvg = $state<SVGSVGElement | null>(null);
  let plotSort = $state<'q' | 'fold' | 'k'>('q');

  $effect(() => {
    if (imported) {
      const im = imported;
      untrack(() => {
        results = {
          go: im.go ?? [],
          phenotype: im.phenotype ?? [],
          wormcat: im.wormcat ?? [],
          neuronal: im.neuronal ?? [],
          tissue: im.tissue ?? [],
          disease: im.disease ?? [],
          domain: im.domain ?? [],
          'cell-type': im['cell-type'] ?? [],
          synaptogenesis: im.synaptogenesis ?? [],
          pathway: im.pathway ?? [],
        };
        // Prefer the first non-empty kind as the active tab
        const firstWithData = (KINDS.find((k) => (im[k.key] ?? []).length > 0) ?? KINDS[0]).key;
        active = firstWithData;
      });
      return;
    }
    const fp = ids.join(',');
    void fp;
    untrack(() => {
      results = {
        go: null,
        phenotype: null,
        wormcat: null,
        neuronal: null,
        tissue: null,
        disease: null,
        domain: null,
        'cell-type': null,
        synaptogenesis: null,
        pathway: null,
      };
      runFor(active);
    });
  });

  let customBackground = $state<string[]>([]);
  let backgroundLabel = $state<string>('');
  let appliedBackground = $state<string>('');

  $effect(() => {
    const bg = initialBackground;
    const key = bg ? `${bg.label}:${bg.genes.length}` : '';
    if (key === appliedBackground) return;
    appliedBackground = key;
    untrack(() => (bg ? setBackground(bg.genes, bg.label) : setBackground([], '')));
  });

  $effect(() => {
    if (isImported) return;
    const k = active;
    untrack(() => {
      if (ids.length >= 2 && results[k] === null && !loading[k]) {
        runFor(k);
      }
    });
  });

  async function runFor(kind: EnrichmentKind) {
    if (ids.length < 2) return;
    const my = ++loadToken;
    loading[kind] = true;
    try {
      const { results: r, elapsedMs } = await runEnrichment(ids, kind, {
        minK: 2,
        maxQ: 1,
        background: customBackground.length > 0 ? customBackground : undefined,
      });
      if (my !== loadToken && results[kind] !== null) return;
      results[kind] = r;
      elapsed[kind] = elapsedMs;
    } catch (e) {
      toast.error('Enrichment failed', { description: String(e) });
      results[kind] = [];
    } finally {
      loading[kind] = false;
    }
  }

  // Custom background for the hypergeometric universe; empty = full annotated genome (ORA default).
  function setBackground(genes: string[], label: string) {
    customBackground = genes;
    backgroundLabel = label;
    // Invalidate all kinds so they recompute against the new universe.
    results = {
      go: null,
      phenotype: null,
      wormcat: null,
      neuronal: null,
      tissue: null,
      disease: null,
      domain: null,
      'cell-type': null,
      synaptogenesis: null,
      pathway: null,
    };
    runFor(active);
  }
  function clearBackground() {
    setBackground([], '');
  }

  // `collapsed` writes the reduced list as its own file, next to the full export.
  function exportTsv(collapsed = false) {
    const r = collapsed ? groupedResults.map((g) => g.rep) : activeResults;
    if (r.length === 0) {
      toast.error('Nothing to export');
      return;
    }
    const folded = new Map(groupedResults.map((g) => [g.rep.term_id, g.children]));
    const ts = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
    const qTag = effQ >= 1 ? 'all' : `q${effQ}`;
    downloadTsv(
      `enrichment_${active}_${qTag}${collapsed ? `_${collapseTag}` : ''}_${ts}.tsv`,
      [
        { header: 'term_id', get: (row) => row.term_id },
        { header: 'name', get: (row) => row.name },
        { header: 'namespace', get: (row) => row.namespace ?? '' },
        { header: 'k', get: (row) => row.k },
        { header: 'K', get: (row) => row.K },
        { header: 'n', get: (row) => row.n },
        { header: 'N', get: (row) => row.N },
        { header: 'fold', get: (row) => row.fold.toFixed(3) },
        { header: 'p', get: (row) => row.p.toExponential(3) },
        { header: 'q', get: (row) => row.q.toExponential(3) },
        ...(collapsed
          ? [
              {
                header: 'folded_terms',
                get: (row: EnrichmentResult) =>
                  (folded.get(row.term_id) ?? []).map((c) => c.term_id).join('|'),
              },
            ]
          : []),
      ],
      r,
    );
    toast.success('Exported', { description: `${r.length} ${active} terms` });
  }

  const SIG_THRESHOLD = 0.05;
  // Filtered here, not in the worker, so loosening the cutoff needs no recompute.
  // BH correction runs over all candidates either way.
  let qCutoff = $state(SIG_THRESHOLD);
  // Clearing the input yields undefined, which would filter everything out.
  const effQ = $derived(Number.isFinite(qCutoff) ? qCutoff : 1);
  const allResults = $derived(results[active] ?? []);
  const activeResults = $derived(effQ >= 1 ? allResults : allResults.filter((r) => r.q <= effQ));

  // A class that only one input gene is in is not tested (minK), so the table can list fewer
  // panel members than the input holds. The curated panels name them all here.
  let panelMembers = $state<PanelMember[] | null>(null);
  $effect(() => {
    const kind = active;
    const input = ids;
    panelMembers = null;
    if (isImported || (kind !== 'synaptogenesis' && kind !== 'neuronal') || input.length < 2)
      return;
    let stale = false;
    getPanelMembers(kind, input).then((m) => {
      if (!stale) panelMembers = m;
    });
    return () => {
      stale = true;
    };
  });
  const significantCount = $derived(allResults.filter((r) => r.q <= SIG_THRESHOLD).length);
  // Read off the results so the stated universe cannot drift from the one tested.
  const universeN = $derived(allResults[0]?.N ?? 0);
  const activeLabel = $derived(ALL_KINDS.find((k) => k.key === active)?.label ?? active);

  // ORA sanity: when n/N > 0.5 (input is most of the annotated universe), fold collapses to ~1x
  // and q-values become meaningless. Usually hit when a full DESeq2 table is pasted unfiltered.
  const universeWarning = $derived.by(() => {
    const first = allResults[0];
    if (!first || first.N === 0) return null;
    const ratio = first.n / first.N;
    if (ratio <= 0.5) return null;
    return { n: first.n, N: first.N, ratio };
  });

  // Redundancy reduction: REVIGO (SimRel) for GO, gene-overlap Jaccard for every other kind.
  // Off by default so tables and figures show the unreduced result until asked.
  let collapseRedundant = $state<boolean>(false);
  let jaccardCutoff = $state<number>(0.5);
  // REVIGO's "medium" setting.
  let simCutoff = $state<number>(0.7);
  // GO has a DAG to measure semantic similarity on; other kinds fall back to gene-overlap Jaccard.
  const useRevigo = $derived(active === 'go');
  let goSem = $state.raw<GoSemData | null>(null);
  $effect(() => {
    if (!collapseRedundant || !useRevigo) return;
    const ids = activeResults.map((r) => r.term_id);
    let stale = false;
    goSem = null;
    loadGoSemData(ids)
      .then((d) => {
        if (!stale) goSem = d;
      })
      .catch((e) => console.error('GO similarity load failed', e));
    return () => {
      stale = true;
    };
  });
  const collapseTag = $derived(
    useRevigo ? `revigo${simCutoff.toFixed(2)}` : `jaccard${jaccardCutoff.toFixed(2)}`,
  );
  const revigoTooMany = $derived(useRevigo && activeResults.length > REVIGO_MAX_TERMS);
  // SvelteMap so toggling one row's expand state re-renders only THAT row; a plain object
  // reassignment invalidates every row in the {#each} (O(N) on each click).
  const expanded: Map<string, boolean> = new SvelteMap();

  type Group = CollapseGroup<EnrichmentResult>;

  const groupedResults = $derived.by<Group[]>(() => {
    if (!collapseRedundant || activeResults.length === 0) {
      return activeResults.map((r) => ({ rep: r, children: [] }));
    }
    if (useRevigo) {
      if (!goSem || revigoTooMany) return activeResults.map((r) => ({ rep: r, children: [] }));
      return revigoReduce(
        activeResults,
        goAdapter(goSem, (r) => r.term_id),
        {
          cutoff: simCutoff,
          idOf: (r) => r.term_id,
          pOf: (r) => r.p,
        },
      );
    }
    // Imported clusterProfiler rows sometimes lack a gene-ID column; the adapter then knows no
    // term and nothing folds.
    return revigoReduce(
      activeResults,
      geneSetAdapter(
        (r) => r.overlap,
        (r) => (r.N > 0 ? r.K / r.N : 0),
      ),
      { cutoff: jaccardCutoff, idOf: (r) => r.term_id, pOf: (r) => r.p },
    );
  });

  const displayCount = $derived(groupedResults.length);
  // Figures follow the same reduction as the table.
  const plotResults = $derived(
    collapseRedundant ? groupedResults.map((g) => g.rep) : activeResults,
  );
  const collapsedCount = $derived(groupedResults.reduce((acc, g) => acc + g.children.length, 0));

  // Chip mount is deferred one frame: row expands instantly (header + count), then chips
  // are added via requestAnimationFrame to avoid synchronously materializing 60+ `<a>` nodes.
  const chipsReady: Set<string> = new SvelteSet();
  function toggleExpanded(term_id: string) {
    const next = !expanded.get(term_id);
    expanded.set(term_id, next);
    if (next) {
      const row = activeResults.find((x) => x.term_id === term_id);
      if (row) void resolveOverlap(term_id, row.overlap);
      requestAnimationFrame(() => chipsReady.add(term_id));
    } else {
      chipsReady.delete(term_id);
    }
  }

  const OVERLAP_PREVIEW = 60;
  const overlapShowAll: Map<string, boolean> = new SvelteMap();
  function toggleShowAll(term_id: string) {
    overlapShowAll.set(term_id, !overlapShowAll.get(term_id));
  }
</script>

<div class="space-y-3">
  <div class="flex flex-wrap items-center gap-2">
    {#each KINDS as k (k.key)}
      <button
        type="button"
        onclick={() => (active = k.key)}
        class={cn(
          'rounded-md px-3 py-1.5 text-sm transition-colors',
          active === k.key
            ? 'bg-accent font-medium text-accent-foreground'
            : 'text-muted-foreground hover:bg-accent/50',
        )}
      >
        {k.label}
      </button>
    {/each}
    <div
      class="ml-auto flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground"
    >
      {#if !isImported}
        <label class="inline-flex items-center gap-1">
          background
          <select
            class="rounded border bg-card px-1 py-0.5 font-mono text-xs"
            onchange={async (e) => {
              const target = e.currentTarget as HTMLSelectElement;
              const id = target.value;
              if (!id) {
                clearBackground();
                return;
              }
              await datasets.init();
              const ds = await datasets.getById(id);
              if (!ds) {
                toast.error('Could not load list');
                target.value = '';
                return;
              }
              const tokens = [...new Set(parseGeneList(ds.body))];
              if (tokens.length < 100) {
                toast.warning('Background looks small', {
                  description: `${tokens.length} genes; statistical power is limited below ~500.`,
                });
              }
              setBackground(tokens, ds.name);
            }}
          >
            <option value="">(full genome)</option>
            {#each datasets.byType('gene-list') as d (d.id)}
              <option value={d.id}>{d.name}</option>
            {/each}
          </select>
          <ControlHint id="enrich-bg" title="Custom background">
            The background (also called the universe) is the set of genes that count as possible
            hits. By default it is every gene with an annotation of the kind being tested. For Gene
            Ontology (GO), it is every gene annotated in the same aspect as the term, because the
            three GO aspects are corrected separately. If your experiment can only detect a biased
            subset of genes (for example, a screen of neurons only), pick a saved gene list as the
            background. Then N (genes in the background) and K (genes in the background with the
            term) count only genes that could have been detected. This prevents false enrichment of
            terms such as ribosome that are common in the detectable genes.
          </ControlHint>
        </label>
        {#if backgroundLabel}
          <span
            class="inline-flex items-center gap-1 rounded border bg-accent/40 px-1.5 py-0.5 text-foreground"
            title={`Restricted to ${customBackground.length} genes`}
          >
            bg: {backgroundLabel}
            <button
              type="button"
              onclick={clearBackground}
              class="text-muted-foreground hover:text-foreground"
              aria-label="Clear background"
            >
              <X class="h-3 w-3" />
            </button>
          </span>
        {/if}
      {/if}
      {#if !isImported && ids.length < 2}
        <span>Pick at least 2 genes.</span>
      {:else if loading[active]}
        <span>Computing...</span>
      {:else if results[active]}
        <span>
          <span class="font-semibold tabular-nums text-foreground">{significantCount}</span>
          significant (q ≤ 0.05) of {allResults.length} tested
        </span>

        <label
          class="inline-flex items-center gap-1"
          title="Hide terms with a q-value (p-value corrected for testing many terms) above this number"
        >
          <span title="q-value: the p-value corrected for testing many terms">show q ≤</span>
          <input
            type="number"
            min="0"
            max="1"
            step="0.01"
            bind:value={qCutoff}
            class="h-6 w-16 rounded border border-input bg-background px-1 font-mono text-xs"
          />
          {#if effQ < 1}
            <button
              type="button"
              onclick={() => (qCutoff = 1)}
              class="rounded border px-1.5 py-0.5 text-[0.7rem] transition-colors hover:bg-accent"
            >
              show all
            </button>
          {:else}
            <button
              type="button"
              onclick={() => (qCutoff = SIG_THRESHOLD)}
              class="rounded border px-1.5 py-0.5 text-[0.7rem] transition-colors hover:bg-accent"
            >
              significant only
            </button>
          {/if}
        </label>
        {#if !isImported}
          <span class="font-mono">· {elapsed[active].toFixed(0)} ms</span>
        {:else}
          <span class="font-mono">· imported</span>
        {/if}
        <div class="inline-flex overflow-hidden rounded-md border">
          <button
            type="button"
            onclick={() => (viewMode = 'table')}
            class={cn(
              'inline-flex items-center gap-1 px-2 py-1 text-xs transition-colors',
              viewMode === 'table'
                ? 'bg-accent text-accent-foreground'
                : 'bg-card hover:bg-muted/50',
            )}
            title="Show results as a table"
          >
            <TableIcon class="h-3 w-3" />
            Table
          </button>
          <button
            type="button"
            onclick={() => (viewMode = 'plot')}
            class={cn(
              'inline-flex items-center gap-1 border-l px-2 py-1 text-xs transition-colors',
              viewMode === 'plot'
                ? 'bg-accent text-accent-foreground'
                : 'bg-card hover:bg-muted/50',
            )}
            title="Show results as a dot plot. Dot size and colour show gene count and q-value."
          >
            <CircleDot class="h-3 w-3" />
            Plot
          </button>
          <button
            type="button"
            onclick={() => (viewMode = 'cnet')}
            class={cn(
              'inline-flex items-center gap-1 border-l px-2 py-1 text-xs transition-colors',
              viewMode === 'cnet'
                ? 'bg-accent text-accent-foreground'
                : 'bg-card hover:bg-muted/50',
            )}
            title="Show a network that links each term to its genes (gene-concept network, Cnetplot)"
            disabled={!activeResults.some((r) => r.overlap && r.overlap.length > 0)}
          >
            <Share2 class="h-3 w-3" />
            Cnet
          </button>
          <button
            type="button"
            onclick={() => (viewMode = 'heatmap')}
            class={cn(
              'inline-flex items-center gap-1 border-l px-2 py-1 text-xs transition-colors',
              viewMode === 'heatmap'
                ? 'bg-accent text-accent-foreground'
                : 'bg-card hover:bg-muted/50',
            )}
            title="Show a grid of terms and genes. A filled cell means the gene has the term."
            disabled={!activeResults.some((r) => r.overlap && r.overlap.length > 0)}
          >
            <LayoutGrid class="h-3 w-3" />
            Heatmap
          </button>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={activeResults.length === 0}
          onclick={() => exportTsv()}
        >
          <Download class="h-3 w-3" />
          TSV
        </Button>
        {#if collapseRedundant && collapsedCount > 0}
          <Button
            variant="outline"
            size="sm"
            onclick={() => exportTsv(true)}
            title="Download only the kept terms. Each row lists the terms folded under it."
          >
            <Download class="h-3 w-3" />
            TSV (collapsed)
          </Button>
        {/if}
        {#if viewMode === 'plot' && activeResults.length > 0}
          <label class="inline-flex items-center gap-1 text-xs">
            sort
            <select bind:value={plotSort} class="rounded border bg-card px-1 py-0.5 text-xs">
              <option value="q">q (significance)</option>
              <option value="fold">fold</option>
              <option value="k">gene count</option>
            </select>
          </label>
          <PlotExportMenu getSvg={() => plotSvg} baseName={`enrichment_${active}`} />
        {/if}
        {#if activeResults.length > 0}
          <label class="inline-flex items-center gap-1 text-xs">
            <input type="checkbox" bind:checked={collapseRedundant} class="rounded" />
            collapse
            <ControlHint id="enrich-collapse" title="Collapse redundant terms">
              Hides terms that repeat another term, in the table and in the figures. It does not
              change any p-value or q-value. For Gene Ontology (GO) terms, it uses REVIGO (Supek et
              al. 2011). REVIGO scores how similar two terms are from their positions in the GO
              hierarchy (SimRel semantic similarity), using how often each term is used in the
              <i>C. elegans</i> annotations. For each pair that is more similar than the cutoff, the
              broader term (one that covers over 5% of annotated genes) or the less significant term
              is folded under the other. Other term types have no hierarchy, so the same steps use
              the genes that hit each term. Similarity is the Jaccard index of the hit genes (genes
              in both terms divided by genes in either term). A term is broad when it covers over 5%
              of the background genes. A term whose hit genes contain those of another term is the
              parent.
              <br /><br />
              <b>Slider:</b> the highest similarity two kept terms may have. A lower value folds more
              terms and gives a shorter list. A higher value folds fewer terms. At 1, nothing is folded.
              The REVIGO default is 0.7 (medium). Its other presets are 0.9 (large), 0.5 (small) and 0.4
              (tiny). For term types other than GO, the slider is the Jaccard index cutoff and starts
              at 0.5.
            </ControlHint>
          </label>
          {#if collapseRedundant}
            <label
              class="inline-flex items-center gap-1 text-xs text-muted-foreground"
              title={useRevigo
                ? 'Highest allowed similarity (SimRel) between two kept terms. REVIGO presets: 0.9 large, 0.7 medium, 0.5 small, 0.4 tiny. A lower value gives a shorter list.'
                : 'Highest allowed Jaccard index (shared genes divided by all genes in either term) between two kept terms. A lower value folds more terms.'}
            >
              similarity
              {#if useRevigo}
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  bind:value={simCutoff}
                  class="w-24"
                />
                <span class="w-7 font-mono tabular-nums">{simCutoff.toFixed(2)}</span>
              {:else}
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  bind:value={jaccardCutoff}
                  class="w-24"
                />
                <span class="w-7 font-mono tabular-nums">{jaccardCutoff.toFixed(2)}</span>
              {/if}
            </label>
          {/if}
          {#if collapseRedundant && revigoTooMany}
            <span class="text-[0.7rem] text-muted-foreground"
              >(over {REVIGO_MAX_TERMS.toLocaleString()} terms; lower the q-value cutoff to collapse)</span
            >
          {/if}
          {#if collapseRedundant && collapsedCount > 0}
            <span class="text-[0.7rem] text-muted-foreground"
              >(showing {displayCount}; {collapsedCount} folded)</span
            >
          {/if}
        {/if}
      {/if}
    </div>
    {#if universeN > 0}
      <p class="mt-1 text-xs text-muted-foreground">
        {#if backgroundLabel}
          Tested against a custom background ({universeN.toLocaleString()} genes with a
          {activeLabel} annotation), not all annotated genes. Fold enrichment is not comparable with a
          run that uses all annotated genes.
        {:else}
          Tested against every gene in the database with a {activeLabel} annotation ({universeN.toLocaleString()}
          of them).
        {/if}
      </p>
    {/if}
    {#if panelMembers && panelMembers.length > 0}
      <div class="mt-2 text-xs text-muted-foreground" data-testid="panel-members">
        {panelMembers.length.toLocaleString()} of your genes are in this panel. A class that only one
        of them is in is not tested, so the table can list fewer.
        <div class="mt-1 flex flex-wrap gap-1">
          {#each panelMembers as m (m.wormbase_gene)}
            <GenePill id={m.wormbase_gene} name={m.gene_name} />
          {/each}
        </div>
      </div>
    {/if}
  </div>

  {#if !isImported && ids.length < 2}
    <Card>
      <CardContent class="pt-6 text-sm text-muted-foreground">
        Over-representation analysis needs at least 2 genes. Select genes in the card or table view,
        then use the bar at the bottom to run this analysis.
      </CardContent>
    </Card>
  {:else if loading[active] && !results[active]}
    <div class="py-6 text-sm text-muted-foreground">Computing {active} enrichment...</div>
  {:else if activeResults.length === 0}
    <Card>
      <CardContent class="pt-6 text-sm text-muted-foreground">
        {#if allResults.length > 0}
          None of the {allResults.length.toLocaleString()}
          tested {active} terms reach q ≤ {effQ}.
          <button
            type="button"
            onclick={() => (qCutoff = 1)}
            class="ml-1 underline underline-offset-2 hover:text-foreground"
          >
            Show all tested terms
          </button>
        {:else}
          No enriched {active} terms found for this gene set.
        {/if}
      </CardContent>
    </Card>
  {:else}
    {#if universeWarning}
      <div
        class="rounded-md border border-amber-400/40 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200"
      >
        <span class="font-semibold">Your list is more than half of the background.</span>
        You tested {universeWarning.n.toLocaleString()} genes against a background of
        {universeWarning.N.toLocaleString()} annotated genes ({(
          universeWarning.ratio * 100
        ).toFixed(0)}%). Fold enrichment will be close to 1 and q-values will not be informative.
        Reduce the list to the differentially expressed (DE) genes first. Use the
        <span class="font-mono">DE table / volcano</span> mode, or keep only the top genes by |score|
        in a ranked list. Then run again.
      </div>
    {/if}
    {#if viewMode === 'plot'}
      <div class="rounded-lg border bg-card p-3">
        <EnrichmentDotPlot
          results={plotResults}
          linkFor={(r) => termHref(active, r.term_id)}
          sortBy={plotSort}
          bind:svgEl={plotSvg}
        />
      </div>
    {:else if viewMode === 'cnet'}
      <div class="rounded-lg border bg-card p-3">
        <EnrichmentCnetplot
          results={plotResults}
          kind={active}
          exportName={`enrichment-cnet_${active}`}
        />
      </div>
    {:else if viewMode === 'heatmap'}
      <EnrichmentHeatmap
        results={plotResults}
        geneLabel={(g) => geneNameMap.get(g) ?? g}
        title="Term × gene (top 25 by q)"
        exportName={`enrichment-heatmap_${active}`}
        onTermClick={(term_id) => {
          const r = activeResults.find((x) => x.term_id === term_id);
          if (r) toggleHighlight(r);
        }}
      />
    {:else}
      <div class="overflow-x-auto rounded-lg border bg-card">
        <table class="w-full text-sm">
          <thead class="border-b bg-card">
            <tr>
              <th
                class="px-3 py-2 text-left text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Term
              </th>
              <th
                class="px-3 py-2 text-right text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
                title="k: genes from your list in this term. n: genes from your list with any annotation in this domain."
                >k / n</th
              >
              <th
                class="px-3 py-2 text-right text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
                title="K: genes in this term in the background. N: all genes in the background."
                >K / N</th
              >
              <th
                class="px-3 py-2 text-right text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
                title="Observed over expected, (k/n) divided by (K/N). Above 1 means the term is over-represented."
                >fold</th
              >
              <th
                class="px-3 py-2 text-right text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
                title="p-value from the hypergeometric test, before correction for testing many terms."
                >p</th
              >
              <th
                class="px-3 py-2 text-right text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
                title="q-value: p-value corrected with the Benjamini-Hochberg (BH) false discovery rate (FDR) method, across every term tested."
                >q (BH)</th
              >
            </tr>
          </thead>
          <tbody>
            {#each groupedResults as g, gi (g.rep.term_id + ':' + gi)}
              {@const r = g.rep}
              {@const href = termHref(active, r.term_id)}
              {@const isHi = highlightedRow === active + ':' + r.term_id}
              {@const isExpanded = expanded.get(r.term_id) === true}
              <tr
                class={'cursor-pointer border-b last:border-b-0 hover:bg-muted/30 ' +
                  (isHi ? 'bg-amber-50 dark:bg-amber-950/30' : '')}
                onclick={() => {
                  toggleExpanded(r.term_id);
                  if (onHighlight) toggleHighlight(r);
                }}
                title={onHighlight
                  ? 'Click to expand and highlight this term on the volcano above'
                  : 'Click to expand'}
              >
                <td class="px-3 py-1.5 align-top">
                  <div class="flex flex-wrap items-baseline gap-2">
                    {#if g.children.length > 0}
                      <button
                        type="button"
                        onclick={(e) => {
                          e.stopPropagation();
                          toggleExpanded(r.term_id);
                        }}
                        class="inline-flex h-4 w-4 items-center justify-center rounded text-muted-foreground hover:bg-muted"
                        title={isExpanded
                          ? 'Collapse'
                          : `Show ${g.children.length} folded term${g.children.length === 1 ? '' : 's'}`}
                      >
                        {#if isExpanded}
                          <ChevronDown class="h-3 w-3" />
                        {:else}
                          <ChevronRight class="h-3 w-3" />
                        {/if}
                      </button>
                    {/if}
                    {#if href}
                      <a
                        href={resolve(href as '/')}
                        class="font-mono text-[0.65rem] text-primary hover:underline"
                        title={r.term_id}
                      >
                        {r.term_id}
                      </a>
                    {:else}
                      <span class="font-mono text-[0.65rem] text-muted-foreground">{r.term_id}</span
                      >
                    {/if}
                    <span class="text-sm">{r.name}</span>
                    {#if r.namespace}
                      <Badge variant="muted" class="py-0 text-[0.55rem]">{r.namespace}</Badge>
                    {/if}
                    {#if g.children.length > 0}
                      <Badge variant="muted" class="py-0 text-[0.55rem]"
                        >+{g.children.length} similar</Badge
                      >
                    {/if}
                    {#if r.q <= SIG_THRESHOLD}
                      <Badge
                        variant="default"
                        class="bg-accent py-0 text-[0.55rem] text-accent-foreground hover:bg-accent"
                      >
                        significant
                      </Badge>
                    {/if}
                  </div>
                </td>
                <td
                  class="whitespace-nowrap px-3 py-1.5 text-right align-top font-mono text-xs tabular-nums"
                >
                  {r.k} / {r.n}
                </td>
                <td
                  class="whitespace-nowrap px-3 py-1.5 text-right align-top font-mono text-xs tabular-nums text-muted-foreground"
                >
                  {r.K} / {r.N}
                </td>
                <td class="px-3 py-1.5 text-right align-top font-mono text-xs tabular-nums">
                  {r.fold.toFixed(2)}×
                </td>
                <td
                  class="whitespace-nowrap px-3 py-1.5 text-right align-top font-mono text-xs tabular-nums"
                >
                  {fmtP(r.p)}
                </td>
                <td
                  class={cn(
                    'whitespace-nowrap px-3 py-1.5 text-right align-top font-mono text-xs tabular-nums',
                    r.q <= SIG_THRESHOLD ? 'font-semibold' : 'text-muted-foreground',
                  )}
                >
                  {fmtP(r.q)}
                </td>
              </tr>
              {#if isExpanded && r.overlap && r.overlap.length > 0}
                {@const showAll = overlapShowAll.get(r.term_id) === true}
                {@const ready = chipsReady.has(r.term_id)}
                {@const shown = showAll ? r.overlap : r.overlap.slice(0, OVERLAP_PREVIEW)}
                <tr class="border-b bg-muted/10 last:border-b-0">
                  <td colspan="6" class="px-3 py-2 pl-9">
                    <div
                      class="mb-1 text-[0.6rem] font-semibold uppercase tracking-wider text-muted-foreground"
                    >
                      Hit genes ({r.overlap.length})
                    </div>
                    {#if !ready}
                      <div class="text-[0.65rem] italic text-muted-foreground">Loading...</div>
                    {:else}
                      <div class="flex flex-wrap gap-1">
                        {#each shown as g (g)}
                          {@const label = geneLabel(g)}
                          <GenePill id={g} name={label === g ? null : label} />
                        {/each}
                        {#if r.overlap.length > OVERLAP_PREVIEW}
                          <button
                            type="button"
                            onclick={(e) => {
                              e.stopPropagation();
                              toggleShowAll(r.term_id);
                            }}
                            class="inline-flex items-center rounded border border-dashed bg-card px-1.5 py-0.5 text-[0.65rem] text-muted-foreground hover:bg-muted/50"
                          >
                            {showAll
                              ? `show first ${OVERLAP_PREVIEW}`
                              : `+${r.overlap.length - OVERLAP_PREVIEW} more`}
                          </button>
                        {/if}
                      </div>
                    {/if}
                  </td>
                </tr>
              {/if}
              {#if isExpanded}
                {#each g.children as c, ci (c.term_id + ':child:' + ci)}
                  {@const cHref = termHref(active, c.term_id)}
                  <tr class="border-b bg-muted/20 last:border-b-0">
                    <td class="px-3 py-1 pl-9 align-top">
                      <div class="flex flex-wrap items-baseline gap-2">
                        {#if cHref}
                          <a
                            href={resolve(cHref as '/')}
                            class="font-mono text-[0.6rem] text-primary hover:underline"
                            title={c.term_id}
                          >
                            {c.term_id}
                          </a>
                        {:else}
                          <span class="font-mono text-[0.6rem] text-muted-foreground"
                            >{c.term_id}</span
                          >
                        {/if}
                        <span class="text-xs text-muted-foreground">{c.name}</span>
                      </div>
                    </td>
                    <td
                      class="whitespace-nowrap px-3 py-1 text-right align-top font-mono text-[0.7rem] tabular-nums text-muted-foreground"
                    >
                      {c.k} / {c.n}
                    </td>
                    <td
                      class="whitespace-nowrap px-3 py-1 text-right align-top font-mono text-[0.7rem] tabular-nums text-muted-foreground"
                    >
                      {c.K} / {c.N}
                    </td>
                    <td
                      class="px-3 py-1 text-right align-top font-mono text-[0.7rem] tabular-nums text-muted-foreground"
                    >
                      {c.fold.toFixed(2)}×
                    </td>
                    <td
                      class="whitespace-nowrap px-3 py-1 text-right align-top font-mono text-[0.7rem] tabular-nums text-muted-foreground"
                    >
                      {fmtP(c.p)}
                    </td>
                    <td
                      class="whitespace-nowrap px-3 py-1 text-right align-top font-mono text-[0.7rem] tabular-nums text-muted-foreground"
                    >
                      {fmtP(c.q)}
                    </td>
                  </tr>
                {/each}
              {/if}
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}
</div>
