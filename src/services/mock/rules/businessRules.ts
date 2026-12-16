import { addMonths } from 'date-fns';
import { permissions } from '@/config/permissions';
import {
  calcCustomerOwes,
  calcSaleNetPayments,
  generateInstallmentSchedule,
} from '@/lib/finance';
import type {
  Motorcycle,
  MotorcycleStatus,
  Payment,
  PaymentMethod,
  SafeUser,
  Sale,
  Warranty,
} from '@/types';
import { ServiceError } from '../store';
import type { MockDatabase } from '../seed';
import { appendAudit } from './masking';

export function nextSaleNo(db: MockDatabase): string {
  db.counters.sale += 1;
  return `SAL-2026-${String(db.counters.sale).padStart(4, '0')}`;
}

export function nextReceiptNo(db: MockDatabase): string {
  db.counters.receipt += 1;
  return `RCP-2026-${String(db.counters.receipt).padStart(4, '0')}`;
}

export function nextRefundNo(db: MockDatabase): string {
  db.counters.refund += 1;
  return `REF-2026-${String(db.counters.refund).padStart(4, '0')}`;
}

export function nextPoNo(db: MockDatabase): string {
  db.counters.po += 1;
  return `PO-2026-${String(db.counters.po).padStart(3, '0')}`;
}

export function nextReturnNo(db: MockDatabase): string {
  db.counters.returnNo += 1;
  return `RET-2026-${String(db.counters.returnNo).padStart(3, '0')}`;
}

export function assertUniqueVin(db: MockDatabase, vin: string, excludeBikeId?: string): void {
  const normalized = vin.trim().toUpperCase();
  if (!normalized) throw new ServiceError('VIN is required.', 400);
  const exists = db.motorcycles.some(
    (b) => b.id !== excludeBikeId && b.vin.trim().toUpperCase() === normalized,
  );
  if (exists) {
    throw new ServiceError(`A motorcycle with VIN "${normalized}" already exists.`, 409);
  }
}

export function recordBikeEvent(
  db: MockDatabase,
  actor: SafeUser,
  bikeId: string,
  fromStatus: MotorcycleStatus | null,
  toStatus: MotorcycleStatus,
  note?: string,
): void {
  db.motorcycle_events.push({
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    motorcycle_id: bikeId,
    from_status: fromStatus,
    to_status: toStatus,
    changed_by: actor.id,
    changed_by_name: actor.name,
    note,
    created_at: new Date().toISOString(),
  });
}

export function recalculatePOStatus(db: MockDatabase, poId?: string): void {
  if (!poId) return;
  const po = db.purchase_orders.find((p) => p.id === poId);
  if (!po || po.status === 'Cancelled') return;

  const totalOrdered = po.lines.reduce((sum, l) => sum + l.quantity, 0);
  const linkedBikes = db.motorcycles.filter((b) => b.po_id === poId);
  const receivedCount = linkedBikes.filter(
    (b) => b.status !== 'Ordered' && b.status !== 'In Transit',
  ).length;
  const inTransitCount = linkedBikes.filter((b) => b.status === 'In Transit').length;

  if (totalOrdered > 0 && receivedCount >= totalOrdered) {
    po.status = 'Received';
  } else if (receivedCount > 0) {
    po.status = 'Partially Received';
  } else if (inTransitCount > 0) {
    po.status = 'In Transit';
  } else {
    po.status = 'Ordered';
  }
}

