import { addHeroComboNode, State } from "../menu"
import { executeOrbwalk } from "../utils/orbwalker"

const COMBO_SPELLS = [
	"visage_grave_chill",
	"visage_soul_assumption",
	"visage_silent_as_the_grave",
	"visage_summon_familiars"
]

const entry = addHeroComboNode("Visage Combo", "npc_dota_hero_visage", 0)
entry.IconTint = false
entry.IconAspectRatio = 1

const comboEnabled = entry.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Visage combo script",
	-1
)
const comboKey = entry.AddKeybind("Combo Key", "D", "Hold to execute Visage combo")
const comboRadius = entry.AddSlider("Target Search Radius", 800, 300, 1500)
const smartOrbWalkEnabled = entry.AddToggle(
	"Enable Smart Orb Walk",
	true,
	"Follow moving targets by cancelling attack backswing"
)
const smartOrbWalkDistancePct = entry.AddSlider(
	"Orb Walk Safe Distance %",
	80,
	10,
	100,
	0,
	"Target distance percentage of attack range to maintain during Orb Walk"
)
const smartOrbWalkStopCancel = entry.AddToggle(
	"Stop-to-Cancel Backswing",
	false,
	"Use STOP before moving during backswing cancel for crisper animation break on some heroes"
)
const minSoulCharges = entry.AddSlider(
	"Min Soul Assumption Charges",
	3,
	1,
	6,
	0,
	"Minimum stacks before casting Soul Assumption"
)
const autoStoneFormEnabled = entry.AddToggle(
	"Auto Stone Form (Stun Chain)",
	true,
	"Chain-stun target with familiars"
)

const autoSoulNode = entry.AddNode("Auto Soul Assumption")
const autoSoulEnabled = autoSoulNode.AddToggle(
	"Enabled",
	false,
	"Auto cast Soul Assumption outside combo key"
)
const autoSoulMinCharges = autoSoulNode.AddSlider(
	"Min Charges",
	4,
	1,
	6,
	0,
	"Minimum stacks to auto-cast"
)

const autoSaveNode = entry.AddNode("Auto Save (Low HP)")
const autoSaveEnabled = autoSaveNode.AddToggle(
	"Enabled",
	true,
	"Auto save Visage and familiars when low HP"
)
const visageSaveHpPct = autoSaveNode.AddSlider(
	"Visage Save HP %",
	30,
	5,
	80,
	0,
	"HP percentage to trigger Visage self-save"
)
const familiarSaveHpPct = autoSaveNode.AddSlider(
	"Familiar Save HP %",
	40,
	5,
	80,
	0,
	"HP percentage to trigger Familiar Stone Form save"
)
const visageSaveGraveChill = autoSaveNode.AddToggle(
	"Visage: Use Grave Chill",
	true,
	"Cast Grave Chill on nearest enemy to slow"
)
const visageSaveSilentGrave = autoSaveNode.AddToggle(
	"Visage: Use Silent As The Grave",
	true,
	"Cast Silent As The Grave for invis"
)
const visageSaveGravekeepersCloak = autoSaveNode.AddToggle(
	"Visage: Use Gravekeeper's Cloak",
	true,
	"Cast Gravekeeper's Cloak (Aghs Shard) for stone form"
)
const familiarSaveStoneForm = autoSaveNode.AddToggle(
	"Familiar: Use Stone Form",
	true,
	"Cast Stone Form for magic immunity + stun aura"
)

const comboSequenceGrid = entry.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true]))
)

const sleeper = new TickSleeper()
const familiarSleeper = new TickSleeper()
const summonSleeper = new TickSleeper()
const autoSoulSleeper = new TickSleeper()
const autoSaveSleeper = new TickSleeper()

function resetVisage(): void {
	sleeper.ResetTimer()
	familiarSleeper.ResetTimer()
	summonSleeper.ResetTimer()
	autoSoulSleeper.ResetTimer()
	autoSaveSleeper.ResetTimer()
}

State.OnValue(toggle => {
	if (!toggle.value) {
		resetVisage()
	}
})
comboEnabled.OnValue(toggle => {
	if (!toggle.value) {
		resetVisage()
	}
})

EventsSDK.on("GameEnded", resetVisage)
EventsSDK.on("GameStarted", resetVisage)

