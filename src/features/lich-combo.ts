import { addHeroComboNode, State } from "../menu"
import { claimOrder, hasOrderBeenIssued, isRealHero } from "../utils/coordination"
import { executeOrbwalk } from "../utils/orbwalker"

const SURFACE = "mm44x-aio:lich-combo"

const COMBO_SPELLS = [
	"lich_ice_spire",
	"lich_chain_frost",
	"lich_frost_nova",
	"lich_frost_shield",
	"lich_sinister_gaze"
]

const COMBO_ITEMS = [
	"item_blink",
	"item_arcane_blink",
	"item_swift_blink",
	"item_overwhelming_blink",
	"item_sheepstick",
	"item_glimmer_cape",
	"item_bloodthorn",
	"item_orchid",
	"item_ethereal_blade",
	"item_dagon",
	"item_rod_of_atos",
	"item_gungir",
	"item_shivas_guard",
	"item_veil_of_discord",
	"item_spirit_vessel",
	"item_urn_of_shadows",
	"item_black_king_bar",
	"item_refresher"
]

const BLINK_ITEMS = [
	"item_blink",
	"item_arcane_blink",
	"item_swift_blink",
	"item_overwhelming_blink"
]

const CHAIN_FROST_BOUNCE_RADIUS = 575
const GAZE_SELF_MODIFIER = "modifier_lich_sinister_gaze_self"
const FROST_SHIELD_MODIFIER = "modifier_lich_frost_shield"
const TARGET_RING_COLOR = new Color(0, 180, 255, 220)
const LABEL_COLOR = Color.White
const GAZE_LABEL_COLOR = new Color(0, 255, 255, 255)

const entry = addHeroComboNode("Lich Combo", "npc_dota_hero_lich", 0)
entry.IconTint = false
entry.IconAspectRatio = 1

const comboEnabled = entry.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Lich combo script",
	-1
)
const comboKey = entry.AddKeybind("Combo Key", "D", "Hold to execute full Lich combo")
const comboRadius = entry.AddSlider("Target Search Radius", 1000, 400, 1600, 0)
const lockTargetEnabled = entry.AddToggle(
	"Lock Target During Combo",
	true,
	"Locks onto a single target hero when holding the combo key"
)

const gazeNode = entry.AddNode("Sinister Gaze (E)")
const allowSpellsDuringGaze = gazeNode.AddToggle(
	"Cast Spells & Items During Gaze (Requires Scepter)",
	true,
	"Allows casting abilities and items during Sinister Gaze (Only active when Lich possesses Aghanim's Scepter)"
)
const protectGazeChannel = gazeNode.AddToggle(
	"Strict Gaze Channel Protection",
	true,
	"Blocks accidental move and attack commands during Gaze channel while permitting spells and items"
)
const autoInterruptGaze = gazeNode.AddToggle(
	"Auto Interrupt Enemy Channeling",
	true,
	"Automatically casts Sinister Gaze to cancel enemy channeling spells (TP, Black Hole, Freezing Field, etc.)"
)
const autoInterruptRange = gazeNode.AddSlider(
	"Auto Interrupt Max Range",
	600,
	400,
	900,
	0,
	"Maximum range to trigger background Sinister Gaze interrupt"
)

const spireNode = entry.AddNode("Ice Spire & Chain Frost")
const requireBounceTarget = spireNode.AddToggle(
	"Require Bounce Target for Chain Frost",
	true,
	"Only casts Chain Frost if >= 2 enemies/creeps are nearby, or if Ice Spire is planted/ready for bouncing"
)
const autoSpireBeforeChain = spireNode.AddToggle(
	"Spawn Ice Spire Before Chain Frost",
	true,
	"Drops Ice Spire near target before throwing Chain Frost to ensure maximum bounce damage on solo kills"
)
const spirePlacementOffset = spireNode.AddSlider(
	"Ice Spire Spawn Offset",
	150,
	50,
	350,
	0,
	"Distance to offset Ice Spire between Lich and target for optimal bounce frequency and Gaze attraction"
)

const shieldNode = entry.AddNode("Frost Shield (W)")
const shieldTargetMode = shieldNode.AddDropdown(
	"Frost Shield Target Mode",
	["Smart (Closer Ally > Self)", "Always Self", "Disabled in Combo"],
	0,
	"Who to target with Frost Shield during combo"
)
const autoSaveAllyShield = shieldNode.AddToggle(
	"Auto Frost Shield Ally Save",
	true,
	"Cast Frost Shield on allies or self when taking physical damage under HP threshold"
)
const autoSaveAllyHpPct = shieldNode.AddSlider(
	"Ally Save HP Threshold %",
	50,
	20,
	80,
	0,
	"HP percentage threshold to trigger defensive Frost Shield"
)

