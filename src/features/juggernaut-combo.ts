import { addHeroComboNode, State } from "../menu"
import { claimOrder, hasOrderBeenIssued, isRealHero } from "../utils/coordination"
import { executeOrbwalk } from "../utils/orbwalker"

const COMBO_SPELLS = [
	"juggernaut_omni_slash",
	"juggernaut_blade_fury",
	"juggernaut_healing_ward"
]

const BLINK_ITEMS = [
	"item_blink",
	"item_swift_blink",
	"item_arcane_blink",
	"item_overwhelming_blink"
]

const COMBO_ITEMS = [
	"item_blink",
	"item_swift_blink",
	"item_arcane_blink",
	"item_overwhelming_blink",
	"item_phase_boots",
	"item_harpoon",
	"item_abyssal_blade",
	"item_diffusal_blade",
	"item_disperser",
	"item_nullifier",
	"item_bloodthorn",
	"item_orchid",
	"item_mjollnir",
	"item_manta",
	"item_mask_of_madness",
	"item_black_king_bar",
	"item_satanic",
	"item_ethereal_blade",
	"item_essence_distiller",
	"item_spirit_vessel",
	"item_urn_of_shadows"
]

const LINKEN_BREAKER_ITEMS = [
	"item_diffusal_blade",
	"item_disperser",
	"item_harpoon",
	"item_urn_of_shadows",
	"item_spirit_vessel",
	"item_orchid",
	"item_bloodthorn",
	"item_nullifier",
	"item_abyssal_blade",
	"item_ethereal_blade"
]

const DEFAULT_LINKEN_ENABLED: Record<string, boolean> = {
	item_diffusal_blade: true,
	item_disperser: true,
	item_harpoon: true,
	item_urn_of_shadows: true,
	item_spirit_vessel: true,
	item_orchid: false,
	item_bloodthorn: false,
	item_nullifier: false,
	item_abyssal_blade: false,
	item_ethereal_blade: false
}

const NULLIFIER_DISPEL_BUFFS = [
	"modifier_item_ghost_scepter",
	"modifier_item_ethereal_blade_ethereal",
	"modifier_item_aeon_disk_buff",
	"modifier_item_glimmer_cape_fade",
	"modifier_pugna_decrepify",
	"modifier_necrolyte_ghost_shroud_active",
	"modifier_windrunner_windrun"
]

const heroNode = addHeroComboNode("Juggernaut Combo", "npc_dota_hero_juggernaut", 0)
heroNode.IconTint = false
heroNode.IconAspectRatio = 1

const comboEnabled = heroNode.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Juggernaut combo script",
	-1
)
const comboKey = heroNode.AddKeybind(
	"Combo Key",
	"D",
	"Hold to execute full Juggernaut combo"
)
const comboRadius = heroNode.AddSlider("Target Search Radius", 1000, 400, 1500, 0)
const lockTargetEnabled = heroNode.AddToggle(
	"Lock Target During Combo",
	true,
	"Locks onto a single target hero when holding the combo key"
)

const defaultCombo = new Map<string, boolean>([
	["juggernaut_omni_slash", true],
	["juggernaut_blade_fury", true],
	["juggernaut_healing_ward", false]
])
const comboSequenceGrid = heroNode.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	defaultCombo,
	false
)
if (comboSequenceGrid.values.includes("juggernaut_swift_slash")) {
	comboSequenceGrid.RemoveImage("juggernaut_swift_slash")
}
for (const spell of COMBO_SPELLS) {
	if (!comboSequenceGrid.values.includes(spell)) {
		comboSequenceGrid.AddImage(spell, spell !== "juggernaut_healing_ward")
	}
}

const omniNode = heroNode.AddNode(
	"Omnislash",
	ImageData.GetSpellTexture("juggernaut_omni_slash")
)
omniNode.IconTint = false
omniNode.IconAspectRatio = 1
const omniProtectLinken = omniNode.AddToggle(
	"Skip Omnislash on Spell Block",
	true,
	"Avoid casting Omnislash into Linken's Sphere / Counterspell when no breaker item is ready"
)
const omniProtectEthereal = omniNode.AddToggle(
	"Skip Omnislash on Ethereal / Invulnerable",
	true,
	"Avoid wasting Omnislash on Ghost/Ethereal or invulnerable targets when Nullifier cannot dispel it"
)

const bladeFuryNode = heroNode.AddNode(
	"Blade Fury & Body Block",
	ImageData.GetSpellTexture("juggernaut_blade_fury")
)
bladeFuryNode.IconTint = false
bladeFuryNode.IconAspectRatio = 1
const bodyBlockEnabled = bladeFuryNode.AddToggle(
	"Predictive Body Block",
	true,
	"Position Juggernaut ahead of the enemy movement vector to physically block their retreat path"
)
const autoPhaseInBladeFury = bladeFuryNode.AddToggle(
	"Auto Phase Boots / Disperser",
	true,
	"Automatically activate Phase Boots or Disperser during Blade Fury for phased movement & max speed"
)
const drawBladeFuryRadius = bladeFuryNode.AddToggle(
	"Draw Blade Fury Radius",
	true,
	"Draw Blade Fury damage ring around Juggernaut during Blade Fury"
)
const drawBodyBlockPos = bladeFuryNode.AddToggle(
	"Draw Body Block Marker",
	true,
	"Draw a visual marker at the predicted cutoff/body block location"
)

const wardNode = heroNode.AddNode(
	"Healing Ward",
	ImageData.GetSpellTexture("juggernaut_healing_ward")
)
wardNode.IconTint = false
wardNode.IconAspectRatio = 1
const wardAutoFollow = wardNode.AddToggle(
	"Ward Auto Follow Juggernaut",
	true,
	"Automatically orders Healing Ward to follow Juggernaut safely while healing continuously"
)
const wardHpThreshold = wardNode.AddSlider(
	"Combo Ward Max HP %",
	100,
	10,
	100,
	0,
	"Cast Healing Ward during combo (when enabled in Combo Order) only when HP % is at or below this value"
)

const itemsNode = heroNode.AddNode(
	"Items Integration",
	ImageData.GetItemTexture("item_abyssal_blade")
)
itemsNode.IconTint = false
const itemsSelector = itemsNode.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, true])),
	"Enable or disable items for Juggernaut combo"
)
const blinkMode = itemsNode.AddDropdown(
	"Blink Dagger Usage",
	["Blink Directly to Target", "Blink Max Range Towards Target", "Disabled"],
	0,
	"How Blink Dagger initiates onto the target"
)
const bkbOnlyWhenVulnerable = itemsNode.AddToggle(
	"Smart BKB Timing",
	true,
	"Delay Black King Bar while Omnislash or Blade Fury is active or ready to cast in range"
)

