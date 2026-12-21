<script lang="ts">
  let { mobile = false }: { mobile?: boolean } = $props();
  import { page } from '$app/state';
  import { db } from '$lib/stores/db.svelte';
  import { APP_COMMIT } from '$lib/config';
  import { recents } from '$lib/stores/recents.svelte';
  import { Separator } from '$lib/components/ui/separator';
  import { cn } from '$lib/utils';
  import FolderTree from 'lucide-svelte/icons/folder-tree';
  import Network from 'lucide-svelte/icons/network';
  import Brain from 'lucide-svelte/icons/brain';
  import Cable from 'lucide-svelte/icons/cable';
  import FileSearch from 'lucide-svelte/icons/file-search';
  import BarChart from 'lucide-svelte/icons/bar-chart-3';
  import TrendingUp from 'lucide-svelte/icons/trending-up';
  import Sigma from 'lucide-svelte/icons/sigma';
  import Clock from 'lucide-svelte/icons/clock';
  import Star from 'lucide-svelte/icons/star';
  import GitCompare from 'lucide-svelte/icons/git-compare';
  import Waypoints from 'lucide-svelte/icons/waypoints';
  import Eye from 'lucide-svelte/icons/eye';
  import HeartPulse from 'lucide-svelte/icons/heart-pulse';
  import Layers from 'lucide-svelte/icons/layers';
  import { bookmarks } from '$lib/stores/bookmarks.svelte';
  import { onMount } from 'svelte';
  onMount(() => bookmarks.init());
  import GeneHover from '$lib/components/GeneHover.svelte';
  import { resolve } from '$app/paths';
  import { SvelteURL } from 'svelte/reactivity';

  const viewedGenes = $derived(recents.items.filter((r) => r.kind === 'gene').slice(0, 6));

  type ViewKey = 'wormcat' | 'go' | 'neuronal' | 'synaptogenesis';
  // lucide-svelte v1: legacy class component types; widened to any.

  type IconComponent = any;

  type ToolLink = { href: string; match: string; label: string; icon: IconComponent };

  // Home-page views (`view`) and direct-route browsers (`link`, active on the route and its
  // detail pages), in the manuscript's order with the two curated sets last.
  type AnnotationEntry =
    | { kind: 'view'; key: ViewKey; label: string; icon: IconComponent }
    | ({ kind: 'link' } & ToolLink);

  const ANNOTATIONS: AnnotationEntry[] = [
    { kind: 'view', key: 'go', label: 'Gene Ontology', icon: Network },
    { kind: 'view', key: 'wormcat', label: 'WormCat', icon: FolderTree },
    {
      kind: 'link',
      href: resolve('/phenotype'),
      match: '/phenotype',
      label: 'Phenotypes',
      icon: Eye,
    },
    { kind: 'link', href: resolve('/tissue'), match: '/tissue', label: 'Tissues', icon: Layers },
    {
      kind: 'link',
      href: resolve('/disease'),
      match: '/disease',
      label: 'Human diseases',
      icon: HeartPulse,
    },
    {
      kind: 'link',
      href: resolve('/cell-type'),
      match: '/cell-type',
      label: 'Neuron types',
      icon: Waypoints,
    },
    { kind: 'view', key: 'neuronal', label: 'Neuronal genes', icon: Brain },
    { kind: 'view', key: 'synaptogenesis', label: 'Synaptic genes', icon: Cable },
  ];

  // Rendered above the separator, under the annotation entries. Each takes one list.
  // The analysis groups below the line are TOOL_GROUPS.
  const EXPLORE_TOOLS: ToolLink[] = [
    {
      href: resolve('/lookup'),
      match: '/lookup',
      label: 'Gene name resolver',
      icon: FileSearch,
    },
    { href: resolve('/nta'), match: '/nta', label: 'Network connectivity', icon: Network },
    {
      href: resolve('/compare'),
      match: '/compare',
      label: 'Annotation overlap',
      icon: GitCompare,
    },
  ];

  const TOOL_GROUPS: { heading: string; items: ToolLink[] }[] = [
    {
      heading: 'Turn reads into contrasts',
      items: [
        { href: resolve('/counts'), match: '/counts', label: 'Read counting', icon: Sigma },
        { href: resolve('/de'), match: '/de', label: 'Differential expression', icon: TrendingUp },
        {
          href: resolve('/de/diff'),
          match: '/de/diff',
          label: 'Contrast comparison',
          icon: TrendingUp,
        },
      ],
    },
    {
      heading: 'Test for enrichment',
      items: [
        {
          href: resolve('/enrichment'),
          match: '/enrichment',
          label: 'Over-representation',
          icon: BarChart,
        },
        {
          href: resolve('/gsea'),
          match: '/gsea',
          label: 'Ranked-list enrichment',
          icon: TrendingUp,
        },
        {
          href: resolve('/ssgsea'),
          match: '/ssgsea',
          label: 'Per-sample gene set scoring',
          icon: TrendingUp,
        },
        {
          href: resolve('/gmt'),
          match: '/gmt',
          label: 'Custom gene set testing',
          icon: TrendingUp,
        },
      ],
    },
    {
      heading: 'Compare lists and results',
      items: [
        {
          href: resolve('/compare/lists'),
          match: '/compare/lists',
          label: 'Gene overlap',
          icon: GitCompare,
        },
        {
          href: resolve('/enrichment/overlap'),
          match: '/enrichment/overlap',
          label: 'Enrichment overlap',
          icon: GitCompare,
        },
        {
          href: resolve('/gsea/overlap'),
          match: '/gsea/overlap',
          label: 'Leading-edge overlap',
          icon: GitCompare,
        },
        {
          href: resolve('/gsea/intersect'),
          match: '/gsea/intersect',
          label: 'Ranked-list consensus',
          icon: GitCompare,
        },
      ],
    },
  ];

  const SAVED: ToolLink[] = [
    { href: resolve('/datasets'), match: '/datasets', label: 'Datasets', icon: FolderTree },
  ];

  const currentView = $derived((page.url.searchParams.get('view') ?? 'cards') as ViewKey);
  // View tabs only active on /; tool pages (/gsea etc.) must not highlight them.
  const onHome = $derived(page.url.pathname === '/');

  // Allowlist of params the home page uses; others (ids, gz, ...) are stripped when navigating to /.
  const HOME_PARAMS = new Set(['q', 'fields', 'view', 'status', 'page']);

  function buildUrl(params: Record<string, string>): string {
    const url = new SvelteURL(page.url);
    // Drop non-home params so tool-page state (ids/gz from /enrichment, /compare, etc.) doesn't leak.
    const stale: string[] = [];
    for (const k of url.searchParams.keys()) {
      if (!HOME_PARAMS.has(k)) stale.push(k);
    }
    for (const k of stale) url.searchParams.delete(k);
    url.pathname = '/';
    for (const [k, v] of Object.entries(params)) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    return url.pathname + url.search;
  }
