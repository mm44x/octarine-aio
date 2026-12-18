import { addHeroComboNode, State } from "../menu"
import { claimOrder, hasOrderBeenIssued, isRealHero } from "../utils/coordination"
import { executeOrbwalk } from "../utils/orbwalker"

const invokerOwner = new OrderOwner("mm44x-aio:invoker")

type OrbKind = "quas" | "wex" | "exort"

const SPELL_ORBS: Record<string, readonly OrbKind[]> = {
	invoker_cold_snap: ["quas", "quas", "quas"],
	invoker_ghost_walk: ["quas", "quas", "wex"],
	invoker_ice_wall: ["quas", "quas", "exort"],
	invoker_emp: ["wex", "wex", "wex"],
	invoker_tornado: ["wex", "wex", "quas"],
	invoker_alacrity: ["wex", "wex", "exort"],
	invoker_sun_strike: ["exort", "exort", "exort"],
	invoker_chaos_meteor: ["exort", "exort", "wex"],
	invoker_forge_spirit: ["exort", "exort", "quas"],
	invoker_deafening_blast: ["quas", "wex", "exort"]
}

const COMBO_SPELLS = [
	"invoker_tornado",
	"invoker_emp",
	"invoker_chaos_meteor",
	"invoker_deafening_blast",
	"invoker_cold_snap",
	"invoker_sun_strike",
	"invoker_ice_wall",
	"invoker_alacrity",
	"invoker_forge_spirit"
]

const COMBO_ITEMS = [
	"item_blink",
	"item_cyclone",
	"item_wind_waker",
	"item_sheepstick",
	"item_rod_of_atos",
	"item_orchid",
	"item_bloodthorn",
	"item_nullifier",
	"item_ethereal_blade",
	"item_veil_of_discord",
	"item_shivas_guard",
	"item_dagon",
	"item_urn_of_shadows",
	"item_spirit_vessel",
	"item_black_king_bar",
	"item_refresher"
]

const DAGON_NAMES = [
	"item_dagon_5",
	"item_dagon_4",
	"item_dagon_3",
	"item_dagon_2",
	"item_dagon"
]

const BLINK_NAMES = [
	"item_blink",
	"item_arcane_blink",
	"item_overwhelming_blink",
	"item_swift_blink"
]

const BIG_CC_MODIFIERS = [
	"modifier_faceless_void_chronosphere_freeze",
	"modifier_enigma_black_hole_pull",
	"modifier_magnataur_reverse_polarity",
	"modifier_magnataur_reverse_polarity_stun",
	"modifier_axe_berserkers_call",
	"modifier_treant_overgrowth",
	"modifier_winter_wyvern_winters_curse",
	"modifier_winter_wyvern_winters_curse_aura",
	"modifier_bane_fiends_grip",
	"modifier_shadow_shaman_shackles",
	"modifier_pudge_dismember",
	"modifier_tidehunter_ravage",
	"modifier_primal_beast_pulverize",
	"modifier_legion_commander_duel"
]

const LIFT_MODIFIER_NAMES = [
	"modifier_invoker_tornado",
	"modifier_eul_cyclone",
	"modifier_wind_waker"
]

const CHANNEL_CASTER_MODIFIER_PREFIXES = [
	"modifier_teleporting",
	"modifier_enigma_black_hole_thinker",
	"modifier_crystal_maiden_freezing_field",
	"modifier_witch_doctor_death_ward",
	"modifier_witch_doctor_voodoo_switcheroo",
	"modifier_sand_king_epicenter",
	"modifier_bane_fiends_grip_self",
	"modifier_pugna_life_drain",
	"modifier_lion_mana_drain",
	"modifier_tinker_rearm"
]

const NON_DISRUPT_DELAY_MODIFIERS = [
	"modifier_invoker_chaos_meteor_land",
	"modifier_invoker_sun_strike",
	"modifier_invoker_sun_strike_cataclysm_thinker"
]

interface ComboTemplateInfo {
	id: number
	name: string
	tag: string
	desc: string
	startingSpells: [string, string]
	sequenceActions: string[]
	comboSequence: string[]
}

const COMBO_TEMPLATES: ComboTemplateInfo[] = [
	{
		id: 0,
		name: "Dynamic Combo",
		tag: "DYNAMIC",
		desc: "Custom Menu Order",
		startingSpells: ["invoker_tornado", "invoker_emp"],
		sequenceActions: [
			"invoker_tornado",
			"invoker_emp",
			"invoker_chaos_meteor",
			"invoker_deafening_blast"
		],
		comboSequence: COMBO_SPELLS
	},
	{
		id: 1,
		name: "Eul One-Shot (QE)",
		tag: "EUL'S ONE-SHOT",
		desc: "QE Core (Lv 8-15)",
		startingSpells: ["invoker_sun_strike", "invoker_chaos_meteor"],
		sequenceActions: [
			"item_cyclone",
			"invoker_sun_strike",
			"invoker_chaos_meteor",
			"invoker_deafening_blast",
			"invoker_cold_snap"
		],
		comboSequence: [
			"invoker_sun_strike",
			"invoker_chaos_meteor",
			"invoker_deafening_blast",
			"invoker_cold_snap"
		]
	},
	{
		id: 2,
		name: "Cold Snap + Urn",
		tag: "COLD SNAP + URN",
		desc: "Early Gank (Lv 3-9)",
		startingSpells: ["invoker_cold_snap", "invoker_forge_spirit"],
		sequenceActions: [
			"invoker_forge_spirit",
			"invoker_cold_snap",
			"item_urn_of_shadows",
			"item_rod_of_atos",
			"invoker_alacrity",
			"invoker_sun_strike"
		],
		comboSequence: [
			"invoker_forge_spirit",
			"invoker_cold_snap",
			"invoker_alacrity",
			"invoker_sun_strike",
			"invoker_ice_wall"
		]
	},
	{
		id: 3,
		name: "Quas-Wex EMP (QW)",
		tag: "QUAS-WEX EMP",
		desc: "Disruptor (Lv 6-14)",
		startingSpells: ["invoker_tornado", "invoker_emp"],
		sequenceActions: [
			"invoker_tornado",
			"invoker_emp",
			"invoker_cold_snap",
			"item_urn_of_shadows"
		],
		comboSequence: ["invoker_tornado", "invoker_emp", "invoker_cold_snap"]
	},
	{
		id: 4,
		name: "Late Game / Refresher",
		tag: "LATE GAME",
		desc: "Full Teamfight (Lv 18+)",
		startingSpells: ["invoker_tornado", "invoker_chaos_meteor"],
		sequenceActions: [
			"item_sheepstick",
			"invoker_tornado",
			"invoker_chaos_meteor",
			"invoker_deafening_blast",
			"item_refresher"
		],
		comboSequence: [
			"invoker_tornado",
			"invoker_emp",
			"invoker_sun_strike",
			"invoker_chaos_meteor",
			"invoker_deafening_blast",
			"invoker_ice_wall",
			"invoker_cold_snap"
		]
	},
	{
		id: 5,
		name: "Tornado Meteor Blast",
		tag: "BURST COMBO",
		desc: "Classic 3-Spell Burst",
		startingSpells: ["invoker_tornado", "invoker_chaos_meteor"],
		sequenceActions: [
			"invoker_tornado",
			"invoker_chaos_meteor",
			"invoker_deafening_blast",
			"invoker_sun_strike",
			"invoker_cold_snap"
		],
		comboSequence: [
			"invoker_tornado",
			"invoker_chaos_meteor",
			"invoker_deafening_blast",
			"invoker_sun_strike",
			"invoker_cold_snap"
		]
	},
	{
		id: 6,
		name: "Ice Wall Lockdown",
		tag: "ICE WALL LOCK",
		desc: "Tornado -> Wall -> Meteor",
		startingSpells: ["invoker_tornado", "invoker_ice_wall"],
		sequenceActions: [
			"invoker_tornado",
			"invoker_ice_wall",
			"invoker_chaos_meteor",
			"invoker_cold_snap",
			"invoker_sun_strike"
		],
		comboSequence: [
			"invoker_tornado",
			"invoker_ice_wall",
			"invoker_chaos_meteor",
			"invoker_cold_snap",
			"invoker_sun_strike"
		]
	}
]

const heroNode = addHeroComboNode("Invoker Combo", "npc_dota_hero_invoker", 0)
heroNode.IconTint = false
heroNode.IconAspectRatio = 1

const comboEnabled = heroNode.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Invoker combo script",
	-1
)
const comboKey = heroNode.AddKeybind("Combo Key", "D", "Hold to execute Invoker combo")
const lockTargetEnabled = heroNode.AddToggle(
	"Lock Target During Combo",
	true,
	"Lock onto the selected target hero while holding Combo Key"
)
const comboRadius = heroNode.AddSlider("Target Search Radius", 800, 300, 1500)
const hitChanceDropdown = heroNode.AddDropdown(
	"Skillshot Hit Chance",
	["Low", "Medium", "High"],
	1,
	"Minimum prediction confidence required for Tornado, EMP, Meteor, Sun Strike, and Deafening Blast"
)
const smartTornadoGuard = heroNode.AddToggle(
	"Smart Tornado Guard",
	true,
	"Avoid casting Tornado on enemies already stunned/hexed or under incoming Sun Strike / Chaos Meteor"
)

const useCataclysm = heroNode.AddToggle(
	"Use Cataclysm",
	true,
	"Cast Cataclysm (self-cast Sun Strike) instead of regular Sun Strike when Aghanim's Scepter Exort upgrade is active"
)
const scepterUpgrade = heroNode.AddDropdown(
	"Aghanim Scepter Mode",
	[
		"Auto Detect",
		"Exort Upgrade (Cataclysm)",
		"Quas Upgrade (Ice Wall Vector)",
		"Wex Upgrade / None"
	],
	0,
	"Auto Detect checks your active Aghanim's Scepter upgrade in real time; override manually if needed"
)

const itemsSelector = heroNode.AddImageSelector(
	"Use Items",
	COMBO_ITEMS,
	new Map(COMBO_ITEMS.map(item => [item, item !== "item_black_king_bar"])),
	"Toggle item usage in the combo"
)

const blinkNode = heroNode.AddNode(
	"Blink Initiation",
	ImageData.GetItemTexture("item_blink")
)
blinkNode.IconTint = false
const blinkMode = blinkNode.AddDropdown(
	"Blink Mode",
	["Auto (Smart Range)", "Aggressive (Close for Hex / Ice Wall)", "Disabled"],
	0,
	"How Blink Dagger initiates onto the locked combo target"
)
const blinkMaxEnemies = blinkNode.AddSlider(
	"Max Enemies Near Target for Blink",
	3,
	1,
	5,
	0,
	"Skip Blink initiation if at least this many enemy heroes are near the target (5 = ignore)"
)

const bkbMinEnemies = heroNode.AddSlider(
	"BKB Min Nearby Enemies",
	2,
	1,
	5,
	0,
	"Cast Black King Bar during combo (when enabled in Use Items) if at least this many enemies are within 900 range"
)

const microForgeSpiritsEnabled = heroNode.AddToggle(
	"Micro Forge Spirits in Combo",
	true,
	"Automatically command controllable Forge Spirits to attack your locked combo target"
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

const autoSwitchOrbs = heroNode.AddToggle(
	"Auto Switch Orbs in Combat",
	true,
	"Automatically switch orbs during combat/orbwalk for damage or speed, and 3x Wex on Ghost Walk"
)
const combatOrbPreference = heroNode.AddDropdown(
	"Combat Orb Preference",
	["Auto by Build", "Exort (Damage)", "Wex (Attack/Move Speed)", "Quas (Regen)"],
	0,
	"Which orb triplet to maintain while fighting and orbwalking"
)
const showWorldIndicators = heroNode.AddToggle(
	"Show Visual Indicators",
	true,
	"Draw target lock ring, predicted Sun Strike impact circle, and Ice Wall alignment visuals"
)

const templatesNode = heroNode.AddNode(
	"Combo Templates & Floating HUD",
	"panorama/images/hud/reborn/icon_inventory_png.vtex_c"
)
const activeTemplateDropdown = templatesNode.AddDropdown(
	"Active Template",
	COMBO_TEMPLATES.map(tmpl => tmpl.name),
	0,
	"Select active combo template. Can also be selected via on-screen Floating HUD Panel"
)
const autoPrepareSpells = templatesNode.AddToggle(
	"Auto Prepare Starting Spells",
	true,
	"Automatically invoke the 2 starting spells when switching templates"
)

const floatingHudNode = templatesNode.AddNode("Floating HUD Settings")
const floatingHudEnabled = floatingHudNode.AddToggle("Show Floating HUD Panel", true)
const floatingHudKey = floatingHudNode.AddKeybind(
	"Toggle HUD Key",
	"None",
	"Key to toggle on-screen Floating HUD Panel visibility"
)
const floatingHudX = floatingHudNode.AddSlider("HUD Position X", 350, 0, 3840)
const floatingHudY = floatingHudNode.AddSlider("HUD Position Y", 180, 0, 2160)

const comboSequenceGrid = heroNode.AddDynamicImageSelector(
	"Combo Order (Dynamic Combo)",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true])),
	true
)

const autoSkillNode = heroNode.AddNode(
	"Auto Skill",
	ImageData.GetHeroTexture("npc_dota_hero_invoker", true),
	"",
	0
)
autoSkillNode.IconTint = false
autoSkillNode.IconAspectRatio = 1

const cataclysmHotkey = autoSkillNode.AddKeybind(
	"Cataclysm Hotkey",
	"",
	"Hotkey to invoke Sun Strike (if needed) and cast Cataclysm immediately",
	0
)

const autoSkillConfigs = new Map<
	string,
	{ key: MenuSDK.Keybind; mode: MenuSDK.Dropdown }
>()
const autoSkillDisplayNames = [
	"Cold Snap",
	"Ghost Walk",
	"Ice Wall",
	"EMP",
	"Tornado",
	"Alacrity",
	"Sun Strike",
	"Chaos Meteor",
	"Forge Spirit",
	"Deafening Blast"
]
const autoSkillInternalNames = [
	"invoker_cold_snap",
	"invoker_ghost_walk",
	"invoker_ice_wall",
	"invoker_emp",
	"invoker_tornado",
	"invoker_alacrity",
	"invoker_sun_strike",
	"invoker_chaos_meteor",
	"invoker_forge_spirit",
	"invoker_deafening_blast"
]
for (let i = 0; i < autoSkillDisplayNames.length; i++) {
	const displayName = autoSkillDisplayNames[i]
	const internalName = autoSkillInternalNames[i]
	const spellNode = autoSkillNode.AddNode(
		displayName,
		ImageData.GetSpellTexture(internalName),
		"",
		0
	)
	const hotkey = spellNode.AddKeybind("Hotkey", "", `Hotkey to trigger ${displayName}`)
	const mode = spellNode.AddDropdown(
		"Mode",
		["Auto Use", "Only Craft"],
		0,
		"Auto Use: invoke + cast immediately. Only Craft: prepare spell for manual use."
	)
	autoSkillConfigs.set(internalName, { key: hotkey, mode })
}

