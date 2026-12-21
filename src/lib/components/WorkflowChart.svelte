<script lang="ts">
  import { onMount } from 'svelte';
  import { cn } from '$lib/utils';
  import {
    WORKFLOW_COLUMNS,
    WORKFLOW_EDGES,
    WORKFLOW_NODES,
    type WorkflowColumn,
    type WorkflowNode,
  } from '$lib/workflow';

  const byId = new Map(WORKFLOW_NODES.map((n) => [n.id, n]));
  const nextOf = (id: string) =>
    WORKFLOW_EDGES.filter(([from]) => from === id).map(([, to]) => byId.get(to)!);
  const columns = Object.keys(WORKFLOW_COLUMNS).map(Number) as WorkflowColumn[];

  let container: HTMLDivElement | null = $state(null);
  const boxes: Record<string, HTMLElement> = $state({});
  let paths: { from: string; to: string; d: string }[] = $state([]);
  let hovered: string | null = $state(null);

  function layout() {
    if (!container) return;
    const origin = container.getBoundingClientRect();
    // Below the lg breakpoint the chart is one column and the arrows give way to "Next" links.
    if (origin.width === 0 || getComputedStyle(container).display !== 'grid') {
      paths = [];
      return;
    }
    const rect = (id: string) => {
      const r = boxes[id].getBoundingClientRect();
      return {
        left: r.left - origin.left,
        right: r.right - origin.left,
        top: r.top - origin.top,
        bottom: r.bottom - origin.top,
        midX: r.left - origin.left + r.width / 2,
        midY: r.top - origin.top + r.height / 2,
      };
    };
    paths = WORKFLOW_EDGES.map(([from, to]) => {
      const a = rect(from);
      const b = rect(to);
      if (byId.get(from)!.column === byId.get(to)!.column) {
        return { from, to, d: `M ${a.midX} ${a.bottom} L ${b.midX} ${b.top}` };
      }
      const bend = (b.left - a.right) / 2;
      return {
        from,
        to,
        d: `M ${a.right} ${a.midY} C ${a.right + bend} ${a.midY}, ${b.left - bend} ${b.midY}, ${b.left} ${b.midY}`,
      };
    });
  }

  onMount(() => {
    const observer = new ResizeObserver(layout);
    if (container) observer.observe(container);
    layout();
    return () => observer.disconnect();
  });

  const lit = (p: { from: string; to: string }) => hovered === p.from || hovered === p.to;
</script>

{#snippet box(node: WorkflowNode)}
  {@const next = nextOf(node.id)}
  <div
    bind:this={boxes[node.id]}
    style="grid-column: {node.column}; grid-row: {node.row + 1};"
    class="relative z-10 lg:self-center"
    role="presentation"
    onmouseenter={() => (hovered = node.id)}
    onmouseleave={() => (hovered = null)}
  >
    {#if node.href}
      <a
        href={node.href}
        data-testid="workflow-step"
        class={cn(
          'block rounded-lg border bg-card px-3 py-2 shadow-sm transition-colors',
          'hover:border-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary',
          hovered === node.id && 'border-primary',
        )}
      >
        <div class="text-sm font-medium">{node.label}</div>
        <div class="text-xs text-muted-foreground">{node.caption}</div>
      </a>
    {:else}
      <div class="rounded-lg border border-dashed bg-muted/40 px-3 py-2">
        <div class="text-sm font-medium">{node.label}</div>
        <div class="text-xs text-muted-foreground">{node.caption}</div>
      </div>
    {/if}
    {#if next.length}
      <div class="mt-1 pl-3 text-xs text-muted-foreground lg:hidden">
        Next:
        {#each next as n, i (n.id)}
          <a href={n.href} class="text-primary hover:underline">{n.label}</a>{i < next.length - 1
            ? ', '
            : ''}
        {/each}
      </div>
    {/if}
  </div>
{/snippet}

<div
  bind:this={container}
  class="relative flex flex-col gap-3 lg:grid lg:grid-cols-4 lg:gap-x-14 lg:gap-y-3"
>
  {#each columns as c (c)}
    <div
      style="grid-column: {c}; grid-row: 1;"
      class="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground first:mt-0 lg:mt-0"
    >
      {WORKFLOW_COLUMNS[c]}
    </div>
    {#each WORKFLOW_NODES.filter((n) => n.column === c) as node (node.id)}
      {@render box(node)}
    {/each}
  {/each}

  <svg
    class="pointer-events-none absolute inset-0 hidden h-full w-full lg:block"
    aria-hidden="true"
  >
    <defs>
      <marker
        id="workflow-arrow"
        viewBox="0 0 10 10"
        refX="9"
        refY="5"
        markerWidth="7"
        markerHeight="7"
        orient="auto-start-reverse"
      >
        <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
      </marker>
    </defs>
    {#each paths as p (p.from + '>' + p.to)}
      <path
        d={p.d}
        fill="none"
        stroke-width={lit(p) ? 2 : 1.25}
        marker-end="url(#workflow-arrow)"
        class={lit(p) ? 'stroke-primary' : 'stroke-muted-foreground/50'}
      />
    {/each}
  </svg>
</div>
