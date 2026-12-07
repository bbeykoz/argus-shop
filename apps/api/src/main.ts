import './instrument.js';
import { createApp } from './app.factory.js';
import { EnvValidationError, parseEnv } from './config/env.js';

async function bootstrap(): Promise<void> {
  const env = parseEnv(process.env);
  const app = await createApp(env);
  await app.listen(env.PORT, '0.0.0.0');
}

try {
  await bootstrap();
} catch (error) {
  // Logger henüz kurulmamış olabilir; ortam hatasını okunur biçimde yazıp çık.
  process.stderr.write(`${error instanceof EnvValidationError ? error.message : String(error)}\n`);
  process.exit(1);
}