const escapeNode = heroNode.AddNode(
	"Auto Ghost Walk Escape",
	ImageData.GetSpellTexture("invoker_ghost_walk"),
	"",
	0
)
const autoGhostWalkEnabled = escapeNode.AddToggle(
	"Enable Auto Ghost Walk",
	false,
	"Automatically invoke and cast Ghost Walk + 3x Wex when HP falls below threshold with enemies nearby"
)
const autoGhostWalkHpPct = escapeNode.AddSlider(
	"Escape HP Threshold %",
	22,
	5,
	60,
	0,
	"Trigger Auto Ghost Walk when Invoker's HP percentage is below this threshold"
)

const disruptNode = heroNode.AddNode(
	"Auto Disrupt",
	ImageData.GetSpellTexture("invoker_cold_snap"),
	"",
	0
)
const enableDisrupt = disruptNode.AddToggle(
	"Enable Auto Disrupt",
	true,
	"Auto cancel enemy channeling (TP, Enigma ult, etc.) using Cold Snap (close) or Tornado (far)"
)
const disruptSkills = disruptNode.AddImageSelector(
	"Disrupt Skills",
	["invoker_cold_snap", "invoker_tornado"],
	new Map([
		["invoker_cold_snap", true],
		["invoker_tornado", true]
	]),
	"Toggle which skills to use for disrupting"
)
const disruptInvis = disruptNode.AddToggle(
	"Disrupt in Invis",
	false,
	"Allow auto disrupt while Invoker is invisible (Ghost Walk, Shadow Blade, etc.)"
)

const sunstrikeNode = heroNode.AddNode(
	"Auto Sunstrike",
	ImageData.GetSpellTexture("invoker_sun_strike"),
	"",
	0
)
const enableSunstrike = sunstrikeNode.AddToggle(
	"Enable Auto Sunstrike",
	true,
	"Auto cast Sunstrike on stunned/channeled enemies or predicted walking low-HP enemies"
)
const sunstrikeOnStun = sunstrikeNode.AddToggle(
	"Sunstrike on Stunned/Channeled",
	true,
	"Cast Sunstrike on enemies that are stunned or channeling (outside Cold Snap/Tornado range)"
)
const sunstrikeOnWalk = sunstrikeNode.AddToggle(
	"Sunstrike Walking Prediction",
	true,
	"Predict enemy movement and Sunstrike if they're low enough to kill"
)
const sunstrikeWalkHitChance = sunstrikeNode.AddDropdown(
	"Walking Prediction Hit Chance",
	["Medium", "High"],
	1,
	"Minimum hit confidence required for global walking Sunstrike snipes"
)
const sunstrikeKillCheck = sunstrikeNode.AddToggle(
	"Walking Lethal Damage Check",
	true,
	"Require calculated Sun Strike damage to be fatal (or combined with HP threshold) before sniping walking enemies"
)
const sunstrikeHPThreshold = sunstrikeNode.AddSlider(
	"Walking Kill HP Threshold %",
	30,
	1,
	65,
	1,
	"Maximum enemy HP percentage allowed for walking Sunstrike snipes"
)
const sunstrikeInvis = sunstrikeNode.AddToggle(
	"Sunstrike in Invis",
	false,
	"Allow auto Sunstrike while Invoker is invisible (Ghost Walk, Shadow Blade, etc.)"
)

const autoCataclysmNode = heroNode.AddNode(
	"Auto Cataclysm",
	ImageData.GetSpellTexture("invoker_sun_strike"),
	"",
	0
)
const enableAutoCataclysm = autoCataclysmNode.AddToggle(
	"Enable Auto Cataclysm",
	true,
	"Automatically cast Cataclysm when enough enemies are stunned/disabled or trapped in big ultimates"
)
const cataclysmMinStunned = autoCataclysmNode.AddSlider(
	"Min Stunned / Rooted Enemies",
	2,
	1,
	5,
	1,
	"Minimum number of stunned or rooted enemies on the map to trigger Cataclysm"
)
const cataclysmOnBigUlts = autoCataclysmNode.AddToggle(
	"Trigger on Major Teamfight Disables",
	true,
	"Auto-cast Cataclysm if enemies are caught in Chronosphere, Black Hole, Reverse Polarity, etc."
)
const cataclysmMinBigUlts = autoCataclysmNode.AddSlider(
	"Min Enemies in Major Disables",
	1,
	1,
	5,
	1,
	"Minimum number of enemies caught in major crowd control to trigger Cataclysm"
)
const cataclysmAutoInvoke = autoCataclysmNode.AddToggle(
	"Auto-Invoke for Cataclysm",
	true,
	"Automatically invoke Sun Strike if it is not currently in slot D/F when Cataclysm conditions are met"
)
const cataclysmInvis = autoCataclysmNode.AddToggle(
	"Allow Cataclysm in Invis",
	false,
	"Allow auto Cataclysm while Invoker is invisible (Ghost Walk, Shadow Blade, etc.)"
)

const pSDK = new ParticlesSDK()
const canvas = new MenuSDK.Canvas("mm44x-aio:invoker-combo", MenuSDK.EPanelLayer.Screen)
const sleeper = new TickSleeper()
const spiritMicroSleeper = new TickSleeper()

const sharedPredOut = new PredictionOutput()
const sharedTimelineOut = new CastTimeline()

const panelBgColor = Color.Black.SetA(185)
const borderWhite70 = Color.White.SetA(70)
const borderWhite40 = Color.White.SetA(40)
const headerBgColor = Color.Black.SetA(225)
const rowActiveBgColor = Color.Green.SetA(45)
const rowInactiveBgColor = Color.Black.SetA(140)
const footerBgColor = Color.Black.SetA(200)
const iconYellowBorder = Color.Yellow.SetA(160)
const iconGreenBorder = Color.Green.SetA(220)
const footerGreenBorder = Color.Green.SetA(140)
const footerRedBorder = Color.Red.SetA(140)
const transparentColor = new Color(0, 0, 0, 0)
const targetRingColor = new Color(100, 200, 255, 220)
const sunstrikeRingFill = new Color(255, 140, 40, 45)
const sunstrikeRingStroke = new Color(255, 175, 55, 220)
const iceWallLineColor = new Color(120, 220, 255, 210)
const badgeActiveColor = new Color(90, 235, 130, 255)
const badgeIdleColor = new Color(180, 185, 195, 255)

const drawVecPos = new Vector2(0, 0)
const drawVecSize = new Vector2(0, 0)
const drawHeaderSize = new Vector2(0, 0)
const drawRowPos = new Vector2(0, 0)
const drawRowSize = new Vector2(0, 0)
const drawTextPos = new Vector2(0, 0)
const drawIconPos = new Vector2(0, 0)
const drawIconSize = new Vector2(24, 24)
const drawDotPos = new Vector2(0, 0)
const drawDotSize = new Vector2(6, 6)
const drawFooterPos = new Vector2(0, 0)
const drawFooterSize = new Vector2(0, 0)
const scratchWorldPos = new Vector3()
const scratchIceStart = new Vector3()
const scratchIceEnd = new Vector3()
const scratchMovePos = new Vector3()

const HUD_WIDTH = 340
const HUD_HEADER_HEIGHT = 26
const HUD_ROW_HEIGHT = 44
const HUD_FOOTER_HEIGHT = 28

let isDraggingHud = false
let dragOffsetX = 0
let dragOffsetY = 0
let hasDrawnCanvas = false

let lockedTarget: Nullable<Hero>
let ringTargetIndex = -1
let lastCastOrder: Nullable<ExecuteOrder>

let pendingPrepareSpells: string[] = []
let pendingInvokeSpell = ""
let pendingInvokeAt = 0
let lastIceWallAlignAt = 0
let pendingAutoCataclysm = false
let pendingCataclysmManual = false
let pendingGhostWalkEscape = false
let pendingAutoSkill: Nullable<string>
let autoSkillCursorPos: Nullable<Vector3>

let pendingSunstrikeTarget: Nullable<Hero>
let pendingSunstrikeMode: "stun" | "walk" = "stun"
let lastCataclysmCast = 0
let lastSunstrikeCastAt = 0
let lastSunstrikeTargetIndex = -1

let drawSunstrikeUntil = 0
let drawSunstrikeRadius = 175
let drawIceWallUntil = 0

function hasLocalHero(): boolean {
	const hero = LocalPlayer?.Hero
	return Boolean(hero && hero.IsValid && hero.Name === "npc_dota_hero_invoker")
}

function canHeroAct(hero: Hero): boolean {
	return (
		hero.IsValid &&
		hero.IsAlive &&
		!hero.IsStunned &&
		!hero.IsHexed &&
		!hero.IsChanneling
	)
}

function canHeroCastSpells(hero: Hero): boolean {
	return canHeroAct(hero) && !hero.IsSilenced
}

function canHeroUseItems(hero: Hero): boolean {
	return canHeroAct(hero) && !hero.IsMuted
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

function canIssueOrder(hero: Hero): boolean {
	return (
		!hasOrderBeenIssued() &&
		OrderPolicy.YieldOf(hero, invokerOwner) === EOrderYield.None &&
		!ExecuteOrder.CastOnItsWay(hero) &&
		!isOrderPending(lastCastOrder)
	)
}

function clearCanvasIfDrawn(): void {
	if (hasDrawnCanvas) {
		hasDrawnCanvas = false
		canvas.Clear()
	}
}

function destroyTargetRing(): void {
	if (ringTargetIndex !== -1) {
		ringTargetIndex = -1
		pSDK.DestroyByKey("invoker_target_ring")
	}
}

function clearComboTarget(): void {
	lockedTarget = undefined
	destroyTargetRing()
	OrderPolicy.Release(invokerOwner)
}

function resetState(): void {
	sleeper.ResetTimer()
	spiritMicroSleeper.ResetTimer()
	lastCastOrder = undefined
	pendingAutoSkill = undefined
	autoSkillCursorPos = undefined
	pendingSunstrikeTarget = undefined
	pendingInvokeSpell = ""
	pendingInvokeAt = 0
	lastIceWallAlignAt = 0
	pendingAutoCataclysm = false
	pendingCataclysmManual = false
	pendingGhostWalkEscape = false
	isDraggingHud = false
	pendingPrepareSpells = []
	lastCataclysmCast = 0
	lastSunstrikeCastAt = 0
	lastSunstrikeTargetIndex = -1
	drawSunstrikeUntil = 0
	drawIceWallUntil = 0
	clearComboTarget()
	hasDrawnCanvas = false
	pSDK.DestroyAll()
	canvas.Clear()
}

function isInvokerSpellValid(
	ability: Nullable<Ability>
): ability is invoker_spell_extends {
	return ability !== undefined && ability.IsValid
}

function getInvokerSpell(hero: Hero, spellName: string): Nullable<invoker_spell_extends> {
	if (spellName === "invoker_ice_wall") {
		const ad = hero.GetAbilityByName("invoker_ice_wall_ad")
		if (isInvokerSpellValid(ad) && !ad.IsHidden) {
			return ad
		}
	}
	const primary = hero.GetAbilityByName(spellName)
	if (isInvokerSpellValid(primary)) {
		return primary
	}
	const adVariant = hero.GetAbilityByName(`${spellName}_ad`)
	return isInvokerSpellValid(adVariant) ? adVariant : undefined
}

function getActiveIceWallAbility(hero: Hero): Nullable<invoker_ice_wall> {
	const ad = hero.GetAbilityByName("invoker_ice_wall_ad")
	if (ad instanceof invoker_ice_wall && ad.IsValid && !ad.IsHidden) {
		return ad
	}
	const base = hero.GetAbilityByName("invoker_ice_wall")
	return base instanceof invoker_ice_wall && base.IsValid ? base : undefined
}

function getInvokeAbility(hero: Hero): Nullable<Ability> {
	const ability = hero.GetAbilityByName("invoker_invoke")
	return ability && ability.IsValid ? ability : undefined
}

function hasExortScepter(hero: Hero, sunStrike?: Ability): boolean {
	const mode = scepterUpgrade.SelectedID
	if (mode === 1) {
		return hero.HasScepter
	}
	if (mode === 2 || mode === 3) {
		return false
	}
	const ss = sunStrike ?? getInvokerSpell(hero, "invoker_sun_strike")
	return ss instanceof invoker_sun_strike && ss.CataclysmCount > 0
}

function hasQuasScepter(hero: Hero, iceWall?: Ability): boolean {
	const mode = scepterUpgrade.SelectedID
	if (mode === 2) {
		return hero.HasScepter
	}
	if (mode === 1 || mode === 3) {
		return false
	}
	const wall = iceWall ?? getActiveIceWallAbility(hero)
	return wall instanceof invoker_ice_wall && wall.IsGlacier
}

function getMinHitChance(): EHitChance {
	switch (hitChanceDropdown.SelectedID) {
		case 0:
			return EHitChance.Low
		case 2:
			return EHitChance.High
		default:
			return EHitChance.Medium
	}
}

function getLiftBuff(target: Hero): Nullable<Modifier> {
	const buffs = target.Buffs
	for (let i = 0, end = buffs.length; i < end; i++) {
		const buff = buffs[i]
		if (buff.IsValid && LIFT_MODIFIER_NAMES.includes(buff.Name)) {
			return buff
		}
	}
	return undefined
}

function hasSpellBlock(target: Hero): boolean {
	return target.HasLinkenAtTime(0.05) || target.IsLinkensProtected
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

function prepareHeroOrder(
	order: Parameters<typeof ExecuteOrder.PrepareOrder>[0],
	track = true
): ExecuteOrder {
	const prepared = ExecuteOrder.PrepareOrder({
		...order,
		owner: invokerOwner,
		replaces: order.replaces ?? true
	})
	claimOrder()
	if (track) {
		lastCastOrder = prepared
	}
	return prepared
}

function castNoTarget(hero: Hero, ability: Ability, showEffects = true): ExecuteOrder {
	return prepareHeroOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [hero],
		ability: ability.Index,
		queue: false,
		showEffects,
		isPlayerInput: false
	})
}

