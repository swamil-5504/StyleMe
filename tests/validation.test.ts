import { mapSupabaseError } from '@/features/auth/supabaseAuthProvider';
import { normalizeEmail, validateEmail, validatePassword, validateRecoveryCode } from '@/features/auth/validation';

jest.mock('@supabase/supabase-js', () => ({}));

describe('auth validation', () => {
  it('validates emails', () => {
    expect(validateEmail('')).toMatch(/enter/i);
    expect(validateEmail('nope')).toMatch(/valid/i);
    expect(validateEmail(' Me@Example.com ')).toBeNull();
    expect(normalizeEmail(' Me@Example.com ')).toBe('me@example.com');
  });

  it('validates passwords', () => {
    expect(validatePassword('')).toMatch(/enter/i);
    expect(validatePassword('abc1')).toMatch(/8/);
    expect(validatePassword('abcdefgh')).toMatch(/number/);
    expect(validatePassword('abcdefg1')).toBeNull();
  });

  it('validates recovery codes', () => {
    expect(validateRecoveryCode('12345')).not.toBeNull();
    expect(validateRecoveryCode(' 123456 ')).toBeNull();
  });
});

describe('mapSupabaseError', () => {
  it.each([
    [{ message: 'Invalid login credentials', status: 400 }, 'invalid-credentials'],
    [{ message: 'Email not confirmed', status: 400 }, 'email-not-confirmed'],
    [{ message: 'User already registered', status: 422 }, 'email-taken'],
    [{ message: 'Token has expired or is invalid', status: 403, code: 'otp_expired' }, 'invalid-code'],
    [{ message: 'too many', status: 429 }, 'rate-limited'],
    [{ message: 'Network request failed', status: 0 }, 'network'],
    [{ message: '???', status: 500 }, 'unknown'],
  ])('%o -> %s', (error, code) => {
    expect(mapSupabaseError(error).code).toBe(code);
  });
});
