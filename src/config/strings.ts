import { appConfig } from '@/config/app';

/**
 * Centralized user-facing strings (D13) so Amharic localization can be plugged in later
 * without touching UI components.
 */
export const strings = {
  brand: {
    name: appConfig.brand.shortName,
    fullName: appConfig.brand.name,
    portalTitle: 'Staff Portal',
    publicTagline: 'Engineered for the road ahead.',
  },
  publicNav: {
    home: 'Home',
    motorcycles: 'Available Motorcycles',
    warrantyCheck: 'Warranty Check',
    contact: 'Contact',
    staffPortal: 'Staff Portal',
  },
  auth: {
    loginTitle: `Sign in to ${appConfig.brand.name} Portal`,
    loginSubtitle: 'Enter your individual staff credentials to access your workspace.',
    emailOrUsername: 'Email',
    password: 'Password',
    signIn: 'Sign In',
    signingIn: 'Signing in...',
    backToWebsite: 'Back to website',
    demoPanelTitle: 'DEMO — Role Email Quick-Fill',
    demoPanelHint: 'Click any role below to fill its email (enter your password to sign in), or reset mock demo data.',
    otpTitle: 'Two-Factor Verification',
    otpSubtitle: 'Enter the 6-digit verification code sent to your device.',
    verifyOtp: 'Verify & Continue',
    forbiddenTitle: 'Access Restricted (403)',
    forbiddenBody: 'Your role does not have permission to view this page.',
    notFoundTitle: 'Page Not Found (404)',
    notFoundBody: 'The page or record you requested could not be found.',
    resetDemoData: 'Reset Demo Data',
  },
  formulas: {
    revenue: 'Revenue = Final price of bikes sold in the period (completed sales, dated by the day of the final payment). A sale that is later returned is cancelled and stops counting as revenue in every period.',
    cashCollected: 'Cash collected = Payments received minus refunds in the period. Refunds appear in cash collected on the refund date.',
    grossProfit: 'Gross profit = Final price minus the bike cost snapshotted at sale (completed sales, dated by the day of the final payment). A returned sale stops counting in every period.',
    netProfit: 'Net profit = Gross profit minus non-voided expenses in the period.',
    customerOwes: 'Receivables = Unpaid balance of open sales (including sales awaiting discount approval or first payment).',
    weOweSupplier: 'Payables = Non-cancelled purchase order totals minus supplier payments.',
    inventoryValue: 'Inventory value = Cost of bikes In Stock, Reserved, or In Transit.',
    bikesSold: 'Bikes sold = Count of completed, non-returned sales dated by the day of the final payment.',
    expenses: 'Expenses = Sum of non-voided dealership expenses in the period.',
  },
  common: {
    noHardDeletesNotice: 'Records are never permanently deleted. Use Cancel, Void, or Deactivate with a reason.',
    loading: 'Loading data...',
    retry: 'Retry',
    save: 'Save',
    cancel: 'Cancel',
    confirm: 'Confirm',
    reasonRequired: 'A reason is required for audit compliance.',
    exportPdf: 'Export PDF',
    exportExcel: 'Export Excel',
  },
} as const;
