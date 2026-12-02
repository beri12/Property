import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import {
  loginSchema,
  refreshSchema,
  registerSchema,
  requestOtpSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  verifyOtpSchema,
} from '@estatex/shared';
import { AuthService } from './auth.service';
import { zod } from '../../common/pipes/zod.pipe';
import { ApiZodBody } from '../../common/decorators/api-zod.decorator';
import { CurrentUser, Public } from '../../common/decorators/auth.decorators';
import type { AuthedRequest, AuthUser } from '../../common/types';

const meta = (req: AuthedRequest) => ({ ip: req.ip, userAgent: req.headers['user-agent'] });
/** Strict limit on credential endpoints: 10 requests / minute / IP. */
const AUTH_LIMIT = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('register')
  @ApiOperation({ summary: 'Create an account (sends an email verification link)' })
  @ApiZodBody(registerSchema)
  register(@Body(zod(registerSchema)) body: z.output<typeof registerSchema>, @Req() req: AuthedRequest) {
    return this.auth.register(body, meta(req));
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('login')
  @HttpCode(200)
  @ApiZodBody(loginSchema)
  login(@Body(zod(loginSchema)) body: z.output<typeof loginSchema>, @Req() req: AuthedRequest) {
    return this.auth.login(body.email, body.password, meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate a refresh token. Reusing an old token revokes the whole session family.' })
  @ApiZodBody(refreshSchema)
  refresh(@Body(zod(refreshSchema)) body: z.output<typeof refreshSchema>, @Req() req: AuthedRequest) {
    return this.auth.refresh(body.refreshToken, meta(req));
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(204)
  @ApiZodBody(refreshSchema)
  async logout(@Body(zod(refreshSchema)) body: z.output<typeof refreshSchema>, @CurrentUser() user: AuthUser) {
    await this.auth.logout(body.refreshToken, user.id);
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(@CurrentUser() user: AuthUser) {
    await this.auth.logoutAll(user.id);
  }

  @Public()
  @Post('email/verify')
  @HttpCode(200)
  @ApiZodBody(verifyEmailSchema)
  async verifyEmail(@Body(zod(verifyEmailSchema)) body: z.output<typeof verifyEmailSchema>) {
    await this.auth.verifyEmail(body.token);
    return { ok: true };
  }

  @ApiBearerAuth()
  @Throttle(AUTH_LIMIT)
  @Post('email/resend')
  @HttpCode(200)
  async resendVerification(@CurrentUser() user: AuthUser) {
    await this.auth.resendEmailVerification(user.id);
    return { ok: true };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password/forgot')
  @HttpCode(200)
  @ApiZodBody(requestPasswordResetSchema)
  async forgot(@Body(zod(requestPasswordResetSchema)) body: z.output<typeof requestPasswordResetSchema>) {
    await this.auth.requestPasswordReset(body.email);
    return { ok: true };
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('password/reset')
  @HttpCode(200)
  @ApiZodBody(resetPasswordSchema)
  async reset(@Body(zod(resetPasswordSchema)) body: z.output<typeof resetPasswordSchema>) {
    await this.auth.resetPassword(body.token, body.password);
    return { ok: true };
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('otp/request')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send an SMS code to verify a phone number for the signed-in user' })
  @ApiZodBody(requestOtpSchema)
  async requestOtp(@Body(zod(requestOtpSchema)) body: z.output<typeof requestOtpSchema>, @CurrentUser() user: AuthUser) {
    await this.auth.requestPhoneOtp(user.id, body.phone);
    return { ok: true };
  }

  @ApiBearerAuth()
  @Throttle(AUTH_LIMIT)
  @Post('otp/verify')
  @HttpCode(200)
  @ApiZodBody(verifyOtpSchema)
  async verifyOtp(@Body(zod(verifyOtpSchema)) body: z.output<typeof verifyOtpSchema>, @CurrentUser() user: AuthUser) {
    await this.auth.verifyPhoneOtp(user.id, body.phone, body.code);
    return { ok: true };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('otp/login/request')
  @HttpCode(200)
  @ApiOperation({ summary: 'Passwordless sign-in: send a code to a verified phone' })
  @ApiZodBody(requestOtpSchema)
  async requestLoginOtp(@Body(zod(requestOtpSchema)) body: z.output<typeof requestOtpSchema>) {
    await this.auth.requestLoginOtp(body.phone);
    return { ok: true };
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('otp/login/verify')
  @HttpCode(200)
  @ApiZodBody(verifyOtpSchema)
  loginWithOtp(@Body(zod(verifyOtpSchema)) body: z.output<typeof verifyOtpSchema>, @Req() req: AuthedRequest) {
    return this.auth.loginWithOtp(body.phone, body.code, meta(req));
  }
}
