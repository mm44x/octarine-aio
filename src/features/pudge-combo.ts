import { addHeroComboNode, State } from "../menu"
import { drawWorldCircle, drawWorldLine } from "../utils/canvas-helpers"
import { claimOrder, hasOrderBeenIssued } from "../utils/coordination"
import { executeOrbwalk } from "../utils/orbwalker"

const COMBO_SPELLS = [
	"pudge_meat_hook",
	"pudge_rot",
	"pudge_flesh_heap",
	"pudge_dismember"
]

const COMBO_ITEMS = [
	"item_blink",
	"item_blade_mail",
	"item_black_king_bar",
	"item_rod_of_atos",
	"item_gungir",
	"item_urn_of_shadows",
	"item_spirit_vessel",
	"item_ethereal_blade",
	"item_shivas_guard",
	"item_sheepstick",
	"item_orchid",
	"item_bloodthorn",
	"item_nullifier",
	"item_dagon"
]

const DISABLE_MODIFIERS = [
	"stun",
	"root",
	"bashed",
	"shackles",
	"fiends_grip",
	"black_hole",
	"hex",
	"sheepstick",
	"cyclone",
	"eul",
	"atos",
	"gleipnir",
	"frostbite",
	"entangle",
	"hold",
	"sleep"
]

interface HookEvalState {
	canCast: boolean
	predictedPos: Vector3
	hitTime: number
	confidencePct: number
	blocked: boolean
	blockerLabel: string
	hasBlockerPos: boolean
	blockerPos: Vector3
}

const heroNode = addHeroComboNode("Pudge Combo", "npc_dota_hero_pudge", 0)
heroNode.IconTint = false
heroNode.IconAspectRatio = 1

const comboEnabled = heroNode.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Pudge combo script",
	-1
)
const comboKey = heroNode.AddKeybind("Combo Key", "D", "Hold to execute full Pudge combo")
const comboRadius = heroNode.AddSlider("Target Search Radius", 1200, 400, 1600, 0)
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
for (const spell of COMBO_SPELLS) {
	if (!comboSequenceGrid.values.includes(spell)) {
		comboSequenceGrid.AddImage(spell, true)
	}
}

const enemyHookNode = heroNode.AddNode("Auto Hook Enemy")
const standaloneHookKey = enemyHookNode.AddKeybind(
	"Instant Smart Hook Key",
	"G",
	"One-tap key to calculate lead prediction and hook the nearest enemy without full combo"
)
const hookPredictMovement = enemyHookNode.AddToggle(
	"Movement Lead Prediction",
	true,
	"Predict moving enemy position based on distance, hook speed (1600), and latency"
)
const checkObstacles = enemyHookNode.AddToggle(
	"Check Obstacles (Creep/Hero)",
	true,
	"Avoid hooking if intervening creeps or heroes block the trajectory line"
)
const autoHookStunned = enemyHookNode.AddToggle(
	"Auto Hook Stunned / Rooted",
	true,
	"Auto hook stunned, rooted, or hexed enemies if the hook will arrive before the disable expires"
)
const autoHookChanneling = enemyHookNode.AddToggle(
	"Auto Hook Channeling",
	true,
	"Auto hook enemies channeling continuous abilities or Teleport if path is clear"
)
const autoCancelHook = enemyHookNode.AddToggle(
	"Auto Cancel Hook (S-Stop)",
	true,
	"Automatically cancel (Stop) Hook during cast windup (0.3s) if target turns, stops, or an obstacle blocks the path"
)
const cancelTolerance = enemyHookNode.AddSlider(
	"Cancel Position Tolerance",
	120,
	50,
	220,
	5,
	"Max deviation in units before canceling Hook windup (Hook radius is 100, Hull is 24)"
)
const allowMeleeHook = enemyHookNode.AddToggle(
	"Point-Blank Hook (Melee Range / After Dismember)",
	true,
	"Allow casting Meat Hook at close/melee range (< 250) to finish off enemies, especially right after Dismember"
)
const autoHookDrawTarget = enemyHookNode.AddToggle(
	"Draw Hook Predicted Indicator",
	true,
	"Draw predicted position circle and trajectory line when targeting"
)
const maxComboHookDistance = enemyHookNode.AddSlider(
	"Max Combo Hook Distance",
	950,
	500,
	1300,
	25,
	"Maximum distance to cast Hook on moving targets in Combo. If disabled (Stunned/Rooted), full range is allowed."
)
const jukeCorrection = enemyHookNode.AddToggle(
	"Juke / Zig-Zag Detection",
	true,
	"Detect erratic direction shifts and dynamically correct lead distance against juking enemies"
)
const minHitConfidence = enemyHookNode.AddSlider(
	"Min Hit Confidence %",
	60,
	20,
	95,
	5,
	"Minimum calculated probability before Meat Hook is cast (100% for disabled, 95% for cast windup)"
)
const terrainClamping = enemyHookNode.AddToggle(
	"Terrain Clamping (GridNav)",
	true,
	"Clamp predicted positions to traversable terrain, preventing hooks into impassable cliffs or trees"
)
const castWindupSniping = enemyHookNode.AddToggle(
	"Cast & Attack Windup Sniping",
	true,
	"Lock onto stationary enemy position when they are winding up an attack or casting an ability"
)
const preTurnFacing = enemyHookNode.AddToggle(
	"Pre-Turn Facing Towards Target",
	true,
	"Turn Pudge towards predicted hook angle while holding combo or smart hook key to eliminate turn delay"
)

const allyHookNode = heroNode.AddNode("Auto Hook Ally (Save)")
const hookAllyKey = allyHookNode.AddKeybind(
	"Hook Ally Hotkey",
	"None",
	"One-tap key to calculate lead prediction and hook the nearest ally towards Pudge"
)
const autoHookStunnedAllies = allyHookNode.AddToggle(
	"Auto Hook Stunned / Rooted Allies",
	true,
	"Auto hook disabled or stunned teammates to pull them to safety if path is clear"
)
const allyCheckObstacles = allyHookNode.AddToggle(
	"Check Obstacles for Ally Hook",
	true,
	"Avoid hooking ally if intervening creeps or heroes block the trajectory line"
)

const rotNode = heroNode.AddNode("Rot Management")
const autoRotNearEnemy = rotNode.AddToggle(
	"Auto Rot (Burn & Turn Off)",
	true,
	"Auto toggle ON when in Rot radius, auto toggle OFF when enemy leaves or dies"
)
const rotMinHpPct = rotNode.AddSlider(
	"Rot Min HP %",
	10,
	1,
	50,
	0,
	"Turn OFF Rot if Pudge HP falls below this threshold to prevent accidental self-damage"
)

const dismemberNode = heroNode.AddNode("Dismember (Ultimate)")
const protectDismemberChannel = dismemberNode.AddToggle(
	"Strict Channel Protection",
	true,
	"Prevent any orders or movement while Pudge is actively channeling Dismember"
)
const blockInputsDuringDismember = dismemberNode.AddToggle(
	"Block Inputs During Dismember",
	true,
	"Block all move, attack, item, and spell commands during Dismember channel except S (Stop)"
)

