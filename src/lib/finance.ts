import { addMonths, addWeeks, isAfter, isBefore, parseISO, startOfDay } from 'date-fns';
import type {
  Expense,
  InstallmentInterval,
  InstallmentRowStatus,
  InstallmentScheduleItem,
  Motorcycle,
  Payment,
  PurchaseOrder,
  ReturnRecord,
  Sale,
  SupplierPayment,
} from '@/types';

export interface DatePeriodFilter {
  startDate?: string; // ISO date yyyy-MM-dd
  endDate?: string;   // ISO date yyyy-MM-dd
}

export function isDateInPeriod(isoTimestamp: string, period?: DatePeriodFilter): boolean {
  if (!period || (!period.startDate && !period.endDate)) return true;
  const d = startOfDay(parseISO(isoTimestamp));
  if (Number.isNaN(d.getTime())) return false;
  if (period.startDate) {
    const start = startOfDay(parseISO(period.startDate));
    if (isBefore(d, start)) return false;
  }
  if (period.endDate) {
    const end = startOfDay(parseISO(period.endDate));
    if (isAfter(d, end)) return false;
  }
  return true;
}

/** Check whether a sale has an Approved or Completed return */
export function isSaleReturned(saleId: string, returns: ReturnRecord[]): boolean {
  return returns.some(
    (r) => r.sale_id === saleId && (r.status === 'Approved' || r.status === 'Completed'),
  );
}

/** Sum of payments received for a single sale (includes positive payments; refunds are negative) */
export function calcSaleNetPayments(saleId: string, payments: Payment[]): number {
  return payments
    .filter((p) => p.sale_id === saleId)
    .reduce((sum, p) => sum + p.amount, 0);
}

/** Sum of positive customer payments made on a sale (before any return refund) */
export function calcSalePositivePaid(saleId: string, payments: Payment[]): number {
  return payments
    .filter((p) => p.sale_id === saleId && p.amount > 0)
    .reduce((sum, p) => sum + p.amount, 0);
}

/** Customer owes = final price minus payments received (per open/active/completed non-returned sale) */
export function calcCustomerOwes(
  sale: Pick<Sale, 'id' | 'final_price' | 'status'>,
  payments: Payment[],
  returns: ReturnRecord[] = [],
): number {
  if (sale.status === 'Cancelled') return 0;
  if (isSaleReturned(sale.id, returns)) return 0;
  const paid = calcSaleNetPayments(sale.id, payments);
  return Math.max(0, sale.final_price - paid);
}

/** Bikes sold in the period: Completed sales (excluding approved/completed returns) */
export function getCompletedSoldSales(
  sales: Sale[],
  returns: ReturnRecord[],
  period?: DatePeriodFilter,
): Sale[] {
  return sales.filter((s) => {
    if (s.status !== 'Completed') return false;
    if (isSaleReturned(s.id, returns)) return false;
    const saleDate = s.completed_at ?? s.created_at;
    return isDateInPeriod(saleDate, period);
  });
}

/** [DECISION] Revenue = sum of final price of bikes sold in the period */
export function calcRevenue(
  sales: Sale[],
  returns: ReturnRecord[],
  period?: DatePeriodFilter,
): number {
  return getCompletedSoldSales(sales, returns, period).reduce(
    (sum, s) => sum + s.final_price,
    0,
  );
}

/** Cash collected = payments received minus refunds, in the period (payments are positive, refunds are negative) */
export function calcCashCollected(payments: Payment[], period?: DatePeriodFilter): number {
  return payments
    .filter((p) => isDateInPeriod(p.paid_at, period))
    .reduce((sum, p) => sum + p.amount, 0);
}

/** Gross profit = final price minus bike cost, for bikes sold in the period */
export function calcGrossProfit(
  sales: Sale[],
  returns: ReturnRecord[],
  period?: DatePeriodFilter,
): number {
  return getCompletedSoldSales(sales, returns, period).reduce(
    (sum, s) => sum + (s.final_price - s.bike_cost_at_sale),
    0,
  );
}

/** Active expenses total in the period */
export function calcExpensesTotal(expenses: Expense[], period?: DatePeriodFilter): number {
  return expenses
    .filter((e) => e.status === 'Active' && isDateInPeriod(e.date, period))
    .reduce((sum, e) => sum + e.amount, 0);
}

/** Net profit = gross profit minus expenses for the period */
export function calcNetProfit(
  sales: Sale[],
  returns: ReturnRecord[],
  expenses: Expense[],
  period?: DatePeriodFilter,
): number {
  return calcGrossProfit(sales, returns, period) - calcExpensesTotal(expenses, period);
}

