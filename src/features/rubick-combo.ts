import { addHeroComboNode, State } from "../menu"
import { claimOrder, hasOrderBeenIssued } from "../utils/coordination"
import { executeOrbwalk } from "../utils/orbwalker"

const NATIVE_SPELLS = new Set([
	"rubick_telekinesis",
	"rubick_telekinesis_land",
	"rubick_telekinesis_land_self",
	"rubick_fade_bolt",
	"rubick_empty1",
	"rubick_empty2",
	"rubick_spell_steal",
	"rubick_hidden1",
	"rubick_hidden2",
	"rubick_hidden3",
	"rubick_arcane_supremacy",
	"rubick_might_and_magus",
	"rubick_null_field",
	"rubick_curiosity",
	"generic_hidden",
	"attribute_bonus"
])

const IGNORED_SYSTEM_SPELLS = new Set([
	"ability_base",
	"ability_capture",
	"ability_lamp_use",
	"ability_pluck_famango",
	"high_five",
	"plus_high_five",
	"twin_gate_portal_warp"
])

const SKIP_AUTO_SUB_SPELLS = new Set([
	"puck_ethereal_jaunt",
	"shredder_return_chakram",
	"shredder_return_chakram_2",
	"kunkka_return",
	"elder_titan_return_spirit",
	"ancient_apparition_ice_blast_release",
	"keeper_of_the_light_illuminate_end",
	"keeper_of_the_light_spirit_form_illuminate_end",
	"bane_nightmare_end",
	"phoenix_sun_ray_stop",
	"phoenix_icarus_dive_stop",
	"shadow_demon_shadow_poison_release",
	"morphling_morph_replicate",
	"wisp_tether_break",
	"spectre_reality",
	"rubick_telekinesis_land",
	"rubick_telekinesis_land_self"
])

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
	"item_black_king_bar"
]

const STUN_SPELLS = new Set([
	"lion_impale",
	"lion_voodoo",
	"shadow_shaman_voodoo",
	"shadow_shaman_shackles",
	"dragon_knight_dragon_tail",
	"sven_storm_bolt",
	"skeleton_king_hellfire_blast",
	"chaos_knight_chaos_bolt",
	"vengefulspirit_magic_missile",
	"ogre_magi_fireblast",
	"ogre_magi_unrefined_fireblast",
	"witch_doctor_paralyzing_cask",
	"alchemist_unstable_concoction_throw",
	"bane_nightmare",
	"bane_fiends_grip",
	"batrider_flaming_lasso",
	"pudge_dismember",
	"primal_beast_pulverize",
	"primal_beast_onslaught",
	"beastmaster_primal_roar",
	"necrolyte_reapers_scythe",
	"spirit_breaker_nether_strike",
	"spirit_breaker_charge_of_darkness",
	"tusk_walrus_punch",
	"tusk_walrus_kick",
	"winter_wyvern_winters_curse",
	"windrunner_shackleshot",
	"mirana_arrow",
	"morphling_adaptive_strike_str",
	"storm_spirit_electric_vortex",
	"lich_sinister_gaze",
	"muerta_dead_shot",
	"nyx_assassin_impale",
	"nyx_assassin_spiked_carapace",
	"hoodwink_bushwhack",
	"marci_grapple",
	"marci_dispose",
	"kez_grappling_claw",
	"kez_echo_slash",
	"ringmaster_tame_the_beasts",
	"ringmaster_wheel",
	"tiny_avalanche",
	"slardar_slithereen_crush",
	"centaur_hoof_stomp",
	"earthshaker_fissure",
	"earthshaker_enchant_totem",
	"earthshaker_aftershock",
	"sandking_burrowstrike",
	"tidehunter_ravage",
	"enigma_black_hole",
	"magnus_reverse_polarity",
	"magnus_skewer",
	"treant_overgrowth",
	"jakiro_ice_path",
	"lina_light_strike_array",
	"leshrac_split_earth",
	"dark_willow_cursed_crown",
	"mars_spear",
	"mars_arena_of_blood",
	"rattletrap_hookshot",
	"earth_spirit_boulder_smash",
	"earth_spirit_rolling_boulder",
	"void_spirit_aether_remnant",
	"dawnbreaker_fire_wreath",
	"dawnbreaker_starbreaker",
	"elder_titan_echo_stomp",
	"kunkka_torrent",
	"kunkka_ghostship",
	"monkey_king_boundless_strike",
	"puck_dream_coil",
	"faceless_void_chronosphere",
	"snapfire_firesnap_cookie",
	"invoker_tornado",
	"obsidian_destroyer_astral_imprisonment",
	"shadow_demon_disruption",
	"brewmaster_primal_split"
])

const heroNode = addHeroComboNode("Rubick Combo", "npc_dota_hero_rubick", 0)
heroNode.IconTint = false
heroNode.IconAspectRatio = 1

const comboEnabled = heroNode.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Rubick combo script",
	-1
)
const comboKey = heroNode.AddKeybind("Combo Key", "D", "Hold to execute Rubick combo")
const comboRadius = heroNode.AddSlider("Target Search Radius", 800, 300, 1500)
const lockTargetEnabled = heroNode.AddToggle(
	"Lock Target During Combo",
	true,
	"Locks onto a single target hero when holding the combo key"
)

const itemsNode = heroNode.AddNode("Items Integration")
const itemsSelector = itemsNode.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, true])),
	"Enable or disable items for Rubick combo"
)
const blinkMode = itemsNode.AddDropdown(
	"Blink Dagger Usage",
	["Blink Directly to Target", "Blink Max Range Towards Target", "Disabled"],
	0,
	"How Blink Dagger initiates on the target"
)

const telekinesisNode = heroNode.AddNode("Telekinesis Land Options")
const telekinesisLandMode = telekinesisNode.AddDropdown(
	"Telekinesis Land Direction",
	[
		"Pull Towards Rubick / Allies",
		"Throw Towards Nearest Enemy (AoE Stun)",
		"Towards Cursor",
		"Disabled"
	],
	0,
	"Where to drop the lifted enemy with Telekinesis Land"
)

const smartOrbWalkEnabled = heroNode.AddToggle(
	"Enable Smart Orb Walk",
	true,
	"Follow moving targets by cancelling attack backswing"
)
const smartOrbWalkDistancePct = heroNode.AddSlider(
	"Orb Walk Safe Distance %",
	80,
	10,
	100,
	0,
	"Target distance percentage of attack range to maintain during Orb Walk"
)
const smartOrbWalkStopCancel = heroNode.AddToggle(
	"Stop-to-Cancel Backswing",
	false,
	"Use STOP before moving during backswing cancel for crisper animation break"
)

const AUTO_STEAL_MODES = ["Hold until used", "Priority Replace", "Always Steal"]

interface EnemyStealSpellInfo {
	name: string
	texture: string
}

interface EnemyStealGroup {
	heroIndex: number
	heroName: string
	heroTexture: string
	spells: EnemyStealSpellInfo[]
}

interface HudSpellBox {
	spellName: string
	texture: string
	x: number
	y: number
	size: number
	selected: boolean
	priorityIndex: number
}

interface HudHeroRow {
	heroTexture: string
	iconX: number
	iconY: number
	iconSize: number
	spells: HudSpellBox[]
}

const autoStealNode = heroNode.AddNode("Auto Steal Spells (Background)")
autoStealNode.SortNodes = false
const autoStealEnabled = autoStealNode.AddToggle("Enabled", true)
const autoStealMode = autoStealNode.AddDropdown(
	"Steal Mode",
	AUTO_STEAL_MODES,
	0,
	"Hold until used: keeps chosen spell until spent; Priority Replace: steals higher priority spell anytime; Always Steal: steals any selected spell not currently held"
)
const autoStealWhileInvis = autoStealNode.AddToggle(
	"Steal While Invisible",
	false,
	"Allow Auto Steal to cast Spell Steal while Rubick is invisible"
)
const autoStealGrid = autoStealNode.AddDynamicImageSelector(
	"Selected Auto-Steal Spells (Priority)",
	[],
	new Map(),
	false,
	"Starts empty. Pick spells from enemy rows on HUD or add here; leftmost = highest priority"
)
const clearAutoStealBtn = autoStealNode.AddButton(
	"Clear Selected Spells",
	"Clear all selected spells from the Auto-Steal list"
)
clearAutoStealBtn.OnValue(() => {
	autoStealGrid.values = []
	autoStealGrid.enabledValues = new Map()
})

const autoStealHudNode = autoStealNode.AddNode("Floating HUD Panel")
const autoStealHudEnabled = autoStealHudNode.AddToggle("Show HUD Panel", true)
const autoStealHudKey = autoStealHudNode.AddKeybind(
	"Toggle HUD Key",
	"None",
	"Key to toggle HUD panel visibility"
)
const autoStealHudX = autoStealHudNode.AddSlider("HUD Position X", 400, 0, 2500)
const autoStealHudY = autoStealHudNode.AddSlider("HUD Position Y", 200, 0, 2500)
const autoStealHudIconSize = autoStealHudNode.AddSlider("HUD Icon Size", 36, 24, 64)

const autoCastNode = heroNode.AddNode("Stolen Spells Auto-Cast")
const autoCastGrid = autoCastNode.AddDynamicImageSelector("Spells", [], new Map(), true)
const waitBeforeChainStun = autoCastNode.AddToggle(
	"Avoid Stun Overlap (Chain Disables)",
	false,
	"Wait for current stun or Telekinesis lift before casting another disable spell"
)

const hudOffsetNode = heroNode.AddNode("HUD Adjustments (Resolution Fix)")
const hudOffsetX = hudOffsetNode.AddSlider("X Offset", 0, -100, 100)
const hudOffsetY = hudOffsetNode.AddSlider("Y Offset", 0, -100, 100)
const hudSizeW = hudOffsetNode.AddSlider("Width Offset", 0, -50, 50)
const hudSizeH = hudOffsetNode.AddSlider("Height Offset", 0, -50, 50)

const comboSequenceGrid = heroNode.AddDynamicImageSelector(
	"Skill Order",
	["rubick_telekinesis", "rubick_fade_bolt"],
	new Map([
		["rubick_telekinesis", true],
		["rubick_fade_bolt", true]
	]),
	true
)
for (const spell of ["rubick_telekinesis", "rubick_fade_bolt"]) {
	if (!comboSequenceGrid.values.includes(spell)) {
		comboSequenceGrid.AddImage(spell, true)
	}
}

