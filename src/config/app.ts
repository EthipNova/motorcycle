export const appConfig = {
  dealershipName: 'ORNIX',
  dealershipFullName: 'ORNIX Motors',
  dealershipTagline: 'Precision Motorcycles & Transparent Ownership',
  dealershipAddress: 'Bole Medhanialem, Cameroon St, Addis Ababa, Ethiopia',
  dealershipPhone: '+251 11 555 0190',
  dealershipMobile: '+251 911 234 567',
  dealershipEmail: 'hello@ornix.et',
  mapsUrl: 'https://maps.google.com/?q=Bole+Medhanialem+Addis+Ababa',
  openingHours: [
    { days: 'Monday – Friday', hours: '8:30 AM – 6:30 PM' },
    { days: 'Saturday', hours: '9:00 AM – 5:00 PM' },
    { days: 'Sunday', hours: 'Closed' },
  ],
  currency: 'ETB',
  currencyMinorFactor: 100,
  locale: 'en-ET',
  phonePrefix: '+251',
  // [DECISION D1] Manager cost/profit visibility flag (default false)
  managerCanSeeProfit: false,
  // Public Warranty Check route toggle (default true)
  enableWarrantyCheck: true,
  // Optional OTP step for Owner/Manager login (default false)
  enableOwnerManagerOtp: false,
  demoOtpCode: '123456',
  // Shows DEMO role quick-fill panel and "Reset Demo Data" controls (default true)
  enableDemoTools: true,
  // Per-module backend switch ('supabase' | 'mock') so modules can roll back individually
  dataSources: {
    inventory: 'supabase' as 'supabase' | 'mock',
    models: 'supabase' as 'supabase' | 'mock',
    leads: 'supabase' as 'supabase' | 'mock',
    customers: 'supabase' as 'supabase' | 'mock',
    sales: 'supabase' as 'supabase' | 'mock',
    returns: 'supabase' as 'supabase' | 'mock',
    purchasing: 'supabase' as 'supabase' | 'mock',
  },
} as const;

export function isReturnsSupabaseEnabled(): boolean {
  return appConfig.dataSources.returns === 'supabase' && appConfig.dataSources.sales === 'supabase';
}

export function isPurchasingSupabaseEnabled(): boolean {
  return appConfig.dataSources.purchasing === 'supabase';
}

export type AppConfig = typeof appConfig;
