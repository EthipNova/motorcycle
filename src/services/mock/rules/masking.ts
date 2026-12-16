import { permissions } from '@/config/permissions';
import type {
  AuditLog,
  Model,
  ModelStorekeeperDTO,
  Motorcycle,
  MotorcycleDTO,
  MotorcycleBaseEnriched,
  PublicMotorcycleDTO,
  ReturnDTO,
  ReturnFullDTO,
  ReturnRecord,
  ReturnStorekeeperDTO,
  SafeUser,
  SaleDTO,
  SaleEnrichedBase,
  UserRole,
} from '@/types';
import {
  calcCustomerOwes,
  calcSaleNetPayments,
  computeInstallmentStatus,
  isSaleReturned,
} from '@/lib/finance';
import type { MockDatabase } from '../seed';

export function appendAudit(
  db: MockDatabase,
  actor: SafeUser,
  params: {
    action: string;
    table: string;
    record_id: string;
    old_value: Record<string, unknown> | null;
    new_value: Record<string, unknown> | null;
  },
): void {
  const entry: AuditLog = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    user_id: actor.id,
    user_name: actor.name,
    user_role: actor.role,
    action: params.action,
    table: params.table,
    record_id: params.record_id,
    old_value: params.old_value,
    new_value: params.new_value,
    timestamp: new Date().toISOString(),
  };
  db.audit_logs.unshift(entry);
}

export function toPublicMotorcycleDTO(
  bike: Motorcycle,
  model: Model,
): PublicMotorcycleDTO {
  return {
    id: bike.id,
    model_id: bike.model_id,
    brand: model.brand,
    model_name: model.name,
    engine_cc: model.engine_cc,
    body_type: model.body_type,
    warranty_months: model.warranty_months,
    color: bike.color,
    year: bike.year,
    list_price: bike.list_price,
    status: bike.status as 'In Stock' | 'Reserved',
    photos: bike.photos,
    created_at: bike.created_at,
  };
}

export function maskModelForRole(
  model: Model,
  role: UserRole,
): Model | ModelStorekeeperDTO {
  if (!permissions.canViewPrices(role)) {
    const { default_price: _omitted, ...rest } = model;
    return rest;
  }
  return { ...model };
}

export function maskMotorcycleForRole(
  bike: Motorcycle,
  db: MockDatabase,
  role: UserRole,
): MotorcycleDTO {
  const model = db.models.find((m) => m.id === bike.model_id);
  const supplier = bike.supplier_id
    ? db.suppliers.find((s) => s.id === bike.supplier_id)
    : undefined;
  const po = bike.po_id ? db.purchase_orders.find((p) => p.id === bike.po_id) : undefined;
  const openSale = db.sales.find(
    (s) =>
      s.motorcycle_id === bike.id &&
      (s.status === 'Reserved' || s.status === 'Active'),
  );
  const completedSale = db.sales.find(
    (s) =>
      s.motorcycle_id === bike.id &&
      s.status === 'Completed' &&
      !isSaleReturned(s.id, db.returns),
  );

  const visibleAttachments =
    role === 'sales'
      ? bike.attachments.filter((a) => a.category !== 'invoice' && a.category !== 'customs')
      : [...bike.attachments];

  const base: MotorcycleBaseEnriched = {
    id: bike.id,
    vin: bike.vin,
    engine_no: bike.engine_no,
    model_id: bike.model_id,
    brand: model?.brand ?? 'Unknown',
    model_name: model?.name ?? 'Unknown Model',
    engine_cc: model?.engine_cc ?? 0,
    body_type: model?.body_type ?? 'commuter',
    color: bike.color,
    year: bike.year,
    supplier_id: role === 'sales' || role === 'storekeeper' ? undefined : bike.supplier_id,
    supplier_name: role === 'sales' || role === 'storekeeper' ? undefined : supplier?.name,
    po_id: role === 'sales' ? undefined : bike.po_id,
    po_number: role === 'sales' ? undefined : po?.po_number,
    status: bike.status,
    location: bike.location,
    show_on_website: bike.show_on_website,
    arrived_on: bike.arrived_on,
    condition_note: bike.condition_note,
    photos: [...bike.photos],
    attachments: visibleAttachments,
    created_at: bike.created_at,
    open_sale_id: openSale?.id,
    open_sale_customer_id: openSale?.customer_id,
    completed_sale_id: completedSale?.id,
  };

  if (!permissions.canViewPrices(role)) {
    // Storekeeper: strictly NO cost AND NO list_price
    return base;
  }

  if (!permissions.canViewCost(role)) {
    // Sales, Cashier, or Manager (when !managerCanSeeProfit): NO cost
    return {
      ...base,
      list_price: bike.list_price,
    };
  }

  return {
    ...base,
    cost: bike.cost,
    list_price: bike.list_price,
  };
}

