// Xuất Excel (.xlsx) có bộ lọc ở dòng tiêu đề; thư viện chỉ tải khi bấm xuất
export async function exportXlsx(filename, sheets) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const { name, rows } of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(rows)
    const cols = rows[0]?.length || 0
    ws['!cols'] = Array.from({ length: cols }, (_, c) => {
      const w = Math.max(...rows.slice(0, 300).map((r) => String(r[c] ?? '').length))
      return { wch: Math.min(Math.max(w + 2, 8), 60) }
    })
    if (rows.length > 1 && cols) {
      ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: cols - 1 } }) }
    }
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31))
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : filename + '.xlsx')
}

export function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`
}
