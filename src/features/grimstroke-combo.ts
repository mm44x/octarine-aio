import { addHeroComboNode, State } from "../menu"
import { drawWorldCircle, drawWorldLine } from "../utils/canvas-helpers"
import { claimOrder, isRealHero } from "../utils/coordination"
import { executeOrbwalk } from "../utils/orbwalker"

const COMBO_SPELLS = [
	"grimstroke_soul_chain",
	"grimstroke_dark_portrait",
	"grimstroke_spirit_walk",
	"grimstroke_ink_creature",
	"grimstroke_dark_artistry"
]

const COMBO_ITEMS = [
	"item_blink",
	"item_arcane_blink",
	"item_swift_blink",
	"item_overwhelming_blink",
	"item_sheepstick",
	"item_bloodthorn",
	"item_orchid",
	"item_ethereal_blade",
	"item_dagon",
	"item_nullifier",
	"item_rod_of_atos",
	"item_gungir",
	"item_heavens_halberd",
	"item_shivas_guard",
	"item_veil_of_discord",
	"item_spirit_vessel",
	"item_urn_of_shadows",
	"item_black_king_bar",
	"item_diffusal_blade",
	"item_disperser",
	"item_abyssal_blade"
]

const heroNode = addHeroComboNode("Grimstroke Combo", "npc_dota_hero_grimstroke", 0)
heroNode.IconTint = false
heroNode.IconAspectRatio = 1

const comboEnabled = heroNode.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Grimstroke combo script",
	-1
)
const comboKey = heroNode.AddKeybind(
	"Combo Key",
	"D",
	"Hold to execute full Grimstroke combo"
)
const comboRadius = heroNode.AddSlider("Target Search Radius", 1000, 400, 1600, 0)
const lockTargetEnabled = heroNode.AddToggle(
	"Lock Target During Combo",
	true,
	"Locks onto a single target hero when holding the combo key"
)

const comboSequenceGrid = heroNode.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true])),
	true
)
if (comboSequenceGrid.values.includes("grimstroke_soulbind")) {
	comboSequenceGrid.RemoveImage("grimstroke_soulbind")
}
for (const spell of COMBO_SPELLS) {
	if (!comboSequenceGrid.values.includes(spell)) {
		comboSequenceGrid.AddImage(spell, true)
	}
}

const strokeNode = heroNode.AddNode("Stroke of Fate (Q)")
const strokeMode = strokeNode.AddDropdown(
	"Stroke of Fate Mode",
	[
		"Auto / Alt-Cast (Straight Line)",
		"Normal Cast (Curved)",
		"Conditional (Auto Switch)"
	],
	0,
	"Alt-Cast fires a straight linear projectile with movement prediction (similar to Puck Illusory Orb)"
)
const strokeHarassEnabled = strokeNode.AddToggle(
	"Enable Harass / Snipe Key",
	true,
	"Enable a dedicated hotkey to aim and fire Stroke of Fate independently outside combo"
)
const strokeHarassKey = strokeNode.AddKeybind(
	"Harass / Snipe Key",
	"G",
	"Hold to predict and cast Stroke of Fate at nearest enemy to cursor"
)
const drawStrokePrediction = strokeNode.AddToggle(
	"Draw Stroke Trajectory & Prediction",
	true,
	"Visualizes predicted projectile path and target intercept point"
)

const inkSwellNode = heroNode.AddNode("Ink Swell (E)")
const inkSwellTargetingMode = inkSwellNode.AddDropdown(
	"Targeting Hierarchy",
	["Smart Hierarchy (Blocker Illusion > Closer Ally > Self)", "Always Self"],
	0,
	"Chooses the best target: body-blocking illusion, closer ally, or Grimstroke himself"
)
const inkSwellSweetSpotMin = inkSwellNode.AddSlider(
	"Sweet Spot Min Distance",
	150,
	50,
	300,
	0,
	"Minimum desired distance to target during Ink Swell (well inside 375 explosion AoE)"
)
const inkSwellSweetSpotMax = inkSwellNode.AddSlider(
	"Sweet Spot Max Distance",
	250,
	150,
	350,
	0,
	"Maximum desired distance to target during Ink Swell (well inside 375 explosion AoE)"
)
const drawInkSwellRadius = inkSwellNode.AddToggle(
	"Draw Ink Swell 375 Radius",
	true,
	"Draw 375 explosion radius around unit carrying Ink Swell buff"
)

const darkPortraitNode = heroNode.AddNode("Dark Portrait & Illusions")
const autoControlIllusions = darkPortraitNode.AddToggle(
	"Auto Control Dark Portrait Illusions",
	true,
	"Automatically manages 2-illusion synergy: highest DPS attacks, secondary body blocks"
)
const drawIllusionRoles = darkPortraitNode.AddToggle(
	"Draw Illusion Role Markers",
	true,
	"Display visual tags for Attacker (DPS) and Blocker illusions"
)
const drawBlockMarker = darkPortraitNode.AddToggle(
	"Draw Body Block Marker",
	true,
	"Draw visual marker at the predicted cutoff/body block location"
)

