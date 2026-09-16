export type EnvironmentClass = 'dev' | 'qa' | 'prod';
export type PaymentsMode = 'disabled' | 'test' | 'live';
export type ShippingMode = 'simulator' | 'staging' | 'live';
export type EmailMode = 'paused' | 'sandbox' | 'live';
export type AuthMode = 'test' | 'live';

export type ProviderRuntimeState = {
  envClass: EnvironmentClass;
  payments: { mode: PaymentsMode; enabled: boolean };
  shipping: { mode: ShippingMode; enabled: boolean };
  email: { mode: EmailMode; enabled: boolean };
  auth: { mode: AuthMode; enabled: boolean };
  breakGlassReason: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
};

export type ProviderRuntimePatch = {
  payments?: Partial<ProviderRuntimeState['payments']>;
  shipping?: Partial<ProviderRuntimeState['shipping']>;
  email?: Partial<ProviderRuntimeState['email']>;
  auth?: Partial<ProviderRuntimeState['auth']>;
  reason?: string;
};
