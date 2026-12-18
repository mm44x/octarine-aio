import { addHeroComboNode, State } from "../menu"
import {
	type DraggablePanelState,
	drawDraggableTextPanel,
	drawTextPanel,
	drawWorldCircle,
	type PanelTextLine
} from "../utils/canvas-helpers"
import { executeOrbwalk } from "../utils/orbwalker"

const COMBO_SPELLS = [
	"zuus_cloud",
	"zuus_lightning_bolt",
	"zuus_arc_lightning",
	"zuus_heavenly_jump",
	"zuus_thundergods_wrath"
]

const KS_SPELLS = [
	"zuus_arc_lightning",
	"zuus_lightning_bolt",
	"zuus_heavenly_jump",
	"zuus_cloud",
	"zuus_thundergods_wrath"
]

const KS_ITEMS = [
	"item_dagon",
	"item_ethereal_blade",
	"item_veil_of_discord",
	"item_shivas_guard",
	"item_orchid",
	"item_bloodthorn"
]

const COMBO_ITEMS = [
	"item_sheepstick",
	"item_orchid",
	"item_bloodthorn",
	"item_ethereal_blade",
	"item_veil_of_discord",
	"item_shivas_guard",
	"item_dagon",
	"item_refresher",
	"item_soul_ring",
	"item_arcane_boots",
	"item_black_king_bar",
	"item_blink"
]

const UNINTERRUPTIBLE_BUFFS = [
	"modifier_black_king_bar",
	"modifier_eul_cyclone",
	"modifier_wind_waker",
	"modifier_shadow_demon_disruption",
	"modifier_obsidian_destroyer_astral_imprisonment_prison",
	"modifier_brewmaster_primal_split"
]

const IMMUNE_BUFF_NAMES = [
	"modifier_fountain_invulnerability",
	"modifier_eul_cyclone",
	"modifier_wind_waker",
	"modifier_dazzle_shallow_grave",
	"modifier_abaddon_borrowed_time",
	"modifier_item_aeon_disk_buff",
	"modifier_oracle_false_promise_timer",
	"modifier_brewmaster_primal_split",
	"modifier_shadow_demon_disruption",
	"modifier_obsidian_destroyer_astral_imprisonment_prison"
]

const heroNode = addHeroComboNode("Zeus Combo", "npc_dota_hero_zuus", 0)
heroNode.IconTint = false
heroNode.IconAspectRatio = 1

const comboEnabled = heroNode.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Zeus combo script",
	-1
)
const comboKey = heroNode.AddKeybind("Combo Key", "D", "Hold to execute Zeus combo")
const lockTargetEnabled = heroNode.AddToggle(
	"Lock Target During Combo",
	true,
	"Locks onto the initial target while combo key is pressed"
)
const comboRadius = heroNode.AddSlider("Target Search Radius", 900, 300, 1800, 0)
const useBlink = heroNode.AddToggle(
	"Use Blink in Combo",
	true,
	"Blink towards target if out of spell range"
)
const blinkMinDistance = heroNode.AddSlider("Blink Min Distance", 450, 200, 900, 0)
const useUltInCombo = heroNode.AddToggle(
	"Use Wrath (R) in Combo",
	false,
	"Cast Thundergod's Wrath during combo if target HP is below threshold"
)
const ultComboHpThreshold = heroNode.AddSlider("Wrath (R) Target HP %", 35, 10, 80, 0)

const itemsSelector = heroNode.AddImageSelector(
	"Use Items in Combo",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, item !== "item_black_king_bar"])),
	"Toggle items to cast during combo"
)

const smartOrbWalkEnabled = heroNode.AddToggle(
	"Enable Smart Orb Walk",
	true,
	"Follow moving targets while weaving attacks/Lightning Hands"
)
const smartOrbWalkDistancePct = heroNode.AddSlider(
	"Orb Walk Safe Distance %",
	80,
	10,
	100,
	0
)
const smartOrbWalkStopCancel = heroNode.AddToggle("Stop-to-Cancel Backswing", false)

const ksNode = heroNode.AddNode(
	"Kill Steal",
	ImageData.GetSpellTexture("zuus_thundergods_wrath"),
	"",
	0
)
const enableKS = ksNode.AddToggle(
	"Enable Kill Steal",
	true,
	"Master ON/OFF toggle for automatic Kill Steal"
)
const ksSkillsSelector = ksNode.AddImageSelector(
	"Kill Steal Skills",
	KS_SPELLS,
	new Map(KS_SPELLS.map(spell => [spell, true])),
	"Select which skills can be used for Kill Steal"
)
const ksItemsSelector = ksNode.AddImageSelector(
	"Kill Steal Items",
	KS_ITEMS,
	new Map(KS_ITEMS.map(item => [item, true])),
	"Select which items can be used for Kill Steal"
)
const ksGlobalPriority = ksNode.AddDropdown(
	"Global KS Priority",
	["Nimbus First (Save Ult)", "Wrath First (Instant Global)"],
	0,
	"Choose which global ability to prioritize for Kill Steal"
)
const ksAntiOverkill = ksNode.AddToggle(
	"Anti-Overkill (Don't waste Wrath if Nimbus active)",
	true,
	"Prevents casting both Nimbus and Wrath on the same killable target"
)
const ksComboKill = ksNode.AddToggle(
	"Enable Combo Kill Steal",
	true,
	"Cast multi-spell burst (e.g. E-Blade + Dagon / Bolt) if single spell isn't enough"
)
const ksWrathMinEnemies = ksNode.AddSlider(
	"Wrath (R) Min Killable Count",
	1,
	1,
	5,
	1,
	"Minimum number of killable enemies required to auto-trigger Wrath"
)
const ksWrathCustomKey = ksNode.AddKeybind(
	"Manual Wrath KS Key",
	"None",
	"Press to execute Wrath KS immediately if at least 1 enemy is killable"
)
const ksWrathCheckInvisible = ksNode.AddToggle(
	"Wrath on Invisible / In-Fog Enemies",
	true,
	"Calculate Wrath damage for invisible / unseen enemies in fog"
)
const ksCheckBladeMail = ksNode.AddToggle(
	"Avoid Blade Mail / Lotus Orb",
	true,
	"Do not KS enemies with active Blade Mail or Lotus Orb"
)