const itemsNode = heroNode.AddNode("Items Integration")
const itemsSelector = itemsNode.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, true])),
	"Items executed during Grimstroke combo (single-target items duplicate with Soulbind)"
)
const blinkMode = itemsNode.AddDropdown(
	"Blink Dagger Usage",
	["Blink Directly to Target", "Blink Max Range Towards Target", "Disabled"],
	0,
	"How Blink Dagger initiates onto the target"
)

const smartOrbWalkEnabled = heroNode.AddToggle(
	"Enable Smart Orb Walk",
	true,
	"Cancels attack backswing and pursues target when in range outside sweet-spot movement"
)
const smartOrbWalkDistancePct = heroNode.AddSlider(
	"Orb Walk Safe Distance %",
	80,
	10,
	100,
	0,
	"Target distance percentage of attack range to maintain during Orb Walk"
)

const sleeper = new TickSleeper()
const harassSleeper = new TickSleeper()
const illusionAttackSleeper = new TickSleeper()
const illusionBlockSleeper = new TickSleeper()
const pSDK = new ParticlesSDK()
const canvas = new MenuSDK.Canvas(
	"mm44x-aio:grimstroke-combo",
	MenuSDK.EPanelLayer.Screen
)

let lockedTarget: Nullable<Hero>
let currentPredictedStrokePos: Nullable<Vector3>
let currentBlockTargetPos: Nullable<Vector3>
let blockerZigzagSide = 1
let lastBlockerTargetDir: Nullable<Vector3>
let lastSeenTargetPos: Nullable<Vector3>
let lastSeenTargetDir: Nullable<Vector3>
let lastSeenTargetSpeed = 300
let lastSeenTargetTime = 0
let wasTargetStationary = false
let currentAttackerIllusion: Nullable<Hero>
let currentBlockerIllusion: Nullable<Hero>

const labelWorldPos = new Vector3(0, 0, 0)
const inkSwellColor = new Color(0, 210, 210, 200)
const aquaLineColor = Color.Aqua.SetA(180)
const yellowLineColor = Color.Yellow.SetA(150)
const orangeLineColor = Color.Orange.SetA(160)
const targetRingColor = new Color(180, 0, 220, 220)

let hasDrawnCanvas = false

function clearCanvasIfDrawn(): void {
	if (hasDrawnCanvas) {
		hasDrawnCanvas = false
		canvas.Clear()
	}
}

function clearTargetTracking(): void {
	lockedTarget = undefined
	currentPredictedStrokePos = undefined
	currentBlockTargetPos = undefined
	currentAttackerIllusion = undefined
	currentBlockerIllusion = undefined
	pSDK.DestroyByKey("grim_target_ring")
}

function resetState(): void {
	sleeper.ResetTimer()
	harassSleeper.ResetTimer()
	illusionAttackSleeper.ResetTimer()
	illusionBlockSleeper.ResetTimer()
	lockedTarget = undefined
	currentPredictedStrokePos = undefined
	currentBlockTargetPos = undefined
	blockerZigzagSide = 1
	lastBlockerTargetDir = undefined
	lastSeenTargetPos = undefined
	lastSeenTargetDir = undefined
	lastSeenTargetSpeed = 300
	lastSeenTargetTime = 0
	wasTargetStationary = false
	currentAttackerIllusion = undefined
	currentBlockerIllusion = undefined
	hasDrawnCanvas = false
	pSDK.DestroyAll()
	canvas.Clear()
}

function hasLocalHero(): boolean {
	const hero = LocalPlayer?.Hero
	return Boolean(hero && hero.IsValid && hero.Name === "npc_dota_hero_grimstroke")
}

function getItem(hero: Hero, baseName: string): Nullable<Item> {
	for (const item of hero.Items) {
		if (item && item.IsValid && item.Name.startsWith(baseName)) {
			return item
		}
	}
	return undefined
}

function isSoulbound(hero: Hero): boolean {
	return (
		hero.HasBuffByName("modifier_grimstroke_soul_chain") ||
		hero.Buffs.some(
			buff =>
				buff &&
				buff.IsValid &&
				(buff.Name.includes("soul_chain") || buff.Name.includes("soulbind"))
		)
	)
}

function ensureStrokeAltCastState(hero: Hero, ability: Ability, target: Hero): void {
	const mode = strokeMode.SelectedID
	let wantAltCast = true

	if (mode === 1) {
		wantAltCast = false
	} else if (mode === 2) {
		const dist = hero.Distance2D(target)
		const isMoving = target.IsMoving && target.MoveSpeed > 60
		wantAltCast = isMoving || dist > 500
	}

	if (wantAltCast !== Boolean(ability.AltCastState)) {
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE_ALT,
			issuers: [hero],
			ability: ability.Index,
			queue: false,
			showEffects: false,
			isPlayerInput: false
		})
	}
}

