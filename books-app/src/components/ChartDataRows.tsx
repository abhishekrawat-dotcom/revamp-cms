import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ClipboardPaste, Plus, Trash2 } from 'lucide-react';
import type { InfographicData, InfographicItem } from '../types/bookstudio';
import { chartItemLimit } from '../engines/infographicEngine';
import { parseChartTable } from '../engines/flowTools';

/* A chart's data rows in the Properties panel (both roles: a chart's data is content). Design team feedback, 30 Nov
   2026: a row is one change however many keys are typed in it (it is saved when you leave the row or press Enter);
   a table copied from a spreadsheet or a CSV file can be pasted in; and a chart kind that draws only its first rows
   says so. */

interface ChartDataRowsProps {
  chart: InfographicData;
  /** the chart's rows after a change: one change each call */
  onChangeItems: (items: InfographicItem[]) => void;
}

interface Draft {
  label: string;
  value: string;
  unit: string;
  description: string;
}
function draftOf(it: InfographicItem): Draft {
  return { label: it.label, value: String(it.value ?? 0), unit: it.unit || '', description: it.description || '' };
}

/** one row, typed into freely and saved once when the row is left (or on Enter) */
const DataRow: React.FC<{
  item: InfographicItem;
  index: number;
  onCommit: (item: InfographicItem) => void;
  onDelete: () => void;
  onPasteTable: (text: string) => void;
}> = ({ item, index, onCommit, onDelete, onPasteTable }) => {
  const [draft, setDraft] = useState<Draft>(() => draftOf(item));
  const dirty = useRef(false);
  const latest = useRef({ draft, item, onCommit });
  latest.current = { draft, item, onCommit };
  /* a change from elsewhere (Undo, Auto-Flow) shows here when the row is not being typed in */
  useEffect(() => {
    if (!dirty.current) setDraft(draftOf(item));
  }, [item]);
  const commit = () => {
    if (!dirty.current) return;
    dirty.current = false;
    const { draft: d, item: it, onCommit: done } = latest.current;
    const v = parseFloat(d.value.replace(/,/g, ''));
    const next: InfographicItem = { ...it, label: d.label, value: isFinite(v) ? v : 0, unit: d.unit };
    if (d.description) next.description = d.description;
    else delete next.description;
    done(next);
  };
  /* leaving the panel (another frame selected) saves what was typed */
  useEffect(() => () => commit(), []);
  const set = (patch: Partial<Draft>) => {
    dirty.current = true;
    setDraft((d) => ({ ...d, ...patch }));
  };
  return (
    <div
      className="p-2 bg-[#121214] border border-white/[0.06] rounded space-y-1"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    >
      <div className="flex items-center gap-1">
        <input
          type="text"
          value={draft.label}
          aria-label={`Row ${index + 1} label`}
          onChange={(e) => set({ label: e.target.value })}
          onPaste={(e) => {
            const t = e.clipboardData.getData('text');
            if (/[\t\n]/.test(t.trim())) {
              e.preventDefault();
              onPasteTable(t);
            }
          }}
          className="flex-1 min-w-0 bg-[#1C1C20] px-1.5 py-0.5 text-[11px] text-[#ECEAE4] rounded"
        />
        <input
          type="text"
          inputMode="decimal"
          value={draft.value}
          aria-label={`Row ${index + 1} value`}
          onChange={(e) => set({ value: e.target.value })}
          className="w-14 bg-[#1C1C20] px-1.5 py-0.5 font-mono-tabular text-[11px] text-[#C6A26B] rounded"
        />
        <input
          type="text"
          value={draft.unit}
          placeholder="%"
          aria-label={`Row ${index + 1} unit`}
          onChange={(e) => set({ unit: e.target.value })}
          className="w-9 bg-[#1C1C20] px-1 py-0.5 text-[11px] text-[#98958D] rounded"
        />
        <button onClick={onDelete} aria-label={`Delete row ${index + 1}`} className="text-[#7F7C75] hover:text-[#E07A5F] cursor-pointer">
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
      <input
        type="text"
        value={draft.description}
        placeholder="Note under the figure (optional)"
        aria-label={`Row ${index + 1} note`}
        onChange={(e) => set({ description: e.target.value })}
        className="w-full bg-transparent text-[11px] text-[#8F8C84] focus:bg-[#1C1C20] focus:text-white px-1 py-0.5 rounded focus:outline-none"
      />
    </div>
  );
};