const rubickOwner = new OrderOwner("mm44x-aio:rubick")
const stolenPredOut = new PredictionOutput()
const rubickItemPredOut = new PredictionOutput()

const sleeper = new TickSleeper()
const stealSleeper = new TickSleeper()
const pSDK = new ParticlesSDK()
const canvas = new MenuSDK.Canvas("mm44x-aio:rubick-combo", MenuSDK.EPanelLayer.Screen)

let isDraggingHud = false
let dragOffsetX = 0
let dragOffsetY = 0
let pressedSelectedSpell: Nullable<string>
let dragStartX = 0
let dragStartY = 0
let isDraggingSelectedSpell = false
let lockedTarget: Nullable<Hero>
let landOrderedAt = 0

let enemyStealGroups: EnemyStealGroup[] = []
let lastEnemyGroupsKey = ""

const hudSelectedBoxes: HudSpellBox[] = []
const hudEnemyRows: HudHeroRow[] = []
let hudPanelW = 280
let hudPanelH = 120
const hudHeaderH = 32
let hudRubickIconX = 0
let hudRubickIconY = 0
let hudHeroIconSize = 24
let hudDividerY = 0
let hudToggleX = 0
let hudToggleY = 0
const hudToggleW = 34
const hudToggleH = 18
let hudModeX = 0
let hudModeY = 0
let hudModeW = 96
const hudModeH = 22
let hudHelpX = 0
let hudHelpY = 0
const hudHelpSize = 20
let hudEmptyHintX = 0
let hudEmptyHintY = 0

const rubickHeroTexture = ImageData.GetHeroTexture("npc_dota_hero_rubick", true)

const transparentColor = new Color(0, 0, 0, 0)
const cardBgColor = new Color(28, 33, 41, 240)
const cardBorderColor = new Color(60, 68, 82, 225)
const hudHeaderBgColor = new Color(34, 40, 50, 245)
const dividerColor = new Color(54, 62, 76, 190)
const toggleOnColor = new Color(145, 112, 255, 255)
const toggleOffColor = new Color(75, 82, 95, 255)
const pillBgColor = new Color(46, 53, 66, 245)
const pillBorderColor = new Color(78, 88, 106, 225)
const headerBgColor = Color.Black.SetA(200)
const selectedSpellBorder = new Color(145, 112, 255, 235)
const unselectedSpellBorder = new Color(45, 51, 63, 210)
const unselectedSpellTint = new Color(175, 180, 190, 190)
const heartBadgeBg = new Color(22, 26, 33, 235)
const heartBadgeBorder = new Color(72, 80, 96, 220)
const heartColor = new Color(235, 78, 92, 255)
const mutedTextColor = new Color(142, 150, 165, 220)
const autoLabelBgColor = Color.Black.SetA(180)
const targetRingColor = new Color(0, 255, 120, 220)

const drawVecPos = new Vector2(0, 0)
const drawVecSize = new Vector2(0, 0)
const drawTextVec = new Vector2(0, 0)
const drawBadgePos = new Vector2(0, 0)
const drawBadgeSize = new Vector2(0, 0)
const drawCirclePos = new Vector2(0, 0)
const drawCircleSize = new Vector2(0, 0)
const drawDragPos = new Vector2(0, 0)
const drawDragSize = new Vector2(0, 0)

function syncHiddenGridValues(
	grid: MenuSDK.ImageSelector,
	visibleNames: ReadonlySet<string>
): void {
	const vals = grid.values
	const prevHidden = grid.HiddenValues
	let expectedHiddenCount = 0
	let changed = prevHidden === undefined

	for (let i = 0, end = vals.length; i < end; i++) {
		const name = vals[i]
		const shouldHide = !visibleNames.has(name)
		if (shouldHide) {
			expectedHiddenCount++
		}
		if (prevHidden !== undefined && prevHidden.has(name) !== shouldHide) {
			changed = true
		}
	}
	if (!changed && prevHidden !== undefined && prevHidden.size === expectedHiddenCount) {
		return
	}

	const hidden = new Set<string>()
	for (let i = 0, end = vals.length; i < end; i++) {
		const name = vals[i]
		if (!visibleNames.has(name)) {
			hidden.add(name)
		}
	}
	grid.HiddenValues = hidden
}

let hasDrawnCanvas = false

function clearCanvasIfDrawn(): void {
	if (hasDrawnCanvas) {
		hasDrawnCanvas = false
		canvas.Clear()
	}
}

function clearComboRuntime(): void {
	sleeper.ResetTimer()
	stealSleeper.ResetTimer()
	isDraggingHud = false
	pressedSelectedSpell = undefined
	isDraggingSelectedSpell = false
	lockedTarget = undefined
	landOrderedAt = 0
	hasDrawnCanvas = false
	OrderPolicy.Release(rubickOwner)
	pSDK.DestroyAll()
	canvas.Clear()
}

function resetState(): void {
	clearComboRuntime()
	enemyStealGroups = []
	lastEnemyGroupsKey = ""
	autoStealGrid.HiddenValues = new Set(autoStealGrid.values)
	autoCastGrid.HiddenValues = new Set(autoCastGrid.values)
}

function hasLocalHero(): boolean {
	const hero = LocalPlayer?.Hero
	return Boolean(hero && hero.IsValid && hero.Name === "npc_dota_hero_rubick")
}

function getSelectedAutoStealSpells(): string[] {
	const result: string[] = []
	const vals = autoStealGrid.values
	for (let i = 0, end = vals.length; i < end; i++) {
		const name = vals[i]
		if (autoStealGrid.IsEnabled(name)) {
			result.push(name)
		}
	}
	return result.sort(
		(a, b) => autoStealGrid.GetPriority(a) - autoStealGrid.GetPriority(b)
	)
}

function toggleAutoStealSpell(spellName: string): void {
	if (autoStealGrid.values.includes(spellName)) {
		if (autoStealGrid.IsEnabled(spellName)) {
			autoStealGrid.RemoveImage(spellName)
		} else {
			autoStealGrid.SetEnabled(spellName, true)
		}
	} else {
		autoStealGrid.AddImage(spellName, true)
	}
}

function pointInRect(
	mx: number,
	my: number,
	x: number,
	y: number,
	w: number,
	h: number
): boolean {
	return mx >= x && mx <= x + w && my >= y && my <= y + h
}

function computeAutoStealHudLayout(): void {
	const panelX = autoStealHudX.value
	const panelY = autoStealHudY.value
	const iconSize = autoStealHudIconSize.value
	const cols = 6
	const pad = 10
	const gap = 5
	const rowGap = 8

	hudHeroIconSize = Math.max(22, Math.round(iconSize * 0.72))
	const heroColW = hudHeroIconSize + 10
	const gridW = cols * iconSize + (cols - 1) * gap
	hudPanelW = Math.max(270, pad * 2 + heroColW + gridW)

	hudToggleX = panelX + pad
	hudToggleY = panelY + Math.round((hudHeaderH - hudToggleH) / 2)

	hudHelpX = panelX + hudPanelW - pad - hudHelpSize
	hudHelpY = panelY + Math.round((hudHeaderH - hudHelpSize) / 2)

	const modeText = AUTO_STEAL_MODES[autoStealMode.SelectedID] ?? AUTO_STEAL_MODES[0]
	const modeTextSize = MenuSDK.TextSize(modeText, { size: 11, weight: 600 })
	hudModeW = Math.max(76, Math.round(modeTextSize.x) + 16)
	hudModeX = hudHelpX - 6 - hudModeW
	hudModeY = panelY + Math.round((hudHeaderH - hudModeH) / 2)

	const gridStartX = panelX + pad + heroColW
	let curY = panelY + hudHeaderH + 8
	hudRubickIconX = panelX + pad
	hudRubickIconY = curY + Math.round((iconSize - hudHeroIconSize) / 2)

	const selectedSpells = getSelectedAutoStealSpells()
	const selectedSet = new Set(selectedSpells)
	const prioMap = new Map<string, number>()
	for (let i = 0; i < selectedSpells.length; i++) {
		prioMap.set(selectedSpells[i], i + 1)
	}

	hudSelectedBoxes.length = 0
	if (selectedSpells.length === 0) {
		hudEmptyHintX = gridStartX
		hudEmptyHintY = curY + Math.round((iconSize - 12) / 2)
		curY += iconSize
	} else {
		const selectedRows = Math.ceil(selectedSpells.length / cols)
		for (let i = 0; i < selectedSpells.length; i++) {
			const spellName = selectedSpells[i]
			const col = i % cols
			const row = Math.floor(i / cols)
			hudSelectedBoxes.push({
				spellName,
				texture: ImageData.GetSpellTexture(spellName),
				x: gridStartX + col * (iconSize + gap),
				y: curY + row * (iconSize + gap),
				size: iconSize,
				selected: true,
				priorityIndex: i + 1
			})
		}
		curY += selectedRows * iconSize + (selectedRows - 1) * gap
	}

	curY += 8
	hudDividerY = curY
	curY += 9

	hudEnemyRows.length = 0
	if (enemyStealGroups.length === 0) {
		curY += 26
	} else {
		for (let g = 0; g < enemyStealGroups.length; g++) {
			const group = enemyStealGroups[g]
			const boxes: HudSpellBox[] = []
			const spellCount = group.spells.length
			const spellRows = Math.max(1, Math.ceil(spellCount / cols))

			for (let s = 0; s < spellCount; s++) {
				const sp = group.spells[s]
				const col = s % cols
				const row = Math.floor(s / cols)
				const prio = prioMap.get(sp.name) ?? 0
				boxes.push({
					spellName: sp.name,
					texture: sp.texture,
					x: gridStartX + col * (iconSize + gap),
					y: curY + row * (iconSize + gap),
					size: iconSize,
					selected: selectedSet.has(sp.name),
					priorityIndex: prio
				})
			}

			hudEnemyRows.push({
				heroTexture: group.heroTexture,
				iconX: panelX + pad,
				iconY: curY + Math.round((iconSize - hudHeroIconSize) / 2),
				iconSize: hudHeroIconSize,
				spells: boxes
			})

			curY += spellRows * iconSize + (spellRows - 1) * gap + rowGap
		}
		curY -= rowGap
	}

	hudPanelH = curY - panelY + pad
}

function isAbilityVisibleOnHUD(abil: Nullable<Ability>): abil is Ability {
	return abil !== undefined && abil.IsValid && !abil.IsHidden && abil.ShouldBeDrawable
}

