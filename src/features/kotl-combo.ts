import { addHeroComboNode, State } from "../menu"
import { drawWorldLine } from "../utils/canvas-helpers"
import { claimOrder, isRealHero } from "../utils/coordination"
import { executeOrbwalk } from "../utils/orbwalker"

const COMBO_SPELLS = [
	"keeper_of_the_light_spirit_form",
	"keeper_of_the_light_radiant_bind",
	"keeper_of_the_light_will_o_wisp",
	"keeper_of_the_light_illuminate",
	"keeper_of_the_light_blinding_light",
	"keeper_of_the_light_chakra_magic"
]

const COMBO_ITEMS = [
	"item_blink",
	"item_arcane_blink",
	"item_swift_blink",
	"item_overwhelming_blink",
	"item_ethereal_blade",
	"item_dagon",
	"item_sheepstick",
	"item_rod_of_atos",
	"item_gungir",
	"item_veil_of_discord",
	"item_shivas_guard",
	"item_orchid",
	"item_bloodthorn",
	"item_black_king_bar",
	"item_glimmer_cape",
	"item_force_staff",
	"item_urn_of_shadows",
	"item_spirit_vessel",
	"item_refresher"
]

const heroNode = addHeroComboNode(
	"Keeper of the Light",
	"npc_dota_hero_keeper_of_the_light",
	0
)
heroNode.IconTint = false
heroNode.IconAspectRatio = 1

const comboEnabled = heroNode.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Keeper of the Light combo script",
	-1
)
const comboKey = heroNode.AddKeybind("Combo Key", "D", "Hold to execute full KotL combo")
const comboRadius = heroNode.AddSlider("Target Search Radius", 1200, 500, 2000, 0)
const lockTargetEnabled = heroNode.AddToggle(
	"Lock Target During Combo",
	true,
	"Locks onto a single target hero when holding combo key"
)

const comboSequenceGrid = heroNode.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true])),
	true
)
for (const spell of COMBO_SPELLS) {
	if (!comboSequenceGrid.values.includes(spell)) {
		comboSequenceGrid.AddImage(spell, true)
	}
}

const illuminateNode = heroNode.AddNode("Illuminate (Q) Smart Release")
const autoReleaseOnKill = illuminateNode.AddToggle(
	"Auto Release on Lethal Damage",
	true,
	"Immediately releases Illuminate wave when accumulated damage is enough to kill the target"
)
const autoReleaseOnEscape = illuminateNode.AddToggle(
	"Auto Release on Corridor Escape",
	true,
	"Releases Illuminate before target exits the 375-radius wave corridor or 1550 max travel range"
)
const escapeBuffer = illuminateNode.AddSlider(
	"Escape Safety Buffer Units",
	80,
	20,
	180,
	0,
	"Safety distance from wave boundary before triggering emergency early release"
)
const minChargeTime = illuminateNode.AddSlider(
	"Min Charge Seconds Before Escape Release",
	0.4,
	0.1,
	1.5,
	1,
	"Minimum charge duration before escape release is allowed (prevents instant weak wave misfires)"
)
const drawIlluminateIndicator = illuminateNode.AddToggle(
	"Draw Illuminate Trajectory & Info",
	true,
	"Draws Illuminate wave corridor, charge percentage, and estimated damage in real-time"
)
const protectIlluminateChannel = illuminateNode.AddToggle(
	"Protect Base Illuminate Channel",
	true,
	"Blocks accidental player move/attack clicks while manually channeling base Illuminate (without Spirit Form)"
)

const spiritFormNode = heroNode.AddNode("Spirit Form (R)")
const autoSpiritForm = spiritFormNode.AddToggle(
	"Auto Spirit Form in Combo",
	true,
	"Activates Spirit Form at the start of combo for bonus mobility, cast range, and spirit channeling"
)

const blindingLightNode = heroNode.AddNode("Blinding Light (W)")
const smartBlindingPush = blindingLightNode.AddToggle(
	"Smart Knockback into Illuminate",
	true,
	"Offsets Blinding Light blast to push escaping enemies back toward the Illuminate wave centerline"
)

const solarBindNode = heroNode.AddNode("Solar Bind")
const solarBindSecondaryTarget = solarBindNode.AddToggle(
	"Spread Extra Charges to Nearby Enemies",
	false,
	"If primary target already has Solar Bind active, cast extra charge on another nearby enemy hero"
)