function predictStrokePosition(hero: Hero, target: Hero, ability: Ability): Vector3 {
	const castPoint = ability.CastPoint || 0.6
	const projSpeed = 2000
	const latency = GameState.InputLag
	const currentDist = hero.Distance2D(target)
	const travelTime = castPoint + latency + currentDist / projSpeed
	const maxRange = (ability.CastRange > 0 ? ability.CastRange : 1400) + 100

	let predicted = target.Position.Clone()
	if (
		target.IsMoving &&
		target.MoveSpeed > 50 &&
		!target.IsStunned &&
		!target.IsRooted
	) {
		const targetDir = target.Forward.Clone().SetZ(0).Normalize()
		const moveSpeed = target.MoveSpeed
		const travelOffset = targetDir.MultiplyScalar(moveSpeed * travelTime)
		predicted = target.Position.Add(travelOffset)
	}

	const toPredicted = predicted.Subtract(hero.Position)
	toPredicted.SetZ(0)
	if (toPredicted.Length2D > maxRange) {
		predicted = hero.Position.Add(toPredicted.Normalize().MultiplyScalar(maxRange))
	}

	return predicted
}

function handleStrokeHarassKey(hero: Hero): void {
	if (
		!strokeHarassEnabled.value ||
		harassSleeper.Sleeping ||
		!strokeHarassKey.isPressed
	) {
		return
	}

	if (hero.IsStunned || hero.IsSilenced || hero.IsHexed) {
		return
	}

	const stroke = hero.GetAbilityByName("grimstroke_dark_artistry")
	if (
		!stroke ||
		!stroke.IsValid ||
		stroke.Level === 0 ||
		stroke.Cooldown > 0.1 ||
		hero.Mana < stroke.ManaCost
	) {
		return
	}

	const mousePos = InputManager.CursorOnWorld
	let bestEnemy: Nullable<Hero>
	let minDist = Infinity
	const maxCastDist = (stroke.CastRange > 0 ? stroke.CastRange : 1400) + 250

	for (const enemy of EntityManager.GetEntitiesByClass(Hero)) {
		if (
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			isRealHero(enemy)
		) {
			const cursorDist = enemy.Position.Distance2D(mousePos)
			const heroDist = hero.Distance2D(enemy)
			if (heroDist <= maxCastDist && cursorDist < minDist) {
				minDist = cursorDist
				bestEnemy = enemy
			}
		}
	}

	if (!bestEnemy) {
		return
	}

	ensureStrokeAltCastState(hero, stroke, bestEnemy)
	const predictedPos = predictStrokePosition(hero, bestEnemy, stroke)
	currentPredictedStrokePos = predictedPos.Clone()

	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		issuers: [hero],
		position: predictedPos,
		ability: stroke.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})

	const delay = GameState.InputLag * 1000 + stroke.CastPoint * 1000 + 100
	harassSleeper.Sleep(delay)
	sleeper.Sleep(delay)
}

function getDarkPortraitIllusions(hero: Hero): Hero[] {
	const illusions: Hero[] = []
	const myPlayerId = LocalPlayer?.PlayerID ?? -1

	for (const unit of EntityManager.GetEntitiesByClass(Hero)) {
		if (
			!unit ||
			!unit.IsValid ||
			!unit.IsAlive ||
			!unit.IsIllusion ||
			unit.IsEnemy(hero)
		) {
			continue
		}
		if (unit.PlayerID !== myPlayerId && !unit.IsControllable) {
			continue
		}
		if (unit.Name === "npc_dota_hero_grimstroke") {
			continue
		}
		illusions.push(unit)
	}

	return illusions
}

function getForwardTarget(
	unitPos: Vector3,
	targetDir: Vector3,
	targetPerp: Vector3,
	stepFwd: number,
	desiredLat: number,
	maxAngleDeg = 24
): Vector3 {
	const fwd = Math.max(stepFwd, 10)
	const maxLat = fwd * Math.tan((maxAngleDeg * Math.PI) / 180)
	const lat = Math.max(-maxLat, Math.min(maxLat, desiredLat))
	return unitPos.Add(targetDir.MultiplyScalar(fwd)).Add(targetPerp.MultiplyScalar(lat))
}

function issueIllusionAttack(illusion: Hero, target: Hero): void {
	if (illusionAttackSleeper.Sleeping) {
		return
	}

	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_ATTACK_TARGET,
		issuers: [illusion],
		target: target.Index,
		queue: false,
		showEffects: false,
		isPlayerInput: false
	})

	illusionAttackSleeper.Sleep(GameState.InputLag * 1000 + 150)
}

function issueIllusionMove(illusion: Hero, position: Vector3, minSleepMs = 60): void {
	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION,
		issuers: [illusion],
		position,
		queue: false,
		showEffects: false,
		isPlayerInput: false
	})

	illusionBlockSleeper.Sleep(GameState.InputLag * 1000 + minSleepMs)
}

