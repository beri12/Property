import { BadRequestException, ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import type { AuthTokens, RegisterInput, UserDto } from '@estatex/shared';
import { ENV, type Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { randomOtp, randomToken, sha256 } from '../../common/utils/crypto';
import { toUserDto, userWithRelations } from '../users/user.mapper';
import type { TokenPurpose } from '../../generated/prisma/enums';
import type { JwtPayload } from '../../common/types';

const ARGON_OPTS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } satisfies argon2.HashOptions;
const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  /** Used to equalise timing when the email does not exist. */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /* ----------------------------- register / login ----------------------------- */

  async register(input: Required<Omit<RegisterInput, 'phone'>> & { phone?: string }, meta: ClientMeta) {
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email: input.email }, ...(input.phone ? [{ phone: input.phone }] : [])] },
      select: { email: true },
    });
    if (existing) {
      throw new ConflictException({
        code: existing.email === input.email ? 'EMAIL_TAKEN' : 'PHONE_TAKEN',
        message: existing.email === input.email ? 'An account with this email already exists' : 'This phone number is already registered',
      });
    }

    const currency = await this.prisma.country.findUnique({ where: { code: input.countryCode }, select: { defaultCurrency: true } });
    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        phone: input.phone,
        passwordHash: await argon2.hash(input.password, ARGON_OPTS),
        profile: {
          create: {
            firstName: input.firstName,
            lastName: input.lastName,
            locale: input.locale,
            countryCode: input.countryCode,
            preferredCurrency: currency?.defaultCurrency ?? 'ETB',
          },
        },
      },
      include: userWithRelations,
    });

    await this.sendEmailVerification(user.id, user.email);
    await this.audit.record({ actorId: user.id, action: 'user.registered', entityType: 'User', entityId: user.id, ip: meta.ip });
    return { user: toUserDto(user), tokens: await this.newSession(user.id, user.platformRole, meta) };
  }

  async login(email: string, password: string, meta: ClientMeta) {
    const user = await this.prisma.user.findUnique({ where: { email }, include: userWithRelations });
    if (!user || user.deletedAt || !user.isActive) {
      // Constant-ish time: always perform a hash verification.
      this.dummyHash ??= argon2.hash(randomToken(), ARGON_OPTS);
      await argon2.verify(await this.dummyHash, password).catch(() => false);
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' });
    }
    const ok = await argon2.verify(user.passwordHash, password).catch(() => false);
    if (!ok) {
      await this.audit.record({ actorId: user.id, action: 'auth.login_failed', entityType: 'User', entityId: user.id, ip: meta.ip });
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' });
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return { user: toUserDto(user), tokens: await this.newSession(user.id, user.platformRole, meta) };
  }

  /* ------------------------------ token rotation ------------------------------ */

  private async newSession(userId: string, role: JwtPayload['role'], meta: ClientMeta): Promise<AuthTokens> {
    const { refreshTokenId: _, ...tokens } = await this.issueTokens(userId, role, meta);
    return tokens;
  }

  private async issueTokens(
    userId: string,
    role: JwtPayload['role'],
    meta: ClientMeta,
    familyId: string = randomUUID(),
  ): Promise<AuthTokens & { refreshTokenId: string }> {
    const refreshToken = randomToken();
    const record = await this.prisma.refreshToken.create({
      data: {
        userId,
        familyId,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300),
      },
    });
    const payload: JwtPayload = { sub: userId, role };
    const accessToken = await this.jwt.signAsync(payload);
    return { accessToken, refreshToken, expiresIn: this.env.JWT_ACCESS_TTL_SECONDS, refreshTokenId: record.id };
  }

  /**
   * Rotates a refresh token. Presenting an already-rotated token means it was
   * stolen or replayed, so the whole token family is revoked.
   */
  async refresh(refreshToken: string, meta: ClientMeta): Promise<AuthTokens> {
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: { select: { id: true, platformRole: true, isActive: true, deletedAt: true } } },
    });
    const invalid = () => new UnauthorizedException({ code: 'INVALID_REFRESH_TOKEN', message: 'Session expired, please sign in again' });
    if (!existing) throw invalid();

    if (existing.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.record({
        actorId: existing.userId,
        action: 'auth.refresh_token_reuse',
        entityType: 'RefreshToken',
        entityId: existing.id,
        ip: meta.ip,
      });
      throw invalid();
    }
    if (existing.expiresAt < new Date() || !existing.user.isActive || existing.user.deletedAt) throw invalid();

    // Revoke-then-issue atomically guarded by revokedAt=null so concurrent
    // refreshes with the same token cannot both succeed.
    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) throw invalid();

    const next = await this.issueTokens(existing.userId, existing.user.platformRole, meta, existing.familyId);
    await this.prisma.refreshToken.update({ where: { id: existing.id }, data: { replacedBy: next.refreshTokenId } });
    const { refreshTokenId: _, ...tokens } = next;
    return tokens;
  }

  async logout(refreshToken: string, userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async logoutAll(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  /* --------------------------- one-time tokens/codes -------------------------- */

  private async createOneTimeToken(userId: string, purpose: TokenPurpose, ttlMs: number, secret: string, target?: string) {
    // Invalidate previous unconsumed tokens of the same purpose.
    await this.prisma.verificationToken.updateMany({
      where: { userId, purpose, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await this.prisma.verificationToken.create({
      data: {
        userId,
        purpose,
        target,
        tokenHash: sha256(purpose === 'PHONE_OTP' ? `${target}:${secret}` : secret),
        expiresAt: new Date(Date.now() + ttlMs),
      },
    });
  }

  private async consumeToken(purpose: TokenPurpose, secret: string) {
    const token = await this.prisma.verificationToken.findUnique({ where: { tokenHash: sha256(secret) } });
    if (!token || token.purpose !== purpose || token.consumedAt || token.expiresAt < new Date()) {
      throw new BadRequestException({ code: 'INVALID_TOKEN', message: 'This link is invalid or has expired' });
    }
    const res = await this.prisma.verificationToken.updateMany({
      where: { id: token.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (res.count === 0) throw new BadRequestException({ code: 'INVALID_TOKEN', message: 'This link is invalid or has expired' });
    return token;
  }

  async sendEmailVerification(userId: string, email: string): Promise<void> {
    const token = randomToken();
    await this.createOneTimeToken(userId, 'EMAIL_VERIFICATION', EMAIL_TOKEN_TTL_MS, token);
    await this.notifications.send({
      channel: 'email',
      to: email,
      template: 'email_verification',
      data: { token, url: `${this.env.PUBLIC_WEB_URL}/verify-email?token=${token}` },
    });
  }

  async resendEmailVerification(userId: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.emailVerified) return;
    await this.sendEmailVerification(user.id, user.email);
  }

  async verifyEmail(token: string): Promise<void> {
    const t = await this.consumeToken('EMAIL_VERIFICATION', token);
    await this.prisma.user.update({ where: { id: t.userId }, data: { emailVerified: new Date() } });
  }

  /** Always succeeds so the endpoint cannot be used to discover accounts. */
  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.deletedAt) return;
    const token = randomToken();
    await this.createOneTimeToken(user.id, 'PASSWORD_RESET', RESET_TOKEN_TTL_MS, token);
    await this.notifications.send({
      channel: 'email',
      to: user.email,
      template: 'password_reset',
      data: { token, url: `${this.env.PUBLIC_WEB_URL}/reset-password?token=${token}` },
    });
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const t = await this.consumeToken('PASSWORD_RESET', token);
    await this.prisma.user.update({ where: { id: t.userId }, data: { passwordHash: await argon2.hash(password, ARGON_OPTS) } });
    await this.logoutAll(t.userId);
    await this.audit.record({ actorId: t.userId, action: 'auth.password_reset', entityType: 'User', entityId: t.userId });
  }

  /* -------------------------------- phone OTP -------------------------------- */

  /** Sends a code to verify a phone number for the signed-in user. */
  async requestPhoneOtp(userId: string, phone: string): Promise<void> {
    const taken = await this.prisma.user.findFirst({ where: { phone, NOT: { id: userId } }, select: { id: true } });
    if (taken) throw new ConflictException({ code: 'PHONE_TAKEN', message: 'This phone number is already registered' });
    await this.sendOtp(userId, phone);
  }

  async verifyPhoneOtp(userId: string, phone: string, code: string): Promise<void> {
    await this.checkOtp(userId, phone, code);
    await this.prisma.user.update({ where: { id: userId }, data: { phone, phoneVerified: new Date() } });
  }

  /** Passwordless login for users with a verified phone. Silent if unknown. */
  async requestLoginOtp(phone: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user || !user.phoneVerified || !user.isActive || user.deletedAt) return;
    await this.sendOtp(user.id, phone);
  }

  async loginWithOtp(phone: string, code: string, meta: ClientMeta) {
    const user = await this.prisma.user.findUnique({ where: { phone }, include: userWithRelations });
    if (!user || !user.phoneVerified || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException({ code: 'INVALID_OTP', message: 'The code is invalid or has expired' });
    }
    await this.checkOtp(user.id, phone, code);
    return { user: toUserDto(user) as UserDto, tokens: await this.newSession(user.id, user.platformRole, meta) };
  }

  private async sendOtp(userId: string, phone: string): Promise<void> {
    const code = randomOtp();
    await this.createOneTimeToken(userId, 'PHONE_OTP', OTP_TTL_MS, code, phone);
    await this.notifications.send({ channel: 'sms', to: phone, template: 'phone_otp', data: { code } });
  }

  private async checkOtp(userId: string, phone: string, code: string): Promise<void> {
    const invalid = () => new UnauthorizedException({ code: 'INVALID_OTP', message: 'The code is invalid or has expired' });
    const pending = await this.prisma.verificationToken.findFirst({
      where: { userId, purpose: 'PHONE_OTP', target: phone, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!pending || pending.attempts >= OTP_MAX_ATTEMPTS) throw invalid();
    if (pending.tokenHash !== sha256(`${phone}:${code}`)) {
      await this.prisma.verificationToken.update({ where: { id: pending.id }, data: { attempts: { increment: 1 } } });
      throw invalid();
    }
    const res = await this.prisma.verificationToken.updateMany({
      where: { id: pending.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (res.count === 0) throw invalid();
  }
}
