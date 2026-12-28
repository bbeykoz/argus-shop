import { Module } from '@nestjs/common';
import { TotpController } from '../mfa/totp.controller.js';
import { TotpService } from '../mfa/totp.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { LoginAlertService } from './login-alert.service.js';
import { LoginGuardService } from './login-guard.service.js';
import { MfaChallengeService } from './mfa-challenge.service.js';
import { PasswordService } from './password.service.js';
import { SessionRevocationService } from './session-revocation.service.js';
import { TokenService } from './token.service.js';

@Module({
  controllers: [AuthController, TotpController],
  providers: [
    AuthService,
    PasswordService,
    TokenService,
    LoginGuardService,
    SessionRevocationService,
    JwtAuthGuard,
    MfaChallengeService,
    LoginAlertService,
    TotpService,
  ],
  exports: [
    AuthService,
    TokenService,
    SessionRevocationService,
    JwtAuthGuard,
    PasswordService,
    TotpService,
  ],
})
export class AuthModule {}
