import { differenceInDays, parseISO, startOfDay } from 'date-fns';
import { permissions } from '@/config/permissions';
import {
  calcCashCollected,
  calcCustomerOwes,
  calcSaleNetPayments,
  countOverdueInstallments,
  generateInstallmentSchedule,
  isDateInPeriod,
} from '@/lib/finance';
import type { PaymentService, SalesService } from '@/services/api';
import type {
  InstallmentPlan,
  PaymentEnrichedDTO,
  Sale,
  Warranty,
  WarrantyEnrichedDTO,
} from '@/types';
import { getDb, saveDb, ServiceError, simulateLatency } from '../store';
import { appendAudit, maskSaleForRole } from '../rules/masking';
import {
  assertCanCreatePaymentOnSale,
  assertManagerOrOwner,
  assertPermission,
  createPaymentRecord,
  nextSaleNo,
  rebuildInstallmentScheduleOnDiscountReject,
  recordBikeEvent,
  requirePaymentReference,
  syncSaleCompletion,
} from '../rules/businessRules';

function enrichPayment(
  payment: ReturnType<typeof getDb>['payments'][number],
  db: ReturnType<typeof getDb>,
): PaymentEnrichedDTO {
  const sale = db.sales.find((s) => s.id === payment.sale_id);
  const customer = sale ? db.customers.find((c) => c.id === sale.customer_id) : undefined;
  const bike = sale ? db.motorcycles.find((b) => b.id === sale.motorcycle_id) : undefined;
  const model = bike ? db.models.find((m) => m.id === bike.model_id) : undefined;
  const receiver = db.users.find((u) => u.id === payment.received_by);
  const remaining = sale ? calcCustomerOwes(sale, db.payments, db.returns) : undefined;

  return {
    ...payment,
    sale_no: sale?.sale_no ?? '',
    customer_id: customer?.id ?? '',
    customer_name: customer?.full_name ?? 'Customer',
    bike_vin: bike?.vin ?? '',
    bike_label: model ? `${model.brand} ${model.name}` : 'Motorcycle',
    received_by_name: receiver?.name ?? 'Staff',
    remaining_balance_after: remaining,
  };
}

function enrichWarranty(
  warranty: Warranty,
  db: ReturnType<typeof getDb>,
): WarrantyEnrichedDTO {
  const sale = db.sales.find((s) => s.id === warranty.sale_id);
  const bike = db.motorcycles.find((b) => b.id === warranty.motorcycle_id);
  const model = bike ? db.models.find((m) => m.id === bike.model_id) : undefined;
  const customer = db.customers.find((c) => c.id === warranty.customer_id);
  const linkedRet = warranty.return_id
    ? db.returns.find((r) => r.id === warranty.return_id)
    : undefined;
  const today = startOfDay(new Date());
  const diff = differenceInDays(startOfDay(parseISO(warranty.end_date)), today);
  const status = warranty.voided_at ? 'Voided' : diff < 0 ? 'Expired' : 'Active';

  return {
    ...warranty,
    status,
    days_remaining: status === 'Active' ? diff : 0,
    sale_no: sale?.sale_no ?? '',
    bike_vin: bike?.vin ?? '',
    bike_label: model ? `${model.brand} ${model.name}` : 'Motorcycle',
    customer_name: customer?.full_name ?? '',
    customer_phone: customer?.phone ?? '',
    return_no: linkedRet?.return_no,
  };
}