function castTarget(
	hero: Hero,
	ability: Ability,
	target: Unit,
	showEffects = true
): ExecuteOrder {
	return prepareHeroOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		issuers: [hero],
		target: target.Index,
		ability: ability.Index,
		queue: false,
		showEffects,
		isPlayerInput: false
	})
}

function castPosition(
	hero: Hero,
	ability: Ability,
	position: Vector3,
	aimAt?: Unit,
	showEffects = true
): ExecuteOrder {
	return prepareHeroOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		issuers: [hero],
		position: position.Clone(),
		ability: ability.Index,
		aimAt,
		queue: false,
		showEffects,
		isPlayerInput: false
	})
}

function castAltToggle(hero: Hero, ability: Ability): ExecuteOrder {
	return prepareHeroOrder(
		{
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE_ALT,
			issuers: [hero],
			ability: ability.Index,
			queue: false,
			showEffects: false,
			isPlayerInput: false
		},
		false
	)
}

function castVectorTarget(
	hero: Hero,
	ability: Ability,
	origin: Vector3,
	endPos: Vector3
): ExecuteOrder {
	const order = hero.CastVectorTargetPosition(ability, origin.Clone(), endPos.Clone())
	claimOrder()
	lastCastOrder = order
	return order
}

function moveToPosition(hero: Hero, pos: Vector3): ExecuteOrder {
	return prepareHeroOrder(
		{
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION,
			issuers: [hero],
			position: pos.Clone(),
			computed: true,
			queue: false,
			showEffects: false,
			isPlayerInput: false
		},
		false
	)
}

function sleepAfterCast(ability: Ability, extraMs = 95): void {
	sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + extraMs)
}

function getDesiredCombatOrb(hero: Hero): OrbKind {
	switch (combatOrbPreference.SelectedID) {
		case 1:
			return "exort"
		case 2:
			return "wex"
		case 3:
			return "quas"
		default: {
			const wex = hero.GetAbilityByName("invoker_wex")
			if (activeTemplateDropdown.SelectedID === 3 && wex && wex.Level > 0) {
				return "wex"
			}
			const exort = hero.GetAbilityByName("invoker_exort")
			const quas = hero.GetAbilityByName("invoker_quas")
			const exortLv = exort ? exort.Level : 0
			const wexLv = wex ? wex.Level : 0
			const quasLv = quas ? quas.Level : 0
			if (exortLv >= wexLv && exortLv > 0) {
				return "exort"
			}
			if (wexLv > 0) {
				return "wex"
			}
			return quasLv > 0 ? "quas" : "exort"
		}
	}
}

function getOrbAbility(hero: Hero, orb: OrbKind): Nullable<Ability> {
	return hero.GetAbilityByName(`invoker_${orb}`)
}

function countHeldOrb(hero: Hero, orb: OrbKind): number {
	const modName = `modifier_invoker_${orb}_instance`
	let count = 0
	const buffs = hero.Buffs
	for (let i = 0, end = buffs.length; i < end; i++) {
		const buff = buffs[i]
		if (buff.IsValid && buff.Name === modName) {
			count++
		}
	}
	return count
}

function switchOrbs(hero: Hero, orb: OrbKind, allowInGhostWalk = false): boolean {
	if (!autoSwitchOrbs.value) {
		return false
	}
	if (hero.IsInvisible && !allowInGhostWalk) {
		return false
	}
	const orbAbility = getOrbAbility(hero, orb)
	if (!orbAbility || !orbAbility.IsValid || orbAbility.Level <= 0) {
		return false
	}
	const held = countHeldOrb(hero, orb)
	if (held >= 3) {
		return false
	}
	const missing = 3 - held
	for (let i = 0; i < missing; i++) {
		ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
			issuers: [hero],
			ability: orbAbility.Index,
			owner: invokerOwner,
			queue: false,
			showEffects: false,
			isPlayerInput: false
		})
	}
	return true
}

function canCraftSpell(hero: Hero, spell: invoker_spell_extends): boolean {
	if (typeof spell.CanCraft === "boolean") {
		return spell.CanCraft
	}
	const baseName = spell.Name.replace(/_ad$/, "")
	const orbs = SPELL_ORBS[baseName]
	if (orbs === undefined) {
		return spell.Level > 0
	}
	for (let i = 0; i < orbs.length; i++) {
		const orbAbility = getOrbAbility(hero, orbs[i])
		if (!orbAbility || !orbAbility.IsValid || orbAbility.Level <= 0) {
			return false
		}
	}
	return true
}

function isSpellInvoked(spell: invoker_spell_extends): boolean {
	if (!spell.IsHidden) {
		return true
	}
	if (typeof spell.IsInvoked === "boolean" && spell.IsInvoked) {
		return true
	}
	const baseName = spell.Name.replace(/_ad$/, "")
	return (
		pendingInvokeSpell === baseName && GameState.RawGameTime - pendingInvokeAt < 0.28
	)
}

function invokeInvokerSpell(
	hero: Hero,
	spell: invoker_spell_extends,
	requireCastMana = true
): boolean {
	if (isSpellInvoked(spell) || !canCraftSpell(hero, spell)) {
		return false
	}
	const invokeAbility = getInvokeAbility(hero)
	if (!invokeAbility || !invokeAbility.CanBeCasted()) {
		return false
	}
	if (requireCastMana && hero.Mana < spell.ManaCost + invokeAbility.ManaCost) {
		return false
	}

	const baseName = spell.Name.replace(/_ad$/, "")
	const sdkOrbs = Array.isArray(spell.OrbsToCast) ? spell.OrbsToCast : undefined
	if (sdkOrbs !== undefined) {
		for (let i = 0; i < sdkOrbs.length; i++) {
			const orbAbility = sdkOrbs[i]
			if (!orbAbility || !orbAbility.IsValid || orbAbility.Level <= 0) {
				return false
			}
		}
		for (let i = 0; i < sdkOrbs.length; i++) {
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: sdkOrbs[i].Index,
				owner: invokerOwner,
				queue: false,
				showEffects: false,
				isPlayerInput: false
			})
		}
	} else {
		const recipe = SPELL_ORBS[baseName]
		if (recipe === undefined) {
			return false
		}
		for (let i = 0; i < recipe.length; i++) {
			const orbAbility = getOrbAbility(hero, recipe[i])
			if (!orbAbility || !orbAbility.IsValid || orbAbility.Level <= 0) {
				return false
			}
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
				issuers: [hero],
				ability: orbAbility.Index,
				owner: invokerOwner,
				queue: false,
				showEffects: false,
				isPlayerInput: false
			})
		}
	}

	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		issuers: [hero],
		ability: invokeAbility.Index,
		owner: invokerOwner,
		queue: false,
		showEffects: true,
		isPlayerInput: false
	})
	pendingInvokeSpell = baseName
	pendingInvokeAt = GameState.RawGameTime
	claimOrder()
	sleeper.Sleep(GameState.InputLag * 1000 + 85)
	return true
}

function getInvokedSpells(hero: Hero): [Nullable<Ability>, Nullable<Ability>] {
	return [hero.Spells[3], hero.Spells[4]]
}

function shouldProtectOlderSlot(
	hero: Hero,
	readyInvokedWaiting: ReadonlySet<string>
): boolean {
	const olderSlot = hero.Spells[4]
	if (!olderSlot || !olderSlot.IsValid || olderSlot.IsEmpty || olderSlot.IsHidden) {
		return false
	}
	return readyInvokedWaiting.has(olderSlot.Name.replace(/_ad$/, ""))
}

function isSelectorItemEnabled(itemName: string): boolean {
	if (BLINK_NAMES.includes(itemName)) {
		return itemsSelector.IsEnabled("item_blink")
	}
	if (itemName === "item_wind_waker") {
		return (
			itemsSelector.IsEnabled("item_wind_waker") ||
			itemsSelector.IsEnabled("item_cyclone")
		)
	}
	if (itemName === "item_gungir") {
		return itemsSelector.IsEnabled("item_rod_of_atos")
	}
	if (itemName === "item_bloodthorn") {
		return (
			itemsSelector.IsEnabled("item_bloodthorn") ||
			itemsSelector.IsEnabled("item_orchid")
		)
	}
	if (itemName === "item_spirit_vessel") {
		return (
			itemsSelector.IsEnabled("item_spirit_vessel") ||
			itemsSelector.IsEnabled("item_urn_of_shadows")
		)
	}
	if (itemName === "item_refresher_shard") {
		return itemsSelector.IsEnabled("item_refresher")
	}
	if (itemName.startsWith("item_dagon")) {
		return itemsSelector.IsEnabled("item_dagon")
	}
	return itemsSelector.IsEnabled(itemName)
}

function isItemEnabledForCombo(itemName: string, templateId: number): boolean {
	if (!isSelectorItemEnabled(itemName)) {
		return false
	}
	if (templateId === 0) {
		return true
	}

	switch (templateId) {
		case 1:
			return (
				itemName === "item_cyclone" ||
				itemName === "item_wind_waker" ||
				BLINK_NAMES.includes(itemName) ||
				itemName === "item_urn_of_shadows" ||
				itemName === "item_spirit_vessel" ||
				itemName === "item_sheepstick" ||
				itemName === "item_black_king_bar"
			)
		case 2:
			return (
				itemName === "item_urn_of_shadows" ||
				itemName === "item_spirit_vessel" ||
				itemName === "item_rod_of_atos" ||
				itemName === "item_gungir" ||
				BLINK_NAMES.includes(itemName) ||
				itemName === "item_orchid" ||
				itemName === "item_bloodthorn"
			)
		case 3:
			return (
				itemName === "item_urn_of_shadows" ||
				itemName === "item_spirit_vessel" ||
				itemName === "item_rod_of_atos" ||
				itemName === "item_gungir" ||
				itemName === "item_orchid" ||
				itemName === "item_bloodthorn" ||
				BLINK_NAMES.includes(itemName)
			)
		case 4:
		case 5:
		case 6:
			return (
				itemName === "item_sheepstick" ||
				itemName === "item_nullifier" ||
				itemName === "item_orchid" ||
				itemName === "item_bloodthorn" ||
				itemName === "item_rod_of_atos" ||
				itemName === "item_gungir" ||
				itemName === "item_ethereal_blade" ||
				itemName === "item_veil_of_discord" ||
				itemName === "item_shivas_guard" ||
				itemName.startsWith("item_dagon") ||
				itemName === "item_refresher" ||
				itemName === "item_refresher_shard" ||
				itemName === "item_black_king_bar" ||
				BLINK_NAMES.includes(itemName) ||
				itemName === "item_urn_of_shadows" ||
				itemName === "item_spirit_vessel"
			)
		default:
			return false
	}
}

function getHeroItemByNames(hero: Hero, names: readonly string[]): Nullable<Item> {
	const items = hero.Items
	for (let i = 0, end = names.length; i < end; i++) {
		const targetName = names[i]
		for (let j = 0, jEnd = items.length; j < jEnd; j++) {
			const item = items[j]
			if (item && item.IsValid && item.Name === targetName) {
				return item
			}
		}
	}
	return undefined
}

function getBlinkItem(hero: Hero, templateId: number): Nullable<Item> {
	if (blinkMode.SelectedID === 2 || !isItemEnabledForCombo("item_blink", templateId)) {
		return undefined
	}
	return getHeroItemByNames(hero, BLINK_NAMES)
}

function getRefresherItem(hero: Hero, templateId: number): Nullable<Item> {
	if (!isItemEnabledForCombo("item_refresher", templateId)) {
		return undefined
	}
	return getHeroItemByNames(hero, ["item_refresher_shard", "item_refresher"])
}

function getAtosItem(hero: Hero, templateId: number): Nullable<Item> {
	if (!isItemEnabledForCombo("item_rod_of_atos", templateId)) {
		return undefined
	}
	return getHeroItemByNames(hero, ["item_gungir", "item_rod_of_atos"])
}

function getDagonItem(hero: Hero, templateId: number): Nullable<Item> {
	if (!isItemEnabledForCombo("item_dagon", templateId)) {
		return undefined
	}
	return getHeroItemByNames(hero, DAGON_NAMES)
}

function canCastTargetItem(
	hero: Hero,
	item: Nullable<Item>,
	target: Hero,
	templateId: number
): item is Item {
	if (
		item === undefined ||
		!item.IsValid ||
		!isItemEnabledForCombo(item.Name, templateId)
	) {
		return false
	}
	if (!item.CanBeCasted() || !item.CanTarget(target)) {
		return false
	}
	const maxRange = (item.CastRange > 0 ? item.CastRange : 600) + target.HullRadius
	return hero.Distance2D(target) <= maxRange
}

function getGlacierCastPoints(
	hero: Hero,
	target: Hero,
	iceWall: invoker_ice_wall
): { origin: Vector3; end: Vector3 } {
	const glacierDelay = iceWall.GlacierDelay > 0 ? iceWall.GlacierDelay : 1.0
	const wallLen = iceWall.WallLength > 0 ? iceWall.WallLength : 600
	const pred = target.PredictPosition(glacierDelay, { aim: true })
	const origin = pred.Position.Clone()
	const direction = target.IsMoving
		? target.Forward.Clone()
		: origin.Subtract(hero.Position).Normalize()
	const end = origin.Add(direction.MultiplyScalar(wallLen))
	return { origin, end }
}

function angleDifference(angleA: number, angleB: number): number {
	let diff = angleA - angleB
	while (diff < -Math.PI) {
		diff += Math.PI * 2
	}
	while (diff > Math.PI) {
		diff -= Math.PI * 2
	}
	return diff
}

