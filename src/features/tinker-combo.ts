import { addHeroComboNode, State } from "../menu"
import {
	type DraggablePanelState,
	drawDraggableTextPanel,
	type PanelTextLine
} from "../utils/canvas-helpers"
import { claimOrder } from "../utils/coordination"
import { executeOrbwalk } from "../utils/orbwalker"

const COMBO_SPELLS = [
	"tinker_laser",
	"tinker_march_of_the_machines",
	"tinker_deploy_turrets",
	"tinker_warp_grenade",
	"tinker_rearm"
]

const RELEVANT_SPELLS = [
	"tinker_laser",
	"tinker_march_of_the_machines",
	"tinker_deploy_turrets",
	"tinker_warp_grenade"
]

const COMBO_ITEMS = [
	"item_blink",
	"item_soul_ring",
	"item_sheepstick",
	"item_ethereal_blade",
	"item_dagon",
	"item_shivas_guard",
	"item_orchid",
	"item_bloodthorn",
	"item_nullifier",
	"item_black_king_bar",
	"item_glimmer_cape",
	"item_bottle"
]

const heroNode = addHeroComboNode("Tinker Combo", "npc_dota_hero_tinker", 0)
heroNode.IconTint = false
heroNode.IconAspectRatio = 1

const comboEnabled = heroNode.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Tinker combo script",
	-1
)
const comboKey = heroNode.AddKeybind("Combo Key", "D", "Hold to execute Tinker combo")
const lockTargetEnabled = heroNode.AddToggle(
	"Lock Target",
	true,
	"Lock on target during combo"
)
const comboRadius = heroNode.AddSlider("Target Search Radius", 800, 300, 1500)

const itemsSelector = heroNode.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, true])),
	"Toggle item usage in the combo"
)

const blinkKey = heroNode.AddKeybind("Blink Key", "Space")
const blinkSleeper = new TickSleeper()

const smartOrbWalkEnabled = heroNode.AddToggle("Enable Smart Orb Walk", true)
const smartOrbWalkDistancePct = heroNode.AddSlider(
	"Orb Walk Safe Distance %",
	80,
	10,
	100,
	0
)
const smartOrbWalkStopCancel = heroNode.AddToggle("Stop-to-Cancel Backswing", false)

const comboSequenceGrid = heroNode.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true])),
	true
)

const spamMarchNode = heroNode.AddNode("Spam March")
const spamMarchEnabled = spamMarchNode.AddToggle("Enable Spam March", true)
const spamMarchKey = spamMarchNode.AddKeybind("Spam March Key", "2")
const spamMarchRearm = spamMarchNode.AddToggle("Auto Rearm on Spam March", true)
const spamMarchSleeper = new TickSleeper()

const autoFarmNode = heroNode.AddNode("Auto Farm")
const autoFarmToggleKey = autoFarmNode.AddKeybind("Auto Farm Toggle Key", "3")
let isAutoFarming = false
const autoFarmMode = autoFarmNode.AddDropdown("Farm Mode", ["Jungle", "Lane"], 0)
const autoFarmUseMarch = autoFarmNode.AddToggle("Use March", true)
const autoFarmUseLaser = autoFarmNode.AddToggle("Use Laser", true)
const autoFarmRearm = autoFarmNode.AddToggle("Auto Rearm", true)
const autoFarmSleeper = new TickSleeper()
let farmKeyWasPressed = false

const autoFarmLoopNode = autoFarmNode.AddNode("Farm Loop (Keen Conveyance)")
const farmLoopEnabled = autoFarmLoopNode.AddToggle(
	"Enable Farm Loop",
	false,
	"Teleport ke jungle via Keen Conveyance, farm, lalu kembali ke fountain saat mana low"
)
const farmLoopLowManaPct = autoFarmLoopNode.AddSlider(
	"Return Mana %",
	30,
	10,
	90,
	0,
	"Pulang ke fountain saat mana di bawah persentase ini"
)
const farmLoopSleeper = new TickSleeper()
let farmLoopState:
	"idle" | "teleporting_out" | "farming" | "teleporting_back" | "regenerating" = "idle"

const autoBottleFountain = heroNode.AddToggle(
	"Auto Bottle in Fountain",
	true,
	"Automatically use Bottle when near own fountain and low on HP/Mana. Skips while channeling (Rearm, TP, Keen Conveyance).",
	0,
	ImageData.GetItemTexture("item_bottle")
)
const bottleFountainHpPct = heroNode.AddSlider("Bottle Fountain HP %", 70, 5, 100, 0)
const bottleFountainManaPct = heroNode.AddSlider("Bottle Fountain Mana %", 60, 5, 100, 0)
const bottleFountainSleeper = new TickSleeper()

const showHud = heroNode.AddToggle("Show Status HUD", true)
const showDebugHud = heroNode.AddToggle("Show Debug HUD", true)

const statusHudDrag: DraggablePanelState = {
	pos: new Vector2(50, 400),
	dragging: false
}
const debugHudDrag: DraggablePanelState = {
	pos: new Vector2(50, 520),
	dragging: false
}

const pSDK = new ParticlesSDK()
const canvas = new MenuSDK.Canvas("mm44x-aio:tinker-combo", MenuSDK.EPanelLayer.Screen)
let lockedTarget: Nullable<Hero>

const sleeper = new TickSleeper()
const rearmModifierSleeper = new TickSleeper()
let pendingBottleAfterRearm = false
let spellInfoFrameCount = 0
const debugSpellInfo: string[] = []

const panelBgColor = Color.Black.SetA(255)
const targetRingColor = new Color(80, 200, 255, 220)

function hasLocalHero(): boolean {
	const hero = LocalPlayer?.Hero
	return Boolean(hero && hero.IsValid && hero.Name === "npc_dota_hero_tinker")
}