function getAdjustedRect(rect: Rectangle): Rectangle {
	const adjusted = rect.Clone()
	const ox = hudOffsetX.value
	const oy = hudOffsetY.value
	const ow = hudSizeW.value
	const oh = hudSizeH.value

	adjusted.pos1.x += ox
	adjusted.pos1.y += oy
	adjusted.pos2.x += ox + ow
	adjusted.pos2.y += oy + oh

	return adjusted
}

function getItem(hero: Hero, baseName: string): Nullable<Item> {
	for (const item of hero.Items) {
		if (item && item.IsValid && item.Name.startsWith(baseName)) {
			return item
		}
	}
	return undefined
}

function canIssueRubickOrder(hero: Hero): boolean {
	return (
		!hasOrderBeenIssued() &&
		OrderPolicy.YieldOf(hero, rubickOwner) === EOrderYield.None
	)
}

function sleepCastDuration(hero: Hero, ability: Ability, target: Vector3 | Entity): void {
	const dispatchDelay = ExecuteOrder.EstimateDispatchDelay(
		target,
		EOrderPriority.Cast,
		false,
		hero
	)
	const turnWait =
		target instanceof Entity
			? hero.GetTurnTime(target.Position)
			: hero.GetTurnTime(target)
	const totalSec = dispatchDelay + turnWait + ability.CastDelay + 0.12
	sleeper.Sleep(totalSec * 1000)
}

function executeTelekinesisLand(hero: Hero, target: Hero): boolean {
	const landAbil = hero.GetAbilityByName("rubick_telekinesis_land")
	if (!landAbil || !landAbil.IsValid || landAbil.IsHidden || !landAbil.CanBeCasted()) {
		landOrderedAt = 0
		return false
	}

	const now = GameState.RawGameTime
	if (
		landOrderedAt > 0 &&
		(now - landOrderedAt < 0.35 ||
			(landAbil instanceof rubick_telekinesis_land &&
				landAbil.TookSince(landOrderedAt)))
	) {
		return false
	}

	const mode = telekinesisLandMode.SelectedID
	if (mode === 3) {
		return false
	}

	const telekinesis = hero.GetAbilityByName("rubick_telekinesis")
	const throwDist =
		telekinesis instanceof rubick_telekinesis && telekinesis.MaxLandDistance > 0
			? telekinesis.MaxLandDistance
			: 350

	let landPos: Nullable<Vector3>

	if (mode === 0) {
		const dir = hero.Position.Subtract(target.Position)
		dir.z = 0
		if (!dir.IsZero()) {
			dir.Normalize()
			landPos = target.Position.Add(dir.MultiplyScalar(throwDist))
		} else {
			landPos = hero.Position.Clone()
		}
	} else if (mode === 1) {
		let nearestOtherEnemy: Nullable<Hero>
		let minDist = Infinity
		const heroes = EntityManager.GetEntitiesByClass(Hero)
		for (let i = 0, end = heroes.length; i < end; i++) {
			const other = heroes[i]
			if (
				other.IsValid &&
				other.IsAlive &&
				other.IsVisible &&
				other.IsEnemy(hero) &&
				other !== target &&
				!other.IsIllusion
			) {
				const dist = target.Distance2D(other)
				if (dist < 600 && dist < minDist) {
					minDist = dist
					nearestOtherEnemy = other
				}
			}
		}
		if (nearestOtherEnemy) {
			const dir = nearestOtherEnemy.Position.Subtract(target.Position)
			dir.z = 0
			if (!dir.IsZero()) {
				dir.Normalize()
				landPos = target.Position.Add(
					dir.MultiplyScalar(
						Math.min(throwDist, target.Distance2D(nearestOtherEnemy))
					)
				)
			}
		}
		if (!landPos) {
			const dir = hero.Position.Subtract(target.Position)
			dir.z = 0
			if (!dir.IsZero()) {
				dir.Normalize()
				landPos = target.Position.Add(dir.MultiplyScalar(throwDist))
			}
		}
	} else if (mode === 2) {
		const mousePos = InputManager.CursorOnWorld
		const dir = mousePos.Subtract(target.Position)
		dir.z = 0
		if (!dir.IsZero()) {
			dir.Normalize()
			landPos = target.Position.Add(dir.MultiplyScalar(throwDist))
		}
	}

	if (landPos && canIssueRubickOrder(hero)) {
		const order = ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
			issuers: [hero],
			position: landPos,
			ability: landAbil.Index,
			owner: rubickOwner,
			keepsCast: true,
			queue: false,
			showEffects: true,
			isPlayerInput: false
		})
		if (order.Stage === EOrderStage.Dropped) {
			return false
		}
		claimOrder()
		landOrderedAt = now
		sleeper.Sleep(GameState.InputLag * 1000 + 60)
		return true
	}

	return false
}

function issueRubickTargetCast(
	hero: Hero,
	ability: Ability,
	target: Unit,
	sleepTarget: Vector3 | Entity = target
): boolean {
	const order = ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [hero],
		target: target.Index,
		ability: ability.Index,
		owner: rubickOwner,
		replaces: true,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	if (order.Stage === EOrderStage.Dropped) {
		return false
	}
	claimOrder()
	sleepCastDuration(hero, ability, sleepTarget)
	return true
}

function issueRubickPositionCast(
	hero: Hero,
	ability: Ability,
	position: Vector3,
	aimAt?: Unit
): boolean {
	const order = ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		issuers: [hero],
		position,
		ability: ability.Index,
		aimAt,
		owner: rubickOwner,
		replaces: true,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	if (order.Stage === EOrderStage.Dropped) {
		return false
	}
	claimOrder()
	sleepCastDuration(hero, ability, position)
	return true
}

function issueRubickNoTargetCast(
	hero: Hero,
	ability: Ability,
	sleepTarget: Vector3 | Entity
): boolean {
	const order = ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [hero],
		ability: ability.Index,
		owner: rubickOwner,
		replaces: true,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	if (order.Stage === EOrderStage.Dropped) {
		return false
	}
	claimOrder()
	sleepCastDuration(hero, ability, sleepTarget)
	return true
}