const linkenBreakerNode = heroNode.AddNode(
	"Linken Breaker",
	ImageData.GetItemTexture("item_sphere")
)
linkenBreakerNode.IconTint = false
const linkenBreakerEnabled = linkenBreakerNode.AddToggle(
	"Enable Linken Breaker",
	true,
	"Automatically break Linken's Sphere and Mirror Shield with selected items before Omnislash or key disables"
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

const smartOrbWalkEnabled = heroNode.AddToggle(
	"Enable Smart Orb Walk",
	true,
	"Follow moving targets and cancel attack backswing outside Blade Fury / Omnislash"
)
const smartOrbWalkStopCancel = heroNode.AddToggle(
	"Stop-to-Cancel Backswing",
	false,
	"Use STOP before moving during backswing cancel for crisper animation break"
)

const juggOwner = new OrderOwner("mm44x-aio:juggernaut")
const sleeper = new TickSleeper()
const moveSleeper = new TickSleeper()
const wardSleeper = new TickSleeper()
const pSDK = new ParticlesSDK()
const trackedHealingWards = new Set<Unit>()

const scratchDir = new Vector3()
const scratchPerp = new Vector3()
const scratchToHero = new Vector3()
const scratchMovePos = new Vector3()
const scratchBlinkPos = new Vector3()
const scratchWardPos = new Vector3()
const scratchFogPos = new Vector3()
const scratchLastSeenPos = new Vector3()
const scratchLastSeenDir = new Vector3()
const scratchLastFuryDir = new Vector3()

const aquaLineColor = Color.Aqua.SetA(180)
const furyFillColor = new Color(255, 140, 0, 22)
const blockFillColor = new Color(0, 255, 255, 45)
const targetRingColor = new Color(255, 120, 0, 220)

let lockedTarget: Nullable<Hero>
let activeDrawTarget: Nullable<Hero>
let ringTargetIndex = -1
let lastOrder: Nullable<ExecuteOrder>
let currentBlockTargetPos: Nullable<Vector3>
let hasLastSeenTarget = false
let hasLastFuryDir = false
let lastSeenTargetSpeed = 300
let lastSeenTargetTime = 0
let bladeFuryZigzagSide = 1
let cachedBladeFuryRadius = 260

for (const unit of EntityManager.GetEntitiesByClass(Unit)) {
	if (unit.IsValid && unit.Name === "npc_dota_juggernaut_healing_ward") {
		trackedHealingWards.add(unit)
	}
}

EventsSDK.on("EntityCreated", ent => {
	if (ent instanceof Unit && ent.Name === "npc_dota_juggernaut_healing_ward") {
		trackedHealingWards.add(ent)
	}
})
EventsSDK.on("EntityDestroyed", ent => {
	if (ent instanceof Unit) {
		trackedHealingWards.delete(ent)
	}
})

function destroyTargetRing(): void {
	if (ringTargetIndex !== -1) {
		ringTargetIndex = -1
		pSDK.DestroyByKey("jugg_target_ring")
	}
}

function clearCombatState(): void {
	lockedTarget = undefined
	activeDrawTarget = undefined
	lastOrder = undefined
	currentBlockTargetPos = undefined
	hasLastSeenTarget = false
	hasLastFuryDir = false
	lastSeenTargetSpeed = 300
	lastSeenTargetTime = 0
	bladeFuryZigzagSide = 1
	destroyTargetRing()
	OrderPolicy.Release(juggOwner)
}

function resetState(): void {
	sleeper.ResetTimer()
	moveSleeper.ResetTimer()
	wardSleeper.ResetTimer()
	pSDK.DestroyAll()
	clearCombatState()
}

function fullMatchReset(): void {
	trackedHealingWards.clear()
	resetState()
}

function hasLocalHero(): boolean {
	const hero = LocalPlayer?.Hero
	return Boolean(hero && hero.IsValid && hero.Name === "npc_dota_hero_juggernaut")
}

function isBladeFury(hero: Hero): boolean {
	return hero.HasBuffByName("modifier_juggernaut_blade_fury")
}

function isSlashing(hero: Hero): boolean {
	return (
		hero.HasBuffByName("modifier_juggernaut_omnislash") ||
		hero.HasBuffByName("modifier_juggernaut_omnislash_invulnerability")
	)
}

function isOrderPending(order: Nullable<ExecuteOrder>): boolean {
	if (order === undefined) {
		return false
	}
	if (order.Stage === EOrderStage.Queued) {
		return true
	}
	return (
		order.Stage === EOrderStage.Sent &&
		Number.isFinite(order.DueBy) &&
		GameState.RawGameTime < order.DueBy &&
		GameState.RawGameTime - order.SentAt < 0.75
	)
}

function canIssueHeroOrder(hero: Hero): boolean {
	return (
		!hasOrderBeenIssued() &&
		OrderPolicy.YieldOf(hero, juggOwner) === EOrderYield.None &&
		!ExecuteOrder.CastOnItsWay(hero) &&
		!isOrderPending(lastOrder)
	)
}

function canIssueMoveOrder(hero: Hero): boolean {
	return (
		!moveSleeper.Sleeping &&
		!hasOrderBeenIssued() &&
		OrderPolicy.YieldOf(hero, juggOwner) === EOrderYield.None &&
		!ExecuteOrder.CastOnItsWay(hero) &&
		!isOrderPending(lastOrder)
	)
}

function trackIssuedOrder(order: ExecuteOrder, sleepMs: number): boolean {
	if (order.Stage === EOrderStage.Dropped || order.Stage === EOrderStage.Lost) {
		return false
	}
	lastOrder = order
	claimOrder()
	sleeper.Sleep(GameState.InputLag * 1000 + sleepMs)
	return true
}

function castNoTarget(
	hero: Hero,
	ability: Ability,
	sleepMs = 60,
	showEffects = true
): boolean {
	const order = ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [hero],
		ability: ability.Index,
		owner: juggOwner,
		replaces: true,
		queue: false,
		showEffects,
		isPlayerInput: false
	})
	return trackIssuedOrder(order, sleepMs)
}

function castTarget(
	hero: Hero,
	ability: Ability,
	target: Unit,
	sleepMs = 75,
	showEffects = true
): boolean {
	const order = ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [hero],
		target: target.Index,
		ability: ability.Index,
		owner: juggOwner,
		replaces: true,
		queue: false,
		showEffects,
		isPlayerInput: false
	})
	return trackIssuedOrder(order, sleepMs)
}

function castPosition(
	hero: Hero,
	ability: Ability,
	position: Vector3,
	sleepMs = 75,
	showEffects = true,
	aimAt?: Unit
): boolean {
	const order = ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		issuers: [hero],
		position: position.Clone(),
		ability: ability.Index,
		owner: juggOwner,
		replaces: true,
		aimAt,
		queue: false,
		showEffects,
		isPlayerInput: false
	})
	return trackIssuedOrder(order, sleepMs)
}

function issueBladeFuryMove(hero: Hero, position: Vector3, minSleepMs = 55): void {
	if (!canIssueMoveOrder(hero)) {
		return
	}
	const order = ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION,
		issuers: [hero],
		position: position.Clone(),
		owner: juggOwner,
		replaces: true,
		queue: false,
		showEffects: false,
		isPlayerInput: false
	})
	if (order.Stage !== EOrderStage.Dropped && order.Stage !== EOrderStage.Lost) {
		claimOrder()
		moveSleeper.Sleep(GameState.InputLag * 1000 + minSleepMs)
	}
}

function isWalkableTerrain(pos: Vector3): boolean {
	if (!GridNav) {
		return true
	}
	const flags = GridNav.GetCellFlagsForPos(pos)
	if (flags === 0) {
		return false
	}
	return (
		flags.hasBit(GridNavCellFlags.Walkable) &&
		!flags.hasBit(GridNavCellFlags.Tree) &&
		!flags.hasBit(GridNavCellFlags.MovementBlocker)
	)
}

