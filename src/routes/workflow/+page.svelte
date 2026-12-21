<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import ArrowLeft from 'lucide-svelte/icons/arrow-left';
  import { resolve } from '$app/paths';
  import WorkflowChart from '$lib/components/WorkflowChart.svelte';
</script>

<svelte:head><title>Analysis workflow · wormie.bio</title></svelte:head>

<div class="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
  <Button variant="ghost" size="sm" href={resolve('/')} class="self-start">
    <ArrowLeft />
    Back
  </Button>

  <header class="space-y-1">
    <h1 class="text-2xl font-semibold">Analysis workflow</h1>
    <p class="text-sm text-muted-foreground">
      Which analysis takes the data you have, and where its results can go next. Click a step to
      open it.
    </p>
  </header>

  <WorkflowChart />
</div>
