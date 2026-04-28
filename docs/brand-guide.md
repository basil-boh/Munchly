# Munchly Brand Guide

A reference for keeping the Munchly brand consistent across the app, marketing, social, and packaging. The palette and tone here are taken directly from the in-app design system — when in doubt, mirror the app.

---

## 1. The brand in one line

> **Munchly turns home kitchens into businesses, and neighborhoods into menus.**

A two-sided marketplace connecting home-based food businesses (HBBs) with the people who want to eat from them. Every brand decision should serve one of two stories:

- **For home chefs:** "Turn your cooking into income."
- **For eaters:** "Discover food you can't get anywhere else."

---

## 2. Personality & vibe

Munchly should feel like the warm corner kitchen of a friend who happens to cook better than any restaurant nearby. Not corporate. Not foodie-elitist. Not a faceless delivery app.

| We are                  | We are not                          |
| ----------------------- | ----------------------------------- |
| Warm, neighborly, human | Cold, polished, corporate           |
| Playful, a little cheeky | Stiff, formal, salesy              |
| Homemade, hand-crafted  | Industrial, mass-produced           |
| Confident and direct    | Hedging, jargon-heavy               |
| Local and rooted        | Generic, global, anywhere-feeling   |

**Voice cues:** short sentences, verbs first, no buzzwords. "Cook. Sell. Earn." beats "Empower your culinary journey."

---

## 3. Color palette

All values are pulled from the live app. Use them exactly — don't eyeball "close enough" oranges.

### Primary

| Role            | Hex       | Where it lives in the app                                |
| --------------- | --------- | -------------------------------------------------------- |
| **Munchly Orange** | `#F26B38` | Primary buttons, chat bubbles, sell-tab primary actions |
| **Ember Red**      | `#A93702` | Accent text, checkout headers, deep-press states       |
| **Alert Red**      | `#C62828` | Seller dashboard accents, revenue gradients, callouts  |
| **Signal Red**     | `#DC2626` | Destructive actions, urgent warnings                   |
| **White**          | `#FFFFFF` | Primary surface — the canvas everything sits on        |

### Warm neutrals (the "cream" system)

These are what give Munchly its homey, non-clinical feel. Always prefer these over pure grays.

| Role           | Hex       | Use                                              |
| -------------- | --------- | ------------------------------------------------ |
| **Ink**        | `#201A18` | Headings, primary text (a warm near-black)       |
| **Body**       | `#58423A` | Body copy, secondary text (a warm brown)         |
| **Cream**      | `#FFF7F5` | Page backgrounds, card backgrounds               |
| **Peach Mist** | `#F8EBE7` | Subtle dividers, hover states, inactive chips    |
| **Sand**       | `#FEF1ED` | Banner backgrounds, info callouts                |

### Usage ratios

A healthy Munchly composition is roughly:

- **70%** White / Cream
- **20%** Ink + Body text
- **10%** Orange + Red accents (button, badge, highlight — never a full background)

Orange is a seasoning, not a sauce. If a screen or post feels orange-heavy, pull back.

### Don't

- Don't use pure `#000` for text — use Ink (`#201A18`).
- Don't use cool grays (`#888`, `#ccc`) — they fight the warm palette.
- Don't put Orange on Red or Red on Orange. They're a family but not a duo.
- Don't introduce new accent colors (purple, blue, etc.) without a system reason.

---

## 4. Typography

The app currently ships with system fonts plus `SpaceMono` for monospace. For brand and marketing work:

- **Headings** — a warm, slightly rounded sans (e.g. *Inter*, *Manrope*, *Plus Jakarta Sans*). Bold, tight tracking, sentence case.
- **Body** — same family, regular weight, generous line-height (1.4–1.6).
- **Display / hero** — okay to use a hand-set or slightly playful display face for big marketing moments (packaging, posters), but keep it rare.
- **Avoid** — serifs (too restaurant-y), condensed fonts (too sporty), and ALL CAPS body copy.

Hierarchy through **size and weight**, not color. Color is reserved for accent.

---

## 5. Logo & mascot

Assets live in `assets/icon/` and `assets/images/`:

- `MunchlyIcon.png` — app icon (orange on white).
- `munchly-mascot.png` / `munchly-mascot-waving.png` — the Munchly character, used for friendly, expressive moments (empty states, onboarding, social).
- `munchly-title-mascot.png` — wordmark + mascot lockup.

Rules:

- Always give the mark generous whitespace (at least the height of the "M" on every side).
- Don't recolor the mascot. Don't rotate, stretch, or add drop shadows.
- The mascot is for warmth and personality — use it where a brand would normally be too stiff. Don't use it on legal, billing, or error UI.

---

## 6. Shape & layout language

Pulled from the app's actual styling:

- **Border radius** — default to `12–16px` for cards and buttons. Pills (`9999`) for tags and small CTAs. Avoid sharp corners.
- **Shadows** — soft, low-opacity, warm-tinted (shadows in the app use `#201A18` not pure black).
- **Spacing** — generous. Lean into whitespace. Munchly should never feel cramped.
- **Photography** — natural light, top-down or 3/4 angle, real homemade food on real plates. Avoid glossy stock-photo styling.

---

## 7. Voice & writing examples

### CTAs

| Use                            | Don't use                          |
| ------------------------------ | ---------------------------------- |
| Order now                      | Click here to purchase             |
| Start selling                  | Onboard as a vendor                |
| Discover home chefs near you   | Browse our marketplace             |
| Turn your kitchen into income  | Monetize your culinary skills      |

### Tagline options (pick contextually)

- *Homemade food, from people who live nearby.*
- *Your kitchen. Your business.*
- *Cook. Sell. Earn.*
- *Real food. Real people. Real local.*

### Instagram bio template

```
Eat: homemade meals from local kitchens
Earn: sell your cooking from home
Tap below to join Munchly
```

---

## 8. Quick reference (copy-paste palette)

```
Munchly Orange   #F26B38
Ember Red        #A93702
Alert Red        #C62828
Signal Red       #DC2626
White            #FFFFFF
Ink              #201A18
Body             #58423A
Cream            #FFF7F5
Peach Mist       #F8EBE7
Sand             #FEF1ED
```
