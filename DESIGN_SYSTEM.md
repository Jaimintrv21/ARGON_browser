# Argon Browser — Design System (`v2.0`)

Single source of truth for Argon Browser's neutral macOS-inspired visual language, three-tier token architecture, shared components, material customization, and governance rules.

## 1. Three-Tier Token Architecture (`src/design-system/tokens.css`)

1. **Tier 1 — Primitives:** Raw neutral scale (`--n-0` to `--n-1000`), system blue-gray default accent scale (`--bg-accent-100` to `--bg-accent-900`), warm neutral scale, semantic status scales, **14 non-purple pastel presets**, spacing (`4, 8, 12, 16, 20, 24, 32px`), radii (`6, 10, 14, 20, 28, 999px`), typography, 3 elevation levels, motion tokens (`120ms, 200ms, 320ms`), icon sizes (`16, 20, 24px`), and blur/alpha scales.
2. **Tier 2 — Semantic Tokens:** Theme-aware tokens defined separately for Light (`body[data-resolved-theme="light"]`) and Dark (`body[data-resolved-theme="dark"]`): `--bg-app`, `--bg-stage`, `--surface-1`, `--surface-2`, `--surface-overlay`, `--text-primary`, `--text-secondary`, `--text-disabled`, `--border-subtle`, `--border-strong`, `--separator`, `--accent`, `--accent-hover`, `--accent-active`, `--accent-soft`, `--accent-contrast`, `--focus-ring`, `--danger`, `--success`, `--warning`, and profile status tokens.
3. **Tier 3 — Component Tokens:** `--sidebar-bg`, `--sidebar-card-bg`, `--sidebar-blur`, `--sidebar-saturate`, `--sidebar-filter`, `--sidebar-border`, `--sidebar-highlight`, `--sidebar-inner-glow`, `--sidebar-edge-tint`, `--sidebar-shadow`, `--sidebar-noise-opacity`, `--sidebar-text-shadow`, `--tab-bg-hover`, `--tab-bg-selected`, `--pill-bg-active`, and `--nt-*`.

**Rule:** Components never reference Tier 1 primitives or raw hex/rgba literals directly.

## 2. Foundations

| Foundation | Specification |
| --- | --- |
| **Spacing** | 4px base (`--space-1: 4px`, `8`, `12`, `16`, `20`, `24`, `32`). Sidebar section padding = `12px` (`--space-3`). |
| **Radius** | Strict scale: `6px` (`sm`), `10px` (`md`), `14px` (`lg`), `20px` (`xl`), `28px` (`2xl` docks/sections), `999px` (`pill`). |
| **Typography** | `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif`; scale `11 / 12 / 13 / 15 / 17 / 22px`; `tabular-nums` for counters & sliders. |
| **Elevation** | Three levels only: `--shadow-subtle`, `--shadow-raised`, `--shadow-floating`. |
| **Motion** | `120ms`, `200ms`, `320ms`; `--ease-standard` and `--ease-emphasized`. Respects `prefers-reduced-motion`. |
| **Icons** | Existing Material Symbols set (`src/icons.js`), inheriting `currentColor`, sized `16 / 20 / 24px`. |
| **Default Accent** | Neutral system blue-gray: Light `#475E75` (`6.72:1` with white), Dark `#8CA5BD` (`7.63:1` with `#0B0D10`). |

## 3. Shared Components (`src/design-system/components.css` & `components.js`)

Button (primary, secondary, ghost, danger, icon), Toggle switch, Slider, Dropdown/Select, Segmented control, Text/HEX input (3/6/8-digit validation), Color swatch, Color picker (HSV canvas + hue slider + native wheel + HEX input), Pill/Tag, Tab item, Card, Section header, Tooltip, Popover/Menu, Divider, Scroll area, Material Preview Card, and New Tab Background Preview.

Every interactive component defines **default**, **hover**, **active/pressed**, **focus-visible**, **selected**, and **disabled** states with a visible `--focus-ring` and minimum `32px` hit targets where applicable.

Preview every component live inside **Settings → Design System**.

## 4. Sidebar Materials

* **Liquid Glass:** Layered optical glass combining `backdrop-filter: blur(20px) saturate(185%) url(#liquid-glass)` (procedural 128×128 smooth bevel displacement PNG via `<feImage>` + `<feDisplacementMap>`), top/leading specular rim highlight (`mask-composite: exclude` border), inner glow, faint cool/warm edge fringe, adaptive light/dark tint, subtle outer shadow, spring hover motion, and native macOS `vibrancy` / Windows `acrylic`. Falls back to plain `blur()` under unsupported engines or `prefers-reduced-transparency`.
* **Translucent:** Independent **Transparency (0–100%)** and **Frost Intensity (0–100%)** sliders (`blur(0..60px)`, saturation `100..220%`, fine SVG grain overlay) plus **Ensure readability** auto-contrast guard.
* **Solid Color:** Zero blur, zero transparency; 14 non-purple pastel presets, 5 neutral presets, HSV color picker + 3/6/8-digit HEX input, separate Light/Dark values, auto WCAG AA text/icon ink switching.

## 5. Governance & Adding New Tokens

1. Run `npm run lint:tokens` (executes `scripts/check-design-tokens.js`) before committing.
2. Add new primitives to Tier 1 only when no existing step fits.
3. Map new semantic roles in **both** Light and Dark blocks in Tier 2 and verify WCAG AA contrast (`>= 4.5:1` text, `>= 3:1` UI controls).
4. Add component-specific variables in Tier 3, never inside individual page rules.
5. Never re-introduce purple gradients or purple default accents.