const chakraNode = heroNode.AddNode("Chakra Magic (E)")
const autoChakraSelf = chakraNode.AddToggle(
	"Auto Chakra Magic Self in Combo",
	true,
	"Casts Chakra Magic on self to restore mana and reduce current ability cooldowns by 3-6s"
)
const chakraManaThresholdPct = chakraNode.AddSlider(
	"Chakra Self Mana Threshold %",
	80,
	20,
	100,
	0,
	"Casts Chakra Magic on self if mana is below this percentage or abilities are on cooldown"
)

const itemsNode = heroNode.AddNode("Items Integration")
const itemsSelector = itemsNode.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, true])),
	"Enable or disable items during KotL combo"
)
const blinkMode = itemsNode.AddDropdown(
	"Blink Dagger Usage",
	["Blink In Range (700)", "Blink Directly To Target", "Disabled"],
	0,
	"Choose Blink Dagger positioning logic"
)

const orbWalkNode = heroNode.AddNode("Orb Walk")
const smartOrbWalkEnabled = orbWalkNode.AddToggle("Enable Smart Orb Walk", true)
const smartOrbWalkDistancePct = orbWalkNode.AddSlider("Keep Distance %", 80, 40, 100, 0)

const sleeper = new TickSleeper()
const releaseSleeper = new TickSleeper()
const pSDK = new ParticlesSDK()
const canvas = new MenuSDK.Canvas("mm44x-aio:kotl-combo", MenuSDK.EPanelLayer.Screen)

let isIlluminateCharging = false
let illuminateStartTime = 0
let illuminateOrigin = new Vector3(0, 0, 0)
let illuminateDirection = new Vector3(0, 0, 0)
let illuminateTarget: Nullable<Hero>
let lockedTarget: Nullable<Hero>
let lastSolarBindCastTime = 0
let lastSolarBindTargetIndex = -1

const drawEndPos = new Vector3(0, 0, 0)
const drawTextPos = new Vector2(0, 0)
const drawTargetTextPos = new Vector2(0, 0)
const waveLineColor = new Color(255, 240, 100, 200)
const heroTextColor = new Color(255, 255, 120, 255)
const lethalTextColor = new Color(0, 255, 0, 255)
const nonLethalTextColor = new Color(255, 200, 100, 255)

let hasDrawnCanvas = false

function clearCanvasIfDrawn(): void {
	if (hasDrawnCanvas) {
		hasDrawnCanvas = false
		canvas.Clear()
	}
}

function resetState(): void {
	sleeper.ResetTimer()
	releaseSleeper.ResetTimer()
	isIlluminateCharging = false
	illuminateStartTime = 0
	illuminateOrigin = new Vector3(0, 0, 0)
	illuminateDirection = new Vector3(0, 0, 0)
	illuminateTarget = undefined
	lockedTarget = undefined
	lastSolarBindCastTime = 0
	lastSolarBindTargetIndex = -1
	hasDrawnCanvas = false
	pSDK.DestroyAll()
	canvas.Clear()
}

function hasLocalHero(): boolean {
	const hero = LocalPlayer?.Hero
	return Boolean(
		hero && hero.IsValid && hero.Name === "npc_dota_hero_keeper_of_the_light"
	)
}

function getItem(hero: Hero, baseName: string): Nullable<Item> {
	for (const item of hero.Items) {
		if (item && item.IsValid && item.Name.startsWith(baseName)) {
			return item
		}
	}
	return undefined
}

function getReleaseAbility(hero: Hero): Nullable<Ability> {
	const spiritRelease = hero.GetAbilityByName(
		"keeper_of_the_light_spirit_form_illuminate_end"
	)
	if (
		spiritRelease &&
		spiritRelease.IsValid &&
		!spiritRelease.IsHidden &&
		spiritRelease.Level > 0
	) {
		return spiritRelease
	}
	const baseRelease = hero.GetAbilityByName("keeper_of_the_light_illuminate_end")
	if (
		baseRelease &&
		baseRelease.IsValid &&
		!baseRelease.IsHidden &&
		baseRelease.Level > 0
	) {
		return baseRelease
	}
	return undefined
}

