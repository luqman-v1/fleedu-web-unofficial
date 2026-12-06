# Security

This is an unofficial web client for Fleedu. It is not affiliated with Fleedu.

Before using it with real parent accounts:

- Serve it over HTTPS behind a reverse proxy that enforces HSTS, CSP, `frame-ancestors`, rate limits, and request body limits.
- Verify that the Fleedu API enforces parent-child ownership for `student_id`. The app forwards the value without a local check.
- Verify the upstream OTP attempt policy. The app has no local attempt counter or lockout.
- Keep `data/sessions.sqlite` and `.env` out of version control and restrict file access. The SQLite file contains access and refresh tokens.
- Run a dependency audit for the exact versions in `bun.lock` before deployment.

Do not commit session databases, access tokens, refresh tokens, or `.env` files. The repository `.gitignore` excludes `data/`, `.env`, `.env.*`, `build/`, `.svelte-kit/`, and `node_modules/`.
