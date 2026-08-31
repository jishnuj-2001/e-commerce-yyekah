# YYEKAH storefront design system (locked)

Reference for design boards and future implementation. Do not invent alternate chrome per page.

## Color (chrome only)

| Token | Value |
|-------|--------|
| paper | `#FFFFFF` |
| paper-muted | `#F5F5F5` |
| ink | `#0A0A0A` |
| muted | `#737373` |
| line | `rgba(0, 0, 0, 0.12)` |

Photography stays full color (indigo / handloom / lifestyle). Never grayscale product photos.

## Logo

- Light surfaces (nav, modals on paper): `public/brand/logo-ink.png`
- Dark surfaces (footer, hero overlays when needed): `public/brand/logo-white.png`
- Do not redraw the wordmark.

## Navigation

`Latest` · `Collections` · `Shop` · `About`  
Icons right: search · account · bag  
Announcement: two rotating lines (delivery + edition), fade — not marquee.

## Typography

- Display / titles: existing storefront serif (`font-serif`)
- UI / body: existing sans
- Large editorial titles, short supporting lines (Oshadi restraint)

## CTAs

- On dark photo: solid white fill, ink text, uppercase tracking
- On paper: solid ink fill, white text
- Secondary: text link or hairline outline — no pill clusters

## Drawers

- Bag and sign-in: right sheet desktop, bottom sheet mobile
- Backdrop dim; body scroll lock with scrollbar gutter compensation

## Page rhythm (Oshadi-inspired, YYEKAH original)

1. One hero photographic plane + one CTA  
2. Short story / craft band  
3. Product band (name + price)  
4. Optional values / materials band  
5. Sparse footer  

No stacked competing full-bleed heroes.

## IA

Selects / Originals: Shop filter only — not nav items, not collection magazines.

## Design board files

See `storefront-ui/designs/boards/` — one PNG per priority surface; same chrome on every board.