function findWalkableNear(preferred: Vector3, fallback: Vector3, out: Vector3): Vector3 {
	if (isWalkableTerrain(preferred)) {
		out.CopyFrom(preferred)
		return out
	}
	const midX = (preferred.x + fallback.x) * 0.5
	const midY = (preferred.y + fallback.y) * 0.5
	out.SetVector(midX, midY, fallback.z)
	if (isWalkableTerrain(out)) {
		return out
	}
	out.CopyFrom(fallback)
	return out
}

function hasSpellBlock(target: Hero, atTime = GameState.RawGameTime + 0.05): boolean {
	return (
		target.IsLinkensProtected ||
		target.HasLinkenAtTime(0.05) ||
		target.SpellBlockAt(atTime)
	)
}

function hasNullifiableBuff(target: Hero): boolean {
	if (target.IsGhost || target.IsAttackImmune) {
		return true
	}
	for (let i = 0; i < NULLIFIER_DISPEL_BUFFS.length; i++) {
		if (target.HasBuffByName(NULLIFIER_DISPEL_BUFFS[i])) {
			return true
		}
	}
	return false
}

function isItemEnabled(name: string): boolean {
	return itemsSelector.IsEnabled(name)
}

function getEnabledBlinkItem(hero: Hero): Nullable<Item> {
	for (let i = 0; i < BLINK_ITEMS.length; i++) {
		const name = BLINK_ITEMS[i]
		if (!isItemEnabled(name)) {
			continue
		}
		const item = hero.GetItemByName(name)
		if (item !== undefined && item.IsValid && item.CanBeCasted()) {
			return item
		}
	}
	return undefined
}

function getPreferredEnemyItem(hero: Hero, names: readonly string[]): Nullable<Item> {
	for (let i = 0; i < names.length; i++) {
		const name = names[i]
		if (!isItemEnabled(name)) {
			continue
		}
		const item = hero.GetItemByName(name)
		if (item !== undefined && item.IsValid && item.CanBeCasted()) {
			return item
		}
	}
	return undefined
}

function getBladeFuryRadius(hero: Hero): number {
	const fury = hero.GetAbilityByClass(juggernaut_blade_fury)
	if (fury !== undefined && fury.IsValid && fury.AOERadius > 0) {
		cachedBladeFuryRadius = fury.AOERadius
	}
	return cachedBladeFuryRadius
}

function canCastTargetedItem(hero: Hero, item: Item, target: Hero): boolean {
	if (!target.IsVisible || target.IsInvulnerable || target.UntargetableBy(hero)) {
		return false
	}
	if (!item.CanTarget(target)) {
		return false
	}
	if (item.CanHit(target)) {
		return true
	}
	const fallbackRange = item.CastRange > 0 ? item.CastRange : 600
	return hero.Distance2D(target) <= fallbackRange + hero.HullRadius + target.HullRadius
}

function getActiveBreakerItem(hero: Hero, target: Hero): Nullable<Item> {
	if (!linkenBreakerEnabled.value || !target.IsVisible || target.IsInvulnerable) {
		return undefined
	}
	const now = GameState.RawGameTime
	for (let i = 0; i < linkenBreakerGrid.values.length; i++) {
		const itemName = linkenBreakerGrid.values[i]
		if (!linkenBreakerGrid.IsEnabled(itemName)) {
			continue
		}
		const item = hero.GetItemByName(itemName)
		if (item === undefined || !item.IsValid || !item.CanBeCasted()) {
			continue
		}
		if (!item.CanTarget(target) || !item.CanHitAt(target, now + item.CastDelay)) {
			continue
		}
		if (!item.CanHit(target)) {
			continue
		}
		return item
	}
	return undefined
}

function tryBreakLinken(hero: Hero, target: Hero): boolean {
	if (hero.IsMuted || !hasSpellBlock(target)) {
		return false
	}
	const breaker = getActiveBreakerItem(hero, target)
	if (breaker === undefined) {
		return false
	}
	return castTarget(hero, breaker, target, 80)
}

function trySelfDispel(hero: Hero, target: Hero): boolean {
	if (hero.IsMuted || (!hero.IsSilenced && !hero.IsRooted)) {
		return false
	}
	if (isItemEnabled("item_manta")) {
		const manta = hero.GetItemByClass(item_manta)
		if (manta !== undefined && manta.CanBeCasted()) {
			return castNoTarget(hero, manta, 60)
		}
	}
	if (isItemEnabled("item_disperser")) {
		const disperser = hero.GetItemByClass(item_disperser)
		if (disperser !== undefined && disperser.CanBeCasted()) {
			return castTarget(hero, disperser, hero, 70)
		}
	}
	if (
		hero.IsSilenced &&
		isItemEnabled("item_black_king_bar") &&
		!hero.IsDebuffImmune &&
		!hero.HasBuffByName("modifier_black_king_bar_immune")
	) {
		const bkb = hero.GetItemByClass(item_black_king_bar)
		if (bkb !== undefined && bkb.CanBeCasted()) {
			const dist = hero.Distance2D(target)
			const omni = hero.GetAbilityByClass(juggernaut_omni_slash)
			const fury = hero.GetAbilityByClass(juggernaut_blade_fury)
			const wantOmni =
				comboSequenceGrid.IsEnabled("juggernaut_omni_slash") &&
				omni !== undefined &&
				omni.IsValid &&
				omni.IsReady &&
				dist <= omni.ReachOf(target) + 120
			const wantFury =
				comboSequenceGrid.IsEnabled("juggernaut_blade_fury") &&
				fury !== undefined &&
				fury.IsValid &&
				fury.IsReady &&
				dist <= 340
			if (wantOmni || wantFury) {
				return castNoTarget(hero, bkb, 55)
			}
		}
	}
	return false
}

function tryBlinkEngage(hero: Hero, target: Hero, engageReach: number): boolean {
	if (
		hero.IsMuted ||
		hero.IsRooted ||
		blinkMode.SelectedID === 2 ||
		!target.IsVisible
	) {
		return false
	}
	const blink = getEnabledBlinkItem(hero)
	if (blink === undefined) {
		return false
	}

	const dist = hero.Distance2D(target)
	const minBlinkGap = Math.max(340, engageReach + 25)
	if (dist <= minBlinkGap) {
		return false
	}

	const blinkRange = blink.CastRange > 0 ? blink.CastRange : 1200
	const predicted = target.IsMoving
		? target.GetPredictionPosition(GameState.InputLag + 0.06, true)
		: target.Position
	scratchBlinkPos.CopyFrom(predicted)
	if (isBladeFury(hero) && target.IsMoving) {
		scratchBlinkPos.x += target.Forward.x * 60
		scratchBlinkPos.y += target.Forward.y * 60
	}

	const distToSpot = hero.Distance2D(scratchBlinkPos)
	if (distToSpot <= blinkRange - 15) {
		findWalkableNear(scratchBlinkPos, target.Position, scratchMovePos)
		return castPosition(hero, blink, scratchMovePos, 70, true, target)
	}

	const canDirectClamp =
		blinkMode.SelectedID === 0 &&
		distToSpot <= blinkRange + Math.max(140, engageReach - 40)
	if (blinkMode.SelectedID !== 1 && !canDirectClamp) {
		return false
	}

	scratchDir.CopyFrom(scratchBlinkPos).SubtractForThis(hero.Position)
	scratchDir.z = 0
	if (scratchDir.Length2D < 1) {
		return false
	}
	scratchDir.Normalize()
	scratchBlinkPos
		.CopyFrom(hero.Position)
		.AddForThis(scratchDir.MultiplyScalarForThis(blinkRange - 15))
	findWalkableNear(scratchBlinkPos, target.Position, scratchMovePos)
	if (hero.Distance2D(scratchMovePos) > blinkRange) {
		return false
	}
	return castPosition(hero, blink, scratchMovePos, 70, true, target)
}

