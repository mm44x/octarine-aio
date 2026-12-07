---
name: octarine-orders
description: "Use when making the hero act in Dota 2 (casting an ability, using an item, moving)."
---

# Acting in Dota 2

- Orders go through the hero: `hero.CastNoTarget(ability)`, `hero.CastTarget(ability, target)`,
  `hero.CastPosition(ability, position)`, `hero.MoveTo(position)` (search `ExecuteOrder` in `Dota2SDK`
  for the rest). Each returns the order (`ExecuteOrder`).
- Keep the order you sent and do not send another while its `Stage` is `EOrderStage.Queued` or
  `EOrderStage.Sent`: repeating an order every tick floods the order queue.
- Check first: the hero alive and not stunned or hexed (`CanBeCasted()` does not check that), the ability
  or item `CanBeCasted()`, the game running (`GameRules?.IsPaused === false`: no game rules counts as not
  running). Act on `PostDataUpdate` with a delta above zero.
- Find items by class (`hero.GetItemByClass(item_phase_boots)`) and abilities on the hero; names are the
  game's own (`item_phase_boots`).
