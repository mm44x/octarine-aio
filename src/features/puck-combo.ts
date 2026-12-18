import { addHeroComboNode, State } from "../menu"
import {
	type DraggablePanelState,
	drawDraggableTextPanel,
	type PanelTextLine
} from "../utils/canvas-helpers"
import { claimOrder } from "../utils/coordination"
import { executeOrbwalk } from "../utils/orbwalker"

const SURFACE = "mm44x-aio:puck-combo"
const COMBO_SPELLS = [
	"item_blink",
	"item_sheepstick",
	"item_orchid",
	"item_bloodthorn",
	"item_nullifier",
	"item_rod_of_atos",
	"item_ethereal_blade",
	"item_veil_of_discord",
	"item_shivas_guard",
	"puck_dream_coil",
	"puck_waning_rift",
	"puck_illusory_orb",
	"item_dagon",
	"puck_phase_shift"
]
const COMBO_ITEMS = [
	"item_blink",
	"item_sheepstick",
	"item_orchid",
	"item_bloodthorn",
	"item_nullifier",
	"item_rod_of_atos",
	"item_ethereal_blade",
	"item_veil_of_discord",
	"item_shivas_guard",
	"item_dagon",
	"item_black_king_bar",
	"item_cyclone"
]

const entry = addHeroComboNode("Puck Combo", "npc_dota_hero_puck", 0)
entry.IconTint = false
entry.IconAspectRatio = 1

const comboEnabled = entry.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Puck combo script",
	-1
)
const comboKey = entry.AddKeybind("Combo Key", "D", "Hold to execute Puck combo")

const clearCreepNode = entry.AddNode("Wave Clear & Escape (Key 1)")
const clearCreepKey = clearCreepNode.AddKeybind(
	"Clear Creep & Escape Key",
	"1",
	"Hold to clear creep wave with Waning Rift and escape with Illusory Orb + Auto-Jaunt"
)
const maxOrbDistance = clearCreepNode.AddSlider(
	"Max Orb Travel Distance",
	1950,
	1000,
	1950,
	50,
	"Maximum distance the escape Illusory Orb will travel towards safe fountain direction"
)
const autoJauntOnMax = clearCreepNode.AddToggle(
	"Auto-Jaunt on Max Distance",
	true,
	"Automatically cast Ethereal Jaunt to the escape orb when holding the key"
)

const lockTargetEnabled = entry.AddToggle(
	"Lock Target During Combo",
	true,
	"If enabled, locks onto a single target hero when pressing the combo key"
)
const comboRadius = entry.AddSlider("Target Search Radius", 900, 300, 1600)
const itemsSelector = entry.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, item !== "item_cyclone"])),
	"Toggle item usage in the combo"
)
const multiCoil = entry.AddToggle(
	"Multi-Hero Dream Coil",
	true,
	"Optimize Dream Coil placement to latch onto multiple clumped enemies"
)
const smartOrbWalkEnabled = entry.AddToggle("Enable Smart Orb Walk", true)
const smartOrbWalkDistancePct = entry.AddSlider(
	"Orb Walk Safe Distance %",
	80,
	10,
	100,
	0
)
const smartOrbWalkStopCancel = entry.AddToggle("Stop-to-Cancel Backswing", false)
const showStatusHUD = entry.AddToggle("Draw Status HUD", true)
const comboSequenceGrid = entry.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true]))
)

const sleeper = new TickSleeper()
const pSDK = new ParticlesSDK()
const canvas = new MenuSDK.Canvas(SURFACE, MenuSDK.EPanelLayer.Screen)
const statusPanel: DraggablePanelState = {
	pos: new Vector2(50, 400),
	dragging: false
}

let lockedTarget: Nullable<Hero>
let escapeOrbCastTime = 0

let hasDrawnCanvas = false

function clearCanvasIfDrawn(): void {
	if (hasDrawnCanvas) {
		hasDrawnCanvas = false
		canvas.Clear()
	}
}

function resetPuck(): void {
	sleeper.ResetTimer()
	lockedTarget = undefined
	escapeOrbCastTime = 0
	statusPanel.dragging = false
	hasDrawnCanvas = false
	pSDK.DestroyAll()
	canvas.Clear()
}

