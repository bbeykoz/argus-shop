import * as LocalAuthentication from 'expo-local-authentication';

/** Cihazda biyometrik doğrulama donanımı var ve en az bir parmak izi / yüz kayıtlı mı? */
export async function biometricAvailable(): Promise<boolean> {
  const [hardware, enrolled] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  return hardware && enrolled;
}

export interface BiometricPrompt {
  readonly promptMessage: string;
  readonly cancelLabel: string;
}

/**
 * Face ID / parmak izi ister. Biyometrik başarısızsa cihaz kodu (PIN) seçeneği de sunulur;
 * kullanıcı vazgeçerse `false` döner ve kilit ekranı şifreyle giriş seçeneğini gösterir.
 */
export async function authenticate(prompt: BiometricPrompt): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: prompt.promptMessage,
    cancelLabel: prompt.cancelLabel,
    disableDeviceFallback: false,
  });
  return result.success;
}
