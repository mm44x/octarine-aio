import { addHeroComboNode, State } from "../menu"
import { executeOrbwalk } from "../utils/orbwalker"

const COMBO_SPELLS = ["magnataur_shockwave", "magnataur_horn_toss", "magnataur_skewer"]
const COMBO_ITEMS = ["item_blink", "item_harpoon"]

const entry = addHeroComboNode("Magnus Combo", "npc_dota_hero_magnataur", 0)
entry.IconTint = false
entry.IconAspectRatio = 1

const comboEnabled = entry.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Magnus combo script",
	-1
)
const comboKey = entry.AddKeybind("Combo Key", "D", "Hold to execute Magnus combo")
const lockTargetEnabled = entry.AddToggle(
	"Lock Target During Combo",
	true,
	"If enabled, locks onto a single target hero when pressing the combo key. If disabled, targets the enemy closest to your cursor on each tick."
)
const comboRadius = entry.AddSlider("Target Search Radius", 800, 300, 1500)
const allySearchRadius = entry.AddSlider(
	"Ally Search Distance (Skewer)",
	1500,
	500,
	3000,
	0,
	"Radius to search for teammates to skewer the enemy towards"
)
const itemsSelector = entry.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, true])),
	"Toggle item usage in the combo"
)
const smartOrbWalkEnabled = entry.AddToggle(
	"Enable Smart Orb Walk",
	true,
	"Follow moving targets by cancelling attack backswing"
)
const smartOrbWalkStopCancel = entry.AddToggle(
	"Stop-to-Cancel Backswing",
	false,
	"Use STOP before moving during backswing cancel for crisper animation break on some heroes"
)
const comboSequenceGrid = entry.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true]))
)

const sleeper = new TickSleeper()
let lockedTarget: Nullable<Hero>
let lastComboTime = 0
let currentSetup: Nullable<"horn_toss" | "harpoon" | "shockwave" | "none">
let comboStep: "idle" | "setup" | "skewer" = "idle"

function resetMagnus(): void {
	sleeper.ResetTimer()
	lockedTarget = undefined
	lastComboTime = 0
	currentSetup = undefined
	comboStep = "idle"
}

State.OnValue(toggle => {
	if (!toggle.value) {
		resetMagnus()
	}
})
comboEnabled.OnValue(toggle => {
	if (!toggle.value) {
		resetMagnus()
	}
})

EventsSDK.on("GameEnded", resetMagnus)
EventsSDK.on("GameStarted", resetMagnus)

