# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A zero-dependency, vanilla HTML/CSS/JS single-page application for tracking RPG character stats (health, sanity, inventory) for the tabletop RPG "Ilha de Sandora". All code runs directly in the browser — no build step, no npm, no framework.

## Running the App

Open `index.html` directly in a browser. There is no dev server, no build process, and no package manager. Edit `index.html`, `script.js`, or `style.css` and refresh the browser.

## Architecture

Three core files:
- **`index.html`** — Complete UI structure (health bar, sanity bar, character name, 6 item slots)
- **`script.js`** — All application logic (~544 lines, organized by comment sections)
- **`style.css`** — All styling with responsive breakpoints at 600px, 900px, and 1100px

### Data Flow

```
User Input (button / bar drag / contenteditable edit)
  → alterarValor() or item edit handlers
  → atualizarBarraVisual()   ← updates bar width, text, CSS classes
  → agendarVida/Sanidade()   ← debounced vibration + audio (1s delay, damage only)
  → salvarEstadoDebounced()  ← debounced localStorage save (300ms)
```

On page load: `carregarEstado()` restores all state from localStorage.

### Key `script.js` Sections

- **Config** (top): vibration constants and audio file reference (`dano_sofrido.mp3` — not in repo, audio silently fails)
- **`atualizarBarraVisual()`**: Sets bar width %, display text, and CSS classes for critical (≤5, >0 → blinking animation) and zero states
- **`alterarValor(tipo, delta)`**: Central mutation function; clamps to `[0, max]`, then calls visual update + save
- **`setupBarDrag()`**: Pointer Events drag handler that maps pointer X position to a value within the bar's range
- **`bindButton()`** + `startHold()`/`stopHold()`: Hold-to-repeat logic (300ms initial delay, 120ms repeat interval)
- **`agendarVida/Sanidade()`**: Schedule vibration/sound only on damage (negative delta), cancelled if value recovers before debounce fires; `fromBar: true` bypasses the damage-only gate
- **`salvarEstado()`**: Persists `{ vidaAtual, vidaMax, sanidadeAtual, sanidadeMax, nome, itens }` to localStorage
- **Items section**: Exactly 6 slots; `sanitizeTextForItem()` enforces 50-char max and strips line breaks on input/paste

### Naming Conventions

All code is in Portuguese: `vida` (health/life), `sanidade` (sanity), `nome` (name), `itens` (items), `agendar` (schedule/debounce), `atualizar` (update), `salvar` (save), `carregar` (load).

### State Object Shape

```js
{
  vidaAtual: number,
  vidaMax: number,
  sanidadeAtual: number,
  sanidadeMax: number,
  nome: string,
  itens: string[]  // always length 6
}
```

## Assets

Custom fonts (`Heartless.ttf`, `Punktype.ttf`) and images are loaded relative to `index.html`. The audio file `dano_sofrido.mp3` is referenced in `script.js` but absent from the repo — audio will fail silently.