function issueRubickVectorCast(
	hero: Hero,
	ability: Ability,
	startTarget: Vector3 | Unit,
	vecEndPos: Vector3
): boolean {
	const isUnit = startTarget instanceof Unit
	const dirOrder = ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_VECTOR_TARGET_POSITION,
		issuers: [hero],
		target: isUnit ? startTarget.Index : undefined,
		position: vecEndPos,
		ability: ability.Index,
		owner: rubickOwner,
		replaces: true,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	if (dirOrder.Stage === EOrderStage.Dropped) {
		return false
	}
	const castOrder = ExecuteOrder.PrepareOrder({
		orderType: isUnit
			? dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET
			: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		issuers: [hero],
		target: isUnit ? startTarget.Index : undefined,
		position: isUnit ? undefined : startTarget,
		ability: ability.Index,
		owner: rubickOwner,
		replaces: false,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	if (castOrder.Stage === EOrderStage.Dropped) {
		dirOrder.Cancel()
		return false
	}
	claimOrder()
	sleepCastDuration(hero, ability, startTarget)
	return true
}

function castRubickTargetItem(hero: Hero, item: Nullable<Item>, target: Hero): boolean {
	if (item === undefined || !item.CanBeCasted() || !item.CanHit(target)) {
		return false
	}
	return issueRubickTargetCast(hero, item, target)
}

function executeItems(hero: Hero, bestTarget: Hero, isTargetImmune: boolean): boolean {
	if (!canIssueRubickOrder(hero) || hero.IsMuted) {
		return false
	}

	if (
		itemsSelector.IsEnabled("item_blink") &&
		blinkMode.SelectedID !== 2 &&
		!hero.IsRooted
	) {
		const blink =
			getItem(hero, "item_blink") ??
			getItem(hero, "item_arcane_blink") ??
			getItem(hero, "item_swift_blink") ??
			getItem(hero, "item_overwhelming_blink")

		if (blink && blink.CanBeCasted()) {
			const blinkMaxRange = blink.CastRange > 0 ? blink.CastRange : 1200
			const dist = hero.Distance2D(bestTarget)
			if (dist > 400 && dist <= blinkMaxRange) {
				let blinkPos = bestTarget.Position.Clone()
				if (blinkMode.SelectedID === 1) {
					const dir = bestTarget.Position.Subtract(hero.Position)
					dir.z = 0
					if (!dir.IsZero()) {
						dir.Normalize()
						blinkPos = hero.Position.Add(
							dir.MultiplyScalar(Math.min(dist - 80, blinkMaxRange - 15))
						)
					}
				} else if (dist > blinkMaxRange - 15) {
					const dir = bestTarget.Position.Subtract(hero.Position)
					dir.z = 0
					if (!dir.IsZero()) {
						dir.Normalize()
						blinkPos = hero.Position.Add(
							dir.MultiplyScalar(blinkMaxRange - 15)
						)
					}
				}

				claimOrder()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
					issuers: [hero],
					position: blinkPos,
					ability: blink.Index,
					owner: rubickOwner,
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

	if (itemsSelector.IsEnabled("item_black_king_bar")) {
		const bkb = getItem(hero, "item_black_king_bar")
		if (bkb && bkb.CanBeCasted() && hero.Distance2D(bestTarget) <= 800) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: bkb.Index,
				owner: rubickOwner,
				keepsCast: true,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (isTargetImmune) {
		return false
	}

	if (
		itemsSelector.IsEnabled("item_sheepstick") &&
		castRubickTargetItem(hero, getItem(hero, "item_sheepstick"), bestTarget)
	) {
		return true
	}

	if (
		itemsSelector.IsEnabled("item_orchid") ||
		itemsSelector.IsEnabled("item_bloodthorn")
	) {
		const silence = getItem(hero, "item_bloodthorn") ?? getItem(hero, "item_orchid")
		if (castRubickTargetItem(hero, silence, bestTarget)) {
			return true
		}
	}

	if (
		itemsSelector.IsEnabled("item_nullifier") &&
		castRubickTargetItem(hero, getItem(hero, "item_nullifier"), bestTarget)
	) {
		return true
	}

	if (itemsSelector.IsEnabled("item_rod_of_atos")) {
		const atos = getItem(hero, "item_gungir") ?? getItem(hero, "item_rod_of_atos")
		if (atos && atos.CanBeCasted() && atos.CanHit(bestTarget)) {
			claimOrder()
			if (atos.Name === "item_gungir") {
				atos.Predict(
					bestTarget,
					{ ApproachSearchRange: hero.HullRadius, Now: true },
					rubickItemPredOut
				)
				const pos =
					rubickItemPredOut.HitChance > EHitChance.Impossible &&
					!rubickItemPredOut.CastPosition.IsZero()
						? rubickItemPredOut.CastPosition.Clone()
						: bestTarget.Position.Clone()
				ExecuteOrder.PrepareOrder({
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
					issuers: [hero],
					position: pos,
					ability: atos.Index,
					aimAt: bestTarget,
					owner: rubickOwner,
					replaces: true,
					queue: false,
					showEffects: true,
					isPlayerInput: false
				})
				sleepCastDuration(hero, atos, bestTarget)
				return true
			}
			return castRubickTargetItem(hero, atos, bestTarget)
		}
	}

	if (
		itemsSelector.IsEnabled("item_ethereal_blade") &&
		!bestTarget.IsGhost &&
		castRubickTargetItem(hero, getItem(hero, "item_ethereal_blade"), bestTarget)
	) {
		return true
	}

	if (itemsSelector.IsEnabled("item_veil_of_discord")) {
		const veil = getItem(hero, "item_veil_of_discord")
		const veilRange = veil && veil.CastRange > 0 ? veil.CastRange : 1000
		if (veil && veil.CanBeCasted() && hero.Distance2D(bestTarget) <= veilRange) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
				issuers: [hero],
				position: bestTarget.Position.Clone(),
				ability: veil.Index,
				owner: rubickOwner,
				keepsCast: true,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (itemsSelector.IsEnabled("item_shivas_guard")) {
		const shiva = getItem(hero, "item_shivas_guard")
		const shivaRadius = shiva && shiva.AOERadius > 0 ? shiva.AOERadius : 900
		if (shiva && shiva.CanBeCasted() && hero.Distance2D(bestTarget) <= shivaRadius) {
			claimOrder()
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: shiva.Index,
				owner: rubickOwner,
				keepsCast: true,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
			sleeper.Sleep(GameState.InputLag * 1000 + 80)
			return true
		}
	}

	if (
		itemsSelector.IsEnabled("item_dagon") &&
		castRubickTargetItem(hero, getItem(hero, "item_dagon"), bestTarget)
	) {
		return true
	}

	return false
}

function isStunAbility(abil: Ability): boolean {
	if (STUN_SPELLS.has(abil.Name)) {
		return true
	}
	const stunDur =
		abil.GetSpecialValue("stun_duration") ||
		abil.GetSpecialValue("duration_stun") ||
		abil.GetSpecialValue("hero_stun_duration")
	return stunDur > 0
}

function getTargetDisableRemainingTime(target: Hero): number {
	let maxRemaining = 0
	for (const buff of target.Buffs) {
		if (!buff || !buff.IsValid) {
			continue
		}
		const name = buff.Name.toLowerCase()
		if (
			(name.includes("telekinesis") ||
				name.includes("stun") ||
				name.includes("hex") ||
				name.includes("voodoo") ||
				name.includes("sheepstick") ||
				name.includes("shackles") ||
				name.includes("fiends_grip") ||
				name.includes("dismember") ||
				name.includes("lasso") ||
				name.includes("nightmare") ||
				name.includes("cyclone")) &&
			buff.RemainingTime > maxRemaining
		) {
			maxRemaining = buff.RemainingTime
		}
	}
	if (maxRemaining === 0 && (target.IsStunned || target.IsHexed)) {
		maxRemaining = 0.3
	}
	return maxRemaining
}

/** Maximum random click offset the humanizer may add to a point cast of `ability`. */
function getEffectiveCastSpread(ability: Ability): number {
	if (
		ability.KeepsCastPoint ||
		ExecuteOrder.unsafeMode ||
		ExecuteOrder.DisableHumanizer
	) {
		return 0
	}
	const maxSpread = Math.max(0, ExecuteOrder.CastSpreadMax)
	if (maxSpread === 0) {
		return 0
	}
	const share = ExecuteOrder.CastSpreadRadiusShare
	if (!Number.isFinite(share)) {
		return maxSpread
	}
	if (ability.AOERadius <= 0) {
		return 0
	}
	return Math.min(maxSpread, ability.AOERadius * share)
}

/** Cast range kept inside `ability.CastRange` so humanizer spread never causes a walk-in. */
function getSafeCastRange(ability: Ability): number {
	const castRange = ability.CastRange
	if (castRange <= 0 || !Number.isFinite(castRange) || ability.IsCastRangeFake) {
		return Infinity
	}
	const spread = getEffectiveCastSpread(ability)
	const margin = Math.min(spread + 8, Math.max(8, castRange * 0.15))
	return Math.max(25, castRange - margin)
}

function clampCastPositionToRange(hero: Hero, pos: Vector3, maxRange: number): Vector3 {
	if (!Number.isFinite(maxRange) || maxRange <= 0) {
		return pos.Clone()
	}
	if (hero.Position.Distance2D(pos) <= maxRange) {
		return pos.Clone()
	}
	const clamped = hero.Position.Extend2D(pos, maxRange)
	clamped.z = pos.z
	return clamped
}

function isNukeAbility(abil: Ability): boolean {
	return abil.IsNuke()
}

function isDebuffAbility(abil: Ability): boolean {
	return abil.IsDebuff()
}

function isNonOffensiveMobilitySpell(abil: Ability): boolean {
	if (abil.IsBlink()) {
		return true
	}
	return (
		abil.MovesCaster &&
		!isNukeAbility(abil) &&
		!isDebuffAbility(abil) &&
		abil.AppliesUnitState === 0n &&
		abil.AbilityDamage <= 0
	)
}

function isPointAbilityInReach(
	hero: Hero,
	abil: Ability,
	target: Hero,
	dist: number,
	isDirectional: boolean
): boolean {
	if (abil instanceof snapfire_mortimer_kisses) {
		const aoe = Math.max(abil.AOERadius, abil.Radius, 0)
		if (dist < abil.MinRange - aoe) {
			return false
		}
	}

	const castRange = abil.CastRange
	if (
		(castRange > 0 && !Number.isFinite(castRange)) ||
		abil.ReachOf(target) === Infinity
	) {
		return true
	}

	const skillshotRange = abil.SkillshotRange
	const spellRange = abil.Range
	const aoeRadius = Math.max(abil.AOERadius, abil.Radius, abil.SeekRadius)
	const shotType = abil.SkillShotType

	if (
		shotType === ESkillShotType.Line ||
		shotType === ESkillShotType.Cone ||
		shotType === ESkillShotType.Arc ||
		isDirectional
	) {
		const reach =
			Math.max(castRange, skillshotRange, spellRange) +
			Math.max(0, aoeRadius) * 0.5 +
			hero.HullRadius +
			target.HullRadius
		return reach > 0 && dist <= reach
	}

	if (
		shotType === ESkillShotType.Circle ||
		shotType === ESkillShotType.RangedAreaOfEffect ||
		abil.SeekRadius > 0
	) {
		const reach = Math.max(castRange, skillshotRange) + aoeRadius + target.HullRadius
		return reach > 0 && dist <= reach
	}

	return (
		abil.CanHit(target) ||
		(castRange > 0 && dist <= castRange + hero.HullRadius + target.HullRadius)
	)
}

function estimateSpellLeadTime(abil: Ability, target: Hero, dist: number): number {
	const maxReach = Math.max(abil.CastRange, abil.SkillshotRange, abil.Range)
	const travelDist =
		Number.isFinite(maxReach) && maxReach > 0 ? Math.min(dist, maxReach) : dist
	const estCastDelay = abil.GetCastDelay(target.Position, false, false, true)
	const estTravel = abil.Speed > 0 ? travelDist / abil.Speed : 0
	return Math.min(2.75, estCastDelay + abil.ActivationDelay + estTravel)
}

function isUnitTargetSpellInRange(
	hero: Hero,
	abil: Ability,
	target: Hero,
	dist: number
): boolean {
	const castRange = abil.CastRange
	if (castRange <= 0 || !Number.isFinite(castRange)) {
		return abil.CanHit(target)
	}
	return dist <= castRange + hero.HullRadius + target.HullRadius
}

/**
 * Resolves a point/directional/optional-target aim point from Rubick's current position,
 * falling back to lead prediction at long range when prediction only fails due to travel time,
 * and clamping within `CastRange` so the engine never walks Rubick closer before casting.
 */
function resolvePointAimPosition(
	hero: Hero,
	abil: Ability,
	target: Hero,
	dist: number,
	now: number,
	isDirectional: boolean
): Nullable<Vector3> {
	if (isNonOffensiveMobilitySpell(abil)) {
		return undefined
	}
	if (!isPointAbilityInReach(hero, abil, target, dist, isDirectional)) {
		return undefined
	}

	abil.Predict(
		target,
		{
			ApproachSearchRange: hero.HullRadius,
			MinHitChance: EHitChance.Low
		},
		stolenPredOut
	)

	const shotType = abil.SkillShotType
	const isTravellingShape =
		shotType === ESkillShotType.Line ||
		shotType === ESkillShotType.Cone ||
		shotType === ESkillShotType.Arc ||
		isDirectional
	const aoeRadius = Math.max(abil.AOERadius, abil.Radius, abil.SeekRadius)
	const isCircleOrSeek =
		!isTravellingShape &&
		(shotType === ESkillShotType.Circle ||
			shotType === ESkillShotType.RangedAreaOfEffect ||
			abil.SeekRadius > 0)

	let rawAimPos: Vector3
	let targetRefPos: Vector3

	if (stolenPredOut.HitChance >= EHitChance.Low) {
		if (!abil.TargetsAt(target, now + stolenPredOut.HitTime)) {
			return undefined
		}
		rawAimPos = stolenPredOut.CastPosition.IsZero()
			? target.Position.Clone()
			: stolenPredOut.CastPosition.Clone()
		targetRefPos = stolenPredOut.TargetPosition.IsZero()
			? target.Position
			: stolenPredOut.TargetPosition
	} else {
		if (stolenPredOut.Collisions.length > 0) {
			return undefined
		}

		const estLead = estimateSpellLeadTime(abil, target, dist)
		if (!abil.TargetsAt(target, now + estLead)) {
			return undefined
		}

		targetRefPos = target.PredictPosition(estLead, { aim: true }).Position
		rawAimPos =
			!stolenPredOut.CastPosition.IsZero() &&
			shotType !== ESkillShotType.None &&
			(!isCircleOrSeek ||
				stolenPredOut.CastPosition.Distance2D(targetRefPos) <=
					aoeRadius + target.HullRadius + 50)
				? stolenPredOut.CastPosition.Clone()
				: targetRefPos.Clone()
	}

	const safeCastRange = getSafeCastRange(abil)
	if (!Number.isFinite(safeCastRange)) {
		return rawAimPos
	}

	if (hero.Position.Distance2D(rawAimPos) <= safeCastRange) {
		return rawAimPos
	}

	const clampedSafe = clampCastPositionToRange(hero, rawAimPos, safeCastRange)
	if (isTravellingShape) {
		return clampedSafe
	}

	const hitMargin = isCircleOrSeek
		? Math.max(aoeRadius, 40) + target.HullRadius
		: 80 + target.HullRadius
	if (clampedSafe.Distance2D(targetRefPos) <= hitMargin) {
		return clampedSafe
	}

	const hardCastRange = Math.max(25, abil.CastRange - 6)
	const clampedHard = clampCastPositionToRange(hero, rawAimPos, hardCastRange)
	if (clampedHard.Distance2D(targetRefPos) <= hitMargin) {
		return clampedHard
	}

	if (
		isCircleOrSeek &&
		hero.Position.Distance2D(targetRefPos) <= safeCastRange + hitMargin
	) {
		return clampCastPositionToRange(hero, targetRefPos, safeCastRange)
	}

	return undefined
}

function tryExecuteVectorStolenSpell(
	hero: Hero,
	abil: Ability,
	target: Hero,
	dist: number,
	now: number,
	isUnitTarget: boolean
): boolean {
	abil.Predict(
		target,
		{
			ApproachSearchRange: hero.HullRadius,
			MinHitChance: EHitChance.Low
		},
		stolenPredOut
	)

	let startPos: Vector3
	let vecEndPos: Vector3
	if (stolenPredOut.HitChance >= EHitChance.Low) {
		if (!abil.TargetsAt(target, now + stolenPredOut.HitTime)) {
			return false
		}
		startPos = stolenPredOut.CastPosition.IsZero()
			? target.Position.Clone()
			: stolenPredOut.CastPosition.Clone()
		vecEndPos =
			stolenPredOut.CastDirection.Length2D > 0.01
				? startPos.Add(stolenPredOut.CastDirection.MultiplyScalar(300))
				: stolenPredOut.HitPosition.IsZero()
					? target.Position.Clone()
					: stolenPredOut.HitPosition.Clone()
	} else if (
		stolenPredOut.Collisions.length === 0 &&
		!isNonOffensiveMobilitySpell(abil) &&
		isPointAbilityInReach(hero, abil, target, dist, false)
	) {
		const estLead = estimateSpellLeadTime(abil, target, dist)
		if (!abil.TargetsAt(target, now + estLead)) {
			return false
		}
		startPos = target.PredictPosition(estLead, { aim: true }).Position.Clone()
		const fwd = target.Forward
		vecEndPos =
			target.IsMoving && fwd.Length2D > 0.01
				? new Vector3(
						startPos.x + fwd.x * 300,
						startPos.y + fwd.y * 300,
						startPos.z
					)
				: hero.Position.Clone()
	} else {
		return false
	}

	if (isUnitTarget) {
		if (
			!abil.CanTarget(target) ||
			!isUnitTargetSpellInRange(hero, abil, target, dist)
		) {
			return false
		}
		return issueRubickVectorCast(hero, abil, target, vecEndPos)
	}

	const safeCastRange = getSafeCastRange(abil)
	const clampedStart = clampCastPositionToRange(hero, startPos, safeCastRange)
	const dirOffset = vecEndPos.Subtract(startPos)
	const adjustedEnd = dirOffset.Length2D > 1 ? clampedStart.Add(dirOffset) : vecEndPos
	return issueRubickVectorCast(hero, abil, clampedStart, adjustedEnd)
}

function tryExecuteNoTargetStolenSpell(
	hero: Hero,
	abil: Ability,
	target: Hero,
	dist: number,
	now: number
): boolean {
	if (isNonOffensiveMobilitySpell(abil)) {
		return false
	}

	if (abil.UsesRotation) {
		abil.Predict(
			target,
			{
				ApproachSearchRange: hero.HullRadius,
				MinHitChance: EHitChance.Low
			},
			stolenPredOut
		)
		if (
			stolenPredOut.HitChance <= EHitChance.Impossible ||
			!abil.TargetsAt(target, now + stolenPredOut.HitTime)
		) {
			return false
		}
		const aimTargetPos = stolenPredOut.HitPosition.IsZero()
			? target.Position
			: stolenPredOut.HitPosition
		const turnTime = hero.GetTurnTime(aimTargetPos)
		if (turnTime > 0.05) {
			const turnOrder = ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_DIRECTION,
				issuers: [hero],
				position: aimTargetPos.Clone(),
				owner: rubickOwner,
				replaces: true,
				queue: false,
				showEffects: false,
				isPlayerInput: false
			})
			if (turnOrder.Stage === EOrderStage.Dropped) {
				return false
			}
			claimOrder()
			sleeper.Sleep((GameState.InputLag + Math.min(0.25, turnTime)) * 1000)
			return true
		}
		return issueRubickNoTargetCast(hero, abil, target)
	}

	if (!abil.TargetsAt(target, now + abil.CastDelay)) {
		return false
	}

	const reach = abil.ReachOf(target)
	const isGlobalEnemySpell =
		abil.HitsEveryEnemy ||
		abil.HasTargetTeam(DOTA_UNIT_TARGET_TEAM.DOTA_UNIT_TARGET_TEAM_ENEMY) ||
		isNukeAbility(abil) ||
		isDebuffAbility(abil) ||
		abil.AppliesUnitState !== 0n

	if (!Number.isFinite(reach)) {
		if (!isGlobalEnemySpell) {
			const fightRadius = Math.max(700, hero.GetAttackRange(target) + 250)
			if (dist > fightRadius) {
				return false
			}
		}
	} else if (reach > 0) {
		if (dist > reach - 10) {
			return false
		}
	} else {
		const aoe = Math.max(abil.AOERadius, abil.Radius, abil.Range)
		if (aoe > 0) {
			if (dist > aoe + target.HullRadius * 0.5 - 15) {
				return false
			}
		} else if (abil.CastRange > 0) {
			if (dist > abil.CastRange) {
				return false
			}
		} else if (dist > comboRadius.value + 300) {
			return false
		}
	}

	return issueRubickNoTargetCast(hero, abil, target)
}

function executeStolenSpells(
	stolenSpells: Ability[],
	hero: Hero,
	bestTarget: Hero
): boolean {
	if (stolenSpells.length === 0 || !canIssueRubickOrder(hero)) {
		return false
	}

	const orderedSpells =
		stolenSpells.length > 1
			? [...stolenSpells].sort(
					(a, b) =>
						autoCastGrid.GetPriority(a.Name) -
						autoCastGrid.GetPriority(b.Name)
				)
			: stolenSpells

	const dist = hero.Distance2D(bestTarget)
	const now = GameState.RawGameTime

	for (let i = 0, end = orderedSpells.length; i < end; i++) {
		const stolenSpell = orderedSpells[i]
		if (
			!stolenSpell ||
			!stolenSpell.IsValid ||
			SKIP_AUTO_SUB_SPELLS.has(stolenSpell.Name) ||
			!stolenSpell.CanBeCasted()
		) {
			continue
		}
		if (!autoCastGrid.IsEnabled(stolenSpell.Name)) {
			continue
		}

		// Handle instant toggles (e.g., Pulse Nova, Rot) cleanly without stalling combo sleeper
		if (stolenSpell.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_TOGGLE)) {
			if (!stolenSpell.IsToggled) {
				const radius = stolenSpell.AOERadius > 0 ? stolenSpell.AOERadius : 400
				if (dist <= radius + Math.max(40, bestTarget.HullRadius + 20)) {
					ExecuteOrder.PrepareOrder({
						orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE,
						issuers: [hero],
						ability: stolenSpell.Index,
						owner: rubickOwner,
						keepsCast: true,
						queue: false,
						showEffects: true,
						isPlayerInput: false
					})
				}
			}
			continue
		}

		const isNoTarget = stolenSpell.HasBehavior(
			DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET
		)
		const isVector =
			stolenSpell.HasBehavior(
				DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_VECTOR_TARGETING
			) || stolenSpell.SkillShotType === ESkillShotType.Vector
		const isPoint = stolenSpell.HasBehavior(
			DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_POINT
		)
		const isDirectional = stolenSpell.HasBehavior(
			DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_DIRECTIONAL
		)
		const isOptionalTarget = stolenSpell.HasBehavior(
			DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_OPTIONAL_UNIT_TARGET
		)
		const isUnitTarget = stolenSpell.HasBehavior(
			DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET
		)

		// Handle self/ally-only buffs (e.g., Enrage, Press the Attack, Aphotic Shield, God's Strength)
		const aimsAtEnemy = stolenSpell.MayAimAt(bestTarget)
		const aimsAtSelf = stolenSpell.MayAimAt(hero)
		if (!aimsAtEnemy && aimsAtSelf) {
			const fightRadius = Math.max(700, hero.GetAttackRange(bestTarget) + 180)
			if (dist > fightRadius) {
				continue
			}
			if (isNoTarget && issueRubickNoTargetCast(hero, stolenSpell, hero)) {
				return true
			}
			if (isUnitTarget && issueRubickTargetCast(hero, stolenSpell, hero)) {
				return true
			}
			if (
				isPoint &&
				issueRubickPositionCast(hero, stolenSpell, hero.Position.Clone())
			) {
				return true
			}
			continue
		}

		// Optional stun-chain guard if explicitly enabled by user
		if (waitBeforeChainStun.value && isStunAbility(stolenSpell)) {
			const disableRemaining = getTargetDisableRemainingTime(bestTarget)
			const travel = stolenSpell.Speed > 0 ? dist / stolenSpell.Speed : 0
			const castThreshold =
				stolenSpell.CastDelay +
				travel +
				hero.GetTurnTime(bestTarget.Position) +
				0.12
			if (disableRemaining > castThreshold) {
				continue
			}
		}

		if (isVector) {
			if (
				tryExecuteVectorStolenSpell(
					hero,
					stolenSpell,
					bestTarget,
					dist,
					now,
					isUnitTarget
				)
			) {
				return true
			}
			continue
		}

		if (isNoTarget) {
			if (tryExecuteNoTargetStolenSpell(hero, stolenSpell, bestTarget, dist, now)) {
				return true
			}
			continue
		}

		if (isPoint || isDirectional || isOptionalTarget) {
			const aimPos = resolvePointAimPosition(
				hero,
				stolenSpell,
				bestTarget,
				dist,
				now,
				isDirectional
			)
			if (
				aimPos !== undefined &&
				issueRubickPositionCast(hero, stolenSpell, aimPos, bestTarget)
			) {
				return true
			}
			if (!isUnitTarget) {
				continue
			}
		}

		if (isUnitTarget) {
			if (
				stolenSpell.CanTarget(bestTarget) &&
				isUnitTargetSpellInRange(hero, stolenSpell, bestTarget, dist) &&
				stolenSpell.TargetsAt(bestTarget, now + stolenSpell.CastDelay) &&
				issueRubickTargetCast(hero, stolenSpell, bestTarget)
			) {
				return true
			}
		}
	}
	return false
}

function isIgnoredSpellName(name: string): boolean {
	return (
		NATIVE_SPELLS.has(name) ||
		IGNORED_SYSTEM_SPELLS.has(name) ||
		name.startsWith("special_bonus_") ||
		name.startsWith("seasonal_") ||
		name.includes("empty")
	)
}

function isStealableHeroSpell(
	abil: Nullable<Ability>,
	heroName: string
): abil is Ability {
	if (!abil || !abil.IsValid || abil.IsItem || abil.IsEmpty || abil.IsPassive) {
		return false
	}
	if (abil.IsHidden && heroName !== "npc_dota_hero_invoker") {
		return false
	}
	const name = abil.Name
	if (isIgnoredSpellName(name) || SKIP_AUTO_SUB_SPELLS.has(name)) {
		return false
	}
	return abil.IsStealable
}

function runAutoSteal(hero: Hero, stolenSpells: Ability[], isInCombo: boolean): boolean {
	if (!autoStealEnabled.value || stealSleeper.Sleeping) {
		return false
	}
	if (
		hero.IsStunned ||
		hero.IsHexed ||
		hero.IsSilenced ||
		hero.IsChanneling ||
		hero.IsInAbilityPhase ||
		ExecuteOrder.CastOnItsWay(hero) ||
		!canIssueRubickOrder(hero)
	) {
		return false
	}
	if (hero.IsInvisible && !autoStealWhileInvis.value) {
		return false
	}

	const spellSteal = hero.GetAbilityByName("rubick_spell_steal")
	if (
		!(spellSteal instanceof rubick_spell_steal) ||
		!spellSteal.IsValid ||
		!spellSteal.CanBeCasted()
	) {
		return false
	}

	const selectedSpells = getSelectedAutoStealSpells()
	if (selectedSpells.length === 0) {
		return false
	}

	const priorityMap = new Map<string, number>()
	for (let i = 0; i < selectedSpells.length; i++) {
		priorityMap.set(selectedSpells[i], i)
	}

	const primaryStolen = stolenSpells.filter(
		abil => !SKIP_AUTO_SUB_SPELLS.has(abil.Name)
	)
	const maxSlots = hero.HasScepter ? 2 : 1
	const heldNames = new Set<string>()
	const hasEmptySlot = primaryStolen.length < maxSlots
	for (let i = 0; i < primaryStolen.length; i++) {
		heldNames.add(primaryStolen[i].Name)
	}

	// Dota 2 shifts newest stolen spell to older slot and drops the oldest slot when full
	const slotToReplace =
		!hasEmptySlot && primaryStolen.length > 0
			? primaryStolen[primaryStolen.length - 1]
			: undefined
	const replacedPrio =
		slotToReplace !== undefined ? priorityMap.get(slotToReplace.Name) : undefined
	const canSafelyOverwriteSlot =
		hasEmptySlot ||
		slotToReplace === undefined ||
		replacedPrio === undefined ||
		slotToReplace.Cooldown > 0.1
	const canPriorityOverwrite =
		hasEmptySlot || slotToReplace === undefined || replacedPrio === undefined

	const mode = autoStealMode.SelectedID
	if (isInCombo && mode !== 1 && !canSafelyOverwriteSlot) {
		return false
	}
	let bestEnemy: Nullable<Hero>
	let bestPrio = Number.MAX_SAFE_INTEGER

	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			!enemy ||
			!enemy.IsValid ||
			!enemy.IsAlive ||
			!enemy.IsVisible ||
			!enemy.IsEnemy(hero) ||
			enemy.IsIllusion
		) {
			continue
		}
		if (!spellSteal.CanTarget(enemy) || !spellSteal.CanHit(enemy)) {
			continue
		}

		const stealable = spellSteal.SpellOf(enemy)
		if (!stealable || !stealable.IsValid) {
			continue
		}

		const spellName = stealable.Name
		if (heldNames.has(spellName)) {
			continue
		}

		const newPrio = priorityMap.get(spellName)
		if (newPrio === undefined) {
			continue
		}

		let allowed = false
		if (mode === 0) {
			// Hold until used: steal when slot is empty or the oldest slot is unselected / on cooldown
			allowed = canSafelyOverwriteSlot
		} else if (mode === 1) {
			// Priority Replace: keep higher-priority spell even while on cooldown; replace only if empty, unselected, or strictly higher priority
			allowed =
				canPriorityOverwrite ||
				(replacedPrio !== undefined && newPrio < replacedPrio)
		} else {
			// Always Steal: steal any selected spell not already held
			allowed = true
		}

		if (allowed && newPrio < bestPrio) {
			bestPrio = newPrio
			bestEnemy = enemy
		}
	}

	if (bestEnemy === undefined) {
		return false
	}

	claimOrder()
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [hero],
		target: bestEnemy.Index,
		ability: spellSteal.Index,
		owner: rubickOwner,
		now: true,
		replaces: true,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})

	const dispatchWait = ExecuteOrder.EstimateDispatchDelay(
		bestEnemy,
		EOrderPriority.Cast,
		true,
		hero
	)
	const turnWait = hero.GetTurnTime(bestEnemy.Position)
	const totalMs = Math.max(
		450,
		(dispatchWait + turnWait + spellSteal.CastDelay + 0.15) * 1000
	)
	stealSleeper.Sleep(totalMs)
	return true
}

