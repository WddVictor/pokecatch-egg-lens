# Underground macOS Installer Implementation Plan

**Goal:** Download a local macOS package from the extension, confirm once in Installer, and prepare the game version without Terminal.

**Architecture:** A Chrome extension page serves the locally built package and checks the Native Messaging host. The home-only package contains an official pinned Node runtime and the simulator. The host fetches only the requested official version on explicit setup; simulations stay in the existing offline sandbox.

- [x] Add tests for trusted setup navigation, no-save readiness checks and hash-verified bundle preparation.
- [x] Implement the extension setup page and native readiness protocol, preserving CLI and manual installations.
- [x] Build the account-specific package from allowlisted files; verify its home domain, bundled runtime, registration, Chrome download and native handshake. Report signing status and run the full suite.

Verification: 435 tests passed, 2 skipped. The arm64 package is unsigned and declares only the current-user home installation domain. Isolated Chromium downloaded identical package bytes from the game panel and connected to the extracted host using a temporary registration. The packaged runtime prepared the official v0.6.22 bundle and returned offline rewards from a synthetic save. The real user profile was not modified.