let hasDrawnCanvas = false

function clearCanvasIfDrawn(): void {
	if (hasDrawnCanvas) {
		hasDrawnCanvas = false
		canvas.Clear()
	}
}

function resetState(): void {
	sleeper.ResetTimer()
	blinkSleeper.ResetTimer()
	spamMarchSleeper.ResetTimer()
	autoFarmSleeper.ResetTimer()
	isAutoFarming = false
	farmKeyWasPressed = false
	farmLoopState = "idle"
	pendingBottleAfterRearm = false
	rearmModifierSleeper.ResetTimer()
	bottleFountainSleeper.ResetTimer()
	statusHudDrag.dragging = false
	debugHudDrag.dragging = false
	lockedTarget = undefined
	hasDrawnCanvas = false
	pSDK.DestroyByKey("tinker_target_ring")
	canvas.Clear()
	debugSpellInfo.length = 0
	spellInfoFrameCount = 0
}

function castNoTarget(issuer: Hero, ability: Ability): void {
	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [issuer],
		ability: ability.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
}

function castTarget(issuer: Hero, ability: Ability, target: Unit): void {
	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [issuer],
		target: target.Index,
		ability: ability.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
}

function castPosition(issuer: Hero, ability: Ability, pos: Vector3): void {
	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		issuers: [issuer],
		position: pos,
		ability: ability.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
}

function sleepAfterCast(ability: Ability): void {
	sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
}

function getBlinkItem(hero: Hero): Nullable<Item> {
	for (const item of hero.Items) {
		if (
			item &&
			item.IsValid &&
			(item.Name === "item_blink" ||
				item.Name === "item_arcane_blink" ||
				item.Name === "item_overwhelming_blink" ||
				item.Name === "item_swift_blink")
		) {
			return item
		}
	}
	return undefined
}

function getDagonItem(hero: Hero): Nullable<Ability> {
	for (const name of [
		"item_dagon_5",
		"item_dagon_4",
		"item_dagon_3",
		"item_dagon_2",
		"item_dagon"
	]) {
		const item = hero.Items.find(entry => entry.Name === name)
		if (item && item.IsValid) {
			return item
		}
	}
	return undefined
}

function trySoulRing(hero: Hero): boolean {
	if (!itemsSelector.IsEnabled("item_soul_ring")) {
		return false
	}
	const hpPct = (hero.HP / hero.MaxHP) * 100
	if (hpPct <= 25) {
		return false
	}
	const soulRing = hero.Items.find(entry => entry.Name === "item_soul_ring")
	if (
		!soulRing ||
		!soulRing.IsValid ||
		!soulRing.CanBeUsable ||
		hero.IsMuted ||
		soulRing.Cooldown > 0.1
	) {
		return false
	}
	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [hero],
		ability: soulRing.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	return true
}

function tryCastItem(hero: Hero, itemName: string, target: Hero): Nullable<Ability> {
	const item = hero.Items.find(entry => entry.Name === itemName)
	if (
		item &&
		item.IsValid &&
		item.CanBeUsable &&
		!hero.IsMuted &&
		hero.Mana >= item.ManaCost &&
		item.Cooldown <= 0.1
	) {
		if (item.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET)) {
			castTarget(hero, item, target)
			return item
		}
		if (item.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET)) {
			castNoTarget(hero, item)
			return item
		}
	}
	return undefined
}

function tryCastItemNoTarget(hero: Hero, itemName: string): Nullable<Ability> {
	const item = hero.Items.find(entry => entry.Name === itemName)
	if (
		item &&
		item.IsValid &&
		item.CanBeUsable &&
		!hero.IsMuted &&
		hero.Mana >= item.ManaCost &&
		item.Cooldown <= 0.1 &&
		item.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET)
	) {
		castNoTarget(hero, item)
		return item
	}
	return undefined
}

function tryBottle(hero: Hero): boolean {
	if (!itemsSelector.IsEnabled("item_bottle")) {
		return false
	}
	if (hero.Mana >= hero.MaxMana * 0.95 && hero.HP >= hero.MaxHP * 0.95) {
		return false
	}
	if (hero.HasBuffByName("modifier_bottle_regeneration")) {
		return false
	}

	const bottle = hero.Items.find(entry => entry.Name === "item_bottle")
	if (
		!bottle ||
		!bottle.IsValid ||
		!bottle.CanBeUsable ||
		hero.IsMuted ||
		bottle.Cooldown > 0.1
	) {
		return false
	}
	if (bottle.CurrentCharges <= 0) {
		return false
	}

	castNoTarget(hero, bottle)
	return true
}

function handlePendingBottle(hero: Hero): void {
	if (
		!pendingBottleAfterRearm ||
		rearmModifierSleeper.Sleeping ||
		hero.HasBuffByName("modifier_tinker_rearm")
	) {
		return
	}
	pendingBottleAfterRearm = false
	tryBottle(hero)
}

function isInOwnFountain(hero: Hero): boolean {
	return hero.HasBuffByName("modifier_fountain_aura_buff")
}

function handleAutoBottleFountain(hero: Hero): void {
	if (!autoBottleFountain.value || bottleFountainSleeper.Sleeping) {
		return
	}
	if (hero.IsChanneling || hero.IsInAbilityPhase || !isInOwnFountain(hero)) {
		return
	}
	if (hero.HasBuffByName("modifier_bottle_regeneration")) {
		return
	}

	const hpPct = (hero.HP / hero.MaxHP) * 100
	const manaPct = (hero.Mana / hero.MaxMana) * 100
	if (hpPct >= bottleFountainHpPct.value && manaPct >= bottleFountainManaPct.value) {
		return
	}

	const bottle = hero.Items.find(entry => entry.Name === "item_bottle")
	if (
		!bottle ||
		!bottle.IsValid ||
		!bottle.CanBeUsable ||
		hero.IsMuted ||
		bottle.Cooldown > 0.1
	) {
		return
	}
	if (bottle.CurrentCharges <= 0) {
		return
	}

	castNoTarget(hero, bottle)
	bottleFountainSleeper.Sleep(GameState.InputLag * 1000 + 500)
}