const interrupterNode = heroNode.AddNode("Auto Nimbus Interrupter")
const enableNimbusInterrupter = interrupterNode.AddToggle(
	"Auto Nimbus on Channeling",
	true,
	"Automatically drop Nimbus on channeling enemies"
)
const nimbusInterruptSpells = interrupterNode.AddToggle(
	"Interrupt Channeling Spells",
	true,
	"Cancel Black Hole, Freezing Field, Death Ward, Fiend's Grip, Shackles, Dismember, etc."
)
const nimbusInterruptTeleport = interrupterNode.AddToggle(
	"Interrupt Teleport (TP)",
	true,
	"Cancel enemy Town Portal Scroll / Boots of Travel / Nature's Prophet TP"
)
const nimbusInterruptFogTeleport = interrupterNode.AddToggle(
	"Interrupt Teleport in Fog of War",
	true,
	"Cancel enemy Teleports globally even if hidden in Fog of War"
)
const nimbusInterruptTwinGate = interrupterNode.AddToggle(
	"Interrupt Twin Gate",
	true,
	"Cancel enemy Twin Gate channeling"
)

const autoQNode = heroNode.AddNode("Auto Arc (Q) Harass / Farm")
const enableAutoQ = autoQNode.AddToggle("Enable Auto Arc (Q)", false)
const autoQKey = autoQNode.AddKeybind(
	"Auto Arc (Q) Hold Key",
	"2",
	"Hold key to auto cast Arc Lightning"
)
const autoQMode = autoQNode.AddDropdown(
	"Target Mode",
	["Harass Heroes Only", "Last Hit Creeps + Harass"],
	1
)
const autoQMinManaPct = autoQNode.AddSlider("Min Mana %", 40, 10, 90, 0)

const jumpNode = heroNode.AddNode("Defensive Heavenly Jump")
const enableAutoJump = jumpNode.AddToggle(
	"Auto Defensive Jump",
	true,
	"Auto jump when enemies get too close"
)
const autoJumpEnemyRange = jumpNode.AddSlider("Trigger Enemy Distance", 350, 200, 600, 0)
const autoJumpHpThreshold = jumpNode.AddSlider("Trigger Zeus HP %", 50, 10, 100, 0)

const showTargetCircle = heroNode.AddToggle("Draw Target Lock Indicator", true)
const showKillableHUD = heroNode.AddToggle("Draw Killable Enemies HUD", true)
const showStatusHUD = heroNode.AddToggle("Draw Status HUD", true)

const comboSequenceGrid = heroNode.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true])),
	true
)

const statusHudDrag: DraggablePanelState = {
	pos: new Vector2(50, 400),
	dragging: false
}

let lockedTarget: Nullable<Hero>
let activeNimbusCastList: {
	position: Vector3
	expireTime: number
	targetIndex: number
}[] = []
let lastWrathCastTime = 0

const sleeper = new TickSleeper()
const ksSleeper = new TickSleeper()
const interrupterSleeper = new TickSleeper()
const canvas = new MenuSDK.Canvas("mm44x-aio:zeus-combo", MenuSDK.EPanelLayer.Screen)
const autoQSleeper = new TickSleeper()
const autoJumpSleeper = new TickSleeper()

const targetCircleColor = new Color(0, 200, 255, 220)
const killBgColor = new Color(0, 0, 0, 180)
const wrathKillColor = new Color(255, 60, 60, 255)
const nimbusKillColor = new Color(0, 220, 255, 255)
const boltKillColor = new Color(255, 215, 0, 255)
const hudBgColor = new Color(20, 24, 32, 220)
const hudBorderColor = new Color(60, 120, 240, 200)
const hudTitleColor = new Color(0, 220, 255, 255)
const hudActiveColor = new Color(50, 255, 50, 255)
const hudReadyColor = new Color(200, 200, 200, 255)
const hudInfoColor = new Color(180, 180, 180, 255)
const hudTargetColor = new Color(255, 220, 100, 255)

function hasLocalHero(): boolean {
	const hero = LocalPlayer?.Hero
	return Boolean(hero && hero.IsValid && hero.Name === "npc_dota_hero_zuus")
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
	ksSleeper.ResetTimer()
	interrupterSleeper.ResetTimer()
	autoQSleeper.ResetTimer()
	autoJumpSleeper.ResetTimer()
	statusHudDrag.dragging = false
	lockedTarget = undefined
	activeNimbusCastList = []
	lastWrathCastTime = 0
	hasDrawnCanvas = false
	canvas.Clear()
}

function getNimbusAbility(hero: Hero): Nullable<Ability> {
	const nimbus = hero.GetAbilityByName("zuus_cloud")
	if (!nimbus || !nimbus.IsValid) {
		return undefined
	}
	if (!hero.HasScepter && nimbus.Level <= 0 && nimbus.IsHidden) {
		return undefined
	}
	return nimbus
}

function isEnemyUnderActiveNimbus(enemy: Hero): boolean {
	if (!ksAntiOverkill.value) {
		return false
	}
	const now = GameState.RawGameTime
	activeNimbusCastList = activeNimbusCastList.filter(entry => entry.expireTime > now)
	return activeNimbusCastList.some(
		entry =>
			entry.targetIndex === enemy.Index ||
			entry.position.Distance2D(enemy.Position) <= 450
	)
}

function isSpellImmuneOrUninterruptible(target: Hero): boolean {
	if (
		!target.IsValid ||
		!target.IsAlive ||
		target.IsDebuffImmune ||
		target.IsMagicImmune
	) {
		return true
	}
	return target.Buffs.some(buff => UNINTERRUPTIBLE_BUFFS.includes(buff.Name))
}

function isImmuneOrInvulnerable(target: Hero): boolean {
	if (
		!target.IsValid ||
		!target.IsAlive ||
		target.IsMagicImmune ||
		target.IsInvulnerable
	) {
		return true
	}
	if (
		ksCheckBladeMail.value &&
		target.Buffs.some(
			buff =>
				buff.Name === "modifier_item_blade_mail_reflect" ||
				buff.Name === "modifier_item_lotus_orb_active"
		)
	) {
		return true
	}
	return target.Buffs.some(buff => IMMUNE_BUFF_NAMES.includes(buff.Name))
}

function getStaticFieldBonus(hero: Hero, target: Unit): number {
	const staticField = hero.GetBuffByClass(modifier_zuus_static_field)
	return staticField ? staticField.GetBonusDamage(target) : 0
}

