# Security policy

## Supported versions

Aether is pre-1.0 (`package.json` version `0.0.0`) and does not yet publish tagged releases.
Only the `main` branch is supported; there is no long-term support branch to backport fixes to.

## Reporting a vulnerability

Please report security issues privately rather than opening a public issue — use GitHub's
[private security advisory](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing/privately-reporting-a-security-vulnerability)
feature on this repository ("Security" tab → "Report a vulnerability").

Include, if known:

- The affected file(s) or dependency.
- Steps to reproduce, or a minimal example.
- The potential impact (e.g. what an attacker could do with it).

This is a client-side, browser-based project with no server component and no user accounts —
most realistic reports will concern a dependency (see `package.json`) or browser-API misuse
(e.g. camera/microphone permission handling in `input/hand/mediapipe/`) rather than a backend
vulnerability class. Still worth reporting privately first so a fix can land before public
disclosure.

## Scope

Aether requests camera access (for hand tracking, via MediaPipe Hands) and processes that video
stream entirely client-side — no video or tracking data is transmitted anywhere. If you find a
code path where that's not true, that's a security-relevant finding, not just a bug.
