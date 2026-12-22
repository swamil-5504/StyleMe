import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormMessage';
import { FormScreen } from '@/components/FormScreen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { TextField } from '@/components/TextField';
import { TextLink } from '@/components/TextLink';
import { authErrorMessage } from '@/features/auth/errors';
import { authProvider } from '@/features/auth/provider';
import { completePasswordReset } from '@/features/auth/session';
import { validateEmail, validatePassword, validateRecoveryCode } from '@/features/auth/validation';

/**
 * Two-step recovery with an emailed 6-digit code. A code (rather than a magic link) works inside Expo Go,
 * which cannot receive the app's deep links from an email.
 */
export default function ForgotPassword() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState(params.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode() {
    const emailError = validateEmail(email);
    setErrors({ email: emailError });
    setFormError(null);
    if (emailError) return;
    setBusy(true);
    try {
      await authProvider.requestPasswordReset(email);
      setStep('reset');
      setNotice(`If an account exists for ${email.trim()}, a 6-digit code is on its way.`);
    } catch (e) {
      setFormError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    const next = { code: validateRecoveryCode(code), password: validatePassword(password) };
    setErrors(next);
    setFormError(null);
    if (next.code || next.password) return;
    setBusy(true);
    try {
      await completePasswordReset(email, code, password);
      router.replace('/');
    } catch (e) {
      setFormError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (step === 'request') {
    return (
      <FormScreen footer={<Button label="Send code" loading={busy} onPress={sendCode} />}>
        <ScreenHeader
          overline="Password recovery"
          title="Reset your password"
          subtitle="Enter your account email and we'll send you a 6-digit code."
        />
        <FormMessage tone="error" message={formError} />
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={errors.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          returnKeyType="send"
          onSubmitEditing={sendCode}
        />
      </FormScreen>
    );
  }

  return (
    <FormScreen
      footer={
        <>
          <Button label="Set new password" loading={busy} onPress={reset} />
          <TextLink label="Send a new code" onPress={sendCode} />
        </>
      }>
      <ScreenHeader overline="Password recovery" title="Enter your code" />
      <FormMessage tone="info" message={notice} />
      <FormMessage tone="error" message={formError} />
      <TextField
        label="6-digit code"
        value={code}
        onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
        error={errors.code}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
      />
      <TextField
        label="New password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        secure
        autoComplete="new-password"
        textContentType="newPassword"
      />
    </FormScreen>
  );
}