const itemsNode = entry.AddNode("Items Integration")
const itemsSelector = itemsNode.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, true])),
	"Enable or disable offensive and defensive items for Lich combo"
)
const blinkMode = itemsNode.AddDropdown(
	"Blink Dagger Usage",
	["Blink In Range (550)", "Blink Directly To Target", "Disabled"],
	0,
	"How Blink Dagger initiates on the target"
)

const smartOrbWalkEnabled = entry.AddToggle(
	"Enable Smart Orb Walk",
	true,
	"Cancels attack backswing and pursues target outside of Sinister Gaze channel"
)
const smartOrbWalkDistancePct = entry.AddSlider(
	"Orb Walk Safe Distance %",
	80,
	10,
	100,
	0,
	"Target distance percentage of attack range to maintain during Orb Walk"
)

const comboSequenceGrid = entry.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true]))
)

const sleeper = new TickSleeper()
const saveSleeper = new TickSleeper()
const interruptSleeper = new TickSleeper()
const pSDK = new ParticlesSDK()
const canvas = new MenuSDK.Canvas(SURFACE, MenuSDK.EPanelLayer.Screen)
const targetLabelScreen = new Vector2()

let lockedTarget: Nullable<Hero>
let displayTarget: Nullable<Hero>
let hasDrawnCanvas = false
let ringVisible = false
let cachedBounceCount = 0
let labelText = ""
let labelWidth = 0
let labelGaze = false
let lastUltCastAt = -1

function setLabel(text: string, gazing: boolean): void {
	if (text !== labelText) {
		labelText = text
		labelWidth = MenuSDK.TextSize(text, { size: 12 }).x
	}
	labelGaze = gazing
}

function clearCanvasIfDrawn(): void {
	if (hasDrawnCanvas) {
		hasDrawnCanvas = false
		canvas.Clear()
	}
}

function refreshTargetRing(target: Hero): void {
	pSDK.DrawCircle("lich_target_ring", target, 130, {
		Color: TARGET_RING_COLOR,
		Attachment: ParticleAttachment.PATTACH_ABSORIGIN_FOLLOW
	})
	ringVisible = true
}

function destroyTargetRing(): void {
	if (ringVisible) {
		ringVisible = false
		pSDK.DestroyByKey("lich_target_ring")
	}
}

function resetLich(): void {
	sleeper.ResetTimer()
	saveSleeper.ResetTimer()
	interruptSleeper.ResetTimer()
	lockedTarget = undefined
	displayTarget = undefined
	hasDrawnCanvas = false
	ringVisible = false
	cachedBounceCount = 0
	labelText = ""
	labelWidth = 0
	labelGaze = false
	lastUltCastAt = -1
	pSDK.DestroyAll()
	canvas.Clear()
}

State.OnValue(toggle => {
	if (!toggle.value) {
		resetLich()
	}
})
comboEnabled.OnValue(toggle => {
	if (!toggle.value) {
		resetLich()
	}
})

EventsSDK.on("GameEnded", resetLich)
EventsSDK.on("GameStarted", resetLich)

function isGameRunning(): boolean {
	return GameRules !== undefined && GameRules.IsPaused === false
}

function hasLocalHero(): boolean {
	return Boolean(
		LocalPlayer?.Hero?.IsValid && LocalPlayer.Hero.Name === "npc_dota_hero_lich"
	)
}

function getGazeAbility(hero: Hero): Nullable<Ability> {
	const gaze = hero.GetAbilityByName("lich_sinister_gaze")
	return gaze !== undefined && gaze.IsValid ? gaze : undefined
}

function isGazing(hero: Hero): boolean {
	if (hero.HasBuffByName(GAZE_SELF_MODIFIER)) {
		return true
	}
	const gaze = getGazeAbility(hero)
	return gaze !== undefined && gaze.IsChanneling
}

function gazeTakesCasts(hero: Hero): boolean {
	const gaze = getGazeAbility(hero)
	return (gaze !== undefined && gaze.ChannelTakesCasts) || hero.HasScepter
}

