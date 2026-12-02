import { API, auth, createTestContext, registerUser, resetData, type TestContext } from './helpers';

describe('Auth (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => resetData(ctx.prisma));
  afterAll(() => ctx.app.close());

  it('registers, returns tokens, and never stores the plain password', async () => {
    const u = await registerUser(ctx);
    const me = await ctx.http().get(`${API}/me`).set(auth(u)).expect(200);
    expect(me.body.data).toMatchObject({ email: u.email, emailVerified: false, platformRole: 'USER', memberships: [] });
    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(me.body)).not.toContain('passwordHash');
  });

  it('rejects duplicate emails and weak passwords', async () => {
    const u = await registerUser(ctx);
    await ctx
      .http()
      .post(`${API}/auth/register`)
      .send({ email: u.email, password: 'CorrectHorse42!', firstName: 'A', lastName: 'B' })
      .expect(409);
    const weak = await ctx
      .http()
      .post(`${API}/auth/register`)
      .send({ email: 'x@example.com', password: 'short', firstName: 'A', lastName: 'B' })
      .expect(400);
    expect(weak.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('uses the same error for unknown email and wrong password', async () => {
    const u = await registerUser(ctx);
    const a = await ctx.http().post(`${API}/auth/login`).send({ email: u.email, password: 'WrongPassword1' }).expect(401);
    const b = await ctx.http().post(`${API}/auth/login`).send({ email: 'nobody@example.com', password: 'WrongPassword1' }).expect(401);
    expect(a.body.error).toEqual(b.body.error);
  });

  it('requires a token on private routes and rejects tampered tokens', async () => {
    await ctx.http().get(`${API}/me`).expect(401);
    const u = await registerUser(ctx);
    await ctx.http().get(`${API}/me`).set('Authorization', `Bearer ${u.accessToken}x`).expect(401);
  });

  it('rotates refresh tokens and revokes the whole family when an old token is reused', async () => {
    const u = await registerUser(ctx);
    const r1 = await ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: u.refreshToken }).expect(200);
    const second = r1.body.data.refreshToken as string;
    expect(second).not.toBe(u.refreshToken);

    // Replay of the first (already rotated) token → theft detected.
    await ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: u.refreshToken }).expect(401);
    // The legitimate latest token is now revoked too.
    await ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: second }).expect(401);

    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'auth.refresh_token_reuse', actorId: u.id } });
    expect(audit).not.toBeNull();
  });

  it('allows only one of two concurrent refreshes with the same token', async () => {
    const u = await registerUser(ctx);
    const results = await Promise.all([
      ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: u.refreshToken }),
      ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: u.refreshToken }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('logout revokes the refresh token', async () => {
    const u = await registerUser(ctx);
    await ctx.http().post(`${API}/auth/logout`).set(auth(u)).send({ refreshToken: u.refreshToken }).expect(204);
    await ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: u.refreshToken }).expect(401);
  });

  it('verifies email with a single-use token', async () => {
    const u = await registerUser(ctx);
    const msg = [...ctx.outbox].reverse().find((m) => m.to === u.email && m.template === 'email_verification');
    expect(msg).toBeDefined();
    await ctx.http().post(`${API}/auth/email/verify`).send({ token: msg!.data.token }).expect(200);
    await ctx.http().post(`${API}/auth/email/verify`).send({ token: msg!.data.token }).expect(400);
    const me = await ctx.http().get(`${API}/me`).set(auth(u)).expect(200);
    expect(me.body.data.emailVerified).toBe(true);
  });

  it('resets the password, signs out other sessions, and does not reveal unknown emails', async () => {
    await ctx.http().post(`${API}/auth/password/forgot`).send({ email: 'ghost@example.com' }).expect(200);

    const u = await registerUser(ctx);
    await ctx.http().post(`${API}/auth/password/forgot`).send({ email: u.email }).expect(200);
    const msg = [...ctx.outbox].reverse().find((m) => m.to === u.email && m.template === 'password_reset')!;
    await ctx.http().post(`${API}/auth/password/reset`).send({ token: msg.data.token, password: 'BrandNewPass99' }).expect(200);

    await ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: u.refreshToken }).expect(401);
    await ctx.http().post(`${API}/auth/login`).send({ email: u.email, password: u.password }).expect(401);
    await ctx.http().post(`${API}/auth/login`).send({ email: u.email, password: 'BrandNewPass99' }).expect(200);
  });

  it('verifies a phone by OTP, limits attempts, then allows passwordless login', async () => {
    const u = await registerUser(ctx);
    const phone = '+251911000111';
    await ctx.http().post(`${API}/auth/otp/request`).set(auth(u)).send({ phone }).expect(200);
    const code = [...ctx.outbox].reverse().find((m) => m.to === phone)!.data.code;

    const wrong = code === '000000' ? '111111' : '000000';
    await ctx.http().post(`${API}/auth/otp/verify`).set(auth(u)).send({ phone, code: wrong }).expect(401);
    await ctx.http().post(`${API}/auth/otp/verify`).set(auth(u)).send({ phone, code }).expect(200);

    const me = await ctx.http().get(`${API}/me`).set(auth(u)).expect(200);
    expect(me.body.data).toMatchObject({ phone, phoneVerified: true });

    await ctx.http().post(`${API}/auth/otp/login/request`).send({ phone }).expect(200);
    const loginCode = [...ctx.outbox].reverse().find((m) => m.to === phone)!.data.code;
    const login = await ctx.http().post(`${API}/auth/otp/login/verify`).send({ phone, code: loginCode }).expect(200);
    expect(login.body.data.user.id).toBe(u.id);
  });

  it('locks an OTP after 5 wrong attempts', async () => {
    const u = await registerUser(ctx);
    const phone = '+251911000222';
    await ctx.http().post(`${API}/auth/otp/request`).set(auth(u)).send({ phone }).expect(200);
    const code = [...ctx.outbox].reverse().find((m) => m.to === phone)!.data.code;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await ctx.http().post(`${API}/auth/otp/verify`).set(auth(u)).send({ phone, code: wrong }).expect(401);
    await ctx.http().post(`${API}/auth/otp/verify`).set(auth(u)).send({ phone, code }).expect(401);
  });
});
