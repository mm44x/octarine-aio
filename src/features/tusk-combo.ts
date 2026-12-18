import { addHeroComboNode, State } from "../menu"
import { claimOrder } from "../utils/coordination"
import { executeOrbwalk } from "../utils/orbwalker"

const COMBO_SPELLS = [
	"tusk_walrus_kick",
	"tusk_snowball",
	"tusk_ice_shards",
	"tusk_tag_team",
	"tusk_walrus_punch",
	"tusk_drinking_buddies"
]

const COMBO_ITEMS = [
	"item_blink",
	"item_urn_of_shadows",
	"item_spirit_vessel",
	"item_medallion_of_courage",
	"item_solar_crest",
	"item_heavens_halberd",
	"item_orchid",
	"item_bloodthorn",
	"item_sheepstick",
	"item_nullifier",
	"item_shivas_guard",
	"item_phase_boots",
	"item_black_king_bar",
	"item_blade_mail",
	"item_dagon",
	"item_ethereal_blade"
]

const LINKEN_BREAKER_ITEMS = [
	"item_force_staff",
	"item_diffusal_blade",
	"item_disperser",
	"item_harpoon",
	"item_urn_of_shadows",
	"item_spirit_vessel",
	"item_heavens_halberd",
	"item_cyclone",
	"item_wind_waker",
	"item_rod_of_atos",
	"item_medallion_of_courage",
	"item_solar_crest",
	"item_dagon",
	"item_ethereal_blade",
	"item_nullifier",
	"item_orchid",
	"item_bloodthorn",
	"item_sheepstick",
	"item_abyssal_blade"
]

const DEFAULT_LINKEN_ENABLED: Record<string, boolean> = {
	item_force_staff: true,
	item_diffusal_blade: true,
	item_disperser: true,
	item_harpoon: true,
	item_urn_of_shadows: true,
	item_spirit_vessel: true,
	item_heavens_halberd: true,
	item_cyclone: true,
	item_wind_waker: true,
	item_rod_of_atos: true,
	item_medallion_of_courage: true,
	item_solar_crest: true,
	item_dagon: false,
	item_ethereal_blade: false,
	item_nullifier: false,
	item_orchid: false,
	item_bloodthorn: false,
	item_sheepstick: false,
	item_abyssal_blade: false
}

const entry = addHeroComboNode("Tusk Combo", "npc_dota_hero_tusk", 0)
entry.IconTint = false
entry.IconAspectRatio = 1

const comboEnabled = entry.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Tusk combo script",
	-1
)
const comboKey = entry.AddKeybind("Combo Key", "D", "Hold to execute Tusk combo")
const lockTargetEnabled = entry.AddToggle(
	"Lock Target During Combo",
	true,
	"If enabled, locks onto a single target hero when pressing the combo key. If disabled, targets the enemy closest to your cursor on each tick."
)
const comboRadius = entry.AddSlider("Target Search Radius", 800, 300, 1500)
const allySearchRadius = entry.AddSlider(
	"Ally Search Distance (Kick)",
	1500,
	500,
	3000,
	0,
	"Radius to search for teammates to kick the enemy towards"
)
const autoPullAllies = entry.AddToggle(
	"Auto Pull Allies to Snowball",
	true,
	"Automatically pull nearby allies into the snowball while gathering or rolling"
)
const snowballLaunchDelay = entry.AddSlider(
	"Snowball Launch Delay (s)",
	0.4,
	0.0,
	2.0,
	1,
	"Time to gather nearby allies before automatically launching snowball during combo"
)
const itemsSelector = entry.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(name => [name, true])),
	"Toggle item usage in the combo"
)

const linkenBreakerNode = entry.AddNode(
	"Linken Breaker",
	ImageData.GetItemTexture("item_sphere")
)
const linkenBreakerEnabled = linkenBreakerNode.AddToggle(
	"Enable Linken Breaker",
	true,
	"Automatically break Linken's Sphere and Mirror Shield with selected items before executing combo"
)
const linkenBreakerGrid = linkenBreakerNode.AddDynamicImageSelector(
	"Breaker Items Priority",
	LINKEN_BREAKER_ITEMS,
	new Map(
		LINKEN_BREAKER_ITEMS.map(item => [item, DEFAULT_LINKEN_ENABLED[item] ?? false])
	),
	false,
	"Order and toggle items to break Linken's Sphere / Mirror Shield"
)

