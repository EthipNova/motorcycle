import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Plus,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { generateInstallmentSchedule } from '@/lib/finance';
import { formatDate, formatMoney, isValidEthiopianPhone, majorToMinor, minorToMajor } from '@/lib/format';
import { services } from '@/services';
import type {
  InstallmentInterval,
  MotorcycleDTO,
  PaymentEnrichedDTO,
  PaymentMethod,
  SaleDTO,
  SalePlanType,
  WarrantyEnrichedDTO,
} from '@/types';
import { BikeIllustration } from '@/components/common/BikeIllustration';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ReceiptView } from '@/components/data-display/ReceiptView';
import { WizardStepper } from '@/components/forms/WizardStepper';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';

const WIZARD_STEPS = [
  { id: 'customer', label: 'Customer' },
  { id: 'bike', label: 'Motorcycle' },
  { id: 'pricing', label: 'Price & Discount' },
  { id: 'plan', label: 'Plan' },
  { id: 'payment', label: 'Payment' },
  { id: 'result', label: 'Receipt' },
];

export default function NewSalePage() {
  const actor = usePortalUser();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();

  const initialCustomerId = searchParams.get('customerId') ?? '';
  const initialBikeId = searchParams.get('bikeId') ?? '';
  const exchangeReturnId = searchParams.get('exchangeForReturnId') ?? '';

  const [step, setStep] = useState(0);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomerId);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickCust, setQuickCust] = useState({
    full_name: '',
    phone: '+251',
    email: '',
    address: 'Addis Ababa',
    national_id_number: '',
  });

  const [bikeSearch, setBikeSearch] = useState('');
  const [selectedBikeId, setSelectedBikeId] = useState(initialBikeId);

  const [discountMajor, setDiscountMajor] = useState('0');
  const [discountReason, setDiscountReason] = useState('');

  const [planType, setPlanType] = useState<SalePlanType>('full');
  const [depositMajor, setDepositMajor] = useState('150000');
  const [instCount, setInstCount] = useState('3');
  const [instInterval, setInstInterval] = useState<InstallmentInterval>('monthly');
  const [firstDueDate, setFirstDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });

  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');

  const [completedResult, setCompletedResult] = useState<{
    sale: SaleDTO;
    initial_receipt?: PaymentEnrichedDTO;
    warranty?: WarrantyEnrichedDTO;
  } | null>(null);

  const { data: customers = [] } = useQuery({
    queryKey: ['customers', actor.id, ''],
    queryFn: () => services.customers.list(actor),
  });

  const { data: bikes = [] } = useQuery({
    queryKey: ['motorcycles', actor.id, actor.role, 'for-sale'],
    queryFn: () => services.motorcycles.list(actor),
  });

  const createCustMut = useMutation({
    mutationFn: () =>
      services.customers.create(actor, {
        full_name: quickCust.full_name,
        phone: quickCust.phone,
        email: quickCust.email || undefined,
        address: quickCust.address,
        national_id_number: quickCust.national_id_number,
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      setSelectedCustomerId(created.id);
      setShowQuickCreate(false);
      setQuickCust({
        full_name: '',
        phone: '+251',
        email: '',
        address: 'Addis Ababa',
        national_id_number: '',
      });
      toast.success(`Customer ${created.full_name} created & selected.`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to create customer.'),
  });

  const createSaleMut = useMutation({
    mutationFn: (payload: Parameters<typeof services.sales.create>[1]) =>
      services.sales.create(actor, payload),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['motorcycles'] });
      qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['warranties'] });
      qc.invalidateQueries({ queryKey: ['returns'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      setCompletedResult(res);
      setStep(5);
      if (res.sale.discount_approval_status === 'Pending') {
        toast.info('Sale saved — awaiting Manager/Owner discount approval.');
      } else {
        toast.success(`Sale ${res.sale.sale_no} created!`);
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Unable to complete sale.'),
  });

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);
  const selectableBikes = useMemo(() => {
    return bikes.filter((b) => {
      const eligibleStatus =
        b.status === 'In Stock' ||
        (b.status === 'Reserved' &&
          b.open_sale_customer_id === selectedCustomerId &&
          !b.open_sale_id);
      if (!eligibleStatus) return false;
      if (bikeSearch.trim()) {
        const q = bikeSearch.trim().toLowerCase();
        return (
          b.vin.toLowerCase().includes(q) ||
          b.model_name.toLowerCase().includes(q) ||
          b.brand.toLowerCase().includes(q) ||
          b.color.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [bikes, selectedCustomerId, bikeSearch]);

  const selectedBike = bikes.find((b) => b.id === selectedBikeId) as
    | (MotorcycleDTO & { list_price: number })
    | undefined;

  const listPriceMinor = selectedBike?.list_price ?? 0;
  const discountMinor = Math.max(0, majorToMinor(Number(discountMajor) || 0));
  const finalPriceMinor = Math.max(0, listPriceMinor - discountMinor);

  const canDirectDiscount = permissions.canApplyDirectDiscount(actor.role);
  const discountRequiresApproval = discountMinor > 0 && !canDirectDiscount;

  // Adjust default deposit only when bike selection or final price changes
  useEffect(() => {
    if (finalPriceMinor > 0) {
      setDepositMajor((prev) => {
        const curMinor = majorToMinor(Number(prev) || 0);
        if (curMinor >= finalPriceMinor || curMinor === 0) {
          return String(Math.round(minorToMajor(finalPriceMinor) * 0.4));
        }
        return prev;
      });
    }
  }, [finalPriceMinor, selectedBikeId]);

  const depositMinor = majorToMinor(Number(depositMajor) || 0);
  const installmentSchedulePreview = useMemo(() => {
    if (planType !== 'installments') return [];
    const financed = Math.max(0, finalPriceMinor - depositMinor);
    return generateInstallmentSchedule({
      amountToFinance: financed,
      installmentCount: Number(instCount) || 2,
      interval: instInterval,
      firstDueDate,
    });
  }, [planType, finalPriceMinor, depositMinor, instCount, instInterval, firstDueDate]);

  const filteredCustomers = useMemo(() => {
    if (!customerSearch.trim()) return customers;
    const q = customerSearch.trim().toLowerCase();
    return customers.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.national_id_number.toLowerCase().includes(q),
    );
  }, [customers, customerSearch]);

  const paymentAmountMinor =
    planType === 'full' ? finalPriceMinor : depositMinor;

  const handleSubmitSale = async () => {
    if (!selectedCustomerId || !selectedBikeId) return;

    if (!discountRequiresApproval && paymentAmountMinor > 0) {
      if ((payMethod === 'bank' || payMethod === 'mobile') && !payRef.trim()) {
        toast.error(`Reference number is required for ${payMethod} payments.`);
        return;
      }
    }

    await createSaleMut.mutateAsync({
      customer_id: selectedCustomerId,
      motorcycle_id: selectedBikeId,
      discount: discountMinor,
      discount_reason: discountMinor > 0 ? discountReason.trim() : undefined,
      plan_type: planType,
      installment_config:
        planType === 'installments'
          ? {
              installment_count: Number(instCount),
              interval: instInterval,
              first_due_date: firstDueDate,
              downpayment: depositMinor,
            }
          : undefined,
      initial_payment:
        discountRequiresApproval || paymentAmountMinor <= 0
          ? undefined
          : {
              amount: paymentAmountMinor,
              method: payMethod,
              reference_no: payRef.trim() || undefined,
              note: payNote.trim() || undefined,
            },
      exchange_return_id: exchangeReturnId || undefined,
    });
  };

  const canAdvanceFromStep = (): boolean => {
    if (step === 0) return Boolean(selectedCustomerId);
    if (step === 1) return Boolean(selectedBikeId);
    if (step === 2) {
      if (discountMinor > listPriceMinor) return false;
      if (discountMinor > 0 && discountReason.trim().length < 3) return false;
      return true;
    }
    if (step === 3) {
      if (planType === 'deposit' && (depositMinor <= 0 || depositMinor >= finalPriceMinor)) {
        return false;
      }
      if (planType === 'installments') {
        if (depositMinor < 0 || depositMinor >= finalPriceMinor) return false;
        if (!instCount || Number(instCount) < 2) return false;
      }
      return true;
    }
    return true;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="New Sale Wizard"
        description={
          exchangeReturnId
            ? 'Creating a linked replacement sale for an approved Return.'
            : 'Complete customer selection, bike assignment, pricing, payment plan, and receipt.'
        }
        badge={exchangeReturnId ? <Badge variant="ember">Exchange Mode</Badge> : undefined}
        actions={
          <Button asChild variant="outline">
            <Link to={actor.role === 'sales' ? '/portal/my-sales' : '/portal/sales'}>
              <ArrowLeft className="h-4 w-4" />
              Back to Sales
            </Link>
          </Button>
        }
      />

      <WizardStepper
        steps={WIZARD_STEPS}
        currentStepIndex={step}
        onStepClick={step < 5 ? (idx) => setStep(idx) : undefined}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Wizard Column */}
        <div className="lg:col-span-8">
          <Card>
            <CardContent className="pt-6 space-y-5">
              {/* Step 1: Customer */}
              {step === 0 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-heading text-lg font-bold">1. Select Customer</h2>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowQuickCreate((v) => !v)}
                    >
                      <Plus className="h-4 w-4" />
                      {showQuickCreate ? 'Select Existing' : 'Quick Create Customer'}
                    </Button>
                  </div>

                  {showQuickCreate ? (
                    <div className="space-y-3 rounded-input border border-border bg-slate-50 p-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor="qc-name">Full Name *</Label>
                          <Input
                            id="qc-name"
                            value={quickCust.full_name}
                            onChange={(e) =>
                              setQuickCust((p) => ({ ...p, full_name: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="qc-phone">Phone (+251) *</Label>
                          <Input
                            id="qc-phone"
                            value={quickCust.phone}
                            onChange={(e) =>
                              setQuickCust((p) => ({ ...p, phone: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="qc-nid">National ID No. *</Label>
                          <Input
                            id="qc-nid"
                            value={quickCust.national_id_number}
                            onChange={(e) =>
                              setQuickCust((p) => ({
                                ...p,
                                national_id_number: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="qc-addr">Address *</Label>
                          <Input
                            id="qc-addr"
                            value={quickCust.address}
                            onChange={(e) =>
                              setQuickCust((p) => ({ ...p, address: e.target.value }))
                            }
                          />
                        </div>
                      </div>
                      <Button
                        type="button"
                        onClick={() => {
                          if (!quickCust.full_name.trim() || !isValidEthiopianPhone(quickCust.phone)) {
                            toast.error('Enter valid full name and +251 phone.');
                            return;
                          }
                          if (!quickCust.national_id_number.trim()) {
                            toast.error('National ID number is required.');
                            return;
                          }
                          createCustMut.mutate();
                        }}
                        disabled={createCustMut.isPending}
                      >
                        {createCustMut.isPending ? 'Creating...' : 'Save & Select Customer'}
                      </Button>
                    </div>
                  ) : paymentAmountMinor <= 0 ? (
                    <div className="rounded-card border border-border bg-slate-50 p-5 space-y-1.5">
                      <p className="font-semibold text-sm text-foreground">
                        No Upfront Downpayment (ETB 0)
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Installment payments begin on {formatDate(firstDueDate)}. Click Complete
                        Sale to reserve the motorcycle and activate the installment schedule.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Search customer by name, phone, or National ID..."
                          value={customerSearch}
                          onChange={(e) => setCustomerSearch(e.target.value)}
                          className="pl-9"
                        />
                      </div>
                      <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                        {filteredCustomers.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            aria-pressed={selectedCustomerId === c.id}
                            onClick={() => setSelectedCustomerId(c.id)}
                            className={`flex w-full items-center justify-between rounded-input border p-3 text-left transition ${
                              selectedCustomerId === c.id
                                ? 'border-ember bg-ember-tint/50'
                                : 'border-border hover:bg-muted/50'
                            }`}
                          >
                            <div>
                              <p className="font-semibold text-sm">{c.full_name}</p>
                              <p className="text-xs text-muted-foreground">
                                {c.phone} · ID: {c.national_id_number}
                              </p>
                            </div>
                            {c.balance_owed > 0 && (
                              <span className="text-xs font-medium text-warning">
                                Owes <Money amount={c.balance_owed} />
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Step 2: Bike by VIN */}
              {step === 1 && (
                <div className="space-y-4">
                  <h2 className="font-heading text-lg font-bold">2. Select Motorcycle (by VIN)</h2>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search available bikes by VIN, model, or color..."
                      value={bikeSearch}
                      onChange={(e) => setBikeSearch(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
                    {selectableBikes.length === 0 ? (
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        No In Stock motorcycles match your search.
                      </p>
                    ) : paymentAmountMinor <= 0 ? (
                    <div className="rounded-card border border-border bg-slate-50 p-5 space-y-1.5">
                      <p className="font-semibold text-sm text-foreground">
                        No Upfront Downpayment (ETB 0)
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Installment payments begin on {formatDate(firstDueDate)}. Click Complete
                        Sale to reserve the motorcycle and activate the installment schedule.
                      </p>
                    </div>
                  ) : (
                      selectableBikes.map((b) => {
                        const listP = 'list_price' in b && b.list_price ? b.list_price : 0;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            aria-pressed={selectedBikeId === b.id}
                            onClick={() => setSelectedBikeId(b.id)}
                            className={`flex w-full items-center justify-between gap-3 rounded-input border p-3 text-left transition ${
                              selectedBikeId === b.id
                                ? 'border-ember bg-ember-tint/50'
                                : 'border-border hover:bg-muted/50'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="h-12 w-18 shrink-0 overflow-hidden rounded border border-border">
                                <BikeIllustration
                                  photo={b.photos[0]}
                                  bodyType={b.body_type}
                                  color={b.color}
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-sm truncate">
                                  {b.brand} {b.model_name}
                                </p>
                                <p className="font-mono text-xs text-muted-foreground">
                                  {b.vin} · {b.color} · {b.year}
                                </p>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="font-semibold text-sm">
                                <Money amount={listP} />
                              </p>
                              <StatusBadge status={b.status} />
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Step 3: Pricing & Discount */}
              {step === 2 && (
                <div className="space-y-4">
                  <h2 className="font-heading text-lg font-bold">3. Price & Discount</h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>List Price (Read-Only)</Label>
                      <Input
                        value={formatMoney(listPriceMinor)}
                        readOnly
                        disabled
                        className="font-semibold tabular-nums"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sale-discount">Discount Amount (ETB)</Label>
                      <Input
                        id="sale-discount"
                        type="number"
                        min={0}
                        max={minorToMajor(listPriceMinor)}
                        step="500"
                        value={discountMajor}
                        onChange={(e) => setDiscountMajor(e.target.value)}
                      />
                    </div>
                  </div>

                  {discountMinor > 0 && (
                    <div className="space-y-2">
                      <Label htmlFor="discount-reason">Discount Reason (Required) *</Label>
                      <Textarea
                        id="discount-reason"
                        rows={2}
                        value={discountReason}
                        onChange={(e) => setDiscountReason(e.target.value)}
                        placeholder="Explain reason for discount..."
                      />
                      {discountRequiresApproval ? (
                        <div className="flex items-start gap-2.5 rounded-input border border-warning/30 bg-warning-tint p-3 text-xs text-warning">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            As Sales Staff, applying a discount puts this sale in{' '}
                            <strong>Pending Approval</strong>. Payments will remain blocked until a
                            Manager or Owner approves.
                          </span>
                        </div>
                      ) : paymentAmountMinor <= 0 ? (
                    <div className="rounded-card border border-border bg-slate-50 p-5 space-y-1.5">
                      <p className="font-semibold text-sm text-foreground">
                        No Upfront Downpayment (ETB 0)
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Installment payments begin on {formatDate(firstDueDate)}. Click Complete
                        Sale to reserve the motorcycle and activate the installment schedule.
                      </p>
                    </div>
                  ) : (
                        <div className="flex items-start gap-2.5 rounded-input border border-success/30 bg-success-tint p-3 text-xs text-success">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            Applied directly and recorded as approved by {actor.name}.
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="rounded-input bg-slate-50 p-4 flex items-center justify-between">
                    <span className="font-medium text-sm">Final Sale Price</span>
                    <span className="font-heading text-xl font-bold">
                      <Money amount={finalPriceMinor} />
                    </span>
                  </div>
                </div>
              )}

              {/* Step 4: Payment Plan */}
              {step === 3 && (
                <div className="space-y-4">
                  <h2 className="font-heading text-lg font-bold">4. Choose Payment Plan</h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {(
                      [
                        { id: 'full', title: 'Full Payment', desc: '100% upfront · Bike Sold immediately' },
                        { id: 'deposit', title: 'Deposit + Balance', desc: 'Partial deposit · Bike Reserved' },
                        { id: 'installments', title: 'Installments', desc: 'Scheduled payments · Bike Reserved' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={planType === opt.id}
                        onClick={() => setPlanType(opt.id)}
                        className={`rounded-card border p-4 text-left transition ${
                          planType === opt.id
                            ? 'border-ember bg-ember-tint/50 shadow-sm'
                            : 'border-border hover:bg-muted/40'
                        }`}
                      >
                        <p className="font-heading text-sm font-bold">{opt.title}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{opt.desc}</p>
                      </button>
                    ))}
                  </div>

                  {planType === 'deposit' && (
                    <div className="space-y-1.5 max-w-xs">
                      <Label htmlFor="deposit-amt">Deposit Amount (ETB) *</Label>
                      <Input
                        id="deposit-amt"
                        type="number"
                        min={1}
                        max={minorToMajor(finalPriceMinor) - 1}
                        value={depositMajor}
                        onChange={(e) => setDepositMajor(e.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">
                        Remaining balance:{' '}
                        <Money amount={Math.max(0, finalPriceMinor - depositMinor)} />
                      </p>
                    </div>
                  )}

                  {planType === 'installments' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                        <div className="space-y-1">
                          <Label htmlFor="inst-down">Downpayment (ETB)</Label>
                          <Input
                            id="inst-down"
                            type="number"
                            min={0}
                            max={minorToMajor(finalPriceMinor) - 1}
                            value={depositMajor}
                            onChange={(e) => setDepositMajor(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="inst-count">Installments</Label>
                          <Input
                            id="inst-count"
                            type="number"
                            min={2}
                            max={24}
                            value={instCount}
                            onChange={(e) => setInstCount(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="inst-interval">Interval</Label>
                          <Select
                            value={instInterval}
                            onValueChange={(v) => setInstInterval(v as InstallmentInterval)}
                          >
                            <SelectTrigger id="inst-interval">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="weekly">Weekly</SelectItem>
                              <SelectItem value="biweekly">Biweekly</SelectItem>
                              <SelectItem value="monthly">Monthly</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="inst-due">First Due Date</Label>
                          <Input
                            id="inst-due"
                            type="date"
                            value={firstDueDate}
                            onChange={(e) => setFirstDueDate(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="rounded-input border border-border overflow-hidden">
                        <div className="bg-slate-50 px-3 py-2 text-xs font-semibold uppercase text-muted-foreground">
                          Installment Schedule Preview
                        </div>
                        <div className="max-h-48 overflow-y-auto divide-y divide-border text-sm">
                          {installmentSchedulePreview.map((row) => (
                            <div
                              key={row.number}
                              className="flex items-center justify-between px-3 py-2"
                            >
                              <span>Installment #{row.number}</span>
                              <span className="text-muted-foreground">
                                Due {formatDate(row.due_date)}
                              </span>
                              <Money amount={row.amount} className="font-semibold" />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Step 5: Initial Payment */}
              {step === 4 && (
                <div className="space-y-4">
                  <h2 className="font-heading text-lg font-bold">5. Payment Recording</h2>

                  {discountRequiresApproval ? (
                    <div className="rounded-card border border-warning/40 bg-warning-tint p-5 space-y-2">
                      <div className="flex items-center gap-2 font-semibold text-warning">
                        <AlertTriangle className="h-5 w-5" />
                        Payment Blocked Pending Discount Approval
                      </div>
                      <p className="text-sm text-foreground">
                        Because a discount of <Money amount={discountMinor} /> was requested by Sales
                        Staff, the sale will be saved as <strong>Reserved (Pending Approval)</strong>.
                        Once a Manager or Owner approves in Approvals, payments can be recorded.
                      </p>
                    </div>
                  ) : paymentAmountMinor <= 0 ? (
                    <div className="rounded-card border border-border bg-slate-50 p-5 space-y-1.5">
                      <p className="font-semibold text-sm text-foreground">
                        No Upfront Downpayment (ETB 0)
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Installment payments begin on {formatDate(firstDueDate)}. Click Complete
                        Sale to reserve the motorcycle and activate the installment schedule.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="step5-amt">Payment Amount Now</Label>
                          <Input
                            id="step5-amt"
                            value={formatMoney(paymentAmountMinor)}
                            readOnly
                            disabled
                            className="font-semibold"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="step5-method">Method *</Label>
                          <Select
                            value={payMethod}
                            onValueChange={(v) => setPayMethod(v as PaymentMethod)}
                          >
                            <SelectTrigger id="step5-method">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="cash">Cash</SelectItem>
                              <SelectItem value="bank">Bank Transfer</SelectItem>
                              <SelectItem value="mobile">Mobile Money (Telebirr / CBE Birr)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        {(payMethod === 'bank' || payMethod === 'mobile') && (
                          <div className="space-y-1.5 sm:col-span-2">
                            <Label htmlFor="pay-ref">Transaction Reference No. *</Label>
                            <Input
                              id="pay-ref"
                              value={payRef}
                              onChange={(e) => setPayRef(e.target.value)}
                              placeholder="CBE-TX-... or TELE-..."
                              required
                            />
                          </div>
                        )}
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label htmlFor="pay-note">Receipt Note (Optional)</Label>
                          <Input
                            id="pay-note"
                            value={payNote}
                            onChange={(e) => setPayNote(e.target.value)}
                            placeholder="Downpayment / full cash settlement..."
                          />
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Received by: <strong className="text-foreground">{actor.name}</strong> (recorded automatically)
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Step 6: Outcome & Receipt */}
              {step === 5 && completedResult && (
                <div className="space-y-5">
                  <div className="rounded-card border border-success/30 bg-success-tint/40 p-5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-success" />
                        <h2 className="font-heading text-lg font-bold">
                          {completedResult.sale.discount_approval_status === 'Pending'
                            ? 'Sale Saved — Discount Pending Approval'
                            : completedResult.sale.status === 'Completed'
                              ? 'Sale Completed — Motorcycle Sold & Warranty Activated'
                              : 'Sale Saved — Motorcycle Reserved'}
                        </h2>
                      </div>
                      <StatusBadge status={completedResult.sale.status} pulseOnce />
                    </div>

                    <p className="text-sm text-muted-foreground">
                      Sale Reference:{' '}
                      <span className="font-mono font-semibold text-foreground">
                        {completedResult.sale.sale_no}
                      </span>
                    </p>

                    {completedResult.warranty && (
                      <div className="flex items-center gap-2 pt-1 text-sm font-medium text-success">
                        <ShieldCheck className="h-4 w-4" />
                        Warranty automatically activated until{' '}
                        {formatDate(completedResult.warranty.end_date)}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-2">
                      <Button asChild size="sm">
                        <Link to={`/portal/sales/${completedResult.sale.id}`}>
                          View Sale Detail
                        </Link>
                      </Button>
                      {completedResult.warranty && permissions.canManageWarranty(actor.role) && (
                        <Button asChild size="sm" variant="outline">
                          <Link to={`/portal/warranty/${completedResult.warranty.id}`}>
                            Open Warranty
                          </Link>
                        </Button>
                      )}
                    </div>
                  </div>

                  {completedResult.initial_receipt && (
                    <ReceiptView
                      payment={completedResult.initial_receipt}
                      remainingBalance={completedResult.sale.balance_due}
                    />
                  )}
                </div>
              )}

              {/* Navigation Buttons */}
              {step < 5 && (
                <div className="flex items-center justify-between border-t border-border pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep((s) => Math.max(0, s - 1))}
                    disabled={step === 0}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </Button>

                  {step < 4 ? (
                    <Button
                      type="button"
                      disabled={!canAdvanceFromStep()}
                      onClick={() => setStep((s) => s + 1)}
                    >
                      Continue
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  ) : paymentAmountMinor <= 0 ? (
                    <div className="rounded-card border border-border bg-slate-50 p-5 space-y-1.5">
                      <p className="font-semibold text-sm text-foreground">
                        No Upfront Downpayment (ETB 0)
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Installment payments begin on {formatDate(firstDueDate)}. Click Complete
                        Sale to reserve the motorcycle and activate the installment schedule.
                      </p>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      onClick={handleSubmitSale}
                      disabled={createSaleMut.isPending}
                    >
                      {createSaleMut.isPending
                        ? 'Processing...'
                        : discountRequiresApproval
                          ? 'Submit for Approval'
                          : 'Complete Sale & Generate Receipt'}
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Persistent Summary Panel */}
        <div className="lg:col-span-4">
          <Card className="sticky top-24">
            <CardHeader>
              <CardTitle>Sale Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase text-muted-foreground">Customer</p>
                <p className="font-medium mt-0.5">
                  {selectedCustomer ? selectedCustomer.full_name : 'Not selected yet'}
                </p>
                {selectedCustomer && (
                  <p className="text-xs text-muted-foreground">{selectedCustomer.phone}</p>
                )}
              </div>

              <Separator />

              <div>
                <p className="text-xs font-semibold uppercase text-muted-foreground">Motorcycle</p>
                {selectedBike ? (
                  <div className="mt-1 space-y-0.5">
                    <p className="font-medium">
                      {selectedBike.brand} {selectedBike.model_name}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">{selectedBike.vin}</p>
                    <p className="text-xs text-muted-foreground">
                      {selectedBike.color} · {selectedBike.year}
                    </p>
                  </div>
                ) : (
                  <p className="mt-0.5 text-muted-foreground">Not selected yet</p>
                )}
              </div>

              <Separator />

              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">List Price</span>
                  <Money amount={listPriceMinor} />
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Discount</span>
                  <Money amount={-discountMinor} className={discountMinor > 0 ? 'text-danger' : ''} />
                </div>
                <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                  <span>Final Price</span>
                  <Money amount={finalPriceMinor} />
                </div>
              </div>

              <Separator />

              <div className="space-y-1 text-xs text-muted-foreground">
                <p>
                  Plan: <strong className="capitalize text-foreground">{planType}</strong>
                </p>
                {planType !== 'full' && !discountRequiresApproval && (
                  <p>
                    Paying Now: <Money amount={paymentAmountMinor} className="font-semibold text-foreground" />
                  </p>
                )}
                <p>
                  Sales Rep: <strong className="text-foreground">{actor.name}</strong>
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