</script>

{#snippet toolNav(items: ToolLink[])}
  <nav class="flex flex-col gap-0.5">
    {#each items as t (t.match)}
      {@const Icon = t.icon}
      <a
        href={t.href}
        class={cn(
          'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
          page.url.pathname === t.match
            ? 'bg-accent font-medium text-accent-foreground'
            : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
        )}
      >
        <Icon class="h-4 w-4 shrink-0" />
        {t.label}
      </a>
    {/each}
  </nav>
{/snippet}

<aside
  class={mobile
    ? 'flex h-full min-h-0 w-full flex-col overflow-y-auto px-3 py-4'
    : 'sticky top-12 hidden h-[calc(100vh-3rem)] w-56 shrink-0 flex-col self-start overflow-y-auto border-r bg-card px-3 py-4 md:flex'}
>
  <div class="mb-4" data-tour="explore">
    <div
      class="mb-1.5 px-2 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
    >
      Explore by annotation
    </div>
    <nav class="flex flex-col gap-0.5">
      {#each ANNOTATIONS as e (e.label)}
        {#if e.kind === 'view' && e.key === 'neuronal'}
          <div class="mt-1.5 px-2 text-[0.6rem] font-medium text-muted-foreground/70">
            Curated gene sets
          </div>
        {/if}
        {@const Icon = e.icon}
        {@const path = page.url.pathname}
        {@const active =
          e.kind === 'view'
            ? onHome && currentView === e.key
            : path === e.match || path.startsWith(`${e.match}/`)}
        <a
          href={e.kind === 'view' ? resolve(buildUrl({ view: e.key }) as '/') : e.href}
          class={cn(
            'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
            active
              ? 'bg-accent font-medium text-accent-foreground'
              : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
          )}
        >
          <Icon class="h-4 w-4 shrink-0" />
          {e.label}
        </a>
      {/each}
    </nav>

    <div
      class="mb-1 mt-4 px-2 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
    >
      Explore a gene list
    </div>
    {@render toolNav(EXPLORE_TOOLS)}
  </div>

  <Separator />

  <div class="my-4" data-tour="analyses">
    {#each TOOL_GROUPS as g, gi (g.heading)}
      <div
        class="mb-1 px-2 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground {gi >
        0
          ? 'mt-3'
          : ''}"
      >
        {g.heading}
      </div>
      {@render toolNav(g.items)}
    {/each}
  </div>

  <Separator />

  <div class="my-4" data-tour="saved">
    <div
      class="mb-1 px-2 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
    >
      Saved locally
    </div>
    <nav class="flex flex-col gap-0.5">
      {#each SAVED as t (t.match)}
        {@const Icon = t.icon}
        <a
          href={t.href}
          class={cn(
            'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
            page.url.pathname === t.match
              ? 'bg-accent font-medium text-accent-foreground'
              : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
          )}
        >
          <Icon class="h-4 w-4 shrink-0" />
          {t.label}
        </a>
      {/each}
      <a
        href={resolve('/bookmarks')}
        class={cn(
          'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
          page.url.pathname === '/bookmarks'
            ? 'bg-accent font-medium text-accent-foreground'
            : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
        )}
      >
        <Star class="h-4 w-4 shrink-0" />
        Marked genes
        {#if bookmarks.initialized && bookmarks.count() > 0}
          <span class="ml-auto font-mono text-[0.65rem] tabular-nums text-muted-foreground">
            {bookmarks.count()}
          </span>
        {/if}
      </a>
    </nav>

    {#if viewedGenes.length > 0}
      <div
        class="mb-1.5 mt-3 flex items-center gap-1.5 px-2 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
      >
        <Clock class="h-3 w-3" />
        Recently viewed
      </div>
      <nav class="flex flex-col gap-0.5">
        {#each viewedGenes as r (r.value)}
          <GeneHover id={r.value}>
            <a
              href={resolve(`/gene/${r.value}`)}
              class={cn(
                'block truncate rounded-md px-2 py-1 text-sm transition-colors',
                page.url.pathname === `/gene/${r.value}`
                  ? 'bg-accent font-medium text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
              )}
              title={r.label}
            >
              {r.label}
            </a>
          </GeneHover>
        {/each}
      </nav>
    {/if}
  </div>

  {#if db.phase === 'ready'}
    <div class="mt-auto pt-4">
      <Separator class="mb-3" />
      <div
        class="mb-1.5 px-2 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground"
      >
        Database
      </div>
      <dl class="mb-2 space-y-0.5 px-2 font-mono text-xs text-muted-foreground">
        <div class="flex justify-between">
          <dt>Genes</dt>
          <dd>{db.totalGenes.toLocaleString()}</dd>
        </div>
        <div class="flex justify-between">
          <dt>GO terms</dt>
          <dd>{db.totalGO.toLocaleString()}</dd>
        </div>
        <div class="flex justify-between">
          <dt>WormCat</dt>
          <dd>{db.totalWormCat.toLocaleString()}</dd>
        </div>
        <div class="flex justify-between">
          <dt>Neuronal genes</dt>
          <dd>{db.totalNeuronal.toLocaleString()}</dd>
        </div>
        {#if db.version}
          <div class="flex justify-between gap-2">
            <dt>Build</dt>
            <dd class="truncate" title={db.version}>{db.version}</dd>
          </div>
        {/if}
        <div class="flex justify-between gap-2">
          <dt>App</dt>
          <dd class="truncate">{APP_COMMIT}</dd>
        </div>
      </dl>
      {#if db.updateAvailable}
        <div class="mb-2 rounded border border-dashed px-2 py-1.5 text-[0.65rem] leading-snug">
          <div class="text-muted-foreground">
            A newer database build is available ({db.updateAvailable}). You are on
            {db.version} so results stay comparable.
          </div>
          <button
            type="button"
            onclick={() => db.adoptLatest()}
            class="mt-1 rounded border px-1.5 py-0.5 transition-colors hover:bg-accent"
          >
            Update and reload
          </button>
        </div>
      {:else if db.pinExpired}
        <div class="mb-2 rounded border border-dashed px-2 py-1.5 text-[0.65rem] leading-snug">
          <div class="text-muted-foreground">
            Build {db.pinExpired} was not found on this device, so {db.version} was loaded.
          </div>
          <button
            type="button"
            onclick={() => db.dismissPinExpired()}
            class="mt-1 rounded border px-1.5 py-0.5 transition-colors hover:bg-accent"
          >
            Dismiss
          </button>
        </div>
      {:else if db.pinSchemaReplaced}
        <div class="mb-2 rounded border border-dashed px-2 py-1.5 text-[0.65rem] leading-snug">
          <div class="text-muted-foreground">
            This version of the app needs a newer database, so build {db.version} replaced {db.pinSchemaReplaced}.
          </div>
          <button
            type="button"
            onclick={() => db.dismissPinSchemaReplaced()}
            class="mt-1 rounded border px-1.5 py-0.5 transition-colors hover:bg-accent"
          >
            Dismiss
          </button>
        </div>
      {/if}
      <a
        href={resolve('/about')}
        class={cn(
          'block rounded px-2 py-1 text-xs transition-colors',
          page.url.pathname === '/about'
            ? 'bg-accent font-medium text-accent-foreground'
            : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
        )}
      >
        Data sources &amp; credits →
      </a>
      <a
        href={resolve('/changelog')}
        class={cn(
          'block rounded px-2 py-1 text-xs transition-colors',
          page.url.pathname === '/changelog'
            ? 'bg-accent font-medium text-accent-foreground'
            : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
        )}
      >
        Changelog →
      </a>
    </div>
  {/if}
</aside>
