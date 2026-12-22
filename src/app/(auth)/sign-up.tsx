import { router } from 'expo-router';
import { useState } from 'react';

import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormMessage';
import { FormScreen } from '@/components/FormScreen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { TextField } from '@/components/TextField';
import { TextLink } from '@/components/TextLink';
import { authErrorMessage } from '@/features/auth/errors';
import { signUp } from '@/features/auth/session';
import { MIN_PASSWORD_LENGTH, normalizeEmail, validateEmail, validatePassword } from '@/features/auth/validation';

export default function SignUp() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string | null; password?: string | null }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const next = { email: validateEmail(email), password: validatePassword(password) };
    setErrors(next);
    setFormError(null);
    if (next.email || next.password) return;
    setBusy(true);
    try {
      const result = await signUp(email, password);
      if (result.status === 'confirmation-required') setSentTo(result.email);
      else router.replace('/');
    } catch (e) {
      setFormError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <FormScreen
        footer={
          <Button
            label="Go to sign in"
            onPress={() => router.replace({ pathname: '/sign-in', params: { email: sentTo } })}
          />
        }>
        <ScreenHeader
          overline="Almost there"
          title="Check your email"
          subtitle={`We sent a confirmation link to ${sentTo}. Open it on any device, then come back and sign in.`}
        />
      </FormScreen>
    );
  }

  return (
    <FormScreen
      footer={
        <>
          <Button label="Create account" loading={busy} onPress={submit} />
          <TextLink
            label="Already have an account? Sign in"
            onPress={() => router.replace({ pathname: '/sign-in', params: { email: normalizeEmail(email) } })}
          />
        </>
      }>
      <ScreenHeader
        overline="StyleMe account"
        title="Create your account"
        subtitle="Your account keeps your profile ready for cloud sync later. Photos stay on this device."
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
        textContentType="emailAddress"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters, with a letter and a number.`}
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
    </FormScreen>
  );
}