function getAutoBottleDebug(): string {
	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid) {
		return "AutoBottle: no hero"
	}
	const parts: string[] = []
	parts.push(`en=${autoBottleFountain.value}`)
	parts.push(`fount=${isInOwnFountain(hero)}`)
	parts.push(`ch=${hero.IsChanneling}`)
	parts.push(`ph=${hero.IsInAbilityPhase}`)
	parts.push(`buff=${hero.HasBuffByName("modifier_bottle_regeneration")}`)
	parts.push(`hp=${((hero.HP / hero.MaxHP) * 100).toFixed(0)}%`)
	parts.push(`mp=${((hero.Mana / hero.MaxMana) * 100).toFixed(0)}%`)
	parts.push(`thr=${bottleFountainHpPct.value}/${bottleFountainManaPct.value}`)
	const bottle = hero.Items.find(entry => entry.Name === "item_bottle")
	parts.push(
		`bot=${bottle ? `chg=${bottle.CurrentCharges} cd=${bottle.Cooldown.toFixed(1)}` : "none"}`
	)
	return `AutoBottle: ${parts.join(" ")}`
}

function doBlink(hero: Hero, position: Vector3): boolean {
	if (!itemsSelector.IsEnabled("item_blink") || blinkSleeper.Sleeping) {
		return false
	}
	const blink = getBlinkItem(hero)
	if (
		!blink ||
		!blink.IsValid ||
		blink.Cooldown > 0.1 ||
		!blink.CanBeUsable ||
		hero.IsMuted ||
		hero.Mana < blink.ManaCost
	) {
		return false
	}
	const dir = position.Subtract(hero.Position)
	const dist = dir.Length2D
	const blinkRange = blink.CastRange > 0 ? blink.CastRange : 1200
	const clamped = Math.min(dist, blinkRange)
	const blinkPos =
		dist > 0.1
			? hero.Position.Add(dir.Normalize().MultiplyScalar(clamped))
			: position.Clone()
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
	blinkSleeper.Sleep(GameState.InputLag * 1000 + 150)
	return true
}

function handleBlinkKey(hero: Hero): boolean {
	if (!blinkKey.isPressed) {
		return false
	}
	return doBlink(hero, InputManager.CursorOnWorld)
}

function shouldRearm(hero: Hero): boolean {
	const spellOnCd = RELEVANT_SPELLS.some(name => {
		const ab = hero.GetAbilityByName(name)
		return ab && ab.IsValid && ab.Level > 0 && ab.Cooldown > 1
	})

	const itemOnCd = [
		itemsSelector.IsEnabled("item_sheepstick") &&
			hero.Items.find(entry => entry.Name === "item_sheepstick"),
		itemsSelector.IsEnabled("item_ethereal_blade") &&
			hero.Items.find(entry => entry.Name === "item_ethereal_blade"),
		itemsSelector.IsEnabled("item_dagon") && getDagonItem(hero),
		itemsSelector.IsEnabled("item_shivas_guard") &&
			hero.Items.find(entry => entry.Name === "item_shivas_guard"),
		itemsSelector.IsEnabled("item_soul_ring") &&
			hero.Items.find(entry => entry.Name === "item_soul_ring"),
		(itemsSelector.IsEnabled("item_orchid") ||
			itemsSelector.IsEnabled("item_bloodthorn")) &&
			(hero.Items.find(entry => entry.Name === "item_bloodthorn") ??
				hero.Items.find(entry => entry.Name === "item_orchid")),
		itemsSelector.IsEnabled("item_nullifier") &&
			hero.Items.find(entry => entry.Name === "item_nullifier")
	].some(item => item && item.IsValid && item.Cooldown > 1)

	return spellOnCd || itemOnCd
}

function getRearmChannelDuration(hero: Hero): number {
	const rearm = hero.GetAbilityByName("tinker_rearm")
	if (rearm && rearm.IsValid && rearm.Level > 0) {
		const maxChannel = rearm.MaxChannelTime
		if (maxChannel > 0) {
			return maxChannel
		}
		const channelTimes = [2.75, 2.0, 1.25]
		const levelIndex = Math.max(0, Math.min(rearm.Level - 1, channelTimes.length - 1))
		return channelTimes[levelIndex]
	}
	return 1.25
}

function hasWarpGrenade(hero: Hero): boolean {
	const wg = hero.GetAbilityByName("tinker_warp_grenade")
	if (!wg || !wg.IsValid) {
		return false
	}
	return !wg.IsHidden
}

function tryCastGlimmer(hero: Hero, activeSleeper: TickSleeper): boolean {
	if (!itemsSelector.IsEnabled("item_glimmer_cape") || hero.IsInvisible) {
		return false
	}
	const glimmer = hero.Items.find(entry => entry.Name === "item_glimmer_cape")
	if (
		!glimmer ||
		!glimmer.IsValid ||
		!glimmer.CanBeUsable ||
		hero.IsMuted ||
		glimmer.Cooldown > 0.1 ||
		hero.Mana < glimmer.ManaCost ||
		hero.HasBuffByName("modifier_item_glimmer_cape_fade")
	) {
		return false
	}
	const hpPct = (hero.HP / hero.MaxHP) * 100
	if (hpPct > 40) {
		return false
	}

	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [hero],
		target: hero.Index,
		ability: glimmer.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	activeSleeper.Sleep(GameState.InputLag * 1000 + glimmer.CastPoint * 1000 + 100)
	return true
}

