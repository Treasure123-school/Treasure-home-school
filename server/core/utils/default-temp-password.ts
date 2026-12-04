import { db } from '../../storage';
import { systemSettings } from '../../../shared/schema.pg';

const LEGACY_TEMP_PASSWORD_FORMAT = 'THS@{year}#{random4}';
const FALLBACK_TEMP_PASSWORD = 'TreasureHomeSchool';
const CACHE_TTL_MS = 30_000;

let cachedPassword: { value: string; expiresAt: number } | null = null;

function sanitizeSchoolName(value: string | null | undefined): string {
  return String(value || '').replace(/[^A-Za-z0-9]/g, '');
}

function isLegacyFormat(value: string): boolean {
  return (
    value === LEGACY_TEMP_PASSWORD_FORMAT ||
    /\{(year|random4)\}/i.test(value)
  );
}

/**
 * Returns the shared temporary password for newly-created accounts.
 *
 * Resolution order:
 * 1. DEFAULT_TEMP_PASSWORD environment variable
 * 2. A static temporary password configured in system settings
 * 3. The school name with spaces/punctuation removed
 * 4. TreasureHomeSchool
 *
 * Legacy random formats (e.g. THS@{year}#{random4}) are ignored so new
 * accounts always receive the same known temporary password.
 */
export async function getDefaultTempPassword(): Promise<string> {
  const envPassword = process.env.DEFAULT_TEMP_PASSWORD?.trim();
  if (envPassword) return envPassword;

  if (cachedPassword && cachedPassword.expiresAt > Date.now()) {
    return cachedPassword.value;
  }

  let value = FALLBACK_TEMP_PASSWORD;
  try {
    const [settings] = await db
      .select({
        schoolName: systemSettings.schoolName,
        tempPasswordFormat: systemSettings.tempPasswordFormat,
      })
      .from(systemSettings)
      .limit(1);

    const configured = settings?.tempPasswordFormat?.trim() || '';
    if (configured && !isLegacyFormat(configured)) {
      value = configured;
    } else {
      const schoolName = sanitizeSchoolName(settings?.schoolName);
      if (schoolName.length >= 6) value = schoolName;
    }
  } catch (error) {
    console.warn('[AUTH] Could not read temporary password setting; using fallback:', error);
  }

  cachedPassword = { value, expiresAt: Date.now() + CACHE_TTL_MS };
  return value;
}

export function clearDefaultTempPasswordCache(): void {
  cachedPassword = null;
}