autoStealHudKey.OnPressed(() => {
	if (!State.value || !comboEnabled.value || !hasLocalHero()) {
		return
	}
	autoStealHudEnabled.value = !autoStealHudEnabled.value
})

autoStealHudEnabled.OnValue(toggle => {
	if (!toggle.value) {
		isDraggingHud = false
		pressedSelectedSpell = undefined
		isDraggingSelectedSpell = false
		clearCanvasIfDrawn()
	}
})

EventsSDK.on("GameEnded", resetState)
EventsSDK.on("GameStarted", resetState)
State.OnValue(toggle => {
	if (!toggle.value) {
		resetState()
	}
})
comboEnabled.OnValue(toggle => {
	if (!toggle.value) {
		clearComboRuntime()
	}
})

InputEventSDK.on("MouseKeyDown", (key: VMouseKeys) => {
	if (
		!State.value ||
		!comboEnabled.value ||
		key !== VMouseKeys.MK_LBUTTON ||
		!hasLocalHero()
	) {
		return
	}

	const hero = LocalPlayer?.Hero
	if (!hero) {
		return
	}

	const cursorPos = InputManager.CursorOnScreen
	const mx = cursorPos.x
	const my = cursorPos.y

	if (autoStealHudEnabled.value) {
		computeAutoStealHudLayout()
		const panelX = autoStealHudX.value
		const panelY = autoStealHudY.value

		if (pointInRect(mx, my, panelX, panelY, hudPanelW, hudPanelH)) {
			if (pointInRect(mx, my, hudToggleX, hudToggleY, hudToggleW, hudToggleH)) {
				autoStealEnabled.value = !autoStealEnabled.value
				return false
			}

			if (pointInRect(mx, my, hudModeX, hudModeY, hudModeW, hudModeH)) {
				autoStealMode.SelectedID =
					(autoStealMode.SelectedID + 1) % AUTO_STEAL_MODES.length
				return false
			}

			if (pointInRect(mx, my, hudHelpX, hudHelpY, hudHelpSize, hudHelpSize)) {
				return false
			}

			if (pointInRect(mx, my, panelX, panelY, hudPanelW, hudHeaderH)) {
				isDraggingHud = true
				dragOffsetX = mx - panelX
				dragOffsetY = my - panelY
				return false
			}

			for (let i = 0; i < hudSelectedBoxes.length; i++) {
				const box = hudSelectedBoxes[i]
				if (pointInRect(mx, my, box.x, box.y, box.size, box.size)) {
					pressedSelectedSpell = box.spellName
					dragStartX = mx
					dragStartY = my
					isDraggingSelectedSpell = InputManager.IsKeyDown(VKeys.CONTROL)
					return false
				}
			}

			for (let r = 0; r < hudEnemyRows.length; r++) {
				const row = hudEnemyRows[r]
				for (let s = 0; s < row.spells.length; s++) {
					const box = row.spells[s]
					if (pointInRect(mx, my, box.x, box.y, box.size, box.size)) {
						toggleAutoStealSpell(box.spellName)
						return false
					}
				}
			}

			return false
		}
	}

	if (!InputManager.IsKeyDown(VKeys.SHIFT)) {
		return
	}

	const hud = GUIInfo.LowerHUD
	if (!hud || !hud.AbilitiesRects) {
		return
	}

	let clickedIndex = -1
	for (let i = 0; i < hud.AbilitiesRects.length; i++) {
		if (getAdjustedRect(hud.AbilitiesRects[i]).Contains(cursorPos)) {
			clickedIndex = i
			break
		}
	}

	if (clickedIndex !== -1) {
		let visibleIndex = 0
		for (const abil of hero.Spells) {
			if (!isAbilityVisibleOnHUD(abil)) {
				continue
			}
			if (visibleIndex === clickedIndex) {
				if (autoCastGrid.values.includes(abil.Name)) {
					autoCastGrid.SetEnabled(abil.Name, !autoCastGrid.IsEnabled(abil.Name))
				}
				return false
			}
			visibleIndex += abil.Name === "kez_switch_weapons" ? 2 : 1
		}
	}
})