export function maskSaleForRole(
  sale: MockDatabase['sales'][number],
  db: MockDatabase,
  role: UserRole,
): SaleDTO {
  const customer = db.customers.find((c) => c.id === sale.customer_id);
  const bike = db.motorcycles.find((b) => b.id === sale.motorcycle_id);
  const model = bike ? db.models.find((m) => m.id === bike.model_id) : undefined;
  const seller = db.users.find((u) => u.id === sale.sold_by);
  const approver = sale.discount_approved_by
    ? db.users.find((u) => u.id === sale.discount_approved_by)
    : undefined;
  const warranty = db.warranties.find((w) => w.sale_id === sale.id);
  const linkedReturn = db.returns.find((r) => r.sale_id === sale.id);

  const paidAmount = calcSaleNetPayments(sale.id, db.payments);
  const balanceDue = calcCustomerOwes(sale, db.payments, db.returns);
  const scheduleStatus = computeInstallmentStatus(sale, db.payments);
  const hasOverdue = scheduleStatus.some((row) => row.state === 'Overdue');
  const hasApprovedReturn = isSaleReturned(sale.id, db.returns);

  const base: SaleEnrichedBase = {
    id: sale.id,
    sale_no: sale.sale_no,
    customer_id: sale.customer_id,
    customer_name: customer?.full_name ?? 'Unknown Customer',
    customer_phone: customer?.phone ?? '',
    motorcycle_id: sale.motorcycle_id,
    bike_vin: bike?.vin ?? '',
    bike_label: model ? `${model.brand} ${model.name}` : 'Motorcycle',
    bike_color: bike?.color ?? '',
    bike_year: bike?.year ?? 2026,
    bike_status: bike?.status ?? 'In Stock',
    sold_by: sale.sold_by,
    sold_by_name: seller?.name ?? 'Unknown',
    list_price: sale.list_price,
    discount: sale.discount,
    requested_discount: sale.requested_discount,
    discount_reason: sale.discount_reason,
    discount_approval_status: sale.discount_approval_status,
    discount_approved_by: sale.discount_approved_by,
    discount_approved_by_name: approver?.name,
    discount_rejection_reason: sale.discount_rejection_reason,
    final_price: sale.final_price,
    plan_type: sale.plan_type,
    installment_plan: sale.installment_plan,
    status: sale.status,
    cancel_reason: sale.cancel_reason,
    cancelled_by: sale.cancelled_by,
    exchange_return_id: sale.exchange_return_id,
    created_at: sale.created_at,
    completed_at: sale.completed_at,
    paid_amount: paidAmount,
    balance_due: balanceDue,
    has_overdue_installment: hasOverdue,
    installment_schedule_status: scheduleStatus,
    warranty_id: warranty?.id,
    return_id: linkedReturn?.id,
    has_approved_return: hasApprovedReturn,
  };

  if (!permissions.canViewCost(role)) {
    return base;
  }

  return {
    ...base,
    bike_cost_at_sale: sale.bike_cost_at_sale,
    gross_profit: sale.final_price - sale.bike_cost_at_sale,
  };
}

export function maskReturnForRole(
  ret: ReturnRecord,
  db: MockDatabase,
  role: UserRole,
): ReturnDTO {
  const bike = db.motorcycles.find((b) => b.id === ret.motorcycle_id);
  const model = bike ? db.models.find((m) => m.id === bike.model_id) : undefined;
  const bikeLabel = model ? `${model.brand} ${model.name}` : 'Motorcycle';

  if (role === 'storekeeper') {
    // Storekeeper sees ONLY bike, VIN, condition (no refund amounts or customer financials)
    const dto: ReturnStorekeeperDTO = {
      id: ret.id,
      return_no: ret.return_no,
      motorcycle_id: ret.motorcycle_id,
      bike_vin: bike?.vin ?? '',
      bike_label: bikeLabel,
      bike_color: bike?.color ?? '',
      condition: ret.condition,
      reason: ret.reason,
      status: ret.status,
      inspection_outcome: ret.inspection_outcome,
      inspection_note: ret.inspection_note,
      inspected_at: ret.inspected_at,
      created_at: ret.created_at,
    };
    return dto;
  }

  const sale = db.sales.find((s) => s.id === ret.sale_id);
  const customer = db.customers.find((c) => c.id === ret.customer_id);
  const requester = db.users.find((u) => u.id === ret.requested_by);
  const approver = ret.approved_by
    ? db.users.find((u) => u.id === ret.approved_by)
    : undefined;
  const inspector = ret.inspected_by
    ? db.users.find((u) => u.id === ret.inspected_by)
    : undefined;
  const exchangeSale = ret.exchange_sale_id
    ? db.sales.find((s) => s.id === ret.exchange_sale_id)
    : undefined;

  const full: ReturnFullDTO = {
    ...ret,
    sale_no: sale?.sale_no ?? '',
    bike_vin: bike?.vin ?? '',
    bike_label: bikeLabel,
    customer_name: customer?.full_name ?? '',
    customer_phone: customer?.phone ?? '',
    requested_by_name: requester?.name ?? '',
    approved_by_name: approver?.name,
    inspected_by_name: inspector?.name,
    exchange_sale_no: exchangeSale?.sale_no,
  };
  return full;
}
