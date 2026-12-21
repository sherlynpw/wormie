// Shared reader for raw count tables pasted or uploaded to /de. Accepts the featureCounts
// layout (Geneid + Chr/Start/End/Strand/Length, then samples) and a plain gene-by-sample
// matrix (merged HTSeq, nf-core/rnaseq salmon/featureCounts merges, R write.table output),
// tab- or comma-separated.

const FEATURECOUNTS_META = ['chr', 'start', 'end', 'strand', 'length'];

export interface CountsLayout {
  delim: string;
  header: string[]; // sample columns only
  sampleStart: number; // index of the first sample column in a data row
}

function dataLines(text: string): string[] {
  return text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
}

function unquote(s: string): string {
  return s.trim().replace(/^"+|"+$/g, '');
}

export function countsLayout(text: string): CountsLayout | null {
  const lines = dataLines(text);
  if (lines.length < 1) return null;
  const delim = lines[0].includes('\t') ? '\t' : ',';
  const header = lines[0].split(delim).map(unquote);
  // Spreadsheet exports pad every line with empty trailing fields, which would
  // otherwise become nameless samples.
  while (header.length > 1 && header[header.length - 1] === '') header.pop();
  const isFeatureCounts = FEATURECOUNTS_META.every((m, i) => header[i + 1]?.toLowerCase() === m);
  if (isFeatureCounts) return { delim, header: header.slice(6), sampleStart: 6 };
  // R's write.table() omits the row-name column from the header, so it is one field short.
  const firstRowLen = lines[1]?.split(delim).length ?? header.length;
  const layout =
    header.length === firstRowLen - 1
      ? { delim, header, sampleStart: 1 }
      : { delim, header: header.slice(1), sampleStart: 1 };
  return skipTextColumns(layout, lines.slice(1, 1 + TEXT_COLUMN_SAMPLE_ROWS));
}

const TEXT_COLUMN_SAMPLE_ROWS = 200;

// R writes missing values as NA, which must not make a sample column look like a name column.
const MISSING_MARKERS = new Set(['na', 'nan', 'inf', '-inf']);

function isTextCell(raw: string | undefined): boolean {
  const v = unquote(raw ?? '');
  return v !== '' && Number.isNaN(Number(v)) && !MISSING_MARKERS.has(v.toLowerCase());
}

// nf-core merges put gene_name (and the transcript-level gene_id) between the id and the
// samples. Only leading columns are skipped, so a sample column is never dropped from the middle.
function skipTextColumns(layout: CountsLayout, rows: string[]): CountsLayout {
  const cells = rows.map((r) => r.split(layout.delim));
  let { header, sampleStart } = layout;
  while (header.length > 1) {
    const filled = cells.filter((c) => unquote(c[sampleStart] ?? '') !== '');
    const text = filled.filter((c) => isTextCell(c[sampleStart])).length;
    if (filled.length === 0 || text * 2 <= filled.length) break;
    header = header.slice(1);
    sampleStart++;
  }
  return { ...layout, header, sampleStart };
}

export function countsSamples(text: string): string[] {
  return countsLayout(text)?.header ?? [];
}

export function parseCountsTable(text: string): {
  genes: string[];
  samples: string[];
  counts: number[][];
  /** Cells that were empty or not a number and were read as 0. */
  nonNumeric: number;
  /** Numeric cells that were not whole numbers and were rounded. */
  nonInteger: number;
  /** All count cells read, the denominator for nonNumeric and nonInteger. */
  cells: number;
  /** Gene ids that appear more than once; DESeq2 suffixes the repeats. */
  duplicates: number;
} {
  const layout = countsLayout(text);
  const lines = dataLines(text);
  if (!layout || lines.length < 2) throw new Error('The counts table has no data rows');
  const { delim, header: samples, sampleStart } = layout;
  const genes: string[] = [];
  const counts: number[][] = [];
  let nonNumeric = 0;
  let nonInteger = 0;
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(delim);
    if (cols.length < sampleStart + samples.length) continue;
    genes.push(unquote(cols[0]));
    counts.push(
      // Merged salmon / nf-core matrices hold estimated counts; DESeq2 needs integers.
      cols.slice(sampleStart, sampleStart + samples.length).map((s) => {
        const v = unquote(s);
        const n = Number(v);
        if (v === '' || Number.isNaN(n)) {
          nonNumeric++;
          return 0;
        }
        if (!Number.isInteger(n)) nonInteger++;
        return Math.round(n) || 0;
      }),
    );
  }
  const duplicates = genes.length - new Set(genes).size;
  const cells = counts.length * samples.length;
  return { genes, samples, counts, nonNumeric, nonInteger, cells, duplicates };
}

/** Warning for a table with decimal cells, or null when every cell is a whole number. */
export function nonIntegerWarning(nonInteger: number, cells: number): string | null {
  if (nonInteger === 0) return null;
  return (
    `${nonInteger.toLocaleString()} of ${cells.toLocaleString()} values are not whole numbers ` +
    'and were rounded. DESeq2 needs raw counts. Rounding is fine for estimated counts ' +
    '(salmon, RSEM). If this table is normalized (DESeq2 normalized counts, CPM, TPM or FPKM), ' +
    'the results are not valid. Use the raw counts instead.'
  );
}
