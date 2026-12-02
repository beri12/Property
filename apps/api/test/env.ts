// Test environment — applied before any app module is imported.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://estatex:estatex@localhost:5432/estatex_test';
process.env.JWT_ACCESS_SECRET = 'test-secret-test-secret-test-secret-0123456789';
process.env.NOTIFICATIONS_INLINE = 'true';
process.env.RATE_LIMIT_DISABLED = 'true';
process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
process.env.PUBLIC_WEB_URL = 'http://localhost:3000';