State.OnValue(toggle => {
	if (!toggle.value) {
		resetPuck()
	}
})
comboEnabled.OnValue(toggle => {
	if (!toggle.value) {
		resetPuck()
	}
})
showStatusHUD.OnValue(toggle => {
	if (!toggle.value) {
		statusPanel.dragging = false
		clearCanvasIfDrawn()
	}
})

EventsSDK.on("GameEnded", resetPuck)
EventsSDK.on("GameStarted", resetPuck)

function hasLocalHero(): boolean {
	return Boolean(
		LocalPlayer?.Hero?.IsValid && LocalPlayer.Hero.Name === "npc_dota_hero_puck"
	)
}

function findOptimalCoilPosition(hero: Hero, primaryTarget: Hero): Vector3 {
	if (!multiCoil.value) {
		return primaryTarget.Position.Clone()
	}
	const coilRadius = 375
	const enemies = EntityManager.GetEntitiesByClass(Hero).filter(
		enemy =>
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			!enemy.IsIllusion &&
			enemy.Distance2D(primaryTarget) <= coilRadius * 1.8
	)
	if (enemies.length <= 1) {
		return primaryTarget.Position.Clone()
	}
	let avgX = 0
	let avgY = 0
	let avgZ = 0
	for (let i = 0; i < enemies.length; i++) {
		avgX += enemies[i].Position.x
		avgY += enemies[i].Position.y
		avgZ += enemies[i].Position.z
	}
	return new Vector3(
		avgX / enemies.length,
		avgY / enemies.length,
		avgZ / enemies.length
	)
}

function executeOrderAndClaim(
	order: Parameters<typeof ExecuteOrder.PrepareOrder>[0],
	delay: number
): void {
	ExecuteOrder.PrepareOrder(order)
	claimOrder()
	sleeper.Sleep(delay)
}