const itemsNode = heroNode.AddNode("Items Integration")
const itemsSelector = itemsNode.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, true])),
	"Enable or disable items for Pudge combo"
)
const blinkMode = itemsNode.AddDropdown(
	"Blink Dagger Usage",
	["Blink Directly to Target", "Blink Max Range Towards Target", "Disabled"],
	0,
	"How Blink Dagger initiates on the target"
)

const smartOrbWalkEnabled = heroNode.AddToggle(
	"Enable Smart Orb Walk",
	true,
	"Follow moving targets by cancelling attack backswing during cooldowns"
)
const smartOrbWalkStopCancel = heroNode.AddToggle(
	"Stop-to-Cancel Backswing",
	false,
	"Use STOP before moving during backswing cancel for crisper animation break"
)

const pudgeOwner = new OrderOwner("mm44x-aio:pudge")
const sleeper = new TickSleeper()
const autoHookSleeper = new TickSleeper()
const rotSleeper = new TickSleeper()
const preTurnSleeper = new TickSleeper()
const pSDK = new ParticlesSDK()
const canvas = new MenuSDK.Canvas("mm44x-aio:pudge-combo", MenuSDK.EPanelLayer.Screen)

const hookPredOut = new PredictionOutput()
const cancelCheckOut = new PredictionOutput()
const placedHookOut = new PredictionOutput()
const atosPredOut = new PredictionOutput()
let ignoreCollisionsInput: Nullable<PredictionInput>

const hookEval: HookEvalState = {
	canCast: false,
	predictedPos: new Vector3(),
	hitTime: 0,
	confidencePct: 0,
	blocked: false,
	blockerLabel: "",
	hasBlockerPos: false,
	blockerPos: new Vector3()
}

let lockedTarget: Nullable<Hero>
let ringTargetIndex = -1
let pendingAtosTarget: Nullable<Hero>
let pendingAtosLandTime = 0
let hookInFlightUntil = 0

let activeHookOrder: Nullable<ExecuteOrder>
let castingHookTarget: Nullable<Hero>
let castingHookCheckObstacles = true
let castingHookIssuedAt = 0

const drawPredictedPos = new Vector3()
const drawBlockerPos = new Vector3()
const drawTextPos = new Vector2()
const scratchAimPos = new Vector3()
const scratchBlinkPos = new Vector3()

const readyColor = new Color(80, 220, 120, 255)
const readyLineColor = new Color(80, 220, 120, 160)
const warnColor = new Color(255, 180, 0, 255)
const warnLineColor = new Color(255, 180, 0, 160)
const blockedColor = new Color(255, 70, 70, 255)
const blockedLineColor = new Color(255, 70, 70, 160)
const targetRingColor = new Color(255, 80, 0, 220)

let hasDrawIndicator = false
let hasDrawBlocker = false
let drawCircleColor = readyColor
let drawLineColor = readyLineColor
let drawStatusText = ""
let hasDrawnCanvas = false

function hasLocalHero(): boolean {
	const hero = LocalPlayer?.Hero
	return Boolean(hero && hero.IsValid && hero.Name === "npc_dota_hero_pudge")
}

function clearCanvasIfDrawn(): void {
	if (hasDrawnCanvas) {
		hasDrawnCanvas = false
		canvas.Clear()
	}
}

function clearDrawIndicator(): void {
	hasDrawIndicator = false
	hasDrawBlocker = false
	drawStatusText = ""
}

function destroyTargetRing(): void {
	if (ringTargetIndex !== -1) {
		ringTargetIndex = -1
		pSDK.DestroyByKey("pudge_target_ring")
	}
}

function clearHookCastTracking(): void {
	activeHookOrder = undefined
	castingHookTarget = undefined
	castingHookIssuedAt = 0
	placedHookOut.Reset()
}

function clearTargetState(): void {
	lockedTarget = undefined
	pendingAtosTarget = undefined
	pendingAtosLandTime = 0
	clearDrawIndicator()
	destroyTargetRing()
	OrderPolicy.Release(pudgeOwner)
}

function resetState(): void {
	sleeper.ResetTimer()
	autoHookSleeper.ResetTimer()
	rotSleeper.ResetTimer()
	preTurnSleeper.ResetTimer()
	hookInFlightUntil = 0
	clearHookCastTracking()
	clearTargetState()
	hasDrawnCanvas = false
	pSDK.DestroyAll()
	canvas.Clear()
}

function getItem(hero: Hero, baseName: string): Nullable<Item> {
	const items = hero.Items
	for (let i = 0, end = items.length; i < end; i++) {
		const item = items[i]
		if (item && item.IsValid && item.Name.startsWith(baseName)) {
			return item
		}
	}
	return undefined
}

function isOrderPending(order: Nullable<ExecuteOrder>): boolean {
	if (order === undefined) {
		return false
	}
	return (
		order.Stage === EOrderStage.Queued ||
		(order.Stage === EOrderStage.Sent && GameState.RawGameTime < order.DueBy)
	)
}

function canIssueOrder(hero: Hero): boolean {
	return (
		!hasOrderBeenIssued() &&
		OrderPolicy.YieldOf(hero, pudgeOwner) === EOrderYield.None
	)
}

function getStunOrRootRemaining(target: Hero): number {
	if (!target.IsStunned && !target.IsRooted && !target.IsHexed) {
		return 0
	}

	let maxRemaining = 0
	const buffs = target.Buffs
	for (let i = 0, end = buffs.length; i < end; i++) {
		const buff = buffs[i]
		if (!buff.IsValid || buff.RemainingTime <= 0) {
			continue
		}
		const name = buff.Name.toLowerCase()
		if (
			DISABLE_MODIFIERS.some(tag => name.includes(tag)) &&
			buff.RemainingTime > maxRemaining
		) {
			maxRemaining = buff.RemainingTime
		}
	}

	if (maxRemaining === 0) {
		for (let i = 0, end = buffs.length; i < end; i++) {
			const buff = buffs[i]
			if (buff.IsValid && buff.RemainingTime > maxRemaining) {
				maxRemaining = buff.RemainingTime
			}
		}
	}

	return maxRemaining
}

function formatBlockerName(hero: Hero, blocker: IPredictionTarget): string {
	if (blocker === hero) {
		return "Rune"
	}
	if (blocker instanceof Entity) {
		return blocker.Name.replace("npc_dota_creep_", "")
			.replace("npc_dota_hero_", "")
			.replace("npc_dota_", "")
	}
	return "Obstacle"
}

