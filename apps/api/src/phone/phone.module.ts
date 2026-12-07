import { Module } from '@nestjs/common';
import { PhoneOtpService } from './phone-otp.service.js';
import { PhoneController } from './phone.controller.js';
import { PhoneService } from './phone.service.js';

@Module({
  controllers: [PhoneController],
  providers: [PhoneService, PhoneOtpService],
})
export class PhoneModule {}
