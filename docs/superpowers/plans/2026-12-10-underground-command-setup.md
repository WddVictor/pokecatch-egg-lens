# Underground Command Setup

- [x] Replace the manual fixed-bundle registration with a single command that derives the unpacked Chrome ID, uses local Node.js and preserves the managed bundle cache.
- [x] Replace the package download with a copyable setup command; remove the retired builder and document the active workflow. Keep the standalone CLI unchanged.
- [x] Verify the isolated native host and extension flow, then switch the existing user-level registration without touching game saves or Chrome settings.

Verification: 440 tests passed and 2 skipped. An isolated Chromium profile reached ready through the setup page without downloads or dialogs. The migrated Chrome native host reported ready with the unchanged existing game-script cache.