function getItem(hero: Hero, baseName: string): Nullable<Item> {
	return hero.Items.find(item => item.IsValid && item.Name.startsWith(baseName))
}

function getReadyItem(hero: Hero, baseName: string): Nullable<Item> {
	if (hero.IsMuted) {
		return undefined
	}
	const item = getItem(hero, baseName)
	if (
		item === undefined ||
		!item.IsValid ||
		!item.CanBeUsable ||
		item.Cooldown > 0.1 ||
		hero.Mana < item.ManaCost
	) {
		return undefined
	}
	return item
}

function getFirstReadyItem(hero: Hero, names: string[]): Nullable<Item> {
	for (let i = 0, end = names.length; i < end; i++) {
		const itemName = names[i]
		if (!itemsSelector.IsEnabled(itemName)) {
			continue
		}
		const item = getReadyItem(hero, itemName)
		if (item !== undefined) {
			return item
		}
	}
	return undefined
}

function itemRange(item: Item, fallback: number): number {
	return item.CastRange > 0 ? item.CastRange : fallback
}

function castTarget(hero: Hero, ability: Ability, target: Unit): void {
	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [hero],
		target: target.Index,
		ability: ability.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
}

function castPosition(hero: Hero, ability: Ability, position: Vector3): void {
	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		issuers: [hero],
		position,
		ability: ability.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
}

function castNoTarget(hero: Hero, ability: Ability): void {
	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [hero],
		ability: ability.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
}

function countNearbyEnemyHeroes(hero: Hero, radius: number): number {
	let count = 0
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (!isRealHero(enemy) || !enemy.IsVisible || !enemy.IsEnemy(hero)) {
			continue
		}
		if (hero.Distance2D(enemy) <= radius) {
			count++
		}
	}
	return count
}

function countChainFrostBounceTargets(
	hero: Hero,
	target: Hero,
	bounceRadius = CHAIN_FROST_BOUNCE_RADIUS
): number {
	let count = 1
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (enemy === target || !isRealHero(enemy) || !enemy.IsVisible) {
			continue
		}
		if (enemy.IsEnemy(hero) && target.Distance2D(enemy) <= bounceRadius) {
			count++
		}
	}

	const creeps = EntityManager.GetEntitiesByClass(Creep)
	for (let i = 0, end = creeps.length; i < end; i++) {
		const creep = creeps[i]
		if (
			!creep.IsValid ||
			!creep.IsAlive ||
			!creep.IsVisible ||
			creep.IsInvulnerable ||
			!creep.IsEnemy(hero)
		) {
			continue
		}
		if (target.Distance2D(creep) <= bounceRadius) {
			count++
		}
	}

	const spires = EntityManager.GetEntitiesByClass(npc_dota_lich_ice_spire)
	for (let i = 0, end = spires.length; i < end; i++) {
		const spire = spires[i]
		if (!spire.IsValid || !spire.IsAlive) {
			continue
		}
		if (target.Distance2D(spire) <= bounceRadius) {
			count += 5
		}
	}

	return count
}

function hasSpireNear(target: Hero, radius: number): boolean {
	const spires = EntityManager.GetEntitiesByClass(npc_dota_lich_ice_spire)
	for (let i = 0, end = spires.length; i < end; i++) {
		const spire = spires[i]
		if (spire.IsValid && spire.IsAlive && target.Distance2D(spire) <= radius) {
			return true
		}
	}
	return false
}

function getBestGazeAoEPosition(
	hero: Hero,
	primaryTarget: Hero,
	aoeRadius = 400
): Vector3 {
	const enemies: Hero[] = [primaryTarget]
	const searchRadius = aoeRadius * 1.8
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0; i < heroes.length; i++) {
		const enemy = heroes[i]
		if (
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			!enemy.IsIllusion &&
			enemy !== primaryTarget &&
			!enemy.IsMagicImmune &&
			!enemy.IsDebuffImmune &&
			primaryTarget.Distance2D(enemy) <= searchRadius
		) {
			enemies.push(enemy)
		}
	}

	if (enemies.length === 1) {
		return primaryTarget.Position.Clone()
	}

	let bestPos = primaryTarget.Position.Clone()
	let maxCount = 1
	for (let i = 0; i < enemies.length; i++) {
		for (let j = i; j < enemies.length; j++) {
			const midpoint = enemies[i].Position.Add(enemies[j].Position).MultiplyScalar(
				0.5
			)
			if (primaryTarget.Distance2D(midpoint) <= aoeRadius - 40) {
				let count = 0
				for (let k = 0; k < enemies.length; k++) {
					if (enemies[k].Distance2D(midpoint) <= aoeRadius - 30) {
						count++
					}
				}
				if (count > maxCount) {
					maxCount = count
					bestPos = midpoint
				}
			}
		}
	}

	return bestPos
}