function getIlluminateAbility(hero: Hero): Nullable<Ability> {
	const isSpirit = hero.HasBuffByName("modifier_keeper_of_the_light_spirit_form")
	if (isSpirit) {
		const spiritIllu = hero.GetAbilityByName(
			"keeper_of_the_light_spirit_form_illuminate"
		)
		if (
			spiritIllu &&
			spiritIllu.IsValid &&
			!spiritIllu.IsHidden &&
			spiritIllu.Level > 0
		) {
			return spiritIllu
		}
	}
	const baseIllu = hero.GetAbilityByName("keeper_of_the_light_illuminate")
	if (baseIllu && baseIllu.IsValid && !baseIllu.IsHidden && baseIllu.Level > 0) {
		return baseIllu
	}
	return (
		hero.GetAbilityByName("keeper_of_the_light_spirit_form_illuminate") ??
		hero.GetAbilityByName("keeper_of_the_light_illuminate")
	)
}

function getSolarBindAbility(hero: Hero): Nullable<Ability> {
	return (
		hero.GetAbilityByName("keeper_of_the_light_radiant_bind") ??
		hero.GetAbilityByName("keeper_of_the_light_solar_bind")
	)
}

function isTargetBoundBySolar(target: Hero): boolean {
	if (
		lastSolarBindTargetIndex === target.Index &&
		GameState.RawGameTime - lastSolarBindCastTime < 1.0
	) {
		return true
	}
	const buff =
		target.GetBuffByName("modifier_keeper_of_the_light_radiant_bind") ??
		target.GetBuffByName("modifier_keeper_of_the_light_solar_bind")
	return buff !== undefined && buff.IsValid && buff.RemainingTime > 0.5
}

function findSecondarySolarBindTarget(
	hero: Hero,
	primaryTarget: Hero,
	maxRange: number
): Nullable<Hero> {
	let bestSecondary: Nullable<Hero>
	let minDistance = Infinity

	for (const enemy of EntityManager.GetEntitiesByClass(Hero)) {
		if (
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			enemy.Index !== primaryTarget.Index &&
			!enemy.IsIllusion &&
			isRealHero(enemy) &&
			!enemy.IsInvulnerable &&
			!enemy.IsMagicImmune &&
			!enemy.IsDebuffImmune &&
			!isTargetBoundBySolar(enemy)
		) {
			const dist = hero.Distance2D(enemy)
			if (dist <= maxRange && dist < minDistance) {
				minDistance = dist
				bestSecondary = enemy
			}
		}
	}
	return bestSecondary
}

function calculateCurrentIlluminateDamage(
	hero: Hero,
	target: Hero,
	illuminate: Ability,
	elapsedSeconds: number
): number {
	const maxChannel = illuminate.ChannelTime > 0 ? illuminate.ChannelTime : 3.0
	const channelRatio = Math.min(1.0, Math.max(0.05, elapsedSeconds / maxChannel))

	const level = illuminate.Level
	const totalDamage = level === 1 ? 185 : level === 2 ? 290 : level === 3 ? 395 : 500
	const currentRawDamage = totalDamage * channelRatio

	const amp = target.GetDamageAmplification(
		hero,
		DAMAGE_TYPES.DAMAGE_TYPE_MAGICAL,
		0,
		false,
		false,
		currentRawDamage
	)
	return Math.max(0, currentRawDamage * amp)
}

function triggerIlluminateRelease(hero: Hero, releaseAbil: Ability): void {
	if (releaseSleeper.Sleeping) {
		return
	}
	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [hero],
		ability: releaseAbil.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	releaseSleeper.Sleep(120)
	isIlluminateCharging = false
}

