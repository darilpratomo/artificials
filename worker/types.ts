import type { Context } from 'hono';
export interface Env {
  ASSETS: Fetcher;
  APP_URL: string;
  ENVIRONMENT: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  LEGAL_READY: string;
  GOOGLE_AUTH_ENABLED: string;
  CMS_PATH_TOKEN: string;
  TURNSTILE_SITE_KEY: string;
  TURNSTILE_SECRET_KEY: string;
  OPERATOR_NAME: string;
  OPERATOR_ADDRESS: string;
  SUPPORT_EMAIL: string;
  PRIVACY_EMAIL: string;
  /** Secrets for /rekrutmen; see worker/rekrutmen.ts. */
  REKRUTMEN_ORIGIN?: string;
  REKRUTMEN_PROXY_SECRET?: string;
  /** Secrets for /pesan; see worker/pesan.ts. */
  PESAN_OPERATOR_KEY?: string;
  PESAN_OPERATOR_ORIGINS?: string;
  /** Secret for the invitation check-in desk; see worker/undangan.ts. */
  UNDANGAN_ADMIN_KEY?: string;
  UNDANGAN_DB?: D1Database;
}
export type Ctx = Context<{ Bindings: Env }>;