function getBestFrostShieldTarget(hero: Hero, bestTarget: Hero): Nullable<Unit> {
	if (shieldTargetMode.SelectedID === 2) {
		return undefined
	}
	const shield = hero.GetAbilityByName("lich_frost_shield")
	if (shield === undefined || !shield.IsValid || !shield.CanBeCasted()) {
		return undefined
	}

	const castRange = shield.CastRange > 0 ? shield.CastRange : 750
	if (shieldTargetMode.SelectedID === 0) {
		let closestAlly: Nullable<Hero>
		let minAllyDist = hero.Distance2D(bestTarget)
		const heroes = EntityManager.GetEntitiesByClass(Hero)
		for (let i = 0, end = heroes.length; i < end; i++) {
			const ally = heroes[i]
			if (
				ally.IsValid &&
				ally.IsAlive &&
				!ally.IsEnemy(hero) &&
				ally !== hero &&
				!ally.IsIllusion &&
				!ally.HasBuffByName(FROST_SHIELD_MODIFIER) &&
				hero.Distance2D(ally) <= castRange
			) {
				const distToTarget = ally.Distance2D(bestTarget)
				if (distToTarget < minAllyDist && distToTarget <= 500) {
					minAllyDist = distToTarget
					closestAlly = ally
				}
			}
		}
		if (closestAlly !== undefined) {
			return closestAlly
		}
	}

	if (
		hero.Distance2D(bestTarget) <= 650 &&
		!hero.HasBuffByName(FROST_SHIELD_MODIFIER)
	) {
		return hero
	}

	return undefined
}

function handleAutoSaveFrostShield(hero: Hero): boolean {
	if (!autoSaveAllyShield.value || saveSleeper.Sleeping) {
		return false
	}
	if (hero.IsStunned || hero.IsSilenced || hero.IsHexed) {
		return false
	}
	if (hero.IsChanneling || hero.IsInAbilityPhase) {
		return false
	}
	if (isGazing(hero) && !gazeTakesCasts(hero)) {
		return false
	}

	const shield = hero.GetAbilityByName("lich_frost_shield")
	if (shield === undefined || !shield.IsValid || !shield.CanBeCasted()) {
		return false
	}

	const castRange = shield.CastRange > 0 ? shield.CastRange : 750
	const hpThreshold = autoSaveAllyHpPct.value
	let best: Nullable<Hero>
	let bestHpPct = Infinity

	const heroHpPct = (hero.HP / hero.MaxHP) * 100
	if (heroHpPct <= hpThreshold && !hero.HasBuffByName(FROST_SHIELD_MODIFIER)) {
		best = hero
		bestHpPct = heroHpPct
	}

	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const ally = heroes[i]
		if (
			ally === hero ||
			!ally.IsValid ||
			!ally.IsAlive ||
			ally.IsEnemy(hero) ||
			ally.IsIllusion ||
			ally.HasBuffByName(FROST_SHIELD_MODIFIER) ||
			hero.Distance2D(ally) > castRange
		) {
			continue
		}
		const hpPct = (ally.HP / ally.MaxHP) * 100
		if (hpPct <= hpThreshold && hpPct < bestHpPct) {
			best = ally
			bestHpPct = hpPct
		}
	}

	if (best === undefined) {
		return false
	}

	let enemyNear = false
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			isRealHero(enemy) &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			best.Distance2D(enemy) <= 800
		) {
			enemyNear = true
			break
		}
	}
	if (!enemyNear) {
		return false
	}

	castTarget(hero, shield, best)
	saveSleeper.Sleep(GameState.InputLag * 1000 + shield.CastPoint * 1000 + 120)
	return true
}