function groundCastPos(hero: Hero, ability: Ability, target: Vector3): Vector3 {
	const maxRange = ability.CastRange > 0 ? ability.CastRange : 900
	const dir = target.Subtract(hero.Position)
	if (dir.Length2D <= maxRange) {
		return target.Clone()
	}
	return hero.Position.Add(dir.Normalize().MultiplyScalar(maxRange))
}

function handleSpamMarch(hero: Hero): boolean {
	if (!spamMarchEnabled.value || spamMarchSleeper.Sleeping || !spamMarchKey.isPressed) {
		return false
	}
	if (hero.IsStunned || hero.IsHexed || hero.IsSilenced || hero.IsChanneling) {
		return false
	}

	const march = hero.GetAbilityByName("tinker_march_of_the_machines")
	if (!march || !march.IsValid || march.Level <= 0) {
		return false
	}

	if (spamMarchRearm.value && march.Cooldown > 0.5) {
		const rearm = hero.GetAbilityByName("tinker_rearm")
		if (
			rearm &&
			rearm.IsValid &&
			rearm.Level > 0 &&
			rearm.Cooldown <= 0.1 &&
			hero.Mana >= rearm.ManaCost + march.ManaCost
		) {
			trySoulRing(hero)
			castNoTarget(hero, rearm)
			const channelDur = getRearmChannelDuration(hero)
			const totalWait = GameState.InputLag * 1000 + channelDur * 1000 + 150
			spamMarchSleeper.Sleep(totalWait)
			sleeper.Sleep(totalWait)
			pendingBottleAfterRearm = true
			rearmModifierSleeper.Sleep(GameState.InputLag * 1000 + 200)
			return true
		}
	}

	if (tryCastGlimmer(hero, spamMarchSleeper)) {
		return true
	}

	if (march.Cooldown > 0.1 || hero.Mana < march.ManaCost) {
		return false
	}

	castPosition(hero, march, groundCastPos(hero, march, InputManager.CursorOnWorld))
	spamMarchSleeper.Sleep(GameState.InputLag * 1000 + march.CastPoint * 1000 + 100)
	return true
}

function handleAutoFarmToggle(): void {
	const pressed = autoFarmToggleKey.isPressed
	if (pressed && !farmKeyWasPressed) {
		isAutoFarming = !isAutoFarming
	}
	farmKeyWasPressed = pressed
}

function resolveNeutralCampKey(creep: Creep): string {
	const spawnBoxes = GameRules?.NeutralSpawnBoxes
	if (spawnBoxes) {
		for (const box of spawnBoxes) {
			if (box.Includes2D(creep.Position)) {
				return box.CampName
			}
		}
	}
	return `grid_${Math.round(creep.Position.x / 600)}_${Math.round(creep.Position.y / 600)}`
}

function findJungleMarchPosition(hero: Hero): Nullable<Vector3> {
	const neutralCreeps = EntityManager.GetEntitiesByClass(Creep).filter(
		creep => creep.IsValid && creep.IsAlive && creep.IsVisible && creep.IsNeutral
	)

	if (neutralCreeps.length === 0) {
		return undefined
	}

	const campCreeps = new Map<string, Creep[]>()
	for (const creep of neutralCreeps) {
		const campName = resolveNeutralCampKey(creep)
		let bucket = campCreeps.get(campName)
		if (!bucket) {
			bucket = []
			campCreeps.set(campName, bucket)
		}
		bucket.push(creep)
	}

	const campCenters = new Map<string, Vector3>()
	for (const [campName, creeps] of campCreeps) {
		let cx = 0
		let cy = 0
		let cz = 0
		for (const creep of creeps) {
			cx += creep.Position.x
			cy += creep.Position.y
			cz += creep.Position.z
		}
		campCenters.set(
			campName,
			new Vector3(cx / creeps.length, cy / creeps.length, cz / creeps.length)
		)
	}

	const campNames = Array.from(campCenters.keys())
	let bestPair: Nullable<Vector3>
	let bestPairDist = Infinity
	for (let i = 0; i < campNames.length; i++) {
		for (let j = i + 1; j < campNames.length; j++) {
			const posA = campCenters.get(campNames[i])
			const posB = campCenters.get(campNames[j])
			if (posA && posB && posA.Distance2D(posB) < 1200) {
				const mid = new Vector3(
					(posA.x + posB.x) / 2,
					(posA.y + posB.y) / 2,
					(posA.z + posB.z) / 2
				)
				const dist = hero.Distance2D(mid)
				if (dist < bestPairDist) {
					bestPairDist = dist
					bestPair = mid
				}
			}
		}
	}
	if (bestPair) {
		return bestPair
	}

	let nearestCenter: Nullable<Vector3>
	let nearestDist = Infinity
	for (const center of campCenters.values()) {
		const dist = hero.Distance2D(center)
		if (dist < nearestDist) {
			nearestDist = dist
			nearestCenter = center
		}
	}
	return nearestCenter
}

function hasNeutralCreepsNear(hero: Hero, pos: Nullable<Vector3>): boolean {
	if (pos === undefined) {
		return EntityManager.GetEntitiesByClass(Creep).some(
			creep =>
				creep.IsValid &&
				creep.IsAlive &&
				creep.IsVisible &&
				creep.IsNeutral &&
				hero.Distance2D(creep) <= 2000
		)
	}
	return EntityManager.GetEntitiesByClass(Creep).some(
		creep =>
			creep.IsValid &&
			creep.IsAlive &&
			creep.IsVisible &&
			creep.IsNeutral &&
			creep.Position.Distance2D(pos) <= 700
	)
}

