import { addHeroComboNode, State } from "../menu"
import {
	type DraggablePanelState,
	drawDraggableTextPanel,
	type PanelTextLine
} from "../utils/canvas-helpers"
import { executeOrbwalk } from "../utils/orbwalker"

const SURFACE = "mm44x-aio:pugna-combo"
const COMBO_SPELLS = [
	"pugna_nether_blast",
	"pugna_decrepify",
	"pugna_nether_ward",
	"pugna_life_drain"
]
const COMBO_ITEMS = [
	"item_blink",
	"item_dagon",
	"item_ethereal_blade",
	"item_veil_of_discord",
	"item_aether_lens",
	"item_cyclone",
	"item_glimmer_cape",
	"item_sheepstick"
]

const entry = addHeroComboNode("Pugna Combo", "npc_dota_hero_pugna", 0)
entry.IconTint = false
entry.IconAspectRatio = 1

const comboEnabled = entry.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Pugna combo script",
	-1
)
const comboKey = entry.AddKeybind("Combo Key", "D", "Hold to execute Pugna combo")
const comboRadius = entry.AddSlider("Target Search Radius", 800, 300, 1500)
const itemsSelector = entry.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, true])),
	"Toggle item usage in the combo"
)
const blinkKey = entry.AddKeybind("Blink Key", "Space")
const smartOrbWalkEnabled = entry.AddToggle("Enable Smart Orb Walk", true)
const smartOrbWalkDistancePct = entry.AddSlider(
	"Orb Walk Safe Distance %",
	80,
	10,
	100,
	0
)
const smartOrbWalkStopCancel = entry.AddToggle("Stop-to-Cancel Backswing", false)

const spamBlastNode = entry.AddNode("Spam Nether Blast")
const spamBlastEnabled = spamBlastNode.AddToggle("Enable Spam Blast", true)
const spamBlastKey = spamBlastNode.AddKeybind("Spam Blast Key", "2")

const healAllyNode = entry.AddNode("Heal Ally")
const healAllyEnabled = healAllyNode.AddToggle("Enable Heal Ally", true)
const healAllyKey = healAllyNode.AddKeybind("Heal Ally Key", "4")
const healAllyHpPct = healAllyNode.AddSlider("Heal Ally HP %", 40, 10, 90, 0)
const healAllyUseDecrepify = healAllyNode.AddToggle("Use Decrepify (heal)", true)
const healAllyUseLifeDrain = healAllyNode.AddToggle("Use Life Drain (heal)", true)

const showHud = entry.AddToggle("Show Status HUD", true)
const comboSequenceGrid = entry.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true]))
)

const sleeper = new TickSleeper()
const blinkSleeper = new TickSleeper()
const spamBlastSleeper = new TickSleeper()
const healAllySleeper = new TickSleeper()
const lifeDrainSleeper = new TickSleeper()

const canvas = new MenuSDK.Canvas(SURFACE, MenuSDK.EPanelLayer.Screen)
const statusPanel: DraggablePanelState = {
	pos: new Vector2(50, 400),
	dragging: false
}

let hasDrawnCanvas = false

function clearCanvasIfDrawn(): void {
	if (hasDrawnCanvas) {
		hasDrawnCanvas = false
		canvas.Clear()
	}
}

function resetPugna(): void {
	sleeper.ResetTimer()
	blinkSleeper.ResetTimer()
	spamBlastSleeper.ResetTimer()
	healAllySleeper.ResetTimer()
	lifeDrainSleeper.ResetTimer()
	statusPanel.dragging = false
	hasDrawnCanvas = false
	canvas.Clear()
}

State.OnValue(toggle => {
	if (!toggle.value) {
		resetPugna()
	}
})
comboEnabled.OnValue(toggle => {
	if (!toggle.value) {
		resetPugna()
	}
})
showHud.OnValue(toggle => {
	if (!toggle.value) {
		statusPanel.dragging = false
		clearCanvasIfDrawn()
	}
})