function handleAutoInterruptGaze(hero: Hero): boolean {
	if (!autoInterruptGaze.value || interruptSleeper.Sleeping) {
		return false
	}
	if (
		hero.IsChanneling ||
		hero.IsStunned ||
		hero.IsSilenced ||
		hero.IsHexed ||
		hero.IsInAbilityPhase
	) {
		return false
	}

	const gaze = getGazeAbility(hero)
	if (gaze === undefined || !gaze.CanBeCasted()) {
		return false
	}

	const castRange = Math.min(
		gaze.CastRange > 0 ? gaze.CastRange : 575,
		autoInterruptRange.value
	)
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			!enemy.IsIllusion &&
			!enemy.IsMagicImmune &&
			!enemy.IsDebuffImmune &&
			enemy.IsChanneling &&
			hero.Distance2D(enemy) <= castRange + 50
		) {
			if (gazeTakesCasts(hero)) {
				castPosition(hero, gaze, enemy.Position.Clone())
			} else {
				castTarget(hero, gaze, enemy)
			}
			interruptSleeper.Sleep(gaze.CastPoint * 1000 + 300)
			return true
		}
	}
	return false
}

function executeGazeSafeItems(hero: Hero, bestTarget: Hero): void {
	if (!gazeTakesCasts(hero)) {
		return
	}

	if (itemsSelector.IsEnabled("item_glimmer_cape")) {
		const glimmer = getReadyItem(hero, "item_glimmer_cape")
		if (glimmer !== undefined) {
			castTarget(hero, glimmer, hero)
			sleeper.Sleep(GameState.InputLag * 1000 + 120)
			return
		}
	}

	if (itemsSelector.IsEnabled("item_shivas_guard")) {
		const shiva = getReadyItem(hero, "item_shivas_guard")
		if (shiva !== undefined && hero.Distance2D(bestTarget) <= 900) {
			castNoTarget(hero, shiva)
			sleeper.Sleep(GameState.InputLag * 1000 + 120)
		}
	}
}

function tryBlink(hero: Hero, bestTarget: Hero): boolean {
	if (blinkMode.SelectedID === 2) {
		return false
	}
	const blink = getFirstReadyItem(hero, BLINK_ITEMS)
	if (blink === undefined) {
		return false
	}

	const dist = hero.Distance2D(bestTarget)
	if (dist <= 550 || dist > 1200) {
		return false
	}

	let blinkPosition = bestTarget.Position.Clone()
	if (blinkMode.SelectedID === 0) {
		const awayDir = hero.Position.Subtract(bestTarget.Position).Normalize()
		blinkPosition = bestTarget.Position.Add(awayDir.MultiplyScalar(500))
	}

	const maxRange = blink.CastRange > 0 ? blink.CastRange : 1200
	const offset = blinkPosition.Subtract(hero.Position)
	if (offset.Length2D > maxRange - 25) {
		blinkPosition = hero.Position.Add(
			offset.Normalize().MultiplyScalar(maxRange - 25)
		)
	}

	castPosition(hero, blink, blinkPosition)
	sleeper.Sleep(GameState.InputLag * 1000 + 150)
	return true
}