function findLaneMarchPosition(hero: Hero): Nullable<Vector3> {
	const creeps = EntityManager.GetEntitiesByClass(Creep).filter(
		creep =>
			creep.IsValid &&
			creep.IsAlive &&
			creep.IsVisible &&
			creep.IsLaneCreep &&
			creep.IsEnemy(hero)
	)
	if (creeps.length === 0) {
		return undefined
	}

	let bestCluster: Creep[] = []
	let bestDist = Infinity
	const visited = new Set<number>()
	for (const creep of creeps) {
		if (visited.has(creep.Index)) {
			continue
		}
		const cluster: Creep[] = [creep]
		visited.add(creep.Index)
		for (const other of creeps) {
			if (!visited.has(other.Index) && creep.Distance2D(other) < 500) {
				cluster.push(other)
				visited.add(other.Index)
			}
		}
		const dist = hero.Distance2D(creep.Position)
		if (dist < bestDist) {
			bestDist = dist
			bestCluster = cluster
		}
	}
	if (bestCluster.length === 0) {
		return undefined
	}

	let cx = 0
	let cy = 0
	let cz = 0
	for (const creep of bestCluster) {
		cx += creep.Position.x
		cy += creep.Position.y
		cz += creep.Position.z
	}
	return new Vector3(
		cx / bestCluster.length,
		cy / bestCluster.length,
		cz / bestCluster.length
	)
}

function findLaserFarmTarget(hero: Hero): Nullable<Creep> {
	const creeps = EntityManager.GetEntitiesByClass(Creep).filter(
		creep =>
			creep.IsValid &&
			creep.IsAlive &&
			creep.IsVisible &&
			creep.IsEnemy(hero) &&
			hero.Distance2D(creep) <= 600 &&
			(creep.IsNeutral || creep.IsLaneCreep)
	)
	creeps.sort((a, b) => b.HP - a.HP)
	return creeps[0]
}

function handleAutoFarm(hero: Hero): boolean {
	if (!isAutoFarming || autoFarmSleeper.Sleeping) {
		return false
	}
	if (hero.IsStunned || hero.IsHexed || hero.IsSilenced || hero.IsChanneling) {
		return false
	}

	const isJungle = autoFarmMode.SelectedID === 0

	if (autoFarmRearm.value) {
		const march = hero.GetAbilityByName("tinker_march_of_the_machines")
		const laser = hero.GetAbilityByName("tinker_laser")
		const needRearm =
			(autoFarmUseMarch.value &&
				march &&
				march.IsValid &&
				march.Level > 0 &&
				march.Cooldown > 1) ||
			(autoFarmUseLaser.value &&
				laser &&
				laser.IsValid &&
				laser.Level > 0 &&
				laser.Cooldown > 1)
		if (needRearm) {
			const rearm = hero.GetAbilityByName("tinker_rearm")
			if (
				rearm &&
				rearm.IsValid &&
				rearm.Level > 0 &&
				rearm.Cooldown <= 0.1 &&
				hero.Mana >= rearm.ManaCost
			) {
				trySoulRing(hero)
				castNoTarget(hero, rearm)
				const channelDur = getRearmChannelDuration(hero)
				const totalWait = GameState.InputLag * 1000 + channelDur * 1000 + 150
				autoFarmSleeper.Sleep(totalWait)
				sleeper.Sleep(totalWait)
				pendingBottleAfterRearm = true
				rearmModifierSleeper.Sleep(GameState.InputLag * 1000 + 200)
				return true
			}
		}
	}

	if (autoFarmUseLaser.value) {
		const laser = hero.GetAbilityByName("tinker_laser")
		if (laser && laser.IsValid && laser.Level > 0 && laser.Cooldown <= 0.1) {
			const creepTarget = findLaserFarmTarget(hero)
			if (creepTarget && hero.Mana >= laser.ManaCost) {
				castTarget(hero, laser, creepTarget)
				autoFarmSleeper.Sleep(
					GameState.InputLag * 1000 + laser.CastPoint * 1000 + 100
				)
				return true
			}
		}
	}

	if (autoFarmUseMarch.value) {
		const march = hero.GetAbilityByName("tinker_march_of_the_machines")
		if (
			march &&
			march.IsValid &&
			march.Level > 0 &&
			march.Cooldown <= 0.1 &&
			hero.Mana >= march.ManaCost
		) {
			const targetPos = isJungle
				? findJungleMarchPosition(hero)
				: findLaneMarchPosition(hero)
			if (targetPos) {
				castPosition(hero, march, groundCastPos(hero, march, targetPos))
				autoFarmSleeper.Sleep(
					GameState.InputLag * 1000 + march.CastPoint * 1000 + 100
				)
				return true
			}
		}
	}
	return false
}

function getKeenTeleport(hero: Hero): Nullable<Ability> {
	const keen = hero.GetAbilityByName("tinker_keen_teleport")
	return keen && keen.IsValid && keen.Level > 0 ? keen : undefined
}

function getKeenTarget(hero: Hero, wantFountain: boolean): Nullable<Unit> {
	let best: Nullable<Unit>
	let bestDist = Infinity
	for (const ent of EntityManager.GetEntitiesByClass(Outpost)) {
		if (!ent.IsValid || !ent.IsAlive || ent.IsEnemy(hero)) {
			continue
		}
		const dist = hero.Distance2D(ent)
		if (dist < bestDist) {
			bestDist = dist
			best = ent
		}
	}
	if (wantFountain) {
		for (const ent of EntityManager.GetEntitiesByClass(Fountain)) {
			if (!ent.IsValid || ent.IsEnemy(hero)) {
				continue
			}
			const dist = hero.Distance2D(ent)
			if (dist < bestDist) {
				bestDist = dist
				best = ent
			}
		}
	}
	return best
}

