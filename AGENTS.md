# Instructions for coding agents

`AGENTS.md` is the entry point for every coding agent in the OpenSchola backend.

## Project

OpenSchola is a web app (PWA) for students of THPT Chuyên Lương Văn Chánh. Students run it; it is not an official channel of the school. The MVP covers a class space (news, documents, timetable, exams), clubs and exam teams, a private gradebook, and public pages.

| Repository | Owns |
| --- | --- |
| [schola-portal-api](https://github.com/sciencelab-ltd/schola-portal-api) | FastAPI backend and background worker |
| [schola-portal-web](https://github.com/sciencelab-ltd/schola-portal-web) | React PWA served by Nginx |
| [schola-portal-infra](https://github.com/sciencelab-ltd/schola-portal-infra) | PostgreSQL 18, SeaweedFS and the shared Docker network |

Rules that hold in all three repositories:

- **No real student data** in code, fixtures, logs, issues or screenshots. Use invented data until the school approves the pilot and parents consent.
- **The gradebook is end-to-end encrypted.** Grades are encrypted on the student's device. The server stores ciphertext and wrapped keys only; no role, including Admin, can read grades. Never send a passkey PRF result, a rescue code or a plain grade to the server, and never log one.
- **Check permission on every record**, including in search and file downloads. A role is valid only inside its own group (class, club or team).
- **Push notifications say only that there is news.** The content is shown after the app opens.
- **Reuse before building.** Prefer the current stack and maintained open source over new code or new services.

## Before you change something

1. Run `git status --short` and leave work outside your task untouched.
2. Read the guide for the task and the code it touches, including its callers.

| Task | Read |
| --- | --- |
| Python, FastAPI, API contracts, settings | [Python and FastAPI conventions](.agents/python-fastapi-conventions.md) |
| Tests, fixtures, coverage | [Testing guidelines](.agents/testing-guidelines.md) |
| Branches, commits, releases | [Git conventions](.agents/git-conventions.md) |

## Working rules

- Keep HTTP validation and contracts in `app/api/` and `app/schemas/`, business behavior in `app/services/`, settings and shared infrastructure in `app/core/`.
- Planned libraries: SQLAlchemy 2, Alembic, psycopg, Procrastinate, pwdlib, pywebpush, SQLAdmin, nh3. Add each one with the first feature that needs it. Do not add Redis; the job queue runs on PostgreSQL.
- SQLAdmin is reachable only through an SSH tunnel, never through the public route.
- `scripts/verify.sh` is the default check. Report what you ran and what you could not check.
- Never put credentials in source, logs, fixtures or documentation. Tracked `.env.*` files hold defaults and placeholders only.
- Ask before pushing, opening a pull request, releasing, deleting data or changing an external system.
