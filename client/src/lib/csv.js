// Tiny CSV export helper — builds a CSV from rows already loaded in the UI
// (works the same in demo and server mode; no extra API call).
export function downloadCsv(filename, headers, rows) {
  const esc = (v) => {
    let t = v === null || v === undefined ? '' : String(v);
    // CSV formula-injection guard: a cell starting with = + - @ (or tab/CR)
    // can execute as a formula when the export is opened in Excel/Sheets.
    // Patient-controlled text (names, notes) reaches exports, so neutralize.
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
