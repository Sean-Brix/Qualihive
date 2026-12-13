import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/core/components/Button';
import { Card } from '@/core/components/Card';
import { AppBar, Screen, useBottomPadding } from '@/core/components/Screen';
import { Text } from '@/core/components/Text';
import { TextField } from '@/core/components/TextField';
import { useTheme } from '@/core/theme/useTheme';

import { useSessionStore } from '../application/sessionStore';
import { ADMIN_USERNAME, AuthError, newPasswordError, PASSWORD_HELP } from '../domain/account';

export function ChangePasswordScreen() {
  return <PasswordScreen recovery={false} />;
}

export function ForgotPasswordScreen() {
  return <PasswordScreen recovery />;
}

/** The offline recovery flow never signs the operator in automatically. */
function PasswordScreen({ recovery }: { recovery: boolean }) {
  const { scheme } = useTheme();
  const router = useRouter();
  const bottom = useBottomPadding(40);
  const changePassword = useSessionStore((s) => s.changePassword);
  const resetPassword = useSessionStore((s) => s.resetPassword);
  const submitting = useRef(false);
  const [username, setUsername] = useState(ADMIN_USERNAME);
  const [credential, setCredential] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [savedCode, setSavedCode] = useState<string | null>(null);

  const edit = (field: string, setter: (value: string) => void) => (value: string) => {
    setter(value);
    setFieldErrors((errors) => ({ ...errors, [field]: null }));
    setError(null);
  };

  const submit = async () => {
    if (submitting.current || savedCode) return;
    const errors = {
      username: recovery && !username.trim() ? 'Enter your username.' : null,
      credential: !credential.trim()
        ? recovery ? 'Enter your saved recovery code.' : 'Enter your current password.'
        : null,
      password: newPasswordError(password),
      confirmation: !confirmation ? 'Confirm your new password.'
        : confirmation !== password ? 'Passwords do not match.' : null,
    };
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const code = recovery
        ? await resetPassword(username, credential, password)
        : await changePassword(credential, password);
      setCredential('');
      setPassword('');
      setConfirmation('');
      setSavedCode(code);
    } catch (caught) {
      setError(caught instanceof AuthError ? caught.message : 'Could not update your password. Please try again.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <Screen>
      <AppBar title={recovery ? 'Reset password' : 'Change password'} back={!busy && !savedCode} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        >
          <View style={styles.form}>
            {savedCode ? (
              <>
                <Text variant="headlineSmall" accessibilityRole="header">
                  {recovery ? 'Password reset' : 'Password changed'}
                </Text>
                <Text color={scheme.onSurfaceVariant}>
                  Save your new recovery code somewhere safe, away from this device. You will need it if you forget your password.
                </Text>
                <Card padding={20}>
                  <Text variant="labelLarge">Recovery code</Text>
                  <Text selectable accessibilityLabel={`Recovery code: ${savedCode}`} variant="titleLarge" style={styles.code}>
                    {savedCode}
                  </Text>
                </Card>
                <Text variant="bodySmall" color={scheme.onSurfaceVariant}>
                  This code is shown only once. It replaces any previous recovery code and can be used once.
                  {recovery ? ' Sign in with your new password after saving it.' : ''}
                </Text>
                <Button
                  label={recovery ? "I've saved my code" : "I've saved my recovery code"}
                  onPress={() => {
                    setSavedCode(null);
                    if (recovery) router.replace('/sign-in');
                    else router.back();
                  }}
                />
              </>
            ) : (
              <>
                <Text color={scheme.onSurfaceVariant}>
                  {recovery
                    ? 'Enter the recovery code you saved when you last changed your password. Recovery works offline on this device.'
                    : 'Enter your current password and choose a new one. You will receive a new recovery code to save.'}
                </Text>
                {recovery && (
                  <TextField
                    label="Username"
                    accessibilityLabel="Username"
                    value={username}
                    onChangeText={edit('username', setUsername)}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="username"
                    editable={!busy}
                    errorText={fieldErrors.username}
                  />
                )}
                <TextField
                  label={recovery ? 'Recovery code' : 'Current password'}
                  accessibilityLabel={recovery ? 'Recovery code' : 'Current password'}
                  value={credential}
                  onChangeText={edit('credential', setCredential)}
                  password={!recovery}
                  autoCapitalize={recovery ? 'characters' : 'none'}
                  autoCorrect={false}
                  autoComplete={recovery ? 'off' : 'current-password'}
                  textContentType={recovery ? 'none' : 'password'}
                  editable={!busy}
                  errorText={fieldErrors.credential}
                />
                <TextField
                  label="New password"
                  accessibilityLabel="New password"
                  value={password}
                  onChangeText={edit('password', setPassword)}
                  password
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  editable={!busy}
                  helperText={PASSWORD_HELP}
                  errorText={fieldErrors.password}
                />
                <TextField
                  label="Confirm new password"
                  accessibilityLabel="Confirm new password"
                  value={confirmation}
                  onChangeText={edit('confirmation', setConfirmation)}
                  password
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  editable={!busy}
                  returnKeyType="done"
                  onSubmitEditing={() => void submit()}
                  errorText={fieldErrors.confirmation}
                />
                {error && (
                  <Text accessibilityRole="alert" accessibilityLiveRegion="polite" color={scheme.error}>
                    {error}
                  </Text>
                )}
                <Button
                  label={recovery ? 'Reset password' : 'Change password'}
                  loading={busy}
                  icon="lock-outline"
                  onPress={() => void submit()}
                />
                {recovery && (
                  <View style={styles.help}>
                    <Text variant="titleSmall">No recovery code?</Text>
                    <Text variant="bodySmall" color={scheme.onSurfaceVariant}>
                      If you have never changed the original password, sign in with admin / 123456, then change it in More.
                      If you changed it, you need your saved recovery code or current password to regain access.
                    </Text>
                  </View>
                )}
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 20, alignItems: 'center' },
  form: { width: '100%', maxWidth: 520, gap: 18 },
  code: { marginTop: 12, letterSpacing: 1, lineHeight: 32 },
  help: { gap: 8, marginTop: 8 },
});