EventsSDK.on("GameEnded", resetPugna)
EventsSDK.on("GameStarted", resetPugna)

function hasLocalHero(): boolean {
	return Boolean(
		LocalPlayer?.Hero?.IsValid && LocalPlayer.Hero.Name === "npc_dota_hero_pugna"
	)
}

function castNoTarget(issuer: Hero, ability: Ability, queue = false): void {
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [issuer],
		ability: ability.Index,
		queue,
		showEffects: true,
		isPlayerInput: false
	})
}

function castTarget(issuer: Hero, ability: Ability, target: Unit, queue = false): void {
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [issuer],
		target: target.Index,
		ability: ability.Index,
		queue,
		showEffects: true,
		isPlayerInput: false
	})
}

function castPosition(issuer: Hero, ability: Ability, pos: Vector3, queue = false): void {
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		issuers: [issuer],
		position: pos,
		ability: ability.Index,
		queue,
		showEffects: true,
		isPlayerInput: false
	})
}

function tryCastItem(
	hero: Hero,
	itemName: string,
	target: Unit,
	queue = false
): Nullable<Ability> {
	const item = hero.Items.find(inv => inv.Name === itemName)
	if (
		item !== undefined &&
		item.IsValid &&
		item.CanBeUsable &&
		!hero.IsMuted &&
		hero.Mana >= item.ManaCost &&
		item.Cooldown <= 0.1
	) {
		if (item.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET)) {
			castTarget(hero, item, target, queue)
			return item
		}
		if (item.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET)) {
			castNoTarget(hero, item, queue)
			return item
		}
	}
	return undefined
}

function doBlink(hero: Hero, position: Vector3): boolean {
	if (!itemsSelector.IsEnabled("item_blink") || blinkSleeper.Sleeping) {
		return false
	}
	const blink = hero.Items.find(inv => inv.Name === "item_blink")
	if (
		blink === undefined ||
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
	castPosition(hero, blink, blinkPos)
	blinkSleeper.Sleep(GameState.InputLag * 1000 + 150)
	return true
}

function getDagonItem(hero: Hero): Nullable<Ability> {
	const names = [
		"item_dagon_5",
		"item_dagon_4",
		"item_dagon_3",
		"item_dagon_2",
		"item_dagon"
	]
	for (let i = 0; i < names.length; i++) {
		const item = hero.Items.find(inv => inv.Name === names[i])
		if (item !== undefined && item.IsValid) {
			return item
		}
	}
	return undefined
}

function clampToCastRange(hero: Hero, ability: Ability, target: Vector3): Vector3 {
	const castRange = ability.CastRange > 0 ? ability.CastRange : 900
	const dir = target.Subtract(hero.Position)
	if (dir.Length2D <= castRange) {
		return target.Clone()
	}
	return hero.Position.Add(dir.Normalize().MultiplyScalar(castRange))
}

function handleSpamBlast(hero: Hero): boolean {
	if (!spamBlastEnabled.value || spamBlastSleeper.Sleeping || !spamBlastKey.isPressed) {
		return false
	}
	if (hero.IsStunned || hero.IsHexed || hero.IsSilenced || hero.IsChanneling) {
		return false
	}
	const blast = hero.GetAbilityByName("pugna_nether_blast")
	if (
		blast === undefined ||
		!blast.IsValid ||
		blast.Level <= 0 ||
		blast.Cooldown > 0.1 ||
		hero.Mana < blast.ManaCost
	) {
		return false
	}
	const castPos = clampToCastRange(hero, blast, InputManager.CursorOnWorld)
	castPosition(hero, blast, castPos)
	spamBlastSleeper.Sleep(GameState.InputLag * 1000 + blast.CastPoint * 1000 + 100)
	return true
}

function handleHealAlly(hero: Hero): boolean {
	if (!healAllyEnabled.value || healAllySleeper.Sleeping || !healAllyKey.isPressed) {
		return false
	}
	if (hero.IsStunned || hero.IsHexed || hero.IsSilenced || hero.IsChanneling) {
		return false
	}

	let bestAlly: Nullable<Hero>
	let lowestHpPct = Infinity
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0; i < heroes.length; i++) {
		const ally = heroes[i]
		if (
			!ally.IsValid ||
			!ally.IsAlive ||
			!ally.IsVisible ||
			ally.IsEnemy(hero) ||
			ally.Index === hero.Index ||
			hero.Distance2D(ally) > 800
		) {
			continue
		}
		const hpPct = (ally.HP / ally.MaxHP) * 100
		if (hpPct < lowestHpPct) {
			lowestHpPct = hpPct
			bestAlly = ally
		}
	}

	if (bestAlly === undefined || lowestHpPct > healAllyHpPct.value) {
		return false
	}

	if (healAllyUseDecrepify.value) {
		const decrepify = hero.GetAbilityByName("pugna_decrepify")
		if (
			decrepify !== undefined &&
			decrepify.IsValid &&
			decrepify.Level > 0 &&
			decrepify.Cooldown <= 0.1 &&
			hero.Mana >= decrepify.ManaCost
		) {
			castTarget(hero, decrepify, bestAlly)
			healAllySleeper.Sleep(
				GameState.InputLag * 1000 + decrepify.CastPoint * 1000 + 100
			)
			return true
		}
	}

	if (healAllyUseLifeDrain.value && !hero.IsChanneling) {
		const lifeDrain = hero.GetAbilityByName("pugna_life_drain")
		if (
			lifeDrain !== undefined &&
			lifeDrain.IsValid &&
			lifeDrain.Level > 0 &&
			lifeDrain.Cooldown <= 0.1 &&
			hero.Mana >= lifeDrain.ManaCost
		) {
			castTarget(hero, lifeDrain, bestAlly)
			healAllySleeper.Sleep(
				GameState.InputLag * 1000 + lifeDrain.CastPoint * 1000 + 100
			)
			return true
		}
	}

	return false
}