function getClassicIceWallAction(
	hero: Hero,
	target: Hero,
	iceWall: invoker_ice_wall
): {
	status: "ready" | "align" | "out_of_range"
	movePos?: Vector3
	wallStart: Vector3
	wallEnd: Vector3
} {
	const placeDist = iceWall.PlaceDistance > 0 ? iceWall.PlaceDistance : 200
	const wallLen = iceWall.WallLength > 0 ? iceWall.WallLength : 1120
	const wallWidth = iceWall.WallWidth > 0 ? iceWall.WallWidth : 105
	const maxHalfLen = wallLen * 0.45
	const maxReach = Math.hypot(placeDist, maxHalfLen)
	const pred = target.PredictPosition(GameState.InputLag + iceWall.CastPoint, {
		aim: true
	})
	const predPos = pred.Position

	const fwd = hero.Forward
	const wallCenter = hero.Position.Add(fwd.MultiplyScalar(placeDist))
	const perpDir = new Vector3(-fwd.y, fwd.x, 0)
	const wallStart = wallCenter.Add(perpDir.MultiplyScalar(-maxHalfLen))
	const wallEnd = wallCenter.Add(perpDir.MultiplyScalar(maxHalfLen))

	const toTarget = predPos.Subtract(hero.Position)
	const dist = toTarget.Length2D
	if (dist > maxReach + target.HullRadius) {
		return { status: "out_of_range", wallStart, wallEnd }
	}

	const proj = toTarget.Dot(fwd)
	const lateral = Math.abs(toTarget.Dot(perpDir))
	const depthTolerance = wallWidth * 0.5 + Math.min(35, target.HullRadius * 0.5)

	if (Math.abs(proj - placeDist) <= depthTolerance && lateral <= maxHalfLen) {
		return { status: "ready", wallStart, wallEnd }
	}

	if (dist < Math.max(80, placeDist - depthTolerance)) {
		const stepAwayDir = hero.Position.Subtract(predPos).Normalize()
		if (stepAwayDir.Length2D > 0.1) {
			scratchMovePos.SetVector(
				hero.Position.x + stepAwayDir.x * 120,
				hero.Position.y + stepAwayDir.y * 120,
				hero.Position.z
			)
			if (isWalkableTerrain(scratchMovePos)) {
				return {
					status: "align",
					movePos: scratchMovePos.Clone(),
					wallStart,
					wallEnd
				}
			}
		}
		return { status: "out_of_range", wallStart, wallEnd }
	}

	const safeDist = Math.max(dist, placeDist)
	const alpha = Math.atan2(toTarget.y, toTarget.x)
	const clampedCos = Math.max(-1, Math.min(1, placeDist / safeDist))
	const theta = Math.acos(clampedCos)
	const phi1 = alpha + theta
	const phi2 = alpha - theta
	const currentAngle = Math.atan2(fwd.y, fwd.x)
	const bestPhi =
		Math.abs(angleDifference(phi1, currentAngle)) <
		Math.abs(angleDifference(phi2, currentAngle))
			? phi1
			: phi2

	scratchMovePos.SetVector(
		hero.Position.x + Math.cos(bestPhi) * 95,
		hero.Position.y + Math.sin(bestPhi) * 95,
		hero.Position.z
	)
	if (isWalkableTerrain(scratchMovePos)) {
		return { status: "align", movePos: scratchMovePos.Clone(), wallStart, wallEnd }
	}

	const altPhi = bestPhi === phi1 ? phi2 : phi1
	scratchMovePos.SetVector(
		hero.Position.x + Math.cos(altPhi) * 95,
		hero.Position.y + Math.sin(altPhi) * 95,
		hero.Position.z
	)
	if (isWalkableTerrain(scratchMovePos)) {
		return { status: "align", movePos: scratchMovePos.Clone(), wallStart, wallEnd }
	}

	return { status: "out_of_range", wallStart, wallEnd }
}

function shouldAvoidTornado(target: Hero, liftBuff: Nullable<Modifier>): boolean {
	if (liftBuff !== undefined || target.IsInvulnerable) {
		return true
	}
	if (!smartTornadoGuard.value) {
		return false
	}
	const now = GameState.RawGameTime
	if (target.ImmobileUntil - now >= 0.9 || target.IsHexed) {
		return true
	}
	const buffs = target.Buffs
	for (let i = 0, end = buffs.length; i < end; i++) {
		const buff = buffs[i]
		if (
			buff.IsValid &&
			(NON_DISRUPT_DELAY_MODIFIERS.includes(buff.Name) ||
				BIG_CC_MODIFIERS.includes(buff.Name))
		) {
			return true
		}
	}
	return false
}

function setSunstrikeDraw(pos: Vector3, radius: number): void {
	if (!showWorldIndicators.value) {
		return
	}
	scratchWorldPos.CopyFrom(pos)
	drawSunstrikeRadius = radius > 0 ? radius : 175
	drawSunstrikeUntil = GameState.RawGameTime + 1.85
}

function setIceWallDraw(startPos: Vector3, endPos: Vector3): void {
	if (!showWorldIndicators.value) {
		return
	}
	scratchIceStart.CopyFrom(startPos)
	scratchIceEnd.CopyFrom(endPos)
	drawIceWallUntil = GameState.RawGameTime + 0.5
}

function castSingleSunStrike(
	hero: Hero,
	sunStrike: Ability,
	pos: Vector3,
	aimAt?: Unit
): boolean {
	if (sunStrike.AltCastState) {
		castAltToggle(hero, sunStrike)
		sleeper.Sleep(GameState.InputLag * 1000 + 60)
		return false
	}
	castPosition(hero, sunStrike, pos, aimAt)
	setSunstrikeDraw(pos, sunStrike.AOERadius)
	sleepAfterCast(sunStrike, 110)
	return true
}

function castCataclysmSelf(hero: Hero, sunStrike: Ability): boolean {
	castTarget(hero, sunStrike, hero)
	lastCataclysmCast = GameState.RawGameTime
	sleepAfterCast(sunStrike, 150)
	return true
}

function getLiftWaitStatus(
	ability: Ability,
	hero: Hero,
	target: Hero,
	liftBuff: Nullable<Modifier>
): { canCastNow: boolean; waitingForDrop: boolean; hitDelay: number } {
	const timeline = ability.GetCastTimeline(
		target,
		{ approach: false, prepare: false },
		sharedTimelineOut
	)
	const hitDelay = timeline.HitTime
	if (liftBuff === undefined) {
		return { canCastNow: true, waitingForDrop: false, hitDelay }
	}

	const rem = liftBuff.RemainingTime
	const name = ability.Name.replace(/_ad$/, "")

	if (name === "invoker_alacrity" || name === "invoker_forge_spirit") {
		return { canCastNow: true, waitingForDrop: false, hitDelay }
	}

	if (name === "invoker_sun_strike") {
		const triggerWindow = hitDelay + 0.1
		if (rem <= triggerWindow) {
			return { canCastNow: true, waitingForDrop: false, hitDelay }
		}
		return { canCastNow: false, waitingForDrop: true, hitDelay }
	}

	if (name === "invoker_chaos_meteor") {
		const triggerWindow = hitDelay + 0.1
		if (rem <= triggerWindow) {
			return { canCastNow: true, waitingForDrop: false, hitDelay }
		}
		return { canCastNow: false, waitingForDrop: true, hitDelay }
	}

	if (name === "invoker_emp") {
		const triggerWindow = hitDelay + 0.15
		if (rem <= triggerWindow) {
			return { canCastNow: true, waitingForDrop: false, hitDelay }
		}
		return { canCastNow: false, waitingForDrop: true, hitDelay }
	}

	if (name === "invoker_deafening_blast") {
		const triggerWindow = Math.max(0.02, hitDelay - 0.02)
		if (rem <= triggerWindow) {
			return { canCastNow: true, waitingForDrop: false, hitDelay }
		}
		return { canCastNow: false, waitingForDrop: true, hitDelay }
	}

	if (name === "invoker_ice_wall") {
		if (hasQuasScepter(hero, ability)) {
			const triggerWindow = hitDelay + 0.12
			if (rem <= triggerWindow) {
				return { canCastNow: true, waitingForDrop: false, hitDelay }
			}
			return { canCastNow: false, waitingForDrop: true, hitDelay }
		}
		if (rem <= 0.25) {
			return { canCastNow: true, waitingForDrop: false, hitDelay }
		}
		return { canCastNow: false, waitingForDrop: true, hitDelay }
	}

	if (rem > 0.08) {
		return { canCastNow: false, waitingForDrop: true, hitDelay }
	}
	return { canCastNow: true, waitingForDrop: false, hitDelay }
}

function getSpellCastRange(hero: Hero, ability: Ability): number {
	const name = ability.Name.replace(/_ad$/, "")
	if (name === "invoker_sun_strike") {
		return Infinity
	}
	if (name === "invoker_ice_wall") {
		if (ability instanceof invoker_ice_wall) {
			if (hasQuasScepter(hero, ability)) {
				return ability.GlacierRange > 0 ? ability.GlacierRange : 1100
			}
			const placeDist = ability.PlaceDistance > 0 ? ability.PlaceDistance : 200
			const wallLen = ability.WallLength > 0 ? ability.WallLength : 1120
			return Math.hypot(placeDist, wallLen * 0.45) + 40
		}
		return 550
	}
	return ability.CastRange > 0 ? ability.CastRange : 800
}

function canUseSpellOnTarget(
	hero: Hero,
	ability: invoker_spell_extends,
	target: Hero,
	liftBuff: Nullable<Modifier>,
	isTargetImmune: boolean
): boolean {
	const name = ability.Name.replace(/_ad$/, "")
	if (name === "invoker_forge_spirit") {
		const hasLivingSpirit = EntityManager.GetEntitiesByClass(Unit).some(
			unit =>
				unit.IsValid &&
				unit.Name === "npc_dota_invoker_forged_spirit" &&
				unit.IsAlive &&
				unit.IsControllable
		)
		if (hasLivingSpirit) {
			return false
		}
	}

	if (isTargetImmune && name !== "invoker_sun_strike") {
		return false
	}

	if (
		name === "invoker_sun_strike" &&
		GameState.RawGameTime - lastCataclysmCast < 1.5
	) {
		return false
	}

	if (name === "invoker_tornado" && shouldAvoidTornado(target, liftBuff)) {
		return false
	}

	if (name === "invoker_alacrity" && hero.HasBuffByName("modifier_invoker_alacrity")) {
		return false
	}

	if (ability.Cooldown > 0.1 || !ability.IsManaEnough()) {
		return false
	}

	const range = getSpellCastRange(hero, ability)
	return hero.Distance2D(target) <= range
}

function tryCastInvokerSpell(
	hero: Hero,
	ability: invoker_spell_extends,
	target: Hero,
	liftBuff: Nullable<Modifier>,
	templateId: number
): "casted" | "waiting" | "skipped" {
	const name = ability.Name.replace(/_ad$/, "")
	const minHitChance = getMinHitChance()

	if (
		name === "invoker_ice_wall" &&
		ability instanceof invoker_ice_wall &&
		!hasQuasScepter(hero, ability)
	) {
		const classicAction = getClassicIceWallAction(hero, target, ability)
		if (liftBuff !== undefined) {
			const rem = liftBuff.RemainingTime
			if (rem > 0.65) {
				return "waiting"
			}
			if (rem > 0.25) {
				if (
					classicAction.status === "align" &&
					classicAction.movePos !== undefined
				) {
					setIceWallDraw(classicAction.wallStart, classicAction.wallEnd)
					moveToPosition(hero, classicAction.movePos)
					sleeper.Sleep(90)
					return "casted"
				}
				return "waiting"
			}
		}
		if (classicAction.status === "ready") {
			setIceWallDraw(classicAction.wallStart, classicAction.wallEnd)
			castNoTarget(hero, ability)
			sleepAfterCast(ability)
			return "casted"
		}
		if (classicAction.status === "align" && classicAction.movePos !== undefined) {
			const now = GameState.RawGameTime
			const canStepAlign =
				now - lastIceWallAlignAt >= 0.6 &&
				(liftBuff !== undefined ||
					target.IsStunned ||
					target.IsRooted ||
					target.IsHexed ||
					target.IsSlowed ||
					hero.Distance2D(target) <= 360)
			if (canStepAlign) {
				lastIceWallAlignAt = now
				setIceWallDraw(classicAction.wallStart, classicAction.wallEnd)
				moveToPosition(hero, classicAction.movePos)
				sleeper.Sleep(90)
				return "casted"
			}
		}
		return "skipped"
	}

	const timing = getLiftWaitStatus(ability, hero, target, liftBuff)
	if (!timing.canCastNow) {
		return timing.waitingForDrop ? "waiting" : "skipped"
	}

	if (name === "invoker_sun_strike") {
		const wantCataclysm = useCataclysm.value && hasExortScepter(hero, ability)
		if (wantCataclysm) {
			if (ability instanceof invoker_sun_strike) {
				const timeline = ability.GetCastTimeline(
					hero,
					{ approach: false, prepare: false },
					sharedTimelineOut
				)
				const chance = ability.CataclysmHitChance(target, timeline.HitTime)
				if (
					liftBuff === undefined &&
					target.ImmobileUntil - GameState.RawGameTime < 0.5 &&
					chance < minHitChance
				) {
					return "skipped"
				}
			}
			castCataclysmSelf(hero, ability)
			return "casted"
		}

		ability.Predict(
			target,
			{
				ApproachSearchRange: hero.HullRadius,
				Now: true,
				MinHitChance: minHitChance
			},
			sharedPredOut
		)
		let castPos: Nullable<Vector3>
		if (sharedPredOut.HitChance >= minHitChance) {
			castPos = sharedPredOut.CastPosition.Clone()
		} else if (liftBuff !== undefined) {
			castPos = target
				.PredictPosition(timing.hitDelay, { aim: true })
				.Position.Clone()
		}
		if (castPos !== undefined) {
			castSingleSunStrike(hero, ability, castPos, target)
			return "casted"
		}
		return "skipped"
	}

	if (name === "invoker_chaos_meteor") {
		ability.Predict(
			target,
			{
				ApproachSearchRange: hero.HullRadius,
				Now: true,
				MinHitChance: minHitChance
			},
			sharedPredOut
		)
		let castPos: Nullable<Vector3>
		if (sharedPredOut.HitChance >= minHitChance) {
			castPos = sharedPredOut.CastPosition.Clone()
		} else if (
			liftBuff !== undefined ||
			(sharedPredOut.HitChance >= EHitChance.Low &&
				(target.IsStunned ||
					target.IsRooted ||
					target.IsHexed ||
					target.HasBuffByName("modifier_invoker_cold_snap") ||
					target.HasBuffByName("modifier_invoker_ice_wall_slow_debuff")))
		) {
			castPos = target
				.PredictPosition(timing.hitDelay, { aim: true })
				.Position.Clone()
		}
		if (castPos !== undefined) {
			castPosition(hero, ability, castPos, target)
			sleepAfterCast(ability)
			return "casted"
		}
		return "skipped"
	}

	if (name === "invoker_emp") {
		ability.Predict(
			target,
			{
				ApproachSearchRange: hero.HullRadius,
				Now: true,
				MinHitChance: minHitChance
			},
			sharedPredOut
		)
		let castPos: Nullable<Vector3>
		if (sharedPredOut.HitChance >= minHitChance) {
			castPos = sharedPredOut.CastPosition.Clone()
		} else if (
			liftBuff !== undefined ||
			target.ImmobileUntil > GameState.RawGameTime + 0.4 ||
			target.HasBuffByName("modifier_invoker_ice_wall_slow_debuff")
		) {
			castPos = target
				.PredictPosition(timing.hitDelay, { aim: true })
				.Position.Clone()
		}
		if (castPos !== undefined) {
			castPosition(hero, ability, castPos, target)
			sleepAfterCast(ability)
			return "casted"
		}
		return "skipped"
	}

	if (name === "invoker_tornado") {
		ability.Predict(
			target,
			{
				ApproachSearchRange: hero.HullRadius,
				Now: true,
				MinHitChance: minHitChance
			},
			sharedPredOut
		)
		if (
			sharedPredOut.HitChance >= minHitChance ||
			(sharedPredOut.HitChance >= EHitChance.Low && hero.Distance2D(target) <= 950)
		) {
			castPosition(hero, ability, sharedPredOut.CastPosition, target)
			sleepAfterCast(ability)
			return "casted"
		}
		return "skipped"
	}

	if (name === "invoker_deafening_blast") {
		ability.Predict(
			target,
			{
				ApproachSearchRange: hero.HullRadius,
				Now: true,
				MinHitChance: minHitChance
			},
			sharedPredOut
		)
		let castPos: Nullable<Vector3>
		if (
			sharedPredOut.HitChance >= minHitChance ||
			(sharedPredOut.HitChance >= EHitChance.Low && hero.Distance2D(target) <= 850)
		) {
			castPos = sharedPredOut.CastPosition.Clone()
		} else if (
			liftBuff !== undefined ||
			target.ImmobileUntil > GameState.RawGameTime ||
			hero.Distance2D(target) <= 700
		) {
			castPos = target
				.PredictPosition(timing.hitDelay, { aim: true })
				.Position.Clone()
		}
		if (castPos !== undefined) {
			castPosition(hero, ability, castPos, target)
			sleepAfterCast(ability)
			return "casted"
		}
		return "skipped"
	}

	if (name === "invoker_ice_wall" && ability instanceof invoker_ice_wall) {
		ability.Predict(
			target,
			{
				ApproachSearchRange: hero.HullRadius,
				Now: true,
				MinHitChance: minHitChance
			},
			sharedPredOut
		)
		if (
			sharedPredOut.HitChance >= minHitChance &&
			sharedPredOut.CastDirection.Length2D > 0.1
		) {
			const wallLen = ability.WallLength > 0 ? ability.WallLength : 600
			const origin = sharedPredOut.CastPosition.Clone()
			const end = origin.Add(sharedPredOut.CastDirection.MultiplyScalar(wallLen))
			setIceWallDraw(origin, end)
			castVectorTarget(hero, ability, origin, end)
			sleepAfterCast(ability, 140)
			return "casted"
		}
		if (liftBuff !== undefined) {
			const { origin, end } = getGlacierCastPoints(hero, target, ability)
			setIceWallDraw(origin, end)
			castVectorTarget(hero, ability, origin, end)
			sleepAfterCast(ability, 140)
			return "casted"
		}
		return "skipped"
	}

	if (name === "invoker_alacrity") {
		castTarget(hero, ability, hero)
		sleepAfterCast(ability)
		return "casted"
	}

	if (name === "invoker_forge_spirit") {
		castNoTarget(hero, ability)
		sleepAfterCast(ability)
		return "casted"
	}

	if (name === "invoker_cold_snap") {
		if (target.IsInvulnerable || hasSpellBlock(target)) {
			return "skipped"
		}
		castTarget(hero, ability, target)
		const urnOrVessel = getHeroItemByNames(hero, [
			"item_spirit_vessel",
			"item_urn_of_shadows"
		])
		if (
			canCastTargetItem(hero, urnOrVessel, target, templateId) &&
			!target.HasBuffByName("modifier_item_spirit_vessel_damage") &&
			!target.HasBuffByName("modifier_item_urn_damage")
		) {
			ExecuteOrder.PrepareOrder({
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
				issuers: [hero],
				target: target.Index,
				ability: urnOrVessel.Index,
				owner: invokerOwner,
				queue: false,
				showEffects: true,
				isPlayerInput: false
			})
		}
		sleepAfterCast(ability)
		return "casted"
	}

	return "skipped"
}

