# Codex Memoria brand assets

Logo delivered by the designer (Fiverr order, October 2026). These files are the source of truth; nothing here ships as is.

| Colour | Hex | Role |
| --- | --- | --- |
| Navy | `#132839` | Wordmark « CODEX », braces |
| Teal | `#1F979C` | Seahorse, « MEMORIA » |
| Slate | `#5E6E73` | Tagline |

## Files

| File | Use |
| --- | --- |
| `logo/logo-horizontal.svg` / `.png` | Full logo with tagline, light backgrounds |
| `logo/logo-horizontal-reverse.svg` / `.png` | Full logo with tagline, dark backgrounds |
| `logo/logo-vertical.png`, `logo/logo-vertical-reverse.png` | Stacked logo (PNG only: ask the designer for the SVGs) |
| `logo/mark.svg` / `.png` | Seahorse alone, colour |
| `logo/mark-navy.png`, `logo/mark-white.svg` / `.png` | Seahorse alone, one colour |
| `logo/mark-badge.svg` / `.png` | White seahorse in a navy disc: avatars, app and site icons |
| `presentation/` | Presentation boards and mock-ups from the delivery |

## Derived files

- `theme/codex-memoria/assets/images/logo.svg`: `logo/logo-horizontal.svg` without the tagline glyphs, with `ink` / `brand`
  classes instead of fixed fills, so the theme paints it from the active colour mode.
- `theme/codex-memoria/assets/images/mark.svg`: `logo/mark.svg` with the same classes.
- `content/media/site-icon.png`: `logo/mark-badge.svg` rendered at 512 px.