function executeIllusionBodyBlock(illusion: Hero, target: Hero): void {
	const now = GameState.RawGameTime

	if (!target.IsVisible) {
		const fogDuration = now - lastSeenTargetTime
		if (fogDuration <= 1.5 && lastSeenTargetPos && lastSeenTargetDir) {
			const travelDist = Math.min(360, lastSeenTargetSpeed * fogDuration + 60)
			const predictedFogPos = lastSeenTargetPos.Add(
				lastSeenTargetDir.MultiplyScalar(travelDist)
			)
			currentBlockTargetPos = predictedFogPos.Clone()
			issueIllusionMove(illusion, predictedFogPos, 55)
			return
		}
		currentBlockTargetPos = undefined
		return
	}

	const targetIsMoving =
		target.IsMoving && target.MoveSpeed > 50 && !target.IsStunned && !target.IsRooted

	if (!targetIsMoving) {
		wasTargetStationary = true
		lastBlockerTargetDir = undefined
		currentBlockTargetPos = undefined

		if (illusionBlockSleeper.Sleeping) {
			return
		}

		claimOrder()
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_ATTACK_TARGET,
			issuers: [illusion],
			target: target.Index,
			queue: false,
			showEffects: false,
			isPlayerInput: false
		})

		illusionBlockSleeper.Sleep(GameState.InputLag * 1000 + 150)
		return
	}

	if (wasTargetStationary) {
		wasTargetStationary = false
		illusionBlockSleeper.ResetTimer()
	}

	let rawTargetDir = target.Forward.Clone().SetZ(0)
	rawTargetDir =
		rawTargetDir.Length2D < 0.05
			? illusion.Forward.Clone().SetZ(0).Normalize()
			: rawTargetDir.Normalize()

	if (lastBlockerTargetDir) {
		const turnDot = rawTargetDir.Dot(lastBlockerTargetDir)
		if (turnDot < 0.5) {
			illusionBlockSleeper.ResetTimer()
		}
	}
	lastBlockerTargetDir = rawTargetDir.Clone()

	if (illusionBlockSleeper.Sleeping) {
		return
	}

	const targetDir = lastBlockerTargetDir
	const targetPerp = new Vector3(-targetDir.y, targetDir.x, 0)

	const illuProg = illusion.Position.x * targetDir.x + illusion.Position.y * targetDir.y
	const targetProg = target.Position.x * targetDir.x + target.Position.y * targetDir.y
	const leadDelta = illuProg - targetProg

	const toIllu = illusion.Position.Subtract(target.Position)
	toIllu.SetZ(0)
	const latDiff = toIllu.x * targetPerp.x + toIllu.y * targetPerp.y

	if (leadDelta < 32) {
		const flankSide = latDiff >= 0 ? 1 : -1
		const desiredLatOffset = flankSide * 42 - latDiff
		const overtakePos = getForwardTarget(
			illusion.Position,
			targetDir,
			targetPerp,
			50,
			desiredLatOffset,
			25
		)

		currentBlockTargetPos = overtakePos.Clone()
		issueIllusionMove(illusion, overtakePos, 55)
		return
	}

	if (Math.abs(latDiff) > 18) {
		const inwardPull = -latDiff * 0.7
		const cutInPos = getForwardTarget(
			illusion.Position,
			targetDir,
			targetPerp,
			28,
			inwardPull,
			24
		)

		currentBlockTargetPos = cutInPos.Clone()
		issueIllusionMove(illusion, cutInPos, 50)
		return
	}

	if (leadDelta > 48) {
		const crawlPos = getForwardTarget(
			illusion.Position,
			targetDir,
			targetPerp,
			4,
			-latDiff * 0.2,
			10
		)
		currentBlockTargetPos = crawlPos.Clone()
		issueIllusionMove(illusion, crawlPos, 70)
		return
	}

	blockerZigzagSide = -blockerZigzagSide
	const lateralWeave = blockerZigzagSide * 8 - latDiff * 0.4
	const stepFwd = Math.max(8, Math.min(14, 46 - leadDelta + 6))
	const stepPos = getForwardTarget(
		illusion.Position,
		targetDir,
		targetPerp,
		stepFwd,
		lateralWeave,
		18
	)

	currentBlockTargetPos = stepPos.Clone()
	issueIllusionMove(illusion, stepPos, 60)
}

function getIllusionDPS(illu: Hero): number {
	const minDmg = illu.AttackDamageMin || illu.BaseDamageMin || 50
	const maxDmg = illu.AttackDamageMax || illu.BaseDamageMax || minDmg
	const avgDmg = (minDmg + maxDmg) / 2
	const bat = illu.NetworkBaseAttackTime > 0 ? illu.NetworkBaseAttackTime : 1.7
	const agi = illu.TotalAgility > 0 ? illu.TotalAgility : 20
	const approxAps = (100 + agi) / (100 * bat)
	return avgDmg * approxAps
}

function manageDarkPortraitIllusions(
	hero: Hero,
	target: Hero
): { attacker?: Hero; blocker?: Hero } {
	const illusions = getDarkPortraitIllusions(hero)
	if (illusions.length === 0) {
		currentBlockTargetPos = undefined
		return {}
	}

	if (illusions.length === 1) {
		const singleIllu = illusions[0]
		issueIllusionAttack(singleIllu, target)
		currentBlockTargetPos = undefined
		return { attacker: singleIllu }
	}

	illusions.sort((a, b) => getIllusionDPS(b) - getIllusionDPS(a))

	const attacker = illusions[0]
	const blocker = illusions[1]

	issueIllusionAttack(attacker, target)
	executeIllusionBodyBlock(blocker, target)

	return { attacker, blocker }
}