function tryBreakSpellBlock(hero: Hero, target: Hero, templateId: number): boolean {
	if (!canHeroUseItems(hero) || target.IsInvulnerable || !hasSpellBlock(target)) {
		return false
	}

	const urnOrVessel = getHeroItemByNames(hero, [
		"item_urn_of_shadows",
		"item_spirit_vessel"
	])
	if (canCastTargetItem(hero, urnOrVessel, target, templateId)) {
		castTarget(hero, urnOrVessel, target)
		sleepAfterCast(urnOrVessel, 85)
		return true
	}

	const atos = getAtosItem(hero, templateId)
	if (
		atos &&
		atos.Name === "item_rod_of_atos" &&
		canCastTargetItem(hero, atos, target, templateId)
	) {
		castTarget(hero, atos, target)
		sleepAfterCast(atos, 85)
		return true
	}

	const orchid = getHeroItemByNames(hero, ["item_orchid", "item_bloodthorn"])
	const hex = getHeroItemByNames(hero, ["item_sheepstick"])
	if (
		hex &&
		canCastTargetItem(hero, hex, target, templateId) &&
		canCastTargetItem(hero, orchid, target, templateId)
	) {
		castTarget(hero, orchid, target)
		sleepAfterCast(orchid, 85)
		return true
	}

	return false
}

function countEnemiesNear(hero: Hero, center: Vector3, radius: number): number {
	let count = 0
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			isRealHero(enemy) &&
			enemy.Position.Distance2D(center) <= radius
		) {
			count++
		}
	}
	return count
}

function tryUseBlinkInitiation(hero: Hero, target: Hero, templateId: number): boolean {
	if (!canHeroUseItems(hero) || hero.IsRooted) {
		return false
	}
	const blink = getBlinkItem(hero, templateId)
	if (!blink || !blink.CanBeCasted()) {
		return false
	}

	const dist = hero.Distance2D(target)
	const aggressive = blinkMode.SelectedID === 1
	const minDistToBlink = aggressive ? 450 : 650
	const desiredGap = aggressive ? 260 : 420
	const maxCastRange = blink.CastRange > 0 ? blink.CastRange : 1200

	if (dist <= minDistToBlink || dist > maxCastRange + desiredGap) {
		return false
	}

	const maxEnemies = blinkMaxEnemies.value
	if (maxEnemies < 5 && countEnemiesNear(hero, target.Position, 950) >= maxEnemies) {
		return false
	}

	const idealPoint = target.Position.Extend2D(hero.Position, desiredGap)
	const distToIdeal = hero.Distance2D(idealPoint)
	const clampedPoint =
		distToIdeal <= maxCastRange
			? idealPoint
			: hero.Position.Extend2D(idealPoint, maxCastRange - 20)

	if (!isWalkableTerrain(clampedPoint)) {
		return false
	}

	castPosition(hero, blink, clampedPoint)
	sleeper.Sleep(GameState.InputLag * 1000 + 85)
	return true
}

function tryUseDefensiveBkb(hero: Hero, templateId: number): boolean {
	if (
		!canHeroUseItems(hero) ||
		!isItemEnabledForCombo("item_black_king_bar", templateId) ||
		hero.IsDebuffImmune ||
		hero.HasBuffByName("modifier_black_king_bar_immune")
	) {
		return false
	}
	const bkb = hero.GetItemByClass(item_black_king_bar)
	if (!bkb || !bkb.CanBeCasted()) {
		return false
	}
	if (countEnemiesNear(hero, hero.Position, 900) < bkbMinEnemies.value) {
		return false
	}
	castNoTarget(hero, bkb)
	sleeper.Sleep(GameState.InputLag * 1000 + 60)
	return true
}

function tryUseTargetComboItems(
	hero: Hero,
	target: Hero,
	liftBuff: Nullable<Modifier>,
	templateId: number
): boolean {
	if (!canHeroUseItems(hero)) {
		return false
	}
	const now = GameState.RawGameTime
	const isTargetImmune = target.IsMagicImmune || target.IsDebuffImmune
	if (isTargetImmune) {
		return false
	}

	if (tryBreakSpellBlock(hero, target, templateId)) {
		return true
	}

	const canClickTarget = !target.IsInvulnerable && liftBuff === undefined
	if (canClickTarget && !hasSpellBlock(target)) {
		const hex = hero.GetItemByClass(item_sheepstick)
		if (
			canCastTargetItem(hero, hex, target, templateId) &&
			!target.IsHexed &&
			target.ImmobileUntil - now <= 0.25
		) {
			castTarget(hero, hex, target)
			sleepAfterCast(hex, 85)
			return true
		}

		const nullifier = hero.GetItemByClass(item_nullifier)
		if (
			canCastTargetItem(hero, nullifier, target, templateId) &&
			!target.HasBuffByName("modifier_item_nullifier_mute")
		) {
			castTarget(hero, nullifier, target)
			sleepAfterCast(nullifier, 85)
			return true
		}

		const atos = getAtosItem(hero, templateId)
		if (
			atos &&
			isItemEnabledForCombo(atos.Name, templateId) &&
			atos.CanBeCasted() &&
			!target.IsStunned &&
			!target.IsRooted &&
			!target.IsHexed &&
			target.ImmobileUntil - now <= 0.25
		) {
			const atosRange =
				(atos.CastRange > 0 ? atos.CastRange : 1100) + target.HullRadius
			if (hero.Distance2D(target) <= atosRange) {
				if (atos.Name === "item_gungir") {
					atos.Predict(
						target,
						{ ApproachSearchRange: hero.HullRadius, Now: true },
						sharedPredOut
					)
					if (sharedPredOut.HitChance >= EHitChance.Medium) {
						castPosition(hero, atos, sharedPredOut.CastPosition, target)
						sleepAfterCast(atos, 85)
						return true
					}
				} else {
					castTarget(hero, atos, target)
					sleepAfterCast(atos, 85)
					return true
				}
			}
		}

		const bloodthornOrOrchid = getHeroItemByNames(hero, [
			"item_bloodthorn",
			"item_orchid"
		])
		if (
			canCastTargetItem(hero, bloodthornOrOrchid, target, templateId) &&
			!target.HasBuffByName("modifier_orchid_malevolence_debuff") &&
			!target.HasBuffByName("modifier_bloodthorn_debuff")
		) {
			castTarget(hero, bloodthornOrOrchid, target)
			sleepAfterCast(bloodthornOrOrchid, 85)
			return true
		}

		const eblade = hero.GetItemByClass(item_ethereal_blade)
		if (canCastTargetItem(hero, eblade, target, templateId) && !target.IsGhost) {
			castTarget(hero, eblade, target)
			sleepAfterCast(eblade, 85)
			return true
		}

		const dagon = getDagonItem(hero, templateId)
		if (canCastTargetItem(hero, dagon, target, templateId)) {
			castTarget(hero, dagon, target)
			sleepAfterCast(dagon, 85)
			return true
		}
	}

	if (isItemEnabledForCombo("item_veil_of_discord", templateId)) {
		const veil = hero.GetItemByClass(item_veil_of_discord)
		if (
			veil &&
			veil.CanBeCasted() &&
			!target.IsInvulnerable &&
			!target.HasBuffByName("modifier_item_veil_of_discord_debuff")
		) {
			if (veil.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET)) {
				const aoe = veil.AOERadius > 0 ? veil.AOERadius : 600
				if (hero.Distance2D(target) <= aoe) {
					castNoTarget(hero, veil)
					sleepAfterCast(veil, 60)
					return true
				}
			} else {
				const range = veil.CastRange > 0 ? veil.CastRange : 1000
				if (hero.Distance2D(target) <= range) {
					castPosition(hero, veil, target.Position, target)
					sleepAfterCast(veil, 85)
					return true
				}
			}
		}
	}

	const tornadoAbility = getInvokerSpell(hero, "invoker_tornado")
	const isTornadoReady = Boolean(
		tornadoAbility &&
		tornadoAbility.Level > 0 &&
		tornadoAbility.Cooldown <= 0.1 &&
		canCraftSpell(hero, tornadoAbility)
	)
	const wantEulSetup =
		templateId === 1 ||
		(templateId === 0 &&
			(!isTornadoReady || !comboSequenceGrid.IsEnabled("invoker_tornado")))

	if (
		wantEulSetup &&
		canClickTarget &&
		!hasSpellBlock(target) &&
		target.ImmobileUntil - now <= 0.5 &&
		!target.IsHexed
	) {
		const cyclone = getHeroItemByNames(hero, ["item_wind_waker", "item_cyclone"])
		if (canCastTargetItem(hero, cyclone, target, templateId)) {
			castTarget(hero, cyclone, target)
			sleepAfterCast(cyclone, 90)
			return true
		}
	}

	return false
}

function tryUseShivasAndRefresher(hero: Hero, target: Hero, templateId: number): boolean {
	if (!canHeroUseItems(hero) || target.IsInvulnerable) {
		return false
	}

	const isTargetImmune = target.IsMagicImmune || target.IsDebuffImmune
	if (!isTargetImmune && isItemEnabledForCombo("item_shivas_guard", templateId)) {
		const shivas = hero.GetItemByClass(item_shivas_guard)
		if (shivas && shivas.CanBeCasted()) {
			const radius = shivas.AOERadius > 0 ? shivas.AOERadius : 900
			if (hero.Distance2D(target) <= radius - 50) {
				castNoTarget(hero, shivas)
				sleeper.Sleep(GameState.InputLag * 1000 + 60)
				return true
			}
		}
	}

	const refresher = getRefresherItem(hero, templateId)
	if (refresher && refresher.CanBeCasted()) {
		// Do not burn Refresher on a near-dead hero or without enough leftover mana to follow up
		if (target.HP < 180 || hero.Mana < refresher.ManaCost + 250) {
			return false
		}
		const meteor = getInvokerSpell(hero, "invoker_chaos_meteor")
		const sunstrike = getInvokerSpell(hero, "invoker_sun_strike")
		const deafening = getInvokerSpell(hero, "invoker_deafening_blast")
		const tornado = getInvokerSpell(hero, "invoker_tornado")

		const meteorOnCd = !meteor || meteor.Level <= 0 || meteor.Cooldown > 2.0
		const sunstrikeOnCd =
			!sunstrike || sunstrike.Level <= 0 || sunstrike.Cooldown > 2.0
		const deafeningOnCd =
			!deafening || deafening.Level <= 0 || deafening.Cooldown > 2.0
		const tornadoOnCd = !tornado || tornado.Level <= 0 || tornado.Cooldown > 2.0

		const cdCount =
			(meteor && meteor.Level > 0 && meteor.Cooldown > 2.0 ? 1 : 0) +
			(sunstrike && sunstrike.Level > 0 && sunstrike.Cooldown > 2.0 ? 1 : 0) +
			(deafening && deafening.Level > 0 && deafening.Cooldown > 2.0 ? 1 : 0) +
			(tornado && tornado.Level > 0 && tornado.Cooldown > 2.0 ? 1 : 0)

		if (
			cdCount >= 2 &&
			meteorOnCd &&
			deafeningOnCd &&
			(sunstrikeOnCd || tornadoOnCd)
		) {
			castNoTarget(hero, refresher)
			sleeper.Sleep(GameState.InputLag * 1000 + 130)
			return true
		}
	}

	return false
}