function getControllableFamiliars(): npc_dota_visage_familiar[] {
	return EntityManager.GetEntitiesByClass(npc_dota_visage_familiar).filter(
		unit => unit.IsValid && unit.IsAlive && unit.IsControllable
	)
}

function getTargetStunRemainingTime(target: Unit): number {
	if (!target.IsStunned) {
		return 0
	}
	let maxRemaining = 0
	for (let i = 0; i < target.Buffs.length; i++) {
		const buff = target.Buffs[i]
		const name = buff.Name.toLowerCase()
		if (
			name.includes("stun") ||
			name.includes("stone_form") ||
			name.includes("bash") ||
			name.includes("hex") ||
			name.includes("telekinesis")
		) {
			if (buff.RemainingTime > maxRemaining) {
				maxRemaining = buff.RemainingTime
			}
		}
	}
	if (maxRemaining === 0 && target.IsStunned) {
		maxRemaining = 0.1
	}
	return maxRemaining
}

function executeStoneFormChainStun(
	familiars: npc_dota_visage_familiar[],
	target: Hero
): boolean {
	if (familiarSleeper.Sleeping) {
		return false
	}
	const stunRemaining = getTargetStunRemainingTime(target)
	if (stunRemaining > 0.55 + GameState.InputLag) {
		return false
	}

	let bestFamiliar: Nullable<npc_dota_visage_familiar>
	let bestStoneForm: Nullable<Ability>
	let bestDist = Infinity
	for (let i = 0; i < familiars.length; i++) {
		const familiar = familiars[i]
		const stoneForm = familiar.GetAbilityByName("visage_summon_familiars_stone_form")
		if (
			stoneForm !== undefined &&
			stoneForm.IsValid &&
			stoneForm.Level > 0 &&
			stoneForm.Cooldown <= 0.1
		) {
			const dist = familiar.Distance2D(target)
			if (dist < bestDist) {
				bestDist = dist
				bestFamiliar = familiar
				bestStoneForm = stoneForm
			}
		}
	}

	if (bestFamiliar === undefined || bestStoneForm === undefined || bestDist > 375) {
		return false
	}

	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [bestFamiliar],
		ability: bestStoneForm.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	familiarSleeper.Sleep(GameState.InputLag * 1000 + 600)
	return true
}

function orderFamiliarsAttack(familiars: npc_dota_visage_familiar[], target: Hero): void {
	for (let i = 0; i < familiars.length; i++) {
		const familiar = familiars[i]
		if (familiar.IsChanneling) {
			continue
		}
		if (familiar.HasBuffByName("modifier_visage_summon_familiars_stone_form_buff")) {
			continue
		}
		if (familiar.Target?.Index === target.Index) {
			continue
		}
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_ATTACK_TARGET,
			issuers: [familiar],
			target: target.Index,
			queue: false,
			showEffects: false,
			isPlayerInput: false
		})
	}
}

function getSoulAssumptionCharges(hero: Hero): number {
	const buff = hero.Buffs.find(b => b.Name === "modifier_visage_soul_assumption")
	return buff !== undefined ? buff.StackCount : 0
}

function executeAutoSoulAssumption(hero: Hero): void {
	if (
		!autoSoulEnabled.value ||
		autoSoulSleeper.Sleeping ||
		hero.IsChanneling ||
		hero.IsStunned ||
		hero.IsSilenced ||
		hero.IsHexed
	) {
		return
	}

	const soulAssumption = hero.GetAbilityByName("visage_soul_assumption")
	if (
		soulAssumption === undefined ||
		!soulAssumption.IsValid ||
		soulAssumption.Level <= 0 ||
		soulAssumption.Cooldown > 0.1 ||
		hero.Mana < soulAssumption.ManaCost ||
		getSoulAssumptionCharges(hero) < autoSoulMinCharges.value
	) {
		return
	}

	const castRange = soulAssumption.CastRange > 0 ? soulAssumption.CastRange : 900
	const bestTarget = EntityManager.GetEntitiesByClass(Hero).find(
		enemy =>
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			!enemy.IsIllusion &&
			!enemy.IsMagicImmune &&
			!enemy.IsDebuffImmune &&
			hero.Distance2D(enemy) <= castRange
	)
	if (bestTarget === undefined) {
		return
	}

	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [hero],
		target: bestTarget.Index,
		ability: soulAssumption.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	autoSoulSleeper.Sleep(
		GameState.InputLag * 1000 + soulAssumption.CastPoint * 1000 + 100
	)
}

