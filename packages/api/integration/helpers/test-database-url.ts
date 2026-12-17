export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://testuser:testpassword@localhost:5434/fitmaster_test?schema=public";
