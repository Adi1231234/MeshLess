# theme: palettes and light or dark

The page is drawn in one of six palettes, each in light and dark. The palette button in the list's
header opens a dialog with the mode (light, dark, or the computer's setting) and a card per
palette, each with a small drawing of the PC list in its colours. A choice redraws the page at
once and is kept in this browser (`localStorage`, key `meshless.appearance`, `{palette, mode}`).
The default is Navy (`navy`) following the computer's light or dark.

- **Navy** (`navy`, the default): slate greys under a navy accent.
- **Graphite** (`graphite`): pure greys, ink for the accent. Radix Colors `gray` (MIT).
- **Paper** (`paper`): ink on warm paper, rust accent. Flexoki by Steph Ango (MIT).
- **Sage** (`sage`): green-tinted greys, jade accent. Radix Colors `sage` (MIT).
- **Clay** (`clay`): sand greys, terracotta accent. Radix Colors `sand` (MIT).
- **Gruvbox** (`gruvbox`): retro cream and brown (morhetz/gruvbox, MIT/X11).

## How it works

- `palettes/<id>.css`: one file per palette, a light block (`[data-theme="<id>"]`) and a dark one
  (`:root.dark[data-theme="<id>"], :root.dark [data-theme="<id>"]`). Navy also takes `:root`, so an
  unknown name is drawn in it. Every palette sets the same tokens: `surface`, `card`, `border`,
  `ink`, `muted`, `faint`, `accent`, `accent-soft`, `on-accent`, `overlay`, `overlay-line`,
  `danger`, `success`, and the dark band: `band`, `band-ink`, `band-accent` (the screen view's
  backdrop and its connecting overlay).
- The page's CSS uses those tokens as they are (`var(--color-ink)`), so it never writes a colour
  of its own; the screen view's connecting overlay points `--color-accent` and `--color-on-accent`
  at the band's. The remote screen's picture is never tinted.
- `boot.js`: a classic script in `<head>`, so the first paint is already in the choice. It puts
  `data-theme`, `data-mode` and the `dark` class on `<html>`, keeps the choice, follows the
  computer's setting, and turns transitions off for the moment of a change.
- `switcher.js` (+ `dialog.js`, `palettes.js`, `switcher.css`): the button and the dialog. A pick
  is sent to `boot.js` as an `appearance` event. `browser-bar.js`: a phone's browser bar takes the
  page's colour, a classic script in `<head>` after the style sheets, so it is right from the first paint.

## Contrast

Every value was set for WCAG 2.2 AA: text 4.5:1 on every surface it sits on (page, card, dialog,
a pressed choice's tint), ink 7:1, the accent 3:1 against the page as a fill. `on-accent` is the
text on any strong fill: the accent, a pressed toggle and the danger button (`danger`), 4.5:1 on
each; `danger` is also text, 4.5:1 on the card and the page. A new palette sets
every token in both blocks, joins `palettes/index.css` and the list in `palettes.js`, and is
checked against the same pairs.