function executeAutoSave(hero: Hero): void {
	if (!autoSaveEnabled.value || autoSaveSleeper.Sleeping) {
		return
	}

	const visageHpPct = (hero.HP / hero.MaxHP) * 100
	if (visageHpPct <= visageSaveHpPct.value) {
		if (
			visageSaveGraveChill.value &&
			!hero.IsChanneling &&
			!hero.IsStunned &&
			!hero.IsSilenced &&
			!hero.IsHexed
		) {
			const graveChill = hero.GetAbilityByName("visage_grave_chill")
			if (
				graveChill !== undefined &&
				graveChill.IsValid &&
				graveChill.Level > 0 &&
				graveChill.Cooldown <= 0.1 &&
				hero.Mana >= graveChill.ManaCost
			) {
				let closestEnemy: Nullable<Hero>
				let minDist = Infinity
				const castRange = graveChill.CastRange > 0 ? graveChill.CastRange : 600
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
						const dist = hero.Distance2D(enemy)
						if (dist <= castRange && dist < minDist) {
							minDist = dist
							closestEnemy = enemy
						}
					}
				}
				if (closestEnemy !== undefined) {
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
						issuers: [hero],
						target: closestEnemy.Index,
						ability: graveChill.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					autoSaveSleeper.Sleep(
						GameState.InputLag * 1000 + graveChill.CastPoint * 1000 + 100
					)
					return
				}
			}
		}

		if (
			visageSaveSilentGrave.value &&
			!hero.IsChanneling &&
			!hero.IsStunned &&
			!hero.IsSilenced &&
			!hero.IsHexed &&
			!hero.IsInvisible
		) {
			const silentGrave = hero.GetAbilityByName("visage_silent_as_the_grave")
			if (
				silentGrave !== undefined &&
				silentGrave.IsValid &&
				silentGrave.Level > 0 &&
				silentGrave.Cooldown <= 0.1 &&
				hero.Mana >= silentGrave.ManaCost
			) {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
					issuers: [hero],
					ability: silentGrave.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				autoSaveSleeper.Sleep(
					GameState.InputLag * 1000 + silentGrave.CastPoint * 1000 + 100
				)
				return
			}
		}

		if (
			visageSaveGravekeepersCloak.value &&
			!hero.IsChanneling &&
			!hero.IsStunned &&
			!hero.IsSilenced &&
			!hero.IsHexed
		) {
			const cloak = hero.GetAbilityByName("visage_gravekeepers_cloak")
			if (
				cloak !== undefined &&
				cloak.IsValid &&
				cloak.Level > 0 &&
				cloak.Cooldown <= 0.1 &&
				hero.Mana >= cloak.ManaCost
			) {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
					issuers: [hero],
					ability: cloak.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				autoSaveSleeper.Sleep(
					GameState.InputLag * 1000 + cloak.CastPoint * 1000 + 100
				)
				return
			}
		}
	}

	const familiars = getControllableFamiliars()
	for (let i = 0; i < familiars.length; i++) {
		const familiar = familiars[i]
		const familiarHpPct = (familiar.HP / familiar.MaxHP) * 100
		if (
			familiarHpPct <= familiarSaveHpPct.value &&
			familiarSaveStoneForm.value &&
			!familiar.IsChanneling
		) {
			const stoneForm = familiar.GetAbilityByName(
				"visage_summon_familiars_stone_form"
			)
			if (
				stoneForm !== undefined &&
				stoneForm.IsValid &&
				stoneForm.Level > 0 &&
				stoneForm.Cooldown <= 0.1
			) {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
					issuers: [familiar],
					ability: stoneForm.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				autoSaveSleeper.Sleep(GameState.InputLag * 1000 + 600)
				return
			}
		}
	}
}