function handleAutoReleaseIlluminate(hero: Hero): boolean {
	const releaseAbil = getReleaseAbility(hero)
	if (!releaseAbil || !releaseAbil.IsValid || releaseAbil.IsHidden) {
		isIlluminateCharging = false
		return false
	}

	const illuminate = getIlluminateAbility(hero)
	if (!illuminate || !illuminate.IsValid || illuminate.Level <= 0) {
		return false
	}

	const elapsed = GameState.RawGameTime - illuminateStartTime
	const waveRadius = 375
	const waveLength = 1550
	const waveSpeed = 900

	let target = illuminateTarget
	if (!target || !target.IsValid || !target.IsAlive || !target.IsVisible) {
		target = lockedTarget
	}

	if (
		target &&
		target.IsValid &&
		target.IsAlive &&
		target.IsVisible &&
		target.IsEnemy(hero)
	) {
		if (target.IsInvulnerable || target.IsMagicImmune || target.IsDebuffImmune) {
			triggerIlluminateRelease(hero, releaseAbil)
			return true
		}

		if (autoReleaseOnKill.value && elapsed >= 0.2) {
			const currentDmg = calculateCurrentIlluminateDamage(
				hero,
				target,
				illuminate,
				elapsed
			)
			if (currentDmg >= target.HP + 15) {
				triggerIlluminateRelease(hero, releaseAbil)
				return true
			}
		}

		if (autoReleaseOnEscape.value && elapsed >= minChargeTime.value) {
			const uOrigin = illuminateOrigin
			const uDir = illuminateDirection
			const delta = target.Position.Subtract(uOrigin)
			delta.z = 0
			const projDist = delta.x * uDir.x + delta.y * uDir.y

			if (projDist >= 0 && projDist <= waveLength + 100) {
				const projPoint = uOrigin.Add(uDir.MultiplyScalar(projDist))
				const perpDist = target.Position.Distance2D(projPoint)

				const flightTime = projDist / waveSpeed
				const targetVelocity = target.IsMoving
					? target.Forward.MultiplyScalar(
							target.MoveSpeed > 0 ? target.MoveSpeed : 320
						)
					: new Vector3(0, 0, 0)
				targetVelocity.z = 0

				const futureTargetPos = target.Position.Add(
					targetVelocity.MultiplyScalar(flightTime)
				)
				const futureDelta = futureTargetPos.Subtract(uOrigin)
				const futureProjDist = futureDelta.x * uDir.x + futureDelta.y * uDir.y
				const futureProjPoint = uOrigin.Add(uDir.MultiplyScalar(futureProjDist))
				const futurePerpDist = futureTargetPos.Distance2D(futureProjPoint)

				const buffer = escapeBuffer.value
				const effectiveRadius =
					waveRadius + (target.HullRadius > 0 ? target.HullRadius : 24)

				const canHitIfReleasedNow =
					futureProjDist <= waveLength && futurePerpDist <= effectiveRadius
				const targetMovingPerpAway = futurePerpDist > perpDist + 15
				const targetNearEdge = futurePerpDist >= effectiveRadius - buffer
				const targetNearMaxRange = futureProjDist >= waveLength - 200

				if (
					canHitIfReleasedNow &&
					(targetNearEdge ||
						(targetMovingPerpAway && perpDist >= 200) ||
						targetNearMaxRange)
				) {
					triggerIlluminateRelease(hero, releaseAbil)
					return true
				}
			}
		}
	}

	return false
}