function tryCastHarpoon(hero: Hero, target: Hero, minTriggerDist: number): boolean {
	if (hero.IsMuted || hero.IsRooted || !isItemEnabled("item_harpoon")) {
		return false
	}
	const harpoon = hero.GetItemByClass(item_harpoon)
	if (harpoon === undefined || !harpoon.CanBeCasted()) {
		return false
	}
	if (hero.Distance2D(target) <= minTriggerDist) {
		return false
	}
	if (!canCastTargetedItem(hero, harpoon, target)) {
		return false
	}
	return castTarget(hero, harpoon, target, 80)
}

function tryCastPhaseOrDisperserSpeed(
	hero: Hero,
	target: Hero,
	forceForBladeFury: boolean
): boolean {
	if (hero.IsMuted || hero.HasNoCollision) {
		return false
	}

	const dist = hero.Distance2D(target)
	if (!forceForBladeFury && dist <= Math.max(220, hero.GetAttackRange(target) + 45)) {
		return false
	}

	if (isItemEnabled("item_phase_boots") || forceForBladeFury) {
		const phase = hero.GetItemByClass(item_phase_boots)
		if (
			phase !== undefined &&
			phase.CanBeCasted() &&
			!hero.HasBuffByName("modifier_item_phase_boots_active")
		) {
			return castNoTarget(hero, phase, 45, false)
		}
	}

	if (
		forceForBladeFury &&
		(isItemEnabled("item_disperser") || autoPhaseInBladeFury.value)
	) {
		const disperser = hero.GetItemByClass(item_disperser)
		if (
			disperser !== undefined &&
			disperser.CanBeCasted() &&
			!hero.HasBuffByName("modifier_disperser_movespeed_buff")
		) {
			return castTarget(hero, disperser, hero, 65, false)
		}
	}

	return false
}

function tryCastNullifier(
	hero: Hero,
	target: Hero,
	proactiveRange: number,
	targetHasSpellBlock: boolean
): boolean {
	if (
		hero.IsMuted ||
		targetHasSpellBlock ||
		!isItemEnabled("item_nullifier") ||
		target.IsMagicImmune ||
		target.IsDebuffImmune
	) {
		return false
	}
	const nullifier = hero.GetItemByClass(item_nullifier)
	if (
		nullifier === undefined ||
		!nullifier.CanBeCasted() ||
		target.HasBuffByName("modifier_item_nullifier_mute") ||
		!canCastTargetedItem(hero, nullifier, target)
	) {
		return false
	}

	const shouldCast =
		hasNullifiableBuff(target) || hero.Distance2D(target) <= proactiveRange
	if (!shouldCast) {
		return false
	}
	return castTarget(hero, nullifier, target, 70)
}

function tryCastAbyssal(hero: Hero, target: Hero, targetHasSpellBlock: boolean): boolean {
	if (hero.IsMuted || targetHasSpellBlock || !isItemEnabled("item_abyssal_blade")) {
		return false
	}
	const abyssal = hero.GetItemByClass(item_abyssal_blade)
	if (
		abyssal === undefined ||
		!abyssal.CanBeCasted() ||
		!canCastTargetedItem(hero, abyssal, target)
	) {
		return false
	}
	const now = GameState.RawGameTime
	const stunLeft = target.StateUntil(modifierstate.MODIFIER_STATE_STUNNED) - now
	const hexLeft = target.StateUntil(modifierstate.MODIFIER_STATE_HEXED) - now
	if (stunLeft > 0.15 || hexLeft > 0.15) {
		return false
	}
	return castTarget(hero, abyssal, target, 75)
}

function tryCastSilence(hero: Hero, target: Hero, targetHasSpellBlock: boolean): boolean {
	if (
		hero.IsMuted ||
		targetHasSpellBlock ||
		target.IsMagicImmune ||
		target.IsDebuffImmune
	) {
		return false
	}
	const silence = getPreferredEnemyItem(hero, ["item_bloodthorn", "item_orchid"])
	if (silence === undefined || !canCastTargetedItem(hero, silence, target)) {
		return false
	}
	if (
		target.HasBuffByName("modifier_bloodthorn_debuff") ||
		target.HasBuffByName("modifier_orchid_malevolence_debuff")
	) {
		return false
	}
	return castTarget(hero, silence, target, 70)
}

function tryCastSlowItem(
	hero: Hero,
	target: Hero,
	targetHasSpellBlock: boolean
): boolean {
	if (
		hero.IsMuted ||
		targetHasSpellBlock ||
		target.IsMagicImmune ||
		target.IsDebuffImmune
	) {
		return false
	}
	const slowItem = getPreferredEnemyItem(hero, [
		"item_disperser",
		"item_diffusal_blade"
	])
	if (slowItem === undefined || !canCastTargetedItem(hero, slowItem, target)) {
		return false
	}
	if (
		target.HasBuffByName("modifier_disperser_attack_debuff") ||
		target.HasBuffByName("modifier_item_diffusal_blade_slow")
	) {
		return false
	}
	return castTarget(hero, slowItem, target, 70)
}

function tryCastDotItems(
	hero: Hero,
	target: Hero,
	targetHasSpellBlock: boolean
): boolean {
	if (
		hero.IsMuted ||
		targetHasSpellBlock ||
		target.IsMagicImmune ||
		target.IsDebuffImmune ||
		!target.IsVisible ||
		target.IsInvulnerable
	) {
		return false
	}

	if (isItemEnabled("item_essence_distiller")) {
		const distiller = hero.GetItemByClass(item_essence_distiller)
		if (
			distiller !== undefined &&
			distiller.CanBeCasted() &&
			!target.HasBuffByName("modifier_item_essence_distiller_damage")
		) {
			const castRange = distiller.CastRange > 0 ? distiller.CastRange : 750
			if (
				distiller.HasBehavior(
					DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET
				) &&
				canCastTargetedItem(hero, distiller, target)
			) {
				return castTarget(hero, distiller, target, 70)
			}
			if (hero.Distance2D(target) <= castRange + 80) {
				const castPos = target.IsMoving
					? target.GetPredictionPosition(GameState.InputLag + 0.08, true)
					: target.Position
				return castPosition(hero, distiller, castPos, 70, true, target)
			}
		}
	}

	const vessel = getPreferredEnemyItem(hero, [
		"item_spirit_vessel",
		"item_urn_of_shadows"
	])
	if (
		vessel !== undefined &&
		canCastTargetedItem(hero, vessel, target) &&
		!target.HasBuffByName("modifier_item_spirit_vessel_damage") &&
		!target.HasBuffByName("modifier_item_urn_damage")
	) {
		return castTarget(hero, vessel, target, 70)
	}

	return false
}

