export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 100;
export const PASSWORD_POLICY_HINT =
  'At least 8 characters with uppercase, lowercase, a number, and a special character (!@#$%^&*).';

export function getPasswordPolicyError(password: string): string | null {
  if (!password) return 'New password is required';
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password must not exceed ${PASSWORD_MAX_LENGTH} characters`;
  }
  if (!/[A-Z]/.test(password)) return 'Must contain at least one uppercase letter';
  if (!/[a-z]/.test(password)) return 'Must contain at least one lowercase letter';
  if (!/[0-9]/.test(password)) return 'Must contain at least one number';
  if (!/[!@#$%^&*]/.test(password)) {
    return 'Must contain at least one special character (!@#$%^&*)';
  }
  return null;
}