function executeClearCreepCombo(hero: Hero): void {
	const isPhaseShifted = hero.HasBuffByName("modifier_puck_phase_shift")
	const jaunt = hero.GetAbilityByName("puck_ethereal_jaunt")
	const isJauntReady = Boolean(
		jaunt !== undefined &&
		jaunt.IsValid &&
		!jaunt.IsHidden &&
		jaunt.Level > 0 &&
		jaunt.Cooldown <= 0.1
	)

	if (isPhaseShifted && isJauntReady && jaunt !== undefined) {
		const phaseBuff = hero.GetBuffByName("modifier_puck_phase_shift")
		const remainingPhaseTime = phaseBuff !== undefined ? phaseBuff.RemainingTime : 0
		const orbTravelTime = GameState.RawServerTime - escapeOrbCastTime
		const maxOrbTravelDuration = maxOrbDistance.value / 651

		if (
			autoJauntOnMax.value &&
			(orbTravelTime >= maxOrbTravelDuration - 0.25 || remainingPhaseTime <= 0.2)
		) {
			executeOrderAndClaim(
				{
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
					issuers: [hero],
					ability: jaunt.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				},
				GameState.InputLag * 1000 + 100
			)
			escapeOrbCastTime = 0
		}
		return
	}

	if (
		isPhaseShifted ||
		hero.IsChanneling ||
		hero.IsStunned ||
		hero.IsSilenced ||
		hero.IsHexed ||
		sleeper.Sleeping
	) {
		return
	}

	const mousePos = InputManager.CursorOnWorld
	const delay = GameState.InputLag * 1000 + 40

	if (itemsSelector.IsEnabled("item_blink") && !hero.IsMuted) {
		const blink = hero.Items.find(
			item =>
				item.Name === "item_blink" ||
				item.Name === "item_swift_blink" ||
				item.Name === "item_overwhelming_blink" ||
				item.Name === "item_arcane_blink"
		)
		if (
			blink !== undefined &&
			blink.CanBeUsable &&
			blink.Cooldown <= 0.1 &&
			hero.Distance2D(mousePos) > 350
		) {
			executeOrderAndClaim(
				{
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
					issuers: [hero],
					position: mousePos,
					ability: blink.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				},
				delay
			)
			return
		}
	}

	const rift = hero.GetAbilityByName("puck_waning_rift")
	if (
		rift !== undefined &&
		rift.IsValid &&
		rift.Level > 0 &&
		rift.Cooldown <= 0.1 &&
		hero.Mana >= rift.ManaCost
	) {
		hero.CastPosition(rift, mousePos)
		claimOrder()
		sleeper.Sleep(delay + rift.CastPoint * 1000)
		return
	}

	const orb = hero.GetAbilityByName("puck_illusory_orb")
	if (
		orb !== undefined &&
		orb.IsValid &&
		orb.Level > 0 &&
		orb.Cooldown <= 0.1 &&
		hero.Mana >= orb.ManaCost
	) {
		const friendlyFountain = EntityManager.GetEntitiesByClass(Fountain).find(
			fountain => fountain.IsValid && !fountain.IsEnemy(hero)
		)
		const fountainPos =
			friendlyFountain !== undefined
				? friendlyFountain.Position.Clone()
				: hero.Team === Team.Radiant
					? new Vector3(-7400, -7300, 512)
					: new Vector3(7400, 7300, 512)

		const dir = fountainPos.Subtract(hero.Position).Normalize()
		const castDist = maxOrbDistance.value
		const castPos = hero.Position.Add(dir.MultiplyScalar(castDist))
		if (
			orb.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_VECTOR_TARGETING)
		) {
			hero.CastVectorTargetPosition(
				orb,
				castPos,
				hero.Position.Add(dir.MultiplyScalar(castDist))
			)
		} else {
			hero.CastPosition(orb, castPos)
		}
		claimOrder()
		escapeOrbCastTime = GameState.RawServerTime
		sleeper.Sleep(delay + orb.CastPoint * 1000)
		return
	}

	const phase = hero.GetAbilityByName("puck_phase_shift")
	if (
		phase !== undefined &&
		phase.IsValid &&
		phase.Level > 0 &&
		phase.Cooldown <= 0.1 &&
		hero.Mana >= phase.ManaCost
	) {
		executeOrderAndClaim(
			{
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: phase.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			},
			delay
		)
	}
}

