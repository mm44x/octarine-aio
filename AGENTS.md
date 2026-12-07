<!-- Made by the Octarine launcher from the script template and the SDK. -->

# mm44x AIO

An Octarine script for Dota 2: TypeScript that the launcher builds from this folder and the game
runs. The SDK's declarations are in `Dota2SDK/`; the entry is `index.ts` → `src/index.ts`.

- `src/menu.ts` makes the script's page in the menu (`Page`) and its master switch (`State`). Every
  feature imports both and returns early while `State.value` is false.
- `src/features/<name>.ts` holds one feature; `src/index.ts` imports each one. A file nothing imports is
  left out of the build.
- `scripts_files/translations/{en,ru,cn}.json` translate the menu: the key is the English text exactly as
  the code writes it.

# Rules for this script

- Nothing is imported from the SDK. Every class, enum and object it declares in `Dota2SDK/` is
  global: write `new Vector2()`, `EntityManager`, `MenuSDK.Canvas` directly. Functions of the scripting
  host (`fetch`, `readJSON`, `openLocalStorage`) are reached through `SharedSDK.`. Import only this
  project's own files, by relative paths.
- `Dota2SDK/` is generated: never edit it. `npm run update-sdk` replaces it with the latest.
- Look an API up in `Dota2SDK/**/*.d.ts` before using it: names differ between games, and a name that
  is not declared there does not exist. The TSDoc above a declaration says when and how to use it.
- Every source file must be reachable from `index.ts`; add a new feature's import to `src/index.ts`.
- Compute state on the tick (`PostDataUpdate`) and keep the draw events to drawing what it computed; reuse
  objects (`Vector2`, `Vector3`) instead of allocating them every frame.
- Code style: tabs, double quotes, no semicolons (Prettier); no default exports; `npm run lint`
  fixes the order of imports and the formatting.
- Before saying a change is done: `npm run check` (types, lint, circular imports,
  reachability) passes.
- A change that "does nothing" in game is usually a build that failed: the client keeps the previous
  build running and shows a notification. Fix the error, save, reload scripts.

## Skills

Read the skill before the work it names:

- `.agents/skills/octarine-assets/SKILL.md`: Use when a script reads its own files (images, JSON, translations) or keeps data between runs.
- `.agents/skills/octarine-assistant/SKILL.md`: Use when giving the in-game AI chat a tool, the game's state, instructions or notes from a script (MenuSDK.Assistant).
- `.agents/skills/octarine-dev-loop/SKILL.md`: Use when a change does not show in the game, a build fails, or before handing work back.
- `.agents/skills/octarine-drawing/SKILL.md`: Use when drawing anything (panels and text on the screen, shapes, markers above units) or projecting world positions to the screen.
- `.agents/skills/octarine-events/SKILL.md`: Use when subscribing to game events or deciding what runs per tick and what per frame.
- `.agents/skills/octarine-menu/SKILL.md`: Use when adding or changing the script's menu (pages, toggles, sliders, key binds, color pickers, dropdowns, translations).
- `.agents/skills/octarine-orders/SKILL.md`: Use when making the hero act in Dota 2 (casting an ability, using an item, moving).
- `.agents/skills/octarine-performance/SKILL.md`: Use when writing code that runs every frame or tick, or when the game stutters with the script on.
- `.agents/skills/octarine-sdk-surface/SKILL.md`: Use when looking for a class, global object, enum, event or method of the game's SDK, or when unsure whether an API exists.