EventsSDK.on("PostDataUpdate", delta => {
	if (!State.value || delta === 0 || ExecuteOrder.DisableHumanizer) {
		return
	}
	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (
		hero === undefined ||
		!hero.IsValid ||
		!hero.IsAlive ||
		hero.Name !== "npc_dota_hero_magnataur"
	) {
		return
	}
	if (!comboEnabled.value || !comboKey.isPressed) {
		lockedTarget = undefined
		currentSetup = undefined
		comboStep = "idle"
		return
	}
	if (hero.IsChanneling || hero.IsStunned || hero.IsSilenced || hero.IsHexed) {
		return
	}

	const blink = hero.Items.find(
		item =>
			item.Name === "item_blink" ||
			item.Name === "item_swift_blink" ||
			item.Name === "item_overwhelming_blink" ||
			item.Name === "item_arcane_blink"
	)
	const blinkReady =
		blink !== undefined &&
		itemsSelector.IsEnabled("item_blink") &&
		blink.IsValid &&
		blink.Cooldown <= 0.1 &&
		hero.Mana >= blink.ManaCost

	const harpoon = hero.Items.find(item => item.Name === "item_harpoon")
	const harpoonReady =
		harpoon !== undefined &&
		itemsSelector.IsEnabled("item_harpoon") &&
		harpoon.IsValid &&
		harpoon.Cooldown <= 0.1 &&
		hero.Mana >= harpoon.ManaCost

	const shockwave = hero.GetAbilityByName("magnataur_shockwave")
	const hornToss = hero.GetAbilityByName("magnataur_horn_toss")
	const skewer = hero.GetAbilityByName("magnataur_skewer")

	const isShockwaveReady =
		shockwave !== undefined &&
		shockwave.IsValid &&
		!shockwave.IsHidden &&
		shockwave.Level > 0 &&
		shockwave.Cooldown <= 0.1 &&
		hero.Mana >= shockwave.ManaCost &&
		comboSequenceGrid.IsEnabled("magnataur_shockwave")

	const isHornTossReady =
		hornToss !== undefined &&
		hornToss.IsValid &&
		!hornToss.IsHidden &&
		hornToss.Level > 0 &&
		hornToss.Cooldown <= 0.1 &&
		hero.Mana >= hornToss.ManaCost &&
		comboSequenceGrid.IsEnabled("magnataur_horn_toss")

	const isSkewerReady =
		skewer !== undefined &&
		skewer.IsValid &&
		!skewer.IsHidden &&
		skewer.Level > 0 &&
		skewer.Cooldown <= 0.1 &&
		hero.Mana >= skewer.ManaCost &&
		comboSequenceGrid.IsEnabled("magnataur_skewer")

	const mousePos = InputManager.CursorOnWorld
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	const findNearestEnemy = (): Nullable<Hero> => {
		let found: Nullable<Hero>
		let minDist = Infinity
		for (let i = 0; i < heroes.length; i++) {
			const enemy = heroes[i]
			if (
				enemy.IsValid &&
				enemy.IsAlive &&
				enemy.IsVisible &&
				enemy.IsEnemy(hero) &&
				!enemy.IsIllusion
			) {
				const distToCursor = enemy.Position.Distance2D(mousePos)
				const distToHero = hero.Distance2D(enemy)
				if (
					distToCursor < comboRadius.value &&
					distToHero <= 1200 &&
					distToCursor < minDist
				) {
					minDist = distToCursor
					found = enemy
				}
			}
		}
		return found
	}

	let bestTarget: Nullable<Hero>
	if (lockTargetEnabled.value) {
		if (
			lockedTarget !== undefined &&
			(!lockedTarget.IsValid ||
				!lockedTarget.IsAlive ||
				!lockedTarget.IsVisible ||
				lockedTarget.IsIllusion)
		) {
			lockedTarget = undefined
			currentSetup = undefined
			comboStep = "idle"
		}
		if (lockedTarget === undefined) {
			lockedTarget = findNearestEnemy()
		}
		bestTarget = lockedTarget
	} else {
		const foundTarget = findNearestEnemy()
		if (foundTarget !== lockedTarget) {
			lockedTarget = foundTarget
			currentSetup = undefined
			comboStep = "idle"
		}
		bestTarget = foundTarget
	}

	if (bestTarget === undefined) {
		return
	}

	if (currentSetup === undefined) {
		if (isHornTossReady) {
			currentSetup = "horn_toss"
		} else if (harpoonReady) {
			currentSetup = "harpoon"
		} else if (isShockwaveReady) {
			currentSetup = "shockwave"
		} else {
			currentSetup = "none"
		}
	}

	if (sleeper.Sleeping) {
		return
	}

	let redirectionTarget: Nullable<Unit>
	let minAllyDist = Infinity
	const allySearch = allySearchRadius.value
	for (let i = 0; i < heroes.length; i++) {
		const ally = heroes[i]
		if (
			ally.IsValid &&
			ally.IsAlive &&
			ally !== hero &&
			!ally.IsEnemy(hero) &&
			!ally.IsIllusion
		) {
			const dist = hero.Distance2D(ally)
			if (dist <= allySearch && dist < minAllyDist) {
				minAllyDist = dist
				redirectionTarget = ally
			}
		}
	}
	if (redirectionTarget === undefined) {
		redirectionTarget = EntityManager.GetEntitiesByClass(Fountain).find(
			fountain => fountain.IsValid && !fountain.IsEnemy(hero)
		)
	}
	if (redirectionTarget === undefined) {
		return
	}

	if (isSkewerReady && skewer !== undefined && Date.now() - lastComboTime > 2000) {
		const setupType = currentSetup
		const setupAbility: Nullable<Ability | Item> =
			setupType === "horn_toss"
				? hornToss
				: setupType === "harpoon"
					? harpoon
					: setupType === "shockwave"
						? shockwave
						: undefined

		const setupReady =
			(setupType === "horn_toss" && isHornTossReady) ||
			(setupType === "harpoon" && harpoonReady) ||
			(setupType === "shockwave" && isShockwaveReady) ||
			setupType === "none"

		const castSetup = (abil: Ability | Item) => {
			if (setupType === "horn_toss") {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
					issuers: [hero],
					ability: abil.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
			} else if (setupType === "harpoon") {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: abil.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
			} else if (setupType === "shockwave") {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
					issuers: [hero],
					position: bestTarget.Position,
					ability: abil.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
			}
			comboStep = "skewer"
			sleeper.Sleep(GameState.InputLag * 1000 + abil.CastPoint * 1000 + 100)
		}

		const castSkewer = () => {
			const skewerRange = skewer.CastRange > 0 ? skewer.CastRange : 1200
			const skewerPos = hero.Position.Extend(
				redirectionTarget.Position,
				skewerRange
			)
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
				issuers: [hero],
				position: skewerPos,
				ability: skewer.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			lastComboTime = Date.now()
			comboStep = "idle"
			sleeper.Sleep(GameState.InputLag * 1000 + 1500)
		}

		if (comboStep === "idle") {
			if (!setupReady) {
				return
			}
			if (blinkReady && blink !== undefined) {
				const blinkPos = bestTarget.Position.Extend(
					redirectionTarget.Position,
					-150
				)
				if (hero.Distance2D(blinkPos) <= 1200) {
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
						issuers: [hero],
						position: blinkPos,
						ability: blink.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					comboStep = "setup"
					sleeper.Sleep(GameState.InputLag * 1000 + 100)
					return
				}
			}

			if (setupAbility !== undefined) {
				const castRange =
					setupAbility.CastRange > 0
						? setupAbility.CastRange
						: setupType === "horn_toss"
							? 275
							: 800
				if (hero.Distance2D(bestTarget) <= castRange) {
					castSetup(setupAbility)
					return
				}
			} else if (hero.Distance2D(bestTarget) <= 150) {
				castSkewer()
				return
			}
		}

		if (comboStep === "setup") {
			if (setupAbility !== undefined) {
				castSetup(setupAbility)
				return
			}
			comboStep = "skewer"
		}

		if (comboStep === "skewer") {
			castSkewer()
			return
		}
	}

	if (!isSkewerReady) {
		if (
			isHornTossReady &&
			hornToss !== undefined &&
			hero.Distance2D(bestTarget) <= 275
		) {
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: hornToss.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + hornToss.CastPoint * 1000 + 100)
			return
		}

		if (harpoonReady && harpoon !== undefined && hero.Distance2D(bestTarget) <= 800) {
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: bestTarget.Index,
				ability: harpoon.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 100)
			return
		}

		if (
			isShockwaveReady &&
			shockwave !== undefined &&
			hero.Distance2D(bestTarget) <= 1200
		) {
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
				issuers: [hero],
				position: bestTarget.Position,
				ability: shockwave.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + shockwave.CastPoint * 1000 + 100)
			return
		}
	}

	executeOrbwalk(hero, bestTarget, sleeper, {
		enabled: smartOrbWalkEnabled.value,
		stopToCancel: smartOrbWalkStopCancel.value
	})
})