InputEventSDK.on("MouseKeyUp", (key: VMouseKeys) => {
	if (key !== VMouseKeys.MK_LBUTTON) {
		return
	}
	if (isDraggingHud) {
		isDraggingHud = false
		return false
	}

	if (pressedSelectedSpell !== undefined) {
		const clickedSpell = pressedSelectedSpell
		const wasDragging = isDraggingSelectedSpell
		pressedSelectedSpell = undefined
		isDraggingSelectedSpell = false

		if (
			State.value &&
			comboEnabled.value &&
			hasLocalHero() &&
			autoStealHudEnabled.value
		) {
			computeAutoStealHudLayout()
			const cursorPos = InputManager.CursorOnScreen
			const moved =
				Math.hypot(cursorPos.x - dragStartX, cursorPos.y - dragStartY) >= 6

			if (!wasDragging && !moved) {
				autoStealGrid.RemoveImage(clickedSpell)
				return false
			}

			const selectedSpells = getSelectedAutoStealSpells()
			let targetSpellName: Nullable<string>
			for (let i = 0; i < hudSelectedBoxes.length; i++) {
				const box = hudSelectedBoxes[i]
				if (
					pointInRect(
						cursorPos.x,
						cursorPos.y,
						box.x,
						box.y,
						box.size,
						box.size
					)
				) {
					targetSpellName = box.spellName
					break
				}
			}

			if (targetSpellName !== undefined && targetSpellName !== clickedSpell) {
				const dragIdx = autoStealGrid.values.indexOf(clickedSpell)
				const targetIdx = autoStealGrid.values.indexOf(targetSpellName)
				if (
					dragIdx !== -1 &&
					targetIdx !== -1 &&
					selectedSpells.includes(targetSpellName)
				) {
					autoStealGrid.MoveImage(dragIdx, targetIdx)
				}
			}
		}
		return false
	}
})

