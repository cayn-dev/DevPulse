# DevPulse roadmap and release readiness

## Current release status

- Latest published desktop release: **0.5.0**.
- Stable **v1.0 is not released**. The readiness PR remains open in draft while live services and Windows distribution are verified.
- Current work branch: `codex/devpulse-shared-workspace-readiness`.
- Current preview: [DevPulse on Vercel](https://devpulse-gom240wwl-iacopoferrieri9-1139s-projects.vercel.app/). It is a protected preview, not production.

## Implemented in the workspace

- OLED-black desktop shell, grouped navigation, responsive layouts, keyboard search, project overview, tasks, activity, deployments, settings, and integration guides.
- Local project management, file browsing/editing, search, Git status/diff and supported Git operations, terminal commands scoped to a selected project, and VS Code handoff.
- One project-scoped DevPulse conversation that can continue through connected Codex, Claude Code, and compatible Cursor Agent runtimes. Switching agents asks first; the confirmed recent transcript is sent with the next message. Native provider histories stay separate.
- DevPulse AI provider configuration and shared-chat integration. Provider keys are not embedded in frontend assets or installers.
- GitHub account and repository views, local favorites/collections, tasks and local automation definitions.
- Vercel project, environment, deployment, and build-log views with confirmation on supported write actions.
- Backend, desktop and gateway tests, frontend lint/build, and a Windows CI installer-build job.
- Release preparation scripts, checksums, online and offline installers, and portable ZIP packaging.

## Evidence from the current revision

- The frontend production build passed locally after the latest interface/documentation edits.
- On commit `59f808c`, GitHub Actions completed successfully: backend tests, frontend lint/build, desktop and gateway tests, Windows installer build, artifact verification, and artifact upload all passed: [workflow run](https://github.com/cayn-dev/DevPulse/actions/runs/53185362153).
- The Vercel preview from `59f808c` reached READY. Vercel authentication is required to open it.
- A local adapter smoke check connected Codex through DevPulse and discovered two models; it sent no prompt. Claude Code is installed, but DevPulse reports `setup_required` even though the normal terminal reports a login. Complete or verify Claude sign-in from DevPulse so the app can use the user-profile session.
- Cursor Agent CLI is installed in the user profile and `agent acp --help` responds. Cursor authentication and live prompts/handoffs are still unverified.
- Published release remains 0.5.0. No v1.0 tag or release exists.

## Required before stable v1.0

1. **Restore and verify DevPulse Accounts.** Supabase project `DevPulse Accounts` is paused. Resume it in the Supabase dashboard, then verify email delivery, signup code, login, recovery, Google OAuth, and GitHub OAuth end to end. Apple remains disabled by the owner's choice.
2. **Verify coding agents on Windows.** Codex connects through DevPulse and reports two models, but no prompt has been sent. Claude Code needs sign-in verified from DevPulse because its adapter reports `setup_required`. A local comparison confirmed that the regular shell's reported login depends on an inherited environment credential; DevPulse intentionally strips provider environment credentials and expects the official CLI profile login. Cursor Agent CLI `2026.12.29-c9d2c23` is installed and `agent acp --help` responds, but Cursor authentication and live prompts/handoffs are unverified. Verify connect, send, resume, interrupt, and cross-provider context confirmation.
3. **Verify external actions with authorized test resources.** Exercise GitHub repository reads/writes and Vercel deployment/environment actions, including denied permission, cancellation, and secret redaction states. Do not treat simulated responses or unit tests as live provider evidence.
4. **Finish Windows distribution.** Current direct EXE installers are unsigned; Windows can warn or block them. Do not tell users to disable security. The owner's selected final path is Microsoft Store: reserve the app identity, build the matching package, test clean install/update/uninstall, and submit for Microsoft's certification. The package is not published until those steps pass.
5. **Cut and document the release.** After the checks above, bump version and changelog, run the full release pipeline, verify assets and hashes, publish v1.0.0, and retain prior releases.

## Deferred beyond v1.0

- Apple sign-in until the owner elects to enroll in Apple Developer and provides the required provider configuration.
- GitHub App migration for least-privilege private-repository access; the current personal-token connection may grant broader access.
- Long-range activity/contribution analytics until the source data and calculation coverage are defined.
- Remote automation triggers, teams, billing, and cross-device project-file synchronization.