function runHookPrediction(
	hero: Hero,
	hook: Ability,
	target: Hero,
	checkObs: boolean,
	out: PredictionOutput,
	delaySeconds = 0
): void {
	const options: IPredictOptions = {
		ApproachSearchRange: hero.HullRadius,
		MinHitChance: EHitChance.Low,
		Now: true,
		Delay: delaySeconds > 0 ? delaySeconds : undefined
	}

	if (!hookPredictMovement.value) {
		hook.PredictAt(target, target.Position, options, out)
	} else if (!jukeCorrection.value) {
		const castDelay = hook.GetCastDelay(target.Position) + delaySeconds
		const estTravel = hook.GetTravelTime(hero.Position, target.Position)
		const straightPos = target.GetPredictionPosition(
			castDelay + estTravel,
			terrainClamping.value
		)
		hook.PredictAt(target, straightPos, options, out)
	} else {
		hook.Predict(target, options, out)
	}

	if (!checkObs && out.Collisions.length > 0) {
		const usedDirectAim = !hookPredictMovement.value || !jukeCorrection.value
		if (usedDirectAim) {
			scratchAimPos.CopyFrom(out.CastPosition)
		}
		ignoreCollisionsInput = PredictionInput.FromAbility(
			hook,
			hero,
			target,
			[],
			[],
			options,
			ignoreCollisionsInput
		)
		ignoreCollisionsInput.CollisionFlags = CollisionFlag.None
		ignoreCollisionsInput.CollisionTeam = CollisionTeam.None
		if (usedDirectAim) {
			hook.Prediction.Core.PredictAt(
				ignoreCollisionsInput,
				out,
				target,
				scratchAimPos
			)
		} else {
			hook.Prediction.Core.Predict(ignoreCollisionsInput, out)
		}
		hook.ModifyOutput(out)
	}
}

function evaluateHook(
	hero: Hero,
	hook: Ability,
	target: Hero,
	checkObs: boolean,
	delaySeconds = 0
): HookEvalState {
	hookEval.canCast = false
	hookEval.confidencePct = 0
	hookEval.blocked = false
	hookEval.blockerLabel = ""
	hookEval.hasBlockerPos = false
	hookEval.hitTime = GameState.RawGameTime

	if (
		!target.IsValid ||
		!target.IsAlive ||
		!target.IsVisible ||
		target.IsInvulnerable
	) {
		hookEval.predictedPos.CopyFrom(target.Position)
		return hookEval
	}

	runHookPrediction(hero, hook, target, checkObs, hookPredOut, delaySeconds)

	const castPos = hookPredOut.CastPosition
	if (castPos.IsZero()) {
		hookEval.predictedPos.CopyFrom(target.Position)
	} else {
		hookEval.predictedPos.CopyFrom(castPos)
	}

	hookEval.hitTime = hookPredOut.HitTime
	hookEval.confidencePct = Math.max(
		0,
		Math.min(100, Math.round(hookPredOut.HitProbability * 100))
	)

	if (checkObs && hookPredOut.Collisions.length > 0) {
		hookEval.blocked = true
		const firstBlocker = hookPredOut.Collisions[0]
		hookEval.blockerLabel = formatBlockerName(hero, firstBlocker)
		if (
			firstBlocker !== hero &&
			firstBlocker instanceof Entity &&
			firstBlocker.IsValid
		) {
			hookEval.hasBlockerPos = true
			hookEval.blockerPos.CopyFrom(firstBlocker.Position)
		}
		return hookEval
	}

	if (hookPredOut.HitChance <= EHitChance.Impossible) {
		return hookEval
	}

	const isAlly = !target.IsEnemy(hero)
	const dist = hero.Distance2D(target)
	const isImmobile =
		target.IsStunned || target.IsRooted || target.IsHexed || target.IsChanneling
	const isWindupSnipe =
		castWindupSniping.value &&
		(target.IsInAbilityPhase ||
			(target.IsInAnimation && target.LastAnimationIsAttack))

	if (isAlly || isImmobile || dist <= 300) {
		hookEval.canCast = true
	} else if (isWindupSnipe) {
		hookEval.canCast = hookEval.confidencePct >= Math.min(minHitConfidence.value, 50)
	} else {
		hookEval.canCast = hookEval.confidencePct >= minHitConfidence.value
	}

	return hookEval
}

function updateDrawPreviewFromEval(target: Hero, evalRes: HookEvalState): void {
	if (!autoHookDrawTarget.value) {
		clearDrawIndicator()
		return
	}

	drawPredictedPos.CopyFrom(evalRes.predictedPos)
	hasDrawIndicator = true
	hasDrawBlocker = false

	if (evalRes.blocked) {
		drawCircleColor = blockedColor
		drawLineColor = blockedLineColor
		drawStatusText =
			evalRes.blockerLabel.length > 0
				? `BLOCKED (${evalRes.blockerLabel})`
				: "BLOCKED"
		if (evalRes.hasBlockerPos) {
			drawBlockerPos.CopyFrom(evalRes.blockerPos)
			hasDrawBlocker = true
		}
		return
	}

	const isImmuneCheck = target.IsInvulnerable
	if (evalRes.canCast && !isImmuneCheck) {
		drawCircleColor = readyColor
		drawLineColor = readyLineColor
		drawStatusText = `HOOK READY (${evalRes.confidencePct}%)`
	} else {
		drawCircleColor = warnColor
		drawLineColor = warnLineColor
		drawStatusText = `LOW CHANCE (${evalRes.confidencePct}%)`
	}
}

function issueHookOrder(
	hero: Hero,
	hook: Ability,
	target: Hero,
	aimPos: Vector3,
	checkObs: boolean
): boolean {
	if (!canIssueOrder(hero)) {
		return false
	}

	placedHookOut.CopyFrom(hookPredOut)
	castingHookTarget = target
	castingHookCheckObstacles = checkObs
	castingHookIssuedAt = GameState.RawGameTime

	claimOrder()
	activeHookOrder = ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		issuers: [hero],
		position: aimPos.Clone(),
		ability: hook.Index,
		aimAt: target,
		owner: pudgeOwner,
		now: true,
		replaces: true,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})

	return activeHookOrder.Stage !== EOrderStage.Dropped
}

function handlePreTurn(hero: Hero, targetPos: Vector3): void {
	if (
		!preTurnFacing.value ||
		preTurnSleeper.Sleeping ||
		hero.IsChanneling ||
		hero.IsInAbilityPhase ||
		hero.IsRooted ||
		hero.IsStunned ||
		hero.IsHexed ||
		ExecuteOrder.CastOnItsWay(hero) ||
		!canIssueOrder(hero)
	) {
		return
	}

	const turnTime = hero.GetTurnTime(targetPos)
	if (turnTime <= 0.06) {
		return
	}

	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_DIRECTION,
		issuers: [hero],
		position: targetPos.Clone(),
		owner: pudgeOwner,
		keepsCast: true,
		replaces: true,
		queue: false,
		showEffects: false,
		isPlayerInput: false
	})
	preTurnSleeper.Sleep(100)
}

function cancelHookCast(hero: Hero): void {
	if (activeHookOrder !== undefined && activeHookOrder.Stage === EOrderStage.Queued) {
		activeHookOrder.Cancel()
	} else {
		claimOrder()
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_STOP,
			issuers: [hero],
			owner: pudgeOwner,
			now: true,
			replaces: true,
			queue: false,
			showEffects: true,
			isPlayerInput: false
		})
	}
	clearHookCastTracking()
	hookInFlightUntil = 0
	sleeper.Sleep(60)
	autoHookSleeper.Sleep(60)
}