function drawHeartBadge(x: number, y: number): void {
	const badgeSize = 13
	drawBadgePos.x = x
	drawBadgePos.y = y
	drawBadgeSize.x = badgeSize
	drawBadgeSize.y = badgeSize
	canvas.Rect(drawBadgePos, drawBadgeSize, {
		color: heartBadgeBg,
		borderColor: heartBadgeBorder,
		borderWidth: 1,
		radius: 4
	})

	// Vector mini-heart (two upper lobes + bottom point)
	drawCircleSize.x = 4
	drawCircleSize.y = 4
	drawCirclePos.x = x + 3
	drawCirclePos.y = y + 3
	canvas.Circle(drawCirclePos, drawCircleSize, { color: heartColor })

	drawCirclePos.x = x + 6
	drawCirclePos.y = y + 3
	canvas.Circle(drawCirclePos, drawCircleSize, { color: heartColor })

	drawBadgePos.x = x + 4
	drawBadgePos.y = y + 5
	drawBadgeSize.x = 5
	drawBadgeSize.y = 4
	canvas.Rect(drawBadgePos, drawBadgeSize, { color: heartColor, radius: 2 })
}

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

	const cursorPos = InputManager.CursorOnScreen
	if (autoStealHudEnabled.value && isDraggingHud) {
		autoStealHudX.value = Math.max(0, Math.round(cursorPos.x - dragOffsetX))
		autoStealHudY.value = Math.max(0, Math.round(cursorPos.y - dragOffsetY))
	}
	if (
		pressedSelectedSpell !== undefined &&
		!isDraggingSelectedSpell &&
		Math.hypot(cursorPos.x - dragStartX, cursorPos.y - dragStartY) >= 6
	) {
		isDraggingSelectedSpell = true
	}

	const hud = GUIInfo.LowerHUD
	if (hud && hud.AbilitiesRects) {
		let visibleIndex = 0
		for (const abil of hero.Spells) {
			if (!isAbilityVisibleOnHUD(abil)) {
				continue
			}
			if (
				autoCastGrid.values.includes(abil.Name) &&
				autoCastGrid.IsEnabled(abil.Name)
			) {
				if (visibleIndex < hud.AbilitiesRects.length) {
					const rect = getAdjustedRect(hud.AbilitiesRects[visibleIndex])
					drawVecPos.x = rect.pos1.x + 2
					drawVecPos.y = rect.pos1.y + 2
					drawVecSize.x = Math.max(0, rect.Width - 4)
					drawVecSize.y = Math.max(0, rect.Height - 4)

					canvas.Rect(drawVecPos, drawVecSize, {
						color: transparentColor,
						borderColor: Color.Green,
						borderWidth: 2
					})

					const text = "AUTO"
					const textSize = MenuSDK.TextSize(text, { size: 11, weight: 800 })
					const textX = rect.pos1.x + (rect.Width - textSize.x) / 2
					const textY = rect.pos2.y - textSize.y - 4

					drawBadgePos.x = textX - 4
					drawBadgePos.y = textY - 1
					drawBadgeSize.x = textSize.x + 8
					drawBadgeSize.y = textSize.y + 2
					canvas.Rect(drawBadgePos, drawBadgeSize, { color: autoLabelBgColor })

					drawTextVec.x = textX
					drawTextVec.y = textY
					canvas.Text(text, drawTextVec, {
						color: Color.Green,
						size: 11,
						weight: 800,
						outline: true
					})
				}
			}

			visibleIndex += abil.Name === "kez_switch_weapons" ? 2 : 1
		}
	}

	if (autoStealHudEnabled.value) {
		computeAutoStealHudLayout()

		const panelX = autoStealHudX.value
		const panelY = autoStealHudY.value
		const helpHovered = pointInRect(
			cursorPos.x,
			cursorPos.y,
			hudHelpX,
			hudHelpY,
			hudHelpSize,
			hudHelpSize
		)
		const totalPanelH = helpHovered ? hudPanelH + 20 : hudPanelH

		// Outer card
		drawVecPos.x = panelX
		drawVecPos.y = panelY
		drawVecSize.x = hudPanelW
		drawVecSize.y = totalPanelH
		canvas.Rect(drawVecPos, drawVecSize, {
			color: cardBgColor,
			borderColor: cardBorderColor,
			borderWidth: 1,
			radius: 8
		})

		// Header background
		drawVecPos.x = panelX
		drawVecPos.y = panelY
		drawVecSize.x = hudPanelW
		drawVecSize.y = hudHeaderH
		canvas.Rect(drawVecPos, drawVecSize, {
			color: hudHeaderBgColor,
			borderColor: cardBorderColor,
			borderWidth: 1,
			radius: 8
		})

		// Header Toggle Switch
		const stealOn = autoStealEnabled.value
		drawVecPos.x = hudToggleX
		drawVecPos.y = hudToggleY
		drawVecSize.x = hudToggleW
		drawVecSize.y = hudToggleH
		canvas.Rect(drawVecPos, drawVecSize, {
			color: stealOn ? toggleOnColor : toggleOffColor,
			radius: 9
		})

		const knobSize = hudToggleH - 4
		drawCirclePos.x = stealOn
			? hudToggleX + hudToggleW - knobSize - 2
			: hudToggleX + 2
		drawCirclePos.y = hudToggleY + 2
		drawCircleSize.x = knobSize
		drawCircleSize.y = knobSize
		canvas.Circle(drawCirclePos, drawCircleSize, { color: Color.White })

		// Header Title
		drawTextVec.x = hudToggleX + hudToggleW + 8
		drawTextVec.y = panelY + Math.round((hudHeaderH - 13) / 2)
		canvas.Text("Auto Steal", drawTextVec, {
			color: Color.White,
			size: 13,
			weight: 700,
			outline: false
		})

		// Mode Pill
		const modeLabel =
			AUTO_STEAL_MODES[autoStealMode.SelectedID] ?? AUTO_STEAL_MODES[0]
		drawVecPos.x = hudModeX
		drawVecPos.y = hudModeY
		drawVecSize.x = hudModeW
		drawVecSize.y = hudModeH
		canvas.Rect(drawVecPos, drawVecSize, {
			color: pillBgColor,
			borderColor: pillBorderColor,
			borderWidth: 1,
			radius: 6
		})
		const modeSize = MenuSDK.TextSize(modeLabel, { size: 11, weight: 600 })
		drawTextVec.x = hudModeX + Math.round((hudModeW - modeSize.x) / 2)
		drawTextVec.y = hudModeY + Math.round((hudModeH - modeSize.y) / 2)
		canvas.Text(modeLabel, drawTextVec, {
			color: Color.White,
			size: 11,
			weight: 600,
			outline: false
		})

		// Help Badge (?)
		drawCirclePos.x = hudHelpX
		drawCirclePos.y = hudHelpY
		drawCircleSize.x = hudHelpSize
		drawCircleSize.y = hudHelpSize
		canvas.Circle(drawCirclePos, drawCircleSize, {
			color: pillBgColor,
			borderColor: pillBorderColor,
			borderWidth: 1
		})
		const qSize = MenuSDK.TextSize("?", { size: 11, weight: 700 })
		drawTextVec.x = hudHelpX + Math.round((hudHelpSize - qSize.x) / 2)
		drawTextVec.y = hudHelpY + Math.round((hudHelpSize - qSize.y) / 2)
		canvas.Text("?", drawTextVec, {
			color: Color.White,
			size: 11,
			weight: 700,
			outline: false
		})

		// Row 1: Rubick Icon + Selected Priority List
		drawVecPos.x = hudRubickIconX
		drawVecPos.y = hudRubickIconY
		drawVecSize.x = hudHeroIconSize
		drawVecSize.y = hudHeroIconSize
		canvas.Image(rubickHeroTexture, drawVecPos, drawVecSize)

		if (hudSelectedBoxes.length === 0) {
			drawTextVec.x = hudEmptyHintX
			drawTextVec.y = hudEmptyHintY
			canvas.Text("Pick spells below to auto steal...", drawTextVec, {
				color: mutedTextColor,
				size: 11,
				weight: 500,
				outline: false
			})
		} else {
			for (let i = 0; i < hudSelectedBoxes.length; i++) {
				const box = hudSelectedBoxes[i]
				drawVecPos.x = box.x
				drawVecPos.y = box.y
				drawVecSize.x = box.size
				drawVecSize.y = box.size

				canvas.Image(box.texture, drawVecPos, drawVecSize, {
					color: Color.White,
					radius: 5
				})
				canvas.Rect(drawVecPos, drawVecSize, {
					color: transparentColor,
					borderColor: selectedSpellBorder,
					borderWidth: 1,
					radius: 5
				})

				// Priority badge top-left + heart badge top-right
				const prioText = `${box.priorityIndex}`
				const prioSize = MenuSDK.TextSize(prioText, { size: 9, weight: 800 })
				drawBadgePos.x = box.x + 2
				drawBadgePos.y = box.y + 2
				drawBadgeSize.x = prioSize.x + 5
				drawBadgeSize.y = prioSize.y + 1
				canvas.Rect(drawBadgePos, drawBadgeSize, {
					color: headerBgColor,
					radius: 3
				})
				drawTextVec.x = drawBadgePos.x + 2
				drawTextVec.y = drawBadgePos.y
				canvas.Text(prioText, drawTextVec, {
					color: Color.White,
					size: 9,
					weight: 800,
					outline: false
				})

				drawHeartBadge(box.x + box.size - 11, box.y - 2)
			}
		}

		// Divider between Rubick selected row and Enemy Hero rows
		drawVecPos.x = panelX + 10
		drawVecPos.y = hudDividerY
		drawVecSize.x = hudPanelW - 20
		drawVecSize.y = 1
		canvas.Rect(drawVecPos, drawVecSize, { color: dividerColor })

		// Rows 2+: Enemy Hero -> Spells
		if (hudEnemyRows.length === 0) {
			drawTextVec.x = panelX + 12
			drawTextVec.y = hudDividerY + 10
			canvas.Text("Waiting for enemy heroes...", drawTextVec, {
				color: mutedTextColor,
				size: 11,
				weight: 500,
				outline: false
			})
		} else {
			for (let r = 0; r < hudEnemyRows.length; r++) {
				const row = hudEnemyRows[r]
				drawVecPos.x = row.iconX
				drawVecPos.y = row.iconY
				drawVecSize.x = row.iconSize
				drawVecSize.y = row.iconSize
				canvas.Image(row.heroTexture, drawVecPos, drawVecSize)

				for (let s = 0; s < row.spells.length; s++) {
					const box = row.spells[s]
					drawVecPos.x = box.x
					drawVecPos.y = box.y
					drawVecSize.x = box.size
					drawVecSize.y = box.size

					canvas.Image(box.texture, drawVecPos, drawVecSize, {
						color: box.selected ? Color.White : unselectedSpellTint,
						grayscale: !box.selected,
						radius: 5
					})
					canvas.Rect(drawVecPos, drawVecSize, {
						color: transparentColor,
						borderColor: box.selected
							? selectedSpellBorder
							: unselectedSpellBorder,
						borderWidth: 1,
						radius: 5
					})

					if (box.selected) {
						drawHeartBadge(box.x + box.size - 11, box.y - 2)
					}
				}
			}
		}

		if (helpHovered) {
			drawTextVec.x = panelX + 10
			drawTextVec.y = panelY + hudPanelH - 2
			canvas.Text(
				"Click spell: add/remove • Drag top row: priority • Header: move",
				drawTextVec,
				{
					color: mutedTextColor,
					size: 10,
					weight: 500,
					outline: false
				}
			)
		}
	}

	if (
		autoStealHudEnabled.value &&
		pressedSelectedSpell !== undefined &&
		isDraggingSelectedSpell
	) {
		const iconSize = autoStealHudIconSize.value
		const path = ImageData.GetSpellTexture(pressedSelectedSpell)
		drawDragPos.x = cursorPos.x - iconSize / 2
		drawDragPos.y = cursorPos.y - iconSize / 2
		drawDragSize.x = iconSize
		drawDragSize.y = iconSize

		canvas.Image(path, drawDragPos, drawDragSize, {
			color: Color.White,
			radius: 5
		})
		canvas.Rect(drawDragPos, drawDragSize, {
			color: transparentColor,
			borderColor: selectedSpellBorder,
			borderWidth: 2,
			radius: 5
		})
	}
})