EventsSDK.on("PostDataUpdate", delta => {
	if (!State.value || delta === 0 || !hasLocalHero() || ExecuteOrder.DisableHumanizer) {
		return
	}
	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		pSDK.DestroyByKey("puck_locked_target")
		return
	}

	const isHeroCombo = comboKey.isPressed
	const isCreepCombo = clearCreepKey.isPressed
	if (!isHeroCombo && !isCreepCombo) {
		lockedTarget = undefined
		escapeOrbCastTime = 0
		pSDK.DestroyByKey("puck_locked_target")
		return
	}

	if (isCreepCombo) {
		executeClearCreepCombo(hero)
		return
	}

	if (
		hero.IsChanneling ||
		hero.IsStunned ||
		hero.IsSilenced ||
		hero.IsHexed ||
		hero.HasBuffByName("modifier_puck_phase_shift")
	) {
		return
	}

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
					distToHero <= 1300 &&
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
		}
		if (lockedTarget === undefined) {
			lockedTarget = findNearestEnemy()
		}
		bestTarget = lockedTarget
	} else {
		bestTarget = findNearestEnemy()
	}

	if (bestTarget === undefined) {
		pSDK.DestroyByKey("puck_locked_target")
		return
	}

	pSDK.DrawCircle("puck_locked_target", bestTarget, 130, {
		Color: new Color(255, 60, 220, 220),
		Attachment: ParticleAttachment.PATTACH_ABSORIGIN_FOLLOW
	})

	if (sleeper.Sleeping) {
		return
	}

	const isTargetImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune
	const targetDist = hero.Distance2D(bestTarget)
	const delay = GameState.InputLag * 1000 + 50

	for (let i = 0; i < comboSequenceGrid.values.length; i++) {
		const entryName = comboSequenceGrid.values[i]
		if (!comboSequenceGrid.IsEnabled(entryName)) {
			continue
		}

		if (entryName === "item_blink") {
			if (itemsSelector.IsEnabled("item_blink") && !hero.IsMuted) {
				const blink = hero.Items.find(
					item =>
						item.Name === "item_blink" ||
						item.Name === "item_swift_blink" ||
						item.Name === "item_overwhelming_blink" ||
						item.Name === "item_arcane_blink"
				)
				if (
					blink !== undefined &&
					blink.CanBeUsable &&
					blink.Cooldown <= 0.1 &&
					hero.Mana >= blink.ManaCost &&
					targetDist > 400 &&
					targetDist <= 1200
				) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
							issuers: [hero],
							position: bestTarget.Position,
							ability: blink.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay + 50
					)
					return
				}
			}
			continue
		}

		if (entryName === "item_black_king_bar") {
			if (itemsSelector.IsEnabled("item_black_king_bar") && !hero.IsMuted) {
				const bkb = hero.GetItemByName("item_black_king_bar")
				if (
					bkb !== undefined &&
					bkb.CanBeUsable &&
					bkb.Cooldown <= 0.1 &&
					!hero.IsDebuffImmune
				) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
							issuers: [hero],
							ability: bkb.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay
					)
					return
				}
			}
			continue
		}

		if (entryName === "item_sheepstick") {
			if (
				itemsSelector.IsEnabled("item_sheepstick") &&
				!hero.IsMuted &&
				!isTargetImmune
			) {
				const hex = hero.GetItemByName("item_sheepstick")
				if (
					hex !== undefined &&
					hex.CanBeUsable &&
					hex.Cooldown <= 0.1 &&
					hero.Mana >= hex.ManaCost &&
					targetDist <= (hex.CastRange || 800)
				) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
							issuers: [hero],
							target: bestTarget.Index,
							ability: hex.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay
					)
					return
				}
			}
			continue
		}

		if (entryName === "item_orchid" || entryName === "item_bloodthorn") {
			if (
				(itemsSelector.IsEnabled("item_orchid") ||
					itemsSelector.IsEnabled("item_bloodthorn")) &&
				!hero.IsMuted &&
				!isTargetImmune
			) {
				const silenceItem =
					hero.GetItemByName("item_bloodthorn") ??
					hero.GetItemByName("item_orchid")
				if (
					silenceItem !== undefined &&
					silenceItem.CanBeUsable &&
					silenceItem.Cooldown <= 0.1 &&
					hero.Mana >= silenceItem.ManaCost &&
					targetDist <= (silenceItem.CastRange || 800)
				) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
							issuers: [hero],
							target: bestTarget.Index,
							ability: silenceItem.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay
					)
					return
				}
			}
			continue
		}

		if (entryName === "item_nullifier") {
			if (
				itemsSelector.IsEnabled("item_nullifier") &&
				!hero.IsMuted &&
				!isTargetImmune
			) {
				const nullifier = hero.GetItemByName("item_nullifier")
				if (
					nullifier !== undefined &&
					nullifier.CanBeUsable &&
					nullifier.Cooldown <= 0.1 &&
					hero.Mana >= nullifier.ManaCost &&
					targetDist <= (nullifier.CastRange || 800)
				) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
							issuers: [hero],
							target: bestTarget.Index,
							ability: nullifier.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay
					)
					return
				}
			}
			continue
		}

		if (entryName === "item_rod_of_atos") {
			if (
				itemsSelector.IsEnabled("item_rod_of_atos") &&
				!hero.IsMuted &&
				!isTargetImmune
			) {
				const atos = hero.GetItemByName("item_rod_of_atos")
				const gleipnir = hero.GetItemByName("item_gungir")
				const rootItem = gleipnir ?? atos
				if (
					rootItem !== undefined &&
					rootItem.CanBeUsable &&
					rootItem.Cooldown <= 0.1 &&
					hero.Mana >= rootItem.ManaCost
				) {
					if (rootItem.Name === "item_gungir") {
						executeOrderAndClaim(
							{
								orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
								issuers: [hero],
								position: bestTarget.Position,
								ability: rootItem.Index,
								queue: false,
								showEffects: true,
								isPlayerInput: false
							},
							delay
						)
						return
					}
					if (targetDist <= (rootItem.CastRange || 1000)) {
						executeOrderAndClaim(
							{
								orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
								issuers: [hero],
								target: bestTarget.Index,
								ability: rootItem.Index,
								queue: false,
								showEffects: true,
								isPlayerInput: false
							},
							delay
						)
						return
					}
				}
			}
			continue
		}

		if (entryName === "item_ethereal_blade") {
			if (
				itemsSelector.IsEnabled("item_ethereal_blade") &&
				!hero.IsMuted &&
				!isTargetImmune
			) {
				const eblade = hero.GetItemByName("item_ethereal_blade")
				if (
					eblade !== undefined &&
					eblade.CanBeUsable &&
					eblade.Cooldown <= 0.1 &&
					hero.Mana >= eblade.ManaCost &&
					targetDist <= (eblade.CastRange || 800)
				) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
							issuers: [hero],
							target: bestTarget.Index,
							ability: eblade.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay
					)
					return
				}
			}
			continue
		}

		if (entryName === "item_veil_of_discord") {
			if (
				itemsSelector.IsEnabled("item_veil_of_discord") &&
				!hero.IsMuted &&
				!isTargetImmune
			) {
				const veil = hero.GetItemByName("item_veil_of_discord")
				if (
					veil !== undefined &&
					veil.CanBeUsable &&
					veil.Cooldown <= 0.1 &&
					hero.Mana >= veil.ManaCost
				) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
							issuers: [hero],
							position: bestTarget.Position,
							ability: veil.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay
					)
					return
				}
			}
			continue
		}

		if (entryName === "item_shivas_guard") {
			if (itemsSelector.IsEnabled("item_shivas_guard") && !hero.IsMuted) {
				const shiva = hero.GetItemByName("item_shivas_guard")
				if (
					shiva !== undefined &&
					shiva.CanBeUsable &&
					shiva.Cooldown <= 0.1 &&
					hero.Mana >= shiva.ManaCost &&
					targetDist <= 900
				) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
							issuers: [hero],
							ability: shiva.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay
					)
					return
				}
			}
			continue
		}

		if (entryName === "item_dagon") {
			if (
				itemsSelector.IsEnabled("item_dagon") &&
				!hero.IsMuted &&
				!isTargetImmune
			) {
				const dagon = hero.Items.find(item => item.Name.startsWith("item_dagon"))
				if (
					dagon !== undefined &&
					dagon.CanBeUsable &&
					dagon.Cooldown <= 0.1 &&
					hero.Mana >= dagon.ManaCost &&
					targetDist <= (dagon.CastRange || 750)
				) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
							issuers: [hero],
							target: bestTarget.Index,
							ability: dagon.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay
					)
					return
				}
			}
			continue
		}

		if (entryName === "puck_dream_coil") {
			const coil = hero.GetAbilityByName("puck_dream_coil")
			if (
				coil !== undefined &&
				coil.IsValid &&
				coil.Level > 0 &&
				coil.Cooldown <= 0.1 &&
				hero.Mana >= coil.ManaCost
			) {
				const castRange = coil.CastRange > 0 ? coil.CastRange : 800
				if (targetDist <= castRange + 300) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
							issuers: [hero],
							position: findOptimalCoilPosition(hero, bestTarget),
							ability: coil.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay + coil.CastPoint * 1000
					)
					return
				}
			}
			continue
		}

		if (entryName === "puck_waning_rift") {
			const rift = hero.GetAbilityByName("puck_waning_rift")
			if (
				rift !== undefined &&
				rift.IsValid &&
				rift.Level > 0 &&
				rift.Cooldown <= 0.1 &&
				hero.Mana >= rift.ManaCost
			) {
				const maxLeapDist = 400
				const dir = bestTarget.Position.Subtract(hero.Position).Normalize()
				const leapDist = Math.min(targetDist, maxLeapDist)
				const leapPos = hero.Position.Add(dir.MultiplyScalar(leapDist))
				if (targetDist <= maxLeapDist + (rift.CastRange || 400)) {
					executeOrderAndClaim(
						{
							orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
							issuers: [hero],
							position: leapPos,
							ability: rift.Index,
							queue: false,
							showEffects: true,
							isPlayerInput: false
						},
						delay + rift.CastPoint * 1000
					)
					return
				}
			}
			continue
		}

		if (entryName === "puck_illusory_orb") {
			const orb = hero.GetAbilityByName("puck_illusory_orb")
			if (
				orb !== undefined &&
				orb.IsValid &&
				orb.Level > 0 &&
				orb.Cooldown <= 0.1 &&
				hero.Mana >= orb.ManaCost
			) {
				const castRange = orb.CastRange > 0 ? orb.CastRange : 1800
				if (targetDist <= castRange) {
					if (
						orb.HasBehavior(
							DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_VECTOR_TARGETING
						)
					) {
						hero.CastVectorTargetPosition(
							orb,
							bestTarget.Position,
							bestTarget.Position
						)
					} else {
						hero.CastPosition(orb, bestTarget.Position)
					}
					claimOrder()
					sleeper.Sleep(delay + orb.CastPoint * 1000)
					return
				}
			}
			continue
		}

		if (entryName === "puck_phase_shift") {
			const phase = hero.GetAbilityByName("puck_phase_shift")
			if (
				phase !== undefined &&
				phase.IsValid &&
				phase.Level > 0 &&
				phase.Cooldown <= 0.1 &&
				hero.Mana >= phase.ManaCost
			) {
				executeOrderAndClaim(
					{
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
						issuers: [hero],
						ability: phase.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					},
					delay
				)
				return
			}
		}
	}

	executeOrbwalk(hero, bestTarget, sleeper, {
		enabled: smartOrbWalkEnabled.value,
		safeDistancePct: smartOrbWalkDistancePct.value,
		stopToCancel: smartOrbWalkStopCancel.value
	})
})