function executeItems(hero: Hero, bestTarget: Hero, isTargetImmune: boolean): boolean {
	const isChannelingBase =
		!hero.HasBuffByName("modifier_keeper_of_the_light_spirit_form") &&
		(hero.IsChanneling ||
			hero.HasBuffByName("modifier_keeper_of_the_light_illuminate"))

	if (isChannelingBase) {
		return false
	}

	const dist = hero.Distance2D(bestTarget)

	if (itemsSelector.IsEnabled("item_blink") && blinkMode.SelectedID !== 2) {
		const blink =
			getItem(hero, "item_blink") ??
			getItem(hero, "item_arcane_blink") ??
			getItem(hero, "item_swift_blink") ??
			getItem(hero, "item_overwhelming_blink")

		if (blink && blink.Cooldown <= 0.1 && dist > 750 && dist <= 1200) {
			let blinkPos = bestTarget.Position.Clone()
			if (blinkMode.SelectedID === 0) {
				const dir = hero.Position.Subtract(bestTarget.Position).Normalize()
				blinkPos = bestTarget.Position.Add(dir.MultiplyScalar(600))
			}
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
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_black_king_bar")) {
		const bkb = getItem(hero, "item_black_king_bar")
		if (bkb && bkb.Cooldown <= 0.1 && dist <= 800) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: bkb.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_sheepstick") && !isTargetImmune) {
		const hex = getItem(hero, "item_sheepstick")
		if (hex && hex.Cooldown <= 0.1 && hero.Mana >= hex.ManaCost && dist <= 800) {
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
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_veil_of_discord") && !isTargetImmune) {
		const veil = getItem(hero, "item_veil_of_discord")
		if (veil && veil.Cooldown <= 0.1 && hero.Mana >= veil.ManaCost && dist <= 900) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
				issuers: [hero],
				position: bestTarget.Position.Clone(),
				ability: veil.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_ethereal_blade") && !isTargetImmune) {
		const eblade = getItem(hero, "item_ethereal_blade")
		if (
			eblade &&
			eblade.Cooldown <= 0.1 &&
			hero.Mana >= eblade.ManaCost &&
			dist <= 800
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: bestTarget.Index,
				ability: eblade.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_dagon") && !isTargetImmune) {
		const dagon = getItem(hero, "item_dagon")
		if (
			dagon &&
			dagon.Cooldown <= 0.1 &&
			hero.Mana >= dagon.ManaCost &&
			dist <= 750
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
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (
		(itemsSelector.IsEnabled("item_rod_of_atos") ||
			itemsSelector.IsEnabled("item_gungir")) &&
		!isTargetImmune
	) {
		const atos = getItem(hero, "item_rod_of_atos") ?? getItem(hero, "item_gungir")
		if (atos && atos.Cooldown <= 0.1 && hero.Mana >= atos.ManaCost && dist <= 1150) {
			claimOrder()
			if (atos.Name === "item_gungir") {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
					issuers: [hero],
					position: bestTarget.Position.Clone(),
					ability: atos.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
			} else {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: atos.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
			}
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_shivas_guard")) {
		const shiva = getItem(hero, "item_shivas_guard")
		if (
			shiva &&
			shiva.Cooldown <= 0.1 &&
			hero.Mana >= shiva.ManaCost &&
			dist <= 900
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: shiva.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (
		(itemsSelector.IsEnabled("item_orchid") ||
			itemsSelector.IsEnabled("item_bloodthorn")) &&
		!isTargetImmune
	) {
		const silence = getItem(hero, "item_bloodthorn") ?? getItem(hero, "item_orchid")
		if (
			silence &&
			silence.Cooldown <= 0.1 &&
			hero.Mana >= silence.ManaCost &&
			dist <= 900
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: bestTarget.Index,
				ability: silence.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (
		(itemsSelector.IsEnabled("item_spirit_vessel") ||
			itemsSelector.IsEnabled("item_urn_of_shadows")) &&
		!isTargetImmune
	) {
		const vessel =
			getItem(hero, "item_spirit_vessel") ?? getItem(hero, "item_urn_of_shadows")
		if (
			vessel &&
			vessel.Cooldown <= 0.1 &&
			vessel.CurrentCharges > 0 &&
			dist <= 950 &&
			!bestTarget.HasBuffByName("modifier_item_spirit_vessel_damage") &&
			!bestTarget.HasBuffByName("modifier_item_urn_damage")
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: bestTarget.Index,
				ability: vessel.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_refresher")) {
		const refresher =
			getItem(hero, "item_refresher") ?? getItem(hero, "item_refresher_shard")
		const spiritForm = hero.GetAbilityByName("keeper_of_the_light_spirit_form")
		const wisp = hero.GetAbilityByName("keeper_of_the_light_will_o_wisp")

		if (
			refresher &&
			refresher.Cooldown <= 0.1 &&
			hero.Mana >= refresher.ManaCost + 300 &&
			spiritForm &&
			spiritForm.Cooldown > 15 &&
			(!wisp || (wisp.IsValid && wisp.Cooldown > 15))
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: refresher.Index,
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

EventsSDK.on("GameEnded", resetState)
EventsSDK.on("GameStarted", resetState)
State.OnValue(toggle => {
	if (!toggle.value) {
		resetState()
	}
})
comboEnabled.OnValue(toggle => {
	if (!toggle.value) {
		resetState()
	}
})

EventsSDK.on("PrepareUnitOrders", (order: ExecuteOrder) => {
	if (
		!State.value ||
		!comboEnabled.value ||
		!protectIlluminateChannel.value ||
		!hasLocalHero()
	) {
		return
	}
	if (!order.IsPlayerInput) {
		return
	}

	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid || !hero.IsAlive) {
		return
	}

	const releaseAbil = getReleaseAbility(hero)
	const isCharging =
		releaseAbil !== undefined && releaseAbil.IsValid && !releaseAbil.IsHidden
	if (hero.HasBuffByName("modifier_keeper_of_the_light_spirit_form")) {
		return
	}

	const isSelfChanneling =
		hero.IsChanneling || hero.HasBuffByName("modifier_keeper_of_the_light_illuminate")
	if (!isCharging || !isSelfChanneling) {
		return
	}

	const isKotLIssuer =
		order.Issuers.length === 0 ||
		order.Issuers.some(unit => unit === hero || unit.Index === hero.Index)
	if (!isKotLIssuer) {
		return
	}

	if (
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_STOP ||
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_HOLD_POSITION
	) {
		isIlluminateCharging = false
		return
	}

	if (
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION ||
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_TARGET ||
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_DIRECTION ||
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_ATTACK_MOVE ||
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_ATTACK_TARGET
	) {
		return false
	}
})

EventsSDK.on("PostDataUpdate", (delta: number) => {
	if (!State.value || delta === 0 || !hasLocalHero() || ExecuteOrder.DisableHumanizer) {
		return
	}

	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
	}
	if (releaseSleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		releaseSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		isIlluminateCharging = false
		illuminateTarget = undefined
		if (lockedTarget) {
			lockedTarget = undefined
			pSDK.DestroyByKey("kotl_target_ring")
		}
		return
	}

	if (handleAutoReleaseIlluminate(hero)) {
		return
	}

	if (!comboKey.isPressed) {
		if (lockedTarget) {
			lockedTarget = undefined
			pSDK.DestroyByKey("kotl_target_ring")
		}
		return
	}

	const mousePos = InputManager.CursorOnWorld
	let bestTarget = lockedTarget

	if (
		!bestTarget ||
		!bestTarget.IsValid ||
		!bestTarget.IsAlive ||
		!bestTarget.IsVisible
	) {
		let minDist = Infinity
		for (const enemy of EntityManager.GetEntitiesByClass(Hero)) {
			if (
				enemy.IsValid &&
				enemy.IsAlive &&
				enemy.IsVisible &&
				enemy.IsEnemy(hero) &&
				!enemy.IsIllusion &&
				isRealHero(enemy)
			) {
				const dist = enemy.Position.Distance2D(mousePos)
				if (dist < comboRadius.value && dist < minDist) {
					minDist = dist
					bestTarget = enemy
				}
			}
		}
		if (lockTargetEnabled.value && bestTarget) {
			lockedTarget = bestTarget
		}
	}

	if (!bestTarget) {
		pSDK.DestroyByKey("kotl_target_ring")
		return
	}

	pSDK.DrawCircle("kotl_target_ring", bestTarget, 140, {
		Color: new Color(255, 220, 0, 220),
		Attachment: ParticleAttachment.PATTACH_ABSORIGIN_FOLLOW
	})

	if (sleeper.Sleeping) {
		return
	}

	const isSpiritFormActive = hero.HasBuffByName(
		"modifier_keeper_of_the_light_spirit_form"
	)
	const isSelfChannelingBase =
		!isSpiritFormActive &&
		(hero.IsChanneling ||
			hero.HasBuffByName("modifier_keeper_of_the_light_illuminate"))

	if (isSelfChannelingBase) {
		return
	}

	const isTargetImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune

	if (executeItems(hero, bestTarget, isTargetImmune)) {
		return
	}

	for (const actionName of comboSequenceGrid.values) {
		if (!comboSequenceGrid.IsEnabled(actionName)) {
			continue
		}

		if (actionName === "keeper_of_the_light_spirit_form") {
			const spiritForm = hero.GetAbilityByName("keeper_of_the_light_spirit_form")
			if (
				autoSpiritForm.value &&
				!isSpiritFormActive &&
				spiritForm &&
				spiritForm.IsValid &&
				spiritForm.Level > 0 &&
				spiritForm.Cooldown <= 0.1 &&
				hero.Mana >= spiritForm.ManaCost
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
					issuers: [hero],
					ability: spiritForm.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(
					GameState.InputLag * 1000 + spiritForm.CastPoint * 1000 + 80
				)
				return
			}
		} else if (actionName === "keeper_of_the_light_radiant_bind") {
			const solarBind = getSolarBindAbility(hero)
			if (
				solarBind &&
				solarBind.IsValid &&
				solarBind.Level > 0 &&
				solarBind.Cooldown <= 0.1 &&
				(solarBind.MaxCharges > 0 ? solarBind.CurrentCharges > 0 : true) &&
				hero.Mana >= solarBind.ManaCost
			) {
				const castRange = solarBind.CastRange > 0 ? solarBind.CastRange : 750
				let targetToBind: Nullable<Hero>

				if (!isTargetImmune && !isTargetBoundBySolar(bestTarget)) {
					if (hero.Distance2D(bestTarget) <= castRange + 150) {
						targetToBind = bestTarget
					}
				} else if (solarBindSecondaryTarget.value) {
					targetToBind = findSecondarySolarBindTarget(
						hero,
						bestTarget,
						castRange + 150
					)
				}

				if (targetToBind) {
					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
						issuers: [hero],
						target: targetToBind.Index,
						ability: solarBind.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					lastSolarBindCastTime = GameState.RawGameTime
					lastSolarBindTargetIndex = targetToBind.Index
					sleeper.Sleep(
						GameState.InputLag * 1000 + solarBind.CastPoint * 1000 + 100
					)
					return
				}
			}
		} else if (actionName === "keeper_of_the_light_will_o_wisp") {
			const wisp = hero.GetAbilityByName("keeper_of_the_light_will_o_wisp")
			if (
				wisp &&
				wisp.IsValid &&
				wisp.Level > 0 &&
				wisp.Cooldown <= 0.1 &&
				hero.Mana >= wisp.ManaCost &&
				!isTargetImmune
			) {
				const castRange = wisp.CastRange > 0 ? wisp.CastRange : 800
				if (hero.Distance2D(bestTarget) <= castRange + 150) {
					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
						issuers: [hero],
						position: bestTarget.Position.Clone(),
						ability: wisp.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(GameState.InputLag * 1000 + wisp.CastPoint * 1000 + 100)
					return
				}
			}
		} else if (actionName === "keeper_of_the_light_illuminate") {
			const releaseAbil = getReleaseAbility(hero)
			const isCurrentlyCharging =
				releaseAbil !== undefined && releaseAbil.IsValid && !releaseAbil.IsHidden

			if (!isCurrentlyCharging) {
				const illuminate = getIlluminateAbility(hero)
				if (
					illuminate &&
					illuminate.IsValid &&
					illuminate.Level > 0 &&
					illuminate.Cooldown <= 0.1 &&
					hero.Mana >= illuminate.ManaCost &&
					hero.Distance2D(bestTarget) <= 1500
				) {
					const targetVelocity = bestTarget.IsMoving
						? bestTarget.Forward.MultiplyScalar(
								bestTarget.MoveSpeed > 0 ? bestTarget.MoveSpeed : 300
							)
						: new Vector3(0, 0, 0)
					targetVelocity.z = 0
					const aimPos = bestTarget.Position.Add(
						targetVelocity.MultiplyScalar(0.4)
					)

					isIlluminateCharging = true
					illuminateStartTime = GameState.RawGameTime
					illuminateOrigin = hero.Position.Clone()
					const aimDelta = aimPos.Subtract(hero.Position)
					aimDelta.z = 0
					illuminateDirection = aimDelta.Normalize()
					illuminateTarget = bestTarget

					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
						issuers: [hero],
						position: aimPos,
						ability: illuminate.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(
						GameState.InputLag * 1000 + illuminate.CastPoint * 1000 + 120
					)
					return
				}
			}
		} else if (actionName === "keeper_of_the_light_blinding_light") {
			const blinding = hero.GetAbilityByName("keeper_of_the_light_blinding_light")
			if (
				blinding &&
				blinding.IsValid &&
				blinding.Level > 0 &&
				blinding.Cooldown <= 0.1 &&
				hero.Mana >= blinding.ManaCost &&
				!isTargetImmune
			) {
				const castRange = blinding.CastRange > 0 ? blinding.CastRange : 600
				if (hero.Distance2D(bestTarget) <= castRange + 150) {
					let castPos = bestTarget.Position.Clone()

					if (smartBlindingPush.value && isIlluminateCharging) {
						const uDir = illuminateDirection
						const offsetFromOrigin =
							bestTarget.Position.Subtract(illuminateOrigin)
						offsetFromOrigin.z = 0
						const projDist =
							offsetFromOrigin.x * uDir.x + offsetFromOrigin.y * uDir.y
						const centerlinePoint = illuminateOrigin.Add(
							uDir.MultiplyScalar(projDist)
						)
						const perpVector =
							bestTarget.Position.Subtract(centerlinePoint).Normalize()
						castPos = bestTarget.Position.Add(perpVector.MultiplyScalar(250))
					}

					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
						issuers: [hero],
						position: castPos,
						ability: blinding.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(
						GameState.InputLag * 1000 + blinding.CastPoint * 1000 + 100
					)
					return
				}
			}
		} else if (actionName === "keeper_of_the_light_chakra_magic") {
			const chakra = hero.GetAbilityByName("keeper_of_the_light_chakra_magic")
			if (
				autoChakraSelf.value &&
				chakra &&
				chakra.IsValid &&
				chakra.Level > 0 &&
				chakra.Cooldown <= 0.1
			) {
				const manaPct = (hero.Mana / hero.MaxMana) * 100
				const blinding = hero.GetAbilityByName(
					"keeper_of_the_light_blinding_light"
				)
				const bind = getSolarBindAbility(hero)
				const bindNeedsCooldown = bind
					? bind.MaxCharges > 0
						? bind.CurrentCharges < bind.MaxCharges &&
							bind.CooldownRestore > 2
						: bind.Cooldown > 2
					: false
				const needsCooldownReduction =
					(blinding && blinding.Cooldown > 2) || bindNeedsCooldown

				if (manaPct <= chakraManaThresholdPct.value || needsCooldownReduction) {
					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
						issuers: [hero],
						target: hero.Index,
						ability: chakra.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(
						GameState.InputLag * 1000 + chakra.CastPoint * 1000 + 80
					)
					return
				}
			}
		}
	}

	if (isSpiritFormActive || !isSelfChannelingBase) {
		executeOrbwalk(hero, bestTarget, sleeper, {
			enabled: smartOrbWalkEnabled.value,
			safeDistancePct: smartOrbWalkDistancePct.value,
			stopToCancel: false
		})
	}
})

EventsSDK.on("Draw", () => {
	if (
		!State.value ||
		!comboEnabled.value ||
		!GameState.CanDrawOverlays ||
		ExecuteOrder.DisableHumanizer ||
		!hasLocalHero()
	) {
		clearCanvasIfDrawn()
		return
	}

	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid || !hero.IsAlive) {
		clearCanvasIfDrawn()
		return
	}

	const releaseAbil = getReleaseAbility(hero)
	const isCurrentlyCharging =
		releaseAbil !== undefined && releaseAbil.IsValid && !releaseAbil.IsHidden
	if (!isCurrentlyCharging || !drawIlluminateIndicator.value) {
		clearCanvasIfDrawn()
		return
	}
	hasDrawnCanvas = true

	const elapsed = GameState.RawGameTime - illuminateStartTime
	const maxDuration = 3.0
	const chargePct = Math.min(100, Math.round((elapsed / maxDuration) * 100))

	const illuminate = getIlluminateAbility(hero)
	const level = illuminate?.Level ?? 1
	const totalDamage = level === 1 ? 185 : level === 2 ? 290 : level === 3 ? 395 : 500
	const currentRaw = Math.round(totalDamage * Math.min(1.0, elapsed / maxDuration))

	drawEndPos.x = illuminateOrigin.x + illuminateDirection.x * 1550
	drawEndPos.y = illuminateOrigin.y + illuminateDirection.y * 1550
	drawEndPos.z = illuminateOrigin.z
	drawWorldLine(canvas, illuminateOrigin, drawEndPos, waveLineColor, 2)

	const screenPos = RendererSDK.WorldToScreen(hero.Position)
	if (screenPos) {
		const spiritBuff = hero.GetBuffByName("modifier_keeper_of_the_light_spirit_form")
		const isSpirit = spiritBuff !== undefined && spiritBuff.IsValid
		const spiritDurationText =
			isSpirit && spiritBuff.RemainingTime > 0
				? ` [${Math.round(spiritBuff.RemainingTime)}s]`
				: ""
		const modeLabel = isSpirit
			? `SPIRIT CHARGING (Mobile)${spiritDurationText}`
			: "CHARGING ILLUMINATE"
		const text = `${modeLabel}: ${chargePct}% | ~${currentRaw} Dmg`
		drawTextPos.x = screenPos.x - 70
		drawTextPos.y = screenPos.y - 70
		canvas.Text(text, drawTextPos, {
			color: heroTextColor,
			size: 14,
			weight: 600,
			outline: true
		})
	}

	if (lockedTarget && lockedTarget.IsValid && lockedTarget.IsAlive && illuminate) {
		const targetScreen = RendererSDK.WorldToScreen(lockedTarget.Position)
		if (targetScreen) {
			const effectiveDmg = calculateCurrentIlluminateDamage(
				hero,
				lockedTarget,
				illuminate,
				elapsed
			)
			const isLethal = effectiveDmg >= lockedTarget.HP
			const infoText = `Wave Hit: ${Math.round(effectiveDmg)} / ${lockedTarget.HP} HP ${
				isLethal ? "[LETHAL KILL!]" : ""
			}`
			drawTargetTextPos.x = targetScreen.x - 60
			drawTargetTextPos.y = targetScreen.y - 45
			canvas.Text(infoText, drawTargetTextPos, {
				color: isLethal ? lethalTextColor : nonLethalTextColor,
				size: 14,
				weight: 600,
				outline: true
			})
		}
	}
})