EventsSDK.on("PostDataUpdate", (delta: number) => {
	if (!State.value || delta === 0 || !hasLocalHero() || ExecuteOrder.DisableHumanizer) {
		return
	}

	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
		stealSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid || !hero.IsAlive || !comboEnabled.value) {
		lockedTarget = undefined
		OrderPolicy.Release(rubickOwner)
		pSDK.DestroyByKey("rubick_target_ring")
		return
	}

	const enemySpellNames = new Set<string>()
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	const groupsKeyParts: string[] = []
	const nextGroups: EnemyStealGroup[] = []

	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (!enemy || !enemy.IsValid || !enemy.IsEnemy(hero) || enemy.IsIllusion) {
			continue
		}

		const groupSpells: EnemyStealSpellInfo[] = []
		const seenInHero = new Set<string>()
		const spells = enemy.Spells
		for (let j = 0, sEnd = spells.length; j < sEnd; j++) {
			const abil = spells[j]
			if (isStealableHeroSpell(abil, enemy.Name) && !seenInHero.has(abil.Name)) {
				seenInHero.add(abil.Name)
				enemySpellNames.add(abil.Name)
				groupSpells.push({
					name: abil.Name,
					texture: ImageData.GetSpellTexture(abil.Name)
				})
			}
		}

		if (groupSpells.length > 0) {
			groupsKeyParts.push(
				`${enemy.Index}:${enemy.Name}:${groupSpells.map(s => s.name).join(",")}`
			)
			nextGroups.push({
				heroIndex: enemy.Index,
				heroName: enemy.Name,
				heroTexture: ImageData.GetHeroTexture(enemy.Name, true),
				spells: groupSpells
			})
		}
	}

	const groupsKey = groupsKeyParts.join("|")
	if (groupsKey !== lastEnemyGroupsKey) {
		lastEnemyGroupsKey = groupsKey
		nextGroups.sort((a, b) => a.heroIndex - b.heroIndex)
		enemyStealGroups = nextGroups
	}

	const stolenSpells: Ability[] = []
	const stolenSpellNames = new Set<string>()
	const heroSpells = hero.Spells
	for (let i = 0, end = heroSpells.length; i < end; i++) {
		const abil = heroSpells[i]
		if (
			abil &&
			abil.IsValid &&
			abil.IsStolen &&
			!abil.IsItem &&
			!abil.IsHidden &&
			!abil.IsEmpty &&
			!abil.IsPassive &&
			!isIgnoredSpellName(abil.Name)
		) {
			stolenSpells.push(abil)
			stolenSpellNames.add(abil.Name)
		}
	}

	for (const name of stolenSpellNames) {
		if (!autoCastGrid.values.includes(name)) {
			autoCastGrid.AddImage(name, true)
		}
	}

	syncHiddenGridValues(autoStealGrid, enemySpellNames)
	syncHiddenGridValues(autoCastGrid, stolenSpellNames)

	if (!comboKey.isPressed) {
		lockedTarget = undefined
		OrderPolicy.Release(rubickOwner)
		pSDK.DestroyByKey("rubick_target_ring")
		if (!GameRules?.IsPaused && !sleeper.Sleeping) {
			runAutoSteal(hero, stolenSpells, false)
		}
		return
	}

	if (
		Boolean(GameRules?.IsPaused) ||
		hero.IsChanneling ||
		hero.IsInAbilityPhase ||
		hero.IsStunned ||
		hero.IsHexed
	) {
		return
	}

	let bestTarget: Nullable<Hero> = lockedTarget
	if (
		!bestTarget ||
		!bestTarget.IsValid ||
		!bestTarget.IsAlive ||
		!bestTarget.IsVisible
	) {
		const mousePos = InputManager.CursorOnWorld
		let minDist = Infinity
		for (let i = 0, end = heroes.length; i < end; i++) {
			const enemy = heroes[i]
			if (
				enemy.IsValid &&
				enemy.IsAlive &&
				enemy.IsVisible &&
				enemy.IsEnemy(hero) &&
				!enemy.IsIllusion
			) {
				const dist = enemy.Position.Distance2D(mousePos)
				if (dist < comboRadius.value && dist < minDist) {
					minDist = dist
					bestTarget = enemy
				}
			}
		}
		if (lockTargetEnabled.value && bestTarget) {
			lockedTarget = bestTarget
		}
	}

	if (!bestTarget) {
		OrderPolicy.Release(rubickOwner)
		pSDK.DestroyByKey("rubick_target_ring")
		return
	}

	OrderPolicy.Claim(rubickOwner, [hero], bestTarget)

	pSDK.DrawCircle("rubick_target_ring", bestTarget, 140, {
		Color: targetRingColor,
		Attachment: ParticleAttachment.PATTACH_ABSORIGIN_FOLLOW
	})

	if (sleeper.Sleeping || ExecuteOrder.CastOnItsWay(hero)) {
		return
	}

	const isTargetImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune
	let stolenSpellsExecuted = false

	if (
		executeItems(hero, bestTarget, isTargetImmune) ||
		(!hero.IsSilenced && executeTelekinesisLand(hero, bestTarget))
	) {
		return
	}

	if (!hero.IsSilenced) {
		for (let i = 0, end = comboSequenceGrid.values.length; i < end; i++) {
			const actionName = comboSequenceGrid.values[i]
			if (!comboSequenceGrid.IsEnabled(actionName)) {
				continue
			}

			if (actionName === "rubick_telekinesis") {
				const telekinesis = hero.GetAbilityByName("rubick_telekinesis")
				if (
					telekinesis &&
					telekinesis.IsValid &&
					telekinesis.CanBeCasted() &&
					telekinesis.CanTarget(bestTarget) &&
					telekinesis.CanHit(bestTarget) &&
					canIssueRubickOrder(hero) &&
					issueRubickTargetCast(hero, telekinesis, bestTarget)
				) {
					return
				}

				if (!stolenSpellsExecuted) {
					stolenSpellsExecuted = true
					if (executeStolenSpells(stolenSpells, hero, bestTarget)) {
						return
					}
				}
			} else if (actionName === "rubick_fade_bolt") {
				if (!stolenSpellsExecuted) {
					stolenSpellsExecuted = true
					if (executeStolenSpells(stolenSpells, hero, bestTarget)) {
						return
					}
				}

				const fadeBolt = hero.GetAbilityByName("rubick_fade_bolt")
				if (
					fadeBolt &&
					fadeBolt.IsValid &&
					fadeBolt.CanBeCasted() &&
					fadeBolt.CanTarget(bestTarget) &&
					fadeBolt.CanHit(bestTarget) &&
					canIssueRubickOrder(hero) &&
					issueRubickTargetCast(hero, fadeBolt, bestTarget)
				) {
					return
				}
			}
		}

		if (
			!stolenSpellsExecuted &&
			executeStolenSpells(stolenSpells, hero, bestTarget)
		) {
			return
		}

		if (runAutoSteal(hero, stolenSpells, true)) {
			return
		}
	}

	executeOrbwalk(hero, bestTarget, sleeper, {
		enabled: smartOrbWalkEnabled.value,
		safeDistancePct: smartOrbWalkDistancePct.value,
		stopToCancel: smartOrbWalkStopCancel.value,
		owner: rubickOwner
	})
})
