'use client'

import {
  flexRender, getCoreRowModel, getFilteredRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
  type ColumnDef, type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useLang } from '@/lib/i18n'

export function DataTable<T>({ data, columns, globalFilter, emptyText, onRowClick, pageSize = 50 }: {
  data: T[]
  columns: ColumnDef<T, unknown>[]
  globalFilter?: string
  emptyText: string
  onRowClick?: (row: T) => void
  pageSize?: number
}) {
  const { t } = useLang()
  const [sorting, setSorting] = useState<SortingState>([])
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
  })

  const rows = table.getRowModel().rows
  const total = table.getFilteredRowModel().rows.length

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--page-tint)' }}>
                {hg.headers.map((h) => (
                  <th
                    key={h.id}
                    className="px-4 py-3 text-left text-xs font-semibold tracking-wide select-none whitespace-nowrap"
                    style={{ color: 'var(--tint-text)', cursor: h.column.getCanSort() ? 'pointer' : 'default' }}
                    onClick={h.column.getToggleSortingHandler()}
                  >
                    <span className="inline-flex items-center gap-1">
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      {h.column.getIsSorted() === 'asc' && <ArrowUp size={12} />}
                      {h.column.getIsSorted() === 'desc' && <ArrowDown size={12} />}
                    </span>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={columns.length} className="px-3 py-10 text-center" style={{ color: 'var(--muted)' }}>{emptyText}</td></tr>
            )}
            {rows.map((r) => (
              <tr
                key={r.id}
                className={`border-b last:border-0 hover:bg-[var(--row-hover)] ${onRowClick ? 'cursor-pointer' : ''}`}
                style={{ borderColor: 'var(--row-border)' }}
                onClick={() => onRowClick?.(r.original)}
              >
                {r.getVisibleCells().map((c) => (
                  <td key={c.id} className="px-4 py-3 align-top">{flexRender(c.column.columnDef.cell, c.getContext())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.getPageCount() > 1 && (
        <div className="flex items-center justify-between border-t px-3 py-2 text-xs" style={{ borderColor: 'var(--border)', color: '#6B7280' }}>
          <span>{total} {t.records}</span>
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost !px-2 !py-1" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft size={14} /></button>
            <span>{table.getState().pagination.pageIndex + 1} / {table.getPageCount()}</span>
            <button className="btn btn-ghost !px-2 !py-1" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><ChevronRight size={14} /></button>
          </div>
        </div>
      )}
    </div>
  )
}