function microForgeSpirits(hero: Hero, target: Hero): void {
	if (
		!microForgeSpiritsEnabled.value ||
		spiritMicroSleeper.Sleeping ||
		target.IsInvulnerable ||
		target.IsAttackImmune
	) {
		return
	}
	const spirits: Unit[] = []
	const units = EntityManager.GetEntitiesByClass(Unit)
	for (let i = 0, end = units.length; i < end; i++) {
		const unit = units[i]
		if (
			unit.IsValid &&
			unit.IsAlive &&
			unit.IsControllable &&
			unit.Name === "npc_dota_invoker_forged_spirit" &&
			!unit.IsStunned &&
			!unit.IsDisarmed &&
			unit.Target !== target
		) {
			spirits.push(unit)
		}
	}
	if (spirits.length === 0) {
		return
	}
	ExecuteOrder.PrepareOrder({
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_ATTACK_TARGET,
		issuers: spirits,
		target: target.Index,
		owner: invokerOwner,
		queue: false,
		showEffects: false,
		isPlayerInput: false
	})
	spiritMicroSleeper.Sleep(260)
}

function processPendingPrepare(hero: Hero): void {
	if (pendingPrepareSpells.length === 0 || !canHeroCastSpells(hero)) {
		return
	}
	const invokeAbility = getInvokeAbility(hero)
	if (!invokeAbility || !invokeAbility.CanBeCasted()) {
		return
	}
	const nextSpellName = pendingPrepareSpells[0]
	const nextSpell = getInvokerSpell(hero, nextSpellName)
	if (!nextSpell || isSpellInvoked(nextSpell) || !canCraftSpell(hero, nextSpell)) {
		pendingPrepareSpells.shift()
		return
	}
	if (invokeInvokerSpell(hero, nextSpell, false)) {
		pendingPrepareSpells.shift()
	}
}

function triggerAutoPrepare(hero: Hero, templateId: number): void {
	const tmpl = COMBO_TEMPLATES.find(entry => entry.id === templateId)
	if (!tmpl) {
		return
	}
	let spells = tmpl.startingSpells
	if (templateId === 0) {
		const enabled = comboSequenceGrid.values.filter(name =>
			comboSequenceGrid.IsEnabled(name)
		)
		if (enabled.length >= 2) {
			spells = [enabled[0], enabled[1]]
		}
	}

	const [spell1Name, spell2Name] = spells
	const spell1 = getInvokerSpell(hero, spell1Name)
	const spell2 = getInvokerSpell(hero, spell2Name)
	const hasSpell1 = Boolean(spell1 && isSpellInvoked(spell1))
	const hasSpell2 = Boolean(spell2 && isSpellInvoked(spell2))

	pendingPrepareSpells = []
	if (hasSpell1 && hasSpell2) {
		return
	}

	if (!hasSpell1 && !hasSpell2) {
		pendingPrepareSpells = [spell2Name, spell1Name]
	} else if (!hasSpell1) {
		pendingPrepareSpells = [spell1Name]
	} else {
		pendingPrepareSpells = [spell2Name]
	}

	processPendingPrepare(hero)
}

function findUnitTargetForAutoSkill(
	hero: Hero,
	ability: Ability,
	cursorPos: Vector3
): Nullable<Hero> {
	let best: Nullable<Hero>
	let minDist = Infinity
	const maxRange = (ability.CastRange > 0 ? ability.CastRange : 1000) + 150
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			enemy.IsValid &&
			enemy.IsAlive &&
			enemy.IsVisible &&
			enemy.IsEnemy(hero) &&
			isRealHero(enemy) &&
			ability.CanTarget(enemy) &&
			hero.Distance2D(enemy) <= maxRange
		) {
			const dist = enemy.Position.Distance2D(cursorPos)
			if (dist < 850 && dist < minDist) {
				minDist = dist
				best = enemy
			}
		}
	}
	return best
}

function executeAutoSkillCast(
	hero: Hero,
	spellName: string,
	ability: invoker_spell_extends,
	cursorPos: Vector3
): boolean {
	if (spellName === "invoker_sun_strike" && pendingCataclysmManual) {
		pendingCataclysmManual = false
		if (hasExortScepter(hero, ability)) {
			castCataclysmSelf(hero, ability)
			return true
		}
	}

	if (spellName === "invoker_sun_strike") {
		return castSingleSunStrike(hero, ability, cursorPos)
	}

	if (ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET)) {
		castNoTarget(hero, ability)
		if (spellName === "invoker_ghost_walk") {
			switchOrbs(hero, "wex", true)
		}
		sleepAfterCast(ability)
		return true
	}

	if (ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET)) {
		const castTargetEntity =
			spellName === "invoker_alacrity"
				? hero
				: findUnitTargetForAutoSkill(hero, ability, cursorPos)
		if (castTargetEntity !== undefined) {
			castTarget(hero, ability, castTargetEntity)
			sleepAfterCast(ability)
			return true
		}
		return false
	}

	if (
		spellName === "invoker_ice_wall" &&
		ability instanceof invoker_ice_wall &&
		hasQuasScepter(hero, ability)
	) {
		const wallLen = ability.WallLength > 0 ? ability.WallLength : 600
		const end = cursorPos.Extend2D(hero.Position, -wallLen)
		castVectorTarget(hero, ability, cursorPos, end)
		sleepAfterCast(ability, 130)
		return true
	}

	castPosition(hero, ability, cursorPos)
	sleepAfterCast(ability)
	return true
}

function processAutoEscapeGhostWalk(hero: Hero): boolean {
	if (
		!autoGhostWalkEnabled.value ||
		comboKey.isPressed ||
		!canHeroCastSpells(hero) ||
		hero.IsInvisible ||
		hero.HasBuffByName("modifier_invoker_ghost_walk_self") ||
		sleeper.Sleeping
	) {
		return false
	}

	const hpPct = (hero.HP / Math.max(1, hero.MaxHP)) * 100
	if (hpPct > autoGhostWalkHpPct.value && !pendingGhostWalkEscape) {
		return false
	}

	if (countEnemiesNear(hero, hero.Position, 1100) === 0 && !pendingGhostWalkEscape) {
		return false
	}

	const ghostWalk = getInvokerSpell(hero, "invoker_ghost_walk")
	if (!ghostWalk || !canCraftSpell(hero, ghostWalk) || ghostWalk.Cooldown > 0.1) {
		pendingGhostWalkEscape = false
		return false
	}

	if (!ghostWalk.IsHidden) {
		pendingGhostWalkEscape = false
		if (!ghostWalk.CanBeCasted()) {
			return false
		}
		castNoTarget(hero, ghostWalk)
		switchOrbs(hero, "wex", true)
		sleepAfterCast(ghostWalk)
		return true
	}

	if (invokeInvokerSpell(hero, ghostWalk, true)) {
		pendingGhostWalkEscape = true
		return true
	}
	return false
}

function processAutoSkillHotkeys(hero: Hero): boolean {
	if (!canHeroCastSpells(hero) || !canIssueOrder(hero)) {
		return false
	}

	if (cataclysmHotkey.isPressed) {
		const sunStrike = getInvokerSpell(hero, "invoker_sun_strike")
		if (
			sunStrike &&
			hasExortScepter(hero, sunStrike) &&
			canCraftSpell(hero, sunStrike) &&
			sunStrike.Cooldown <= 0.1
		) {
			if (!sunStrike.IsHidden && sunStrike.CanBeCasted()) {
				castCataclysmSelf(hero, sunStrike)
				pendingCataclysmManual = false
				return true
			}
			if (!isSpellInvoked(sunStrike) && invokeInvokerSpell(hero, sunStrike, true)) {
				pendingCataclysmManual = true
				pendingAutoSkill = "invoker_sun_strike"
				autoSkillCursorPos = InputManager.CursorOnWorld.Clone()
				return true
			}
		}
	}

	for (const [spellName, config] of autoSkillConfigs) {
		if (!config.key.isPressed) {
			continue
		}
		const ability = getInvokerSpell(hero, spellName)
		if (!ability || !canCraftSpell(hero, ability)) {
			continue
		}

		const modeAutoUse = config.mode.SelectedID === 0
		if (ability.IsHidden) {
			if (
				!isSpellInvoked(ability) &&
				invokeInvokerSpell(hero, ability, modeAutoUse)
			) {
				if (modeAutoUse) {
					pendingAutoSkill = spellName
					autoSkillCursorPos = InputManager.CursorOnWorld.Clone()
				}
				return true
			}
			continue
		}

		if (!modeAutoUse || !ability.CanBeCasted()) {
			continue
		}

		const cursorPos = InputManager.CursorOnWorld.Clone()
		if (executeAutoSkillCast(hero, spellName, ability, cursorPos)) {
			pendingAutoSkill = undefined
			autoSkillCursorPos = undefined
			return true
		}
	}

	if (pendingAutoSkill !== undefined) {
		const spellName = pendingAutoSkill
		const ability = getInvokerSpell(hero, spellName)
		if (ability && !ability.IsHidden && ability.CanBeCasted()) {
			const cursorPos = autoSkillCursorPos ?? InputManager.CursorOnWorld.Clone()
			const done = executeAutoSkillCast(hero, spellName, ability, cursorPos)
			if (done || !ability.AltCastState) {
				pendingAutoSkill = undefined
				autoSkillCursorPos = undefined
			}
			return done
		}
		if (!ability || !isSpellInvoked(ability)) {
			pendingAutoSkill = undefined
			autoSkillCursorPos = undefined
		}
	}

	return false
}

function isEnemyDisruptableChannel(hero: Hero, enemy: Hero): boolean {
	if (enemy.IsChanneling) {
		return true
	}
	const buffs = enemy.Buffs
	for (let i = 0, end = buffs.length; i < end; i++) {
		const buff = buffs[i]
		if (!buff.IsValid) {
			continue
		}
		for (let j = 0; j < CHANNEL_CASTER_MODIFIER_PREFIXES.length; j++) {
			if (buff.Name.startsWith(CHANNEL_CASTER_MODIFIER_PREFIXES[j])) {
				return true
			}
		}
		if (
			buff.Name.startsWith("modifier_legion_commander_duel") &&
			(!buff.Caster || buff.Caster.IsEnemy(hero))
		) {
			return true
		}
	}
	return false
}

function processAutoDisrupt(hero: Hero): boolean {
	if (
		!enableDisrupt.value ||
		comboKey.isPressed ||
		!canHeroCastSpells(hero) ||
		sleeper.Sleeping ||
		!canIssueOrder(hero) ||
		(!disruptInvis.value && hero.IsInvisible)
	) {
		return false
	}

	let disruptTarget: Nullable<Hero>
	let minDist = Infinity
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			!enemy.IsEnemy(hero) ||
			!enemy.IsAlive ||
			!enemy.IsVisible ||
			!isRealHero(enemy) ||
			enemy.IsInvulnerable ||
			enemy.IsMagicImmune ||
			enemy.IsDebuffImmune ||
			!isEnemyDisruptableChannel(hero, enemy)
		) {
			continue
		}
		const dist = hero.Distance2D(enemy)
		if (dist < minDist) {
			minDist = dist
			disruptTarget = enemy
		}
	}

	if (!disruptTarget) {
		return false
	}

	const invokeAbility = getInvokeAbility(hero)
	const canInvoke = Boolean(invokeAbility && invokeAbility.CanBeCasted())

	if (disruptSkills.IsEnabled("invoker_cold_snap") && !hasSpellBlock(disruptTarget)) {
		const coldSnap = getInvokerSpell(hero, "invoker_cold_snap")
		if (coldSnap && canCraftSpell(hero, coldSnap) && coldSnap.Cooldown <= 0.1) {
			const csRange =
				(coldSnap.CastRange > 0 ? coldSnap.CastRange : 1000) +
				disruptTarget.HullRadius
			if (minDist <= csRange) {
				if (!coldSnap.IsHidden && coldSnap.CanBeCasted()) {
					castTarget(hero, coldSnap, disruptTarget)
					sleepAfterCast(coldSnap)
					return true
				}
				if (canInvoke && invokeInvokerSpell(hero, coldSnap, true)) {
					return true
				}
			}
		}
	}

	if (disruptSkills.IsEnabled("invoker_tornado")) {
		const tornado = getInvokerSpell(hero, "invoker_tornado")
		if (tornado && canCraftSpell(hero, tornado) && tornado.Cooldown <= 0.1) {
			const tornadoRange = tornado.CastRange > 0 ? tornado.CastRange : 2000
			if (minDist <= tornadoRange) {
				if (!tornado.IsHidden && tornado.CanBeCasted()) {
					tornado.Predict(
						disruptTarget,
						{
							ApproachSearchRange: hero.HullRadius,
							Now: true,
							MinHitChance: EHitChance.Medium
						},
						sharedPredOut
					)
					const aimPos =
						sharedPredOut.HitChance >= EHitChance.Low
							? sharedPredOut.CastPosition
							: disruptTarget.Position
					castPosition(hero, tornado, aimPos, disruptTarget)
					sleepAfterCast(tornado)
					return true
				}
				if (canInvoke && invokeInvokerSpell(hero, tornado, true)) {
					return true
				}
			}
		}
	}

	return false
}

