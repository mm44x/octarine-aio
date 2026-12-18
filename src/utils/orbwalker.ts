import { claimOrder, hasOrderBeenIssued } from "./coordination"

/** Configuration options for shared hero orbwalking. */
export interface OrbwalkConfig {
	enabled: boolean
	safeDistancePct?: number
	/** If true, issue STOP before MOVE during backswing cancel for crisper animation break. */
	stopToCancel: boolean
	/** Optional OrderOwner so callers claiming via OrderPolicy don't yield to themselves. */
	owner?: OrderOwner
	/** Optional preferred melee aura radius (e.g., Pudge Rot) to keep overlapping while chasing. */
	preferredAuraRadius?: number
}

interface HeroOrbwalkState {
	lastTargetIndex: number
	lastAttackOrder?: ExecuteOrder
	lastAttackOrderAt: number
	lastMoveAt: number
	lastStopAt: number
	lastMovePos: Vector3
}

const MOVE_THROTTLE = 0.085
const ATTACK_THROTTLE = 0.09
const STOP_THROTTLE = 0.12
const MIN_RECLICK_DIST = 38

const orbwalkStates = new Map<number, HeroOrbwalkState>()
const scratchDir = new Vector3()
const scratchKitePos = new Vector3()
const scratchLeadPos = new Vector3()
const scratchAltPos = new Vector3()

function resetOrbwalkStates(): void {
	orbwalkStates.clear()
}

EventsSDK.on("GameStarted", resetOrbwalkStates)
EventsSDK.on("GameEnded", resetOrbwalkStates)