EventsSDK.on("PostDataUpdate", delta => {
	if (!State.value || delta === 0 || ExecuteOrder.DisableHumanizer) {
		return
	}
	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		resetVisage()
	}

	const hero = LocalPlayer?.Hero
	if (
		hero === undefined ||
		!hero.IsValid ||
		!hero.IsAlive ||
		hero.Name !== "npc_dota_hero_visage" ||
		!comboEnabled.value
	) {
		return
	}

	executeAutoSoulAssumption(hero)
	executeAutoSave(hero)

	if (!comboKey.isPressed) {
		return
	}
	if (hero.IsChanneling || hero.IsStunned || hero.IsSilenced || hero.IsHexed) {
		return
	}

	const mousePos = InputManager.CursorOnWorld
	let bestTarget: Nullable<Hero>
	let minDist = Infinity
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
				bestTarget = enemy
			}
		}
	}

	if (
		comboSequenceGrid.IsEnabled("visage_summon_familiars") &&
		!summonSleeper.Sleeping
	) {
		if (getControllableFamiliars().length === 0) {
			const summonAbility = hero.GetAbilityByName("visage_summon_familiars")
			if (
				summonAbility !== undefined &&
				summonAbility.IsValid &&
				summonAbility.Level > 0 &&
				summonAbility.Cooldown <= 0.1 &&
				hero.Mana >= summonAbility.ManaCost
			) {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
					issuers: [hero],
					ability: summonAbility.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				summonSleeper.Sleep(GameState.InputLag * 1000 + 500)
				return
			}
		}
	}

	if (bestTarget === undefined) {
		return
	}

	const isTargetImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune
	const familiars = getControllableFamiliars()
	if (familiars.length > 0) {
		orderFamiliarsAttack(familiars, bestTarget)
		if (autoStoneFormEnabled.value) {
			executeStoneFormChainStun(familiars, bestTarget)
		}
	}

	if (sleeper.Sleeping) {
		return
	}

	for (let i = 0; i < comboSequenceGrid.values.length; i++) {
		const spellName = comboSequenceGrid.values[i]
		if (
			!comboSequenceGrid.IsEnabled(spellName) ||
			spellName === "visage_summon_familiars"
		) {
			continue
		}

		if (spellName === "visage_grave_chill") {
			const graveChill = hero.GetAbilityByName("visage_grave_chill")
			if (
				graveChill !== undefined &&
				graveChill.IsValid &&
				graveChill.Level > 0 &&
				graveChill.Cooldown <= 0.1 &&
				hero.Mana >= graveChill.ManaCost &&
				!isTargetImmune
			) {
				const castRange = graveChill.CastRange > 0 ? graveChill.CastRange : 600
				if (hero.Distance2D(bestTarget) <= castRange) {
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
						issuers: [hero],
						target: bestTarget.Index,
						ability: graveChill.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(
						GameState.InputLag * 1000 + graveChill.CastPoint * 1000 + 100
					)
					return
				}
			}
		} else if (spellName === "visage_soul_assumption") {
			const soulAssumption = hero.GetAbilityByName("visage_soul_assumption")
			if (
				soulAssumption !== undefined &&
				soulAssumption.IsValid &&
				soulAssumption.Level > 0 &&
				soulAssumption.Cooldown <= 0.1 &&
				hero.Mana >= soulAssumption.ManaCost &&
				getSoulAssumptionCharges(hero) >= minSoulCharges.value
			) {
				const castRange =
					soulAssumption.CastRange > 0 ? soulAssumption.CastRange : 900
				if (hero.Distance2D(bestTarget) <= castRange) {
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
						issuers: [hero],
						target: bestTarget.Index,
						ability: soulAssumption.Index,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
					sleeper.Sleep(
						GameState.InputLag * 1000 + soulAssumption.CastPoint * 1000 + 100
					)
					return
				}
			}
		} else if (spellName === "visage_silent_as_the_grave") {
			const silentGrave = hero.GetAbilityByName("visage_silent_as_the_grave")
			if (
				silentGrave !== undefined &&
				silentGrave.IsValid &&
				silentGrave.Level > 0 &&
				silentGrave.Cooldown <= 0.1 &&
				hero.Mana >= silentGrave.ManaCost &&
				!hero.IsInvisible &&
				hero.Distance2D(bestTarget) <= 900
			) {
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
					issuers: [hero],
					ability: silentGrave.Index,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleeper.Sleep(
					GameState.InputLag * 1000 + silentGrave.CastPoint * 1000 + 100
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
