# Maestro flows (Android)

| Flow                                  | What it covers                                                 |
| ------------------------------------- | -------------------------------------------------------------- |
| `register-to-login-test.yaml`         | Registration → login screen                                    |
| `customer-training-session-test.yaml` | Login → join training → complete all exercises → leaderboard   |
| `onboarding-test.yaml`                | Register → login → onboarding (all 6 steps) → profile → logout |
| `logout-test.yaml`                    | Login → logout → back / restart do not restore the session     |

## Running locally

1. Start PostgreSQL and seed the e2e fixtures:
   `DATABASE_URL=... pnpm --filter @repo/db db:deploy && DATABASE_URL=... pnpm --filter @repo/db db:seed:e2e`
2. Start the backend against that database (`pnpm dev:backend`).
3. Start an Android emulator and run the app (`pnpm dev:mobile`), with `EXPO_PUBLIC_API_URL`
   pointing at the backend (`http://10.0.2.2:3001` from the emulator).
4. `pnpm --filter mobile test:e2e-mobile`

These flows are not part of CI: an Android emulator on GitHub-hosted runners is slow and costly.
`customer-training-session-test.yaml` needs a freshly seeded database, because the customer can join
the seeded training only once.

`subflows/` holds shared steps (`logout.yaml`, `ensure-logged-out.yaml`); `config.yaml` limits
`maestro test .maestro/` to the top-level flows. Every flow starts by logging out a session left by
a previous flow. `onboarding-test.yaml` uses a fresh email per run, so it does not need a re-seeded
database.
