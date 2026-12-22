# Team

At most two specialists work at once. Each is a normal session in the sidebar: open it and talk to it any time.
Everyone shares this folder, so ownership is by path. Nobody but the Head of Engineering commits.

| Role | Handle | Model | Owns |
|---|---|---|---|
| Head of Engineering | (main) | Opus | `src/core`, `src/ui`, `src/audio`, `src/content` (except collectibles), docs, build, commits |
| Range & Gunfeel | `range-gunfeel` | Opus | `src/range/**` |
| Side Quests | `side-quests` | Opus | `src/quests/**`, `src/content/collectibles.ts` |
| Economy & QA | `economy-qa` | Sonnet | `scripts/**`, `tests/**`; proposes numbers in `src/content` |

Contracts live in `src/core/types.ts`. Design in `docs/DESIGN.md`. If a contract blocks you, message the Head of
Engineering; do not edit it.

Ports: main 5199, range 5201, quests 5202, QA 5203.