function handleLifeDrainRecast(hero: Hero): boolean {
	if (lifeDrainSleeper.Sleeping) {
		return false
	}
	const lifeDrain = hero.GetAbilityByName("pugna_life_drain")
	if (
		lifeDrain === undefined ||
		!lifeDrain.IsValid ||
		lifeDrain.Level <= 0 ||
		lifeDrain.Cooldown > 0.1 ||
		hero.Mana < lifeDrain.ManaCost
	) {
		return false
	}
	const castRange = lifeDrain.CastRange > 0 ? lifeDrain.CastRange : 600
	let bestTarget: Nullable<Hero>
	let bestDist = Infinity
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0; i < heroes.length; i++) {
		const enemy = heroes[i]
		if (
			!enemy.IsValid ||
			!enemy.IsAlive ||
			!enemy.IsVisible ||
			!enemy.IsEnemy(hero) ||
			enemy.IsIllusion
		) {
			continue
		}
		const dist = hero.Distance2D(enemy)
		if (dist <= castRange && dist < bestDist) {
			bestDist = dist
			bestTarget = enemy
		}
	}
	if (bestTarget === undefined) {
		return false
	}
	castTarget(hero, lifeDrain, bestTarget)
	lifeDrainSleeper.Sleep(GameState.InputLag * 1000 + lifeDrain.CastPoint * 1000 + 100)
	return true
}

function getSpellDebug(): string {
	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid) {
		return "Spells: no hero"
	}
	const parts = COMBO_SPELLS.map(name => {
		const ab = hero.GetAbilityByName(name)
		const shortName = name.split("_")[2] ?? name
		if (ab === undefined || !ab.IsValid || ab.Level <= 0) {
			return `${shortName}=no`
		}
		return `${shortName}=${comboSequenceGrid.IsEnabled(name) ? "on" : "off"}/${ab.Cooldown.toFixed(1)}s`
	})
	return `Spells: ${parts.join(" ")}`
}

