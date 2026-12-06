# Security

This is an unofficial web client for Fleedu. It is not affiliated with Fleedu.

Before using it with real parent accounts:

- Serve it over HTTPS behind a reverse proxy that enforces HSTS, CSP, `frame-ancestors`, rate limits, and request body limits.
- Verify the upstream OTP attempt policy. The app has no local attempt counter for the OTP flow itself.
- Keep `data/sessions.sqlite` and `.env` out of version control and restrict file access. The SQLite file contains access and refresh tokens.
- Run a dependency audit for the exact versions in `bun.lock` before deployment.

Do not commit session databases, access tokens, refresh tokens, or `.env` files. The repository `.gitignore` excludes `data/`, `.env`, `.env.*`, `build/`, `.svelte-kit/`, `.tmp/`, and `node_modules/`.

## Owner mode

`ACCESS_MODE=owner` limits the app to a single person. It adds these controls:

- The owner key is compared with a constant-time hash comparison, and the account locks for 15 minutes after 8 failed attempts from one client address.
- The owner key must be at least 16 characters. Without it, owner mode stays disabled and the app falls back to normal OTP login.
- A short-lived `fl_gate` permission is issued only after the owner key is accepted. It gates the OTP request and verification endpoints, so a phone number is never sent to an unverified caller.
- Sessions carry a kind. The app pages and APIs require a session of kind `owner`; a plain OTP session is rejected while owner mode is active.
- Share links are random 24-byte tokens stored server-side with an expiry. Opening `/s/<token>` issues the owner's own session cookie, so a shared link grants exactly the owner's access and can be revoked from the owner page.

`OWNER_KEY` is a secret. Keep it out of version control, and do not reuse it for anything else. Rotate it by changing the environment variable and restarting; existing owner sessions keep working until they expire, so revoke them as well if rotation is meant to lock out an old holder.

## Notes on the audit findings

The `api/activities:student_id:missing-parent-child-binding` lead from the first audit pass is closed on the app side. `student_id` is now checked against the signed-in parent's own `profile.students` before it is forwarded upstream, so the client cannot select a child that does not belong to that parent. This does not prove how the upstream behaves; it removes the app's dependence on that behaviour.

The `auth/otp/verify-otp-unbounded-attempts` lead is unchanged. The OTP flow still has no local attempt counter, and the upstream policy is still unknown.
