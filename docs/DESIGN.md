# Glastra Design System

## Direction

**Cherry Blossom Pink + Modern Glass + Pixel Art.**
Inspired by Minecraft's Cherry Grove: warm whites, misty pinks, branch browns and restrained moss greens. The product should read as a polished desktop application, not a community wrapper.

## Palette

| Token | Hex | Usage |
| --- | --- | --- |
| `cream-100` | `#FAF6F1` | app background base |
| `cream-50` | `#FDFBF9` | raised surfaces, text areas |
| `ink-900` | `#2B2226` | primary text |
| `ink-600` | `#67545B` | secondary text |
| `ink-400` | `#9B868D` | tertiary labels |
| `blossom-100` | `#FDEAF0` | soft pink fills |
| `blossom-300` | `#F4B6C9` | illustration petals |
| `blossom-500` | `#D96C92` | accent, focus, active markers |
| `blossom-700` | `#9E3D61` | pink text on light surfaces |
| `wood-500` | `#956B54` | tree trunk, warmth |
| `wood-700` | `#5D3F30` | brown text |
| `moss-500` | `#789A68` | creeper, success / ready |
| `moss-700` | `#4A6342` | green text |

Primary CTA uses a deeper cherry gradient (`#C5547B → #A94064`) with white text for contrast. Pink is never used for long body copy.

## Typography

- Display / body: platform-native UI fonts (`Segoe UI Variable`, `PingFang SC`, `Microsoft YaHei UI`) for crisp Chinese and English text.
- Pixel accent: **Silkscreen** for version numbers, kickers, small English labels and badges. It is never used for paragraphs or Chinese body text.
- Headings use tight tracking (`-0.025em` to `-0.035em`) and a 650–700 weight.

## Glass recipe

```css
background: linear-gradient(155deg, rgba(255,255,255,.82), rgba(255,247,250,.56));
border: 1px solid rgba(255,255,255,.9);
box-shadow: 0 18px 44px -30px rgba(91,52,66,.32), inset 0 1px 0 rgba(255,255,255,.9);
backdrop-filter: blur(22px) saturate(1.12);
```

Blur is limited to the sidebar, hero, dialogs and a few floating surfaces. Cards over flat sections use solid translucent white (`soft-panel`) to protect text contrast and performance.

## Composition

- Warm radial washes: pink top-right, moss bottom-left, subtle 26 px pixel grid masked toward the content.
- Very low-opacity SVG noise (≈4.5%) prevents flat digital gradients.
- One large pixel-art cherry grove scene anchors the home hero; pixel creeper avatar and blossom marks recur as small motifs.
- Sidebar: 232 px, glass, active item gets a white/pink gradient and a 3 px blossom indicator.
- Content max width 1180 px; 8 px spacing rhythm; 24–28 px panel radii.
- Titlebar is 48 px, frameless on Windows/Linux, native traffic lights on macOS.

## Motion

- Page enter: 320 ms fade/8 px rise.
- Hover/press: 140–200 ms; primary button lifts 1 px on press.
- Petals drift slowly (8–18 s, alternating) in the hero and background.
- All motion is disabled by the in-app switch or `prefers-reduced-motion`.

## Pixel art rules

- Draw on an 8/16 px logical grid with `shape-rendering="crispEdges"`.
- Keep the palette small and let silhouettes do the work.
- Pixel elements are accents; do not pixelate UI text, controls or icons.
- Creeper motif is friendly and small-scale, never a giant wallpaper.

## Accessibility

- Text contrast uses ink-600 or darker on cream; pink-700 for pink text.
- Focus-visible: 2 px blossom ring with 2 px offset.
- Window controls, icon buttons and nav have explicit accessible names.
- Dialogs trap focus and restore it on close; Escape closes.
- Reduced-motion support is built in.