export const ChartDataRows: React.FC<ChartDataRowsProps> = ({ chart, onChangeItems }) => {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const items = chart.items;
  const latest = useRef({ items, onChangeItems });
  latest.current = { items, onChangeItems };
  const limit = chartItemLimit(chart.variant);
  const table = pasteText.trim() ? parseChartTable(pasteText) : null;

  const commitRow = (row: InfographicItem) => {
    const { items: now, onChangeItems: done } = latest.current;
    if (!now.some((it) => it.id === row.id)) return;
    done(now.map((it) => (it.id === row.id ? row : it)));
  };
  const usePasted = (mode: 'replace' | 'add') => {
    if (!table || !table.items.length) return;
    onChangeItems(mode === 'replace' ? table.items : [...items, ...table.items]);
    setPasteText('');
    setPasteOpen(false);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-[#8F8C84]">Data rows ({items.length})</span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPasteOpen((o) => !o)}
            className="text-[11px] text-[#C6A26B] hover:text-[#DFC08E] flex items-center gap-0.5 cursor-pointer"
            aria-expanded={pasteOpen}
          >
            <ClipboardPaste className="w-3 h-3" />
            <span>Paste a table</span>
          </button>
          <button
            onClick={() =>
              onChangeItems([
                ...items,
                { id: `it_${Date.now().toString(36)}`, label: `Item ${items.length + 1}`, value: 0, unit: items[0]?.unit || '' },
              ])
            }
            className="text-[11px] text-[#C6A26B] hover:text-[#DFC08E] flex items-center gap-0.5 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add row</span>
          </button>
        </div>
      </div>

      {limit !== null && items.length > limit && (
        <div role="note" className="p-2 bg-[#2A2418] border border-[#C6A26B]/40 rounded text-[11px] text-[#EAD9B8] flex gap-1.5">
          <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-[#C6A26B]" />
          <span>
            This chart type shows the first {limit} of the {items.length} rows. Choose another chart type to show them all, or remove rows.
          </span>
        </div>
      )}

      {pasteOpen && (
        <div className="p-2 bg-[#121214] border border-[#C6A26B]/30 rounded space-y-1.5">
          <label htmlFor="chart-paste" className="text-[11px] text-[#D7D4CC] block">
            Paste rows copied from a spreadsheet, or CSV: label, value (74% or 1,420), then a second value, unit or year, and a note.
          </label>
          <textarea
            id="chart-paste"
            rows={4}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'Region\tShare\nWest India\t38%\nIberia\t27%'}
            className="w-full bg-[#1C1C20] border border-white/[0.08] rounded p-1.5 text-[11px] text-[#ECEAE4] font-mono-tabular"
          />
          {table && (
            <div className="text-[11px] text-[#98958D]">
              {table.items.length} {table.items.length === 1 ? 'row' : 'rows'} read
              {table.header ? ` (first line taken as the header: ${table.header.join(', ')})` : ''}
              {table.skipped ? `; ${table.skipped} without a number left out` : ''}.
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => usePasted('replace')}
              disabled={!table || !table.items.length}
              className="px-2 py-1 text-[11px] bg-[#C6A26B] text-[#121214] font-medium rounded disabled:opacity-40 cursor-pointer"
            >
              Replace the rows
            </button>
            <button
              onClick={() => usePasted('add')}
              disabled={!table || !table.items.length}
              className="px-2 py-1 text-[11px] bg-white/[0.08] text-[#ECEAE4] rounded disabled:opacity-40 cursor-pointer"
            >
              Add to the rows
            </button>
            <button onClick={() => setPasteOpen(false)} className="px-2 py-1 text-[11px] text-[#A19E95] hover:text-white cursor-pointer">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
        {items.map((item, idx) => (
          <DataRow
            key={item.id}
            item={item}
            index={idx}
            onCommit={commitRow}
            onDelete={() => onChangeItems(items.filter((it) => it.id !== item.id))}
            onPasteTable={(t) => {
              setPasteText(t);
              setPasteOpen(true);
            }}
          />
        ))}
      </div>
    </div>
  );
};