/** Purchase Order total = sum of (quantity * unit_cost) across lines */
export function calcPOTotal(po: Pick<PurchaseOrder, 'lines' | 'status'>): number {
  if (po.status === 'Cancelled') return 0;
  return po.lines.reduce((sum, line) => sum + line.quantity * line.unit_cost, 0);
}

/** We owe supplier = PO total minus supplier payments */
export function calcPOBalanceOwed(
  po: Pick<PurchaseOrder, 'id' | 'lines' | 'status'>,
  supplierPayments: SupplierPayment[],
): number {
  if (po.status === 'Cancelled') return 0;
  const total = calcPOTotal(po);
  const paid = supplierPayments
    .filter((p) => p.po_id === po.id)
    .reduce((sum, p) => sum + p.amount, 0);
  return Math.max(0, total - paid);
}

export function calcTotalSupplierPayables(
  purchaseOrders: PurchaseOrder[],
  supplierPayments: SupplierPayment[],
): number {
  return purchaseOrders.reduce(
    (sum, po) => sum + calcPOBalanceOwed(po, supplierPayments),
    0,
  );
}

/** Inventory value = sum of cost of all bikes In Stock, Reserved, or In Transit */
export function calcInventoryValue(motorcycles: Pick<Motorcycle, 'status' | 'cost'>[]): number {
  return motorcycles
    .filter(
      (b) => b.status === 'In Stock' || b.status === 'Reserved' || b.status === 'In Transit',
    )
    .reduce((sum, b) => sum + b.cost, 0);
}

/** Generate exact minor-unit installment schedule (remainder absorbed by final installment) */
export function generateInstallmentSchedule(params: {
  amountToFinance: number;
  installmentCount: number;
  interval: InstallmentInterval;
  firstDueDate: string;
}): InstallmentScheduleItem[] {
  const { amountToFinance, installmentCount, interval, firstDueDate } = params;
  if (installmentCount <= 0 || amountToFinance <= 0) return [];

  const baseDate = parseISO(firstDueDate);
  const baseInstallment = Math.floor(amountToFinance / installmentCount);
  const remainder = amountToFinance - baseInstallment * installmentCount;

  const schedule: InstallmentScheduleItem[] = [];
  for (let i = 0; i < installmentCount; i++) {
    let dueDate = baseDate;
    if (interval === 'weekly') dueDate = addWeeks(baseDate, i);
    else if (interval === 'biweekly') dueDate = addWeeks(baseDate, i * 2);
    else dueDate = addMonths(baseDate, i);

    const amount = i === installmentCount - 1 ? baseInstallment + remainder : baseInstallment;
    schedule.push({
      number: i + 1,
      due_date: dueDate.toISOString().slice(0, 10),
      amount,
    });
  }
  return schedule;
}

/** Compute per-installment status based on cumulative positive payments after downpayment */
export function computeInstallmentStatus(
  sale: Pick<Sale, 'id' | 'final_price' | 'installment_plan' | 'status'>,
  payments: Payment[],
  today = new Date(),
): InstallmentRowStatus[] {
  const plan = sale.installment_plan;
  if (!plan || plan.schedule.length === 0) return [];

  const scheduledSum = plan.schedule.reduce((s, item) => s + item.amount, 0);
  const downpaymentAmount = Math.max(0, sale.final_price - scheduledSum);
  const totalPaid = calcSaleNetPayments(sale.id, payments);

  let remainingInstallmentPool = Math.max(0, totalPaid - downpaymentAmount);
  const todayStart = startOfDay(today);

  return plan.schedule.map((item) => {
    const paidToward = Math.min(item.amount, remainingInstallmentPool);
    remainingInstallmentPool = Math.max(0, remainingInstallmentPool - paidToward);
    const remaining = Math.max(0, item.amount - paidToward);
    const due = startOfDay(parseISO(item.due_date));

    let state: InstallmentRowStatus['state'] = 'Due';
    if (remaining === 0 || sale.status === 'Completed') {
      state = 'Paid';
    } else if (isBefore(due, todayStart) && sale.status !== 'Cancelled') {
      state = 'Overdue';
    } else if (paidToward > 0) {
      state = 'Partial';
    }

    return {
      number: item.number,
      due_date: item.due_date,
      amount: item.amount,
      paid_toward: paidToward,
      remaining,
      state,
    };
  });
}

export function countOverdueInstallments(
  sales: Sale[],
  payments: Payment[],
  today = new Date(),
): number {
  let count = 0;
  for (const sale of sales) {
    if (sale.status === 'Cancelled' || sale.status === 'Completed') continue;
    const rows = computeInstallmentStatus(sale, payments, today);
    count += rows.filter((r) => r.state === 'Overdue').length;
  }
  return count;
}