function tryCastEtherealBlade(
	hero: Hero,
	target: Hero,
	targetHasSpellBlock: boolean,
	blockForPhysical: boolean
): boolean {
	if (
		hero.IsMuted ||
		blockForPhysical ||
		targetHasSpellBlock ||
		!isItemEnabled("item_ethereal_blade") ||
		target.IsMagicImmune ||
		target.IsDebuffImmune ||
		target.IsGhost ||
		target.HasBuffByName("modifier_item_ethereal_blade_ethereal")
	) {
		return false
	}
	const eblade = hero.GetItemByClass(item_ethereal_blade)
	if (eblade === undefined || !eblade.CanBeCasted()) {
		return false
	}
	if (!canCastTargetedItem(hero, eblade, target)) {
		return false
	}
	return castTarget(hero, eblade, target, 75)
}

function tryCastCombatBuffs(
	hero: Hero,
	target: Hero,
	allowBkb: boolean,
	allowMom: boolean
): boolean {
	if (hero.IsMuted) {
		return false
	}
	const dist = hero.Distance2D(target)

	if (
		allowBkb &&
		isItemEnabled("item_black_king_bar") &&
		!isBladeFury(hero) &&
		!isSlashing(hero) &&
		!hero.IsDebuffImmune &&
		!hero.HasBuffByName("modifier_black_king_bar_immune")
	) {
		const bkb = hero.GetItemByClass(item_black_king_bar)
		if (bkb !== undefined && bkb.CanBeCasted() && dist <= 650) {
			return castNoTarget(hero, bkb, 55)
		}
	}

	if (
		isItemEnabled("item_satanic") &&
		hero.HPPercent <= 45 &&
		!hero.HasBuffByName("modifier_item_satanic_unholy") &&
		(hero.HasScepter || !isBladeFury(hero)) &&
		dist <= 400
	) {
		const satanic = hero.GetItemByClass(item_satanic)
		if (satanic !== undefined && satanic.CanBeCasted()) {
			return castNoTarget(hero, satanic, 55)
		}
	}

	if (
		allowMom &&
		isItemEnabled("item_mask_of_madness") &&
		!hero.HasBuffByName("modifier_item_mask_of_madness_berserk") &&
		dist <= 400
	) {
		const mom = hero.GetItemByClass(item_mask_of_madness)
		if (mom !== undefined && mom.CanBeCasted()) {
			return castNoTarget(hero, mom, 55)
		}
	}

	if (
		isItemEnabled("item_mjollnir") &&
		!isSlashing(hero) &&
		!hero.HasBuffByName("modifier_item_mjollnir_static") &&
		dist <= 550
	) {
		const mjollnir = hero.GetItemByClass(item_mjollnir)
		if (mjollnir !== undefined && mjollnir.CanBeCasted()) {
			return castTarget(hero, mjollnir, hero, 60)
		}
	}

	if (isItemEnabled("item_manta") && dist <= 450) {
		const manta = hero.GetItemByClass(item_manta)
		if (manta !== undefined && manta.CanBeCasted()) {
			return castNoTarget(hero, manta, 60)
		}
	}

	return false
}

function getOwnedAliveHealingWards(hero: Hero): Unit[] {
	const localPlayerId = LocalPlayer?.PlayerID ?? -1
	const result: Unit[] = []
	for (const unit of trackedHealingWards) {
		if (!unit.IsValid || !unit.IsAlive) {
			continue
		}
		if (
			!unit.IsEnemy(hero) &&
			(unit.IsControllable || unit.PlayerOwnerID === localPlayerId)
		) {
			result.push(unit)
		}
	}
	return result
}

function tryCastHealingWard(hero: Hero, target: Hero): boolean {
	if (hero.IsSilenced || hero.HPPercent > wardHpThreshold.value) {
		return false
	}
	const ward = hero.GetAbilityByClass(juggernaut_healing_ward)
	if (ward === undefined || !ward.IsValid || !ward.CanBeCasted()) {
		return false
	}
	if (getOwnedAliveHealingWards(hero).length > 0) {
		return false
	}

	const castRange = ward.CastRange > 0 ? ward.CastRange : 350
	scratchDir.CopyFrom(hero.Position).SubtractForThis(target.Position)
	scratchDir.z = 0
	if (scratchDir.Length2D > 1) {
		scratchDir.Normalize()
	} else {
		scratchDir.SetVector(-hero.Forward.x, -hero.Forward.y, 0)
	}
	scratchWardPos
		.CopyFrom(hero.Position)
		.AddForThis(scratchDir.MultiplyScalarForThis(Math.min(180, castRange - 20)))
	findWalkableNear(scratchWardPos, hero.Position, scratchMovePos)

	return castPosition(hero, ward, scratchMovePos, ward.CastPoint * 1000 + 120, true)
}

function findNearestThreatEnemy(hero: Hero, maxRange: number): Nullable<Hero> {
	let nearest: Nullable<Hero>
	let minDist = maxRange
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (!isRealHero(enemy) || !enemy.IsVisible || !enemy.IsEnemy(hero)) {
			continue
		}
		const dist = hero.Distance2D(enemy)
		if (dist < minDist) {
			minDist = dist
			nearest = enemy
		}
	}
	return nearest
}

function handleHealingWardFollow(hero: Hero, activeTarget: Nullable<Hero>): void {
	if (
		!wardAutoFollow.value ||
		wardSleeper.Sleeping ||
		hasOrderBeenIssued() ||
		ExecuteOrder.CastOnItsWay(hero) ||
		hero.IsInAbilityPhase
	) {
		return
	}

	const wards = getOwnedAliveHealingWards(hero)
	if (wards.length === 0) {
		return
	}

	const threat =
		activeTarget !== undefined && activeTarget.IsVisible
			? activeTarget
			: findNearestThreatEnemy(hero, 750)

	let ordered = false
	for (let i = 0; i < wards.length; i++) {
		const ward = wards[i]
		if (threat !== undefined && hero.Distance2D(threat) <= 750) {
			scratchDir.CopyFrom(hero.Position).SubtractForThis(threat.Position)
			scratchDir.z = 0
			if (scratchDir.Length2D > 1) {
				scratchDir.Normalize()
			} else {
				scratchDir.SetVector(-hero.Forward.x, -hero.Forward.y, 0)
			}
			scratchWardPos
				.CopyFrom(hero.Position)
				.AddForThis(scratchDir.MultiplyScalarForThis(240))
			findWalkableNear(scratchWardPos, hero.Position, scratchMovePos)

			const wardDistToSafe = ward.Distance2D(scratchMovePos)
			const wardDistToThreat = ward.Distance2D(threat)
			if (
				wardDistToSafe > 110 &&
				(!ward.IsMoving || ward.Distance2D(hero) > 350 || wardDistToThreat < 220)
			) {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION,
					issuers: [ward],
					position: scratchMovePos.Clone(),
					queue: false,
					showEffects: false,
					isPlayerInput: false
				})
				ordered = true
			}
		} else if (
			ward.Distance2D(hero) > 190 &&
			(!ward.IsMoving || ward.Distance2D(hero) > 260)
		) {
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_TARGET,
				issuers: [ward],
				target: hero.Index,
				queue: false,
				showEffects: false,
				isPlayerInput: false
			})
			ordered = true
		}
	}

	if (ordered) {
		wardSleeper.Sleep(400)
	}
}

function updateLastSeenTarget(target: Hero, now: number): void {
	if (!target.IsVisible) {
		return
	}
	scratchLastSeenPos.CopyFrom(target.Position)
	scratchLastSeenDir.CopyFrom(target.Forward).SetZ(0)
	if (scratchLastSeenDir.Length2D > 0.05) {
		scratchLastSeenDir.Normalize()
	} else {
		scratchLastSeenDir.SetVector(0, 0, 0)
	}
	lastSeenTargetSpeed = target.MoveSpeed > 50 ? target.MoveSpeed : 300
	lastSeenTargetTime = now
	hasLastSeenTarget = true
}