const smartOrbWalkEnabled = entry.AddToggle(
	"Enable Smart Orb Walk",
	true,
	"Follow moving targets by cancelling attack backswing"
)
const smartOrbWalkStopCancel = entry.AddToggle(
	"Stop-to-Cancel Backswing",
	false,
	"Use STOP before moving during backswing cancel for crisper animation break"
)
const comboSequenceGrid = entry.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true]))
)

const sleeper = new TickSleeper()
const pullSleeper = new TickSleeper()
const pSDK = new ParticlesSDK()

let lockedTarget: Nullable<Hero>
let snowballStartTime = 0
let isComboSnowball = false
let isManualSnowball = false

function resetTusk(): void {
	sleeper.ResetTimer()
	pullSleeper.ResetTimer()
	lockedTarget = undefined
	snowballStartTime = 0
	isComboSnowball = false
	isManualSnowball = false
	pSDK.DestroyAll()
}

State.OnValue(toggle => {
	if (!toggle.value) {
		resetTusk()
	}
})
comboEnabled.OnValue(toggle => {
	if (!toggle.value) {
		resetTusk()
	}
})

EventsSDK.on("GameEnded", resetTusk)
EventsSDK.on("GameStarted", resetTusk)

function hasLocalHero(): boolean {
	return Boolean(
		LocalPlayer?.Hero?.IsValid && LocalPlayer.Hero.Name === "npc_dota_hero_tusk"
	)
}

function getItem(hero: Hero, name: string): Nullable<Item> {
	return hero.Items.find(item => item.IsValid && item.Name === name)
}

function hasSpellBlock(target: Hero): boolean {
	if (target.HasBuffByName("modifier_item_sphere_target")) {
		return true
	}
	const linken = target.GetBuffByName("modifier_item_sphere")
	if (
		linken !== undefined &&
		(linken.Ability === undefined || linken.Ability.Cooldown <= 0.1)
	) {
		return true
	}
	const sphereItem = target.Items.find(
		item => item.IsValid && item.Name === "item_sphere"
	)
	if (sphereItem !== undefined && sphereItem.Cooldown <= 0.1) {
		return true
	}
	const mirror = target.GetBuffByName("modifier_item_mirror_shield")
	return (
		mirror !== undefined &&
		(mirror.Ability === undefined || mirror.Ability.Cooldown <= 0.1)
	)
}

function getBreakerItem(hero: Hero, baseName: string): Nullable<Item> {
	if (baseName === "item_dagon") {
		return (
			getItem(hero, "item_dagon") ??
			getItem(hero, "item_dagon_2") ??
			getItem(hero, "item_dagon_3") ??
			getItem(hero, "item_dagon_4") ??
			getItem(hero, "item_dagon_5")
		)
	}
	if (baseName === "item_diffusal_blade") {
		return (
			getItem(hero, "item_diffusal_blade") ?? getItem(hero, "item_diffusal_blade_2")
		)
	}
	return getItem(hero, baseName)
}

function hasAvailableBreakerItem(hero: Hero): boolean {
	if (!linkenBreakerEnabled.value) {
		return false
	}
	for (let i = 0; i < linkenBreakerGrid.values.length; i++) {
		const itemName = linkenBreakerGrid.values[i]
		if (!linkenBreakerGrid.IsEnabled(itemName)) {
			continue
		}
		const item = getBreakerItem(hero, itemName)
		if (
			item === undefined ||
			!item.IsValid ||
			item.Cooldown > 0.1 ||
			hero.Mana < item.ManaCost
		) {
			continue
		}
		if (
			(itemName === "item_urn_of_shadows" || itemName === "item_spirit_vessel") &&
			item.CurrentCharges <= 0
		) {
			continue
		}
		return true
	}
	return false
}

function executeLinkenBreaker(hero: Hero, target: Hero): boolean {
	if (!linkenBreakerEnabled.value) {
		return false
	}
	const dist = hero.Distance2D(target)
	const isTargetImmune = target.IsMagicImmune || target.IsDebuffImmune

	for (let i = 0; i < linkenBreakerGrid.values.length; i++) {
		const itemName = linkenBreakerGrid.values[i]
		if (!linkenBreakerGrid.IsEnabled(itemName)) {
			continue
		}
		if (
			isTargetImmune &&
			itemName !== "item_heavens_halberd" &&
			itemName !== "item_abyssal_blade"
		) {
			continue
		}
		const item = getBreakerItem(hero, itemName)
		if (
			item === undefined ||
			!item.IsValid ||
			item.Cooldown > 0.1 ||
			hero.Mana < item.ManaCost
		) {
			continue
		}
		if (
			(itemName === "item_urn_of_shadows" || itemName === "item_spirit_vessel") &&
			item.CurrentCharges <= 0
		) {
			continue
		}
		const castRange = item.CastRange > 0 ? item.CastRange : 650
		if (dist > castRange) {
			continue
		}
		claimOrder()
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
			issuers: [hero],
			target: target.Index,
			ability: item.Index,
			queue: false,
			showEffects: true,
			isPlayerInput: false
		})
		sleeper.Sleep(GameState.InputLag * 1000 + 100)
		return true
	}
	return false
}

