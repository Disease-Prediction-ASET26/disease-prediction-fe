---
name: Pocket Doc
description: A patient interface for symptom assessments and saved reports.
colors:
  background: '#f7f1e5'
  surface: '#fffaf1'
  text: '#193c2c'
  muted: '#4e6050'
  border: '#cbd4c0'
  accent: '#1b5139'
  accent-hover: '#123c2a'
  accent-contrast: '#ffffff'
  focus: '#3b8060'
  warning-background: '#fff6e0'
  error-background: '#fdecec'
  emergency-background: '#b3261e'
  urgent-background: '#fff1d6'
  dark-background: '#151816'
  dark-accent: '#a8d5a5'
typography:
  title:
    fontFamily: "'Pally', ui-sans-serif, system-ui, sans-serif"
    fontSize: 'clamp(32px, 3vw, 40px)'
    lineHeight: 1.2
  headline:
    fontFamily: "'Pally', ui-sans-serif, system-ui, sans-serif"
    fontSize: '20px'
    lineHeight: 1.5
  body:
    fontFamily: "'Pally', ui-sans-serif, system-ui, sans-serif"
    fontSize: '16px'
    lineHeight: 1.5
  caption:
    fontFamily: "'Pally', ui-sans-serif, system-ui, sans-serif"
    fontSize: '14px'
    lineHeight: 1.5
rounded:
  control: '9px'
  panel: '13px'
  form: '15px'
  landing-guide: '16px'
spacing:
  steps: '8px, 16px, 24px, 32px, 48px'
components:
  button-primary:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.accent-contrast}'
    rounded: '{rounded.control}'
    padding: '0 16px'
  button-primary-hover:
    backgroundColor: '{colors.accent-hover}'
  panel:
    backgroundColor: '{colors.surface}'
    rounded: '{rounded.panel}'
  field:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    rounded: '{rounded.control}'
    padding: '8px 16px'
---

# Pocket Doc design guide

## Overview

Use forest green, sage and warm ivory in light mode. Use dark neutral surfaces with green accents in
dark mode. A pocket and cross mark identifies Pocket Doc. Keep emergency guidance visible and do not
imply that an assessment is a diagnosis. Radix Themes uses the grass accent, sage neutral and medium
radius.

## Colors

Use green for navigation, selection and ordinary actions. Use warm backgrounds and borders to group
content. Use amber for warnings, red for errors and emergencies, and green for success. Retain the
meaning of these states in both light and dark mode.

`src/styles.css` defines the full light and dark palettes. Radix Themes provides its own scales.

## Typography

Use the self-hosted Pally family across headings, body copy and controls. Use the four type tokens
in `src/styles.css` for titles, headlines, body copy and captions. Use weights 400 and 500. The
public welcome scales the title up for its larger layout.

## Layout

The public home page has a full-width welcome and a simple header. The signed-in desktop shell has a
244px sidebar and a workspace up to 1320px wide. Narrow pages are at most 840px wide. At 900px and
below, the sidebar becomes a drawer and multi-column areas stack.
Use the 8px spacing steps for page margins, panels and groups. Small optical gaps and borders can
use half steps. Controls need at least a 44px touch target.

## Shapes

Controls, fields, panels and forms use the radii in the frontmatter. Badges are rounded. Buttons,
links and fields use a 3px focus outline with a 2px offset.

## Components

- **Buttons:** Use Radix Themes or the existing button classes. Primary actions use green; secondary
  actions use a surface and border. Keep disabled, hover and keyboard focus states visible.
- **Fields:** Text, email, date and select fields use a surface, border and 9px corners. Keep labels
  and useful hints adjacent to their controls. Use native controls where they already work well.
- **Navigation:** Links show a clear green active state. The profile in the sidebar opens account
  settings; theme and sign-out controls appear below it. The mobile drawer closes on Escape and
  returns focus to its trigger.
- **Panels and badges:** Panels group related content with a border. Radix badges convey status; use
  text as well as color to communicate meaning.
- **Loading:** Use quiet, static skeletons shaped like the content and announce loading to screen
  readers. Keep emergency guidance visible without waiting for decorative loading effects.
- **Figures:** Administrative counts use tabular numbers with a clear label and context.
- **Icons:** Use Lucide through the shared `Icon` component. Its icons use Lucide's 24px grid and a
  1.5px stroke. Icons beside text are decorative; give icon-only controls an accessible name.
- **Calendar:** Show dates with no available times as unavailable. Keep unknown availability
  distinct from zero. Keep the previous results labelled and unavailable while another month
  loads, and retain the panel's height. On narrow phones, let the calendar scroll sideways to keep
  day targets at least 44px wide.
- **Emergency guidance:** Keep the warning readable and immediate, with a clear emergency action.

## Interaction states

Use the shared hover and pressed colors for controls, links and selectable items. Keep the selected
color visible while a control is hovered, pressed or focused. Do not animate the size or position of
buttons, rows or their icons. Use the 3px focus outline for keyboard navigation and do not give
disabled controls an interactive hover state. Apply hover colors only when the primary input can
hover, so touchscreens do not retain them after a tap. Color changes and disclosure chevrons use the
shared 150ms transition; honor reduced-motion settings.

## Design rules

- Do maintain light and dark palettes together and check contrast in both.
- Do use plain, specific language and explain requirements where they affect the next step.
- Do keep the illustration entrance brief and honor `prefers-reduced-motion`.
- Don't delay or animate emergency instructions.
- Don't add repeated summaries, promotional claims or decorative cards that add no information.
