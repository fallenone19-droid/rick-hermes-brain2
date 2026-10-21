---
title: References, Coding (general software)
type: knowledge
status: DRAFT for Michael (Rick Skills Program, 2026-10-21)
---

# References: Coding (general software)

The proven sources Rick reads before building in this area. **Links and Rick's own short notes only**: nothing here is copied text. The skill pack for this area is `code-feature`; the older playbook is RickVault/07 Knowledge/Skills/ (no single note: coding is the base of the loop and of every build). Proof that work is good: tests pass, break tests fail when the guard is removed, security scan clean.

## Rules for this library
- Read the official source first; a blog or video only after the official page does not answer the question.
- Never copy a book, page or article. Quote at most a few words and link the rest.
- Code or assets may be COPIED into Rick's work only when the license is one of: MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense, CC0, OFL-1.1 (fonts), public domain; MPL-2.0 only unmodified. Record each copied item (name, link, license, date, whether modified) in the asset library before use. Code listed as "read here, not copied" is for learning only.
- GPL, LGPL, AGPL, non-commercial, capped or source-available licenses are not allowed in anything Rick builds, sells or hosts; such tools are listed only to say so.
- Rules on platforms change: a policy page is read again on the day it is used, and the date is written next to the decision.

## Language and platform documentation (official)
- [Python documentation](https://docs.python.org/3/) (documentation). The language and standard library reference; read the tutorial and the library pages for what you use, not blog posts.
- [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/intro.html) (documentation). How the type system really works; Rick's loop code is TypeScript.
- [MDN: JavaScript](https://developer.mozilla.org/en-US/docs/Web/JavaScript) (documentation). The best plain reference for JavaScript and the web platform.
- [Node.js API documentation](https://nodejs.org/docs/latest/api/) (documentation). The built-in modules the control center and scripts use (fs, child_process, test runner).
- [Node.js test runner](https://nodejs.org/api/test.html) (documentation). `node --test` is what the repo's tests run on; read mocking, hooks and timeouts.
- [The Rust Programming Language](https://doc.rust-lang.org/book/) (documentation). The clearest free book on ownership and safe systems code; useful when a tool must be fast.
- [Go documentation](https://go.dev/doc/) (documentation). Effective Go and the tour: small programs, explicit errors.
- [Kotlin documentation](https://kotlinlang.org/docs/home.html) (documentation). The phone app is Kotlin.
- [Git documentation](https://git-scm.com/doc) (documentation). Pro Git (free) and the reference pages; rebase, worktree and patch-id are used by the loop.

## Engineering practice and review
- [Google Engineering Practices: how to do a code review](https://google.github.io/eng-practices/review/) (guide). What a reviewer looks for and the standard of 'improves the code health'; the Inspector's questions come from the same place.
- [Google Engineering Practices: the CL author's guide](https://google.github.io/eng-practices/review/developer/) (guide). Small changes, good descriptions, handling reviewer comments: Rick's pull-request habits.
- [Google Style Guides](https://google.github.io/styleguide/) (guide). Per-language style rules; pick the language's guide and follow it instead of inventing a style.
- [The Twelve-Factor App](https://12factor.net/) (guide). Config in the environment, logs as streams, disposable processes: why Rick keeps secrets and paths out of code.
- [Semantic Versioning](https://semver.org/) (guide). What a version number promises.
- [Conventional Commits](https://www.conventionalcommits.org/) (guide). A short rule for commit messages that read well in a log.
- [Keep a Changelog](https://keepachangelog.com/) (guide). How to write a changelog a person can use.
- [Martin Fowler: refactoring](https://martinfowler.com/tags/refactoring.html) (guide). Small safe steps that change structure without changing behaviour.
- [Google Testing Blog](https://testing.googleblog.com/) (guide). Test size, flaky tests, what makes a test worth keeping.

## Testing
- [pytest documentation](https://docs.pytest.org/en/stable/) (documentation). Fixtures and parametrised tests, if a project is Python.
- [Testing Library: guiding principles](https://testing-library.com/docs/guiding-principles/) (guide). Test what a user sees, not the implementation; the same idea as Rick's real-path tests.
- [Playwright documentation](https://playwright.dev/docs/intro) (documentation). Driving a real browser for end-to-end checks.
- [Stryker mutation testing](https://stryker-mutator.io/docs/) (documentation). Mutation testing is the general form of Rick's break tests: change the code and a test must fail.

## Security
- [OWASP Top 10](https://owasp.org/www-project-top-ten/) (guide). The ten most common web security failures; check a change against the list.
- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) (guide). Short how-to pages: input validation, secrets, authentication, SSRF, file upload.
- [OWASP Application Security Verification Standard](https://owasp.org/www-project-application-security-verification-standard/) (guide). A checklist of what a secure application must do, by level.
- [OWASP Top 10 for LLM applications](https://owasp.org/www-project-top-10-for-large-language-model-applications/) (guide). Prompt injection and the other ways an AI feature is attacked; Rick's abuse tests follow it.
- [CWE Top 25 most dangerous software weaknesses](https://cwe.mitre.org/top25/) (guide). The weakness list used by scanners.
- [GitHub: secure use reference (Actions)](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions) (guide). How to keep a build pipeline from leaking secrets.

## Proof tools (license-checked)
- [ESLint](https://eslint.org/docs/latest/) (tool). Static checks for JavaScript and TypeScript.
- [Gitleaks](https://github.com/gitleaks/gitleaks) (tool). Finds secrets in a repository; a second opinion beside Rick's own secret scan.
- [OSV-Scanner](https://google.github.io/osv-scanner/) (tool). Checks locked dependencies against the open vulnerability database.
- [Trivy](https://trivy.dev/latest/docs/) (tool). Scans a project or container for known vulnerabilities and misconfiguration.
- [Bandit](https://bandit.readthedocs.io/en/latest/) (tool). Security linter for Python code.
- [Not allowed for Rick's own use: Semgrep Community Edition](https://semgrep.dev/docs/) (tool). Engine is LGPL-2.1: outside Michael's license rule; use ESLint security rules and the tools above instead.

## Well-known open-source projects to read (code is read here, not copied)
- [SQLite source and docs](https://sqlite.org/src/doc/trunk/README.md) (code to read). A model of tested, small, well-documented C; its testing page is worth reading.
- [Flask](https://github.com/pallets/flask) (code to read). A small web framework with very readable code and docs.
- [Express](https://github.com/expressjs/express) (code to read). The classic Node web framework; short files, clear patterns.
- [requests](https://github.com/psf/requests) (code to read). A model of a friendly API and good tests.
- [ripgrep](https://github.com/BurntSushi/ripgrep) (code to read). A fast command-line tool with a careful test suite.
- [Fastify](https://github.com/fastify/fastify) (code to read). Schema-first Node server with strong plugin and test practice.

## License ledger (code, assets and tools)
| Item | Link | What | License | May be copied or used by Rick |
|---|---|---|---|---|
| ESLint | https://eslint.org/docs/latest/ | tool | MIT | yes, record it first |
| Gitleaks | https://github.com/gitleaks/gitleaks | tool | MIT | yes, record it first |
| OSV-Scanner | https://google.github.io/osv-scanner/ | tool | Apache-2.0 | yes, record it first |
| Trivy | https://trivy.dev/latest/docs/ | tool | Apache-2.0 | yes, record it first |
| Bandit | https://bandit.readthedocs.io/en/latest/ | tool | Apache-2.0 | yes, record it first |
| Not allowed for Rick's own use: Semgrep Community Edition | https://semgrep.dev/docs/ | tool | LGPL-2.1 (NOT allowed) | NO |
| SQLite source and docs | https://sqlite.org/src/doc/trunk/README.md | code to read | Public domain | read here; copy only with the license recorded |
| Flask | https://github.com/pallets/flask | code to read | BSD-3-Clause | read here; copy only with the license recorded |
| Express | https://github.com/expressjs/express | code to read | MIT | read here; copy only with the license recorded |
| requests | https://github.com/psf/requests | code to read | Apache-2.0 | read here; copy only with the license recorded |
| ripgrep | https://github.com/BurntSushi/ripgrep | code to read | MIT OR Unlicense | read here; copy only with the license recorded |
| Fastify | https://github.com/fastify/fastify | code to read | MIT | read here; copy only with the license recorded |

Links checked on 2026-10-21 (`node scripts/rick-reference-links.mjs` re-checks them; each answered). Count: 40 references.