function getOrbwalkState(heroIndex: number, targetIndex: number): HeroOrbwalkState {
	let state = orbwalkStates.get(heroIndex)
	if (state === undefined) {
		state = {
			lastTargetIndex: targetIndex,
			lastAttackOrderAt: 0,
			lastMoveAt: 0,
			lastStopAt: 0,
			lastMovePos: new Vector3()
		}
		orbwalkStates.set(heroIndex, state)
		return state
	}
	if (state.lastTargetIndex !== targetIndex) {
		state.lastTargetIndex = targetIndex
		state.lastAttackOrder = undefined
		state.lastAttackOrderAt = 0
		state.lastMoveAt = 0
		state.lastStopAt = 0
	}
	return state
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

function isAttackOrderPending(
	state: HeroOrbwalkState,
	hero: Hero,
	target: Hero,
	now: number
): boolean {
	const order = state.lastAttackOrder
	if (order === undefined) {
		return false
	}
	if (
		order.Stage === EOrderStage.Dropped ||
		order.Stage === EOrderStage.Lost ||
		order.Stage === EOrderStage.Started
	) {
		state.lastAttackOrder = undefined
		return false
	}
	if (order.Stage === EOrderStage.Queued) {
		return true
	}
	const waitWindow = Math.max(
		0.14,
		GameState.InputLag + hero.GetTurnTime(target.Position) + 0.06
	)
	return order.Stage === EOrderStage.Sent && now - state.lastAttackOrderAt < waitWindow
}

function isInAttackFrontswing(hero: Hero, now: number): boolean {
	const inAttackAnim =
		hero.IsAttacking || (hero.IsInAnimation && hero.LastAnimationIsAttack)
	if (!inAttackAnim) {
		return false
	}
	if (hero.LastAnimationCasted || now - hero.LastAttackTime <= 0.14) {
		return false
	}
	const lagBuffer = Math.min(0.035, GameState.InputLag * 0.5)
	return hero.CanMoveAfterAttackAt <= 0 || now < hero.CanMoveAfterAttackAt + lagBuffer
}

function isReadyForNextAttack(hero: Hero, now: number): boolean {
	if (hero.IsAttackReady) {
		return true
	}
	// If AttackBackswing hasn't updated IsAttackReady yet by a fraction of a tick, allow slight lag lead
	const readyAt = hero.LastAttackTime + hero.AttackBackswing
	const dispatchLead = Math.min(0.055, GameState.InputLag + 0.025)
	return (
		now >= readyAt - dispatchLead && hero.CanAttack(undefined, true, true, 0, false)
	)
}

function findSafeRangedKitePos(
	hero: Hero,
	target: Hero,
	desiredDist: number,
	awayDirX: number,
	awayDirY: number
): Vector3 {
	scratchKitePos.SetVector(
		target.Position.x + awayDirX * desiredDist,
		target.Position.y + awayDirY * desiredDist,
		hero.Position.z
	)
	if (isWalkableTerrain(scratchKitePos)) {
		return scratchKitePos
	}

	const angles = [0.6, -0.6, 1.15, -1.15]
	for (let i = 0; i < angles.length; i++) {
		const theta = angles[i]
		const cosA = Math.cos(theta)
		const sinA = Math.sin(theta)
		const rx = awayDirX * cosA - awayDirY * sinA
		const ry = awayDirX * sinA + awayDirY * cosA
		scratchAltPos.SetVector(
			hero.Position.x + rx * 200,
			hero.Position.y + ry * 200,
			hero.Position.z
		)
		if (isWalkableTerrain(scratchAltPos)) {
			return scratchAltPos
		}
	}

	return scratchKitePos
}

function computeOrbwalkMovePos(
	hero: Hero,
	target: Hero,
	config: OrbwalkConfig,
	now: number
): Nullable<Vector3> {
	const dist = hero.Distance2D(target)
	const attackRange = hero.GetAttackRange(target)
	const isImmobilized =
		!target.IsMoving ||
		target.IsRooted ||
		target.IsStunned ||
		target.IsHexed ||
		target.MoveSpeed <= 1

	if (hero.IsMelee) {
		const stickyDist = Math.max(
			60,
			Math.min(
				attackRange - 15,
				config.preferredAuraRadius !== undefined
					? Math.min(attackRange, Math.max(90, config.preferredAuraRadius - 50))
					: attackRange - 15
			)
		)

		if (isImmobilized) {
			if (dist <= stickyDist) {
				return undefined
			}
			scratchLeadPos.CopyFrom(target.Position)
			return scratchLeadPos
		}

		// Lead ahead along slowed/moving enemy path so melee swings + aura (e.g. Rot) never drop
		const backswingLeft = Math.max(
			0,
			hero.LastAttackTime + hero.AttackBackswing - now
		)
		const leadTime = Math.max(
			0.18,
			Math.min(0.45, backswingLeft > 0 ? backswingLeft : 0.25)
		)
		const predicted = target.GetPredictionPosition(leadTime, true)
		scratchLeadPos.CopyFrom(predicted)

		if (dist <= Math.max(260, attackRange + 80)) {
			const fwd = target.Forward
			const interceptOffset = Math.min(68, Math.max(35, target.HullRadius + 24))
			scratchAltPos.SetVector(
				scratchLeadPos.x + fwd.x * interceptOffset,
				scratchLeadPos.y + fwd.y * interceptOffset,
				scratchLeadPos.z
			)
			if (isWalkableTerrain(scratchAltPos)) {
				scratchLeadPos.CopyFrom(scratchAltPos)
			}
		}

		return scratchLeadPos
	}

	// Ranged hit-and-run: chase if fleeing, kite back if too close, avoid twitching vs rooted targets
	const clampedPct = Math.max(10, Math.min(100, config.safeDistancePct ?? 80))
	const desiredDist = Math.max(
		140,
		Math.min(attackRange - 30, attackRange * (clampedPct / 100))
	)

	scratchDir.SetVector(
		target.Position.x - hero.Position.x,
		target.Position.y - hero.Position.y,
		0
	)
	const len = scratchDir.Length2D
	let dirX = 1
	let dirY = 0
	if (len > 1) {
		dirX = scratchDir.x / len
		dirY = scratchDir.y / len
	} else {
		dirX = hero.Forward.x
		dirY = hero.Forward.y
	}

	if (isImmobilized) {
		if (dist > attackRange - 25) {
			scratchLeadPos.SetVector(
				target.Position.x - dirX * desiredDist,
				target.Position.y - dirY * desiredDist,
				target.Position.z
			)
			return scratchLeadPos
		}
		if (dist < Math.min(260, desiredDist * 0.65)) {
			return findSafeRangedKitePos(hero, target, desiredDist, -dirX, -dirY)
		}
		return undefined
	}

	const predPos = target.GetPredictionPosition(0.25, true)
	if (dist > attackRange - 20) {
		scratchLeadPos.CopyFrom(predPos)
		return scratchLeadPos
	}

	if (dist > desiredDist + 40) {
		scratchLeadPos.SetVector(
			predPos.x - dirX * desiredDist,
			predPos.y - dirY * desiredDist,
			predPos.z
		)
		return scratchLeadPos
	}

	if (dist < desiredDist - 40) {
		return findSafeRangedKitePos(hero, target, desiredDist, -dirX, -dirY)
	}

	// Within sweet spot of a moving target: subtly match their pace without leaving attack range
	scratchLeadPos.SetVector(
		predPos.x - dirX * desiredDist,
		predPos.y - dirY * desiredDist,
		predPos.z
	)
	if (hero.Position.Distance2D(scratchLeadPos) <= 45) {
		return undefined
	}
	return scratchLeadPos
}

function issueAttackOrder(
	hero: Hero,
	target: Hero,
	state: HeroOrbwalkState,
	config: OrbwalkConfig,
	now: number
): boolean {
	if (now - state.lastAttackOrderAt < ATTACK_THROTTLE) {
		return false
	}
	if (isAttackOrderPending(state, hero, target, now)) {
		return false
	}

	claimOrder()
	state.lastAttackOrder = ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_ATTACK_TARGET,
		issuers: [hero],
		target: target.Index,
		owner: config.owner,
		replaces: config.owner !== undefined,
		queue: false,
		showEffects: false,
		isPlayerInput: false
	})
	state.lastAttackOrderAt = now
	return true
}