function stillCatchesIgnoringObstacles(
	hero: Hero,
	hook: Ability,
	target: Hero,
	hitAt: number
): boolean {
	const delayLeft = Math.max(0, hitAt - GameState.RawGameTime)
	if (!hook.CanHitAt(target, hitAt)) {
		return false
	}

	const options: IPredictOptions = {
		ApproachSearchRange: hero.HullRadius,
		MinHitChance: EHitChance.Low,
		Now: true
	}
	ignoreCollisionsInput = PredictionInput.FromAbility(
		hook,
		hero,
		target,
		[],
		[],
		options,
		ignoreCollisionsInput
	)
	ignoreCollisionsInput.CollisionFlags = CollisionFlag.None
	ignoreCollisionsInput.CollisionTeam = CollisionTeam.None
	target.PredictPosition(delayLeft, {}, hook.Prediction.Estimate)
	return hook.Prediction.Core.Covers(
		placedHookOut,
		hook.Prediction.Estimate.Position,
		target.HullRadius
	)
}

function handleAutoCancelHook(hero: Hero, hook: Ability): boolean {
	const hookSpeed = hook.Speed > 0 ? hook.Speed : 1600
	const castPoint = hook.CastPoint > 0 ? hook.CastPoint : 0.3
	const now = GameState.RawGameTime

	// Hook actually launched once cooldown enters effect
	if (!hook.IsInAbilityPhase && hook.Cooldown > 0.2) {
		if (castingHookTarget !== undefined) {
			const hitDist = hero.Distance2D(placedHookOut.HitPosition)
			hookInFlightUntil = Math.max(
				hookInFlightUntil,
				now + hitDist / hookSpeed + 0.15
			)
			clearHookCastTracking()
		}
		return false
	}

	if (
		activeHookOrder !== undefined &&
		(activeHookOrder.Stage === EOrderStage.Dropped ||
			activeHookOrder.Stage === EOrderStage.Lost)
	) {
		clearHookCastTracking()
		return false
	}

	const orderWaiting = isOrderPending(activeHookOrder)
	const inPhase = hook.IsInAbilityPhase

	if (!orderWaiting && !inPhase) {
		if (
			castingHookTarget !== undefined &&
			now - castingHookIssuedAt > castPoint + GameState.InputLag + 0.35
		) {
			clearHookCastTracking()
		}
		return false
	}

	if (!autoCancelHook.value || castingHookTarget === undefined) {
		return inPhase
	}

	const target = castingHookTarget
	if (
		!target.IsValid ||
		!target.IsAlive ||
		!target.IsVisible ||
		target.IsInvulnerable
	) {
		cancelHookCast(hero)
		return true
	}

	const castEnd = inPhase
		? (hook.IsInAbilityPhaseChangeTime > 0
				? hook.IsInAbilityPhaseChangeTime
				: castingHookIssuedAt) + castPoint
		: placedHookOut.HitTime -
			hook.GetTravelTime(hero.Position, placedHookOut.HitPosition)
	const exactHitAt =
		castEnd + hook.GetTravelTime(hero.Position, placedHookOut.HitPosition)

	if (!hook.CanHitAt(target, exactHitAt)) {
		cancelHookCast(hero)
		return true
	}

	const options: IPredictOptions = {
		ApproachSearchRange: hero.HullRadius,
		MinHitChance: EHitChance.Low,
		Now: true
	}
	const stillCatches = hook.StillCatches(
		target,
		placedHookOut,
		exactHitAt,
		options,
		cancelCheckOut
	)

	if (stillCatches) {
		return inPhase
	}

	const blocked = castingHookCheckObstacles && cancelCheckOut.Collisions.length > 0
	if (blocked) {
		cancelHookCast(hero)
		return true
	}

	if (!castingHookCheckObstacles && cancelCheckOut.Collisions.length > 0) {
		if (stillCatchesIgnoringObstacles(hero, hook, target, exactHitAt)) {
			return inPhase
		}
	}

	const isDisabled = target.IsStunned || target.IsRooted || target.IsHexed
	if (isDisabled) {
		return inPhase
	}

	const hitDrift = cancelCheckOut.HitPosition.Distance2D(placedHookOut.HitPosition)
	if (cancelTolerance.value <= 125 || hitDrift >= cancelTolerance.value) {
		cancelHookCast(hero)
		return true
	}

	return inPhase
}

function handleAutoRot(hero: Hero): void {
	if (!autoRotNearEnemy.value || rotSleeper.Sleeping) {
		return
	}

	const rot = hero.GetAbilityByName("pudge_rot")
	if (!rot || !rot.IsValid || rot.Level <= 0) {
		return
	}

	const isRotActive = rot.IsToggled || hero.HasBuffByName("modifier_pudge_rot")
	const canToggle = !hero.IsStunned && !hero.IsHexed && !hero.IsSilenced
	if (!canToggle) {
		return
	}

	const hpPct = hero.MaxHP > 0 ? (hero.HP / hero.MaxHP) * 100 : 100
	if (hpPct <= rotMinHpPct.value) {
		if (isRotActive) {
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE,
				issuers: [hero],
				ability: rot.Index,
				owner: pudgeOwner,
				keepsCast: true,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			rotSleeper.Sleep(150)
		}
		return
	}

	const rotRadius = rot.AOERadius > 0 ? rot.AOERadius : hero.HasScepter ? 450 : 250
	let enemyNear = false
	const heroes = EntityManager.GetEntitiesByClass(Hero)

	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			!enemy.IsIllusion &&
			hero.Distance2D(enemy) <= rotRadius + Math.max(30, enemy.HullRadius + 20)
		) {
			enemyNear = true
			break
		}
	}

	if (enemyNear && !isRotActive) {
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE,
			issuers: [hero],
			ability: rot.Index,
			owner: pudgeOwner,
			keepsCast: true,
			queue: false,
			showEffects: true,
			isPlayerInput: false
		})
		rotSleeper.Sleep(150)
	} else if (!enemyNear && isRotActive && !hero.IsChanneling) {
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE,
			issuers: [hero],
			ability: rot.Index,
			owner: pudgeOwner,
			keepsCast: true,
			queue: false,
			showEffects: true,
			isPlayerInput: false
		})
		rotSleeper.Sleep(150)
	}
}