function getArcDamage(hero: Hero, target: Unit): number {
	const arc = hero.GetAbilityByName("zuus_arc_lightning")
	if (!arc || arc.Level === 0) {
		return 0
	}
	const lvl = Math.max(1, arc.Level)
	const dmg =
		arc.GetSpecialValue("arc_damage", lvl) ||
		arc.GetBaseDamageForLevel(lvl) ||
		[85, 110, 135, 160][lvl - 1] ||
		160
	return dmg + getStaticFieldBonus(hero, target)
}

function getBoltDamage(hero: Hero, target: Unit): number {
	const bolt = hero.GetAbilityByName("zuus_lightning_bolt")
	if (!bolt || bolt.Level === 0) {
		return 0
	}
	const lvl = Math.max(1, bolt.Level)
	const dmg =
		bolt.GetSpecialValue("damage", lvl) ||
		bolt.GetBaseDamageForLevel(lvl) ||
		[125, 200, 275, 350][lvl - 1] ||
		350
	return dmg + getStaticFieldBonus(hero, target)
}

function getJumpDamage(hero: Hero, target: Unit): number {
	const jump = hero.GetAbilityByName("zuus_heavenly_jump")
	if (!jump || jump.Level === 0) {
		return 0
	}
	const lvl = Math.max(1, jump.Level)
	const dmg =
		jump.GetSpecialValue("damage", lvl) ||
		jump.GetBaseDamageForLevel(lvl) ||
		[100, 160, 220, 280][lvl - 1] ||
		200
	return dmg + getStaticFieldBonus(hero, target)
}

function getNimbusDamage(hero: Hero, target: Unit): number {
	const bolt = hero.GetAbilityByName("zuus_lightning_bolt")
	const lvl = bolt && bolt.Level > 0 ? bolt.Level : 4
	let dmg = bolt
		? bolt.GetSpecialValue("damage", lvl) || bolt.GetBaseDamageForLevel(lvl)
		: 0
	if (!dmg || dmg <= 0) {
		dmg = [125, 200, 275, 350][lvl - 1] ?? 350
	}
	return dmg + getStaticFieldBonus(hero, target)
}

function getWrathDamage(hero: Hero, target: Unit): number {
	const wrath = hero.GetAbilityByName("zuus_thundergods_wrath")
	if (!wrath || wrath.Level === 0) {
		return 0
	}
	const lvl = Math.max(1, wrath.Level)
	const dmg =
		wrath.GetSpecialValue("damage", lvl) ||
		wrath.GetBaseDamageForLevel(lvl) ||
		[300, 425, 550][lvl - 1] ||
		450
	return dmg + getStaticFieldBonus(hero, target)
}

function getEffectiveDamage(caster: Hero, target: Unit, rawDamage: number): number {
	if (target instanceof Hero && isImmuneOrInvulnerable(target)) {
		return 0
	}
	const amp = target.GetDamageAmplification(
		caster,
		DAMAGE_TYPES.DAMAGE_TYPE_MAGICAL,
		0,
		false,
		false,
		rawDamage
	)
	return Math.max(0, rawDamage * amp)
}