export const mockSalesService: SalesService = {
  async list(actor, filters) {
    await simulateLatency(200, 380);
    const db = getDb();
    let list = db.sales.slice();

    if (actor.role === 'sales' || filters?.onlyMine) {
      list = list.filter((s) => s.sold_by === actor.id);
    }
    if (filters?.status) {
      list = list.filter((s) => s.status === filters.status);
    }
    if (filters?.soldBy && actor.role !== 'sales') {
      list = list.filter((s) => s.sold_by === filters.soldBy);
    }
    if (filters?.startDate || filters?.endDate) {
      list = list.filter((s) =>
        isDateInPeriod(s.created_at, { startDate: filters.startDate, endDate: filters.endDate }),
      );
    }

    if (filters?.discountApproval) {
      list = list.filter((s) => s.discount_approval_status === filters.discountApproval);
    }

    let enriched = list
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .map((s) => maskSaleForRole(s, db, actor.role));

    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      enriched = enriched.filter((s) => {
        const hasMatchingReceipt = db.payments.some(
          (p) => p.sale_id === s.id && p.receipt_no.toLowerCase().includes(q),
        );
        return (
          s.sale_no.toLowerCase().includes(q) ||
          s.customer_name.toLowerCase().includes(q) ||
          s.customer_phone.toLowerCase().includes(q) ||
          s.bike_vin.toLowerCase().includes(q) ||
          hasMatchingReceipt
        );
      });
    }

    return enriched;
  },

  async listPaged(actor, params) {
    const items = await this.list(actor, params);
    const dir = params?.sortDir === 'asc' ? 1 : -1;
    const sortBy = params?.sortBy ?? 'created_at';
    const sorted = items.slice().sort((a, b) => {
      if (sortBy === 'sale_no') return a.sale_no.localeCompare(b.sale_no) * dir;
      if (sortBy === 'customer_name') return a.customer_name.localeCompare(b.customer_name) * dir;
      if (sortBy === 'final_price') return (a.final_price - b.final_price) * dir;
      if (sortBy === 'paid_amount') return (a.paid_amount - b.paid_amount) * dir;
      if (sortBy === 'balance_due') return (a.balance_due - b.balance_due) * dir;
      if (sortBy === 'status') return a.status.localeCompare(b.status) * dir;
      return (new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) * dir;
    });
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const start = page * pageSize;
    return {
      items: sorted.slice(start, start + pageSize),
      totalCount: sorted.length,
      page,
      pageSize,
    };
  },

  async listSalesReps(_actor) {
    await simulateLatency(80, 140);
    const db = getDb();
    return db.users
      .filter((u) => u.role === 'sales' || u.role === 'manager' || u.role === 'owner')
      .map((u) => ({ id: u.id, name: u.name }));
  },

  async getEligibleBikes(_actor) {
    await simulateLatency(120, 220);
    const db = getDb();
    return db.motorcycles
      .filter((b) => b.status === 'In Stock' || b.status === 'Reserved')
      .map((b) => {
        const model = db.models.find((m) => m.id === b.model_id);
        const openSale = db.sales.find(
          (s) => s.motorcycle_id === b.id && (s.status === 'Reserved' || s.status === 'Active'),
        );
        return {
          id: b.id,
          vin: b.vin,
          brand: model?.brand ?? '',
          model_name: model?.name ?? '',
          engine_cc: model?.engine_cc ?? 0,
          color: b.color,
          year: b.year,
          list_price: b.list_price,
          status: b.status,
          open_sale_id: openSale?.id,
          reserved_for_customer_id: openSale?.customer_id,
          is_available: b.status === 'In Stock' && !openSale,
        };
      });
  },

  async getById(actor, id) {
    await simulateLatency(180, 320);
    const db = getDb();
    const sale = db.sales.find((s) => s.id === id);
    if (!sale) return null;
    if (actor.role === 'sales' && sale.sold_by !== actor.id) {
      throw new ServiceError('You can only view sales you created.', 403);
    }
    return maskSaleForRole(sale, db, actor.role);
  },

  async create(actor, input) {
    await simulateLatency(260, 440);
    assertPermission(permissions.canCreateSale(actor.role));
    const db = getDb();

    const customer = db.customers.find((c) => c.id === input.customer_id);
    if (!customer) throw new ServiceError('Customer not found.', 404);

    const bike = db.motorcycles.find((b) => b.id === input.motorcycle_id);
    if (!bike) throw new ServiceError('Motorcycle not found.', 404);

    // [DECISION D3] A bike cannot have two open sales
    const hasOpenSale = db.sales.some(
      (s) =>
        s.motorcycle_id === bike.id &&
        (s.status === 'Reserved' || s.status === 'Active'),
    );
    if (hasOpenSale) {
      throw new ServiceError('This motorcycle already has an open reservation/sale.', 409);
    }

    if (bike.status !== 'In Stock' && bike.status !== 'Reserved') {
      throw new ServiceError(
        `Motorcycle status "${bike.status}" cannot be sold. Bike must be In Stock.`,
        400,
      );
    }

    const listPrice = bike.list_price;
    const discount = Math.max(0, Math.round(input.discount));
    if (discount > listPrice) {
      throw new ServiceError('Discount cannot exceed the list price.', 400);
    }
    if (discount > 0 && (!input.discount_reason || !input.discount_reason.trim())) {
      throw new ServiceError('A reason is required whenever a discount is applied.', 400);
    }

    const canDirectDiscount = permissions.canApplyDirectDiscount(actor.role);
    const discountApprovalStatus =
      discount === 0
        ? 'None'
        : canDirectDiscount
          ? 'Approved'
          : 'Pending';

    const finalPrice = listPrice - discount;

    const effectivePlan = input.plan_type ?? 'deposit';
    let installmentPlan: InstallmentPlan | undefined;
    if (effectivePlan === 'installments') {
      if (!input.installment_config) {
        throw new ServiceError('Installment configuration is required.', 400);
      }
      const downpayment = Math.max(0, input.installment_config.downpayment);
      const amountToFinance = Math.max(0, finalPrice - downpayment);
      installmentPlan = {
        installment_count: input.installment_config.installment_count,
        interval: input.installment_config.interval,
        first_due_date: input.installment_config.first_due_date,
        schedule: generateInstallmentSchedule({
          amountToFinance,
          installmentCount: input.installment_config.installment_count,
          interval: input.installment_config.interval,
          firstDueDate: input.installment_config.first_due_date,
        }),
      };
    }

    // Validate initial payment when discount is NOT pending
    if (discountApprovalStatus !== 'Pending' && input.initial_payment) {
      const amt = input.initial_payment.amount;
      if (effectivePlan === 'full' && amt !== finalPrice) {
        throw new ServiceError('Full payment plan requires paying the exact final price.', 400);
      }
      if (effectivePlan === 'deposit' && (amt <= 0 || amt >= finalPrice)) {
        throw new ServiceError('Deposit must be greater than 0 and less than final price.', 400);
      }
      if (amt > 0) {
        requirePaymentReference(input.initial_payment.method, input.initial_payment.reference_no);
      }
    }

    const nowIso = new Date().toISOString();
    const sale: Sale = {
      id: `sal-${Date.now()}`,
      sale_no: nextSaleNo(db),
      customer_id: customer.id,
      motorcycle_id: bike.id,
      sold_by: actor.id,
      list_price: listPrice,
      discount,
      requested_discount: discount > 0 ? discount : undefined,
      discount_reason: discount > 0 ? input.discount_reason?.trim() : undefined,
      discount_approval_status: discountApprovalStatus,
      discount_approved_by: discountApprovalStatus === 'Approved' ? actor.id : undefined,
      final_price: finalPrice,
      bike_cost_at_sale: bike.cost, // Cost snapshot preserved permanently
      plan_type: effectivePlan,
      installment_plan: installmentPlan,
      status: effectivePlan === 'installments' ? 'Active' : 'Reserved',
      exchange_return_id: input.exchange_return_id || undefined,
      created_at: nowIso,
    };

    db.sales.unshift(sale);

    // Link exchange return both ways if present
    if (input.exchange_return_id) {
      const ret = db.returns.find((r) => r.id === input.exchange_return_id);
      if (ret) {
        ret.exchange_sale_id = sale.id;
        appendAudit(db, actor, {
          action: 'LINK_EXCHANGE_SALE',
          table: 'returns',
          record_id: ret.id,
          old_value: { exchange_sale_id: null },
          new_value: { exchange_sale_id: sale.id, sale_no: sale.sale_no },
        });
      }
    }

    appendAudit(db, actor, {
      action: 'CREATE_SALE',
      table: 'sales',
      record_id: sale.id,
      old_value: null,
      new_value: {
        sale_no: sale.sale_no,
        motorcycle_vin: bike.vin,
        final_price: sale.final_price,
        discount: sale.discount,
        discount_approval_status: sale.discount_approval_status,
      },
    });

    // Reserve bike while pending approval or awaiting completion
    if (bike.status !== 'Reserved') {
      const prev = bike.status;
      bike.status = 'Reserved';
      recordBikeEvent(db, actor, bike.id, prev, 'Reserved', `Sale ${sale.sale_no} initiated`);
    }

    let initialReceipt: PaymentEnrichedDTO | undefined;
    let warrantyCreated: WarrantyEnrichedDTO | undefined;

    if (
      discountApprovalStatus !== 'Pending' &&
      input.initial_payment &&
      input.initial_payment.amount > 0
    ) {
      const payment = createPaymentRecord(db, actor, {
        sale_id: sale.id,
        amount: input.initial_payment.amount,
        method: input.initial_payment.method,
        reference_no: input.initial_payment.reference_no,
        note: input.initial_payment.note,
      });
      const result = syncSaleCompletion(db, actor, sale);
      initialReceipt = enrichPayment(payment, db);
      if (result.warrantyCreated) {
        warrantyCreated = enrichWarranty(result.warrantyCreated, db);
      }
    }

    saveDb(db);
    return {
      sale: maskSaleForRole(sale, db, actor.role),
      initial_receipt: initialReceipt,
      warranty: warrantyCreated,
    };
  },

  async approveDiscount(actor, saleId) {
    await simulateLatency(220, 360);
    assertManagerOrOwner(actor);
    const db = getDb();
    const sale = db.sales.find((s) => s.id === saleId);
    if (!sale) throw new ServiceError('Sale not found.', 404);
    if (sale.discount_approval_status !== 'Pending') {
      throw new ServiceError('This sale discount is not pending approval.', 400);
    }
    sale.discount_approval_status = 'Approved';
    sale.discount_approved_by = actor.id;
    appendAudit(db, actor, {
      action: 'APPROVE_DISCOUNT',
      table: 'sales',
      record_id: sale.id,
      old_value: { discount_approval_status: 'Pending' },
      new_value: { discount_approval_status: 'Approved', discount: sale.discount },
    });
    saveDb(db);
    return maskSaleForRole(sale, db, actor.role);
  },

  async rejectDiscount(actor, saleId, reason) {
    await simulateLatency(220, 360);
    assertManagerOrOwner(actor);
    if (!reason.trim()) throw new ServiceError('Rejection reason is required.', 400);
    const db = getDb();
    const sale = db.sales.find((s) => s.id === saleId);
    if (!sale) throw new ServiceError('Sale not found.', 404);
    if (sale.discount_approval_status !== 'Pending') {
      throw new ServiceError('This sale discount is not pending approval.', 400);
    }

    const prevDiscount = sale.discount;
    sale.discount_approval_status = 'Rejected';
    sale.discount_rejection_reason = reason.trim();
    sale.discount = 0;
    rebuildInstallmentScheduleOnDiscountReject(sale);
    sale.final_price = sale.list_price;

    appendAudit(db, actor, {
      action: 'REJECT_DISCOUNT',
      table: 'sales',
      record_id: sale.id,
      old_value: { discount_approval_status: 'Pending', discount: prevDiscount },
      new_value: {
        discount_approval_status: 'Rejected',
        discount: 0,
        final_price: sale.final_price,
        reason: sale.discount_rejection_reason,
      },
    });
    saveDb(db);
    return maskSaleForRole(sale, db, actor.role);
  },

  async cancelSale(actor, saleId, reason, refundMethod = 'cash') {
    await simulateLatency(240, 400);
    assertPermission(permissions.canCancelSale(actor.role), 'Only Owner or Manager can cancel a sale.');
    if (!reason.trim()) throw new ServiceError('Cancellation reason is required.', 400);
    const db = getDb();
    const sale = db.sales.find((s) => s.id === saleId);
    if (!sale) throw new ServiceError('Sale not found.', 404);
    if (sale.status === 'Completed') {
      throw new ServiceError('Completed sales cannot be cancelled; use the Returns module instead.', 400);
    }
    if (sale.status === 'Cancelled') {
      throw new ServiceError('Sale is already cancelled.', 400);
    }

    const netPaid = calcSaleNetPayments(sale.id, db.payments);
    if (netPaid > 0) {
      createPaymentRecord(db, actor, {
        sale_id: sale.id,
        amount: netPaid,
        method: refundMethod,
        reference_no: refundMethod === 'cash' ? undefined : `CNCL-${sale.sale_no}`,
        note: `Cancellation refund for ${sale.sale_no}: ${reason.trim()}`,
        is_refund: true,
      });
    }

    const prevStatus = sale.status;
    sale.status = 'Cancelled';
    sale.cancel_reason = reason.trim();
    sale.cancelled_by = actor.id;

    const bike = db.motorcycles.find((b) => b.id === sale.motorcycle_id);
    if (bike && bike.status === 'Reserved') {
      bike.status = 'In Stock';
      recordBikeEvent(db, actor, bike.id, 'Reserved', 'In Stock', `Reservation ${sale.sale_no} cancelled`);
      appendAudit(db, actor, {
        action: 'BIKE_STATUS_CHANGE',
        table: 'motorcycles',
        record_id: bike.id,
        old_value: { status: 'Reserved' },
        new_value: { status: 'In Stock', reason: reason.trim() },
      });
    }

    appendAudit(db, actor, {
      action: 'CANCEL_SALE',
      table: 'sales',
      record_id: sale.id,
      old_value: { status: prevStatus },
      new_value: { status: 'Cancelled', reason: sale.cancel_reason, refunded: netPaid },
    });
    saveDb(db);
    return maskSaleForRole(sale, db, actor.role);
  },
};