function resolveInkSwellTarget(hero: Hero, enemy: Hero, blockerIllusion?: Hero): Unit {
	if (inkSwellTargetingMode.SelectedID === 1) {
		return hero
	}

	const inkSwell = hero.GetAbilityByName("grimstroke_spirit_walk")
	const castRange = (inkSwell?.CastRange || 700) + 150

	if (
		blockerIllusion &&
		blockerIllusion.IsValid &&
		blockerIllusion.IsAlive &&
		hero.Distance2D(blockerIllusion) <= castRange
	) {
		return blockerIllusion
	}

	const heroDistToEnemy = hero.Distance2D(enemy)
	let bestAlly: Nullable<Hero>
	let bestDist = heroDistToEnemy

	for (const ally of EntityManager.GetEntitiesByClass(Hero)) {
		if (
			ally.IsValid &&
			ally.IsAlive &&
			!ally.IsEnemy(hero) &&
			ally.Index !== hero.Index
		) {
			const distToEnemy = ally.Distance2D(enemy)
			const distToGrim = hero.Distance2D(ally)
			if (distToEnemy <= 400 && distToEnemy < bestDist && distToGrim <= castRange) {
				bestDist = distToEnemy
				bestAlly = ally
			}
		}
	}

	return bestAlly ?? hero
}

function executeSpellSequence(
	hero: Hero,
	target: Hero,
	isTargetImmune: boolean,
	blockerIllusion?: Hero
): boolean {
	for (const actionName of comboSequenceGrid.values) {
		if (!comboSequenceGrid.IsEnabled(actionName)) {
			continue
		}

		if (
			actionName === "grimstroke_soul_chain" ||
			actionName === "grimstroke_soulbind"
		) {
			if (isTargetImmune) {
				continue
			}
			const soulbind = hero.GetAbilityByName("grimstroke_soul_chain")
			if (
				soulbind &&
				soulbind.IsValid &&
				soulbind.Level > 0 &&
				soulbind.Cooldown <= 0.1 &&
				hero.Mana >= soulbind.ManaCost &&
				!isSoulbound(target)
			) {
				const castRange =
					(soulbind.CastRange > 0 ? soulbind.CastRange : 800) + 150
				if (hero.Distance2D(target) <= castRange) {
					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
						issuers: [hero],
						target: target.Index,
						ability: soulbind.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(
						GameState.InputLag * 1000 + soulbind.CastPoint * 1000 + 150
					)
					return true
				}
			}
		} else if (actionName === "grimstroke_dark_portrait") {
			if (isTargetImmune) {
				continue
			}
			const portrait = hero.GetAbilityByName("grimstroke_dark_portrait")
			if (
				portrait &&
				portrait.IsValid &&
				portrait.Level > 0 &&
				portrait.Cooldown <= 0.1 &&
				hero.Mana >= portrait.ManaCost &&
				!portrait.IsHidden
			) {
				const castRange =
					(portrait.CastRange > 0 ? portrait.CastRange : 800) + 150
				if (hero.Distance2D(target) <= castRange) {
					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
						issuers: [hero],
						target: target.Index,
						ability: portrait.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(
						GameState.InputLag * 1000 + portrait.CastPoint * 1000 + 150
					)
					return true
				}
			}
		} else if (actionName === "grimstroke_spirit_walk") {
			const inkSwell = hero.GetAbilityByName("grimstroke_spirit_walk")
			if (
				inkSwell &&
				inkSwell.IsValid &&
				inkSwell.Level > 0 &&
				inkSwell.Cooldown <= 0.1 &&
				hero.Mana >= inkSwell.ManaCost
			) {
				const chosenTarget = resolveInkSwellTarget(hero, target, blockerIllusion)
				const castRange =
					(inkSwell.CastRange > 0 ? inkSwell.CastRange : 700) + 150

				if (hero.Distance2D(chosenTarget) <= castRange) {
					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
						issuers: [hero],
						target: chosenTarget.Index,
						ability: inkSwell.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(
						GameState.InputLag * 1000 + inkSwell.CastPoint * 1000 + 120
					)
					return true
				}
			}
		} else if (actionName === "grimstroke_ink_creature") {
			if (isTargetImmune) {
				continue
			}
			const embrace = hero.GetAbilityByName("grimstroke_ink_creature")
			if (
				embrace &&
				embrace.IsValid &&
				embrace.Level > 0 &&
				embrace.Cooldown <= 0.1 &&
				hero.Mana >= embrace.ManaCost
			) {
				const castRange = (embrace.CastRange > 0 ? embrace.CastRange : 900) + 150
				if (hero.Distance2D(target) <= castRange) {
					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
						issuers: [hero],
						target: target.Index,
						ability: embrace.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(
						GameState.InputLag * 1000 + embrace.CastPoint * 1000 + 120
					)
					return true
				}
			}
		} else if (actionName === "grimstroke_dark_artistry") {
			const stroke = hero.GetAbilityByName("grimstroke_dark_artistry")
			if (
				stroke &&
				stroke.IsValid &&
				stroke.Level > 0 &&
				stroke.Cooldown <= 0.1 &&
				hero.Mana >= stroke.ManaCost
			) {
				const castRange = (stroke.CastRange > 0 ? stroke.CastRange : 1400) + 150
				if (hero.Distance2D(target) <= castRange) {
					ensureStrokeAltCastState(hero, stroke, target)
					const predictedPos = predictStrokePosition(hero, target, stroke)
					currentPredictedStrokePos = predictedPos.Clone()

					claimOrder()
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
						issuers: [hero],
						position: predictedPos,
						ability: stroke.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(
						GameState.InputLag * 1000 + stroke.CastPoint * 1000 + 120
					)
					return true
				}
			}
		}
	}

	return false
}