function executeItems(
	hero: Hero,
	bestTarget: Hero,
	isTargetImmune: boolean,
	isGazeActive: boolean
): boolean {
	if (hero.IsChanneling && !isGazeActive) {
		return false
	}

	if (!isGazeActive && tryBlink(hero, bestTarget)) {
		return true
	}

	if (itemsSelector.IsEnabled("item_black_king_bar")) {
		const bkb = getReadyItem(hero, "item_black_king_bar")
		if (
			bkb !== undefined &&
			hero.Distance2D(bestTarget) <= 1000 &&
			countNearbyEnemyHeroes(hero, 1000) > 0
		) {
			castNoTarget(hero, bkb)
			sleeper.Sleep(GameState.InputLag * 1000 + 150)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_glimmer_cape")) {
		const glimmer = getReadyItem(hero, "item_glimmer_cape")
		const hpPct = (hero.HP / hero.MaxHP) * 100
		if (
			glimmer !== undefined &&
			(isGazeActive || hpPct <= 65) &&
			countNearbyEnemyHeroes(hero, 900) > 0
		) {
			castTarget(hero, glimmer, hero)
			sleeper.Sleep(GameState.InputLag * 1000 + 150)
			return true
		}
	}

	if (!isTargetImmune) {
		if (itemsSelector.IsEnabled("item_sheepstick")) {
			const hex = getReadyItem(hero, "item_sheepstick")
			if (hex !== undefined && hero.Distance2D(bestTarget) <= itemRange(hex, 800)) {
				castTarget(hero, hex, bestTarget)
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return true
			}
		}

		const atos = getFirstReadyItem(hero, ["item_gungir", "item_rod_of_atos"])
		if (
			atos !== undefined &&
			hero.Distance2D(bestTarget) <= itemRange(atos, 1100) &&
			!bestTarget.IsRooted &&
			!bestTarget.IsStunned
		) {
			if (atos.Name === "item_gungir") {
				castPosition(hero, atos, bestTarget.Position.Clone())
			} else {
				castTarget(hero, atos, bestTarget)
			}
			sleeper.Sleep(GameState.InputLag * 1000 + 150)
			return true
		}

		if (itemsSelector.IsEnabled("item_veil_of_discord")) {
			const veil = getReadyItem(hero, "item_veil_of_discord")
			if (
				veil !== undefined &&
				hero.Distance2D(bestTarget) <= itemRange(veil, 1000)
			) {
				castPosition(hero, veil, bestTarget.Position.Clone())
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return true
			}
		}

		const silence = getFirstReadyItem(hero, ["item_bloodthorn", "item_orchid"])
		if (
			silence !== undefined &&
			hero.Distance2D(bestTarget) <= itemRange(silence, 900)
		) {
			castTarget(hero, silence, bestTarget)
			sleeper.Sleep(GameState.InputLag * 1000 + 150)
			return true
		}

		if (itemsSelector.IsEnabled("item_ethereal_blade")) {
			const eblade = getReadyItem(hero, "item_ethereal_blade")
			if (
				eblade !== undefined &&
				hero.Distance2D(bestTarget) <= itemRange(eblade, 800)
			) {
				castTarget(hero, eblade, bestTarget)
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return true
			}
		}

		if (itemsSelector.IsEnabled("item_dagon")) {
			const dagon = getReadyItem(hero, "item_dagon")
			if (
				dagon !== undefined &&
				hero.Distance2D(bestTarget) <= itemRange(dagon, 800)
			) {
				castTarget(hero, dagon, bestTarget)
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return true
			}
		}

		if (itemsSelector.IsEnabled("item_shivas_guard")) {
			const shiva = getReadyItem(hero, "item_shivas_guard")
			if (shiva !== undefined && hero.Distance2D(bestTarget) <= 900) {
				castNoTarget(hero, shiva)
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return true
			}
		}

		const vessel = getFirstReadyItem(hero, [
			"item_spirit_vessel",
			"item_urn_of_shadows"
		])
		if (
			vessel !== undefined &&
			vessel.CurrentCharges > 0 &&
			hero.Distance2D(bestTarget) <= itemRange(vessel, 950) &&
			!bestTarget.HasBuffByName("modifier_item_spirit_vessel_damage") &&
			!bestTarget.HasBuffByName("modifier_item_urn_damage")
		) {
			castTarget(hero, vessel, bestTarget)
			sleeper.Sleep(GameState.InputLag * 1000 + 150)
			return true
		}
	}

	return false
}

function tryRefresher(hero: Hero): boolean {
	if (!itemsSelector.IsEnabled("item_refresher")) {
		return false
	}
	const refresher = getReadyItem(hero, "item_refresher")
	if (refresher === undefined) {
		return false
	}
	const ult = hero.GetAbilityByName("lich_chain_frost")
	if (ult === undefined || !ult.IsValid || ult.Cooldown <= 1) {
		return false
	}
	if (lastUltCastAt < 0 || GameState.RawGameTime - lastUltCastAt > 15) {
		return false
	}
	if (hero.Mana < refresher.ManaCost + 200) {
		return false
	}

	castNoTarget(hero, refresher)
	sleeper.Sleep(GameState.InputLag * 1000 + 150)
	return true
}

EventsSDK.on("PrepareUnitOrders", order => {
	if (
		!State.value ||
		!comboEnabled.value ||
		!protectGazeChannel.value ||
		!hasLocalHero()
	) {
		return
	}
	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || !hero.IsAlive || !isGazing(hero)) {
		return
	}
	const isLichIssuer =
		order.Issuers.length === 0 ||
		order.Issuers.some(unit => unit === hero || unit.Index === hero.Index)
	if (!isLichIssuer) {
		return
	}

	const orderType = order.OrderType
	if (
		orderType === dotaunitorder_t.DOTA_UNIT_ORDER_STOP ||
		orderType === dotaunitorder_t.DOTA_UNIT_ORDER_HOLD_POSITION
	) {
		return
	}

	if (
		gazeTakesCasts(hero) &&
		(orderType === dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION ||
			orderType === dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET ||
			orderType === dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET_TREE ||
			orderType === dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET ||
			orderType === dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE ||
			orderType === dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE_ALT ||
			orderType === dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE_AUTO)
	) {
		return
	}

	return false
})

