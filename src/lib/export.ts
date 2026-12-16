export interface ExcelSheetInput {
  name: string;
  rows: Record<string, string | number | boolean | null | undefined>[];
}

/** Lazy-loads SheetJS (xlsx) on demand to keep initial bundle small */
export async function exportToExcel(filename: string, sheets: ExcelSheetInput[]): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  for (const sheet of sheets) {
    const safeRows =
      sheet.rows.length > 0 ? sheet.rows : [{ Info: 'No records matching filters' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    const cleanName = sheet.name.slice(0, 31).replace(/[\\/*?:[\]]/g, '-');
    XLSX.utils.book_append_sheet(wb, ws, cleanName);
  }

  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, finalName);
}

/** Triggers print-optimized PDF view */
export function triggerPrintPdf(): void {
  window.print();
}
