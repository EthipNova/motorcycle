import { useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { strings } from '@/config/strings';
import { exportToExcel, triggerPrintPdf, type ExcelSheetInput } from '@/lib/export';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface ExportMenuProps {
  filename: string;
  getExcelSheets: () => ExcelSheetInput[];
  disabled?: boolean;
}

export function ExportMenu({ filename, getExcelSheets, disabled }: ExportMenuProps) {
  const [exporting, setExporting] = useState(false);

  const handleExcel = async () => {
    try {
      setExporting(true);
      await exportToExcel(filename, getExcelSheets());
      toast.success('Excel workbook exported.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to export Excel.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={disabled || exporting}>
          <Download className="h-4 w-4" />
          {exporting ? 'Exporting...' : 'Export'}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={triggerPrintPdf}>
          <Printer className="h-4 w-4 text-muted-foreground" />
          {strings.common.exportPdf}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleExcel}>
          <FileSpreadsheet className="h-4 w-4 text-success" />
          {strings.common.exportExcel}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