function computeFogChasePos(now: number, out: Vector3): boolean {
	if (!hasLastSeenTarget) {
		return false
	}
	const fogDuration = now - lastSeenTargetTime
	const travelDist = Math.min(340, lastSeenTargetSpeed * Math.max(0, fogDuration) + 50)
	out.CopyFrom(scratchLastSeenPos).AddForThis(
		scratchDir.CopyFrom(scratchLastSeenDir).MultiplyScalarForThis(travelDist)
	)
	findWalkableNear(out, scratchLastSeenPos, out)
	return true
}

function executeBladeFuryItems(hero: Hero, target: Hero): boolean {
	if (hero.IsMuted || !target.IsVisible) {
		return false
	}

	const furyRadius = getBladeFuryRadius(hero)
	const hasScepter = hero.HasScepter
	const targetHasSpellBlock = hasSpellBlock(target)

	if (tryBlinkEngage(hero, target, furyRadius)) {
		return true
	}

	if (tryCastHarpoon(hero, target, furyRadius + 25)) {
		return true
	}

	if (autoPhaseInBladeFury.value) {
		const toJuggX = hero.Position.x - target.Position.x
		const toJuggY = hero.Position.y - target.Position.y
		const forwardDist = toJuggX * target.Forward.x + toJuggY * target.Forward.y
		if (
			(forwardDist < 40 || hero.Distance2D(target) > 130) &&
			tryCastPhaseOrDisperserSpeed(hero, target, true)
		) {
			return true
		}
	}

	if (targetHasSpellBlock && tryBreakLinken(hero, target)) {
		return true
	}

	if (tryCastNullifier(hero, target, hasScepter ? 600 : 420, targetHasSpellBlock)) {
		return true
	}

	if (tryCastAbyssal(hero, target, targetHasSpellBlock)) {
		return true
	}

	if (tryCastSlowItem(hero, target, targetHasSpellBlock)) {
		return true
	}

	if (tryCastSilence(hero, target, targetHasSpellBlock)) {
		return true
	}

	if (
		comboSequenceGrid.IsEnabled("juggernaut_healing_ward") &&
		tryCastHealingWard(hero, target)
	) {
		return true
	}

	if (tryCastCombatBuffs(hero, target, false, false)) {
		return true
	}

	const omni = hero.GetAbilityByClass(juggernaut_omni_slash)
	const omniPreferredAfterSpin =
		comboSequenceGrid.IsEnabled("juggernaut_omni_slash") &&
		omni !== undefined &&
		omni.IsValid &&
		omni.Level > 0 &&
		omni.Cooldown <= 1.2 &&
		hero.Mana >= omni.ManaCost
	if (
		tryCastEtherealBlade(
			hero,
			target,
			targetHasSpellBlock,
			hasScepter || omniPreferredAfterSpin
		)
	) {
		return true
	}

	return tryCastDotItems(hero, target, targetHasSpellBlock)
}

function handleBladeFuryChase(hero: Hero, target: Hero): void {
	const now = GameState.RawGameTime

	if (
		!sleeper.Sleeping &&
		canIssueHeroOrder(hero) &&
		executeBladeFuryItems(hero, target)
	) {
		return
	}

	if (!target.IsVisible) {
		hasLastFuryDir = false
		if (now - lastSeenTargetTime <= 1.5 && computeFogChasePos(now, scratchMovePos)) {
			currentBlockTargetPos = scratchMovePos.Clone()
			issueBladeFuryMove(hero, scratchMovePos, 55)
			return
		}
		const cursorWorld = InputManager.CursorOnWorld
		if (cursorWorld) {
			currentBlockTargetPos = cursorWorld.Clone()
			issueBladeFuryMove(hero, cursorWorld, 60)
		}
		return
	}

	const dist = hero.Distance2D(target)
	const targetIsMoving =
		target.IsMoving && target.MoveSpeed > 50 && !target.IsStunned && !target.IsRooted

	if (!targetIsMoving || !bodyBlockEnabled.value) {
		hasLastFuryDir = false
		const stayDist = hero.HasScepter
			? Math.min(115, Math.max(65, hero.GetAttackRange(target) - 25))
			: 75
		if (dist <= stayDist) {
			currentBlockTargetPos = target.Position.Clone()
			return
		}
		currentBlockTargetPos = target.Position.Clone()
		issueBladeFuryMove(hero, target.Position, 60)
		return
	}

	scratchDir.CopyFrom(target.Forward).SetZ(0)
	if (scratchDir.Length2D < 0.05) {
		scratchDir.CopyFrom(hero.Forward).SetZ(0)
	}
	if (scratchDir.Length2D >= 0.01) {
		scratchDir.Normalize()
	} else {
		scratchDir.SetVector(1, 0, 0)
	}

	if (hasLastFuryDir && scratchDir.Dot(scratchLastFuryDir) < 0.5) {
		moveSleeper.ResetTimer()
	}
	scratchLastFuryDir.CopyFrom(scratchDir)
	hasLastFuryDir = true

	if (moveSleeper.Sleeping) {
		return
	}

	scratchPerp.SetVector(-scratchDir.y, scratchDir.x, 0)
	const heroProg = hero.Position.x * scratchDir.x + hero.Position.y * scratchDir.y
	const targetProg = target.Position.x * scratchDir.x + target.Position.y * scratchDir.y
	const leadDelta = heroProg - targetProg

	scratchToHero.CopyFrom(hero.Position).SubtractForThis(target.Position).SetZ(0)
	const latDiff = scratchToHero.x * scratchPerp.x + scratchToHero.y * scratchPerp.y

	const isPhased =
		hero.HasNoCollision ||
		hero.HasBuffByName("modifier_item_phase_boots_active") ||
		hero.HasBuffByName("modifier_disperser_movespeed_buff")

	const requiredLead = hero.HullRadius + target.HullRadius + 6

	if (dist > 145) {
		const leadTime = Math.min(0.45, dist / Math.max(hero.MoveSpeed, 300))
		const predicted = target.GetPredictionPosition(leadTime, true)
		scratchMovePos
			.CopyFrom(predicted)
			.AddForThis(scratchDir.MultiplyScalar(requiredLead + 24))
		findWalkableNear(scratchMovePos, predicted, scratchMovePos)
		currentBlockTargetPos = scratchMovePos.Clone()
		issueBladeFuryMove(hero, scratchMovePos, 55)
		return
	}

	if (leadDelta < requiredLead - 14) {
		if (isPhased) {
			scratchMovePos
				.CopyFrom(target.Position)
				.AddForThis(scratchDir.MultiplyScalar(requiredLead + 34))
		} else {
			const flankSide = latDiff >= 0 ? 1 : -1
			const flankOffset = flankSide * (hero.HullRadius + target.HullRadius + 10)
			scratchMovePos
				.CopyFrom(target.Position)
				.AddForThis(scratchDir.MultiplyScalar(requiredLead + 32))
				.AddForThis(scratchPerp.MultiplyScalar(flankOffset))
		}
		findWalkableNear(scratchMovePos, target.Position, scratchMovePos)
		currentBlockTargetPos = scratchMovePos.Clone()
		issueBladeFuryMove(hero, scratchMovePos, 55)
		return
	}

	if (Math.abs(latDiff) > 20) {
		scratchMovePos
			.CopyFrom(target.Position)
			.AddForThis(scratchDir.MultiplyScalar(requiredLead + 18))
		findWalkableNear(scratchMovePos, target.Position, scratchMovePos)
		currentBlockTargetPos = scratchMovePos.Clone()
		issueBladeFuryMove(hero, scratchMovePos, 50)
		return
	}

	if (leadDelta > requiredLead + 20) {
		scratchMovePos
			.CopyFrom(target.Position)
			.AddForThis(scratchDir.MultiplyScalar(requiredLead + 6))
		findWalkableNear(scratchMovePos, target.Position, scratchMovePos)
		currentBlockTargetPos = scratchMovePos.Clone()
		issueBladeFuryMove(hero, scratchMovePos, 65)
		return
	}

	if (isPhased) {
		scratchMovePos
			.CopyFrom(target.Position)
			.AddForThis(scratchDir.MultiplyScalar(requiredLead + 12))
	} else {
		bladeFuryZigzagSide = -bladeFuryZigzagSide
		scratchMovePos
			.CopyFrom(target.Position)
			.AddForThis(scratchDir.MultiplyScalar(requiredLead + 12))
			.AddForThis(scratchPerp.MultiplyScalar(bladeFuryZigzagSide * 10))
	}
	findWalkableNear(scratchMovePos, target.Position, scratchMovePos)
	currentBlockTargetPos = scratchMovePos.Clone()
	issueBladeFuryMove(hero, scratchMovePos, 55)
}