EventsSDK.on("Draw2D", () => {
	if (
		!State.value ||
		!comboEnabled.value ||
		ExecuteOrder.DisableHumanizer ||
		!hasLocalHero() ||
		!showStatusHUD.value ||
		!GameState.CanDrawOverlays
	) {
		clearCanvasIfDrawn()
		return
	}
	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || !hero.IsAlive) {
		clearCanvasIfDrawn()
		return
	}
	hasDrawnCanvas = true

	const isHeroComboPressed = comboKey.isPressed
	const isCreepComboPressed = clearCreepKey.isPressed
	const statusText = isHeroComboPressed
		? "COMBO ACTIVE"
		: isCreepComboPressed
			? "CLEAR CREEP"
			: "READY"
	const statusColor = isHeroComboPressed
		? Color.Green
		: isCreepComboPressed
			? Color.Aqua
			: Color.White

	const coil = hero.GetAbilityByName("puck_dream_coil")
	const lines: PanelTextLine[] = [
		{ text: `[Puck Combo] Status: ${statusText}`, color: statusColor },
		{
			text: `  Target: ${lockedTarget !== undefined ? lockedTarget.Name.replace("npc_dota_hero_", "") : "None"}`,
			color: lockedTarget !== undefined ? Color.Yellow : Color.LightGray
		},
		{
			text: `  Dream Coil: ${(coil?.Cooldown ?? 0).toFixed(1)}s`,
			color: (coil?.Cooldown ?? 0) <= 0.1 ? Color.Green : Color.Red
		},
		{
			text: `  Max Orb Dist: ${maxOrbDistance.value} | Auto-Jaunt: ${autoJauntOnMax.value ? "ON" : "OFF"}`,
			color: Color.Aqua
		}
	]

	drawDraggableTextPanel(canvas, statusPanel, lines, {
		borderColor: isHeroComboPressed
			? new Color(255, 60, 220, 220)
			: new Color(0, 200, 255, 200),
		borderWidth: 1.5,
		padX: 10,
		padY: 8,
		minWidth: 160,
		defaultSize: 14,
		lineGap: 4
	})
})