export function createWarrantyForCompletedSale(
  db: MockDatabase,
  actor: SafeUser,
  sale: Sale,
  bike: Motorcycle,
): Warranty {
  const existing = db.warranties.find((w) => w.sale_id === sale.id);
  if (existing) return existing;

  const model = db.models.find((m) => m.id === bike.model_id);
  const months = model?.warranty_months ?? 12;
  const startDate = new Date();
  const endDate = addMonths(startDate, months);

  const warranty: Warranty = {
    id: `war-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    sale_id: sale.id,
    motorcycle_id: bike.id,
    customer_id: sale.customer_id,
    start_date: startDate.toISOString().slice(0, 10),
    end_date: endDate.toISOString().slice(0, 10),
    terms: `${months} months standard powertrain & electrical coverage for ${model?.brand ?? ''} ${model?.name ?? 'motorcycle'}. Excludes wear consumables and accidental damage.`,
    claims: [],
  };

  db.warranties.unshift(warranty);
  appendAudit(db, actor, {
    action: 'AUTO_CREATE_WARRANTY',
    table: 'warranties',
    record_id: warranty.id,
    old_value: null,
    new_value: { sale_id: sale.id, end_date: warranty.end_date },
  });
  return warranty;
}

export function syncSaleCompletion(
  db: MockDatabase,
  actor: SafeUser,
  sale: Sale,
): { warrantyCreated?: Warranty } {
  const bike = db.motorcycles.find((b) => b.id === sale.motorcycle_id);
  if (!bike) throw new ServiceError('Linked motorcycle not found.', 404);

  const paid = calcSaleNetPayments(sale.id, db.payments);
  const previousBikeStatus = bike.status;

  if (paid >= sale.final_price && sale.discount_approval_status !== 'Pending') {
    sale.status = 'Completed';
    sale.completed_at = new Date().toISOString();
    if (bike.status !== 'Sold') {
      bike.status = 'Sold';
      bike.location = 'Delivered';
      recordBikeEvent(db, actor, bike.id, previousBikeStatus, 'Sold', `Completed sale ${sale.sale_no}`);
      appendAudit(db, actor, {
        action: 'BIKE_STATUS_CHANGE',
        table: 'motorcycles',
        record_id: bike.id,
        old_value: { status: previousBikeStatus },
        new_value: { status: 'Sold', sale_no: sale.sale_no },
      });
    }
    const warranty = createWarrantyForCompletedSale(db, actor, sale, bike);
    return { warrantyCreated: warranty };
  }

  sale.status = sale.plan_type === 'installments' ? 'Active' : 'Reserved';
  if (bike.status !== 'Reserved') {
    bike.status = 'Reserved';
    recordBikeEvent(db, actor, bike.id, previousBikeStatus, 'Reserved', `Reserved under ${sale.sale_no}`);
    appendAudit(db, actor, {
      action: 'BIKE_STATUS_CHANGE',
      table: 'motorcycles',
      record_id: bike.id,
      old_value: { status: previousBikeStatus },
      new_value: { status: 'Reserved', sale_no: sale.sale_no },
    });
  }
  return {};
}

export function requirePaymentReference(method: PaymentMethod, referenceNo?: string): void {
  if ((method === 'bank' || method === 'mobile') && (!referenceNo || !referenceNo.trim())) {
    throw new ServiceError(`Reference number is required for ${method} payments.`, 400);
  }
}

export function assertCanCreatePaymentOnSale(db: MockDatabase, sale: Sale, amount: number): void {
  if (sale.status === 'Cancelled') {
    throw new ServiceError('Cannot record payment on a cancelled sale.', 400);
  }
  if (sale.status === 'Completed') {
    throw new ServiceError('This sale is already fully paid and completed.', 400);
  }
  if (sale.discount_approval_status === 'Pending') {
    throw new ServiceError('Payments are blocked while the requested discount awaits Manager/Owner approval.', 400);
  }
  if (amount <= 0) {
    throw new ServiceError('Payment amount must be greater than zero.', 400);
  }
  const balance = calcCustomerOwes(sale, db.payments, db.returns);
  if (amount > balance) {
    throw new ServiceError('Payment amount cannot exceed remaining customer balance.', 400);
  }
}

export function createPaymentRecord(
  db: MockDatabase,
  actor: SafeUser,
  params: {
    sale_id: string;
    amount: number;
    method: PaymentMethod;
    reference_no?: string;
    paid_at?: string;
    note?: string;
    is_refund?: boolean;
  },
): Payment {
  const isRefund = Boolean(params.is_refund);
  const payment: Payment = {
    id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sale_id: params.sale_id,
    amount: isRefund ? -Math.abs(params.amount) : Math.abs(params.amount),
    method: params.method,
    reference_no: params.reference_no?.trim() || undefined,
    receipt_no: isRefund ? nextRefundNo(db) : nextReceiptNo(db),
    received_by: actor.id,
    paid_at: params.paid_at || new Date().toISOString(),
    is_refund: isRefund,
    note: params.note?.trim() || undefined,
  };
  db.payments.unshift(payment);
  appendAudit(db, actor, {
    action: isRefund ? 'RECORD_REFUND' : 'RECORD_PAYMENT',
    table: 'payments',
    record_id: payment.id,
    old_value: null,
    new_value: {
      sale_id: payment.sale_id,
      amount: payment.amount,
      method: payment.method,
      receipt_no: payment.receipt_no,
    },
  });
  return payment;
}

export function rebuildInstallmentScheduleOnDiscountReject(sale: Sale): void {
  if (sale.plan_type !== 'installments' || !sale.installment_plan) return;
  const oldScheduled = sale.installment_plan.schedule.reduce((s, r) => s + r.amount, 0);
  const previousFinal = sale.final_price;
  const downpayment = Math.max(0, previousFinal - oldScheduled);
  sale.final_price = sale.list_price;
  const amountToFinance = Math.max(0, sale.final_price - downpayment);
  sale.installment_plan.schedule = generateInstallmentSchedule({
    amountToFinance,
    installmentCount: sale.installment_plan.installment_count,
    interval: sale.installment_plan.interval,
    firstDueDate: sale.installment_plan.first_due_date,
  });
}

export function assertPermission(allowed: boolean, message = 'You do not have permission for this action.'): void {
  if (!allowed) {
    throw new ServiceError(message, 403);
  }
}

export function assertManagerOrOwner(actor: SafeUser): void {
  assertPermission(
    permissions.canApproveDiscount(actor.role),
    'Only Owner or Manager can perform this action.',
  );
}

export type { MockDatabase };