EventsSDK.on("Draw2D", () => {
	if (
		!State.value ||
		!comboEnabled.value ||
		ExecuteOrder.DisableHumanizer ||
		!hasLocalHero() ||
		!LocalPlayer?.Hero?.IsAlive ||
		!showHud.value ||
		!GameState.CanDrawOverlays
	) {
		clearCanvasIfDrawn()
		return
	}
	hasDrawnCanvas = true

	const comboPressed = comboKey.isPressed
	const spamPressed = spamBlastKey.isPressed
	const healPressed = healAllyKey.isPressed

	const statusLines: PanelTextLine[] = [
		{
			text: "Pugna Status",
			size: 14,
			weight: 700,
			color: Color.Yellow,
			lineHeight: 18
		},
		{
			text: comboPressed ? "Combo: ACTIVE" : "Combo: idle",
			size: 13,
			weight: 400,
			color: comboPressed ? Color.Green : Color.Gray,
			lineHeight: 18
		},
		{
			text: spamPressed ? "Spam Blast: ACTIVE" : "Spam Blast: idle",
			size: 13,
			weight: 400,
			color: spamPressed ? Color.Green : Color.Gray,
			lineHeight: 18
		},
		{
			text: healPressed ? "Heal Ally: ACTIVE" : "Heal Ally: idle",
			size: 13,
			weight: 400,
			color: healPressed ? Color.Green : Color.Gray,
			lineHeight: 18
		},
		{
			text: getSpellDebug(),
			size: 11,
			weight: 400,
			color: Color.LightGray,
			lineHeight: 18
		}
	]

	drawDraggableTextPanel(canvas, statusPanel, statusLines, {
		bgColor: Color.Black.SetA(255),
		padX: 6,
		padY: 4,
		lineGap: 4
	})
})

