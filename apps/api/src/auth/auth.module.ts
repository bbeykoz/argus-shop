import { Module } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { MailService } from '../mail/mail.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { LoginGuardService } from './login-guard.service.js';
import { PasswordService } from './password.service.js';
import { SessionRevocationService } from './session-revocation.service.js';
import { TokenService } from './token.service.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    AuditService,
    MailService,
    PasswordService,
    TokenService,
    LoginGuardService,
    SessionRevocationService,
    JwtAuthGuard,
  ],
  exports: [AuditService, MailService, TokenService, SessionRevocationService, JwtAuthGuard],
})
export class AuthModule {}