EventsSDK.on("Draw2D", () => {
	if (
		!State.value ||
		!comboEnabled.value ||
		!hasLocalHero() ||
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
	const target = displayTarget
	if (
		target !== undefined &&
		target.IsValid &&
		target.IsAlive &&
		RendererSDK.WorldToScreen(target.Position, true, targetLabelScreen) !== undefined
	) {
		hasDrawnCanvas = true
		canvas.Clear()
		canvas.Pin(target.Position.x, target.Position.y, target.Position.z)
		targetLabelScreen.SetVector(
			targetLabelScreen.x - labelWidth * 0.5,
			targetLabelScreen.y + 30
		)
		canvas.Text(labelText, targetLabelScreen, {
			color: labelGaze ? GAZE_LABEL_COLOR : LABEL_COLOR,
			size: 12
		})
		canvas.Anchor()
	} else {
		clearCanvasIfDrawn()
	}
})

EventsSDK.on("PostDataUpdate", delta => {
	if (!State.value || delta === 0 || !hasLocalHero() || ExecuteOrder.DisableHumanizer) {
		return
	}
	if (!isGameRunning()) {
		return
	}
	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
		saveSleeper.ResetTimer()
		interruptSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		lockedTarget = undefined
		displayTarget = undefined
		destroyTargetRing()
		return
	}

	if (hasOrderBeenIssued()) {
		return
	}

	if (handleAutoSaveFrostShield(hero) || handleAutoInterruptGaze(hero)) {
		return
	}

	const gazing = isGazing(hero)

	if (!comboKey.isPressed) {
		lockedTarget = undefined
		displayTarget = undefined
		destroyTargetRing()
		return
	}

	if (hero.IsStunned || hero.IsSilenced || hero.IsHexed) {
		return
	}
	if (!gazing && (hero.IsChanneling || hero.IsInAbilityPhase)) {
		return
	}

	let bestTarget: Nullable<Hero>
	if (
		lockedTarget !== undefined &&
		lockedTarget.IsValid &&
		lockedTarget.IsAlive &&
		lockedTarget.IsVisible &&
		lockedTarget.IsEnemy(hero) &&
		isRealHero(lockedTarget)
	) {
		bestTarget = lockedTarget
	} else {
		lockedTarget = undefined
		const mousePos = InputManager.CursorOnWorld
		let minDist = Infinity
		const heroes = EntityManager.GetEntitiesByClass(Hero)
		for (let i = 0, end = heroes.length; i < end; i++) {
			const enemy = heroes[i]
			if (
				enemy.IsValid &&
				enemy.IsAlive &&
				enemy.IsVisible &&
				enemy.IsEnemy(hero) &&
				isRealHero(enemy)
			) {
				const dist = enemy.Position.Distance2D(mousePos)
				if (dist < comboRadius.value && dist < minDist) {
					minDist = dist
					bestTarget = enemy
				}
			}
		}
		if (bestTarget !== undefined && lockTargetEnabled.value) {
			lockedTarget = bestTarget
		}
	}

	displayTarget = bestTarget
	if (bestTarget === undefined) {
		destroyTargetRing()
		setLabel("", false)
		return
	}

	refreshTargetRing(bestTarget)
	cachedBounceCount = countChainFrostBounceTargets(hero, bestTarget)
	setLabel(
		gazing
			? "SINISTER GAZE (Bursting...)"
			: `Lich Target (Bounces: ${cachedBounceCount})`,
		gazing
	)

	if (sleeper.Sleeping) {
		return
	}

	if (bestTarget.IsInvulnerable) {
		return
	}

	const isTargetImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune

	if (gazing && (!gazeTakesCasts(hero) || !allowSpellsDuringGaze.value)) {
		executeGazeSafeItems(hero, bestTarget)
		return
	}

	if (executeItems(hero, bestTarget, isTargetImmune, gazing)) {
		return
	}

	for (let i = 0, end = comboSequenceGrid.values.length; i < end; i++) {
		const actionName = comboSequenceGrid.values[i]
		if (!comboSequenceGrid.IsEnabled(actionName)) {
			continue
		}

		if (actionName === "lich_sinister_gaze" && !gazing) {
			const gaze = getGazeAbility(hero)
			if (gaze !== undefined && gaze.CanBeCasted() && !isTargetImmune) {
				const castRange = gaze.CastRange > 0 ? gaze.CastRange : 575
				if (gazeTakesCasts(hero)) {
					const aoePos = getBestGazeAoEPosition(hero, bestTarget, 400)
					if (hero.Distance2D(aoePos) <= castRange + 150) {
						castPosition(hero, gaze, aoePos)
						sleeper.Sleep(
							GameState.InputLag * 1000 + gaze.CastPoint * 1000 + 150
						)
						return
					}
				} else if (hero.Distance2D(bestTarget) <= castRange + 100) {
					castTarget(hero, gaze, bestTarget)
					sleeper.Sleep(GameState.InputLag * 1000 + gaze.CastPoint * 1000 + 150)
					return
				}
			}
		} else if (actionName === "lich_ice_spire") {
			const spire = hero.GetAbilityByName("lich_ice_spire")
			if (spire !== undefined && spire.CanBeCasted()) {
				const castRange = spire.CastRange > 0 ? spire.CastRange : 750
				if (hero.Distance2D(bestTarget) <= castRange + 150) {
					const dir = hero.Position.Subtract(bestTarget.Position).Normalize()
					const offset = Math.min(
						spirePlacementOffset.value,
						hero.Distance2D(bestTarget) * 0.5
					)
					const spawnPos = bestTarget.Position.Add(dir.MultiplyScalar(offset))
					castPosition(hero, spire, spawnPos)
					sleeper.Sleep(
						GameState.InputLag * 1000 + spire.CastPoint * 1000 + 120
					)
					return
				}
			}
		} else if (actionName === "lich_chain_frost") {
			const ult = hero.GetAbilityByName("lich_chain_frost")
			if (ult !== undefined && ult.CanBeCasted()) {
				const castRange = ult.CastRange > 0 ? ult.CastRange : 800
				if (hero.Distance2D(bestTarget) <= castRange + 100) {
					const spire = hero.GetAbilityByName("lich_ice_spire")
					const hasSpireAvailable =
						spire !== undefined &&
						spire.CanBeCasted() &&
						hero.Mana >= spire.ManaCost + ult.ManaCost

					if (
						autoSpireBeforeChain.value &&
						hasSpireAvailable &&
						spire !== undefined &&
						!hasSpireNear(bestTarget, 400)
					) {
						const dir = hero.Position.Subtract(
							bestTarget.Position
						).Normalize()
						const offset = Math.min(
							spirePlacementOffset.value,
							hero.Distance2D(bestTarget) * 0.5
						)
						const spawnPos = bestTarget.Position.Add(
							dir.MultiplyScalar(offset)
						)
						castPosition(hero, spire, spawnPos)
						sleeper.Sleep(
							GameState.InputLag * 1000 + spire.CastPoint * 1000 + 120
						)
						return
					}

					if (!requireBounceTarget.value || cachedBounceCount >= 2) {
						castTarget(hero, ult, bestTarget)
						lastUltCastAt = GameState.RawGameTime
						sleeper.Sleep(
							GameState.InputLag * 1000 + ult.CastPoint * 1000 + 150
						)
						return
					}
				}
			}
		} else if (actionName === "lich_frost_nova") {
			const nova = hero.GetAbilityByName("lich_frost_nova")
			if (nova !== undefined && nova.CanBeCasted() && !isTargetImmune) {
				const castRange = nova.CastRange > 0 ? nova.CastRange : 600
				if (hero.Distance2D(bestTarget) <= castRange + 100) {
					castTarget(hero, nova, bestTarget)
					sleeper.Sleep(GameState.InputLag * 1000 + nova.CastPoint * 1000 + 120)
					return
				}
			}
		} else if (actionName === "lich_frost_shield") {
			const shieldTarget = getBestFrostShieldTarget(hero, bestTarget)
			const shield = hero.GetAbilityByName("lich_frost_shield")
			if (shieldTarget !== undefined && shield !== undefined && shield.IsValid) {
				castTarget(hero, shield, shieldTarget)
				sleeper.Sleep(GameState.InputLag * 1000 + shield.CastPoint * 1000 + 120)
				return
			}
		}
	}

	if (tryRefresher(hero)) {
		return
	}

	if (!gazing) {
		executeOrbwalk(hero, bestTarget, sleeper, {
			enabled: smartOrbWalkEnabled.value,
			safeDistancePct: smartOrbWalkDistancePct.value,
			stopToCancel: false
		})
	}
})