EventsSDK.on("PostDataUpdate", delta => {
	if (!State.value || delta === 0 || !hasLocalHero() || ExecuteOrder.DisableHumanizer) {
		return
	}
	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
		blinkSleeper.ResetTimer()
		spamBlastSleeper.ResetTimer()
		healAllySleeper.ResetTimer()
		lifeDrainSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		return
	}

	if (blinkKey.isPressed && doBlink(hero, InputManager.CursorOnWorld)) {
		return
	}
	if (handleSpamBlast(hero) || handleHealAlly(hero) || !comboKey.isPressed) {
		return
	}
	if (hero.IsStunned || hero.IsHexed || hero.IsSilenced) {
		return
	}

	const isDraining = hero.IsChanneling
	if (isDraining) {
		handleLifeDrainRecast(hero)
	}
	const queued = isDraining
	if (!queued && hero.IsInAbilityPhase) {
		return
	}

	const mousePos = InputManager.CursorOnWorld
	let bestTarget: Nullable<Hero>
	let minDist = Infinity
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0; i < heroes.length; i++) {
		const enemy = heroes[i]
		if (
			!enemy.IsValid ||
			!enemy.IsAlive ||
			!enemy.IsVisible ||
			!enemy.IsEnemy(hero) ||
			enemy.IsIllusion
		) {
			continue
		}
		const dc = enemy.Position.Distance2D(mousePos)
		const dh = hero.Distance2D(enemy)
		if (dc < comboRadius.value && dh <= 1200 && dc < minDist) {
			minDist = dc
			bestTarget = enemy
		}
	}
	if (bestTarget === undefined) {
		return
	}

	const distToTarget = hero.Distance2D(bestTarget)
	if (!queued && distToTarget > 800 && doBlink(hero, bestTarget.Position)) {
		return
	}
	if (sleeper.Sleeping) {
		return
	}

	const isImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune
	if (!isImmune) {
		if (itemsSelector.IsEnabled("item_sheepstick") && distToTarget <= 600) {
			if (tryCastItem(hero, "item_sheepstick", bestTarget, queued) !== undefined) {
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return
			}
		}
		if (itemsSelector.IsEnabled("item_cyclone") && distToTarget <= 650) {
			if (tryCastItem(hero, "item_cyclone", bestTarget, queued) !== undefined) {
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return
			}
		}
	}

	for (let i = 0; i < comboSequenceGrid.values.length; i++) {
		const spellName = comboSequenceGrid.values[i]
		if (!comboSequenceGrid.IsEnabled(spellName)) {
			continue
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

		switch (spellName) {
			case "pugna_nether_blast": {
				const castPos = clampToCastRange(hero, ability, bestTarget.Position)
				castPosition(hero, ability, castPos, queued)
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return
			}
			case "pugna_decrepify": {
				if (isImmune) {
					continue
				}
				const castRange = ability.CastRange > 0 ? ability.CastRange : 600
				if (distToTarget > castRange) {
					continue
				}
				castTarget(hero, ability, bestTarget, queued)
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return
			}
			case "pugna_nether_ward": {
				const castPos = clampToCastRange(hero, ability, bestTarget.Position)
				castPosition(hero, ability, castPos, queued)
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return
			}
			case "pugna_life_drain": {
				if (isImmune) {
					continue
				}
				const castRange = ability.CastRange > 0 ? ability.CastRange : 600
				if (distToTarget > castRange) {
					continue
				}
				castTarget(hero, ability, bestTarget, queued)
				const channelTime = ability.CastPoint > 0 ? ability.CastPoint : 0.3
				sleeper.Sleep(GameState.InputLag * 1000 + channelTime * 1000 + 200)
				return
			}
		}
	}

	if (!isImmune) {
		if (itemsSelector.IsEnabled("item_veil_of_discord") && distToTarget <= 700) {
			if (
				tryCastItem(hero, "item_veil_of_discord", bestTarget, queued) !==
				undefined
			) {
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return
			}
		}
		if (itemsSelector.IsEnabled("item_ethereal_blade") && distToTarget <= 800) {
			if (
				tryCastItem(hero, "item_ethereal_blade", bestTarget, queued) !== undefined
			) {
				sleeper.Sleep(GameState.InputLag * 1000 + 150)
				return
			}
		}
		if (itemsSelector.IsEnabled("item_dagon")) {
			const dagon = getDagonItem(hero)
			if (
				dagon !== undefined &&
				dagon.IsValid &&
				dagon.CanBeUsable &&
				hero.Mana >= dagon.ManaCost &&
				dagon.Cooldown <= 0.1
			) {
				const range = dagon.CastRange > 0 ? dagon.CastRange : 800
				if (distToTarget <= range) {
					castTarget(hero, dagon, bestTarget, queued)
					sleeper.Sleep(GameState.InputLag * 1000 + 150)
					return
				}
			}
		}
	}

	if (
		itemsSelector.IsEnabled("item_glimmer_cape") &&
		(hero.HP / hero.MaxHP) * 100 < 40
	) {
		const glimmer = hero.Items.find(inv => inv.Name === "item_glimmer_cape")
		if (
			glimmer !== undefined &&
			glimmer.IsValid &&
			glimmer.CanBeUsable &&
			!hero.IsMuted &&
			glimmer.Cooldown <= 0.1 &&
			hero.Mana >= glimmer.ManaCost
		) {
			castTarget(hero, glimmer, hero, queued)
			sleeper.Sleep(GameState.InputLag * 1000 + 150)
			return
		}
	}

	if (!queued) {
		executeOrbwalk(hero, bestTarget, sleeper, {
			enabled: smartOrbWalkEnabled.value,
			safeDistancePct: smartOrbWalkDistancePct.value,
			stopToCancel: smartOrbWalkStopCancel.value
		})
	}
})
