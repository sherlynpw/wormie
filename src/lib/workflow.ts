import { resolve } from '$app/paths';

export type WorkflowColumn = 1 | 2 | 3 | 4;

export const WORKFLOW_COLUMNS: Record<WorkflowColumn, string> = {
  1: 'Start with',
  2: 'Prepare',
  3: 'Analyze',
  4: 'Compare results',
};

export interface WorkflowNode {
  id: string;
  label: string;
  caption: string;
  /** Absent for an input: inputs are data the user brings, not pages. */
  href?: string;
  column: WorkflowColumn;
  row: number;
}

// Every edge runs between adjacent columns, or along an empty row, so that its curve stays
// in the gutter and never crosses a box. Check this when a node moves.
export const WORKFLOW_NODES: WorkflowNode[] = [
  { id: 'bam', label: 'Aligned reads', caption: 'BAM files', column: 1, row: 1 },
  {
    id: 'counts-table',
    label: 'Counts table',
    caption: 'Raw counts per gene and sample',
    column: 1,
    row: 2,
  },
  {
    id: 'ranked-list',
    label: 'Ranked gene list',
    caption: 'Every gene with a score',
    column: 1,
    row: 3,
  },
  {
    id: 'expression',
    label: 'Expression matrix',
    caption: 'Normalized values per gene and sample',
    column: 1,
    row: 4,
  },
  { id: 'gene-list', label: 'Gene list', caption: 'Names or IDs', column: 1, row: 5 },
  {
    id: 'gene-sets',
    label: 'Your own gene sets',
    caption: 'A gene matrix transposed (GMT) file',
    column: 1,
    row: 6,
  },

  {
    id: 'counts',
    label: 'Read counting',
    caption: 'From aligned reads to a counts table',
    href: resolve('/counts'),
    column: 2,
    row: 1,
  },
  {
    id: 'de',
    label: 'Differential expression',
    caption: 'Genes that change between conditions',
    href: resolve('/de'),
    column: 2,
    row: 2,
  },
  {
    id: 'lookup',
    label: 'Gene name resolver',
    caption: 'Optional. Match names and aliases to WormBase gene IDs',
    href: resolve('/lookup'),
    column: 2,
    row: 5,
  },

  {
    id: 'enrichment',
    label: 'Over-representation',
    caption: 'Annotations shared by more of your genes than expected by chance',
    href: resolve('/enrichment'),
    column: 3,
    row: 1,
  },
  {
    id: 'gsea',
    label: 'Ranked-list enrichment',
    caption: 'Gene sets near the top or bottom of a ranked list',
    href: resolve('/gsea'),
    column: 3,
    row: 3,
  },
  {
    id: 'ssgsea',
    label: 'Per-sample gene set scoring',
    caption: 'One score per gene set, per sample',
    href: resolve('/ssgsea'),
    column: 3,
    row: 4,
  },
  {
    id: 'gmt',
    label: 'Custom gene set testing',
    caption: 'A gene list or a ranked list against your own gene sets',
    href: resolve('/gmt'),
    column: 3,
    row: 6,
  },
  {
    id: 'compare-lists',
    label: 'Gene overlap',
    caption: 'Genes that two or more lists share',
    href: resolve('/compare/lists'),
    column: 3,
    row: 5,
  },
  {
    id: 'compare',
    label: 'Annotation overlap',
    caption: 'What a set of genes has in common',
    href: resolve('/compare'),
    column: 3,
    row: 7,
  },
  {
    id: 'nta',
    label: 'Network connectivity',
    caption: 'Interactions among the genes in a list',
    href: resolve('/nta'),
    column: 3,
    row: 8,
  },

  {
    id: 'enrichment-overlap',
    label: 'Enrichment overlap',
    caption: 'Enriched terms of two or more gene lists',
    href: resolve('/enrichment/overlap'),
    column: 4,
    row: 1,
  },
  {
    id: 'de-diff',
    label: 'Contrast comparison',
    caption: 'Two differential expression results against each other',
    href: resolve('/de/diff'),
    column: 4,
    row: 2,
  },
  {
    id: 'gsea-overlap',
    label: 'Leading-edge overlap',
    caption: 'Genes that drive the score in more than one result',
    href: resolve('/gsea/overlap'),
    column: 4,
    row: 3,
  },
  {
    id: 'gsea-intersect',
    label: 'Ranked-list consensus',
    caption: 'Gene sets that score the same way in several runs',
    href: resolve('/gsea/intersect'),
    column: 4,
    row: 4,
  },
];

export const WORKFLOW_EDGES: [from: string, to: string][] = [
  ['bam', 'counts'],
  ['counts', 'de'],
  ['counts-table', 'de'],
  ['de', 'enrichment'],
  ['de', 'gsea'],
  ['de', 'ssgsea'],
  ['de', 'de-diff'],
  ['ranked-list', 'gsea'],
  ['expression', 'ssgsea'],
  ['gene-sets', 'gmt'],
  ['gene-list', 'lookup'],
  ['lookup', 'enrichment'],
  ['lookup', 'gmt'],
  ['lookup', 'compare-lists'],
  ['lookup', 'compare'],
  ['lookup', 'nta'],
  ['enrichment', 'enrichment-overlap'],
  ['gsea', 'gsea-overlap'],
  ['gsea', 'gsea-intersect'],
];