export const mockPaymentService: PaymentService = {
  async list(actor, filters) {
    await simulateLatency(200, 360);
    assertPermission(
      permissions.canRecordPayment(actor.role),
      'You do not have permission to view payments.',
    );
    const db = getDb();
    let list = db.payments.slice();

    if (actor.role === 'sales') {
      const ownSaleIds = new Set(
        db.sales.filter((s) => s.sold_by === actor.id).map((s) => s.id),
      );
      list = list.filter((p) => ownSaleIds.has(p.sale_id));
    }
    if (filters?.saleId) {
      list = list.filter((p) => p.sale_id === filters.saleId);
    }
    if (filters?.method) {
      list = list.filter((p) => p.method === filters.method);
    }
    if (filters?.startDate || filters?.endDate) {
      list = list.filter((p) =>
        isDateInPeriod(p.paid_at, { startDate: filters.startDate, endDate: filters.endDate }),
      );
    }

    let enriched = list
      .sort((a, b) => new Date(b.paid_at).getTime() - new Date(a.paid_at).getTime())
      .map((p) => enrichPayment(p, db));

    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      enriched = enriched.filter(
        (p) =>
          p.receipt_no.toLowerCase().includes(q) ||
          p.sale_no.toLowerCase().includes(q) ||
          p.customer_name.toLowerCase().includes(q) ||
          p.bike_vin.toLowerCase().includes(q) ||
          (p.reference_no?.toLowerCase().includes(q) ?? false),
      );
    }
    return enriched;
  },

  async listPaged(actor, params) {
    const items = await this.list(actor, params);
    const dir = params?.sortDir === 'asc' ? 1 : -1;
    const sortBy = params?.sortBy ?? 'paid_at';
    const sorted = items.slice().sort((a, b) => {
      if (sortBy === 'receipt_no') return a.receipt_no.localeCompare(b.receipt_no) * dir;
      if (sortBy === 'sale_no') return a.sale_no.localeCompare(b.sale_no) * dir;
      if (sortBy === 'customer_name') return a.customer_name.localeCompare(b.customer_name) * dir;
      if (sortBy === 'amount') return (a.amount - b.amount) * dir;
      if (sortBy === 'method') return a.method.localeCompare(b.method) * dir;
      return (new Date(a.paid_at).getTime() - new Date(b.paid_at).getTime()) * dir;
    });
    const page = Math.max(0, params?.page ?? 0);
    const pageSize = Math.max(1, params?.pageSize ?? 15);
    const start = page * pageSize;
    return {
      items: sorted.slice(start, start + pageSize),
      totalCount: sorted.length,
      page,
      pageSize,
    };
  },

  async getSummary(actor, period) {
    await simulateLatency(120, 200);
    assertPermission(
      permissions.canRecordPayment(actor.role),
      'You do not have permission to view payment summary.',
    );
    const db = getDb();
    const payments = period?.startDate || period?.endDate
      ? db.payments.filter((p) => isDateInPeriod(p.paid_at, period))
      : db.payments;
    return {
      cash_collected: calcCashCollected(payments),
      outstanding_balances: db.sales
        .filter((s) => s.status !== 'Cancelled')
        .reduce((sum, s) => sum + calcCustomerOwes(s, db.payments, db.returns), 0),
      overdue_installments: countOverdueInstallments(db.sales, db.payments),
    };
  },

  async recordPayment(actor, input) {
    await simulateLatency(240, 400);
    assertPermission(permissions.canRecordPayment(actor.role));
    const db = getDb();
    const sale = db.sales.find((s) => s.id === input.sale_id);
    if (!sale) throw new ServiceError('Sale not found.', 404);
    if (actor.role === 'sales' && sale.sold_by !== actor.id) {
      throw new ServiceError('Sales staff can only record payments on their own sales.', 403);
    }

    requirePaymentReference(input.method, input.reference_no);
    assertCanCreatePaymentOnSale(db, sale, input.amount);

    const payment = createPaymentRecord(db, actor, {
      sale_id: sale.id,
      amount: input.amount,
      method: input.method,
      reference_no: input.reference_no,
      paid_at: input.paid_at,
      note: input.note,
    });

    const { warrantyCreated } = syncSaleCompletion(db, actor, sale);
    saveDb(db);

    return {
      payment: enrichPayment(payment, db),
      sale: maskSaleForRole(sale, db, actor.role),
      warranty_created: warrantyCreated ? enrichWarranty(warrantyCreated, db) : undefined,
    };
  },
};