function castKeenConveyance(hero: Hero, target: Unit): boolean {
	const keen = getKeenTeleport(hero)
	if (!keen || keen.Cooldown > 0.1 || hero.Mana < keen.ManaCost) {
		return false
	}
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [hero],
		target: target.Index,
		ability: keen.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	return true
}

function isChannelingKeen(hero: Hero): boolean {
	if (!hero.IsChanneling) {
		return false
	}
	const keen = getKeenTeleport(hero)
	return keen !== undefined && keen.IsChanneling
}

function goBackToFountain(hero: Hero): boolean {
	const fountain = getKeenTarget(hero, true)
	if (!fountain) {
		farmLoopState = "idle"
		return true
	}
	if (castKeenConveyance(hero, fountain)) {
		farmLoopState = "teleporting_back"
		farmLoopSleeper.Sleep(1500)
		return true
	}
	farmLoopState = "idle"
	return true
}

function handleFarmLoop(hero: Hero): boolean {
	if (!farmLoopEnabled.value) {
		farmLoopState = "idle"
		return false
	}
	if (farmLoopSleeper.Sleeping) {
		return false
	}

	const manaPct = (hero.Mana / hero.MaxMana) * 100

	switch (farmLoopState) {
		case "idle": {
			if (!getKeenTeleport(hero) || !isInOwnFountain(hero) || manaPct < 40) {
				return false
			}

			const outpost = getKeenTarget(hero, false)
			if (!outpost) {
				return false
			}
			if (castKeenConveyance(hero, outpost)) {
				farmLoopState = "teleporting_out"
				farmLoopSleeper.Sleep(1500)
			}
			return true
		}
		case "teleporting_out": {
			if (isChannelingKeen(hero)) {
				return true
			}
			farmLoopState = isInOwnFountain(hero) ? "idle" : "farming"
			return true
		}
		case "farming": {
			if (manaPct <= farmLoopLowManaPct.value) {
				return goBackToFountain(hero)
			}

			const farmPos = findJungleMarchPosition(hero)
			if (farmPos === undefined || !hasNeutralCreepsNear(hero, farmPos)) {
				return goBackToFountain(hero)
			}

			if (autoFarmUseMarch.value) {
				const march = hero.GetAbilityByName("tinker_march_of_the_machines")
				if (
					march &&
					march.IsValid &&
					march.Level > 0 &&
					march.Cooldown <= 0.1 &&
					hero.Mana >= march.ManaCost
				) {
					castPosition(hero, march, groundCastPos(hero, march, farmPos))
					farmLoopSleeper.Sleep(
						GameState.InputLag * 1000 + march.CastPoint * 1000 + 100
					)
					return true
				}
			}
			if (autoFarmUseLaser.value) {
				const laser = hero.GetAbilityByName("tinker_laser")
				if (laser && laser.IsValid && laser.Level > 0 && laser.Cooldown <= 0.1) {
					const creepTarget = findLaserFarmTarget(hero)
					if (creepTarget && hero.Mana >= laser.ManaCost) {
						castTarget(hero, laser, creepTarget)
						farmLoopSleeper.Sleep(
							GameState.InputLag * 1000 + laser.CastPoint * 1000 + 100
						)
						return true
					}
				}
			}
			return true
		}
		case "teleporting_back": {
			if (isChannelingKeen(hero)) {
				return true
			}
			farmLoopState = "regenerating"
			farmLoopSleeper.Sleep(1000)
			return true
		}
		case "regenerating": {
			if (autoFarmRearm.value && !isChannelingKeen(hero)) {
				const rearm = hero.GetAbilityByName("tinker_rearm")
				const march = hero.GetAbilityByName("tinker_march_of_the_machines")
				const laser = hero.GetAbilityByName("tinker_laser")
				const anyOnCd =
					(march && march.IsValid && march.Level > 0 && march.Cooldown > 1) ||
					(laser && laser.IsValid && laser.Level > 0 && laser.Cooldown > 1)
				if (
					anyOnCd &&
					rearm &&
					rearm.IsValid &&
					rearm.Level > 0 &&
					rearm.Cooldown <= 0.1 &&
					hero.Mana >= rearm.ManaCost
				) {
					trySoulRing(hero)
					castNoTarget(hero, rearm)
					const channelDur = getRearmChannelDuration(hero)
					const totalWait = GameState.InputLag * 1000 + channelDur * 1000 + 150
					farmLoopSleeper.Sleep(totalWait)
					pendingBottleAfterRearm = true
					rearmModifierSleeper.Sleep(GameState.InputLag * 1000 + 200)
					return true
				}
			}
			if (manaPct >= 60) {
				farmLoopState = "idle"
			}
			return true
		}
	}
}

