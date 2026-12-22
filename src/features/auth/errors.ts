import { AuthError } from '@/features/auth/types';

export function authErrorMessage(error: unknown): string {
  if (error instanceof AuthError) return error.message;
  console.warn('[auth] unexpected error', error);
  return 'Something went wrong. Please try again.';
}