function executeItems(
	hero: Hero,
	bestTarget: Hero,
	isTargetImmune: boolean,
	targetHasSpellBlock: boolean
): boolean {
	const dist = hero.Distance2D(bestTarget)

	if (itemsSelector.IsEnabled("item_black_king_bar")) {
		const bkb = getItem(hero, "item_black_king_bar")
		if (bkb !== undefined && bkb.Cooldown <= 0.1 && dist <= 650) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: bkb.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 100)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_blade_mail")) {
		const bm = getItem(hero, "item_blade_mail")
		if (bm !== undefined && bm.Cooldown <= 0.1 && dist <= 650) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: bm.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 100)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_phase_boots")) {
		const phase = getItem(hero, "item_phase_boots")
		if (phase !== undefined && phase.Cooldown <= 0.1 && dist <= 900) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: phase.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (!isTargetImmune && !targetHasSpellBlock) {
		if (itemsSelector.IsEnabled("item_sheepstick")) {
			const hex = getItem(hero, "item_sheepstick")
			if (
				hex !== undefined &&
				hex.Cooldown <= 0.1 &&
				dist <= (hex.CastRange > 0 ? hex.CastRange : 800) &&
				!bestTarget.IsHexed &&
				!bestTarget.IsStunned
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: hex.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}

		if (
			itemsSelector.IsEnabled("item_bloodthorn") ||
			itemsSelector.IsEnabled("item_orchid")
		) {
			const sil = getItem(hero, "item_bloodthorn") ?? getItem(hero, "item_orchid")
			if (
				sil !== undefined &&
				sil.Cooldown <= 0.1 &&
				dist <= (sil.CastRange > 0 ? sil.CastRange : 900) &&
				!bestTarget.IsSilenced &&
				!bestTarget.IsHexed
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: sil.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}

		if (itemsSelector.IsEnabled("item_nullifier")) {
			const nulli = getItem(hero, "item_nullifier")
			if (
				nulli !== undefined &&
				nulli.Cooldown <= 0.1 &&
				dist <= (nulli.CastRange > 0 ? nulli.CastRange : 800)
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: nulli.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}

		if (itemsSelector.IsEnabled("item_heavens_halberd")) {
			const halberd = getItem(hero, "item_heavens_halberd")
			if (
				halberd !== undefined &&
				halberd.Cooldown <= 0.1 &&
				dist <= (halberd.CastRange > 0 ? halberd.CastRange : 650) &&
				!bestTarget.IsDisarmed
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: halberd.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}

		if (
			itemsSelector.IsEnabled("item_solar_crest") ||
			itemsSelector.IsEnabled("item_medallion_of_courage")
		) {
			const solar =
				getItem(hero, "item_solar_crest") ??
				getItem(hero, "item_medallion_of_courage")
			if (
				solar !== undefined &&
				solar.Cooldown <= 0.1 &&
				dist <= (solar.CastRange > 0 ? solar.CastRange : 900)
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: solar.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}

		if (
			itemsSelector.IsEnabled("item_spirit_vessel") ||
			itemsSelector.IsEnabled("item_urn_of_shadows")
		) {
			const urn =
				getItem(hero, "item_spirit_vessel") ??
				getItem(hero, "item_urn_of_shadows")
			if (
				urn !== undefined &&
				urn.Cooldown <= 0.1 &&
				dist <= (urn.CastRange > 0 ? urn.CastRange : 950) &&
				urn.CurrentCharges > 0 &&
				!bestTarget.HasBuffByName("modifier_item_spirit_vessel_damage") &&
				!bestTarget.HasBuffByName("modifier_item_urn_damage")
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: urn.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}

		if (itemsSelector.IsEnabled("item_ethereal_blade")) {
			const eb = getItem(hero, "item_ethereal_blade")
			if (
				eb !== undefined &&
				eb.Cooldown <= 0.1 &&
				dist <= (eb.CastRange > 0 ? eb.CastRange : 800)
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: eb.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}

		if (itemsSelector.IsEnabled("item_dagon")) {
			const dagon =
				getItem(hero, "item_dagon") ??
				getItem(hero, "item_dagon_2") ??
				getItem(hero, "item_dagon_3") ??
				getItem(hero, "item_dagon_4") ??
				getItem(hero, "item_dagon_5")
			if (
				dagon !== undefined &&
				dagon.Cooldown <= 0.1 &&
				dist <= (dagon.CastRange > 0 ? dagon.CastRange : 700)
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: dagon.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}
	}

	if (itemsSelector.IsEnabled("item_shivas_guard")) {
		const shiva = getItem(hero, "item_shivas_guard")
		if (shiva !== undefined && shiva.Cooldown <= 0.1 && dist <= 900) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: shiva.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 100)
			return true
		}
	}

	return false
}

function executeComboAbility(
	hero: Hero,
	ability: Ability,
	target: Hero | Unit,
	isPosition = false,
	pos?: Vector3
): boolean {
	const isNoTarget = ability.HasBehavior(
		DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET
	)
	const isTarget = ability.HasBehavior(
		DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET
	)
	const isPoint = ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_POINT)

	claimOrder()
	if (isPosition || isPoint) {
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
			issuers: [hero],
			position: pos ?? target.Position.Clone(),
			ability: ability.Index,
			queue: false,
			showEffects: true,
			isPlayerInput: false
		})
		return true
	}
	if (isTarget) {
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
			issuers: [hero],
			target: target.Index,
			ability: ability.Index,
			queue: false,
			showEffects: true,
			isPlayerInput: false
		})
		return true
	}
	if (isNoTarget) {
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
			issuers: [hero],
			ability: ability.Index,
			queue: false,
			showEffects: true,
			isPlayerInput: false
		})
		return true
	}
	return false
}