function findBestTarget(hero: Hero): Nullable<Hero> {
	const mousePos = InputManager.CursorOnWorld
	let best: Nullable<Hero>
	let minDist = Infinity
	for (const enemy of EntityManager.GetEntitiesByClass(Hero)) {
		if (
			!enemy.IsValid ||
			!enemy.IsAlive ||
			!enemy.IsVisible ||
			!enemy.IsEnemy(hero) ||
			enemy.IsIllusion
		) {
			continue
		}
		const distCursor = enemy.Position.Distance2D(mousePos)
		const distHero = hero.Distance2D(enemy)
		if (distCursor < comboRadius.value && distHero <= 1200 && distCursor < minDist) {
			minDist = distCursor
			best = enemy
		}
	}
	return best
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
	const shouldDrawDebug = showDebugHud.value && debugSpellInfo.length > 0
	if (!showHud.value && !shouldDrawDebug) {
		clearCanvasIfDrawn()
		return
	}
	hasDrawnCanvas = true

	const comboPressed = comboKey.isPressed
	const spamPressed = spamMarchKey.isPressed

	if (showHud.value) {
		const statusLines: PanelTextLine[] = [
			{ text: "Tinker Status", size: 14, weight: 700, color: Color.Yellow },
			{
				text: comboPressed ? "Combo: ACTIVE" : "Combo: idle",
				size: 13,
				weight: 400,
				color: comboPressed ? Color.Green : Color.Gray
			},
			{
				text: spamPressed ? "Spam March: ACTIVE" : "Spam March: idle",
				size: 13,
				weight: 400,
				color: spamPressed ? Color.Green : Color.Gray
			},
			{
				text: isAutoFarming ? "Auto Farm: ON" : "Auto Farm: OFF",
				size: 13,
				weight: isAutoFarming ? 700 : 400,
				color: isAutoFarming ? Color.Green : Color.Gray
			},
			{
				text: `FarmLoop: ${farmLoopEnabled.value ? farmLoopState : "off"}`,
				size: 11,
				weight: 400,
				color: farmLoopEnabled.value ? Color.Aqua : Color.Gray
			},
			{ text: getAutoBottleDebug(), size: 11, weight: 400, color: Color.LightGray }
		]
		drawDraggableTextPanel(canvas, statusHudDrag, statusLines, {
			bgColor: panelBgColor,
			padX: 6,
			padY: 4,
			lineGap: 2
		})
	}

	if (showDebugHud.value && debugSpellInfo.length > 0) {
		const debugLines: PanelTextLine[] = debugSpellInfo.map(info => ({
			text: info,
			size: 11,
			weight: 400,
			color: Color.White
		}))
		drawDraggableTextPanel(canvas, debugHudDrag, debugLines, {
			bgColor: panelBgColor,
			padX: 6,
			padY: 4,
			lineGap: 2
		})
	}
})

