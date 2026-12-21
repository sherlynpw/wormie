// The last /de run of this tab, kept in memory so Back from a downstream page restores it.
// It is lost on reload, like the forward handoff in pipeline-handoff.ts.

import type { DESeq2Contrast, DESeq2DesignRow, DESeq2FitResult } from './types';

export interface DeRunSnapshot {
  countsText: string;
  countsName: string;
  design: DESeq2DesignRow[];
  reference: string;
  showBatch: boolean;
  minCount: number;
  alpha: number;
  shrinkage: 'apeglm' | 'ashr' | 'none';
  pairwiseMode: 'vs-reference' | 'all-pairwise';
  fit: DESeq2FitResult | null;
  /** primarySession() when the fit was made; another value means R no longer holds the dds. */
  fitSession: number;
  contrasts: [string, DESeq2Contrast][];
  contrastAlpha: [string, number][];
  activeContrast: string;
  fitLog: string[];
  contrastLog: string[];
}

let last: DeRunSnapshot | null = null;

export const lastDeRun = {
  save(s: DeRunSnapshot | null) {
    last = s;
  },
  peek(): DeRunSnapshot | null {
    return last;
  },
};
