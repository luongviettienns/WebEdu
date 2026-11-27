import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MinLength,
  ValidateIf,
  validateSync,
} from 'class-validator';

export enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

export class EnvironmentVariables {
  @IsEnum(Environment)
  @IsOptional()
  NODE_ENV: Environment = Environment.Development;

  @IsNumber()
  @IsOptional()
  PORT: number = 3001;

  @IsString()
  DATABASE_URL!: string;

  @IsString()
  @MinLength(32)
  JWT_SECRET!: string;

  @IsString()
  @IsOptional()
  TZ: string = 'Asia/Ho_Chi_Minh';

  @ValidateIf((o: EnvironmentVariables) => o.NODE_ENV === Environment.Production)
  @IsNotEmpty({
    message: 'CORS_ORIGIN must be explicitly configured in production',
  })
  @IsString()
  CORS_ORIGIN?: string;

  @IsString()
  @IsOptional()
  FRONTEND_APP_URL?: string;

  @IsString()
  @IsOptional()
  TRUST_PROXY?: string;

  @IsString()
  @IsOptional()
  UPLOAD_DIR?: string;

  @IsString()
  @IsOptional()
  AI_CONFIG_ENCRYPTION_KEY?: string;

  @IsString()
  @IsOptional()
  EXAM_SHUFFLE_SECRET?: string;

  @IsString()
  @IsOptional()
  MAIL_PROVIDER: string = 'smtp';

  @IsString()
  @IsOptional()
  SMTP_HOST?: string;

  @IsNumber()
  @IsOptional()
  SMTP_PORT?: number;

  @IsString()
  @IsOptional()
  SMTP_SECURE?: string;

  @IsString()
  @IsOptional()
  SMTP_USER?: string;

  @IsString()
  @IsOptional()
  SMTP_PASS?: string;

  @IsString()
  @IsOptional()
  SMTP_FROM?: string;

  @IsString()
  @IsOptional()
  DEFAULT_AI_PROVIDER?: string;

  @IsString()
  @IsOptional()
  DEFAULT_AI_BASE_URL?: string;

  @IsString()
  @IsOptional()
  DEFAULT_AI_MODEL?: string;

  @IsString()
  @IsOptional()
  DEFAULT_AI_API_KEY?: string;

  @IsString()
  @IsOptional()
  REDIS_URL?: string;

  @IsString()
  @IsOptional()
  BULLMQ_ENABLED?: string;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const effectiveConfig =
    config.NODE_ENV !== Environment.Production && !config.CORS_ORIGIN
      ? { ...config, CORS_ORIGIN: 'http://localhost:3000' }
      : config;

  const validatedConfig = plainToInstance(EnvironmentVariables, effectiveConfig, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(`Environment validation failed:\n${errors.toString()}`);
  }
  if (
    validatedConfig.NODE_ENV === Environment.Production &&
    validatedConfig.JWT_SECRET.trim() === 'replace_this_with_a_secure_random_key_min_32_characters'
  ) {
    throw new Error('JWT_SECRET must be replaced with a randomly generated secret in production');
  }
  if (validatedConfig.NODE_ENV === Environment.Production) {
    const frontendUrl = validatedConfig.FRONTEND_APP_URL?.trim() ?? '';
    const parsed = URL.parse(frontendUrl);
    if (
      !/^https:\/\//i.test(frontendUrl) ||
      !parsed || parsed.protocol !== 'https:' ||
      parsed.username || parsed.password || /[?#\\]/.test(frontendUrl)
    ) {
      throw new Error('FRONTEND_APP_URL must be a valid HTTPS URL in production');
    }
    if (validatedConfig.MAIL_PROVIDER.trim().toLowerCase() !== 'smtp') {
      throw new Error('MAIL_PROVIDER must be smtp in production');
    }
    if (!validatedConfig.SMTP_HOST?.trim()) {
      throw new Error('SMTP_HOST must be configured in production');
    }
  }
  const redisUrl = validatedConfig.REDIS_URL?.trim();
  if (redisUrl) {
    const parsedRedis = URL.parse(redisUrl);
    if (!parsedRedis || (parsedRedis.protocol !== 'redis:' && parsedRedis.protocol !== 'rediss:')) {
      throw new Error('REDIS_URL must start with redis:// or rediss://');
    }
  }
  const bullmqEnabled = validatedConfig.BULLMQ_ENABLED?.trim().toLowerCase();
  if (bullmqEnabled && bullmqEnabled !== 'true' && bullmqEnabled !== 'false') {
    throw new Error('BULLMQ_ENABLED must be true or false');
  }
  return validatedConfig;
}
