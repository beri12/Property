import type {
  AddMemberInput,
  ApiErrorBody,
  ApiResponse,
  AuthTokens,
  CheckoutInput,
  CountryDto,
  CreateInquiryInput,
  CreateOrganizationInput,
  CreatePropertyInput,
  CursorPage,
  InquiryDto,
  LoginInput,
  MemberDto,
  OrganizationDto,
  PropertyDetailDto,
  PropertySearchInput,
  PropertySummaryDto,
  RegisterInput,
  SubscriptionDto,
  SubscriptionPlanDto,
  UpdateProfileInput,
  UpdatePropertyInput,
  UsageDto,
  UserDto,
} from '@estatex/shared';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Persist tokens wherever is appropriate for the platform (SecureStore, httpOnly cookie proxy…). */
export interface TokenStore {
  get(): Promise<AuthTokens | null>;
  set(tokens: AuthTokens | null): Promise<void>;
}

export interface ApiClientOptions {
  baseUrl: string;
  tokenStore: TokenStore;
  /** Called when refresh fails and the session is gone. */
  onSessionExpired?: () => void;
  fetchImpl?: typeof fetch;
}

type Query = Record<string, string | number | boolean | string[] | undefined | null>;

function toQueryString(query?: Query): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) value.forEach((v) => params.append(key, v));
    else params.append(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export class EstateXApi {
  private refreshing: Promise<AuthTokens | null> | null = null;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: ApiClientOptions) {
    this.fetchImpl = opts.fetchImpl ?? fetch.bind(globalThis);
  }

  /* ----------------------------- core ----------------------------- */

  async request<T>(
    method: string,
    path: string,
    init: { body?: unknown; query?: Query; auth?: boolean; orgId?: string } = {},
    retried = false,
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (init.orgId) headers['X-Organization-Id'] = init.orgId;
    const tokens = init.auth === false ? null : await this.opts.tokenStore.get();
    if (tokens) headers.Authorization = `Bearer ${tokens.accessToken}`;

    const res = await this.fetchImpl(`${this.opts.baseUrl}${path}${toQueryString(init.query)}`, {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });

    if (res.status === 401 && tokens && !retried && init.auth !== false) {
      const fresh = await this.refresh();
      if (fresh) return this.request<T>(method, path, init, true);
      this.opts.onSessionExpired?.();
    }

    if (res.status === 204) return undefined as T;
    const json = (await res.json().catch(() => null)) as ApiResponse<T> | ApiErrorBody | null;
    if (!res.ok) {
      const err = (json as ApiErrorBody | null)?.error;
      throw new ApiError(res.status, err?.code ?? 'UNKNOWN', err?.message ?? res.statusText, err?.details);
    }
    return (json as ApiResponse<T>).data;
  }

  /** Single-flight refresh so parallel 401s trigger only one rotation. */
  private refresh(): Promise<AuthTokens | null> {
    if (!this.refreshing) {
      this.refreshing = (async () => {
        const current = await this.opts.tokenStore.get();
        if (!current) return null;
        try {
          const next = await this.request<AuthTokens>(
            'POST',
            '/auth/refresh',
            { body: { refreshToken: current.refreshToken }, auth: false },
            true,
          );
          await this.opts.tokenStore.set(next);
          return next;
        } catch {
          await this.opts.tokenStore.set(null);
          return null;
        }
      })().finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  /* ----------------------------- auth ----------------------------- */

  readonly auth = {
    register: async (input: RegisterInput) => {
      const r = await this.request<{ user: UserDto; tokens: AuthTokens }>('POST', '/auth/register', { body: input, auth: false });
      await this.opts.tokenStore.set(r.tokens);
      return r;
    },
    login: async (input: LoginInput) => {
      const r = await this.request<{ user: UserDto; tokens: AuthTokens }>('POST', '/auth/login', { body: input, auth: false });
      await this.opts.tokenStore.set(r.tokens);
      return r;
    },
    logout: async () => {
      const t = await this.opts.tokenStore.get();
      if (t) await this.request<void>('POST', '/auth/logout', { body: { refreshToken: t.refreshToken } }).catch(() => undefined);
      await this.opts.tokenStore.set(null);
    },
    requestPasswordReset: (email: string) =>
      this.request<{ ok: true }>('POST', '/auth/password/forgot', { body: { email }, auth: false }),
    resetPassword: (token: string, password: string) =>
      this.request<{ ok: true }>('POST', '/auth/password/reset', { body: { token, password }, auth: false }),
    verifyEmail: (token: string) => this.request<{ ok: true }>('POST', '/auth/email/verify', { body: { token }, auth: false }),
    requestOtp: (phone: string) => this.request<{ ok: true }>('POST', '/auth/otp/request', { body: { phone } }),
    verifyOtp: (phone: string, code: string) => this.request<{ ok: true }>('POST', '/auth/otp/verify', { body: { phone, code } }),
  };

  /* ----------------------------- users ---------------------------- */

  readonly me = {
    get: () => this.request<UserDto>('GET', '/me'),
    update: (input: UpdateProfileInput) => this.request<UserDto>('PATCH', '/me', { body: input }),
    favorites: (query?: { cursor?: string; limit?: number }) =>
      this.request<CursorPage<PropertySummaryDto>>('GET', '/me/favorites', { query }),
    inquiries: (query?: { cursor?: string; limit?: number }) =>
      this.request<CursorPage<InquiryDto>>('GET', '/me/inquiries', { query }),
  };

  /* -------------------------- marketplace ------------------------- */

  readonly properties = {
    search: (query: PropertySearchInput) =>
      this.request<CursorPage<PropertySummaryDto>>('GET', '/properties', { query: query as Query }),
    featured: (query?: { countryCode?: string; limit?: number }) =>
      this.request<PropertySummaryDto[]>('GET', '/properties/featured', { query }),
    get: (idOrSlug: string) => this.request<PropertyDetailDto>('GET', `/properties/${encodeURIComponent(idOrSlug)}`),
    similar: (id: string) => this.request<PropertySummaryDto[]>('GET', `/properties/${id}/similar`),
    favorite: (id: string) => this.request<{ isFavorite: true }>('PUT', `/properties/${id}/favorite`),
    unfavorite: (id: string) => this.request<void>('DELETE', `/properties/${id}/favorite`),
    inquire: (id: string, input: CreateInquiryInput) =>
      this.request<InquiryDto>('POST', `/properties/${id}/inquiries`, { body: input }),
  };

  readonly countries = {
    list: () => this.request<CountryDto[]>('GET', '/countries', { auth: false }),
  };

  /* --------------------------- workspace -------------------------- */

  readonly organizations = {
    create: (input: CreateOrganizationInput) => this.request<OrganizationDto>('POST', '/organizations', { body: input }),
    get: (orgId: string) => this.request<OrganizationDto>('GET', `/organizations/${orgId}`, { orgId }),
    members: (orgId: string) => this.request<MemberDto[]>('GET', `/organizations/${orgId}/members`, { orgId }),
    addMember: (orgId: string, input: AddMemberInput) =>
      this.request<MemberDto>('POST', `/organizations/${orgId}/members`, { body: input, orgId }),
    listings: (orgId: string, query?: { status?: string; cursor?: string; limit?: number }) =>
      this.request<CursorPage<PropertySummaryDto & { status: string }>>('GET', `/organizations/${orgId}/properties`, { query, orgId }),
    createListing: (orgId: string, input: CreatePropertyInput) =>
      this.request<PropertyDetailDto>('POST', `/organizations/${orgId}/properties`, { body: input, orgId }),
    updateListing: (orgId: string, id: string, input: UpdatePropertyInput) =>
      this.request<PropertyDetailDto>('PATCH', `/organizations/${orgId}/properties/${id}`, { body: input, orgId }),
    publishListing: (orgId: string, id: string) =>
      this.request<PropertyDetailDto>('POST', `/organizations/${orgId}/properties/${id}/publish`, { orgId }),
    inquiries: (orgId: string, query?: { cursor?: string; limit?: number }) =>
      this.request<CursorPage<InquiryDto>>('GET', `/organizations/${orgId}/inquiries`, { query, orgId }),
    subscription: (orgId: string) => this.request<SubscriptionDto | null>('GET', `/organizations/${orgId}/subscription`, { orgId }),
    usage: (orgId: string) => this.request<UsageDto>('GET', `/organizations/${orgId}/subscription/usage`, { orgId }),
    checkout: (orgId: string, input: CheckoutInput) =>
      this.request<{ paymentId: string; status: string; redirectUrl: string | null; instructions: string | null }>(
        'POST', `/organizations/${orgId}/subscription/checkout`, { body: input, orgId },
      ),
  };

  readonly plans = {
    list: () => this.request<SubscriptionPlanDto[]>('GET', '/plans', { auth: false }),
  };
}

export function createApiClient(opts: ApiClientOptions): EstateXApi {
  return new EstateXApi(opts);
}
