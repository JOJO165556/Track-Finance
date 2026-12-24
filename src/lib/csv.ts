// Export CSV compatible Excel FR : séparateur ';', BOM UTF-8, quotes.

export interface CsvColumn {
  header: string
  value: (row: Record<string, unknown>) => string
}

function escapeCell(v: string): string {
  if (/[;"\n\r]/.test(v)) return '"' + v.replace(/"/g, '""') + '"'
  return v
}

export function toCSV(columns: CsvColumn[], rows: Record<string, unknown>[]): string {
  const header = columns.map((c) => escapeCell(c.header)).join(';')
  const body = rows.map((r) => columns.map((c) => escapeCell(c.value(r))).join(';')).join('\r\n')
  return '﻿' + header + '\r\n' + body + '\r\n'
}

export function downloadCSV(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadJSON(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
