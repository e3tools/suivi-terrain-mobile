import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { LanguagePicker } from '@/components/language-picker';
import { Button, Field, Screen, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/providers/auth-provider';
import { colors, space } from '@/theme/tokens';

export default function SignInScreen() {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      await signIn(username.trim(), password);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? t('signIn.badCredentials') : t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen scroll={false}>
      <KeyboardAvoidingView behavior="padding" style={styles.form}>
        <LanguagePicker />
        <View style={styles.brand}>
          <Txt variant="title">{t('common.appName')}</Txt>
          <Txt variant="small">{t('signIn.subtitle')}</Txt>
        </View>
        <Field
          label={t('signIn.username')}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="username"
          keyboardType="email-address"
          value={username}
          onChangeText={setUsername}
        />
        <Field
          label={t('signIn.password')}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={handleSubmit}
        />
        {error ? <Txt style={{ color: colors.bad }}>{error}</Txt> : null}
        <Button title={t('signIn.submit')} loading={submitting} disabled={!username || !password} onPress={handleSubmit} />
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { flex: 1, justifyContent: 'center', gap: space.lg },
  brand: { gap: space.xs, marginBottom: space.md },
});