function executeItems(hero: Hero, target: Hero, isTargetImmune: boolean): boolean {
	const dist = hero.Distance2D(target)

	if (
		itemsSelector.IsEnabled("item_blink") &&
		blinkMode.SelectedID !== 2 &&
		dist > 500
	) {
		const blink =
			getItem(hero, "item_blink") ??
			getItem(hero, "item_arcane_blink") ??
			getItem(hero, "item_swift_blink") ??
			getItem(hero, "item_overwhelming_blink")

		if (blink && blink.Cooldown <= 0.1) {
			const blinkRange = blink.CastRange > 0 ? blink.CastRange : 1200
			let blinkPos = target.Position.Clone()

			if (blinkMode.SelectedID === 1 && dist > blinkRange) {
				const dir = target.Position.Subtract(hero.Position).Normalize()
				blinkPos = hero.Position.Add(dir.MultiplyScalar(blinkRange))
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

	if (
		itemsSelector.IsEnabled("item_black_king_bar") &&
		!hero.IsMuted &&
		!hero.IsDebuffImmune
	) {
		const bkb = getItem(hero, "item_black_king_bar")
		if (bkb && bkb.Cooldown <= 0.1 && dist <= 750) {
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

	if (itemsSelector.IsEnabled("item_sheepstick") && !hero.IsMuted && !isTargetImmune) {
		const hex = getItem(hero, "item_sheepstick")
		if (
			hex &&
			hex.Cooldown <= 0.1 &&
			hero.Mana >= hex.ManaCost &&
			dist <= (hex.CastRange || 800) + 100
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
				ability: hex.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (
		(itemsSelector.IsEnabled("item_bloodthorn") ||
			itemsSelector.IsEnabled("item_orchid")) &&
		!hero.IsMuted &&
		!isTargetImmune
	) {
		const silence = getItem(hero, "item_bloodthorn") ?? getItem(hero, "item_orchid")
		if (
			silence &&
			silence.Cooldown <= 0.1 &&
			hero.Mana >= silence.ManaCost &&
			dist <= (silence.CastRange || 800) + 100
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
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
		itemsSelector.IsEnabled("item_ethereal_blade") &&
		!hero.IsMuted &&
		!isTargetImmune
	) {
		const eblade = getItem(hero, "item_ethereal_blade")
		if (
			eblade &&
			eblade.Cooldown <= 0.1 &&
			hero.Mana >= eblade.ManaCost &&
			dist <= (eblade.CastRange || 800) + 100 &&
			!target.HasBuffByName("modifier_item_ethereal_blade_ethereal")
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
				ability: eblade.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_dagon") && !hero.IsMuted && !isTargetImmune) {
		const dagon = getItem(hero, "item_dagon")
		if (
			dagon &&
			dagon.Cooldown <= 0.1 &&
			hero.Mana >= dagon.ManaCost &&
			dist <= (dagon.CastRange || 700) + 100
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
				ability: dagon.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_nullifier") && !hero.IsMuted && !isTargetImmune) {
		const nullifier = getItem(hero, "item_nullifier")
		if (
			nullifier &&
			nullifier.Cooldown <= 0.1 &&
			hero.Mana >= nullifier.ManaCost &&
			dist <= (nullifier.CastRange || 800) + 100
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
				ability: nullifier.Index,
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
		!hero.IsMuted &&
		!isTargetImmune
	) {
		const atos = getItem(hero, "item_rod_of_atos")
		if (
			atos &&
			atos.Cooldown <= 0.1 &&
			hero.Mana >= atos.ManaCost &&
			dist <= (atos.CastRange || 1100) + 100
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
				ability: atos.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}

		const gleipnir = getItem(hero, "item_gungir")
		if (
			gleipnir &&
			gleipnir.Cooldown <= 0.1 &&
			hero.Mana >= gleipnir.ManaCost &&
			dist <= (gleipnir.CastRange || 1100) + 100
		) {
			const castPos = target.IsMoving ? target.InFront(50) : target.Position.Clone()
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
				issuers: [hero],
				position: castPos,
				ability: gleipnir.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (
		itemsSelector.IsEnabled("item_heavens_halberd") &&
		!hero.IsMuted &&
		!isTargetImmune
	) {
		const halberd = getItem(hero, "item_heavens_halberd")
		if (
			halberd &&
			halberd.Cooldown <= 0.1 &&
			hero.Mana >= halberd.ManaCost &&
			dist <= (halberd.CastRange || 650) + 100
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
				ability: halberd.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (
		itemsSelector.IsEnabled("item_abyssal_blade") &&
		!hero.IsMuted &&
		!isTargetImmune
	) {
		const abyssal = getItem(hero, "item_abyssal_blade")
		if (
			abyssal &&
			abyssal.Cooldown <= 0.1 &&
			hero.Mana >= abyssal.ManaCost &&
			dist <= (abyssal.CastRange || 600) + 100
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
				ability: abyssal.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_shivas_guard") && !hero.IsMuted && dist <= 900) {
		const shiva = getItem(hero, "item_shivas_guard")
		if (shiva && shiva.Cooldown <= 0.1 && hero.Mana >= shiva.ManaCost) {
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
		itemsSelector.IsEnabled("item_veil_of_discord") &&
		!hero.IsMuted &&
		!isTargetImmune
	) {
		const veil = getItem(hero, "item_veil_of_discord")
		if (veil && veil.Cooldown <= 0.1 && hero.Mana >= veil.ManaCost && dist <= 900) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
				issuers: [hero],
				position: target.Position,
				ability: veil.Index,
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
		!hero.IsMuted &&
		!isTargetImmune &&
		dist <= 950
	) {
		const vessel =
			getItem(hero, "item_spirit_vessel") ?? getItem(hero, "item_urn_of_shadows")
		if (
			vessel &&
			vessel.Cooldown <= 0.1 &&
			vessel.CurrentCharges > 0 &&
			hero.Mana >= vessel.ManaCost &&
			!target.HasBuffByName("modifier_item_spirit_vessel_damage") &&
			!target.HasBuffByName("modifier_item_urn_damage")
		) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
				ability: vessel.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (
		(itemsSelector.IsEnabled("item_diffusal_blade") ||
			itemsSelector.IsEnabled("item_disperser")) &&
		!hero.IsMuted &&
		!isTargetImmune &&
		dist <= 650
	) {
		const diffusal =
			getItem(hero, "item_disperser") ?? getItem(hero, "item_diffusal_blade")
		if (diffusal && diffusal.Cooldown <= 0.1 && hero.Mana >= diffusal.ManaCost) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
				ability: diffusal.Index,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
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

EventsSDK.on("Draw", () => {
	if (
		!State.value ||
		!comboEnabled.value ||
		!GameState.CanDrawOverlays ||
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
	hasDrawnCanvas = true

	if (drawInkSwellRadius.value) {
		const inkUnits: Unit[] = []
		if (hero.HasBuffByName("modifier_grimstroke_spirit_walk_buff")) {
			inkUnits.push(hero)
		}
		for (const allyHero of EntityManager.GetEntitiesByClass(Hero)) {
			if (
				allyHero.IsValid &&
				allyHero.IsAlive &&
				!allyHero.IsEnemy(hero) &&
				allyHero.HasBuffByName("modifier_grimstroke_spirit_walk_buff") &&
				!inkUnits.includes(allyHero)
			) {
				inkUnits.push(allyHero)
			}
		}
		for (const bearer of inkUnits) {
			drawWorldCircle(canvas, bearer.Position, 375, inkSwellColor, 2)
		}
	}

	if (drawStrokePrediction.value && currentPredictedStrokePos && lockedTarget) {
		drawWorldLine(canvas, hero.Position, currentPredictedStrokePos, aquaLineColor, 2)
		drawWorldCircle(canvas, currentPredictedStrokePos, 32, Color.Aqua, 2)
		drawWorldLine(
			canvas,
			lockedTarget.Position,
			currentPredictedStrokePos,
			yellowLineColor,
			1
		)
	}

	if (drawBlockMarker.value && currentBlockTargetPos && currentBlockerIllusion) {
		drawWorldCircle(canvas, currentBlockTargetPos, 26, Color.Orange, 2)
		drawWorldLine(
			canvas,
			currentBlockerIllusion.Position,
			currentBlockTargetPos,
			orangeLineColor,
			1
		)
	}

	if (drawIllusionRoles.value) {
		if (
			currentAttackerIllusion &&
			currentAttackerIllusion.IsValid &&
			currentAttackerIllusion.IsAlive
		) {
			labelWorldPos.x = currentAttackerIllusion.Position.x
			labelWorldPos.y = currentAttackerIllusion.Position.y
			labelWorldPos.z = currentAttackerIllusion.Position.z + 80
			const screenPos = RendererSDK.WorldToScreen(labelWorldPos)
			if (screenPos) {
				canvas.Text("DPS Attacker", screenPos, {
					color: Color.Red,
					size: 14,
					outline: true
				})
			}
		}
		if (
			currentBlockerIllusion &&
			currentBlockerIllusion.IsValid &&
			currentBlockerIllusion.IsAlive
		) {
			labelWorldPos.x = currentBlockerIllusion.Position.x
			labelWorldPos.y = currentBlockerIllusion.Position.y
			labelWorldPos.z = currentBlockerIllusion.Position.z + 80
			const screenPos = RendererSDK.WorldToScreen(labelWorldPos)
			if (screenPos) {
				const label = wasTargetStationary ? "Blocker (Hit)" : "Body Blocker"
				canvas.Text(label, screenPos, {
					color: Color.Yellow,
					size: 14,
					outline: true
				})
			}
		}
	}
})

EventsSDK.on("PostDataUpdate", (delta: number) => {
	if (!State.value || delta === 0 || !hasLocalHero() || ExecuteOrder.DisableHumanizer) {
		return
	}

	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
		harassSleeper.ResetTimer()
		illusionAttackSleeper.ResetTimer()
		illusionBlockSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		clearTargetTracking()
		return
	}

	handleStrokeHarassKey(hero)

	if (!comboKey.isPressed) {
		clearTargetTracking()
		return
	}

	if (hero.IsStunned || hero.IsSilenced || hero.IsHexed) {
		return
	}

	let bestTarget: Nullable<Hero> = lockedTarget
	if (bestTarget && (!bestTarget.IsValid || !bestTarget.IsAlive)) {
		lockedTarget = undefined
		bestTarget = undefined
	}

	if (
		bestTarget &&
		!bestTarget.IsVisible &&
		GameState.RawGameTime - lastSeenTargetTime > 1.5
	) {
		lockedTarget = undefined
		bestTarget = undefined
	}

	if (!bestTarget || !bestTarget.IsVisible) {
		const mousePos = InputManager.CursorOnWorld
		let minDist = Infinity
		let nearbyVisibleEnemy: Nullable<Hero>
		for (const enemy of EntityManager.GetEntitiesByClass(Hero)) {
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
					nearbyVisibleEnemy = enemy
				}
			}
		}

		if (nearbyVisibleEnemy) {
			bestTarget = nearbyVisibleEnemy
			if (lockTargetEnabled.value) {
				lockedTarget = bestTarget
			}
		}
	}

	if (!bestTarget) {
		pSDK.DestroyByKey("grim_target_ring")
		currentPredictedStrokePos = undefined
		return
	}

	if (bestTarget.IsVisible) {
		pSDK.DrawCircle("grim_target_ring", bestTarget, 140, {
			Color: targetRingColor,
			Attachment: ParticleAttachment.PATTACH_ABSORIGIN_FOLLOW
		})
	} else {
		pSDK.DestroyByKey("grim_target_ring")
	}

	const now = GameState.RawGameTime
	if (bestTarget.IsVisible) {
		lastSeenTargetPos = bestTarget.Position.Clone()
		lastSeenTargetDir = bestTarget.Forward.Clone().SetZ(0).Normalize()
		lastSeenTargetSpeed = bestTarget.MoveSpeed > 50 ? bestTarget.MoveSpeed : 300
		lastSeenTargetTime = now
	}

	const isTargetImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune

	let blockerIllusion: Nullable<Hero>
	if (autoControlIllusions.value) {
		const illusionRoles = manageDarkPortraitIllusions(hero, bestTarget)
		currentAttackerIllusion = illusionRoles.attacker
		currentBlockerIllusion = illusionRoles.blocker
		blockerIllusion = illusionRoles.blocker
	} else {
		currentAttackerIllusion = undefined
		currentBlockerIllusion = undefined
	}

	const isInkSwellOnMe = hero.HasBuffByName("modifier_grimstroke_spirit_walk_buff")
	const distToTarget = hero.Distance2D(bestTarget)
	const sweetMin = inkSwellSweetSpotMin.value
	const sweetMax = inkSwellSweetSpotMax.value

	if (isInkSwellOnMe && distToTarget > sweetMax && !sleeper.Sleeping) {
		const approachPos = bestTarget.IsMoving
			? bestTarget.InFront(60)
			: bestTarget.Position.Clone()
		claimOrder()
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION,
			issuers: [hero],
			position: approachPos,
			queue: false,
			showEffects: false,
			isPlayerInput: false
		})
		sleeper.Sleep(GameState.InputLag * 1000 + 60)
	}

	if (sleeper.Sleeping) {
		return
	}

	if (executeItems(hero, bestTarget, isTargetImmune)) {
		return
	}

	if (executeSpellSequence(hero, bestTarget, isTargetImmune, blockerIllusion)) {
		return
	}

	const isInSweetSpot = distToTarget <= sweetMax && distToTarget >= sweetMin
	if (smartOrbWalkEnabled.value && (!isInkSwellOnMe || isInSweetSpot)) {
		executeOrbwalk(hero, bestTarget, sleeper, {
			enabled: smartOrbWalkEnabled.value,
			safeDistancePct: smartOrbWalkDistancePct.value,
			stopToCancel: false
		})
	}
})
