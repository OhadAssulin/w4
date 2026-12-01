# Design system (from the Web4 demo)

Measured from the live demo's computed styles and screenshots
(captured 2026-12-01). In Phase 0, extract the full token set from the
Web4 source into `packages/ui/tokens.ts`. The values below are the starting point.

## Typography

- **UI font:** DM Sans (`"DM Sans", -apple-system, system-ui, "Segoe UI", sans-serif`), 16px base.
- **Display serif:** used for editorial moments ("One place.", "Quantum Weekly" app header). Identify the exact face from the source.
- Headings: 26px / weight 550. Sidebar items: title 15px semibold + 13px muted preview.
- Uppercase micro-labels with wide letter spacing ("SCOUT'S PICK", "A LITTLE EXTRA CAPABILITY").

## Color

| Token | Value | Use |
|---|---|---|
| `--ink` | `#25222c` | Primary text |
| `--ink-strong` | `#292630` | Headings |
| `--ink-muted` | `#534b5d` | Sidebar text, secondary |
| `--bg` | `#f7f5f2` | App background (warm off-white, also theme-color) |
| `--sidebar` | `#f1eff3` | Sidebar background |
| `--line` | `#e7e3e9` | Borders, dividers |
| `--accent` | muted purple (≈ `#6b5590`) | Active states, links, primary buttons ("Review mandate") |
| `--accent-soft` | light lavender | Own message bubbles, active chat row, app cards, selected chips |
| `--cta` | coral (≈ `#e8826f`) | Landing "Sign in" button |
| `--dark` | `#17131f` | Floating dark pill ("Open real workspace"), logo tile |

## Components to build first

1. Sidebar: logo, search (⌘K), New conversation, Pinned/Recent sections, Old Web, Agent Store, workspace switcher, avatar.
2. Conversation header: icon, title, participants, layout toggle (chat / split / app), shield.
3. Message: avatar + name + "Agent" badge + time; own messages in a lavender bubble on the right side, others in white bordered cards.
4. System line ("Scout joined the conversation").
5. App card: icon tile, title, summary, "Open app ↗".
6. Suggestion chips above the composer.
7. Composer: "Message everyone…", attach, mention, send.
8. App panel chrome: title + run / bookmark / comment icons.
9. Store card: avatar, "Agent" tag, name, description, scope, price, Details/Manage.
10. Budget meter + approval card.

## Principles

- Calm, warm and editorial, not "tech dashboard". Generous whitespace, 8–12px radii, hairline borders, almost no shadows.
- People and agents look equal in the timeline; agents are marked only by the small "Agent" badge.
- Apps feel like part of the conversation: same type and colors, framed by the panel.
