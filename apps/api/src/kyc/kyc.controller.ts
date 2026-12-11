import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { BankAccountsService } from './bank-accounts.service.js';
import { BusinessService, DOCUMENT_TYPES } from './business.service.js';
import { IdentityService } from './identity.service.js';
import { KycStatusService } from './kyc-status.service.js';
import { RequireKycLevel } from './require-kyc.guard.js';
import { TaxInfoService, taxInfoSchema, type TaxInfoInput } from './tax-info.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

const name = z.string().trim().min(1).max(100);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined);

const identitySchema = z.strictObject({
  nationalId: z
    .string()
    .trim()
    .regex(/^\d{10,11}$/),
  firstName: name,
  lastName: name,
  birthDate: z.iso.date(),
});

const bankAccountSchema = z.strictObject({
  iban: z.string().trim().min(15).max(42),
  holderName: z.string().trim().min(2).max(140),
});

const businessSchema = z.strictObject({
  taxIdType: z.enum(['VKN', 'TCKN', 'EIK']),
  taxId: z
    .string()
    .trim()
    .regex(/^\d{9,13}$/),
  legalName: z.string().trim().min(2).max(200),
  taxOffice: optional(100),
  vatNumber: z
    .string()
    .trim()
    .regex(/^[A-Z]{0,2}\d{8,12}$/)
    .optional(),
  addressLine: z.string().trim().min(5).max(300),
  city: name,
  district: optional(100),
  postalCode: optional(10),
  invoiceEmail: z.email().max(254).optional(),
});

const uploadSchema = z.strictObject({
  contentType: z.enum(Object.keys(DOCUMENT_TYPES) as [keyof typeof DOCUMENT_TYPES]),
  size: z.int().positive(),
});

const submitSchema = z.strictObject({
  documentKeys: z.array(z.string().min(1).max(200)).min(1).max(5),
});

@AllowSuspended()
@Controller('v1/me/kyc')
export class KycController {
  constructor(
    private readonly kyc: KycStatusService,
    private readonly identity: IdentityService,
  ) {}

  @Get()
  status(@CurrentUser() user: AuthUser) {
    return this.kyc.status(user);
  }

  /** Kimlik doğrulama: TR'de T.C. kimlik no, BG'de ЕГН. Telefon doğrulaması gerekir. */
  @Post('identity')
  @HttpCode(HttpStatus.OK)
  @AuthThrottle()
  @RequireKycLevel(1)
  verifyIdentity(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(identitySchema)) body: z.output<typeof identitySchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.identity.verify(user, body, meta);
  }
}

@AllowSuspended()
@Controller('v1/me/bank-accounts')
export class BankAccountsController {
  constructor(private readonly accounts: BankAccountsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.accounts.list(user);
  }

  @Post()
  @AuthThrottle()
  add(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(bankAccountSchema)) body: z.output<typeof bankAccountSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.accounts.add(user, body, meta);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Meta() meta: RequestMeta) {
    await this.accounts.remove(user, id, meta);
  }
}

@Controller('v1/me/business')
export class BusinessController {
  constructor(private readonly business: BusinessService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.business.get(user);
  }

  @Put()
  save(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(businessSchema)) body: z.output<typeof businessSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.business.save(user, body, meta);
  }

  @Post('documents/upload-url')
  @HttpCode(HttpStatus.OK)
  @AuthThrottle()
  uploadUrl(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(uploadSchema)) body: z.output<typeof uploadSchema>,
  ) {
    return this.business.createDocumentUpload(user, body.contentType, body.size);
  }

  @Post('submit')
  @HttpCode(HttpStatus.OK)
  submit(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(submitSchema)) body: z.output<typeof submitSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.business.submit(user, body.documentKeys, meta);
  }
}

/** DAC7 vergi bilgileri (Faz 8c, ADR-0054): yalnızca AB marketinin bireysel satıcısı. */
@Controller('v1/me/tax-info')
export class TaxInfoController {
  constructor(private readonly taxInfo: TaxInfoService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.taxInfo.get(user);
  }

  @Put()
  save(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(taxInfoSchema)) body: TaxInfoInput,
    @Meta() meta: RequestMeta,
  ) {
    return this.taxInfo.save(user, body, meta);
  }
}