function areCataclysmConditionsMet(hero: Hero, sunStrike: invoker_sun_strike): boolean {
	const timeline = sunStrike.GetCastTimeline(
		hero,
		{ approach: false, prepare: false },
		sharedTimelineOut
	)
	const hitDelay = timeline.HitTime > 0 ? timeline.HitTime : 1.75
	const now = GameState.RawGameTime

	let stunnedCount = 0
	let bigUltsCount = 0
	const heroes = EntityManager.GetEntitiesByClass(Hero)

	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			!enemy.IsEnemy(hero) ||
			!enemy.IsAlive ||
			!enemy.IsVisible ||
			!isRealHero(enemy) ||
			enemy.IsInvulnerable
		) {
			continue
		}

		let hasBigUlt = false
		const buffs = enemy.Buffs
		for (let j = 0, jEnd = buffs.length; j < jEnd; j++) {
			if (BIG_CC_MODIFIERS.includes(buffs[j].Name)) {
				hasBigUlt = true
				break
			}
		}
		if (hasBigUlt) {
			bigUltsCount++
		}

		const tpBuff = enemy.GetBuffByName("modifier_teleporting")
		const validTp = tpBuff !== undefined && tpBuff.RemainingTime >= hitDelay
		const immobileLeft = enemy.ImmobileUntil - now
		const catProb = sunStrike.CataclysmHitProbability(enemy, hitDelay)

		if (
			hasBigUlt ||
			validTp ||
			immobileLeft >= hitDelay * 0.65 ||
			catProb >= 0.7 ||
			enemy.IsChanneling
		) {
			stunnedCount++
		}
	}

	const triggerByStun = stunnedCount >= cataclysmMinStunned.value
	const triggerByBigUlt =
		cataclysmOnBigUlts.value && bigUltsCount >= cataclysmMinBigUlts.value
	return triggerByStun || triggerByBigUlt
}

function processAutoCataclysm(hero: Hero): boolean {
	if (
		!enableAutoCataclysm.value ||
		comboKey.isPressed ||
		!canHeroCastSpells(hero) ||
		sleeper.Sleeping ||
		!canIssueOrder(hero) ||
		GameState.RawGameTime - lastCataclysmCast < 2.0 ||
		(!cataclysmInvis.value && hero.IsInvisible)
	) {
		pendingAutoCataclysm = false
		return false
	}

	const sunStrike = getInvokerSpell(hero, "invoker_sun_strike")
	if (
		!(sunStrike instanceof invoker_sun_strike) ||
		!hasExortScepter(hero, sunStrike) ||
		!canCraftSpell(hero, sunStrike) ||
		sunStrike.Cooldown > 0.1
	) {
		pendingAutoCataclysm = false
		return false
	}

	if (pendingAutoCataclysm) {
		if (!sunStrike.IsHidden && sunStrike.CanBeCasted()) {
			if (areCataclysmConditionsMet(hero, sunStrike)) {
				castCataclysmSelf(hero, sunStrike)
				pendingAutoCataclysm = false
				return true
			}
			pendingAutoCataclysm = false
			return false
		}
		if (!isSpellInvoked(sunStrike)) {
			pendingAutoCataclysm = false
		}
		return false
	}

	if (!areCataclysmConditionsMet(hero, sunStrike)) {
		return false
	}

	if (!sunStrike.IsHidden && sunStrike.CanBeCasted()) {
		castCataclysmSelf(hero, sunStrike)
		return true
	}

	if (
		cataclysmAutoInvoke.value &&
		sunStrike.IsHidden &&
		invokeInvokerSpell(hero, sunStrike, true)
	) {
		pendingAutoCataclysm = true
		return true
	}

	return false
}

function evaluateAutoSunstrikePos(
	hero: Hero,
	sunStrike: invoker_sun_strike,
	enemy: Hero,
	mode: "stun" | "walk"
): Nullable<Vector3> {
	if (
		!enemy.IsValid ||
		!enemy.IsEnemy(hero) ||
		!enemy.IsAlive ||
		!enemy.IsVisible ||
		!isRealHero(enemy) ||
		enemy.IsMagicImmune
	) {
		return undefined
	}

	const now = GameState.RawGameTime
	const timeline = sunStrike.GetCastTimeline(
		enemy,
		{ approach: false, prepare: false },
		sharedTimelineOut
	)
	const hitDelay = timeline.HitTime > 0 ? timeline.HitTime : 1.78

	if (mode === "stun") {
		const tpBuff = enemy.GetBuffByName("modifier_teleporting")
		if (tpBuff !== undefined) {
			if (tpBuff.RemainingTime < hitDelay) {
				return undefined
			}
			if (enableDisrupt.value && hero.Distance2D(enemy) <= 1800) {
				const coldSnap = getInvokerSpell(hero, "invoker_cold_snap")
				const tornado = getInvokerSpell(hero, "invoker_tornado")
				const canDisruptNow =
					(coldSnap &&
						canCraftSpell(hero, coldSnap) &&
						coldSnap.Cooldown <= 0.1 &&
						hero.Distance2D(enemy) <=
							(coldSnap.CastRange > 0 ? coldSnap.CastRange : 1000)) ||
					(tornado && canCraftSpell(hero, tornado) && tornado.Cooldown <= 0.1)
				if (canDisruptNow) {
					return undefined
				}
			}
			return enemy.Position.Clone()
		}

		const liftBuff = getLiftBuff(enemy)
		if (liftBuff !== undefined) {
			const rem = liftBuff.RemainingTime
			if (rem <= hitDelay + 0.12 && rem >= hitDelay - 0.35) {
				return enemy.PredictPosition(hitDelay, { aim: true }).Position.Clone()
			}
			return undefined
		}

		const immobileLeft = enemy.ImmobileUntil - now
		const isDueled = enemy.Buffs.some(
			buff => buff.IsValid && buff.Name.startsWith("modifier_legion_commander_duel")
		)
		const isChanneledLock =
			enemy.IsChanneling &&
			enemy.Buffs.some(
				buff =>
					buff.IsValid &&
					CHANNEL_CASTER_MODIFIER_PREFIXES.some(prefix =>
						buff.Name.startsWith(prefix)
					)
			)

		if (!isDueled && !isChanneledLock && immobileLeft < hitDelay * 0.65) {
			return undefined
		}

		sunStrike.Predict(
			enemy,
			{
				ApproachSearchRange: hero.HullRadius,
				Now: true,
				MinHitChance: EHitChance.Medium
			},
			sharedPredOut
		)
		if (sharedPredOut.HitChance >= EHitChance.Medium) {
			return sharedPredOut.CastPosition.Clone()
		}
		return isChanneledLock || immobileLeft >= hitDelay * 0.75
			? enemy.Position.Clone()
			: undefined
	}

	const hpPct = (enemy.HP / Math.max(1, enemy.MaxHP)) * 100
	if (hpPct > sunstrikeHPThreshold.value || !enemy.IsMoving) {
		return undefined
	}

	const landsAt = now + hitDelay
	if (sunstrikeKillCheck.value) {
		const estDamage = sunStrike.GetDamage(enemy)
		if (estDamage <= 0 || enemy.HealthAt(landsAt) > estDamage * 1.05) {
			return undefined
		}
	}

	const minWalkChance =
		sunstrikeWalkHitChance.SelectedID === 1 ? EHitChance.High : EHitChance.Medium
	sunStrike.Predict(
		enemy,
		{ ApproachSearchRange: hero.HullRadius, Now: true, MinHitChance: minWalkChance },
		sharedPredOut
	)
	if (sharedPredOut.HitChance >= minWalkChance) {
		return sharedPredOut.CastPosition.Clone()
	}
	return undefined
}

function processAutoSunstrike(hero: Hero): boolean {
	if (
		!enableSunstrike.value ||
		comboKey.isPressed ||
		!canHeroCastSpells(hero) ||
		sleeper.Sleeping ||
		!canIssueOrder(hero) ||
		GameState.RawGameTime - lastCataclysmCast < 2.0 ||
		(!sunstrikeInvis.value && hero.IsInvisible)
	) {
		return false
	}

	const sunStrike = getInvokerSpell(hero, "invoker_sun_strike")
	if (
		!(sunStrike instanceof invoker_sun_strike) ||
		!canCraftSpell(hero, sunStrike) ||
		sunStrike.Cooldown > 0.1
	) {
		pendingSunstrikeTarget = undefined
		return false
	}

	if (pendingSunstrikeTarget !== undefined) {
		if (!sunStrike.IsHidden && sunStrike.CanBeCasted()) {
			const pos = evaluateAutoSunstrikePos(
				hero,
				sunStrike,
				pendingSunstrikeTarget,
				pendingSunstrikeMode
			)
			if (pos !== undefined) {
				const casted = castSingleSunStrike(
					hero,
					sunStrike,
					pos,
					pendingSunstrikeTarget
				)
				if (casted) {
					lastSunstrikeCastAt = GameState.RawGameTime
					lastSunstrikeTargetIndex = pendingSunstrikeTarget.Index
					pendingSunstrikeTarget = undefined
				}
				return true
			}
			pendingSunstrikeTarget = undefined
			return false
		}
		if (!isSpellInvoked(sunStrike)) {
			pendingSunstrikeTarget = undefined
		}
		return false
	}

	const canInvoke = !sunStrike.IsHidden
		? false
		: Boolean(getInvokeAbility(hero)?.CanBeCasted()) &&
			hero.Mana >= sunStrike.ManaCost + (getInvokeAbility(hero)?.ManaCost ?? 0)
	const canReadyNow = !sunStrike.IsHidden && sunStrike.CanBeCasted()
	if (!canReadyNow && !canInvoke) {
		return false
	}

	const now = GameState.RawGameTime
	const heroes = EntityManager.GetEntitiesByClass(Hero)

	if (sunstrikeOnStun.value) {
		for (let i = 0, end = heroes.length; i < end; i++) {
			const enemy = heroes[i]
			if (
				enemy.Index === lastSunstrikeTargetIndex &&
				now - lastSunstrikeCastAt < 2.2
			) {
				continue
			}
			const pos = evaluateAutoSunstrikePos(hero, sunStrike, enemy, "stun")
			if (pos === undefined) {
				continue
			}
			if (canReadyNow) {
				const casted = castSingleSunStrike(hero, sunStrike, pos, enemy)
				if (casted) {
					lastSunstrikeCastAt = now
					lastSunstrikeTargetIndex = enemy.Index
				} else {
					pendingSunstrikeTarget = enemy
					pendingSunstrikeMode = "stun"
				}
				return true
			}
			if (invokeInvokerSpell(hero, sunStrike, true)) {
				pendingSunstrikeTarget = enemy
				pendingSunstrikeMode = "stun"
				return true
			}
		}
	}

	if (sunstrikeOnWalk.value) {
		for (let i = 0, end = heroes.length; i < end; i++) {
			const enemy = heroes[i]
			if (
				enemy.Index === lastSunstrikeTargetIndex &&
				now - lastSunstrikeCastAt < 2.2
			) {
				continue
			}
			const pos = evaluateAutoSunstrikePos(hero, sunStrike, enemy, "walk")
			if (pos === undefined) {
				continue
			}
			if (canReadyNow) {
				const casted = castSingleSunStrike(hero, sunStrike, pos, enemy)
				if (casted) {
					lastSunstrikeCastAt = now
					lastSunstrikeTargetIndex = enemy.Index
				} else {
					pendingSunstrikeTarget = enemy
					pendingSunstrikeMode = "walk"
				}
				return true
			}
			if (invokeInvokerSpell(hero, sunStrike, true)) {
				pendingSunstrikeTarget = enemy
				pendingSunstrikeMode = "walk"
				return true
			}
		}
	}

	return false
}

function isValidComboEnemy(hero: Hero, enemy: Hero): boolean {
	if (!enemy.IsValid || !enemy.IsAlive || !enemy.IsVisible || !enemy.IsEnemy(hero)) {
		return false
	}
	return (
		(!enemy.IsIllusion && enemy.Name === "npc_dota_hero_target_dummy") ||
		isRealHero(enemy)
	)
}

function findComboTarget(hero: Hero): Nullable<Hero> {
	if (
		lockTargetEnabled.value &&
		lockedTarget !== undefined &&
		isValidComboEnemy(hero, lockedTarget) &&
		hero.Distance2D(lockedTarget) <= 2400
	) {
		return lockedTarget
	}

	const mousePos = InputManager.CursorOnWorld
	let foundTarget: Nullable<Hero>
	let minDist = Infinity
	const heroes = EntityManager.GetEntitiesByClass(Hero)

	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (isValidComboEnemy(hero, enemy)) {
			const distToCursor = enemy.Position.Distance2D(mousePos)
			if (
				distToCursor <= comboRadius.value &&
				hero.Distance2D(enemy) <= 2000 &&
				distToCursor < minDist
			) {
				minDist = distToCursor
				foundTarget = enemy
			}
		}
	}

	if (lockTargetEnabled.value) {
		lockedTarget = foundTarget
	}
	return foundTarget
}

function runComboSpells(
	hero: Hero,
	target: Hero,
	liftBuff: Nullable<Modifier>,
	templateId: number
): boolean {
	if (!canHeroCastSpells(hero)) {
		return false
	}
	const tmpl = COMBO_TEMPLATES[templateId] ?? COMBO_TEMPLATES[0]
	const activeSequence =
		templateId === 0 ? comboSequenceGrid.values : tmpl.comboSequence
	const isTargetImmune = target.IsMagicImmune || target.IsDebuffImmune

	const readyWaitingSet = new Set<string>()
	const candidateSpells: invoker_spell_extends[] = []

	for (let i = 0; i < activeSequence.length; i++) {
		const spellName = activeSequence[i]
		if (templateId === 0 && !comboSequenceGrid.IsEnabled(spellName)) {
			continue
		}
		const ability = getInvokerSpell(hero, spellName)
		if (
			!ability ||
			!canUseSpellOnTarget(hero, ability, target, liftBuff, isTargetImmune)
		) {
			continue
		}
		candidateSpells.push(ability)
		if (!ability.IsHidden) {
			const timing = getLiftWaitStatus(ability, hero, target, liftBuff)
			if (timing.waitingForDrop) {
				readyWaitingSet.add(spellName)
			}
		}
	}

	// Pass 1: Cast any already-invoked spell in sequence priority whose timing window is open right now
	for (let i = 0; i < candidateSpells.length; i++) {
		const ability = candidateSpells[i]
		if (ability.IsHidden || !ability.CanBeCasted()) {
			continue
		}
		const result = tryCastInvokerSpell(hero, ability, target, liftBuff, templateId)
		if (result === "casted") {
			return true
		}
	}

	// Pass 2: Invoke the next un-invoked spell only if doing so won't evict a waiting spell in slot F
	if (!shouldProtectOlderSlot(hero, readyWaitingSet)) {
		for (let i = 0; i < candidateSpells.length; i++) {
			const ability = candidateSpells[i]
			if (!isSpellInvoked(ability) && invokeInvokerSpell(hero, ability, true)) {
				return true
			}
		}
	}

	return false
}