function handleAutoHookBackground(hero: Hero, hookAbil: Ability): boolean {
	if (
		autoHookSleeper.Sleeping ||
		sleeper.Sleeping ||
		ExecuteOrder.CastOnItsWay(hero) ||
		!canIssueOrder(hero)
	) {
		return false
	}

	if (!hookAbil.CanBeCasted()) {
		return false
	}

	const castRange = hookAbil.CastRange > 0 ? hookAbil.CastRange : 1300
	const castPoint = hookAbil.CastPoint > 0 ? hookAbil.CastPoint : 0.3
	const now = GameState.RawGameTime
	const heroes = EntityManager.GetEntitiesByClass(Hero)

	if (autoHookStunnedAllies.value) {
		for (let i = 0, end = heroes.length; i < end; i++) {
			const ally = heroes[i]
			if (
				!ally.IsValid ||
				!ally.IsAlive ||
				!ally.IsVisible ||
				ally.IsEnemy(hero) ||
				ally.IsIllusion ||
				ally === hero ||
				ally.Index === hero.Index ||
				ally.HasBuffByName("modifier_pudge_meat_hook")
			) {
				continue
			}

			if (hero.Distance2D(ally) > castRange) {
				continue
			}

			const disableRemaining = getStunOrRootRemaining(ally)
			if (disableRemaining <= 0.15) {
				continue
			}

			const res = evaluateHook(hero, hookAbil, ally, allyCheckObstacles.value)
			const timeToHit = Math.max(0, res.hitTime - now)
			if (res.canCast && !res.blocked && disableRemaining >= timeToHit + 0.05) {
				if (
					issueHookOrder(
						hero,
						hookAbil,
						ally,
						res.predictedPos,
						allyCheckObstacles.value
					)
				) {
					autoHookSleeper.Sleep(castPoint * 1000 + 350)
					return true
				}
			}
		}
	}

	if (!autoHookStunned.value && !autoHookChanneling.value) {
		return false
	}

	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			!enemy.IsValid ||
			!enemy.IsAlive ||
			!enemy.IsVisible ||
			!enemy.IsEnemy(hero) ||
			enemy.IsIllusion ||
			enemy.HasBuffByName("modifier_pudge_meat_hook") ||
			enemy.HasBuffByName("modifier_pudge_dismember")
		) {
			continue
		}

		if (hero.Distance2D(enemy) > castRange) {
			continue
		}

		if (autoHookStunned.value) {
			const disableRemaining = getStunOrRootRemaining(enemy)
			if (disableRemaining > 0.15) {
				const res = evaluateHook(hero, hookAbil, enemy, checkObstacles.value)
				const timeToHit = Math.max(0, res.hitTime - now)
				if (res.canCast && !res.blocked && disableRemaining >= timeToHit + 0.05) {
					if (
						issueHookOrder(
							hero,
							hookAbil,
							enemy,
							res.predictedPos,
							checkObstacles.value
						)
					) {
						autoHookSleeper.Sleep(castPoint * 1000 + 350)
						return true
					}
				}
			}
		}

		if (autoHookChanneling.value && enemy.IsChanneling) {
			const res = evaluateHook(hero, hookAbil, enemy, checkObstacles.value)
			if (res.canCast && !res.blocked) {
				if (
					issueHookOrder(
						hero,
						hookAbil,
						enemy,
						res.predictedPos,
						checkObstacles.value
					)
				) {
					autoHookSleeper.Sleep(castPoint * 1000 + 350)
					return true
				}
			}
		}
	}

	return false
}

function findNearestHeroToCursor(
	hero: Hero,
	maxDistFromHero: number,
	findEnemy: boolean
): Nullable<Hero> {
	const mousePos = InputManager.CursorOnWorld
	let best: Nullable<Hero>
	let minCursorDist = Infinity
	const heroes = EntityManager.GetEntitiesByClass(Hero)

	for (let i = 0, end = heroes.length; i < end; i++) {
		const candidate = heroes[i]
		if (
			!candidate.IsValid ||
			!candidate.IsAlive ||
			!candidate.IsVisible ||
			candidate.IsIllusion ||
			candidate === hero
		) {
			continue
		}
		if (candidate.IsEnemy(hero) !== findEnemy) {
			continue
		}
		if (hero.Distance2D(candidate) > maxDistFromHero) {
			continue
		}
		const distToMouse = candidate.Position.Distance2D(mousePos)
		if (distToMouse < minCursorDist) {
			minCursorDist = distToMouse
			best = candidate
		}
	}

	return best
}

function isHookActiveOrPulling(
	hero: Hero,
	target: Hero,
	hook: Nullable<Ability>
): boolean {
	return (
		hero.HasBuffByName("modifier_pudge_meat_hook_followthrough") ||
		target.HasBuffByName("modifier_pudge_meat_hook") ||
		(hook !== undefined && hook.IsValid && hook.IsInAbilityPhase) ||
		isOrderPending(activeHookOrder) ||
		GameState.RawGameTime < hookInFlightUntil
	)
}

function isTargetHookImmobile(target: Hero): boolean {
	return (
		target.IsRooted ||
		target.IsStunned ||
		target.IsHexed ||
		target.IsChanneling ||
		(castWindupSniping.value && target.IsInAbilityPhase)
	)
}

function castNoTargetItem(
	hero: Hero,
	item: Nullable<Item>,
	target: Hero,
	maxDist: number,
	isChanneling: boolean,
	checkCanHit = false
): boolean {
	if (item === undefined || !item.CanBeCasted()) {
		return false
	}
	if (
		isChanneling &&
		!item.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_IGNORE_CHANNEL)
	) {
		return false
	}
	if (hero.Distance2D(target) > maxDist) {
		return false
	}
	if (checkCanHit && !item.CanHitAt(target, GameState.RawGameTime + 0.1)) {
		return false
	}

	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [hero],
		ability: item.Index,
		owner: pudgeOwner,
		keepsCast: true,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	sleeper.Sleep(GameState.InputLag * 1000 + 70)
	return true
}

function castTargetItem(
	hero: Hero,
	item: Nullable<Item>,
	target: Hero,
	fallbackRange: number,
	checkCanHit = true
): boolean {
	if (item === undefined || !item.CanBeCasted()) {
		return false
	}
	const range = item.CastRange > 0 ? item.CastRange : fallbackRange
	if (hero.Distance2D(target) > range) {
		return false
	}
	if (checkCanHit && !item.CanHitAt(target, GameState.RawGameTime + item.CastDelay)) {
		return false
	}

	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [hero],
		target: target.Index,
		ability: item.Index,
		owner: pudgeOwner,
		replaces: true,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	sleeper.Sleep(GameState.InputLag * 1000 + 80)
	return true
}