EventsSDK.on("PrepareUnitOrders", order => {
	if (!State.value || !comboEnabled.value || !hasLocalHero()) {
		return
	}
	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || !hero.IsAlive) {
		return
	}
	const isTuskIssuer =
		order.Issuers.length === 0 ||
		order.Issuers.some(unit => unit === hero || unit.Index === hero.Index)
	if (!isTuskIssuer) {
		return
	}
	const snowball = hero.GetAbilityByName("tusk_snowball")
	if (snowball === undefined || !snowball.IsValid) {
		return
	}

	const orderAbil = order.Ability
	const isSnowballOrder =
		orderAbil !== undefined &&
		(orderAbil.Name === "tusk_snowball" || orderAbil === snowball)
	if (isSnowballOrder) {
		if (order.IsPlayerInput) {
			isManualSnowball = true
			isComboSnowball = false
		} else {
			isComboSnowball = true
			isManualSnowball = false
		}
	}
})

EventsSDK.on("PostDataUpdate", delta => {
	if (!State.value || delta === 0 || !hasLocalHero() || ExecuteOrder.DisableHumanizer) {
		return
	}
	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
		pullSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		return
	}

	const isInsideSnowball =
		hero.HasBuffByName("modifier_tusk_snowball_movement") ||
		hero.HasBuffByName("modifier_tusk_snowball_visible")

	if (isInsideSnowball) {
		if (snowballStartTime === 0) {
			snowballStartTime = GameState.RawGameTime
		}
		if (autoPullAllies.value && !pullSleeper.Sleeping) {
			const heroes = EntityManager.GetEntitiesByClass(Hero)
			for (let i = 0; i < heroes.length; i++) {
				const ally = heroes[i]
				if (
					ally.IsValid &&
					ally.IsAlive &&
					ally !== hero &&
					!ally.IsEnemy(hero) &&
					!ally.IsIllusion &&
					hero.Distance2D(ally) <= 350 &&
					!ally.HasBuffByName("modifier_tusk_snowball_movement_friendly")
				) {
					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_TARGET,
						issuers: [hero],
						target: ally.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					pullSleeper.Sleep(120)
					break
				}
			}
		}

		const shouldAutoLaunch =
			(isComboSnowball || comboKey.isPressed) && !isManualSnowball
		if (shouldAutoLaunch) {
			const elapsed = GameState.RawGameTime - snowballStartTime
			if (elapsed >= snowballLaunchDelay.value) {
				const launch = hero.GetAbilityByName("tusk_launch_snowball")
				if (
					launch !== undefined &&
					launch.IsValid &&
					!launch.IsHidden &&
					launch.Level > 0 &&
					launch.Cooldown <= 0.1
				) {
					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
						issuers: [hero],
						ability: launch.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(GameState.InputLag * 1000 + 100)
				}
			}
		}
		return
	}

	snowballStartTime = 0
	isComboSnowball = false
	isManualSnowball = false

	if (!comboKey.isPressed) {
		lockedTarget = undefined
		pSDK.DestroyByKey("tusk_target_ring")
		return
	}

	if (hero.IsChanneling || hero.IsStunned || hero.IsSilenced || hero.IsHexed) {
		return
	}

	let bestTarget = lockedTarget
	if (
		bestTarget === undefined ||
		!bestTarget.IsValid ||
		!bestTarget.IsAlive ||
		!bestTarget.IsVisible ||
		bestTarget.IsIllusion
	) {
		const mousePos = InputManager.CursorOnWorld
		let minDist = Infinity
		let foundTarget: Nullable<Hero>
		const heroes = EntityManager.GetEntitiesByClass(Hero)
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
					foundTarget = enemy
				}
			}
		}
		if (lockTargetEnabled.value && foundTarget !== undefined) {
			lockedTarget = foundTarget
		}
		bestTarget = foundTarget
	}

	if (bestTarget === undefined) {
		pSDK.DestroyByKey("tusk_target_ring")
		return
	}

	pSDK.DrawCircle("tusk_target_ring", bestTarget, 140, {
		Color: new Color(80, 180, 255, 220),
		Attachment: ParticleAttachment.PATTACH_ABSORIGIN_FOLLOW
	})

	if (sleeper.Sleeping) {
		return
	}

	const isTargetImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune
	const targetHasSpellBlock = hasSpellBlock(bestTarget)

	if (
		targetHasSpellBlock &&
		linkenBreakerEnabled.value &&
		executeLinkenBreaker(hero, bestTarget)
	) {
		return
	}

	if (executeItems(hero, bestTarget, isTargetImmune, targetHasSpellBlock)) {
		return
	}

	for (let i = 0; i < comboSequenceGrid.values.length; i++) {
		const spellName = comboSequenceGrid.values[i]
		if (!comboSequenceGrid.IsEnabled(spellName)) {
			continue
		}
		if (targetHasSpellBlock) {
			if (spellName === "tusk_walrus_kick") {
				continue
			}
			if (spellName === "tusk_snowball" && hasAvailableBreakerItem(hero)) {
				continue
			}
		}

		const ability = hero.GetAbilityByName(spellName)
		if (
			ability === undefined ||
			!ability.IsValid ||
			ability.IsHidden ||
			ability.Level <= 0 ||
			ability.Cooldown > 0.1 ||
			hero.Mana < ability.ManaCost
		) {
			continue
		}
		if (
			isTargetImmune &&
			spellName !== "tusk_walrus_punch" &&
			spellName !== "tusk_walrus_kick"
		) {
			continue
		}

		const castRange =
			ability.CastRange > 0
				? ability.CastRange
				: spellName === "tusk_walrus_kick" || spellName === "tusk_walrus_punch"
					? 250
					: 800
		const blink =
			getItem(hero, "item_blink") ??
			getItem(hero, "item_swift_blink") ??
			getItem(hero, "item_overwhelming_blink") ??
			getItem(hero, "item_arcane_blink")
		const isBlinkKickReady =
			spellName === "tusk_walrus_kick" &&
			itemsSelector.IsEnabled("item_blink") &&
			blink !== undefined &&
			blink.IsValid &&
			blink.Cooldown <= 0.1 &&
			hero.Mana >= blink.ManaCost

		if (hero.Distance2D(bestTarget) > castRange && !isBlinkKickReady) {
			continue
		}

		if (spellName === "tusk_walrus_kick") {
			let kickTarget: Nullable<Unit>
			let minAllyDist = Infinity
			const heroes = EntityManager.GetEntitiesByClass(Hero)
			for (let j = 0; j < heroes.length; j++) {
				const ally = heroes[j]
				if (
					ally.IsValid &&
					ally.IsAlive &&
					ally !== hero &&
					!ally.IsEnemy(hero) &&
					!ally.IsIllusion
				) {
					const dist = hero.Distance2D(ally)
					if (dist <= allySearchRadius.value && dist < minAllyDist) {
						minAllyDist = dist
						kickTarget = ally
					}
				}
			}
			if (kickTarget === undefined) {
				kickTarget = EntityManager.GetEntitiesByClass(Fountain).find(
					fountain => fountain.IsValid && !fountain.IsEnemy(hero)
				)
			}
			if (kickTarget !== undefined) {
				const kickDirection = kickTarget.Position
				if (
					isBlinkKickReady &&
					blink !== undefined &&
					hero.Distance2D(bestTarget) > 250
				) {
					const blinkPos = bestTarget.Position.Extend(hero.Position, 120)
					if (hero.Distance2D(blinkPos) <= 1200) {
						claimOrder()
						ExecuteOrder.PrepareOrder({
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
							issuers: [hero],
							position: blinkPos,
							ability: blink.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						})
						ExecuteOrder.PrepareOrder({
							orderType:
								dotaunitorder_t.DOTA_UNIT_ORDER_VECTOR_TARGET_POSITION,
							issuers: [hero],
							ability: ability.Index,
							target: bestTarget.Index,
							position: kickDirection,
							queue: true,
							showEffects: true,
							isPlayerInput: false
						})
						ExecuteOrder.PrepareOrder({
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
							issuers: [hero],
							target: bestTarget.Index,
							ability: ability.Index,
							queue: true,
							showEffects: true,
							isPlayerInput: false
						})
						sleeper.Sleep(GameState.InputLag * 1000 + 250)
						return
					}
				}

				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_VECTOR_TARGET_POSITION,
					issuers: [hero],
					ability: ability.Index,
					target: bestTarget.Index,
					position: kickDirection,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				if (executeComboAbility(hero, ability, bestTarget)) {
					sleeper.Sleep(
						GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100
					)
					return
				}
			}

			if (executeComboAbility(hero, ability, bestTarget)) {
				sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
				return
			}
		}

		if (spellName === "tusk_ice_shards") {
			const castPoint = ability.CastPoint > 0 ? ability.CastPoint : 0.2
			const inputLag = GameState.InputLag || 0.03
			const turnTime = hero.GetTurnTime(bestTarget.Position)
			const flightTime = hero.Distance2D(bestTarget) / 1200
			const totalDelay = turnTime + castPoint + flightTime + inputLag
			const shardsTargetPos =
				bestTarget.IsMoving &&
				!bestTarget.IsStunned &&
				!bestTarget.IsRooted &&
				!bestTarget.IsHexed &&
				!bestTarget.IsChanneling
					? bestTarget.GetPredictionPosition(totalDelay)
					: bestTarget.Position.Clone()

			if (executeComboAbility(hero, ability, bestTarget, true, shardsTargetPos)) {
				sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
				return
			}
		}

		if (spellName === "tusk_tag_team") {
			if (hero.Distance2D(bestTarget) <= 450 || isInsideSnowball) {
				if (executeComboAbility(hero, ability, bestTarget)) {
					sleeper.Sleep(GameState.InputLag * 1000 + 100)
					return
				}
			}
			continue
		}

		if (spellName === "tusk_drinking_buddies") {
			let buddiesTarget: Nullable<Hero>
			let minAllyDist = Infinity
			const buddiesRange = ability.CastRange > 0 ? ability.CastRange : 900
			const heroes = EntityManager.GetEntitiesByClass(Hero)
			for (let j = 0; j < heroes.length; j++) {
				const ally = heroes[j]
				if (
					ally.IsValid &&
					ally.IsAlive &&
					ally !== hero &&
					!ally.IsEnemy(hero) &&
					!ally.IsIllusion
				) {
					const dist = hero.Distance2D(ally)
					if (dist <= buddiesRange && dist < minAllyDist) {
						minAllyDist = dist
						buddiesTarget = ally
					}
				}
			}
			if (
				buddiesTarget !== undefined &&
				executeComboAbility(hero, ability, buddiesTarget)
			) {
				sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
				return
			}
			continue
		}

		if (spellName === "tusk_walrus_punch") {
			if (
				hero.Distance2D(bestTarget) <= hero.GetAttackRange(bestTarget) + 60 &&
				executeComboAbility(hero, ability, bestTarget)
			) {
				sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
				return
			}
			continue
		}

		if (spellName === "tusk_snowball") {
			if (executeComboAbility(hero, ability, bestTarget)) {
				isComboSnowball = true
				isManualSnowball = false
				sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
				return
			}
			continue
		}

		if (executeComboAbility(hero, ability, bestTarget)) {
			sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
			return
		}
	}

	if (!isInsideSnowball) {
		executeOrbwalk(hero, bestTarget, sleeper, {
			enabled: smartOrbWalkEnabled.value,
			stopToCancel: smartOrbWalkStopCancel.value
		})
	}
})