function issueMoveOrder(
	hero: Hero,
	pos: Vector3,
	state: HeroOrbwalkState,
	config: OrbwalkConfig,
	now: number,
	forceImmediate = false
): boolean {
	if (!forceImmediate && now - state.lastMoveAt < MOVE_THROTTLE) {
		return false
	}
	if (
		!forceImmediate &&
		hero.IsMoving &&
		state.lastMovePos.Distance2D(pos) < MIN_RECLICK_DIST &&
		now - state.lastMoveAt < 0.22
	) {
		return false
	}

	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION,
		issuers: [hero],
		position: pos.Clone(),
		owner: config.owner,
		replaces: config.owner !== undefined,
		queue: false,
		showEffects: false,
		isPlayerInput: false
	})
	state.lastMoveAt = now
	state.lastMovePos.CopyFrom(pos)
	state.lastAttackOrder = undefined
	return true
}

function smartOrbwalk(
	hero: Hero,
	target: Hero,
	state: HeroOrbwalkState,
	config: OrbwalkConfig,
	now: number
): boolean {
	const inAttackAnim =
		hero.IsAttacking || (hero.IsInAnimation && hero.LastAnimationIsAttack)

	if (inAttackAnim) {
		if (isInAttackFrontswing(hero, now)) {
			return true
		}

		// Attack point reached: cancel backswing cleanly
		const backswingMovePos = hero.CanMove(true, true)
			? computeOrbwalkMovePos(hero, target, config, now)
			: undefined

		if (config.stopToCancel && now - state.lastStopAt >= STOP_THROTTLE) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_STOP,
				issuers: [hero],
				owner: config.owner,
				now: true,
				replaces: config.owner !== undefined,
				queue: false,
				showEffects: false,
				isPlayerInput: false
			})
			state.lastStopAt = now
			state.lastAttackOrder = undefined
			if (backswingMovePos !== undefined) {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION,
					issuers: [hero],
					position: backswingMovePos.Clone(),
					owner: config.owner,
					queue: true,
					showEffects: false,
					isPlayerInput: false
				})
				state.lastMoveAt = now
				state.lastMovePos.CopyFrom(backswingMovePos)
			}
			return true
		}

		if (backswingMovePos !== undefined) {
			return issueMoveOrder(hero, backswingMovePos, state, config, now, true)
		}
		return true
	}

	const dist = hero.Distance2D(target)
	const attackRange = hero.GetAttackRange(target)

	if (isAttackOrderPending(state, hero, target, now) && dist <= attackRange + 65) {
		return true
	}

	const canHitBasic = !hero.IsDisarmed && hero.CanHitAttackImmune(target)
	if (canHitBasic) {
		const chaseBuffer = hero.IsMelee && target.IsMoving ? 15 : 0
		if (
			hero.CanAttack(target, true, true, chaseBuffer) ||
			(isReadyForNextAttack(hero, now) && dist <= attackRange + chaseBuffer)
		) {
			if (issueAttackOrder(hero, target, state, config, now)) {
				return true
			}
			// Wait if we just sent attack order
			if (isAttackOrderPending(state, hero, target, now)) {
				return true
			}
		}
	}

	if (!hero.CanMove(true, true)) {
		return false
	}

	const movePos = computeOrbwalkMovePos(hero, target, config, now)
	if (movePos === undefined) {
		return false
	}

	return issueMoveOrder(hero, movePos, state, config, now)
}

