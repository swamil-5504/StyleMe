import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormMessage';
import { FormScreen } from '@/components/FormScreen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { TextField } from '@/components/TextField';
import { TextLink } from '@/components/TextLink';
import { authErrorMessage } from '@/features/auth/errors';
import { signIn } from '@/features/auth/session';
import { validateEmail } from '@/features/auth/validation';

export default function SignIn() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string | null; password?: string | null }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const next = { email: validateEmail(email), password: password ? null : 'Enter your password.' };
    setErrors(next);
    setFormError(null);
    if (next.email || next.password) return;
    setBusy(true);
    try {
      await signIn(email, password);
      router.replace('/'); // the entry gate routes to onboarding or home
    } catch (e) {
      setFormError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormScreen
      footer={
        <>
          <Button label="Sign in" loading={busy} onPress={submit} />
          <TextLink label="New to StyleMe? Create an account" onPress={() => router.replace('/sign-up')} />
        </>
      }>
      <ScreenHeader overline="Welcome back" title="Sign in" />
      <FormMessage tone="error" message={formError} />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        secure
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <TextLink
        label="Forgot password?"
        align="left"
        onPress={() => router.push({ pathname: '/forgot-password', params: { email } })}
      />
    </FormScreen>
  );
}
