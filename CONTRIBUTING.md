# Contributing to Argon

Thank you for helping build Argon, a quiet, monochrome, privacy-minded browser for Windows 11. Every kind of help counts: a typo fix, a clear bug report, a test, a design improvement, or a new feature. This guide gets you from "I'd like to help" to a merged pull request with as little friction as possible.

**Contents**
[Ways to help](#ways-to-help) · [Ground rules](#ground-rules) · [Quick start](#quick-start-5-minutes) · [Project map](#project-map) · [Finding something to work on](#finding-something-to-work-on) · [Making a change](#making-a-change) · [Standards](#standards) · [Tests](#tests) · [Pull requests](#pull-requests) · [Reporting bugs](#reporting-bugs) · [Suggesting features](#suggesting-features) · [Security](#security) · [AI-assisted contributions](#ai-assisted-contributions) · [License](#license)

---

## Ways to help

| You want to... | Do this |
|---|---|
| Report something broken | [Open a bug report](https://github.com/Jaimintrv21/ARGON_browser/issues/new/choose) |
| Suggest an idea | [Open a feature request](https://github.com/Jaimintrv21/ARGON_browser/issues/new/choose) and describe the problem first |
| Fix a bug or build a feature | Pick an [open issue](https://github.com/Jaimintrv21/ARGON_browser/issues), comment that you're taking it, then follow this guide |
| Improve docs or wording | Edit the file and open a pull request; no issue needed for small fixes |
| Add or improve tests | Always welcome; see [Tests](#tests) |
| Test a release on your machine | Run the [manual checklist](ALPHA_TEST_CHECKLIST.md) and report what you find |
| Report a vulnerability | **Not in a public issue.** See [Security](#security) |

## Ground rules

- Be kind and assume good intent. Everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md).
- Keep changes **small and focused**: one problem per pull request. Small pull requests get reviewed faster and break less.
- **Discuss first** for anything large (a new feature, a new dependency, a redesign, moving files around). Open or comment on an issue before writing code, so your effort is not wasted.
- Privacy and security are product features. Anything that sends data off the device must be opt-in, documented, and minimal.
- Never include secrets, tokens, personal data or other people's code you do not have the right to share.

## Quick start (5 minutes)

**You need:** Windows 11 (Argon is Windows-first), [Node.js 20 LTS](https://nodejs.org) and Git.

```bash
# 1. Fork the repo on GitHub, then clone your fork
git clone https://github.com/<your-username>/ARGON_browser.git
cd ARGON_browser

# 2. Install dependencies
npm ci

# 3. Run Argon
npm start

# 4. Run the checks
npm test
npm run lint:tokens
```

If `npm ci` fails, delete `node_modules` and try again; if it still fails, open an issue with the full error. Handy shortcuts for Windows users: `start.bat` runs the app and `test-alpha.bat` runs the tests.

Other scripts you may need: `npm run build:win` (build the installer into `dist/`), `npm run update:filters` (refresh the ad-blocking lists in `assets/filters/`) and `npm run sync:icons` (refresh the icon set).

> [!TIP]
> Keep your fork up to date: `git remote add upstream https://github.com/Jaimintrv21/ARGON_browser.git`, then `git fetch upstream && git switch main && git merge upstream/main` before you start new work.

## Project map

```text
src/
  main.js              main process: app state, tabs, Spaces, windows, IPC, downloads
  chrome.html/.js/.css the browser interface (sidebar, command bar, settings)
  preload-chrome.js    the bridge between the interface and the main process
  preload-page.js      script injected into every web page
  design-system/       tokens.css (colours, spacing, radii), components.css/js
  services/            tracking protection, extensions, passkeys, biometrics,
                       encrypted sync, handoff, MCP server, PDF tools, updates
tests/                 test scripts, run by npm test
scripts/               build and maintenance scripts
assets/                icons, fonts and artwork
docs/                  screenshots and documentation
```

How it fits together: the main process owns every tab as its own `WebContentsView` and each Space has its own session partition. The interface is a separate window that talks to the main process only through the preload bridge. Treat that boundary as a security line (see [Standards](#standards)).

## Finding something to work on

1. Look for issues labelled **`good first issue`** or **`help wanted`**.
2. The umbrella issue [#16](https://github.com/Jaimintrv21/ARGON_browser/issues/16) lists the current roadmap and links every planned fix. Older open issues are usually the most valuable to finish.
3. Read the issue completely. Most issues contain a checklist and a "done when" line; that is your definition of done.
4. **Comment on the issue** to say you are working on it. If you see no progress from someone for two weeks, feel free to ask whether you can take over.
5. Not sure where to start? Ask in the issue. A short question beats a wrong turn.

## Making a change

**1. Create a branch** from an up-to-date `main`. Use a short, descriptive name:

```bash
git switch -c fix/123-sidebar-icon-mode      # bug fix, with the issue number
git switch -c feat/split-view-ratio          # new feature
git switch -c docs/contributing-guide        # documentation
```

**2. Write the test first** when you fix a bug: add a test that fails because of the bug, then make it pass. For a new feature, add tests for the behaviour you are adding.

**3. Make the smallest change that solves the problem.** Avoid unrelated refactors, formatting churn and drive-by renames; they make review harder. If you spot something else, open a separate issue.

**4. Run the checks** before you push:

```bash
npm test
npm run lint:tokens
```

**5. Commit** with a clear message in the [Conventional Commits](https://www.conventionalcommits.org/) style: `type(scope): what and why`.

```text
fix(sidebar): keep the icon rail aligned in compact mode
feat(spaces): remember split ratio per Space
docs: explain how to run a single test
test(permissions): cover denied camera requests
```

Common types: `fix`, `feat`, `docs`, `test`, `refactor`, `perf`, `chore`, `ci`. Explain *why* in the body when it is not obvious. Reference the issue in the body, for example `Fixes #123`.

**6. Push and open a pull request** against `main`. See [Pull requests](#pull-requests).

## Standards

### General
- Match the style of the surrounding code (naming, quotes, indentation). Do not reformat code you did not change.
- Prefer simple, readable code. Comment *why*, not *what*.
- No new dependency without discussing it in an issue first. Argon values a small install, low memory use and a short supply chain. Say what it costs (size, RAM, licence) and why the standard library or existing code is not enough.
- Support Windows paths and Windows 11 behaviour. Do not assume Unix paths.

### Design
- Argon is **monochrome**: black, white and neutral greys; the web page is the only colour on screen.
- All colours, spacing, radii and shadows come from the tokens in `src/design-system/tokens.css`. **Do not hard-code hex, `rgb()` or `hsl()` values** in the interface files. `npm run lint:tokens` fails if you do, and it also guards against the old purple theme returning.
- Reuse existing components and patterns from `src/design-system/` before inventing new ones. Read the [design system notes](DESIGN_SYSTEM.md).
- Test your change in the three layouts (expanded sidebar, compact rail, top tabs), in light and dark themes, and with *Reduce Animations* on.
- Keep it accessible: keyboard operable, visible focus, labelled controls, sensible contrast.

### Performance and memory
Argon's promise is a light browser. Before adding work to start-up or to every tab, ask whether it can be lazy, whether it can wait until the tab is used, and what it costs in memory. Include numbers in your pull request when you touch tab, view, or start-up code.

### Security and privacy
- The browser interface is **privileged**. Never trust anything that comes from a web page, a URL, a page title, a favicon, an imported file, a feed, or a sync file. Validate and escape it.
- IPC handlers must check who is calling and validate their arguments.
- Do not widen permissions (camera, microphone, location, file access, remote debugging, local servers) without a clear reason, an explicit user choice, and a test.
- Never log passwords, tokens, cookies, URLs from private tabs, or personal data.
- Features that open ports, send data to a server, or run helper programs must be **off by default** and documented.
- Be careful with any code that handles downloads, extensions, or external URLs; those are the common attack paths.

## Tests

- `npm test` runs the whole suite. It must pass before you open a pull request.
- Run one test file while you work: `node tests/<name>-test.js`.
- A bug fix without a test needs a short explanation of why a test is not possible.
- Some things only a real window can check (layout, animations, sign-in flows). Say in your pull request what you checked by hand and on which Windows version.
- The [manual checklist](ALPHA_TEST_CHECKLIST.md) lists what maintainers verify before a release.

## Pull requests

Open the pull request when it is ready for review; use a **draft** pull request if you want early feedback.

**Title:** same style as a commit message, for example `fix(sidebar): keep the icon rail aligned in compact mode`.

**Description should include:**
- What changed and why, in plain words.
- The issue it fixes (`Fixes #123`).
- How you tested it (commands you ran, and manual steps).
- Screenshots or a short recording for anything visual (before and after).
- Anything reviewers should look at closely, and anything you chose not to do.

**Checklist before you submit:**
- [ ] `npm test` and `npm run lint:tokens` pass
- [ ] I added or updated tests
- [ ] I updated docs and the README if behaviour changed
- [ ] No secrets, personal data, or unrelated changes in the diff
- [ ] The change is focused on one problem

**Review:** a maintainer will review when they can; there is no fixed deadline, so a polite nudge after a week is fine. Reviews are about the code, never the person. Expect questions and requests for changes; that is how everything gets better. Push follow-up commits to the same branch (no need to open a new pull request). Maintainers may squash your commits when merging, so write a good pull request title.

Your pull request may be closed if it is inactive for a long time with unaddressed feedback, or if it does not fit the project's direction. Either way, thank you for the effort.

## Reporting bugs

A good bug report gets fixed faster. Use the [bug report form](https://github.com/Jaimintrv21/ARGON_browser/issues/new/choose) and include:
- Argon version (Settings, About) and Windows version.
- Exact steps to reproduce, what you expected, and what happened instead.
- Screenshots, or the text of any error.
- Whether it happens in a clean Space or a private tab (helps rule out extensions and cookies).

Search existing issues first; add details to a matching issue instead of opening a duplicate. Never paste passwords, tokens or private page content.

## Suggesting features

Describe the **problem** you want solved before the solution; there may be a simpler fix. Explain who it helps, what you tried, and any alternatives. Features that add permanent memory use, tracking, or account requirements are unlikely to be accepted.

## Security

**Do not open a public issue for a vulnerability.** Report it privately through the repository's *Security* tab ("Report a vulnerability"), following [SECURITY.md](SECURITY.md). Give enough detail to reproduce it, and allow reasonable time for a fix before disclosing it. Reports made in good faith are welcome and will be credited if you wish.

## AI-assisted contributions

Using AI tools to help write code or docs is fine, with the same rules as any contribution: you are responsible for every line, you must understand and have tested it, and it must follow this guide. Do not submit large generated changes you have not reviewed, and do not paste generated text you cannot explain. Mention in the pull request if a tool wrote a significant part.

## License

Argon is released under the [MIT License](LICENSE). By contributing, you agree that your contribution is licensed under the same terms, and you confirm that you have the right to submit it. Bundled third-party material and its licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

Questions? Open an issue and ask. Welcome aboard.