function isOmniReadyInRange(hero: Hero, target: Hero): boolean {
	if (!comboSequenceGrid.IsEnabled("juggernaut_omni_slash") || hero.IsSilenced) {
		return false
	}
	const omni = hero.GetAbilityByClass(juggernaut_omni_slash)
	if (omni === undefined || !omni.IsValid || !omni.CanBeCasted()) {
		return false
	}
	if (!target.IsVisible || !omni.CanTarget(target)) {
		return false
	}
	if (omniProtectLinken.value && hasSpellBlock(target)) {
		return false
	}
	if (
		omniProtectEthereal.value &&
		(target.IsInvulnerable || target.IsAttackImmune || target.IsGhost)
	) {
		return false
	}
	return omni.CanHit(target) || hero.Distance2D(target) <= omni.ReachOf(target) + 35
}

function isBladeFuryReadyInRange(hero: Hero, target: Hero): boolean {
	if (!comboSequenceGrid.IsEnabled("juggernaut_blade_fury") || hero.IsSilenced) {
		return false
	}
	const fury = hero.GetAbilityByClass(juggernaut_blade_fury)
	if (fury === undefined || !fury.IsValid || !fury.CanBeCasted()) {
		return false
	}
	const furyRadius = fury.AOERadius > 0 ? fury.AOERadius : 260
	return hero.Distance2D(target) <= furyRadius + (hero.HasScepter ? 90 : 75)
}

function handleSlashingState(hero: Hero, target: Hero): void {
	if (!target.IsVisible || sleeper.Sleeping || !canIssueHeroOrder(hero)) {
		return
	}
	const targetHasSpellBlock = hasSpellBlock(target)

	if (targetHasSpellBlock && tryBreakLinken(hero, target)) {
		return
	}
	if (tryCastNullifier(hero, target, 850, targetHasSpellBlock)) {
		return
	}
	if (tryCastAbyssal(hero, target, targetHasSpellBlock)) {
		return
	}
	if (tryCastSilence(hero, target, targetHasSpellBlock)) {
		return
	}
	if (tryCastCombatBuffs(hero, target, false, true)) {
		return
	}
	if (tryCastSlowItem(hero, target, targetHasSpellBlock)) {
		return
	}
	tryCastDotItems(hero, target, targetHasSpellBlock)
}

function executeNormalCombo(hero: Hero, target: Hero): void {
	if (!target.IsVisible) {
		if (
			GameState.RawGameTime - lastSeenTargetTime <= 0.85 &&
			computeFogChasePos(GameState.RawGameTime, scratchFogPos)
		) {
			issueBladeFuryMove(hero, scratchFogPos, 70)
		}
		return
	}

	if (sleeper.Sleeping || !canIssueHeroOrder(hero)) {
		return
	}

	if (trySelfDispel(hero, target)) {
		return
	}

	const omni = hero.GetAbilityByClass(juggernaut_omni_slash)
	const fury = hero.GetAbilityByClass(juggernaut_blade_fury)
	const omniEngageReach =
		omni !== undefined &&
		omni.IsValid &&
		comboSequenceGrid.IsEnabled("juggernaut_omni_slash") &&
		omni.CanBeCasted() &&
		!hero.IsSilenced
			? omni.ReachOf(target)
			: fury !== undefined &&
				  fury.IsValid &&
				  comboSequenceGrid.IsEnabled("juggernaut_blade_fury") &&
				  fury.CanBeCasted() &&
				  !hero.IsSilenced
				? (fury.AOERadius > 0 ? fury.AOERadius : 260) + target.HullRadius
				: hero.GetAttackRange(target)

	if (tryBlinkEngage(hero, target, omniEngageReach)) {
		return
	}

	const dist = hero.Distance2D(target)
	const targetHasSpellBlock = hasSpellBlock(target)

	if (targetHasSpellBlock && tryBreakLinken(hero, target)) {
		return
	}

	if (tryCastHarpoon(hero, target, Math.max(220, hero.GetAttackRange(target) + 55))) {
		return
	}

	if (tryCastAbyssal(hero, target, targetHasSpellBlock)) {
		return
	}

	if (tryCastNullifier(hero, target, 600, targetHasSpellBlock)) {
		return
	}

	if (tryCastSilence(hero, target, targetHasSpellBlock)) {
		return
	}

	const omniReadyNow = isOmniReadyInRange(hero, target)
	const furyReadyNow = isBladeFuryReadyInRange(hero, target)

	if (!omniReadyNow && tryCastSlowItem(hero, target, targetHasSpellBlock)) {
		return
	}

	if (
		!omniReadyNow &&
		!furyReadyNow &&
		tryCastPhaseOrDisperserSpeed(hero, target, false)
	) {
		return
	}

	const now = GameState.RawGameTime
	for (let i = 0, end = comboSequenceGrid.values.length; i < end; i++) {
		const actionName = comboSequenceGrid.values[i]
		if (!comboSequenceGrid.IsEnabled(actionName)) {
			continue
		}

		if (actionName === "juggernaut_omni_slash") {
			if (
				!hero.IsSilenced &&
				omni !== undefined &&
				omni.IsValid &&
				omni.CanBeCasted() &&
				omni.CanTarget(target)
			) {
				const skipLinken = omniProtectLinken.value && targetHasSpellBlock
				const skipEthereal =
					omniProtectEthereal.value &&
					(target.IsInvulnerable || target.IsAttackImmune || target.IsGhost)
				const inReach = omni.CanHit(target) || dist <= omni.ReachOf(target) + 35

				if (!skipLinken && !skipEthereal && inReach) {
					if (castTarget(hero, omni, target, omni.CastPoint * 1000 + 110)) {
						return
					}
				}
			}
		} else if (actionName === "juggernaut_blade_fury") {
			if (
				!hero.IsSilenced &&
				fury !== undefined &&
				fury.IsValid &&
				fury.CanBeCasted()
			) {
				const invulnLeft =
					target.StateUntil(modifierstate.MODIFIER_STATE_INVULNERABLE) - now
				if (invulnLeft <= 0.35 && isBladeFuryReadyInRange(hero, target)) {
					if (castNoTarget(hero, fury, 80)) {
						return
					}
				}
			}
		} else if (actionName === "juggernaut_healing_ward") {
			if (tryCastHealingWard(hero, target)) {
				return
			}
		}
	}

	const bkbAllowed = !bkbOnlyWhenVulnerable.value || (!omniReadyNow && !furyReadyNow)
	const momAllowed = !omniReadyNow && !furyReadyNow
	if (tryCastCombatBuffs(hero, target, bkbAllowed, momAllowed)) {
		return
	}

	if (
		tryCastEtherealBlade(
			hero,
			target,
			targetHasSpellBlock,
			hero.HasScepter || omniReadyNow
		)
	) {
		return
	}

	if (tryCastDotItems(hero, target, targetHasSpellBlock)) {
		return
	}

	executeOrbwalk(hero, target, sleeper, {
		enabled: smartOrbWalkEnabled.value,
		stopToCancel: smartOrbWalkStopCancel.value,
		owner: juggOwner
	})
}