function simpleAttack(
	hero: Hero,
	target: Hero,
	state: HeroOrbwalkState,
	config: OrbwalkConfig,
	now: number
): boolean {
	if (isInAttackFrontswing(hero, now)) {
		return true
	}

	const canHitBasic = !hero.IsDisarmed && hero.CanHitAttackImmune(target)
	const dist = hero.Distance2D(target)
	const attackRange = hero.GetAttackRange(target)

	if (!canHitBasic || dist > attackRange + (target.IsMoving ? 15 : 0)) {
		if (!hero.CanMove(true, true)) {
			return false
		}
		const movePos = target.IsMoving
			? target.GetPredictionPosition(0.22, true)
			: target.Position
		return issueMoveOrder(hero, movePos, state, config, now)
	}

	const currentTarget = hero.Target
	if (
		(currentTarget !== undefined && currentTarget.Index === target.Index) ||
		isAttackOrderPending(state, hero, target, now)
	) {
		return false
	}

	return issueAttackOrder(hero, target, state, config, now)
}

/**
 * Core orbwalk execution across hero combos.
 * Coordinates attack frontswing protection, backswing cancel, chase/kite positioning,
 * and aura/root synchronization without blocking combo spell sleepers.
 */
export function executeOrbwalk(
	hero: Hero,
	target: Nullable<Hero>,
	sleeper: TickSleeper,
	config: OrbwalkConfig
): boolean {
	if (
		sleeper.Sleeping ||
		hasOrderBeenIssued() ||
		hero === undefined ||
		!hero.IsValid ||
		!hero.IsAlive ||
		hero.IsStunned ||
		hero.IsHexed ||
		hero.IsChanneling ||
		hero.IsInAbilityPhase ||
		ExecuteOrder.CastOnItsWay(hero)
	) {
		return false
	}

	if (
		config.owner !== undefined &&
		OrderPolicy.YieldOf(hero, config.owner) !== EOrderYield.None
	) {
		return false
	}

	if (
		target === undefined ||
		!target.IsValid ||
		!target.IsAlive ||
		!target.IsVisible ||
		target.IsInvulnerable
	) {
		return false
	}

	const now = GameState.RawGameTime
	const state = getOrbwalkState(hero.Index, target.Index)

	if (!config.enabled) {
		return simpleAttack(hero, target, state, config, now)
	}

	return smartOrbwalk(hero, target, state, config, now)
}
