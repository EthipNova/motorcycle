import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Info,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { appConfig, isReturnsSupabaseEnabled } from '@/config/app';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { usePortalNavigationGuard } from '@/hooks/usePortalNavigationGuard';
import { generateInstallmentSchedule } from '@/lib/finance';
import { formatDate, formatMoney, isValidEthiopianPhone, majorToMinor, minorToMajor } from '@/lib/format';
import {
  createMockCustomerForSales,
  listMockCustomersForSales,
  listMockMotorcyclesForSales,
  services,
} from '@/services';
import { ServiceError } from '@/services/mock/store';
import type {
  BikeBodyType,
  InstallmentInterval,
  MotorcycleStatus,
  PaymentEnrichedDTO,
  PaymentMethod,
  SaleDTO,
  SalePlanType,
  WarrantyEnrichedDTO,
} from '@/types';
import { invalidateReturnsAndWarrantyQueries } from '@/features/returns/hooks';
import { invalidateSalesAndRelatedQueries, useEligibleSalesBikes } from './hooks';
import { BikeIllustration } from '@/components/common/BikeIllustration';
import { LeaveConfirmDialog } from '@/components/common/LeaveConfirmDialog';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface WizardCustomerOption {
  id: string;
  full_name: string;
  phone: string;
  national_id_number: string;
  balance_owed: number;
}