function findNearestVisibleEnemy(hero: Hero): Nullable<Hero> {
	const mousePos = InputManager.CursorOnWorld
	let minDist = Infinity
	let found: Nullable<Hero>
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (isRealHero(enemy) && enemy.IsVisible && enemy.IsEnemy(hero)) {
			const dist = enemy.Position.Distance2D(mousePos)
			if (dist < comboRadius.value && dist < minDist) {
				minDist = dist
				found = enemy
			}
		}
	}
	return found
}

EventsSDK.on("GameEnded", fullMatchReset)
EventsSDK.on("GameStarted", fullMatchReset)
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
		!comboKey.isPressed ||
		!order.IsPlayerInput ||
		!hasLocalHero()
	) {
		return
	}

	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || !hero.IsAlive) {
		return
	}

	const isHeroIssuer =
		order.Issuers.length === 0 ||
		order.Issuers.some(unit => unit === hero || unit.Index === hero.Index)
	if (!isHeroIssuer) {
		return
	}

	if (
		isBladeFury(hero) &&
		!hero.HasScepter &&
		(order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_ATTACK_TARGET ||
			order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_ATTACK_MOVE)
	) {
		const orderTarget = order.Target
		const movePos =
			currentBlockTargetPos?.Clone() ??
			(orderTarget instanceof Unit && orderTarget.IsValid
				? orderTarget.Position.Clone()
				: hero.Position.Add(hero.Forward.MultiplyScalar(50)))

		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION,
			issuers: [hero],
			position: movePos,
			owner: juggOwner,
			queue: false,
			showEffects: false,
			isPlayerInput: false
		})
		return false
	}
})

EventsSDK.on("WorldDraw", () => {
	if (
		!State.value ||
		!comboEnabled.value ||
		!GameState.CanDrawOverlays ||
		!hasLocalHero()
	) {
		return
	}

	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || !hero.IsAlive || !isBladeFury(hero)) {
		return
	}

	if (drawBladeFuryRadius.value) {
		WorldDraw.Ring(
			hero.Position,
			cachedBladeFuryRadius,
			furyFillColor,
			Color.Orange,
			2
		)
	}

	if (
		drawBodyBlockPos.value &&
		currentBlockTargetPos !== undefined &&
		activeDrawTarget !== undefined &&
		activeDrawTarget.IsValid &&
		activeDrawTarget.IsAlive &&
		activeDrawTarget.IsVisible
	) {
		WorldDraw.Ring(currentBlockTargetPos, 30, blockFillColor, Color.Aqua, 2)
		WorldDraw.Line(activeDrawTarget.Position, currentBlockTargetPos, aquaLineColor, 2)
	}
})

EventsSDK.on("PostDataUpdate", (delta: number) => {
	if (
		!State.value ||
		delta <= 0 ||
		GameRules?.IsPaused !== false ||
		!hasLocalHero() ||
		ExecuteOrder.DisableHumanizer
	) {
		return
	}

	const maxTickLimit = (GameState.RawGameTime + 60) * 1000
	if (
		sleeper.lastSleepTickCount > maxTickLimit ||
		moveSleeper.lastSleepTickCount > maxTickLimit ||
		wardSleeper.lastSleepTickCount > maxTickLimit
	) {
		sleeper.ResetTimer()
		moveSleeper.ResetTimer()
		wardSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		clearCombatState()
		return
	}

	if (!comboKey.isPressed) {
		clearCombatState()
		handleHealingWardFollow(hero, undefined)
		return
	}

	const now = GameState.RawGameTime
	const inBladeFury = isBladeFury(hero)

	if (inBladeFury) {
		getBladeFuryRadius(hero)
	} else {
		currentBlockTargetPos = undefined
		hasLastFuryDir = false
	}

	if (hero.IsStunned || hero.IsHexed || hero.IsNightmared) {
		handleHealingWardFollow(hero, lockedTarget)
		return
	}

	let bestTarget: Nullable<Hero> = lockTargetEnabled.value ? lockedTarget : undefined

	if (bestTarget !== undefined && (!bestTarget.IsValid || !bestTarget.IsAlive)) {
		lockedTarget = undefined
		bestTarget = undefined
	}

	const maxFogMemory = inBladeFury ? 1.5 : 0.85
	if (
		bestTarget !== undefined &&
		!bestTarget.IsVisible &&
		(!hasLastSeenTarget || now - lastSeenTargetTime > maxFogMemory)
	) {
		lockedTarget = undefined
		bestTarget = undefined
	}

	if (bestTarget === undefined) {
		const nearby = findNearestVisibleEnemy(hero)
		if (nearby !== undefined) {
			bestTarget = nearby
			if (lockTargetEnabled.value) {
				lockedTarget = nearby
			}
		}
	}

	if (bestTarget === undefined) {
		activeDrawTarget = undefined
		destroyTargetRing()
		OrderPolicy.Release(juggOwner)
		if (inBladeFury) {
			const cursorWorld = InputManager.CursorOnWorld
			if (cursorWorld) {
				currentBlockTargetPos = cursorWorld.Clone()
				issueBladeFuryMove(hero, cursorWorld, 60)
			}
		}
		handleHealingWardFollow(hero, undefined)
		return
	}

	activeDrawTarget = bestTarget
	updateLastSeenTarget(bestTarget, now)
	OrderPolicy.Claim(juggOwner, [hero], bestTarget)

	if (bestTarget.IsVisible) {
		if (ringTargetIndex !== bestTarget.Index) {
			ringTargetIndex = bestTarget.Index
			pSDK.DrawCircle("jugg_target_ring", bestTarget, 140, {
				Color: targetRingColor,
				Attachment: ParticleAttachment.PATTACH_ABSORIGIN_FOLLOW
			})
		}
	} else {
		destroyTargetRing()
	}

	if (isSlashing(hero)) {
		handleSlashingState(hero, bestTarget)
	} else if (inBladeFury) {
		handleBladeFuryChase(hero, bestTarget)
	} else {
		executeNormalCombo(hero, bestTarget)
	}

	handleHealingWardFollow(hero, bestTarget)
})