function isInsideRect(
	x: number,
	y: number,
	w: number,
	h: number,
	px: number,
	py: number
): boolean {
	return px >= x && px <= x + w && py >= y && py <= y + h
}

function getClampedHudPos(): { x: number; y: number } {
	const win = RendererSDK.WindowSize
	const panelHeight =
		HUD_HEADER_HEIGHT + COMBO_TEMPLATES.length * HUD_ROW_HEIGHT + HUD_FOOTER_HEIGHT
	const maxX = Math.max(0, win.x - HUD_WIDTH)
	const maxY = Math.max(0, win.y - panelHeight)
	return {
		x: Math.max(0, Math.min(maxX, floatingHudX.value)),
		y: Math.max(0, Math.min(maxY, floatingHudY.value))
	}
}

activeTemplateDropdown.OnValue(() => {
	if (State.value && comboEnabled.value && hasLocalHero() && autoPrepareSpells.value) {
		const hero = LocalPlayer?.Hero
		if (hero && hero.IsValid && hero.IsAlive) {
			triggerAutoPrepare(hero, activeTemplateDropdown.SelectedID)
		}
	}
})

floatingHudKey.OnPressed(() => {
	if (!State.value || !comboEnabled.value || !hasLocalHero()) {
		return
	}
	floatingHudEnabled.value = !floatingHudEnabled.value
})

floatingHudEnabled.OnValue(toggle => {
	if (!toggle.value) {
		isDraggingHud = false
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
		resetState()
	}
})

InputEventSDK.on("MouseKeyDown", (key: VMouseKeys) => {
	if (
		!State.value ||
		!comboEnabled.value ||
		key !== VMouseKeys.MK_LBUTTON ||
		!hasLocalHero() ||
		!floatingHudEnabled.value
	) {
		return
	}
	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid || !hero.IsAlive) {
		return
	}

	const cursorPos = InputManager.CursorOnScreen
	const { x: panelX, y: panelY } = getClampedHudPos()
	const panelHeight =
		HUD_HEADER_HEIGHT + COMBO_TEMPLATES.length * HUD_ROW_HEIGHT + HUD_FOOTER_HEIGHT

	if (!isInsideRect(panelX, panelY, HUD_WIDTH, panelHeight, cursorPos.x, cursorPos.y)) {
		return
	}

	if (
		isInsideRect(
			panelX,
			panelY,
			HUD_WIDTH,
			HUD_HEADER_HEIGHT,
			cursorPos.x,
			cursorPos.y
		)
	) {
		isDraggingHud = true
		dragOffsetX = cursorPos.x - panelX
		dragOffsetY = cursorPos.y - panelY
		return false
	}

	for (let i = 0; i < COMBO_TEMPLATES.length; i++) {
		const rowY = panelY + HUD_HEADER_HEIGHT + i * HUD_ROW_HEIGHT
		if (
			isInsideRect(
				panelX + 4,
				rowY + 2,
				HUD_WIDTH - 8,
				HUD_ROW_HEIGHT - 4,
				cursorPos.x,
				cursorPos.y
			)
		) {
			const tmpl = COMBO_TEMPLATES[i]
			activeTemplateDropdown.SelectedID = tmpl.id
			if (autoPrepareSpells.value) {
				triggerAutoPrepare(hero, tmpl.id)
			}
			return false
		}
	}

	const footerY = panelY + HUD_HEADER_HEIGHT + COMBO_TEMPLATES.length * HUD_ROW_HEIGHT
	if (
		isInsideRect(
			panelX + 4,
			footerY + 2,
			HUD_WIDTH - 8,
			HUD_FOOTER_HEIGHT - 4,
			cursorPos.x,
			cursorPos.y
		)
	) {
		autoPrepareSpells.value = !autoPrepareSpells.value
		if (autoPrepareSpells.value) {
			triggerAutoPrepare(hero, activeTemplateDropdown.SelectedID)
		}
		return false
	}
})

InputEventSDK.on("MouseKeyUp", (key: VMouseKeys) => {
	if (key === VMouseKeys.MK_LBUTTON && isDraggingHud) {
		isDraggingHud = false
		return false
	}
})

EventsSDK.on("Draw2D", () => {
	if (
		!State.value ||
		!comboEnabled.value ||
		!GameState.CanDrawOverlays ||
		!hasLocalHero() ||
		!floatingHudEnabled.value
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

	if (isDraggingHud) {
		const cursorPos = InputManager.CursorOnScreen
		floatingHudX.value = Math.max(0, Math.round(cursorPos.x - dragOffsetX))
		floatingHudY.value = Math.max(0, Math.round(cursorPos.y - dragOffsetY))
		Source2SDK.InvalidateDraw2D()
	}

	const { x: panelX, y: panelY } = getClampedHudPos()
	const panelHeight =
		HUD_HEADER_HEIGHT + COMBO_TEMPLATES.length * HUD_ROW_HEIGHT + HUD_FOOTER_HEIGHT

	drawVecPos.SetVector(panelX, panelY)
	drawVecSize.SetVector(HUD_WIDTH, panelHeight)
	canvas.Rect(drawVecPos, drawVecSize, {
		color: panelBgColor,
		borderColor: borderWhite70,
		borderWidth: 1,
		radius: 4
	})

	drawHeaderSize.SetVector(HUD_WIDTH, HUD_HEADER_HEIGHT)
	canvas.Rect(drawVecPos, drawHeaderSize, {
		color: headerBgColor,
		borderColor: borderWhite70,
		borderWidth: 1
	})

	const titleText = "INVOKER COMBO TEMPLATES"
	drawTextPos.SetVector(panelX + 10, panelY + 7)
	canvas.Text(titleText, drawTextPos, {
		color: Color.White,
		size: 11,
		weight: 700,
		outline: true
	})

	const statusText = ExecuteOrder.DisableHumanizer
		? "HUM OFF"
		: comboKey.isPressed
			? "COMBO"
			: "READY"
	const statusColor = ExecuteOrder.DisableHumanizer
		? Color.Red
		: comboKey.isPressed
			? badgeActiveColor
			: badgeIdleColor
	const statusSize = MenuSDK.TextSize(statusText, { size: 10, weight: 700 })
	drawTextPos.SetVector(panelX + HUD_WIDTH - statusSize.x - 10, panelY + 7)
	canvas.Text(statusText, drawTextPos, {
		color: statusColor,
		size: 10,
		weight: 700,
		outline: true
	})

	const [slotD, slotF] = getInvokedSpells(hero)
	const invokedNameD = slotD && slotD.IsValid ? slotD.Name.replace(/_ad$/, "") : ""
	const invokedNameF = slotF && slotF.IsValid ? slotF.Name.replace(/_ad$/, "") : ""
	const currentSelectedId = activeTemplateDropdown.SelectedID

	for (let i = 0; i < COMBO_TEMPLATES.length; i++) {
		const tmpl = COMBO_TEMPLATES[i]
		const rowY = panelY + HUD_HEADER_HEIGHT + i * HUD_ROW_HEIGHT
		drawRowPos.SetVector(panelX + 4, rowY + 2)
		drawRowSize.SetVector(HUD_WIDTH - 8, HUD_ROW_HEIGHT - 4)
		const isActive = currentSelectedId === tmpl.id

		canvas.Rect(drawRowPos, drawRowSize, {
			color: isActive ? rowActiveBgColor : rowInactiveBgColor,
			borderColor: isActive ? Color.Green : borderWhite40,
			borderWidth: isActive ? 2 : 1,
			radius: 3
		})

		drawTextPos.SetVector(drawRowPos.x + 8, drawRowPos.y + 4)
		canvas.Text(tmpl.tag, drawTextPos, {
			color: isActive ? Color.Green : Color.White,
			size: 11,
			weight: 700,
			outline: true
		})

		drawTextPos.SetVector(drawRowPos.x + 8, drawRowPos.y + 22)
		canvas.Text(tmpl.desc, drawTextPos, {
			color: Color.Gray,
			size: 9,
			weight: 400,
			outline: true
		})

		let actions = tmpl.sequenceActions
		if (tmpl.id === 0) {
			const enabled = comboSequenceGrid.values.filter(spell =>
				comboSequenceGrid.IsEnabled(spell)
			)
			if (enabled.length > 0) {
				actions = enabled.slice(0, 5)
			}
		}

		const iconW = 24
		const iconGap = 4
		const totalIconsW = actions.length * iconW + (actions.length - 1) * iconGap
		const startIconX = drawRowPos.x + drawRowSize.x - totalIconsW - 6
		const iconY = drawRowPos.y + (drawRowSize.y - iconW) / 2

		for (let j = 0; j < actions.length; j++) {
			const action = actions[j]
			const isItem = action.startsWith("item_")
			const path = isItem
				? ImageData.GetItemTexture(action)
				: ImageData.GetSpellTexture(action)
			const isInvokedNow =
				!isItem && (action === invokedNameD || action === invokedNameF)
			drawIconPos.SetVector(startIconX + j * (iconW + iconGap), iconY)

			canvas.Image(path, drawIconPos, drawIconSize, {
				color: Color.White,
				radius: 2
			})
			canvas.Rect(drawIconPos, drawIconSize, {
				color: transparentColor,
				borderColor: isItem
					? iconYellowBorder
					: isInvokedNow
						? iconGreenBorder
						: borderWhite70,
				borderWidth: isInvokedNow ? 2 : 1
			})

			if (isInvokedNow) {
				drawDotPos.SetVector(drawIconPos.x + iconW - 6, drawIconPos.y)
				canvas.Rect(drawDotPos, drawDotSize, { color: Color.Green })
			}
		}
	}

	const footerY = panelY + HUD_HEADER_HEIGHT + COMBO_TEMPLATES.length * HUD_ROW_HEIGHT
	drawFooterPos.SetVector(panelX + 4, footerY + 2)
	drawFooterSize.SetVector(HUD_WIDTH - 8, HUD_FOOTER_HEIGHT - 4)
	const prepEnabled = autoPrepareSpells.value

	canvas.Rect(drawFooterPos, drawFooterSize, {
		color: footerBgColor,
		borderColor: prepEnabled ? footerGreenBorder : footerRedBorder,
		borderWidth: 1,
		radius: 3
	})

	const scepterTag = hasExortScepter(hero)
		? "Cataclysm"
		: hasQuasScepter(hero)
			? "Glacier"
			: "Standard"
	const prepText = `Auto Prepare: [ ${prepEnabled ? "ON" : "OFF"} ]  •  ${scepterTag}`
	const prepTextSize = MenuSDK.TextSize(prepText, { size: 9, weight: 700 })
	drawTextPos.SetVector(
		drawFooterPos.x + (drawFooterSize.x - prepTextSize.x) / 2,
		drawFooterPos.y + (drawFooterSize.y - prepTextSize.y) / 2
	)
	canvas.Text(prepText, drawTextPos, {
		color: prepEnabled ? Color.Green : Color.Red,
		size: 9,
		weight: 700,
		outline: true
	})
})

EventsSDK.on("WorldDraw", () => {
	if (
		!State.value ||
		!comboEnabled.value ||
		!showWorldIndicators.value ||
		!GameState.CanDrawOverlays ||
		!hasLocalHero()
	) {
		return
	}

	const now = GameState.RawGameTime
	if (now < drawSunstrikeUntil) {
		Source2SDK.WorldDraw.Ring(
			scratchWorldPos,
			drawSunstrikeRadius,
			sunstrikeRingFill,
			sunstrikeRingStroke,
			2
		)
	}
	if (now < drawIceWallUntil) {
		Source2SDK.WorldDraw.Line(scratchIceStart, scratchIceEnd, iceWallLineColor, 3)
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

	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
		spiritMicroSleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (!hero || !hero.IsValid || !hero.IsAlive) {
		clearComboTarget()
		return
	}

	if (!comboEnabled.value) {
		clearComboTarget()
		return
	}

	if (pendingPrepareSpells.length > 0 && !comboKey.isPressed && !sleeper.Sleeping) {
		processPendingPrepare(hero)
	}

	if (processAutoEscapeGhostWalk(hero)) {
		return
	}

	if (processAutoSkillHotkeys(hero)) {
		return
	}

	if (processAutoDisrupt(hero)) {
		return
	}

	if (processAutoCataclysm(hero)) {
		return
	}

	if (processAutoSunstrike(hero)) {
		return
	}

	if (!comboKey.isPressed) {
		clearComboTarget()
		return
	}

	if (!canHeroAct(hero)) {
		return
	}

	const bestTarget = findComboTarget(hero)
	if (!bestTarget) {
		clearComboTarget()
		return
	}

	OrderPolicy.Claim(invokerOwner, [hero], bestTarget)
	if (ringTargetIndex !== bestTarget.Index) {
		ringTargetIndex = bestTarget.Index
		pSDK.DrawCircle("invoker_target_ring", bestTarget, 140, {
			Color: targetRingColor,
			Attachment: ParticleAttachment.PATTACH_ABSORIGIN_FOLLOW
		})
	}

	microForgeSpirits(hero, bestTarget)

	if (sleeper.Sleeping || !canIssueOrder(hero)) {
		return
	}

	const selectedTemplate = activeTemplateDropdown.SelectedID
	const liftBuff = getLiftBuff(bestTarget)

	if (tryUseDefensiveBkb(hero, selectedTemplate)) {
		return
	}

	if (tryUseBlinkInitiation(hero, bestTarget, selectedTemplate)) {
		return
	}

	if (tryUseTargetComboItems(hero, bestTarget, liftBuff, selectedTemplate)) {
		return
	}

	if (runComboSpells(hero, bestTarget, liftBuff, selectedTemplate)) {
		return
	}

	if (tryUseShivasAndRefresher(hero, bestTarget, selectedTemplate)) {
		return
	}

	const desiredOrb = getDesiredCombatOrb(hero)
	switchOrbs(hero, desiredOrb)

	executeOrbwalk(hero, bestTarget, sleeper, {
		enabled: smartOrbWalkEnabled.value,
		safeDistancePct: smartOrbWalkDistancePct.value,
		stopToCancel: smartOrbWalkStopCancel.value,
		owner: invokerOwner
	})
})