interface WizardBikeOption {
  id: string;
  vin: string;
  brand: string;
  model_name: string;
  color: string;
  year: number;
  list_price: number;
  status: MotorcycleStatus;
  is_available: boolean;
  open_sale_id?: string;
  reserved_for_customer_id?: string;
  photo?: string;
  body_type?: BikeBodyType;
}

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
  const location = useLocation();
  const navigate = useNavigate();
  const navGuard = usePortalNavigationGuard();
  const [searchParams] = useSearchParams();
  const isSupabaseSales = appConfig.dataSources.sales === 'supabase';

  const backTarget = actor.role === 'sales' ? '/portal/my-sales' : '/portal/sales';
  const backLabel = actor.role === 'sales' ? 'Back to My Sales' : 'Back to Sales';
  const [localConfirmLeaveOpen, setLocalConfirmLeaveOpen] = useState(false);

  const locationState =
    (location.state as { exchangeForReturnId?: string; customerId?: string } | null) ?? null;
  const initialCustomerId = searchParams.get('customerId') || locationState?.customerId || '';
  const initialBikeId = searchParams.get('bikeId') ?? '';
  const exchangeReturnId =
    searchParams.get('exchangeForReturnId') || locationState?.exchangeForReturnId || '';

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
  const [quickCustFieldErrors, setQuickCustFieldErrors] = useState<Record<string, string>>({});
  const [quickCustFormError, setQuickCustFormError] = useState<string | null>(null);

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

  const [submitFieldErrors, setSubmitFieldErrors] = useState<Record<string, string>>({});
  const [submitFormError, setSubmitFormError] = useState<string | null>(null);

  const [completedResult, setCompletedResult] = useState<{
    sale: SaleDTO;
    initial_receipt?: PaymentEnrichedDTO;
    warranty?: WarrantyEnrichedDTO;
    exchangeLinked?: boolean;
    exchangeLinkError?: string;
  } | null>(null);

  const mockCustomersQuery = useQuery({
    queryKey: ['mock-customers', actor.id, ''],
    queryFn: () => listMockCustomersForSales(actor),
    enabled: !isSupabaseSales,
  });

  const supabaseCustomersQuery = useQuery({
    queryKey: ['sales-wizard-customers', actor.id, actor.role, customerSearch],
    queryFn: () =>
      services.customers.listPaged(actor, {
        search: customerSearch.trim() || undefined,
        sortBy: 'full_name',
        sortDir: 'asc',
        page: 0,
        pageSize: 50,
      }),
    enabled: isSupabaseSales,
  });

  const prefilledSupabaseCustomerQuery = useQuery({
    queryKey: ['customer', initialCustomerId, actor.id, actor.role, 'wizard-prefill'],
    queryFn: () => services.customers.getById(actor, initialCustomerId),
    enabled: isSupabaseSales && Boolean(initialCustomerId),
  });

  const customers: WizardCustomerOption[] = useMemo(() => {
    if (!isSupabaseSales) {
      return (mockCustomersQuery.data ?? []).map((c) => ({
        id: c.id,
        full_name: c.full_name,
        phone: c.phone,
        national_id_number: c.national_id_number,
        balance_owed: c.balance_owed,
      }));
    }
    const items = supabaseCustomersQuery.data?.items ?? [];
    const list: WizardCustomerOption[] = items.map((c) => ({
      id: c.id,
      full_name: c.full_name,
      phone: c.phone,
      national_id_number: c.national_id_number,
      balance_owed: c.balance_owed,
    }));
    const prefilled = prefilledSupabaseCustomerQuery.data?.customer;
    if (prefilled && !list.some((item) => item.id === prefilled.id)) {
      list.unshift({
        id: prefilled.id,
        full_name: prefilled.full_name,
        phone: prefilled.phone,
        national_id_number: prefilled.national_id_number,
        balance_owed: prefilled.balance_owed,
      });
    }
    return list;
  }, [isSupabaseSales, mockCustomersQuery.data, supabaseCustomersQuery.data, prefilledSupabaseCustomerQuery.data]);

  const customersLoading = isSupabaseSales
    ? supabaseCustomersQuery.isLoading
    : mockCustomersQuery.isLoading;
  const customersError = isSupabaseSales ? supabaseCustomersQuery.error : mockCustomersQuery.error;
  const refetchCustomers = isSupabaseSales
    ? supabaseCustomersQuery.refetch
    : mockCustomersQuery.refetch;

  const mockBikesQuery = useQuery({
    queryKey: ['mock-motorcycles', actor.id, actor.role, 'for-sale'],
    queryFn: () => listMockMotorcyclesForSales(actor),
    enabled: !isSupabaseSales,
  });

  const supabaseBikesQuery = useEligibleSalesBikes(isSupabaseSales);

  const bikes: WizardBikeOption[] = useMemo(() => {
    if (!isSupabaseSales) {
      return (mockBikesQuery.data ?? []).map((b) => ({
        id: b.id,
        vin: b.vin,
        brand: b.brand,
        model_name: b.model_name,
        color: b.color,
        year: b.year,
        list_price: 'list_price' in b && b.list_price ? b.list_price : 0,
        status: b.status,
        is_available: b.status === 'In Stock' && !b.open_sale_id,
        open_sale_id: b.open_sale_id,
        reserved_for_customer_id: b.open_sale_customer_id,
        photo: b.photos[0],
        body_type: b.body_type,
      }));
    }
    return (supabaseBikesQuery.data ?? []).map((b) => ({
      id: b.id,
      vin: b.vin,
      brand: b.brand,
      model_name: b.model_name,
      color: b.color,
      year: b.year,
      list_price: b.list_price,
      status: b.status,
      is_available: b.is_available,
      open_sale_id: b.open_sale_id,
      reserved_for_customer_id: b.reserved_for_customer_id,
    }));
  }, [isSupabaseSales, mockBikesQuery.data, supabaseBikesQuery.data]);

  const bikesLoading = isSupabaseSales ? supabaseBikesQuery.isLoading : mockBikesQuery.isLoading;
  const bikesError = isSupabaseSales ? supabaseBikesQuery.error : mockBikesQuery.error;
  const refetchBikes = isSupabaseSales ? supabaseBikesQuery.refetch : mockBikesQuery.refetch;

  const createCustMut = useMutation({
    mutationFn: () => {
      if (isSupabaseSales) {
        return services.customers.create(actor, {
          full_name: quickCust.full_name.trim(),
          phone: quickCust.phone.trim(),
          email: quickCust.email.trim() || undefined,
          address: quickCust.address.trim(),
          national_id_number: quickCust.national_id_number.trim(),
        });
      }
      return createMockCustomerForSales(actor, {
        full_name: quickCust.full_name,
        phone: quickCust.phone,
        email: quickCust.email || undefined,
        address: quickCust.address,
        national_id_number: quickCust.national_id_number,
      });
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['mock-customers'] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['customer'] });
      qc.invalidateQueries({ queryKey: ['sales-wizard-customers'] });
      setQuickCustFieldErrors({});
      setQuickCustFormError(null);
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
    onError: (e) => {
      if (e instanceof ServiceError && e.field) {
        setQuickCustFieldErrors({ [e.field]: e.message });
        setQuickCustFormError(null);
      } else {
        setQuickCustFieldErrors({});
        setQuickCustFormError(e instanceof Error ? e.message : 'Failed to create customer.');
      }
      toast.error(e instanceof Error ? e.message : 'Failed to create customer.');
    },
  });

  const createSaleMut = useMutation({
    mutationFn: async (
      payload: Parameters<typeof services.sales.create>[1],
    ): Promise<{
      sale: SaleDTO;
      initial_receipt?: PaymentEnrichedDTO;
      warranty?: WarrantyEnrichedDTO;
      exchangeLinked?: boolean;
      exchangeLinkError?: string;
    }> => {
      const created = await services.sales.create(actor, payload);
      if (payload.exchange_return_id && isReturnsSupabaseEnabled()) {
        try {
          await services.returns.linkExchangeSale(
            actor,
            payload.exchange_return_id,
            created.sale.id,
          );
          return { ...created, exchangeLinked: true };
        } catch (err) {
          return {
            ...created,
            exchangeLinked: false,
            exchangeLinkError:
              err instanceof Error ? err.message : 'Unable to link exchange return automatically.',
          };
        }
      }
      return {
        ...created,
        exchangeLinked: Boolean(created.sale.exchange_return_id),
      };
    },
    onSuccess: (res) => {
      setSubmitFieldErrors({});
      setSubmitFormError(null);
      invalidateSalesAndRelatedQueries(qc, res.sale.id);
      if (exchangeReturnId) {
        invalidateReturnsAndWarrantyQueries(qc, {
          returnId: exchangeReturnId,
          saleId: res.sale.id,
        });
      }
      qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
      qc.invalidateQueries({ queryKey: ['returns'] });
      setCompletedResult(res);
      setStep(5);
      if (res.exchangeLinkError) {
        toast.warning(`Sale ${res.sale.sale_no} saved, but linking to return failed.`);
      } else if (res.sale.discount_approval_status === 'Pending') {
        toast.info('Sale saved — awaiting discount approval.');
      } else {
        toast.success(`Sale ${res.sale.sale_no} created!`);
      }
    },
    onError: (e) => {
      if (e instanceof ServiceError && e.field) {
        setSubmitFieldErrors({ [e.field]: e.message });
        setSubmitFormError(null);
      } else {
        setSubmitFieldErrors({});
        setSubmitFormError(e instanceof Error ? e.message : 'Unable to complete sale.');
      }
      toast.error(e instanceof Error ? e.message : 'Unable to complete sale.');
    },
  });

  const retryLinkExchangeMut = useMutation({
    mutationFn: () =>
      services.returns.linkExchangeSale(actor, exchangeReturnId, completedResult!.sale.id),
    onSuccess: () => {
      if (completedResult) {
        setCompletedResult({
          ...completedResult,
          exchangeLinked: true,
          exchangeLinkError: undefined,
        });
      }
      invalidateReturnsAndWarrantyQueries(qc, {
        returnId: exchangeReturnId,
        saleId: completedResult?.sale.id,
      });
      toast.success('Exchange replacement sale linked to return.');
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to link exchange return.';
      if (completedResult) {
        setCompletedResult({ ...completedResult, exchangeLinkError: msg });
      }
      toast.error(msg);
    },
  });

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);

  const customerReservedBikes = useMemo(() => {
    if (!selectedCustomerId) return [];
    return bikes.filter(
      (b) => b.reserved_for_customer_id === selectedCustomerId && Boolean(b.open_sale_id),
    );
  }, [bikes, selectedCustomerId]);

  const selectableBikes = useMemo(() => {
    return bikes.filter((b) => {
      if (!b.is_available) return false;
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
  }, [bikes, bikeSearch]);

  const selectedBike = bikes.find((b) => b.id === selectedBikeId && b.is_available);
  const prefilledUnavailableBike =
    !selectedBike && selectedBikeId
      ? bikes.find((b) => b.id === selectedBikeId && !b.is_available)
      : undefined;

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
    if (isSupabaseSales) return customers;
    if (!customerSearch.trim()) return customers;
    const q = customerSearch.trim().toLowerCase();
    return customers.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.national_id_number.toLowerCase().includes(q),
    );
  }, [isSupabaseSales, customers, customerSearch]);

  const paymentAmountMinor =
    planType === 'full' ? finalPriceMinor : depositMinor;

  const hasEnteredData =
    !completedResult &&
    (step > 0 ||
      selectedCustomerId !== initialCustomerId ||
      selectedBikeId !== initialBikeId ||
      showQuickCreate ||
      quickCust.full_name.trim().length > 0 ||
      quickCust.phone !== '+251' ||
      quickCust.email.trim().length > 0 ||
      quickCust.national_id_number.trim().length > 0 ||
      Number(discountMajor) > 0 ||
      discountReason.trim().length > 0 ||
      planType !== 'full' ||
      payRef.trim().length > 0 ||
      payNote.trim().length > 0);

  useEffect(() => {
    navGuard?.setHasUnsavedChanges(hasEnteredData);
    return () => {
      navGuard?.setHasUnsavedChanges(false);
    };
  }, [navGuard, hasEnteredData]);

  useEffect(() => {
    if (!hasEnteredData) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasEnteredData]);

  const handleLeaveWizard = () => {
    if (navGuard) {
      navGuard.requestGuardedNavigate(backTarget);
      return;
    }
    if (hasEnteredData) {
      setLocalConfirmLeaveOpen(true);
      return;
    }
    navigate(backTarget);
  };

  const handleSubmitSale = () => {
    if (!selectedCustomerId || !selectedBikeId || createSaleMut.isPending) return;
    setSubmitFieldErrors({});
    setSubmitFormError(null);

    if (discountRequiresApproval) {
      createSaleMut.mutate({
        customer_id: selectedCustomerId,
        motorcycle_id: selectedBikeId,
        discount: discountMinor,
        discount_reason: discountReason.trim(),
        exchange_return_id: exchangeReturnId || undefined,
      });
      return;
    }

    if (paymentAmountMinor > 0 && (payMethod === 'bank' || payMethod === 'mobile') && !payRef.trim()) {
      const msg = `Reference number is required for ${payMethod} payments.`;
      setSubmitFieldErrors({ reference_no: msg });
      toast.error(msg);
      return;
    }

    createSaleMut.mutate({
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
        paymentAmountMinor <= 0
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
    if (step === 1) return Boolean(selectedBike && selectedBike.is_available);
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
          <Button
            type="button"
            variant="outline"
            onClick={handleLeaveWizard}
            className="min-h-[44px] sm:min-h-[40px]"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </Button>
        }
      />

      <WizardStepper
        steps={WIZARD_STEPS}
        currentStepIndex={step}
        onStepClick={
          step < 5
            ? (idx) => {
                if (idx < step) setStep(idx);
              }
            : undefined
        }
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
                      {quickCustFormError && (
                        <div
                          role="alert"
                          className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
                        >
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{quickCustFormError}</span>
                        </div>
                      )}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor="qc-name">Full Name *</Label>
                          <Input
                            id="qc-name"
                            value={quickCust.full_name}
                            aria-invalid={Boolean(quickCustFieldErrors.full_name)}
                            onChange={(e) => {
                              setQuickCust((p) => ({ ...p, full_name: e.target.value }));
                              setQuickCustFieldErrors((prev) => ({ ...prev, full_name: '' }));
                            }}
                          />
                          {quickCustFieldErrors.full_name && (
                            <p role="alert" className="text-xs text-danger">
                              {quickCustFieldErrors.full_name}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="qc-phone">Phone (+251) *</Label>
                          <Input
                            id="qc-phone"
                            value={quickCust.phone}
                            aria-invalid={Boolean(quickCustFieldErrors.phone)}
                            onChange={(e) => {
                              setQuickCust((p) => ({ ...p, phone: e.target.value }));
                              setQuickCustFieldErrors((prev) => ({ ...prev, phone: '' }));
                            }}
                          />
                          {quickCustFieldErrors.phone && (
                            <p role="alert" className="text-xs text-danger">
                              {quickCustFieldErrors.phone}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="qc-nid">National ID No. *</Label>
                          <Input
                            id="qc-nid"
                            value={quickCust.national_id_number}
                            aria-invalid={Boolean(quickCustFieldErrors.national_id_number)}
                            onChange={(e) => {
                              setQuickCust((p) => ({
                                ...p,
                                national_id_number: e.target.value,
                              }));
                              setQuickCustFieldErrors((prev) => ({ ...prev, national_id_number: '' }));
                            }}
                          />
                          {quickCustFieldErrors.national_id_number && (
                            <p role="alert" className="text-xs text-danger">
                              {quickCustFieldErrors.national_id_number}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="qc-addr">Address *</Label>
                          <Input
                            id="qc-addr"
                            value={quickCust.address}
                            aria-invalid={Boolean(quickCustFieldErrors.address)}
                            onChange={(e) => {
                              setQuickCust((p) => ({ ...p, address: e.target.value }));
                              setQuickCustFieldErrors((prev) => ({ ...prev, address: '' }));
                            }}
                          />
                          {quickCustFieldErrors.address && (
                            <p role="alert" className="text-xs text-danger">
                              {quickCustFieldErrors.address}
                            </p>
                          )}
                        </div>
                      </div>
                      <Button
                        type="button"
                        onClick={() => {
                          setQuickCustFieldErrors({});
                          setQuickCustFormError(null);
                          if (!quickCust.full_name.trim() || !isValidEthiopianPhone(quickCust.phone)) {
                            setQuickCustFieldErrors({
                              ...(!quickCust.full_name.trim() ? { full_name: 'Full name is required.' } : {}),
                              ...(!isValidEthiopianPhone(quickCust.phone)
                                ? { phone: 'Enter a valid +251 phone number.' }
                                : {}),
                            });
                            return;
                          }
                          if (!quickCust.national_id_number.trim()) {
                            setQuickCustFieldErrors({
                              national_id_number: 'National ID number is required.',
                            });
                            return;
                          }
                          createCustMut.mutate();
                        }}
                        disabled={createCustMut.isPending}
                      >
                        {createCustMut.isPending ? 'Creating...' : 'Save & Select Customer'}
                      </Button>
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
                      {customersError ? (
                        <div className="rounded-input border border-danger/30 bg-danger-tint p-4 text-sm text-danger space-y-2">
                          <p>
                            {customersError instanceof Error
                              ? customersError.message
                              : 'Unable to load customers.'}
                          </p>
                          <Button type="button" size="sm" variant="outline" onClick={() => refetchCustomers()}>
                            <RefreshCw className="h-3.5 w-3.5" />
                            Retry
                          </Button>
                        </div>
                      ) : customersLoading ? (
                        <div className="space-y-2">
                          <Skeleton className="h-14 w-full" />
                          <Skeleton className="h-14 w-full" />
                        </div>
                      ) : filteredCustomers.length === 0 ? (
                        <p className="py-8 text-center text-sm text-muted-foreground">
                          No matching customers found. Try adjusting your search or create one above.
                        </p>
                      ) : (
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
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Step 2: Bike by VIN */}
              {step === 1 && (
                <div className="space-y-4">
                  <h2 className="font-heading text-lg font-bold">2. Select Motorcycle (by VIN)</h2>

                  {customerReservedBikes.length > 0 && (
                    <div className="rounded-input border border-info/30 bg-info-tint/60 p-4 space-y-2.5 text-sm">
                      <div className="flex items-start gap-2">
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
                        <div>
                          <p className="font-semibold text-foreground">
                            Existing reserved motorcycle for {selectedCustomer?.full_name ?? 'this customer'}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Reserved bikes continue on their existing sale rather than starting a new one.
                          </p>
                        </div>
                      </div>
                      <div className="space-y-2">
                        {customerReservedBikes.map((rb) => (
                          <div
                            key={rb.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-border bg-background px-3 py-2 text-xs"
                          >
                            <div>
                              <p className="font-semibold">
                                {rb.brand} {rb.model_name} · {rb.color}
                              </p>
                              <p className="font-mono text-muted-foreground">{rb.vin}</p>
                            </div>
                            <Button asChild size="sm" variant="outline">
                              <Link to={`/portal/sales/${rb.open_sale_id}`}>Continue sale</Link>
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {prefilledUnavailableBike && (
                    <div className="rounded-input border border-warning/30 bg-warning-tint p-3 text-xs text-warning space-y-1">
                      <p className="font-semibold">
                        Prefilled bike ({prefilledUnavailableBike.vin}) is currently{' '}
                        {prefilledUnavailableBike.status} and cannot start a new sale.
                      </p>
                      {prefilledUnavailableBike.open_sale_id && (
                        <Button asChild size="sm" variant="outline">
                          <Link to={`/portal/sales/${prefilledUnavailableBike.open_sale_id}`}>
                            Continue sale
                          </Link>
                        </Button>
                      )}
                    </div>
                  )}

                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search available bikes by VIN, model, or color..."
                      value={bikeSearch}
                      onChange={(e) => setBikeSearch(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  {bikesError ? (
                    <div className="rounded-input border border-danger/30 bg-danger-tint p-4 text-sm text-danger space-y-2">
                      <p>
                        {bikesError instanceof Error
                          ? bikesError.message
                          : 'Unable to load eligible motorcycles.'}
                      </p>
                      <Button type="button" size="sm" variant="outline" onClick={() => refetchBikes()}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry
                      </Button>
                    </div>
                  ) : bikesLoading ? (
                    <div className="space-y-2">
                      <Skeleton className="h-16 w-full" />
                      <Skeleton className="h-16 w-full" />
                    </div>
                  ) : (
                    <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
                      {selectableBikes.length === 0 ? (
                        <p className="py-8 text-center text-sm text-muted-foreground">
                          No In Stock motorcycles match your search.
                        </p>
                      ) : (
                        selectableBikes.map((b) => (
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
                                  photo={b.photo}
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
                                <Money amount={b.list_price} />
                              </p>
                              <StatusBadge status={b.status} />
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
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
                        aria-invalid={Boolean(submitFieldErrors.discount)}
                        onChange={(e) => {
                          setDiscountMajor(e.target.value);
                          setSubmitFieldErrors((prev) => ({ ...prev, discount: '' }));
                          setSubmitFormError(null);
                        }}
                      />
                      {submitFieldErrors.discount && (
                        <p role="alert" className="text-xs text-danger">
                          {submitFieldErrors.discount}
                        </p>
                      )}
                    </div>
                  </div>

                  {discountMinor > 0 && (
                    <div className="space-y-2">
                      <Label htmlFor="discount-reason">Discount Reason (Required) *</Label>
                      <Textarea
                        id="discount-reason"
                        rows={2}
                        value={discountReason}
                        aria-invalid={Boolean(submitFieldErrors.discount_reason)}
                        onChange={(e) => {
                          setDiscountReason(e.target.value);
                          setSubmitFieldErrors((prev) => ({ ...prev, discount_reason: '' }));
                          setSubmitFormError(null);
                        }}
                        placeholder="Explain reason for discount..."
                      />
                      {submitFieldErrors.discount_reason && (
                        <p role="alert" className="text-xs text-danger">
                          {submitFieldErrors.discount_reason}
                        </p>
                      )}
                      {discountRequiresApproval ? (
                        <div className="flex items-start gap-2.5 rounded-input border border-warning/30 bg-warning-tint p-3 text-xs text-warning">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            As Sales Staff, applying a discount puts this sale in{' '}
                            <strong>Awaiting discount approval</strong>. Payment plan and payment
                            steps will be skipped until a Manager or Owner approves.
                          </span>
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
                        aria-invalid={Boolean(submitFieldErrors.amount)}
                        onChange={(e) => {
                          setDepositMajor(e.target.value);
                          setSubmitFieldErrors((prev) => ({ ...prev, amount: '' }));
                          setSubmitFormError(null);
                        }}
                      />
                      {submitFieldErrors.amount && (
                        <p role="alert" className="text-xs text-danger">
                          {submitFieldErrors.amount}
                        </p>
                      )}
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
                            aria-invalid={Boolean(submitFieldErrors.amount)}
                            onChange={(e) => {
                              setDepositMajor(e.target.value);
                              setSubmitFieldErrors((prev) => ({ ...prev, amount: '' }));
                            }}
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
                            aria-invalid={Boolean(submitFieldErrors.installment_count)}
                            onChange={(e) => {
                              setInstCount(e.target.value);
                              setSubmitFieldErrors((prev) => ({ ...prev, installment_count: '' }));
                            }}
                          />
                          {submitFieldErrors.installment_count && (
                            <p role="alert" className="text-xs text-danger">
                              {submitFieldErrors.installment_count}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="inst-interval">Interval</Label>
                          <Select
                            value={instInterval}
                            onValueChange={(v) => {
                              setInstInterval(v as InstallmentInterval);
                              setSubmitFieldErrors((prev) => ({ ...prev, interval: '' }));
                            }}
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
                          {submitFieldErrors.interval && (
                            <p role="alert" className="text-xs text-danger">
                              {submitFieldErrors.interval}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="inst-due">First Due Date</Label>
                          <Input
                            id="inst-due"
                            type="date"
                            value={firstDueDate}
                            aria-invalid={Boolean(submitFieldErrors.first_due_date)}
                            onChange={(e) => {
                              setFirstDueDate(e.target.value);
                              setSubmitFieldErrors((prev) => ({ ...prev, first_due_date: '' }));
                            }}
                          />
                          {submitFieldErrors.first_due_date && (
                            <p role="alert" className="text-xs text-danger">
                              {submitFieldErrors.first_due_date}
                            </p>
                          )}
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
                              aria-invalid={Boolean(submitFieldErrors.reference_no)}
                              onChange={(e) => {
                                setPayRef(e.target.value);
                                setSubmitFieldErrors((prev) => ({ ...prev, reference_no: '' }));
                                setSubmitFormError(null);
                              }}
                              placeholder="CBE-TX-... or TELE-..."
                              required
                            />
                            {submitFieldErrors.reference_no && (
                              <p role="alert" className="text-xs text-danger">
                                {submitFieldErrors.reference_no}
                              </p>
                            )}
                          </div>
                        )}
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label htmlFor="pay-note">Receipt Note (Optional)</Label>
                          <Input
                            id="pay-note"
                            value={payNote}
                            aria-invalid={Boolean(submitFieldErrors.note)}
                            onChange={(e) => {
                              setPayNote(e.target.value);
                              setSubmitFieldErrors((prev) => ({ ...prev, note: '' }));
                            }}
                            placeholder="Downpayment / full cash settlement..."
                          />
                          {submitFieldErrors.note && (
                            <p role="alert" className="text-xs text-danger">
                              {submitFieldErrors.note}
                            </p>
                          )}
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
                            ? 'Awaiting discount approval'
                            : completedResult.sale.status === 'Completed'
                              ? 'Sold — Sale Completed'
                              : completedResult.sale.status === 'Active'
                                ? 'Installment Plan Active — Motorcycle Reserved'
                                : 'Reserved — Deposit Recorded'}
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

                    {completedResult.sale.discount_approval_status === 'Pending' && (
                      <p className="text-xs text-muted-foreground">
                        Saved without a payment plan or initial payment. Once a Manager or Owner
                        approves the discount, record the first payment on the sale detail page.
                      </p>
                    )}

                    {(completedResult.warranty || completedResult.sale.warranty_id) && (
                      <div className="flex items-center gap-2 pt-1 text-sm font-medium text-success">
                        <ShieldCheck className="h-4 w-4" />
                        Warranty created automatically
                        {(completedResult.warranty?.end_date ||
                          completedResult.sale.warranty_end_date) &&
                          ` (valid until ${formatDate(
                            completedResult.warranty?.end_date ??
                              completedResult.sale.warranty_end_date!,
                          )})`}
                      </div>
                    )}

                    {exchangeReturnId && completedResult.exchangeLinkError && (
                      <div className="rounded-input border border-warning/40 bg-warning-tint p-3 text-xs space-y-2">
                        <p className="font-semibold text-warning">
                          Exchange sale created, but linking to the return failed:
                        </p>
                        <p className="text-foreground">{completedResult.exchangeLinkError}</p>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={retryLinkExchangeMut.isPending}
                          onClick={() => retryLinkExchangeMut.mutate()}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          {retryLinkExchangeMut.isPending ? 'Linking...' : 'Link to return'}
                        </Button>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-2">
                      <Button asChild size="sm">
                        <Link
                          to={`/portal/sales/${completedResult.sale.id}`}
                          state={
                            exchangeReturnId && completedResult.exchangeLinkError
                              ? {
                                  exchangeLinkReturnId: exchangeReturnId,
                                  exchangeLinkError: completedResult.exchangeLinkError,
                                }
                              : undefined
                          }
                        >
                          View Sale Detail
                        </Link>
                      </Button>
                      {(completedResult.warranty || completedResult.sale.warranty_id) &&
                        permissions.canManageWarranty(actor.role) &&
                        (isSupabaseSales && !isReturnsSupabaseEnabled() ? (
                          <TooltipProvider>
                            <Tooltip delayDuration={120}>
                              <TooltipTrigger asChild>
                                <span tabIndex={0} className="inline-flex cursor-not-allowed">
                                  <Button size="sm" variant="outline" disabled>
                                    Open Warranty
                                  </Button>
                                </span>
                              </TooltipTrigger>
                              <TooltipContent>
                                Warranty is not connected to the database yet
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        ) : (
                          <Button asChild size="sm" variant="outline">
                            <Link
                              to={`/portal/warranty/${
                                completedResult.warranty?.id ?? completedResult.sale.warranty_id
                              }`}
                            >
                              Open Warranty
                            </Link>
                          </Button>
                        ))}
                    </div>
                  </div>

                  {completedResult.initial_receipt && (
                    <ReceiptView
                      payment={completedResult.initial_receipt}
                      remainingBalance={
                        completedResult.initial_receipt.remaining_balance_after ??
                        completedResult.sale.balance_due
                      }
                    />
                  )}
                </div>
              )}

              {step < 5 && (submitFormError || Object.values(submitFieldErrors).some(Boolean)) && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {submitFormError ??
                      Object.values(submitFieldErrors).find((msg) => Boolean(msg))}
                  </span>
                </div>
              )}

              {/* Navigation Buttons */}
              {step < 5 && (
                <div className="flex items-center justify-between border-t border-border pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSubmitFieldErrors({});
                      setSubmitFormError(null);
                      setStep((s) => Math.max(0, s - 1));
                    }}
                    disabled={step === 0 || createSaleMut.isPending}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </Button>

                  {step === 2 && discountRequiresApproval ? (
                    <Button
                      type="button"
                      onClick={handleSubmitSale}
                      disabled={!canAdvanceFromStep() || createSaleMut.isPending}
                    >
                      {createSaleMut.isPending ? 'Submitting...' : 'Submit for Approval'}
                    </Button>
                  ) : step < 4 ? (
                    <Button
                      type="button"
                      disabled={!canAdvanceFromStep()}
                      onClick={() => setStep((s) => s + 1)}
                    >
                      Continue
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={handleSubmitSale}
                      disabled={createSaleMut.isPending}
                    >
                      {createSaleMut.isPending
                        ? 'Processing...'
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
                {discountRequiresApproval ? (
                  <p>
                    Approval: <strong className="text-warning">Awaiting discount approval</strong>
                  </p>
                ) : (
                  <p>
                    Plan: <strong className="capitalize text-foreground">{planType}</strong>
                  </p>
                )}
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
      {!navGuard && (
        <LeaveConfirmDialog
          open={localConfirmLeaveOpen}
          onOpenChange={setLocalConfirmLeaveOpen}
          onConfirmLeave={() => {
            setLocalConfirmLeaveOpen(false);
            navigate(backTarget);
          }}
        />
      )}
    </div>
  );
}