EventsSDK.on("PostDataUpdate", (delta: number) => {
	if (!State.value || delta === 0 || !hasLocalHero() || ExecuteOrder.DisableHumanizer) {
		return
	}

	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
		blinkSleeper.ResetTimer()
		spamMarchSleeper.ResetTimer()
		autoFarmSleeper.ResetTimer()
		rearmModifierSleeper.ResetTimer()
		bottleFountainSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		lockedTarget = undefined
		pSDK.DestroyByKey("tinker_target_ring")
		return
	}

	spellInfoFrameCount++
	if (spellInfoFrameCount % 60 === 0) {
		debugSpellInfo.length = 0
		debugSpellInfo.push("--- SPELLS (live) ---")
		for (const spell of hero.Spells) {
			if (spell && spell.IsValid && !spell.IsHidden) {
				const hasNoTarget = spell.HasBehavior(
					DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET
				)
				const hasTarget = spell.HasBehavior(
					DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET
				)
				const hasPoint = spell.HasBehavior(
					DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_POINT
				)
				const behavior = hasNoTarget
					? "NOTARG"
					: hasTarget
						? "TARGET"
						: hasPoint
							? "POINT"
							: "?"
				debugSpellInfo.push(
					`${spell.Name} L${spell.Level} CD=${spell.Cooldown.toFixed(1)} MC=${spell.ManaCost} ${behavior}`
				)
			}
		}
		const wg = hero.GetAbilityByName("tinker_warp_grenade")
		if (wg && wg.IsValid) {
			debugSpellInfo.push(`WARP: h=${wg.IsHidden} MC=${wg.ManaCost}`)
		}
		debugSpellInfo.push(
			`HasShard: ${hero.HasShard} Mana: ${hero.Mana.toFixed(0)}/${hero.MaxMana}`
		)
	}

	handleAutoBottleFountain(hero)

	handlePendingBottle(hero)

	if (handleBlinkKey(hero) || handleSpamMarch(hero)) {
		return
	}

	handleAutoFarmToggle()
	if (handleAutoFarm(hero)) {
		return
	}

	if (isAutoFarming && handleFarmLoop(hero)) {
		return
	}

	if (!comboKey.isPressed) {
		lockedTarget = undefined
		pSDK.DestroyByKey("tinker_target_ring")
		return
	}

	if (hero.IsStunned || hero.IsHexed || hero.IsSilenced) {
		return
	}

	let bestTarget: Nullable<Hero> = lockedTarget
	if (
		!bestTarget ||
		!bestTarget.IsValid ||
		!bestTarget.IsAlive ||
		!bestTarget.IsVisible ||
		bestTarget.IsIllusion
	) {
		const foundTarget = findBestTarget(hero)
		if (lockTargetEnabled.value && foundTarget) {
			lockedTarget = foundTarget
		}
		bestTarget = foundTarget
	}

	if (!bestTarget) {
		lockedTarget = undefined
		pSDK.DestroyByKey("tinker_target_ring")
		return
	}

	pSDK.DrawCircle("tinker_target_ring", bestTarget, 140, {
		Color: targetRingColor,
		Attachment: ParticleAttachment.PATTACH_ABSORIGIN_FOLLOW
	})

	const distToTarget = hero.Distance2D(bestTarget)
	if (hero.IsChanneling || sleeper.Sleeping) {
		return
	}

	if (distToTarget > 750) {
		const safeBlinkPos = bestTarget.Position.Extend(hero.Position, 550)
		if (doBlink(hero, safeBlinkPos)) {
			return
		}
	}

	const isImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune

	if (itemsSelector.IsEnabled("item_black_king_bar") && distToTarget <= 900) {
		const bkb = hero.Items.find(entry => entry.Name === "item_black_king_bar")
		if (
			bkb &&
			bkb.IsValid &&
			bkb.CanBeUsable &&
			!hero.IsMuted &&
			bkb.Cooldown <= 0.1 &&
			hero.Mana >= bkb.ManaCost &&
			!hero.HasBuffByName("modifier_black_king_bar_immune")
		) {
			const nearbyEnemies = EntityManager.GetEntitiesByClass(Hero).filter(
				enemy =>
					enemy.IsValid &&
					enemy.IsAlive &&
					enemy.IsVisible &&
					enemy.IsEnemy(hero) &&
					!enemy.IsIllusion &&
					hero.Distance2D(enemy) <= 900
			)
			if (nearbyEnemies.length > 0) {
				castNoTarget(hero, bkb)
				sleeper.Sleep(GameState.InputLag * 1000 + bkb.CastPoint * 1000 + 100)
				return
			}
		}
	}

	if (tryCastGlimmer(hero, sleeper)) {
		return
	}

	if (!isImmune) {
		if (itemsSelector.IsEnabled("item_sheepstick") && distToTarget <= 850) {
			const hex = tryCastItem(hero, "item_sheepstick", bestTarget)
			if (hex) {
				sleeper.Sleep(GameState.InputLag * 1000 + hex.CastPoint * 1000 + 100)
				return
			}
		}
		if (
			(itemsSelector.IsEnabled("item_orchid") ||
				itemsSelector.IsEnabled("item_bloodthorn")) &&
			distToTarget <= 850
		) {
			const silence =
				tryCastItem(hero, "item_bloodthorn", bestTarget) ??
				tryCastItem(hero, "item_orchid", bestTarget)
			if (silence) {
				sleeper.Sleep(GameState.InputLag * 1000 + silence.CastPoint * 1000 + 100)
				return
			}
		}
		if (itemsSelector.IsEnabled("item_nullifier") && distToTarget <= 850) {
			const nullifier = tryCastItem(hero, "item_nullifier", bestTarget)
			if (nullifier) {
				sleeper.Sleep(
					GameState.InputLag * 1000 + nullifier.CastPoint * 1000 + 100
				)
				return
			}
		}
		if (itemsSelector.IsEnabled("item_ethereal_blade") && distToTarget <= 850) {
			const eth = tryCastItem(hero, "item_ethereal_blade", bestTarget)
			if (eth) {
				sleeper.Sleep(GameState.InputLag * 1000 + eth.CastPoint * 1000 + 100)
				return
			}
		}
		if (itemsSelector.IsEnabled("item_dagon")) {
			const dagon = getDagonItem(hero)
			if (
				dagon &&
				dagon.IsValid &&
				dagon.CanBeUsable &&
				hero.Mana >= dagon.ManaCost &&
				dagon.Cooldown <= 0.1
			) {
				const range = dagon.CastRange > 0 ? dagon.CastRange : 800
				if (distToTarget <= range) {
					castTarget(hero, dagon, bestTarget)
					sleeper.Sleep(
						GameState.InputLag * 1000 + dagon.CastPoint * 1000 + 100
					)
					return
				}
			}
		}
	}

	if (itemsSelector.IsEnabled("item_shivas_guard") && distToTarget <= 900) {
		const shiva = tryCastItemNoTarget(hero, "item_shivas_guard")
		if (shiva) {
			sleeper.Sleep(GameState.InputLag * 1000 + shiva.CastPoint * 1000 + 100)
			return
		}
	}

	const gridOrder = comboSequenceGrid.values
	for (const spellName of gridOrder) {
		if (
			!COMBO_SPELLS.includes(spellName) ||
			!comboSequenceGrid.IsEnabled(spellName)
		) {
			continue
		}

		const ability = hero.GetAbilityByName(spellName)
		if (
			!ability ||
			!ability.IsValid ||
			ability.IsHidden ||
			ability.Cooldown > 0.1 ||
			hero.Mana < ability.ManaCost
		) {
			continue
		}

		switch (spellName) {
			case "tinker_laser": {
				if (isImmune) {
					continue
				}
				const castRange = ability.CastRange > 0 ? ability.CastRange : 650
				if (distToTarget > castRange) {
					continue
				}
				castTarget(hero, ability, bestTarget)
				sleepAfterCast(ability)
				return
			}
			case "tinker_march_of_the_machines": {
				const castRange = ability.CastRange > 0 ? ability.CastRange : 900
				if (distToTarget > castRange + 300) {
					continue
				}
				castPosition(
					hero,
					ability,
					groundCastPos(hero, ability, bestTarget.Position)
				)
				sleepAfterCast(ability)
				return
			}
			case "tinker_deploy_turrets": {
				const castRange = ability.CastRange > 0 ? ability.CastRange : 900
				if (distToTarget > castRange + 300) {
					continue
				}
				castPosition(
					hero,
					ability,
					groundCastPos(hero, ability, bestTarget.Position)
				)
				sleepAfterCast(ability)
				return
			}
			case "tinker_warp_grenade": {
				if (!hasWarpGrenade(hero) || isImmune) {
					continue
				}
				const castRange = ability.CastRange > 0 ? ability.CastRange : 700
				if (distToTarget > castRange) {
					continue
				}
				castTarget(hero, ability, bestTarget)
				sleepAfterCast(ability)
				return
			}
			case "tinker_rearm": {
				if (!shouldRearm(hero)) {
					continue
				}
				trySoulRing(hero)
				castNoTarget(hero, ability)
				const channelDur = getRearmChannelDuration(hero)
				const totalWait = GameState.InputLag * 1000 + channelDur * 1000 + 150
				sleeper.Sleep(totalWait)
				pendingBottleAfterRearm = true
				rearmModifierSleeper.Sleep(GameState.InputLag * 1000 + 200)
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