function getDagonItem(hero: Hero): Nullable<Item> {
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

function getItemDamage(item: Item): number {
	return item.GetBaseDamageForLevel(item.Level) || item.GetSpecialValue("damage") || 400
}

function getEbladeDamage(eblade: Item, hero: Hero): number {
	const base = eblade.GetBaseDamageForLevel(eblade.Level) || 50
	const attrMult = eblade.GetSpecialValue("blast_damage_attribute") || 1.5
	return base + attrMult * hero.TotalIntellect
}

function getSortedSpells(): string[] {
	return COMBO_SPELLS.filter(name => comboSequenceGrid.IsEnabled(name)).sort(
		(a, b) => comboSequenceGrid.GetPriority(a) - comboSequenceGrid.GetPriority(b)
	)
}

function castNoTarget(issuer: Hero, ability: Ability | Item): void {
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [issuer],
		ability: ability.Index,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
}

function castTarget(issuer: Hero, ability: Ability | Item, target: Unit): void {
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

function castPosition(issuer: Hero, ability: Ability | Item, pos: Vector3): void {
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

function getTarget(hero: Hero): Nullable<Hero> {
	if (lockTargetEnabled.value && lockedTarget) {
		if (
			!lockedTarget.IsValid ||
			!lockedTarget.IsAlive ||
			!lockedTarget.IsVisible ||
			lockedTarget.IsIllusion
		) {
			lockedTarget = undefined
		} else {
			return lockedTarget
		}
	}

	const mousePos = InputManager.CursorOnWorld
	const radius = comboRadius.value
	let best: Nullable<Hero>
	let minDist = Infinity

	for (const enemy of EntityManager.GetEntitiesByClass(Hero)) {
		if (
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			!enemy.IsIllusion
		) {
			const distToMouse = enemy.Position.Distance2D(mousePos)
			if (distToMouse <= radius && distToMouse < minDist) {
				minDist = distToMouse
				best = enemy
			}
		}
	}

	if (lockTargetEnabled.value && best) {
		lockedTarget = best
	}

	return best
}

function handleMainCombo(hero: Hero): void {
	const target = getTarget(hero)
	if (
		!target ||
		!target.IsValid ||
		!target.IsAlive ||
		!target.IsVisible ||
		sleeper.Sleeping
	) {
		return
	}

	const targetDist = hero.Distance2D(target)

	const soulRing = hero.Items.find(entry => entry.Name === "item_soul_ring")
	if (
		soulRing &&
		itemsSelector.IsEnabled("item_soul_ring") &&
		soulRing.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.HP > 300
	) {
		castNoTarget(hero, soulRing)
		sleeper.Sleep(GameState.InputLag * 1000 + 50)
		return
	}

	const bkb = hero.Items.find(entry => entry.Name === "item_black_king_bar")
	if (
		bkb &&
		itemsSelector.IsEnabled("item_black_king_bar") &&
		bkb.Cooldown <= 0.1 &&
		!hero.IsMuted
	) {
		castNoTarget(hero, bkb)
		sleeper.Sleep(GameState.InputLag * 1000 + 50)
		return
	}

	const blink = hero.Items.find(
		entry =>
			entry.Name === "item_blink" ||
			entry.Name === "item_arcane_blink" ||
			entry.Name === "item_swift_blink" ||
			entry.Name === "item_overwhelming_blink"
	)
	if (
		blink &&
		useBlink.value &&
		itemsSelector.IsEnabled("item_blink") &&
		blink.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= blink.ManaCost &&
		targetDist > blinkMinDistance.value &&
		targetDist <= 1200 + blinkMinDistance.value
	) {
		const blinkPos = hero.Position.Extend(
			target.Position,
			Math.min(targetDist - 400, 1150)
		)
		castPosition(hero, blink, blinkPos)
		sleeper.Sleep(GameState.InputLag * 1000 + 100)
		return
	}

	const hex = hero.Items.find(entry => entry.Name === "item_sheepstick")
	if (
		hex &&
		itemsSelector.IsEnabled("item_sheepstick") &&
		hex.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= hex.ManaCost &&
		targetDist <= (hex.CastRange || 800) &&
		!target.IsHexed &&
		!target.IsStunned &&
		!isImmuneOrInvulnerable(target)
	) {
		castTarget(hero, hex, target)
		sleeper.Sleep(GameState.InputLag * 1000 + 100)
		return
	}

	const bloodthorn = hero.Items.find(
		entry => entry.Name === "item_bloodthorn" || entry.Name === "item_orchid"
	)
	if (
		bloodthorn &&
		(itemsSelector.IsEnabled("item_bloodthorn") ||
			itemsSelector.IsEnabled("item_orchid")) &&
		bloodthorn.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= bloodthorn.ManaCost &&
		targetDist <= (bloodthorn.CastRange || 900) &&
		!target.IsSilenced &&
		!target.IsHexed &&
		!isImmuneOrInvulnerable(target)
	) {
		castTarget(hero, bloodthorn, target)
		sleeper.Sleep(GameState.InputLag * 1000 + 100)
		return
	}

	const eblade = hero.Items.find(entry => entry.Name === "item_ethereal_blade")
	if (
		eblade &&
		itemsSelector.IsEnabled("item_ethereal_blade") &&
		eblade.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= eblade.ManaCost &&
		targetDist <= (eblade.CastRange || 800) &&
		!isImmuneOrInvulnerable(target)
	) {
		castTarget(hero, eblade, target)
		sleeper.Sleep(GameState.InputLag * 1000 + 100)
		return
	}

	const veil = hero.Items.find(entry => entry.Name === "item_veil_of_discord")
	if (
		veil &&
		itemsSelector.IsEnabled("item_veil_of_discord") &&
		veil.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= veil.ManaCost &&
		targetDist <= (veil.CastRange || 900) &&
		!isImmuneOrInvulnerable(target)
	) {
		if (veil.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET)) {
			castTarget(hero, veil, target)
		} else {
			castNoTarget(hero, veil)
		}
		sleeper.Sleep(GameState.InputLag * 1000 + 100)
		return
	}

	const shiva = hero.Items.find(entry => entry.Name === "item_shivas_guard")
	if (
		shiva &&
		itemsSelector.IsEnabled("item_shivas_guard") &&
		shiva.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= shiva.ManaCost &&
		targetDist <= 900
	) {
		castNoTarget(hero, shiva)
		sleeper.Sleep(GameState.InputLag * 1000 + 100)
		return
	}

	const dagon = getDagonItem(hero)
	if (
		dagon &&
		itemsSelector.IsEnabled("item_dagon") &&
		dagon.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= dagon.ManaCost &&
		targetDist <= (dagon.CastRange || 700) &&
		!isImmuneOrInvulnerable(target)
	) {
		castTarget(hero, dagon, target)
		sleeper.Sleep(GameState.InputLag * 1000 + 100)
		return
	}

	const sortedSpells = getSortedSpells()
	for (const spellName of sortedSpells) {
		if (!comboSequenceGrid.IsEnabled(spellName)) {
			continue
		}

		if (spellName === "zuus_cloud") {
			const nimbus = getNimbusAbility(hero)
			const nimbusCost = nimbus && nimbus.ManaCost > 0 ? nimbus.ManaCost : 325
			if (
				nimbus &&
				nimbus.Cooldown <= 0.1 &&
				hero.Mana >= nimbusCost &&
				!isImmuneOrInvulnerable(target)
			) {
				castPosition(hero, nimbus, target.Position)
				activeNimbusCastList.push({
					position: target.Position.Clone(),
					expireTime: GameState.RawGameTime + 3.0,
					targetIndex: target.Index
				})
				sleeper.Sleep(GameState.InputLag * 1000 + nimbus.CastPoint * 1000 + 100)
				return
			}
			continue
		}

		const ability = hero.GetAbilityByName(spellName)
		if (
			!ability ||
			!ability.IsValid ||
			ability.Level === 0 ||
			ability.Cooldown > 0.1 ||
			hero.Mana < ability.ManaCost
		) {
			continue
		}

		if (spellName === "zuus_lightning_bolt") {
			const castRange = ability.CastRange > 0 ? ability.CastRange : 700
			if (targetDist <= castRange + 150 && !isImmuneOrInvulnerable(target)) {
				castTarget(hero, ability, target)
				sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
				return
			}
		} else if (spellName === "zuus_arc_lightning") {
			const castRange = ability.CastRange > 0 ? ability.CastRange : 850
			if (targetDist <= castRange + 150 && !isImmuneOrInvulnerable(target)) {
				castTarget(hero, ability, target)
				sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
				return
			}
		} else if (spellName === "zuus_heavenly_jump") {
			if (targetDist <= 700 && !isImmuneOrInvulnerable(target)) {
				castNoTarget(hero, ability)
				sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
				return
			}
		} else if (spellName === "zuus_thundergods_wrath" && useUltInCombo.value) {
			const hpPct = (target.HP / target.MaxHP) * 100
			if (hpPct <= ultComboHpThreshold.value && !isImmuneOrInvulnerable(target)) {
				castNoTarget(hero, ability)
				lastWrathCastTime = GameState.RawGameTime
				sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 150)
				return
			}
		}
	}

	const refresher = hero.Items.find(
		entry => entry.Name === "item_refresher" || entry.Name === "item_refresher_shard"
	)
	const bolt = hero.GetAbilityByName("zuus_lightning_bolt")
	const ult = hero.GetAbilityByName("zuus_thundergods_wrath")
	if (
		refresher &&
		itemsSelector.IsEnabled("item_refresher") &&
		refresher.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= refresher.ManaCost + 300 &&
		bolt &&
		bolt.Cooldown > 1.5 &&
		(!ult || ult.Cooldown > 5 || ult.Level === 0)
	) {
		castNoTarget(hero, refresher)
		sleeper.Sleep(GameState.InputLag * 1000 + 150)
		return
	}

	const arcane = hero.Items.find(entry => entry.Name === "item_arcane_boots")
	if (
		arcane &&
		itemsSelector.IsEnabled("item_arcane_boots") &&
		arcane.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana < hero.MaxMana - 175
	) {
		castNoTarget(hero, arcane)
		sleeper.Sleep(GameState.InputLag * 1000 + 50)
		return
	}

	executeOrbwalk(hero, target, sleeper, {
		enabled: smartOrbWalkEnabled.value,
		safeDistancePct: smartOrbWalkDistancePct.value,
		stopToCancel: smartOrbWalkStopCancel.value
	})
}

function handleKillSteal(hero: Hero): boolean {
	if (hero.IsMuted && hero.IsSilenced) {
		return false
	}

	const bolt = hero.GetAbilityByName("zuus_lightning_bolt")
	const arc = hero.GetAbilityByName("zuus_arc_lightning")
	const jump = hero.GetAbilityByName("zuus_heavenly_jump")
	const nimbus = getNimbusAbility(hero)
	const wrath = hero.GetAbilityByName("zuus_thundergods_wrath")

	const isBoltReady =
		bolt &&
		ksSkillsSelector.IsEnabled("zuus_lightning_bolt") &&
		bolt.IsValid &&
		bolt.Level > 0 &&
		bolt.Cooldown <= 0.1 &&
		hero.Mana >= bolt.ManaCost
	const isArcReady =
		arc &&
		ksSkillsSelector.IsEnabled("zuus_arc_lightning") &&
		arc.IsValid &&
		arc.Level > 0 &&
		arc.Cooldown <= 0.1 &&
		hero.Mana >= arc.ManaCost
	const isJumpReady =
		jump &&
		ksSkillsSelector.IsEnabled("zuus_heavenly_jump") &&
		jump.IsValid &&
		jump.Level > 0 &&
		jump.Cooldown <= 0.1 &&
		hero.Mana >= jump.ManaCost
	const nimbusCost = nimbus && nimbus.ManaCost > 0 ? nimbus.ManaCost : 325
	const isNimbusReady =
		nimbus &&
		ksSkillsSelector.IsEnabled("zuus_cloud") &&
		nimbus.Cooldown <= 0.1 &&
		hero.Mana >= nimbusCost
	const isWrathReady =
		wrath &&
		ksSkillsSelector.IsEnabled("zuus_thundergods_wrath") &&
		wrath.IsValid &&
		wrath.Level > 0 &&
		wrath.Cooldown <= 0.1 &&
		hero.Mana >= wrath.ManaCost

	const dagon = getDagonItem(hero)
	const isDagonReady =
		dagon &&
		ksItemsSelector.IsEnabled("item_dagon") &&
		dagon.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= dagon.ManaCost
	const eblade = hero.Items.find(entry => entry.Name === "item_ethereal_blade")
	const isEbladeReady =
		eblade &&
		ksItemsSelector.IsEnabled("item_ethereal_blade") &&
		eblade.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= eblade.ManaCost
	const shiva = hero.Items.find(entry => entry.Name === "item_shivas_guard")
	const isShivaReady =
		shiva &&
		ksItemsSelector.IsEnabled("item_shivas_guard") &&
		shiva.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= shiva.ManaCost
	const veil = hero.Items.find(entry => entry.Name === "item_veil_of_discord")
	const isVeilReady =
		veil &&
		ksItemsSelector.IsEnabled("item_veil_of_discord") &&
		veil.Cooldown <= 0.1 &&
		!hero.IsMuted &&
		hero.Mana >= veil.ManaCost

	const enemies = EntityManager.GetEntitiesByClass(Hero).filter(
		enemy =>
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsEnemy(hero) &&
			!enemy.IsIllusion &&
			!isImmuneOrInvulnerable(enemy)
	)

	for (const enemy of enemies) {
		if (!enemy.IsVisible || isEnemyUnderActiveNimbus(enemy)) {
			continue
		}

		const dist = hero.Distance2D(enemy)

		if (
			isArcReady &&
			arc &&
			dist <= (arc.CastRange > 0 ? arc.CastRange : 850) + 100
		) {
			const damage = getEffectiveDamage(hero, enemy, getArcDamage(hero, enemy))
			if (enemy.HP <= damage) {
				castTarget(hero, arc, enemy)
				ksSleeper.Sleep(GameState.InputLag * 1000 + arc.CastPoint * 1000 + 100)
				return true
			}
		}

		if (
			isBoltReady &&
			bolt &&
			dist <= (bolt.CastRange > 0 ? bolt.CastRange : 700) + 100
		) {
			const damage = getEffectiveDamage(hero, enemy, getBoltDamage(hero, enemy))
			if (enemy.HP <= damage) {
				castTarget(hero, bolt, enemy)
				ksSleeper.Sleep(GameState.InputLag * 1000 + bolt.CastPoint * 1000 + 100)
				return true
			}
		}

		if (isJumpReady && jump && dist <= 700) {
			const damage = getEffectiveDamage(hero, enemy, getJumpDamage(hero, enemy))
			if (enemy.HP <= damage) {
				castNoTarget(hero, jump)
				ksSleeper.Sleep(GameState.InputLag * 1000 + jump.CastPoint * 1000 + 100)
				return true
			}
		}

		if (isDagonReady && dagon && dist <= (dagon.CastRange || 700)) {
			const damage = getEffectiveDamage(hero, enemy, getItemDamage(dagon))
			if (enemy.HP <= damage) {
				castTarget(hero, dagon, enemy)
				ksSleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}

		if (isEbladeReady && eblade && dist <= (eblade.CastRange || 800)) {
			const damage = getEffectiveDamage(hero, enemy, getEbladeDamage(eblade, hero))
			if (enemy.HP <= damage) {
				castTarget(hero, eblade, enemy)
				ksSleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}

		if (isShivaReady && shiva && dist <= 900) {
			const rawDamage = shiva.GetSpecialValue("blast_damage") || 200
			const damage = getEffectiveDamage(hero, enemy, rawDamage)
			if (enemy.HP <= damage) {
				castNoTarget(hero, shiva)
				ksSleeper.Sleep(GameState.InputLag * 1000 + 100)
				return true
			}
		}

		if (
			ksGlobalPriority.SelectedID === 0 &&
			isNimbusReady &&
			nimbus &&
			(!ksAntiOverkill.value || GameState.RawGameTime - lastWrathCastTime >= 2.0)
		) {
			const damage = getEffectiveDamage(hero, enemy, getNimbusDamage(hero, enemy))
			if (enemy.HP <= damage) {
				castPosition(hero, nimbus, enemy.Position)
				activeNimbusCastList.push({
					position: enemy.Position.Clone(),
					expireTime: GameState.RawGameTime + 3.0,
					targetIndex: enemy.Index
				})
				ksSleeper.Sleep(GameState.InputLag * 1000 + nimbus.CastPoint * 1000 + 400)
				return true
			}
		}
	}

	if (ksComboKill.value) {
		for (const enemy of enemies) {
			if (!enemy.IsVisible || isEnemyUnderActiveNimbus(enemy)) {
				continue
			}

			const dist = hero.Distance2D(enemy)

			if (isEbladeReady && isDagonReady && eblade && dagon && dist <= 700) {
				const totalRaw =
					(getEbladeDamage(eblade, hero) + getItemDamage(dagon)) * 1.4
				const totalDmg = getEffectiveDamage(hero, enemy, totalRaw)
				if (
					enemy.HP <= totalDmg &&
					hero.Mana >= eblade.ManaCost + dagon.ManaCost
				) {
					castTarget(hero, eblade, enemy)
					castTarget(hero, dagon, enemy)
					ksSleeper.Sleep(GameState.InputLag * 1000 + 200)
					return true
				}
			}

			if (isEbladeReady && isBoltReady && eblade && bolt && dist <= 700) {
				const totalRaw =
					(getEbladeDamage(eblade, hero) + getBoltDamage(hero, enemy)) * 1.4
				const totalDmg = getEffectiveDamage(hero, enemy, totalRaw)
				if (
					enemy.HP <= totalDmg &&
					hero.Mana >= eblade.ManaCost + bolt.ManaCost
				) {
					castTarget(hero, eblade, enemy)
					castTarget(hero, bolt, enemy)
					ksSleeper.Sleep(
						GameState.InputLag * 1000 + bolt.CastPoint * 1000 + 150
					)
					return true
				}
			}

			if (isVeilReady && isBoltReady && veil && bolt && dist <= 700) {
				const totalDmg = getEffectiveDamage(
					hero,
					enemy,
					getBoltDamage(hero, enemy) * 1.18
				)
				if (enemy.HP <= totalDmg && hero.Mana >= veil.ManaCost + bolt.ManaCost) {
					if (
						veil.HasBehavior(
							DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET
						)
					) {
						castTarget(hero, veil, enemy)
					} else {
						castNoTarget(hero, veil)
					}
					castTarget(hero, bolt, enemy)
					ksSleeper.Sleep(
						GameState.InputLag * 1000 + bolt.CastPoint * 1000 + 150
					)
					return true
				}
			}

			if (isBoltReady && isArcReady && bolt && arc && dist <= 700) {
				const totalRaw = getBoltDamage(hero, enemy) + getArcDamage(hero, enemy)
				const totalDmg = getEffectiveDamage(hero, enemy, totalRaw)
				if (enemy.HP <= totalDmg && hero.Mana >= bolt.ManaCost + arc.ManaCost) {
					castTarget(hero, bolt, enemy)
					castTarget(hero, arc, enemy)
					ksSleeper.Sleep(
						GameState.InputLag * 1000 + bolt.CastPoint * 1000 + 200
					)
					return true
				}
			}
		}
	}

	const isManualWrathPressed = ksWrathCustomKey.isPressed
	if (
		isWrathReady &&
		wrath &&
		(ksSkillsSelector.IsEnabled("zuus_thundergods_wrath") || isManualWrathPressed)
	) {
		let killableCount = 0
		const allEnemies = EntityManager.GetEntitiesByClass(Hero).filter(
			enemy =>
				enemy.IsValid &&
				enemy.IsAlive &&
				enemy.IsEnemy(hero) &&
				!enemy.IsIllusion &&
				!isImmuneOrInvulnerable(enemy) &&
				(ksWrathCheckInvisible.value || enemy.IsVisible)
		)

		for (const enemy of allEnemies) {
			if (isEnemyUnderActiveNimbus(enemy)) {
				continue
			}
			const damage = getEffectiveDamage(hero, enemy, getWrathDamage(hero, enemy))
			if (enemy.HP <= damage) {
				killableCount++
			}
		}

		if (
			killableCount >= ksWrathMinEnemies.value ||
			(isManualWrathPressed && killableCount > 0)
		) {
			castNoTarget(hero, wrath)
			lastWrathCastTime = GameState.RawGameTime
			ksSleeper.Sleep(GameState.InputLag * 1000 + wrath.CastPoint * 1000 + 500)
			return true
		}
	}

	if (
		ksGlobalPriority.SelectedID === 1 &&
		isNimbusReady &&
		nimbus &&
		(!ksAntiOverkill.value || GameState.RawGameTime - lastWrathCastTime >= 2.0)
	) {
		for (const enemy of enemies) {
			if (!enemy.IsVisible || isEnemyUnderActiveNimbus(enemy)) {
				continue
			}
			const damage = getEffectiveDamage(hero, enemy, getNimbusDamage(hero, enemy))
			if (enemy.HP <= damage) {
				castPosition(hero, nimbus, enemy.Position)
				activeNimbusCastList.push({
					position: enemy.Position.Clone(),
					expireTime: GameState.RawGameTime + 3.0,
					targetIndex: enemy.Index
				})
				ksSleeper.Sleep(GameState.InputLag * 1000 + nimbus.CastPoint * 1000 + 400)
				return true
			}
		}
	}

	return false
}

function handleNimbusInterrupter(hero: Hero): boolean {
	const nimbus = getNimbusAbility(hero)
	const nimbusCost = nimbus && nimbus.ManaCost > 0 ? nimbus.ManaCost : 325
	if (!nimbus || nimbus.Cooldown > 0.1 || hero.Mana < nimbusCost) {
		return false
	}

	const enemies = EntityManager.GetEntitiesByClass(Hero).filter(
		enemy =>
			enemy.IsValid && enemy.IsAlive && enemy.IsEnemy(hero) && !enemy.IsIllusion
	)

	for (const enemy of enemies) {
		if (isSpellImmuneOrUninterruptible(enemy)) {
			continue
		}

		const hasTpBuff = enemy.Buffs.some(
			buff =>
				buff.Name === "modifier_teleporting" ||
				buff.Name === "modifier_teleporting_tinker" ||
				buff.Name === "modifier_furion_teleport_shield"
		)
		const isTp = hasTpBuff || (enemy.TPStartPosition && enemy.TPStartPosition.IsValid)
		const isTwinGate = enemy.Buffs.some(
			buff => buff.Name === "modifier_twin_gate_portal_warp"
		)
		const isChannelingSpell = enemy.IsChanneling && !isTp && !isTwinGate

		if (!isTp && !isTwinGate && !isChannelingSpell) {
			continue
		}

		const castPos =
			enemy.TPStartPosition && enemy.TPStartPosition.IsValid
				? enemy.TPStartPosition
				: enemy.Position
		if (!castPos || !castPos.IsValid) {
			continue
		}

		if (!enemy.IsVisible) {
			if ((isTp || enemy.IsChanneling) && nimbusInterruptFogTeleport.value) {
				castPosition(hero, nimbus, castPos)
				activeNimbusCastList.push({
					position: castPos.Clone(),
					expireTime: GameState.RawGameTime + 3.0,
					targetIndex: enemy.Index
				})
				interrupterSleeper.Sleep(
					GameState.InputLag * 1000 + nimbus.CastPoint * 1000 + 250
				)
				return true
			}
			continue
		}

		if (
			(isTp && nimbusInterruptTeleport.value) ||
			(isTwinGate && nimbusInterruptTwinGate.value) ||
			(isChannelingSpell && nimbusInterruptSpells.value)
		) {
			castPosition(hero, nimbus, castPos)
			activeNimbusCastList.push({
				position: castPos.Clone(),
				expireTime: GameState.RawGameTime + 3.0,
				targetIndex: enemy.Index
			})
			interrupterSleeper.Sleep(
				GameState.InputLag * 1000 + nimbus.CastPoint * 1000 + 250
			)
			return true
		}
	}

	return false
}

function handleDefensiveJump(hero: Hero): boolean {
	const jump = hero.GetAbilityByName("zuus_heavenly_jump")
	if (
		!jump ||
		!jump.IsValid ||
		jump.Level === 0 ||
		jump.Cooldown > 0.1 ||
		hero.Mana < jump.ManaCost
	) {
		return false
	}

	const heroHpPct = (hero.HP / hero.MaxHP) * 100
	if (heroHpPct > autoJumpHpThreshold.value) {
		return false
	}

	const triggerRange = autoJumpEnemyRange.value
	const nearbyEnemy = EntityManager.GetEntitiesByClass(Hero).find(
		enemy =>
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			!enemy.IsIllusion &&
			hero.Distance2D(enemy) <= triggerRange
	)

	if (nearbyEnemy) {
		castNoTarget(hero, jump)
		autoJumpSleeper.Sleep(GameState.InputLag * 1000 + jump.CastPoint * 1000 + 300)
		return true
	}

	return false
}

function handleAutoQ(hero: Hero): boolean {
	const arc = hero.GetAbilityByName("zuus_arc_lightning")
	if (
		!arc ||
		!arc.IsValid ||
		arc.Level === 0 ||
		arc.Cooldown > 0.1 ||
		hero.Mana < arc.ManaCost
	) {
		return false
	}

	const manaPct = (hero.Mana / hero.MaxMana) * 100
	if (manaPct < autoQMinManaPct.value) {
		return false
	}

	const arcRange = (arc.CastRange > 0 ? arc.CastRange : 850) + 100

	if (autoQMode.SelectedID === 1) {
		const creeps = EntityManager.GetEntitiesByClass(Creep).filter(
			creep =>
				creep.IsValid &&
				creep.IsAlive &&
				creep.IsVisible &&
				creep.IsEnemy(hero) &&
				hero.Distance2D(creep) <= arcRange
		)

		for (const creep of creeps) {
			const damage = getEffectiveDamage(hero, creep, arc.GetRawDamage(creep))
			if (creep.HP <= damage) {
				castTarget(hero, arc, creep)
				autoQSleeper.Sleep(GameState.InputLag * 1000 + arc.CastPoint * 1000 + 150)
				return true
			}
		}
	}

	const targetHero = EntityManager.GetEntitiesByClass(Hero).find(
		enemy =>
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			!enemy.IsIllusion &&
			hero.Distance2D(enemy) <= arcRange
	)

	if (targetHero && !isImmuneOrInvulnerable(targetHero)) {
		castTarget(hero, arc, targetHero)
		autoQSleeper.Sleep(GameState.InputLag * 1000 + arc.CastPoint * 1000 + 150)
		return true
	}

	return false
}

function drawKillableEnemiesHUD(hero: Hero): void {
	const wrath = hero.GetAbilityByName("zuus_thundergods_wrath")
	const bolt = hero.GetAbilityByName("zuus_lightning_bolt")
	const arc = hero.GetAbilityByName("zuus_arc_lightning")
	const nimbus = getNimbusAbility(hero)

	const isWrathReady =
		wrath &&
		wrath.IsValid &&
		wrath.Level > 0 &&
		wrath.Cooldown <= 0.1 &&
		hero.Mana >= wrath.ManaCost
	const isBoltReady =
		bolt &&
		bolt.IsValid &&
		bolt.Level > 0 &&
		bolt.Cooldown <= 0.1 &&
		hero.Mana >= bolt.ManaCost
	const isArcReady =
		arc &&
		arc.IsValid &&
		arc.Level > 0 &&
		arc.Cooldown <= 0.1 &&
		hero.Mana >= arc.ManaCost
	const nimbusCost = nimbus && nimbus.ManaCost > 0 ? nimbus.ManaCost : 325
	const isNimbusReady = nimbus && nimbus.Cooldown <= 0.1 && hero.Mana >= nimbusCost

	const enemies = EntityManager.GetEntitiesByClass(Hero).filter(
		enemy =>
			enemy.IsValid && enemy.IsAlive && enemy.IsEnemy(hero) && !enemy.IsIllusion
	)

	const lines: PanelTextLine[] = []
	for (const enemy of enemies) {
		const wrathDmg = getEffectiveDamage(hero, enemy, getWrathDamage(hero, enemy))
		const boltDmg = getEffectiveDamage(hero, enemy, getBoltDamage(hero, enemy))
		const arcDmg = getEffectiveDamage(hero, enemy, getArcDamage(hero, enemy))
		const nimbusDmg = getEffectiveDamage(hero, enemy, getNimbusDamage(hero, enemy))

		const canWrathKill = Boolean(isWrathReady && enemy.HP <= wrathDmg)
		const canNimbusKill = Boolean(isNimbusReady && enemy.HP <= nimbusDmg)
		const canBoltKill = Boolean(isBoltReady && enemy.HP <= boltDmg)
		const canArcKill = Boolean(isArcReady && enemy.HP <= arcDmg)

		if (canWrathKill || canNimbusKill || canBoltKill || canArcKill) {
			const tags: string[] = []
			if (canWrathKill) {
				tags.push("[R KILLABLE]")
			}
			if (canNimbusKill) {
				tags.push("[NIMBUS KILLABLE]")
			}
			if (canBoltKill) {
				tags.push("[W KILLABLE]")
			}
			if (canArcKill) {
				tags.push("[Q KILLABLE]")
			}

			lines.push({
				text: `${enemy.Name.replace("npc_dota_hero_", "")}: HP ${Math.round(enemy.HP)} | ${tags.join(" ")}`,
				size: 13,
				weight: 500,
				color: canWrathKill
					? wrathKillColor
					: canNimbusKill
						? nimbusKillColor
						: boltKillColor
			})
		}
	}

	if (lines.length > 0) {
		drawTextPanel(canvas, 20, 178, lines, {
			bgColor: killBgColor,
			padX: 6,
			padY: 4,
			lineGap: 4,
			minWidth: 340
		})
	}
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

EventsSDK.on("UnitPortalChanged", (portal: UnitPortalData) => {
	if (
		!State.value ||
		!comboEnabled.value ||
		!enableNimbusInterrupter.value ||
		!nimbusInterruptTeleport.value ||
		ExecuteOrder.DisableHumanizer ||
		!hasLocalHero() ||
		interrupterSleeper.Sleeping
	) {
		return
	}

	const hero = LocalPlayer?.Hero
	if (
		!hero ||
		!hero.IsValid ||
		!hero.IsAlive ||
		hero.IsChanneling ||
		hero.IsStunned ||
		hero.IsSilenced ||
		hero.IsHexed
	) {
		return
	}

	const caster = portal.Caster
	if (
		!caster ||
		!caster.IsValid ||
		!caster.IsAlive ||
		!caster.IsEnemy(hero) ||
		caster.IsIllusion
	) {
		return
	}

	const startPos = portal.StartPosition
	if (!startPos || !startPos.IsValid) {
		return
	}

	if (caster instanceof Hero && isSpellImmuneOrUninterruptible(caster)) {
		return
	}

	if (!caster.IsVisible && !nimbusInterruptFogTeleport.value) {
		return
	}

	const nimbus = getNimbusAbility(hero)
	const nimbusManaCost = nimbus && nimbus.ManaCost > 0 ? nimbus.ManaCost : 325
	if (!nimbus || nimbus.Cooldown > 0.1 || hero.Mana < nimbusManaCost) {
		return
	}

	castPosition(hero, nimbus, startPos)
	activeNimbusCastList.push({
		position: startPos.Clone(),
		expireTime: GameState.RawGameTime + 3.0,
		targetIndex: caster.Index
	})
	interrupterSleeper.Sleep(GameState.InputLag * 1000 + nimbus.CastPoint * 1000 + 250)
})

EventsSDK.on("PostDataUpdate", (delta: number) => {
	if (!State.value || delta === 0 || !hasLocalHero() || ExecuteOrder.DisableHumanizer) {
		return
	}

	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
		ksSleeper.ResetTimer()
		interrupterSleeper.ResetTimer()
		autoQSleeper.ResetTimer()
		autoJumpSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		lockedTarget = undefined
		return
	}

	if (hero.IsChanneling || hero.IsStunned || hero.IsSilenced || hero.IsHexed) {
		return
	}

	if (
		enableNimbusInterrupter.value &&
		!interrupterSleeper.Sleeping &&
		handleNimbusInterrupter(hero)
	) {
		return
	}

	if (enableKS.value && !ksSleeper.Sleeping && handleKillSteal(hero)) {
		return
	}

	if (enableAutoJump.value && !autoJumpSleeper.Sleeping && handleDefensiveJump(hero)) {
		return
	}

	if (
		enableAutoQ.value &&
		autoQKey.isPressed &&
		!autoQSleeper.Sleeping &&
		handleAutoQ(hero)
	) {
		return
	}

	if (!comboKey.isPressed) {
		lockedTarget = undefined
		return
	}

	handleMainCombo(hero)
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
	hasDrawnCanvas = true

	if (showTargetCircle.value) {
		const target = lockedTarget ?? getTarget(hero)
		if (target && target.IsValid && target.IsAlive && target.IsVisible) {
			drawWorldCircle(canvas, target.Position, 45, targetCircleColor, 2)
		}
	}

	if (showKillableHUD.value) {
		drawKillableEnemiesHUD(hero)
	}

	if (showStatusHUD.value) {
		const comboPressed = comboKey.isPressed
		const keyLabel = comboKey.assignedKeyStr || "None"
		const statusLines: PanelTextLine[] = [
			{ text: "Zeus Combo", size: 14, weight: 600, color: hudTitleColor },
			{
				text: `Combo: [${keyLabel}] ${comboPressed ? "ACTIVE" : "READY"}`,
				size: 12,
				weight: 400,
				color: comboPressed ? hudActiveColor : hudReadyColor
			},
			{
				text: `Auto KS: ${enableKS.value ? "ON" : "OFF"} | Interrupter: ${enableNimbusInterrupter.value ? "ON" : "OFF"}`,
				size: 11,
				weight: 400,
				color: hudInfoColor
			},
			{
				text: `Target: ${lockedTarget ? lockedTarget.Name.replace("npc_dota_hero_", "") : "None"}`,
				size: 11,
				weight: 400,
				color: hudTargetColor
			}
		]
		drawDraggableTextPanel(canvas, statusHudDrag, statusLines, {
			bgColor: hudBgColor,
			borderColor: hudBorderColor,
			borderWidth: 1.5,
			padX: 10,
			padY: 8,
			lineGap: 4,
			minWidth: 180
		})
	}
})