function executeItems(
	hero: Hero,
	bestTarget: Hero,
	hook: Nullable<Ability>,
	dismember: Nullable<Ability>,
	hookReadyForTarget: boolean,
	isChanneling: boolean
): boolean {
	if (!canIssueOrder(hero)) {
		return false
	}

	const dist = hero.Distance2D(bestTarget)
	const dismemberRange =
		dismember && dismember.IsValid && dismember.CastRange > 0
			? dismember.CastRange
			: 160
	const dismemberReady =
		comboSequenceGrid.IsEnabled("pudge_dismember") &&
		dismember !== undefined &&
		dismember.IsValid &&
		dismember.CanBeCasted() &&
		dismember.CanHitAt(bestTarget, GameState.RawGameTime + dismember.CastDelay)

	if (
		!isChanneling &&
		itemsSelector.IsEnabled("item_blink") &&
		blinkMode.SelectedID !== 2 &&
		!hero.IsRooted &&
		!isHookActiveOrPulling(hero, bestTarget, hook) &&
		!hookReadyForTarget
	) {
		const blink =
			getItem(hero, "item_blink") ??
			getItem(hero, "item_arcane_blink") ??
			getItem(hero, "item_swift_blink") ??
			getItem(hero, "item_overwhelming_blink")

		if (blink && blink.CanBeCasted()) {
			const blinkMaxRange = blink.CastRange > 0 ? blink.CastRange : 1200
			const minBlinkGap = Math.max(280, dismemberRange + 110)
			if (dist > minBlinkGap && dist <= blinkMaxRange) {
				if (blinkMode.SelectedID === 1) {
					const dir = bestTarget.Position.Subtract(hero.Position)
					dir.z = 0
					if (!dir.IsZero()) {
						dir.Normalize()
					}
					const travelDist = Math.min(dist - 80, blinkMaxRange - 15)
					scratchBlinkPos
						.CopyFrom(hero.Position)
						.AddForThis(dir.MultiplyScalarForThis(travelDist))
				} else {
					const predictedSpot = bestTarget.IsMoving
						? bestTarget.GetPredictionPosition(GameState.InputLag + 0.05)
						: bestTarget.Position
					const spotDist = hero.Distance2D(predictedSpot)
					if (spotDist <= blinkMaxRange - 15) {
						scratchBlinkPos.CopyFrom(predictedSpot)
					} else {
						const dir = predictedSpot.Subtract(hero.Position)
						dir.z = 0
						dir.Normalize()
						scratchBlinkPos
							.CopyFrom(hero.Position)
							.AddForThis(dir.MultiplyScalarForThis(blinkMaxRange - 15))
					}
				}

				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
					issuers: [hero],
					position: scratchBlinkPos.Clone(),
					ability: blink.Index,
					owner: pudgeOwner,
					now: true,
					replaces: true,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(GameState.InputLag * 1000 + 80)
				return true
			}
		}
	}

	if (
		itemsSelector.IsEnabled("item_black_king_bar") &&
		castNoTargetItem(
			hero,
			getItem(hero, "item_black_king_bar"),
			bestTarget,
			700,
			isChanneling
		)
	) {
		return true
	}

	if (
		itemsSelector.IsEnabled("item_blade_mail") &&
		castNoTargetItem(
			hero,
			getItem(hero, "item_blade_mail"),
			bestTarget,
			600,
			isChanneling
		)
	) {
		return true
	}

	if (itemsSelector.IsEnabled("item_shivas_guard")) {
		const shiva = getItem(hero, "item_shivas_guard")
		const shivaRadius = shiva && shiva.AOERadius > 0 ? shiva.AOERadius : 900
		if (castNoTargetItem(hero, shiva, bestTarget, shivaRadius, isChanneling, true)) {
			return true
		}
	}

	if (isChanneling) {
		return false
	}

	const isDebuffImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune
	if (isDebuffImmune) {
		return false
	}

	if (
		itemsSelector.IsEnabled("item_sheepstick") &&
		castTargetItem(hero, getItem(hero, "item_sheepstick"), bestTarget, 800)
	) {
		return true
	}

	if (
		(itemsSelector.IsEnabled("item_rod_of_atos") ||
			itemsSelector.IsEnabled("item_gungir")) &&
		!(dist <= dismemberRange + 75 && dismemberReady)
	) {
		const atos =
			(itemsSelector.IsEnabled("item_gungir")
				? getItem(hero, "item_gungir")
				: undefined) ??
			(itemsSelector.IsEnabled("item_rod_of_atos")
				? getItem(hero, "item_rod_of_atos")
				: undefined)
		const range = atos && atos.CastRange > 0 ? atos.CastRange : 1100
		if (
			atos &&
			atos.CanBeCasted() &&
			dist <= range &&
			!bestTarget.IsRooted &&
			!bestTarget.IsStunned &&
			!bestTarget.IsHexed
		) {
			atos.Predict(
				bestTarget,
				{ ApproachSearchRange: hero.HullRadius, Now: true },
				atosPredOut
			)
			if (atosPredOut.HitChance > EHitChance.Impossible) {
				const estLand =
					atosPredOut.HitTime > GameState.RawGameTime
						? atosPredOut.HitTime
						: GameState.RawGameTime +
							dist / (atos.Name === "item_gungir" ? 1900 : 1600)
				pendingAtosTarget = bestTarget
				pendingAtosLandTime = Math.min(GameState.RawGameTime + 0.9, estLand)

				claimOrder()
				if (atos.Name === "item_gungir") {
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
						issuers: [hero],
						position: atosPredOut.CastPosition.Clone(),
						ability: atos.Index,
						aimAt: bestTarget,
						owner: pudgeOwner,
						replaces: true,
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
						owner: pudgeOwner,
						replaces: true,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
				}
				sleeper.Sleep(GameState.InputLag * 1000 + 70)
				return true
			}
		}
	}

	if (
		itemsSelector.IsEnabled("item_orchid") ||
		itemsSelector.IsEnabled("item_bloodthorn")
	) {
		const silence =
			(itemsSelector.IsEnabled("item_bloodthorn")
				? getItem(hero, "item_bloodthorn")
				: undefined) ??
			(itemsSelector.IsEnabled("item_orchid")
				? getItem(hero, "item_orchid")
				: undefined)
		if (castTargetItem(hero, silence, bestTarget, 900)) {
			return true
		}
	}

	if (
		itemsSelector.IsEnabled("item_nullifier") &&
		castTargetItem(hero, getItem(hero, "item_nullifier"), bestTarget, 900)
	) {
		return true
	}

	if (
		itemsSelector.IsEnabled("item_ethereal_blade") &&
		!bestTarget.IsGhost &&
		castTargetItem(hero, getItem(hero, "item_ethereal_blade"), bestTarget, 800)
	) {
		return true
	}

	if (
		itemsSelector.IsEnabled("item_urn_of_shadows") ||
		itemsSelector.IsEnabled("item_spirit_vessel")
	) {
		const vessel =
			(itemsSelector.IsEnabled("item_spirit_vessel")
				? getItem(hero, "item_spirit_vessel")
				: undefined) ??
			(itemsSelector.IsEnabled("item_urn_of_shadows")
				? getItem(hero, "item_urn_of_shadows")
				: undefined)
		if (
			vessel &&
			vessel.CurrentCharges > 0 &&
			!bestTarget.HasBuffByName("modifier_item_spirit_vessel_damage") &&
			!bestTarget.HasBuffByName("modifier_item_urn_damage") &&
			castTargetItem(hero, vessel, bestTarget, 950, false)
		) {
			return true
		}
	}

	if (
		itemsSelector.IsEnabled("item_dagon") &&
		castTargetItem(hero, getItem(hero, "item_dagon"), bestTarget, 800)
	) {
		return true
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

EventsSDK.on("OrderStageChanged", (order: ExecuteOrder) => {
	if (
		order === activeHookOrder &&
		(order.Stage === EOrderStage.Dropped || order.Stage === EOrderStage.Lost)
	) {
		clearHookCastTracking()
	}
})

EventsSDK.on("PrepareUnitOrders", (order: ExecuteOrder) => {
	if (
		!State.value ||
		!comboEnabled.value ||
		!blockInputsDuringDismember.value ||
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

	const dismember = hero.GetAbilityByName("pudge_dismember")
	const isDismembering =
		(dismember && dismember.IsValid && dismember.IsChanneling) ||
		(hero.IsChanneling && protectDismemberChannel.value)

	if (!isDismembering) {
		return
	}

	const isPudgeIssuer =
		order.Issuers.length === 0 ||
		order.Issuers.some(unit => unit === hero || unit.Index === hero.Index)
	if (!isPudgeIssuer) {
		return
	}

	if (
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_STOP ||
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_HOLD_POSITION ||
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE ||
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE_ALT ||
		order.OrderType === dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE_AUTO ||
		!order.BreaksChannel
	) {
		return
	}

	return false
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

	if (!autoHookDrawTarget.value || !hasDrawIndicator) {
		clearCanvasIfDrawn()
		return
	}
	hasDrawnCanvas = true

	drawWorldCircle(canvas, drawPredictedPos, 50, drawCircleColor, 2)
	drawWorldLine(canvas, hero.Position, drawPredictedPos, drawLineColor, 2)

	if (RendererSDK.WorldToScreen(drawPredictedPos, true, drawTextPos) !== undefined) {
		drawTextPos.x -= 40
		drawTextPos.y += 28
		canvas.Text(drawStatusText, drawTextPos, {
			color: drawCircleColor,
			size: 12,
			weight: 600,
			outline: true
		})
	}

	if (hasDrawBlocker) {
		drawWorldCircle(canvas, drawBlockerPos, 30, blockedColor, 2)
	}
})

EventsSDK.on("PostDataUpdate", (delta: number) => {
	if (
		!State.value ||
		delta === 0 ||
		GameRules?.IsPaused !== false ||
		!hasLocalHero() ||
		ExecuteOrder.DisableHumanizer
	) {
		return
	}

	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
		autoHookSleeper.ResetTimer()
		rotSleeper.ResetTimer()
		preTurnSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		clearTargetState()
		clearHookCastTracking()
		return
	}

	const hookAbil = hero.GetAbilityByName("pudge_meat_hook")
	if (
		hookAbil &&
		hookAbil.IsValid &&
		hookAbil.Level > 0 &&
		handleAutoCancelHook(hero, hookAbil)
	) {
		return
	}

	handleAutoRot(hero)

	const dismember = hero.GetAbilityByName("pudge_dismember")
	const isChanneling =
		hero.IsChanneling ||
		(dismember !== undefined && dismember.IsValid && dismember.IsChanneling)

	if (
		!isChanneling &&
		!hero.IsStunned &&
		!hero.IsSilenced &&
		!hero.IsHexed &&
		hookAbil &&
		hookAbil.IsValid &&
		hookAbil.Level > 0 &&
		handleAutoHookBackground(hero, hookAbil)
	) {
		return
	}

	const hookCanCast =
		!hero.IsStunned &&
		!hero.IsSilenced &&
		!hero.IsHexed &&
		hookAbil !== undefined &&
		hookAbil.IsValid &&
		hookAbil.CanBeCasted()

	if (standaloneHookKey.isPressed && !isChanneling && hookAbil && hookAbil.IsValid) {
		const castRange = hookAbil.CastRange > 0 ? hookAbil.CastRange : 1300
		const nearestEnemy = findNearestHeroToCursor(hero, castRange + 150, true)
		if (nearestEnemy) {
			OrderPolicy.Claim(pudgeOwner, [hero], nearestEnemy)
			const res = evaluateHook(hero, hookAbil, nearestEnemy, checkObstacles.value)
			updateDrawPreviewFromEval(nearestEnemy, res)
			if (
				hookCanCast &&
				res.canCast &&
				!ExecuteOrder.CastOnItsWay(hero) &&
				issueHookOrder(
					hero,
					hookAbil,
					nearestEnemy,
					res.predictedPos,
					checkObstacles.value
				)
			) {
				sleeper.Sleep(GameState.InputLag * 1000 + hookAbil.CastPoint * 1000 + 300)
				return
			}
			handlePreTurn(hero, res.predictedPos)
		} else {
			clearDrawIndicator()
		}
		if (!comboKey.isPressed) {
			destroyTargetRing()
			return
		}
	}

	if (hookAllyKey.isPressed && !isChanneling && hookAbil && hookAbil.IsValid) {
		const castRange = hookAbil.CastRange > 0 ? hookAbil.CastRange : 1300
		const nearestAlly = findNearestHeroToCursor(hero, castRange + 150, false)
		if (nearestAlly) {
			OrderPolicy.Claim(pudgeOwner, [hero], nearestAlly)
			const res = evaluateHook(
				hero,
				hookAbil,
				nearestAlly,
				allyCheckObstacles.value
			)
			updateDrawPreviewFromEval(nearestAlly, res)
			if (
				hookCanCast &&
				res.canCast &&
				!res.blocked &&
				!ExecuteOrder.CastOnItsWay(hero) &&
				issueHookOrder(
					hero,
					hookAbil,
					nearestAlly,
					res.predictedPos,
					allyCheckObstacles.value
				)
			) {
				sleeper.Sleep(GameState.InputLag * 1000 + hookAbil.CastPoint * 1000 + 300)
				return
			}
			handlePreTurn(hero, res.predictedPos)
		} else {
			clearDrawIndicator()
		}
		if (!comboKey.isPressed) {
			destroyTargetRing()
			return
		}
	}

	if (!comboKey.isPressed) {
		clearTargetState()
		return
	}

	if (hero.IsStunned || hero.IsHexed) {
		clearDrawIndicator()
		return
	}

	let bestTarget: Nullable<Hero> = lockedTarget
	if (
		!bestTarget ||
		!bestTarget.IsValid ||
		!bestTarget.IsAlive ||
		!bestTarget.IsVisible
	) {
		bestTarget = findNearestHeroToCursor(hero, comboRadius.value + 400, true)
		if (
			bestTarget &&
			bestTarget.Position.Distance2D(InputManager.CursorOnWorld) > comboRadius.value
		) {
			bestTarget = undefined
		}
		lockedTarget = lockTargetEnabled.value ? bestTarget : undefined
	}

	if (!bestTarget) {
		destroyTargetRing()
		clearDrawIndicator()
		OrderPolicy.Release(pudgeOwner)
		return
	}

	OrderPolicy.Claim(pudgeOwner, [hero], bestTarget)

	if (ringTargetIndex !== bestTarget.Index) {
		ringTargetIndex = bestTarget.Index
		pSDK.DrawCircle("pudge_target_ring", bestTarget, 140, {
			Color: targetRingColor,
			Attachment: ParticleAttachment.PATTACH_ABSORIGIN_FOLLOW
		})
	}

	const now = GameState.RawGameTime
	if (
		pendingAtosTarget !== undefined &&
		(pendingAtosTarget !== bestTarget ||
			bestTarget.IsRooted ||
			bestTarget.IsStunned ||
			now > pendingAtosLandTime + 0.15)
	) {
		pendingAtosTarget = undefined
		pendingAtosLandTime = 0
	}

	const isWaitingForAtos =
		pendingAtosTarget === bestTarget &&
		pendingAtosLandTime - now > 0 &&
		pendingAtosLandTime - now <= 0.45 &&
		!bestTarget.IsRooted &&
		!bestTarget.IsStunned &&
		!bestTarget.IsHexed

	const dist = hero.Distance2D(bestTarget)
	const hookEnabledInCombo = comboSequenceGrid.IsEnabled("pudge_meat_hook")
	const isTargetDisabled = isTargetHookImmobile(bestTarget)
	let hookReadyForTarget = false

	if (hookAbil && hookAbil.IsValid && hookAbil.Level > 0) {
		const hookRange = hookAbil.CastRange > 0 ? hookAbil.CastRange : 1300
		const effectiveMaxDist = isTargetDisabled
			? hookRange + bestTarget.HullRadius
			: Math.min(hookRange, maxComboHookDistance.value) + bestTarget.HullRadius

		if (dist <= hookRange + 150) {
			const res = evaluateHook(hero, hookAbil, bestTarget, checkObstacles.value)
			updateDrawPreviewFromEval(bestTarget, res)
			const canMeleeHook = dist > 250 || isTargetDisabled || allowMeleeHook.value
			hookReadyForTarget =
				hookEnabledInCombo &&
				hookCanCast &&
				!isChanneling &&
				dist <= effectiveMaxDist &&
				canMeleeHook &&
				res.canCast
		} else {
			clearDrawIndicator()
		}
	} else {
		clearDrawIndicator()
	}

	if (sleeper.Sleeping || ExecuteOrder.CastOnItsWay(hero)) {
		return
	}

	if (
		executeItems(
			hero,
			bestTarget,
			hookAbil,
			dismember,
			hookReadyForTarget,
			isChanneling
		)
	) {
		return
	}

	if (isChanneling && protectDismemberChannel.value) {
		return
	}

	const dismemberCastRange =
		dismember && dismember.IsValid && dismember.CastRange > 0
			? dismember.CastRange
			: 160
	const shouldPrioritizeDismemberFirst =
		comboSequenceGrid.IsEnabled("pudge_dismember") &&
		dismember !== undefined &&
		dismember.IsValid &&
		dismember.CanBeCasted() &&
		!hero.IsSilenced &&
		dist <= dismemberCastRange + 75 &&
		dismember.CanHitAt(bestTarget, now + dismember.CastDelay) &&
		!bestTarget.IsStunned &&
		!bestTarget.IsHexed

	for (let i = 0, end = comboSequenceGrid.values.length; i < end; i++) {
		const actionName = comboSequenceGrid.values[i]
		if (!comboSequenceGrid.IsEnabled(actionName)) {
			continue
		}

		if (actionName === "pudge_meat_hook") {
			if (isChanneling || !hookReadyForTarget || !hookAbil) {
				continue
			}

			// In melee range against an un-disabled enemy, lock Dismember before spending 0.3s on Hook
			if (dist <= 250 && shouldPrioritizeDismemberFirst) {
				continue
			}

			// Wait up to ~0.4s for just-cast Atos/Gleipnir projectile so Hook hits a rooted target cleanly
			if (isWaitingForAtos && dist > 300) {
				handlePreTurn(hero, hookEval.predictedPos)
				return
			}

			if (
				issueHookOrder(
					hero,
					hookAbil,
					bestTarget,
					hookEval.predictedPos,
					checkObstacles.value
				)
			) {
				sleeper.Sleep(GameState.InputLag * 1000 + hookAbil.CastPoint * 1000 + 250)
				return
			}
		} else if (actionName === "pudge_rot") {
			const rot = hero.GetAbilityByName("pudge_rot")
			if (
				rot &&
				rot.IsValid &&
				rot.Level > 0 &&
				!hero.IsSilenced &&
				!rotSleeper.Sleeping
			) {
				const isRotActive =
					rot.IsToggled || hero.HasBuffByName("modifier_pudge_rot")
				const rotRadius =
					rot.AOERadius > 0 ? rot.AOERadius : hero.HasScepter ? 450 : 250
				const hpPct = hero.MaxHP > 0 ? (hero.HP / hero.MaxHP) * 100 : 100

				if (
					!isRotActive &&
					dist <= rotRadius + Math.max(45, bestTarget.HullRadius + 30) &&
					hpPct > rotMinHpPct.value
				) {
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE,
						issuers: [hero],
						ability: rot.Index,
						owner: pudgeOwner,
						keepsCast: true,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					rotSleeper.Sleep(150)
				}
			}
		} else if (actionName === "pudge_flesh_heap") {
			const fleshHeap = hero.GetAbilityByName("pudge_flesh_heap")
			if (
				fleshHeap &&
				fleshHeap.IsValid &&
				!hero.IsSilenced &&
				fleshHeap.CanBeCasted() &&
				dist <= 600 &&
				!hero.HasBuffByName("modifier_pudge_flesh_heap_block") &&
				(!isChanneling ||
					fleshHeap.HasBehavior(
						DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_IGNORE_CHANNEL
					)) &&
				canIssueOrder(hero)
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
					issuers: [hero],
					ability: fleshHeap.Index,
					owner: pudgeOwner,
					keepsCast: true,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(GameState.InputLag * 1000 + 70)
				return
			}
		} else if (actionName === "pudge_dismember") {
			if (
				!isChanneling &&
				dismember &&
				dismember.IsValid &&
				!hero.IsSilenced &&
				dismember.CanBeCasted() &&
				dist <= dismemberCastRange + 90 &&
				dismember.CanHitAt(bestTarget, now + dismember.CastDelay) &&
				canIssueOrder(hero)
			) {
				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					issuers: [hero],
					target: bestTarget.Index,
					ability: dismember.Index,
					owner: pudgeOwner,
					replaces: true,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(
					GameState.InputLag * 1000 + dismember.CastPoint * 1000 + 220
				)
				return
			}
		}
	}

	if (!isChanneling && canIssueOrder(hero)) {
		if (
			!smartOrbWalkEnabled.value &&
			hasDrawIndicator &&
			hookCanCast &&
			!hookReadyForTarget &&
			dist > dismemberCastRange + 150
		) {
			handlePreTurn(hero, drawPredictedPos)
			return
		}
		const rot = hero.GetAbilityByName("pudge_rot")
		const rotAuraRadius =
			rot &&
			rot.IsValid &&
			rot.Level > 0 &&
			(rot.IsToggled ||
				hero.HasBuffByName("modifier_pudge_rot") ||
				autoRotNearEnemy.value ||
				comboSequenceGrid.IsEnabled("pudge_rot"))
				? rot.AOERadius > 0
					? rot.AOERadius
					: hero.HasScepter
						? 450
						: 250
				: undefined
		executeOrbwalk(hero, bestTarget, sleeper, {
			enabled: smartOrbWalkEnabled.value,
			stopToCancel: smartOrbWalkStopCancel.value,
			owner: pudgeOwner,
			preferredAuraRadius: rotAuraRadius
		})
	}
})
