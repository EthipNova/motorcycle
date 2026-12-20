import { formatMoney, minorToMajor } from '@/lib/format';
import type { ExcelSheetInput } from '@/lib/export';
import type {
  CashReportDTO,
  ExpensesReportDTO,
  PayablesReportDTO,
  ProfitReportDTO,
  ReceivablesReportDTO,
  ReportKey,
  SalesReportDTO,
  StockReportDTO,
} from '@/types';

export const REPORT_TRUNCATION_NOTICE =
  'Showing the first 5,000 rows. Narrow the date range.';

export interface ActiveReportExportPayload {
  tab: ReportKey;
  sales?: SalesReportDTO;
  cash?: CashReportDTO;
  receivables?: ReceivablesReportDTO;
  payables?: PayablesReportDTO;
  expenses?: ExpensesReportDTO;
  profit?: ProfitReportDTO;
  stock?: StockReportDTO;
}

/**
 * Builds Excel workbook sheets strictly from the active tab's fetched data,
 * omitting any null/masked columns (never turning null into 0).
 * Appends a Notice sheet whenever rows_truncated is true.
 */
export function buildSupabaseReportExcelSheets(
  payload: ActiveReportExportPayload,
): ExcelSheetInput[] {
  const sheets: ExcelSheetInput[] = [];
  let truncated = false;

  if (payload.tab === 'sales' && payload.sales) {
    truncated = payload.sales.rows_truncated;
    const includeCost = payload.sales.totals.cost_total !== null;
    const includeProfit = payload.sales.totals.gross_profit !== null;
    sheets.push({
      name: 'Sales',
      rows: payload.sales.rows.map((r) => ({
        SaleNo: r.sale_no,
        SoldOn: r.sold_on,
        Customer: r.customer_name,
        Brand: r.brand,
        Model: r.model_name,
        VIN: r.vin,
        SoldBy: r.sold_by_name,
        ListPriceETB: minorToMajor(r.list_price),
        DiscountETB: minorToMajor(r.discount),
        FinalPriceETB: minorToMajor(r.final_price),
        ...(includeCost && r.bike_cost !== null
          ? { BikeCostETB: minorToMajor(r.bike_cost) }
          : {}),
        ...(includeProfit && r.gross_profit !== null
          ? { GrossProfitETB: minorToMajor(r.gross_profit) }
          : {}),
      })),
    });
    if (payload.sales.by_model.length > 0) {
      sheets.push({
        name: 'Best Sellers',
        rows: payload.sales.by_model.map((m) => ({
          Brand: m.brand,
          Model: m.model_name,
          Units: m.units,
          RevenueETB: minorToMajor(m.revenue),
          ...(includeProfit && m.gross_profit !== null
            ? { GrossProfitETB: minorToMajor(m.gross_profit) }
            : {}),
        })),
      });
    }
    if (payload.sales.by_employee.length > 0) {
      sheets.push({
        name: 'By Employee',
        rows: payload.sales.by_employee.map((e) => ({
          Employee: e.sold_by_name,
          Units: e.units,
          RevenueETB: minorToMajor(e.revenue),
          ...(includeProfit && e.gross_profit !== null
            ? { GrossProfitETB: minorToMajor(e.gross_profit) }
            : {}),
        })),
      });
    }
  } else if (payload.tab === 'cash' && payload.cash) {
    truncated = payload.cash.rows_truncated;
    sheets.push({
      name: 'Cash Payments',
      rows: payload.cash.rows.map((r) => ({
        ReceiptNo: r.receipt_no,
        PaidOn: r.paid_on,
        SaleNo: r.sale_no,
        Customer: r.customer_name,
        Method: r.method,
        Reference: r.reference_no ?? '',
        AmountETB: minorToMajor(r.amount),
        Refund: r.is_refund,
        ReceivedBy: r.received_by_name,
      })),
    });
    if (payload.cash.by_method.length > 0) {
      sheets.push({
        name: 'By Method',
        rows: payload.cash.by_method.map((m) => ({
          Method: m.method,
          ReceivedETB: minorToMajor(m.received),
          RefundsETB: minorToMajor(m.refunds),
          NetETB: minorToMajor(m.net),
        })),
      });
    }
  } else if (payload.tab === 'receivables' && payload.receivables) {
    truncated = payload.receivables.rows_truncated;
    sheets.push({
      name: 'Receivables',
      rows: payload.receivables.rows.map((r) => ({
        SaleNo: r.sale_no,
        Customer: r.customer_name,
        Phone: r.customer_phone ?? '',
        Brand: r.brand,
        Model: r.model_name,
        VIN: r.vin,
        FinalPriceETB: minorToMajor(r.final_price),
        PaidETB: minorToMajor(r.paid),
        BalanceETB: minorToMajor(r.balance),
        Status: r.status,
        DiscountApproval:
          r.discount_approval === 'pending' ? 'Awaiting approval' : r.discount_approval,
        OverdueInstallments: r.overdue_installments,
        NextDueDate: r.next_due_date ?? '',
        CreatedOn: r.created_on,
      })),
    });
  } else if (payload.tab === 'payables' && payload.payables) {
    truncated = payload.payables.rows_truncated;
    sheets.push({
      name: 'Payables',
      rows: payload.payables.rows.map((r) => ({
        PONumber: r.po_number,
        Supplier: r.supplier_name,
        OrderDate: r.order_date,
        Status: r.status,
        TotalETB: minorToMajor(r.total),
        PaidETB: minorToMajor(r.paid),
        BalanceETB: minorToMajor(r.balance),
      })),
    });
    if (payload.payables.by_supplier.length > 0) {
      sheets.push({
        name: 'By Supplier',
        rows: payload.payables.by_supplier.map((s) => ({
          Supplier: s.supplier_name,
          BalanceETB: minorToMajor(s.balance),
        })),
      });
    }
  } else if (payload.tab === 'expenses' && payload.expenses) {
    truncated = payload.expenses.rows_truncated;
    sheets.push({
      name: 'Expenses',
      rows: payload.expenses.rows.map((r) => ({
        Date: r.expense_date,
        Category: r.category,
        AmountETB: minorToMajor(r.amount),
        Note: r.note,
        RecordedBy: r.recorded_by_name,
      })),
    });
    if (payload.expenses.by_category.length > 0) {
      sheets.push({
        name: 'By Category',
        rows: payload.expenses.by_category.map((c) => ({
          Category: c.category,
          Count: c.count,
          TotalETB: minorToMajor(c.total),
        })),
      });
    }
  } else if (payload.tab === 'profit' && payload.profit) {
    sheets.push({
      name: 'Profit Summary',
      rows: [
        {
          RevenueETB: minorToMajor(payload.profit.totals.revenue),
          CostOfBikesETB: minorToMajor(payload.profit.totals.cost_of_bikes),
          GrossProfitETB: minorToMajor(payload.profit.totals.gross_profit),
          ExpensesETB: minorToMajor(payload.profit.totals.expenses),
          NetProfitETB: minorToMajor(payload.profit.totals.net_profit),
        },
      ],
    });
    if (payload.profit.by_day.length > 0) {
      sheets.push({
        name: 'Profit By Day',
        rows: payload.profit.by_day.map((d) => ({
          Date: d.date,
          RevenueETB: minorToMajor(d.revenue),
          GrossProfitETB: minorToMajor(d.gross_profit),
          ExpensesETB: minorToMajor(d.expenses),
          NetProfitETB: minorToMajor(d.net_profit),
        })),
      });
    }
  } else if (payload.tab === 'stock' && payload.stock) {
    truncated = payload.stock.rows_truncated;
    const includeListPrice = payload.stock.rows.some((r) => r.list_price !== null);
    const includeCost = payload.stock.rows.some((r) => r.cost !== null);
    const includeDays = payload.stock.rows.some((r) => r.days_in_stock !== null);
    const includeVal = payload.stock.totals.inventory_value !== null;

    sheets.push({
      name: 'Stock',
      rows: payload.stock.rows.map((r) => ({
        VIN: r.vin,
        Brand: r.brand,
        Model: r.model_name,
        Color: r.color,
        Year: r.year,
        Status: r.status,
        Location: r.location,
        ArrivedOn: r.arrived_on ?? '',
        ...(includeDays && r.days_in_stock !== null
          ? { DaysInStock: r.days_in_stock }
          : {}),
        ...(includeListPrice && r.list_price !== null
          ? { ListPriceETB: minorToMajor(r.list_price) }
          : {}),
        ...(includeCost && r.cost !== null ? { CostETB: minorToMajor(r.cost) } : {}),
      })),
    });

    if (payload.stock.by_status.length > 0) {
      sheets.push({
        name: 'By Status',
        rows: payload.stock.by_status.map((s) => ({
          Status: s.status,
          Count: s.count,
          ...(includeVal && s.value !== null ? { ValueETB: minorToMajor(s.value) } : {}),
        })),
      });
    }
  }

  if (truncated) {
    sheets.push({
      name: 'Notice',
      rows: [
        {
          Notice: REPORT_TRUNCATION_NOTICE,
          Tab: payload.tab,
          GeneratedAt: new Date().toISOString(),
        },
      ],
    });
  }

  return sheets;
}

export function formatSignedProfitLabel(minor: number): string {
  return formatMoney(minor);
}
