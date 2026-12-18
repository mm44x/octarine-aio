import { addHeroComboNode, State } from "../menu"
import { executeOrbwalk } from "../utils/orbwalker"

const COMBO_SPELLS = [
	"largo_croak_of_genius",
	"largo_frogstomp",
	"largo_catchy_lick",
	"largo_amphibian_rhapsody"
]

const RHAPSODY_SONGS = [
	"largo_song_fight_song",
	"largo_song_double_time",
	"largo_song_good_vibrations"
]

const RHAPSODY_SONG_SET = new Set(RHAPSODY_SONGS)

const DISPELLABLE_MATCH_ITEMS = new Set([
	"item_orchid",
	"item_bloodthorn",
	"item_rod_of_atos",
	"item_gungir",
	"item_diffusal_blade",
	"item_disperser",
	"item_ethereal_blade",
	"item_ghost",
	"item_glimmer_cape",
	"item_aeon_disk",
	"item_spirit_vessel",
	"item_urn_of_shadows",
	"item_solar_crest",
	"item_pavise",
	"item_mjollnir",
	"item_veil_of_discord",
	"item_shivas_guard",
	"item_witch_blade",
	"item_devastator",
	"item_mage_slayer",
	"item_ancient_janggo",
	"item_boots_of_bearing",
	"item_heavens_halberd"
])

// Passive right-click slow/dot items that should not burn Catchy Lick automatically
const TRIVIAL_ATTACK_DEBUFF_ITEMS = new Set([
	"item_orb_of_venom",
	"item_orb_of_frost",
	"item_orb_of_corrosion",
	"item_blight_stone",
	"item_desolator",
	"item_skadi",
	"item_gnoll_assassin_envenomed_weapon"
])

const IGNORED_SYSTEM_ABILITIES = new Set([
	"ability_base",
	"ability_capture",
	"ability_lamp_use",
	"doom_bringer_empty1",
	"doom_bringer_empty2",
	"invoker_empty1",
	"invoker_empty2",
	"invoker_quas",
	"invoker_wex",
	"invoker_exort",
	"rubick_empty1",
	"rubick_empty2",
	"puck_ethereal_jaunt",
	"morphling_morph_replicate",
	"spectre_reality",
	"largo_encore",
	"largo_amphibian_rhapsody"
])

const IGNORED_ABILITY_SUFFIXES = ["_stop", "_cancel", "_end", "_release"]

const entry = addHeroComboNode("Largo Combo", "npc_dota_hero_largo", 0)
entry.IconTint = false
entry.IconAspectRatio = 1

const comboEnabled = entry.AddToggle(
	"Enable Combo",
	true,
	"Enable/Disable Largo combo script",
	-1
)
const autoRhapsodySpells = entry.AddToggle(
	"Auto Rhapsody Skills",
	true,
	"Automatically strum selected Rhapsody songs accurately on the beat"
)
const rhapsodySongsSelector = entry.AddImageSelector(
	"Rhapsody Auto Songs",
	RHAPSODY_SONGS,
	new Map([["largo_song_fight_song", true]]),
	"Select Rhapsody songs for beat-synced auto cast (hotkeys toggle them in-game; drag to prioritize for Scepter)",
	false,
	0,
	true
)
const fightSongKey = entry.AddKeybind(
	"Fight Song (Bullbelly Blitz) Key",
	"1",
	"Press to toggle Fight Song as selected Rhapsody auto-cast target"
)
const doubleTimeKey = entry.AddKeybind(
	"Double Time (Hotfeet Hustle) Key",
	"2",
	"Press to toggle Double Time as selected Rhapsody auto-cast target"
)
const goodVibrationsKey = entry.AddKeybind(
	"Good Vibrations (Island Elixir) Key",
	"3",
	"Press to toggle Good Vibrations as selected Rhapsody auto-cast target"
)
const showHudUseIndicator = entry.AddToggle(
	"Show Song USE Indicator",
	true,
	"Display USE badges on active Rhapsody songs (Shift+Click a song icon to toggle)"
)
const debugBeatLog = entry.AddToggle(
	"Debug Beat Log",
	false,
	"Show live Amphibian Rhapsody beat timing & song cast diagnostics window on screen"
)

const autoCroakNode = entry.AddNode(
	"Auto Croak of Genius",
	ImageData.GetSpellTexture("largo_croak_of_genius")
)
autoCroakNode.IconTint = false
autoCroakNode.IconAspectRatio = 1
const autoCroakEnabled = autoCroakNode.AddToggle(
	"Enabled",
	true,
	"Automatically cast Croak of Genius on enabled allies who do not currently have its buff",
	-1
)
const croakInComboOnly = autoCroakNode.AddToggle(
	"Only During Combo",
	false,
	"Only auto-cast Croak of Genius while holding Combo Key"
)
const croakMinManaPct = autoCroakNode.AddSlider(
	"Min Mana %",
	20,
	0,
	100,
	0,
	"Minimum Largo mana percentage required for passive Auto Croak of Genius"
)
const croakAlliesSelector = autoCroakNode.AddImageSelector(
	"Ally Heroes Priority",
	[],
	new Map(),
	"Enable teammates (including yourself) to receive Auto Croak of Genius when missing its buff. Drag icons to set cast priority.",
	true,
	0,
	true
)
croakAlliesSelector.Variant = "hero"

const autoLickNode = entry.AddNode(
	"Auto Catchy Lick Dispel",
	ImageData.GetSpellTexture("largo_catchy_lick")
)
autoLickNode.IconTint = false
autoLickNode.IconAspectRatio = 1
const autoLickEnabled = autoLickNode.AddToggle(
	"Enabled",
	true,
	"Automatically cast Catchy Lick to dispel enabled ally debuffs and enemy buffs",
	-1
)
const lickAllyDebuffs = autoLickNode.AddToggle(
	"Dispel Ally Debuffs",
	true,
	"Basic-dispel negative debuffs on enabled allied heroes"
)
const lickEnemyBuffs = autoLickNode.AddToggle(
	"Dispel Enemy Buffs",
	true,
	"Basic-dispel positive buffs on nearby enemy heroes"
)
const lickOnlyInCombo = autoLickNode.AddToggle(
	"Only During Combo",
	false,
	"Only auto-cast Catchy Lick Dispel while holding Combo Key"
)
const lickPriority = autoLickNode.AddDropdown(
	"Dispel Priority",
	["Ally Debuffs First", "Enemy Buffs First"],
	0,
	"Choose whether Catchy Lick prioritizes saving allies or purging enemy buffs when both are available"
)
const lickMinManaPct = autoLickNode.AddSlider(
	"Min Mana %",
	15,
	0,
	100,
	0,
	"Minimum Largo mana percentage required for Auto Catchy Lick Dispel"
)
const lickAlliesSelector = autoLickNode.AddImageSelector(
	"Ally Heroes",
	[],
	new Map(),
	"Enable teammates (including yourself) eligible for Auto Catchy Lick Dispel. Drag icons to set dispel priority.",
	true,
	0,
	true
)
lickAlliesSelector.Variant = "hero"
const lickMatchAbilitiesSelector = autoLickNode.AddImageSelector(
	"Match Dispellable Abilities",
	[],
	new Map(),
	"Basic-dispellable abilities present in this match (debuffs or enemy buffs). Click to toggle which trigger Catchy Lick.",
	true
)
const lickMatchItemsSelector = autoLickNode.AddImageSelector(
	"Match Dispellable Items",
	[],
	new Map(),
	"Items in this match with basic-dispellable debuffs or buffs. Click to toggle which trigger Catchy Lick.",
	true
)

const comboKey = entry.AddKeybind("Combo Key", "D", "Hold to execute Largo combo")
const comboRadius = entry.AddSlider("Target Search Radius", 800, 300, 1500)
const smartOrbWalkEnabled = entry.AddToggle(
	"Enable Smart Orb Walk",
	true,
	"Follow moving targets by cancelling attack backswing"
)
const smartOrbWalkStopCancel = entry.AddToggle(
	"Stop-to-Cancel Backswing",
	false,
	"Use STOP before moving during backswing cancel for crisper animation break on some heroes"
)
const comboSequenceGrid = entry.AddDynamicImageSelector(
	"Combo Order",
	COMBO_SPELLS,
	new Map(COMBO_SPELLS.map(spell => [spell, true]))
)

for (let i = 0; i < RHAPSODY_SONGS.length; i++) {
	const legacy = RHAPSODY_SONGS[i]
	if (comboSequenceGrid.values.includes(legacy)) {
		comboSequenceGrid.RemoveImage(legacy)
	}
}

interface PendingRhapsodyAttempt {
	order: ExecuteOrder
	songName: string
	beatTime: number
	manaCost: number
}

interface TeamHeroCandidate {
	heroName: string
	liveHero?: Hero
	facetVariant: number
}

const sleeper = new TickSleeper()
let croakOrder: Nullable<ExecuteOrder>
let lickOrder: Nullable<ExecuteOrder>
let rhapsodyToggleOrder: Nullable<ExecuteOrder>
let rhapsodyToggleCooldownUntil = 0
let moveOrder: Nullable<ExecuteOrder>
const pendingRhapsodyChecks: PendingRhapsodyAttempt[] = []
const scepterHotkeyHistory: string[] = ["largo_song_fight_song"]
let lastStrummedBeatTime = -Infinity
let strumsOnBeat = 0
const strummedSongsOnBeat = new Set<string>()
let lastDebugLogTime = -Infinity

const syncedEnemyHeroKeys = new Set<string>()
const syncedLiveEnemyAbilities = new Set<string>()
const abilityStaticDispelCache = new Map<string, boolean>()

const hudCanvas = new MenuSDK.Canvas("mm44x-aio:largo-combo", MenuSDK.EPanelLayer.Screen)
const transparentColor = new Color(0, 0, 0, 0)
const useLabelBgColor = Color.Black.SetA(195)
const useStripBgColor = new Color(14, 18, 24, 220)
const useStripBorderColor = new Color(60, 195, 100, 175)
const drawVecPos = new Vector2()
const drawVecSize = new Vector2()
const drawBadgePos = new Vector2()
const drawBadgeSize = new Vector2()
const drawTextVec = new Vector2()
const drawStripPos = new Vector2()
const drawStripSize = new Vector2()
const drawMiniPos = new Vector2()
const drawMiniSize = new Vector2()
const textSizeCache = new Map<string, Vector3>()
const activeRhapsodySongsCache: string[] = []
const debugPanelPos = new Vector2()
const debugPanelSize = new Vector2()
const debugBgColor = new Color(14, 18, 24, 225)
const debugBorderColor = new Color(80, 175, 255, 200)
const debugDimColor = new Color(185, 195, 210, 255)
let debugLastDecision = "idle"
let debugSinceBeat = "-"
let debugOnBeat = "-"
let debugSafeLim = "-"
let debugLastOrder = "none"
let hasDrawnCanvas = false
let cachedToggleCr = -1
let cachedToggleBeatAnchor = -1
let cachedMatchBeatAnchor = -1
let cachedMatchBeatInterval = 0
let lastValidFadeAt = -1
let lastDispatchDelay = 0
let consecutiveMisses = 0
let debugSelfKvSummary = "-"
let debugTrackerSummary = "-"
let debugLastHit = "none"
let debugLastMiss = "none"
let lastMissAt = -1
let debugLastOrderTrace = "none"
let debugLastParticle = "none"
let lastParticleAt = -1
let lastParticleName = ""
let debugLastModEvent = "none"
let lastModEventAt = -1
let lastModEventName = ""
let lastTelemetryUpdateAt = -Infinity

interface SongOrderTrace {
	songName: string
	queuedAt: number
	beatTime: number
	sb: number
	sentAt: number
}

const songOrderTraces = new Map<ExecuteOrder, SongOrderTrace>()

interface RhapsodyBeatTiming {
	sinceBeat: number
	onBeat: boolean
	source: string
	error: string
}

const autoBeatTiming: RhapsodyBeatTiming = {
	sinceBeat: Number.NaN,
	onBeat: false,
	source: "-",
	error: ""
}

const imminentBeatTiming: RhapsodyBeatTiming = {
	sinceBeat: Number.NaN,
	onBeat: false,
	source: "-",
	error: ""
}

const debugLiveTiming: RhapsodyBeatTiming = {
	sinceBeat: Number.NaN,
	onBeat: false,
	source: "-",
	error: ""
}

function fmtNum(val: unknown, digits = 2): string {
	return typeof val === "number"
		? Number.isFinite(val)
			? val.toFixed(digits)
			: String(val)
		: String(val)
}

function formatErr(err: unknown): string {
	return err instanceof Error ? err.message : String(err)
}

function safeRead<T>(fn: () => T, fallback: T, onError?: (err: unknown) => void): T {
	try {
		return fn()
	} catch (err) {
		onError?.(err)
		return fallback
	}
}

function getRhapsodySelfBuff(hero: Hero): Nullable<Modifier> {
	return (
		hero.GetBuffByClass(modifier_largo_amphibian_rhapsody_self) ??
		hero.GetBuffByName("modifier_largo_amphibian_rhapsody_self")
	)
}

function readRhapsodyBeatAt(buff: Nullable<Modifier>): Nullable<number> {
	if (buff === undefined) {
		return undefined
	}
	return safeRead(() => {
		const raw = (buff as Partial<modifier_largo_amphibian_rhapsody_self>).BeatAt
		return typeof raw === "number" ? raw : undefined
	}, undefined)
}

function readRhapsodyBeatTiming(
	rhapsody: largo_amphibian_rhapsody,
	rhapsodySelf: Nullable<Modifier>,
	time: number,
	beatInterval: number,
	halfGrace: number,
	out: RhapsodyBeatTiming
): boolean {
	out.sinceBeat = Number.NaN
	out.onBeat = false
	out.source = "-"
	out.error = ""

	let sdkErr = ""
	try {
		const sdkSince = rhapsody.SinceBeat(time)
		const sdkOnBeat = rhapsody.OnBeatAt(time)
		if (typeof sdkSince === "number" && Number.isFinite(sdkSince)) {
			out.sinceBeat = sdkSince
			out.onBeat = Boolean(sdkOnBeat)
			out.source = "sdk"
			return true
		}
		sdkErr = `sdk:${String(sdkSince)}`
	} catch (err) {
		sdkErr = `err:${formatErr(err)}`
	}

	const beatAt = readRhapsodyBeatAt(rhapsodySelf)
	const fadeTime = safeRead(() => rhapsodySelf?.NetworkFadeTime, undefined)
	const buffCr = safeRead(() => rhapsodySelf?.CreationTime ?? -1, -1)
	const liveAnchor =
		typeof beatAt === "number" && Number.isFinite(beatAt) && beatAt > 0
			? beatAt
			: typeof fadeTime === "number" && Number.isFinite(fadeTime) && fadeTime > 0
				? fadeTime
				: undefined

	let anchor = liveAnchor
	let anchorSource =
		typeof beatAt === "number" && Number.isFinite(beatAt) && beatAt > 0
			? "beatAt"
			: "fade"

	if (anchor !== undefined && beatInterval > 0 && Number.isFinite(beatInterval)) {
		cachedToggleCr = buffCr
		cachedToggleBeatAnchor = anchor
		cachedMatchBeatAnchor = anchor
		cachedMatchBeatInterval = beatInterval
		lastValidFadeAt = GameState.RawGameTime
	} else if (beatInterval > 0 && Number.isFinite(beatInterval)) {
		const sameInterval = Math.abs(cachedMatchBeatInterval - beatInterval) < 0.01
		if (
			sameInterval &&
			cachedToggleBeatAnchor > 0 &&
			buffCr > 0 &&
			Math.abs(cachedToggleCr - buffCr) < 0.05
		) {
			anchor = cachedToggleBeatAnchor
			anchorSource = "tCache"
		} else if (sameInterval && cachedMatchBeatAnchor > 0) {
			anchor = cachedMatchBeatAnchor
			anchorSource = "mCache"
		}
	}

	if (anchor === undefined || beatInterval <= 0 || !Number.isFinite(beatInterval)) {
		out.source = sdkErr || "no-anchor"
		out.error = sdkErr
		return false
	}

	const mod = (time - anchor) % beatInterval
	out.sinceBeat = mod < 0 ? mod + beatInterval : mod
	out.onBeat = halfGrace > 0 && out.sinceBeat >= 0 && out.sinceBeat <= halfGrace
	out.source = anchorSource
	out.error = sdkErr
	return true
}

function summarizeModifierFields(mod: Nullable<Modifier>): string {
	if (mod === undefined) {
		return "-"
	}
	return safeRead(() => {
		const parts: string[] = []
		const addNum = (label: string, v: number): void => {
			if (Number.isFinite(v) && v !== 0 && v !== -1) {
				parts.push(`${label}=${Number.isInteger(v) ? v : v.toFixed(2)}`)
			}
		}
		addNum("cr", mod.CreationTime)
		addNum("fade", mod.NetworkFadeTime)
		addNum("chT", mod.NetworkChannelTime)
		addNum("dmg", mod.NetworkDamage)
		addNum("arm", mod.NetworkArmor)
		addNum("ms", mod.NetworkMovementSpeed)
		addNum("stk", mod.StackCount)
		addNum("dur", mod.InternalDuration)
		const root = mod.kv?.kv
		if (root instanceof Map) {
			for (const [k, v] of root) {
				if (v instanceof Uint8Array || v instanceof Map) {
					continue
				}
				if (
					k === "name" ||
					k === "modifier_class" ||
					k === "parent" ||
					k === "caster" ||
					k === "creation_time" ||
					k === "fade_time" ||
					k === "duration" ||
					k === "index" ||
					k === "serial_num" ||
					k === "entry_type" ||
					k === "ability" ||
					k === "ability_level"
				) {
					continue
				}
				const valStr =
					typeof v === "number"
						? Number.isInteger(v)
							? String(v)
							: v.toFixed(2)
						: String(v)
				if (
					valStr !== "0" &&
					valStr !== "-1" &&
					valStr !== "false" &&
					valStr !== ""
				) {
					parts.push(`${k}=${valStr}`)
				}
				if (parts.length >= 8) {
					break
				}
			}
		}
		return parts.length > 0 ? parts.join(" ") : "none"
	}, "err")
}

function updateDebugBeatTelemetry(hero: Hero): void {
	const now = GameState.RawGameTime
	if (now - lastTelemetryUpdateAt < 0.1) {
		return
	}
	lastTelemetryUpdateAt = now
	const rhapsodySelf = getRhapsodySelfBuff(hero)
	const tracker = hero.GetBuffByName("modifier_largo_amphibian_rhapsody_self_tracker")
	debugSelfKvSummary = summarizeModifierFields(rhapsodySelf)
	debugTrackerSummary = summarizeModifierFields(tracker)
}

function clearCanvasIfDrawn(): void {
	if (hasDrawnCanvas) {
		hudCanvas.Clear()
		hasDrawnCanvas = false
	}
}

function getCachedTextSize(text: string, size: number, weight: number): Vector3 {
	const key = `${text}:${size}:${weight}`
	const cached = textSizeCache.get(key)
	if (cached !== undefined) {
		return cached
	}
	const measured = MenuSDK.TextSize(text, { size, weight })
	textSizeCache.set(key, measured)
	return measured
}

function isAbilityVisibleOnHUD(abil: Nullable<Ability>): abil is Ability {
	return abil !== undefined && abil.IsValid && !abil.IsHidden && abil.ShouldBeDrawable
}

function populateActiveRhapsodySongs(hero: Hero): void {
	activeRhapsodySongsCache.length = 0
	if (!autoRhapsodySpells.value) {
		return
	}
	const maxSongs = hero.HasScepter ? 2 : 1
	for (let i = 0; i < rhapsodySongsSelector.values.length; i++) {
		const songName = rhapsodySongsSelector.values[i]
		if (rhapsodySongsSelector.IsEnabled(songName)) {
			activeRhapsodySongsCache.push(songName)
			if (activeRhapsodySongsCache.length >= maxSongs) {
				break
			}
		}
	}
}

function isCastOrderPending(order: Nullable<ExecuteOrder>): boolean {
	if (order === undefined) {
		return false
	}
	if (order.Stage === EOrderStage.Queued) {
		return true
	}
	return order.Stage === EOrderStage.Sent && GameState.RawGameTime < order.DueBy
}

function resetBeatState(): void {
	pendingRhapsodyChecks.length = 0
	songOrderTraces.clear()
	lastStrummedBeatTime = -Infinity
	strumsOnBeat = 0
	strummedSongsOnBeat.clear()
	cachedToggleCr = -1
	cachedToggleBeatAnchor = -1
}

function resetLargo(): void {
	sleeper.ResetTimer()
	croakOrder = undefined
	lickOrder = undefined
	rhapsodyToggleOrder = undefined
	rhapsodyToggleCooldownUntil = 0
	moveOrder = undefined
	cachedMatchBeatAnchor = -1
	cachedMatchBeatInterval = 0
	lastValidFadeAt = -1
	lastDispatchDelay = 0
	consecutiveMisses = 0
	debugSelfKvSummary = "-"
	debugTrackerSummary = "-"
	debugLastHit = "none"
	debugLastMiss = "none"
	lastMissAt = -1
	debugLastOrderTrace = "none"
	debugLastParticle = "none"
	lastParticleAt = -1
	lastParticleName = ""
	debugLastModEvent = "none"
	lastModEventAt = -1
	lastModEventName = ""
	lastTelemetryUpdateAt = -Infinity
	resetBeatState()
	clearCanvasIfDrawn()
}

function resetMatchDiscoveryCaches(): void {
	syncedEnemyHeroKeys.clear()
	syncedLiveEnemyAbilities.clear()
	abilityStaticDispelCache.clear()
}

function resetMatchSelectors(): void {
	croakAlliesSelector.values = []
	lickAlliesSelector.values = []
	lickMatchAbilitiesSelector.values = []
	lickMatchItemsSelector.values = []
	resetMatchDiscoveryCaches()
}

function toggleRhapsodySongHotkey(songName: string): void {
	if (!State.value || !comboEnabled.value || GameState.IsInputCaptured) {
		return
	}
	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || hero.Name !== "npc_dota_hero_largo") {
		return
	}

	const wasEnabled = rhapsodySongsSelector.IsEnabled(songName)
	if (hero.HasScepter) {
		if (wasEnabled) {
			rhapsodySongsSelector.SetEnabled(songName, false)
			const idx = scepterHotkeyHistory.indexOf(songName)
			if (idx !== -1) {
				scepterHotkeyHistory.splice(idx, 1)
			}
			return
		}

		// Sync history with currently enabled songs before capping to 2
		const enabled = rhapsodySongsSelector.values.filter(name =>
			rhapsodySongsSelector.IsEnabled(name)
		)
		for (let i = scepterHotkeyHistory.length - 1; i >= 0; i--) {
			if (!enabled.includes(scepterHotkeyHistory[i])) {
				scepterHotkeyHistory.splice(i, 1)
			}
		}
		for (let i = 0; i < enabled.length; i++) {
			if (!scepterHotkeyHistory.includes(enabled[i])) {
				scepterHotkeyHistory.push(enabled[i])
			}
		}
		while (scepterHotkeyHistory.length >= 2) {
			const oldest = scepterHotkeyHistory.shift()
			if (oldest !== undefined) {
				rhapsodySongsSelector.SetEnabled(oldest, false)
			}
		}
		scepterHotkeyHistory.push(songName)
		rhapsodySongsSelector.SetEnabled(songName, true)
		return
	}

	const enabledCount = rhapsodySongsSelector.values.filter(name =>
		rhapsodySongsSelector.IsEnabled(name)
	).length
	if (wasEnabled && enabledCount === 1) {
		rhapsodySongsSelector.SetEnabled(songName, false)
		scepterHotkeyHistory.length = 0
		return
	}

	const updates: [string, boolean][] = RHAPSODY_SONGS.map(name => [
		name,
		name === songName
	])
	rhapsodySongsSelector.UpdateTiles(updates)
	scepterHotkeyHistory.length = 0
	scepterHotkeyHistory.push(songName)
}

fightSongKey.OnPressed(() => toggleRhapsodySongHotkey("largo_song_fight_song"))
doubleTimeKey.OnPressed(() => toggleRhapsodySongHotkey("largo_song_double_time"))
goodVibrationsKey.OnPressed(() => toggleRhapsodySongHotkey("largo_song_good_vibrations"))

State.OnValue(toggle => {
	if (!toggle.value) {
		resetLargo()
	}
})
comboEnabled.OnValue(toggle => {
	if (!toggle.value) {
		resetLargo()
	}
})
showHudUseIndicator.OnValue(toggle => {
	if (!toggle.value && !debugBeatLog.value) {
		clearCanvasIfDrawn()
	}
})
debugBeatLog.OnValue(toggle => {
	if (!toggle.value && !showHudUseIndicator.value) {
		clearCanvasIfDrawn()
	}
})

EventsSDK.on("GameEnded", () => {
	resetLargo()
	resetMatchSelectors()
})
EventsSDK.on("GameStarted", () => {
	resetLargo()
	resetMatchSelectors()
})
EventsSDK.on("UnitAbilityDataUpdated", resetMatchDiscoveryCaches)

function recordParticleEvent(particle: DotaNetworkedParticle, tag: string): void {
	if (!State.value || !debugBeatLog.value) {
		return
	}
	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || hero.Name !== "npc_dota_hero_largo") {
		return
	}
	if (
		particle.AttachedTo !== hero &&
		particle.ModifiersAttachedTo !== hero &&
		!particle.Path.includes("largo")
	) {
		return
	}
	const shortName = particle.Path.split("/").pop() ?? particle.Path
	const now = GameState.RawGameTime
	const dt =
		lastParticleName === shortName && lastParticleAt > 0
			? (now - lastParticleAt).toFixed(2)
			: "-"
	lastParticleName = shortName
	lastParticleAt = now
	debugLastParticle = `${tag}:${shortName}@${now.toFixed(2)}(dt=${dt})`
}

function recordModifierEvent(mod: Modifier, tag: string): void {
	if (!State.value) {
		return
	}
	if (mod.Parent?.Name !== "npc_dota_hero_largo") {
		return
	}
	const mName = mod.Name
	if (
		mName === "modifier_largo_groovin" ||
		mName === "modifier_largo_song_attack_burst" ||
		mName === "modifier_largo_song_speed_burst"
	) {
		consecutiveMisses = 0
		if (debugBeatLog.value) {
			const shortBuff = mName.replace("modifier_largo_", "").replace("song_", "s_")
			debugLastHit = `${shortBuff}@${GameState.RawGameTime.toFixed(2)}(stk=${mod.StackCount})`
		}
		return
	}
	if (!debugBeatLog.value) {
		return
	}
	if (
		mName !== "modifier_largo_amphibian_rhapsody_self" &&
		mName !== "modifier_largo_amphibian_rhapsody_self_tracker"
	) {
		return
	}
	const shortName = mName.replace("modifier_largo_amphibian_", "")
	const now = GameState.RawGameTime
	const dt =
		lastModEventName === shortName && lastModEventAt > 0
			? (now - lastModEventAt).toFixed(2)
			: "-"
	lastModEventName = shortName
	lastModEventAt = now
	const fade = safeRead(() => mod.NetworkFadeTime.toFixed(2), "err")
	debugLastModEvent = `${tag}:${shortName}@${now.toFixed(2)}(f=${fade},dt=${dt})`
}

EventsSDK.on("StartSound", (name, sourceEnt) => {
	if (!State.value) {
		return
	}
	const lower = name.toLowerCase()
	if (lower.includes("footstep")) {
		return
	}
	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || hero.Name !== "npc_dota_hero_largo") {
		return
	}
	if (sourceEnt !== hero && !lower.includes("largo") && !lower.includes("rhapsody")) {
		return
	}
	const now = GameState.RawGameTime
	if (name === "Hero_Largo.AmphibianRhapsody.Miss") {
		consecutiveMisses++
		const anchor =
			cachedToggleBeatAnchor > 0 ? cachedToggleBeatAnchor : cachedMatchBeatAnchor
		const missSb = anchor > 0 ? ((((now - anchor) % 1) + 1) % 1).toFixed(2) : "-"
		const dt = lastMissAt > 0 ? (now - lastMissAt).toFixed(2) : "-"
		lastMissAt = now
		debugLastMiss = `@${now.toFixed(2)}(sb=${missSb},dt=${dt},c=${consecutiveMisses})`
		if (lastValidFadeAt > 0 && now - lastValidFadeAt > 1.2) {
			cachedToggleBeatAnchor = -1
			cachedMatchBeatAnchor = -1
		}
		return
	}
	if (
		debugBeatLog.value &&
		(lower.includes("rhapsody") || lower.includes("song") || lower.includes("strum"))
	) {
		debugLastHit = `${name.replace("Hero_Largo.", "")}@${now.toFixed(2)}`
	}
})
EventsSDK.on("OrderStageChanged", order => {
	const trace = songOrderTraces.get(order)
	if (trace === undefined) {
		return
	}
	const now = GameState.RawGameTime
	const shortName = trace.songName.replace("largo_song_", "")
	if (order.Stage === EOrderStage.Sent) {
		trace.sentAt = now
	}
	if (debugBeatLog.value) {
		const qToS = trace.sentAt > 0 ? (trace.sentAt - trace.queuedAt).toFixed(3) : "-"
		const qToNow = (now - trace.queuedAt).toFixed(3)
		debugLastOrderTrace = `${shortName} stg=${order.Stage} drop=${order.DropReason} q=${trace.queuedAt.toFixed(2)} +qs=${qToS} +end=${qToNow}`
	}
	if (
		order.Stage === EOrderStage.Dropped ||
		order.Stage === EOrderStage.Started ||
		order.Stage === EOrderStage.Lost
	) {
		songOrderTraces.delete(order)
	}
})
EventsSDK.on("ParticleCreated", particle => recordParticleEvent(particle, "C"))
EventsSDK.on("ParticleUpdated", particle => recordParticleEvent(particle, "U"))
EventsSDK.on("ModifierCreated", mod => recordModifierEvent(mod, "C"))
EventsSDK.on("ModifierChanged", mod => recordModifierEvent(mod, "U"))

function collectTeamCandidates(
	localHero: Hero,
	wantEnemies: boolean
): TeamHeroCandidate[] {
	const result: TeamHeroCandidate[] = []
	const seenHeroNames = new Set<string>()
	const localTeam = localHero.Team

	const pDataList = PlayerResource?.PlayerData
	const tDataList = PlayerResource?.PlayerTeamData
	if (pDataList !== undefined && tDataList !== undefined) {
		const count = Math.min(pDataList.length, tDataList.length)
		for (let i = 0; i < count; i++) {
			const pData = pDataList[i]
			const tData = tDataList[i]
			if (!pData || !pData.IsValid || !tData) {
				continue
			}
			const team = pData.Team
			if (team !== Team.Radiant && team !== Team.Dire) {
				continue
			}
			if ((team !== localTeam) !== wantEnemies) {
				continue
			}

			const heroIndex = tData.SelectedHeroIndex
			const ent = heroIndex > 0 ? EntityManager.EntityByIndex(heroIndex) : undefined
			const liveHero =
				ent instanceof Hero && ent.IsValid && ent.IsRealHero ? ent : undefined
			const heroName =
				liveHero !== undefined
					? liveHero.Name
					: tData.SelectedHeroID > 0
						? UnitData.GetHeroNameByID(tData.SelectedHeroID)
						: ""
			if (heroName.length === 0 || seenHeroNames.has(heroName)) {
				continue
			}

			seenHeroNames.add(heroName)
			result.push({
				heroName,
				liveHero,
				facetVariant: Number(tData.SelectedHeroVariant)
			})
		}
	}

	const worldHeroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0; i < worldHeroes.length; i++) {
		const unit = worldHeroes[i]
		if (
			!unit.IsValid ||
			!unit.IsRealHero ||
			unit.IsEnemy(localHero) !== wantEnemies ||
			seenHeroNames.has(unit.Name)
		) {
			continue
		}
		seenHeroNames.add(unit.Name)
		result.push({ heroName: unit.Name, liveHero: unit, facetVariant: 0 })
	}

	return result
}

function addUniqueImage(
	selector: MenuSDK.ImageSelector,
	name: string,
	defaultEnabled = true
): void {
	if (!selector.values.includes(name)) {
		selector.AddImage(name, defaultEnabled)
	}
}

function syncAllySelectors(localHero: Hero): void {
	addUniqueImage(croakAlliesSelector, localHero.Name, true)
	addUniqueImage(lickAlliesSelector, localHero.Name, true)

	const allies = collectTeamCandidates(localHero, false)
	for (let i = 0; i < allies.length; i++) {
		const allyName = allies[i].heroName
		addUniqueImage(croakAlliesSelector, allyName, true)
		addUniqueImage(lickAlliesSelector, allyName, true)
	}
}

function isIgnoredAbilityName(name: string): boolean {
	if (
		name.length === 0 ||
		IGNORED_SYSTEM_ABILITIES.has(name) ||
		name.startsWith("special_bonus_")
	) {
		return true
	}
	for (let i = 0; i < IGNORED_ABILITY_SUFFIXES.length; i++) {
		if (name.endsWith(IGNORED_ABILITY_SUFFIXES[i])) {
			return true
		}
	}
	return false
}

function isAbilityStaticBasicDispellable(name: string, liveAbil?: Ability): boolean {
	if (isIgnoredAbilityName(name)) {
		return false
	}
	const cached = abilityStaticDispelCache.get(name)
	if (cached !== undefined && liveAbil === undefined) {
		return cached
	}

	const data = liveAbil?.AbilityData ?? AbilityData.GetAbilityByName(name)
	if (data === undefined || data.IsObsolete || data.IsItem) {
		if (liveAbil === undefined) {
			abilityStaticDispelCache.set(name, false)
		}
		return false
	}
	if (liveAbil?.IsInnateHidden || (data.IsInnate && data.InInnateSlot)) {
		return false
	}

	const behavior = liveAbil?.AbilityBehaviorMask ?? data.AbilityBehavior
	const activeMask =
		DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET |
		DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET |
		DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_POINT |
		DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_TOGGLE
	if (
		(behavior & DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_PASSIVE) !== 0n &&
		(behavior & activeMask) === 0n
	) {
		if (liveAbil === undefined) {
			abilityStaticDispelCache.set(name, false)
		}
		return false
	}

	const isHiddenFlag =
		(behavior & DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_HIDDEN) !== 0n
	if (
		isHiddenFlag &&
		!name.startsWith("invoker_") &&
		!data.IsGrantedByScepter &&
		!data.IsGrantedByShard &&
		!(liveAbil !== undefined && !liveAbil.IsHidden)
	) {
		return false
	}

	const ctor = EntityManager.GetConstructorByName<Ability>(name)
	const proto = ctor?.prototype
	const dispellableType =
		liveAbil?.SpellDispellableType ??
		proto?.DispellableOf(data) ??
		data.SpellDispellableType
	const isBasicDispellable =
		dispellableType === SPELL_DISPELLABLE_TYPES.SPELL_DISPELLABLE_YES

	if (liveAbil === undefined) {
		abilityStaticDispelCache.set(name, isBasicDispellable)
	}
	return isBasicDispellable
}

function isDispellableEnemyItem(item: Item): boolean {
	if (TRIVIAL_ATTACK_DEBUFF_ITEMS.has(item.Name)) {
		return false
	}
	if (DISPELLABLE_MATCH_ITEMS.has(item.Name)) {
		return true
	}
	return item.SpellDispellableType === SPELL_DISPELLABLE_TYPES.SPELL_DISPELLABLE_YES
}

function syncLickMatchSelectors(localHero: Hero): void {
	const enemies = collectTeamCandidates(localHero, true)

	for (let i = 0; i < enemies.length; i++) {
		const candidate = enemies[i]
		const { heroName, liveHero, facetVariant } = candidate

		if (liveHero !== undefined) {
			const spells = liveHero.Spells
			for (let s = 0; s < spells.length; s++) {
				const abil = spells[s]
				if (abil === undefined || !abil.IsValid) {
					continue
				}
				const liveKey = `${heroName}:${abil.Name}:${abil.IsHidden ? "1" : "0"}`
				if (syncedLiveEnemyAbilities.has(liveKey)) {
					continue
				}
				syncedLiveEnemyAbilities.add(liveKey)
				if (isAbilityStaticBasicDispellable(abil.Name, abil)) {
					addUniqueImage(lickMatchAbilitiesSelector, abil.Name, true)
				}
			}

			const totalItems = liveHero.TotalItems
			for (let s = 0; s < totalItems.length; s++) {
				const item = totalItems[s]
				if (item === undefined || !item.IsValid) {
					continue
				}
				if (isDispellableEnemyItem(item)) {
					addUniqueImage(lickMatchItemsSelector, item.Name, true)
				}
			}
		}

		const heroKey = `${heroName}:${facetVariant}`
		if (syncedEnemyHeroKeys.has(heroKey)) {
			continue
		}
		syncedEnemyHeroKeys.add(heroKey)

		const unitData = UnitData.GetUnitDataByName(heroName)
		if (unitData === undefined) {
			continue
		}

		const replacedByFacet = new Set<string>()
		const facetIdx = facetVariant - 1
		if (facetVariant > 0 && facetIdx < unitData.Facets.length) {
			const chosenFacet = unitData.Facets[facetIdx]
			for (let f = 0; f < chosenFacet.Abilities.length; f++) {
				const fa = chosenFacet.Abilities[f]
				if (fa.ReplaceAbility.length > 0) {
					replacedByFacet.add(fa.ReplaceAbility)
				}
			}
			for (let f = 0; f < chosenFacet.Abilities.length; f++) {
				const abilName = chosenFacet.Abilities[f].AbilityName
				if (isAbilityStaticBasicDispellable(abilName)) {
					addUniqueImage(lickMatchAbilitiesSelector, abilName, true)
				}
			}
		} else if (liveHero === undefined) {
			for (let f = 0; f < unitData.Facets.length; f++) {
				const facetAbils = unitData.Facets[f].Abilities
				for (let j = 0; j < facetAbils.length; j++) {
					const abilName = facetAbils[j].AbilityName
					if (isAbilityStaticBasicDispellable(abilName)) {
						addUniqueImage(lickMatchAbilitiesSelector, abilName, true)
					}
				}
			}
		}

		unitData.Abilities.forEach((_active, abilName) => {
			if (
				!replacedByFacet.has(abilName) &&
				isAbilityStaticBasicDispellable(abilName)
			) {
				addUniqueImage(lickMatchAbilitiesSelector, abilName, true)
			}
		})
	}
}

function getModifierSourceName(mod: Modifier): string {
	if (mod.Ability !== undefined && mod.Ability.IsValid) {
		return mod.Ability.Name
	}
	if (mod.AbilityName.length > 0) {
		return mod.AbilityName
	}
	return mod.DDAbilityName
}

function isDispelSourceEnabled(sourceName: string): boolean {
	if (
		sourceName.length === 0 ||
		isIgnoredAbilityName(sourceName) ||
		TRIVIAL_ATTACK_DEBUFF_ITEMS.has(sourceName)
	) {
		return false
	}
	if (sourceName.startsWith("item_")) {
		addUniqueImage(lickMatchItemsSelector, sourceName, true)
		return lickMatchItemsSelector.IsEnabled(sourceName)
	}
	addUniqueImage(lickMatchAbilitiesSelector, sourceName, true)
	return lickMatchAbilitiesSelector.IsEnabled(sourceName)
}

function isRhapsodyActive(hero: Hero): boolean {
	const rhapsody = hero.GetAbilityByClass(largo_amphibian_rhapsody)
	return (
		getRhapsodySelfBuff(hero) !== undefined ||
		(rhapsody !== undefined && rhapsody.IsValid && rhapsody.IsToggled)
	)
}

function hasCroakBuff(unit: Hero): boolean {
	return (
		unit.GetBuffByClass(modifier_largo_croak_of_genius_buff) !== undefined ||
		unit.HasBuffByName("modifier_largo_croak_of_genius_buff")
	)
}

function findCroakTarget(
	hero: Hero,
	croak: Ability,
	allowAllies: boolean
): Nullable<Hero> {
	const castRange = croak.CastRange > 0 ? croak.CastRange : 700
	if (!allowAllies) {
		return !hasCroakBuff(hero) ? hero : undefined
	}

	const alliesByName = new Map<string, Hero>()
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0; i < heroes.length; i++) {
		const unit = heroes[i]
		if (
			unit.IsValid &&
			unit.IsAlive &&
			unit.IsRealHero &&
			!unit.IsEnemy(hero) &&
			!unit.IsInvulnerable
		) {
			alliesByName.set(unit.Name, unit)
		}
	}

	for (let i = 0; i < croakAlliesSelector.values.length; i++) {
		const allyName = croakAlliesSelector.values[i]
		if (!croakAlliesSelector.IsEnabled(allyName)) {
			continue
		}
		const ally = alliesByName.get(allyName)
		if (ally === undefined || hasCroakBuff(ally)) {
			continue
		}
		if (ally === hero || hero.Distance2D(ally) <= castRange) {
			return ally
		}
	}

	return undefined
}

function castCroakOnTarget(hero: Hero, croak: Ability, target: Hero): boolean {
	croakOrder = hero.CastTarget(croak, target, false, true)
	sleeper.Sleep(GameState.InputLag * 1000 + croak.CastPoint * 1000 + 150)
	return true
}

function canLargoCastUtility(hero: Hero, minManaPct: number): boolean {
	return (
		!hero.IsChanneling &&
		!hero.IsInAbilityPhase &&
		!hero.IsStunned &&
		!hero.IsSilenced &&
		!hero.IsHexed &&
		hero.ManaPercent >= minManaPct &&
		!isRhapsodyActive(hero)
	)
}

function tryAutoCroakOfGenius(hero: Hero): boolean {
	if (!autoCroakEnabled.value || sleeper.Sleeping || isCastOrderPending(croakOrder)) {
		return false
	}
	if (croakInComboOnly.value && !comboKey.isPressed) {
		return false
	}
	if (!canLargoCastUtility(hero, croakMinManaPct.value)) {
		return false
	}

	const croak = hero.GetAbilityByClass(largo_croak_of_genius)
	if (
		croak === undefined ||
		!croak.IsValid ||
		croak.IsHidden ||
		croak.Level <= 0 ||
		!croak.CanBeCasted()
	) {
		return false
	}
	if (hero.IsInvisible && !croak.KeepsInvisibility) {
		return false
	}

	const allyTarget = findCroakTarget(hero, croak, true)
	if (allyTarget === undefined) {
		return false
	}
	return castCroakOnTarget(hero, croak, allyTarget)
}

function isBasicDispellableAllyDebuff(mod: Modifier): boolean {
	if (!mod.IsValid || mod.IsAura) {
		return false
	}
	if (!mod.DispelledBy(SPELL_DISPELLABLE_TYPES.SPELL_DISPELLABLE_YES)) {
		return false
	}
	return mod.Duration <= 0 || mod.RemainingTime >= 0.35
}

function isBasicDispellableEnemyBuff(mod: Modifier, enemy: Hero): boolean {
	if (
		!mod.IsValid ||
		mod.IsHidden ||
		mod.IsAura ||
		!mod.IsBuff() ||
		!mod.IsPurgable ||
		mod.IsStunDebuff ||
		!mod.IsDispellable
	) {
		return false
	}
	if (mod.Caster !== undefined && mod.Caster.IsEnemy(enemy)) {
		return false
	}
	return mod.Duration <= 0 || mod.RemainingTime >= 0.35
}

function findAllyDispelTarget(hero: Hero, castRange: number): Nullable<Hero> {
	const alliesByName = new Map<string, Hero>()
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0; i < heroes.length; i++) {
		const unit = heroes[i]
		if (
			unit.IsValid &&
			unit.IsAlive &&
			unit.IsRealHero &&
			!unit.IsEnemy(hero) &&
			!unit.IsInvulnerable &&
			unit.IsVisible &&
			(unit === hero || hero.Distance2D(unit) <= castRange)
		) {
			alliesByName.set(unit.Name, unit)
		}
	}

	for (let i = 0; i < lickAlliesSelector.values.length; i++) {
		const allyName = lickAlliesSelector.values[i]
		if (!lickAlliesSelector.IsEnabled(allyName)) {
			continue
		}
		const ally = alliesByName.get(allyName)
		if (ally === undefined) {
			continue
		}
		const buffs = ally.Buffs
		for (let m = 0; m < buffs.length; m++) {
			const mod = buffs[m]
			if (!isBasicDispellableAllyDebuff(mod)) {
				continue
			}
			const sourceName = getModifierSourceName(mod)
			if (isDispelSourceEnabled(sourceName)) {
				return ally
			}
		}
	}

	return undefined
}

function findEnemyDispelTarget(
	hero: Hero,
	lick: Ability,
	castRange: number
): Nullable<Hero> {
	const landsAt =
		GameState.RawGameTime + GameState.InputLag + Math.max(0, lick.CastPoint)
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	let bestEnemy: Nullable<Hero>
	let bestDist = Infinity

	for (let i = 0; i < heroes.length; i++) {
		const enemy = heroes[i]
		if (
			!enemy.IsValid ||
			!enemy.IsAlive ||
			!enemy.IsRealHero ||
			!enemy.IsVisible ||
			!enemy.IsEnemy(hero) ||
			enemy.IsInvulnerable ||
			enemy.IsMagicImmune ||
			enemy.IsDebuffImmune
		) {
			continue
		}
		const dist = hero.Distance2D(enemy)
		if (dist > castRange || dist >= bestDist) {
			continue
		}
		if (
			enemy.SpellBlockAt(landsAt) ||
			enemy.ReflectsAt(landsAt) ||
			enemy.RedirectsAt(landsAt, hero) !== undefined
		) {
			continue
		}

		const buffs = enemy.Buffs
		let hasDispellableBuff = false
		for (let m = 0; m < buffs.length; m++) {
			const mod = buffs[m]
			if (!isBasicDispellableEnemyBuff(mod, enemy)) {
				continue
			}
			const sourceName = getModifierSourceName(mod)
			if (isDispelSourceEnabled(sourceName)) {
				hasDispellableBuff = true
				break
			}
		}
		if (hasDispellableBuff) {
			bestDist = dist
			bestEnemy = enemy
		}
	}

	return bestEnemy
}

function tryAutoCatchyLickDispel(hero: Hero): boolean {
	if (!autoLickEnabled.value || sleeper.Sleeping || isCastOrderPending(lickOrder)) {
		return false
	}
	if (!lickAllyDebuffs.value && !lickEnemyBuffs.value) {
		return false
	}
	if (lickOnlyInCombo.value && !comboKey.isPressed) {
		return false
	}
	if (!canLargoCastUtility(hero, lickMinManaPct.value)) {
		return false
	}

	const lick = hero.GetAbilityByClass(largo_catchy_lick)
	if (
		lick === undefined ||
		!lick.IsValid ||
		lick.IsHidden ||
		lick.Level <= 0 ||
		!lick.CanBeCasted()
	) {
		return false
	}
	if (hero.IsInvisible && !lick.KeepsInvisibility) {
		return false
	}

	const castRange = lick.CastRange > 0 ? lick.CastRange : 700
	let target: Nullable<Hero>
	if (lickPriority.SelectedID === 0) {
		if (lickAllyDebuffs.value) {
			target = findAllyDispelTarget(hero, castRange)
		}
		if (target === undefined && lickEnemyBuffs.value) {
			target = findEnemyDispelTarget(hero, lick, castRange)
		}
	} else {
		if (lickEnemyBuffs.value) {
			target = findEnemyDispelTarget(hero, lick, castRange)
		}
		if (target === undefined && lickAllyDebuffs.value) {
			target = findAllyDispelTarget(hero, castRange)
		}
	}

	if (target === undefined) {
		return false
	}

	lickOrder = hero.CastTarget(lick, target, false, true)
	sleeper.Sleep(GameState.InputLag * 1000 + lick.CastPoint * 1000 + 150)
	return true
}

function executeComboAbility(hero: Hero, ability: Ability, target: Hero): boolean {
	if (ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_TOGGLE)) {
		const order = hero.CastToggle(ability, false, true)
		if (ability.Name === "largo_amphibian_rhapsody") {
			rhapsodyToggleOrder = order
			rhapsodyToggleCooldownUntil =
				GameState.RawGameTime + GameState.AnswerLag + 0.35
		}
		return true
	}
	if (ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET)) {
		hero.CastNoTarget(ability, false, true)
		return true
	}
	if (ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET)) {
		if (ability.Name === "largo_croak_of_genius") {
			return castCroakOnTarget(hero, ability, target)
		}
		const order = hero.CastTarget(ability, target, false, true)
		if (ability.Name === "largo_catchy_lick") {
			lickOrder = order
		}
		return true
	}
	if (ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_POINT)) {
		hero.CastPosition(ability, target.Position.Clone(), false, true)
		return true
	}
	return false
}

function isRhapsodyBeatImminent(hero: Hero): boolean {
	if (!autoRhapsodySpells.value) {
		return false
	}
	populateActiveRhapsodySongs(hero)
	if (activeRhapsodySongsCache.length === 0) {
		return false
	}
	const rhapsody = hero.GetAbilityByClass(largo_amphibian_rhapsody)
	const rhapsodySelf = getRhapsodySelfBuff(hero)
	if (rhapsody === undefined || !rhapsody.IsValid || rhapsodySelf === undefined) {
		return false
	}
	const beatInterval = safeRead(() => rhapsody.BeatInterval, 0)
	if (beatInterval <= 0 || !Number.isFinite(beatInterval)) {
		return false
	}
	const beatGrace = safeRead(() => rhapsody.BeatGrace, 0)
	const halfGrace =
		typeof beatGrace === "number" && Number.isFinite(beatGrace) ? beatGrace * 0.5 : 0
	const approxDelay =
		GameState.InputLag +
		Math.max(
			0,
			ExecuteOrder.EstimateDispatchDelay(
				undefined,
				EOrderPriority.Escape,
				true,
				hero
			)
		)
	const approxLandsAt = GameState.RawGameTime + approxDelay
	if (
		!readRhapsodyBeatTiming(
			rhapsody,
			rhapsodySelf,
			approxLandsAt,
			beatInterval,
			halfGrace,
			imminentBeatTiming
		)
	) {
		return false
	}
	if (imminentBeatTiming.onBeat) {
		return true
	}
	return (
		Number.isFinite(imminentBeatTiming.sinceBeat) &&
		beatInterval - imminentBeatTiming.sinceBeat <=
			Math.max(0.15, approxDelay + GameState.TickInterval * 2)
	)
}

function executeAutoRhapsodySpells(hero: Hero): boolean {
	if (pendingRhapsodyChecks.length > 0) {
		for (let i = 0; i < pendingRhapsodyChecks.length; i++) {
			const pending = pendingRhapsodyChecks[i]
			if (
				pending.order.Stage === EOrderStage.Queued &&
				GameState.RawGameTime - pending.beatTime < 0.25
			) {
				debugLastDecision = `queued-wait:${pending.songName}`
				return true
			}
		}
		for (let i = 0; i < pendingRhapsodyChecks.length; i++) {
			const pending = pendingRhapsodyChecks[i]
			if (
				pending.order.Stage === EOrderStage.Dropped &&
				Math.abs(pending.beatTime - lastStrummedBeatTime) < 0.01
			) {
				strummedSongsOnBeat.delete(pending.songName)
				strumsOnBeat = Math.max(0, strumsOnBeat - 1)
				debugLastOrder = `DROPPED ${pending.songName} reason=${pending.order.DropReason}`
				if (debugBeatLog.value) {
					console.log(
						`[Largo Beat] Dropped ${pending.songName} reason=${pending.order.DropReason}`
					)
				}
			}
		}
		pendingRhapsodyChecks.length = 0
	}

	const rhapsody = hero.GetAbilityByClass(largo_amphibian_rhapsody)
	const rhapsodySelf = getRhapsodySelfBuff(hero)
	if (
		rhapsody === undefined ||
		!rhapsody.IsValid ||
		(rhapsodySelf === undefined && !rhapsody.IsToggled)
	) {
		resetBeatState()
		debugLastDecision = "rhapsody-off"
		debugSinceBeat = "-"
		debugOnBeat = "-"
		debugSafeLim = "-"
		return false
	}

	if (!autoRhapsodySpells.value) {
		debugLastDecision = "auto-rhapsody-disabled"
		return false
	}
	if (
		hero.IsChanneling ||
		hero.IsInAbilityPhase ||
		hero.IsStunned ||
		hero.IsSilenced ||
		hero.IsHexed
	) {
		debugLastDecision = `blocked ch=${hero.IsChanneling} ph=${hero.IsInAbilityPhase} st=${hero.IsStunned} sil=${hero.IsSilenced} hex=${hero.IsHexed}`
		if (debugBeatLog.value && GameState.RawGameTime - lastDebugLogTime > 0.5) {
			lastDebugLogTime = GameState.RawGameTime
			console.log(
				`[Largo Beat] Blocked ch=${hero.IsChanneling} phase=${hero.IsInAbilityPhase} stun=${hero.IsStunned} sil=${hero.IsSilenced} hex=${hero.IsHexed}`
			)
		}
		return false
	}

	let intErr = ""
	const beatInterval = safeRead(
		() => rhapsody.BeatInterval,
		0,
		err => {
			intErr = formatErr(err)
		}
	)
	if (beatInterval <= 0 || !Number.isFinite(beatInterval)) {
		debugLastDecision = intErr
			? `err-int(${intErr})`
			: `invalid-interval(${beatInterval})`
		if (debugBeatLog.value && GameState.RawGameTime - lastDebugLogTime > 0.5) {
			lastDebugLogTime = GameState.RawGameTime
			console.log(
				`[Largo Beat] Invalid interval=${beatInterval} err=${intErr} toggled=${rhapsody.IsToggled} selfBuff=${rhapsodySelf !== undefined}`
			)
		}
		return false
	}
	const beatGrace = safeRead(() => rhapsody.BeatGrace, 0)
	const halfGrace =
		typeof beatGrace === "number" && Number.isFinite(beatGrace) ? beatGrace * 0.5 : 0
	const safeGraceLimit =
		halfGrace > 0
			? Math.min(
					halfGrace * 0.65,
					Math.max(
						0.05,
						halfGrace - Math.max(GameState.TickInterval * 2.2, 0.07)
					)
				)
			: 0
	const preGraceLead = halfGrace > 0 ? Math.min(0.04, halfGrace * 0.2) : 0
	debugSafeLim = `${safeGraceLimit.toFixed(3)}(-${preGraceLead.toFixed(2)})`
	const maxSongs = hero.HasScepter ? 2 : 1
	let sentThisTick = false
	let reservedMana = 0
	let enabledCount = 0

	for (let i = 0; i < rhapsodySongsSelector.values.length; i++) {
		if (strumsOnBeat >= maxSongs && sentThisTick) {
			break
		}
		const songName = rhapsodySongsSelector.values[i]
		if (!rhapsodySongsSelector.IsEnabled(songName)) {
			continue
		}
		enabledCount++

		const song = hero.GetAbilityByName(songName)
		if (
			song === undefined ||
			!song.IsValid ||
			song.IsHidden ||
			!song.IsActivated ||
			song.Level <= 0
		) {
			debugLastDecision = `unavail ${songName.replace("largo_song_", "")} val=${song?.IsValid} hid=${song?.IsHidden} act=${song?.IsActivated} lvl=${song?.Level}`
			if (debugBeatLog.value && GameState.RawGameTime - lastDebugLogTime > 0.5) {
				lastDebugLogTime = GameState.RawGameTime
				console.log(
					`[Largo Beat] Unavailable ${songName} valid=${song?.IsValid} hidden=${song?.IsHidden} act=${song?.IsActivated} lvl=${song?.Level}`
				)
			}
			continue
		}

		const dispatchDelay = Math.max(
			0,
			ExecuteOrder.EstimateDispatchDelay(
				undefined,
				EOrderPriority.Escape,
				true,
				hero
			)
		)
		lastDispatchDelay = dispatchDelay
		const castDelay = GameState.InputLag + dispatchDelay + Math.max(0, song.CastPoint)
		const landsAt = GameState.RawGameTime + castDelay
		if (
			!readRhapsodyBeatTiming(
				rhapsody,
				rhapsodySelf,
				landsAt,
				beatInterval,
				halfGrace,
				autoBeatTiming
			)
		) {
			debugSinceBeat = "NaN"
			debugOnBeat = "false"
			debugLastDecision = `no-beat(${autoBeatTiming.source})`
			continue
		}
		const sinceBeat = autoBeatTiming.sinceBeat
		debugSinceBeat = `${sinceBeat.toFixed(3)}(${autoBeatTiming.source})`

		const inSafePostBeatGrace =
			safeGraceLimit > 0 && sinceBeat >= 0 && sinceBeat <= safeGraceLimit
		const inSafePreBeatLead =
			preGraceLead > 0 && beatInterval - sinceBeat <= preGraceLead
		const onBeat = autoBeatTiming.onBeat || inSafePreBeatLead
		debugOnBeat = String(onBeat)
		if (!inSafePostBeatGrace && !inSafePreBeatLead) {
			debugLastDecision = !onBeat ? "wait-beat" : "late-edge"
			continue
		}

		const beatTime =
			sinceBeat > beatInterval * 0.5
				? landsAt + (beatInterval - sinceBeat)
				: landsAt - sinceBeat

		if (Math.abs(beatTime - lastStrummedBeatTime) >= beatInterval * 0.4) {
			lastStrummedBeatTime = beatTime
			strumsOnBeat = 0
			strummedSongsOnBeat.clear()
		}
		if (strumsOnBeat >= maxSongs || strummedSongsOnBeat.has(songName)) {
			debugLastDecision = `beat-done (${strumsOnBeat}/${maxSongs})`
			continue
		}
		const notAfterTime =
			beatTime +
			Math.max(0.02, halfGrace - GameState.TickInterval) -
			GameState.InputLag
		if (notAfterTime <= GameState.RawGameTime) {
			debugLastDecision = "expired-beat"
			continue
		}
		const canCastAt = safeRead(() => song.CanBeCastedAt(landsAt), false)
		if (!canCastAt || hero.Mana - reservedMana < song.ManaCost) {
			const canCastNow = safeRead(() => song.CanBeCasted(), false)
			const songCd = fmtNum(
				safeRead(() => song.Cooldown, -1),
				2
			)
			debugLastDecision = `skip cast=${canCastAt}(${canCastNow}) cd=${songCd} mana=${Math.floor(hero.Mana - reservedMana)}/${fmtNum(song.ManaCost, 1)}`
			if (debugBeatLog.value) {
				console.log(
					`[Largo Beat] Skip ${songName} canCastAt=${canCastAt} canCast=${canCastNow} cd=${songCd} mana=${Math.floor(hero.Mana - reservedMana)}/${fmtNum(song.ManaCost, 1)}`
				)
			}
			continue
		}

		const order = ExecuteOrder.PrepareOrder({
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
			issuers: [hero],
			ability: song.Index,
			queue: false,
			showEffects: true,
			isPlayerInput: false,
			now: true,
			notAfter: notAfterTime,
			priority: EOrderPriority.Escape
		})
		if (songOrderTraces.size > 16) {
			songOrderTraces.clear()
		}
		songOrderTraces.set(order, {
			songName,
			queuedAt: GameState.RawGameTime,
			beatTime,
			sb: sinceBeat,
			sentAt: order.Stage === EOrderStage.Sent ? GameState.RawGameTime : -1
		})
		debugLastDecision = `sent ${songName.replace("largo_song_", "")}`
		debugLastOrder = `${songName.replace("largo_song_", "")} stg=${order.Stage} drop=${order.DropReason} sb=${sinceBeat.toFixed(3)} dly=${dispatchDelay.toFixed(3)}`
		if (debugBeatLog.value) {
			console.log(
				`[Largo Beat] Cast ${songName} stage=${order.Stage} drop=${order.DropReason} sinceBeat=${sinceBeat.toFixed(3)} onBeat=${onBeat} halfGrace=${halfGrace.toFixed(3)} interval=${beatInterval.toFixed(3)} inputLag=${GameState.InputLag.toFixed(3)} dly=${dispatchDelay.toFixed(3)}`
			)
		}
		pendingRhapsodyChecks.push({
			order,
			songName,
			beatTime,
			manaCost: song.ManaCost
		})
		strumsOnBeat++
		strummedSongsOnBeat.add(songName)
		reservedMana += song.ManaCost
		sentThisTick = true
	}

	if (!sentThisTick && enabledCount === 0) {
		debugLastDecision = "no-songs-selected"
	}

	return sentThisTick
}

EventsSDK.on("PostDataUpdate", delta => {
	if (!State.value) {
		return
	}
	if (sleeper.lastSleepTickCount > (GameState.RawGameTime + 60) * 1000) {
		sleeper.ResetTimer()
	}

	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || hero.Name !== "npc_dota_hero_largo") {
		return
	}

	syncAllySelectors(hero)
	syncLickMatchSelectors(hero)
	if (debugBeatLog.value) {
		updateDebugBeatTelemetry(hero)
	}

	if (
		delta <= 0 ||
		GameRules?.IsPaused !== false ||
		!hero.IsAlive ||
		!comboEnabled.value
	) {
		return
	}

	if (executeAutoRhapsodySpells(hero)) {
		return
	}

	if (ExecuteOrder.DisableHumanizer) {
		return
	}

	if (!comboKey.isPressed) {
		if (tryAutoCatchyLickDispel(hero)) {
			return
		}
		tryAutoCroakOfGenius(hero)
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

	if (bestTarget === undefined || sleeper.Sleeping) {
		return
	}

	const rhapsodyActive = isRhapsodyActive(hero)
	const isTargetImmune = bestTarget.IsMagicImmune || bestTarget.IsDebuffImmune

	if (!rhapsodyActive) {
		if (tryAutoCatchyLickDispel(hero)) {
			return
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
				!ability.CanBeCasted()
			) {
				continue
			}

			if (spellName === "largo_amphibian_rhapsody") {
				if (
					rhapsodyToggleOrder?.Stage === EOrderStage.Queued ||
					GameState.RawGameTime < rhapsodyToggleCooldownUntil ||
					ability.IsToggled
				) {
					continue
				}
				const rhapsodyAoE = ability.GetBaseAOERadiusForLevel(ability.Level)
				const triggerRange = Math.max(rhapsodyAoE, 750)
				if (hero.Distance2D(bestTarget) > triggerRange) {
					continue
				}
				if (executeComboAbility(hero, ability, bestTarget)) {
					sleeper.Sleep(GameState.AnswerLag * 1000 + 150)
					return
				}
				continue
			}

			const activeIndex = hero.Spells.indexOf(ability)
			const isQWE =
				spellName === "largo_croak_of_genius" ||
				spellName === "largo_frogstomp" ||
				spellName === "largo_catchy_lick"
			if (isQWE && (activeIndex === -1 || activeIndex > 5)) {
				continue
			}

			if (spellName === "largo_croak_of_genius") {
				if (isCastOrderPending(croakOrder)) {
					continue
				}
				const croakTarget = findCroakTarget(hero, ability, autoCroakEnabled.value)
				if (croakTarget === undefined) {
					continue
				}
				if (castCroakOnTarget(hero, ability, croakTarget)) {
					return
				}
				continue
			}

			if (isQWE && isTargetImmune) {
				continue
			}

			const castRange = ability.CastRange > 0 ? ability.CastRange : 600
			if (hero.Distance2D(bestTarget) > castRange) {
				continue
			}

			if (executeComboAbility(hero, ability, bestTarget)) {
				sleeper.Sleep(GameState.InputLag * 1000 + ability.CastPoint * 1000 + 100)
				return
			}
		}

		if (tryAutoCroakOfGenius(hero)) {
			return
		}
	}

	if (isRhapsodyActive(hero)) {
		if (!isRhapsodyBeatImminent(hero) && moveOrder?.Stage !== EOrderStage.Queued) {
			moveOrder = hero.MoveTo(bestTarget.Position, false, false)
			sleeper.Sleep(120)
		}
	} else {
		executeOrbwalk(hero, bestTarget, sleeper, {
			enabled: smartOrbWalkEnabled.value,
			stopToCancel: smartOrbWalkStopCancel.value
		})
	}
})

function drawUseBadgeOnRect(rect: Rectangle, label: string): void {
	drawVecPos.x = rect.pos1.x + 2
	drawVecPos.y = rect.pos1.y + 2
	drawVecSize.x = Math.max(0, rect.Width - 4)
	drawVecSize.y = Math.max(0, rect.Height - 4)
	hudCanvas.Rect(drawVecPos, drawVecSize, {
		color: transparentColor,
		borderColor: Color.Green,
		borderWidth: 2
	})

	const textSize = getCachedTextSize(label, 11, 800)
	const textX = rect.pos1.x + (rect.Width - textSize.x) / 2
	const textY = rect.pos2.y - textSize.y - 4

	drawBadgePos.x = textX - 4
	drawBadgePos.y = textY - 1
	drawBadgeSize.x = textSize.x + 8
	drawBadgeSize.y = textSize.y + 2
	hudCanvas.Rect(drawBadgePos, drawBadgeSize, {
		color: useLabelBgColor,
		radius: 3
	})

	drawTextVec.x = textX
	drawTextVec.y = textY
	hudCanvas.Text(label, drawTextVec, {
		color: Color.Green,
		size: 11,
		weight: 800,
		outline: true
	})
}

function drawArmedSongsAboveRhapsody(rect: Rectangle): void {
	const count = activeRhapsodySongsCache.length
	if (count === 0) {
		return
	}

	const iconSize = Math.max(20, Math.round(rect.Height * 0.42))
	const gap = 4
	const padX = 5
	const padY = 4
	const stripW = padX * 2 + count * iconSize + (count - 1) * gap
	const stripH = padY * 2 + iconSize
	const stripX = Math.round(rect.pos1.x + (rect.Width - stripW) / 2)
	const stripY = Math.round(rect.pos1.y - stripH - 6)

	drawStripPos.x = stripX
	drawStripPos.y = stripY
	drawStripSize.x = stripW
	drawStripSize.y = stripH
	hudCanvas.Rect(drawStripPos, drawStripSize, {
		color: useStripBgColor,
		borderColor: useStripBorderColor,
		borderWidth: 1,
		radius: 5
	})

	for (let i = 0; i < count; i++) {
		const songName = activeRhapsodySongsCache[i]
		const iconX = stripX + padX + i * (iconSize + gap)
		const iconY = stripY + padY

		drawMiniPos.x = iconX
		drawMiniPos.y = iconY
		drawMiniSize.x = iconSize
		drawMiniSize.y = iconSize
		hudCanvas.Image(ImageData.GetSpellTexture(songName), drawMiniPos, drawMiniSize, {
			radius: 4
		})
		hudCanvas.Rect(drawMiniPos, drawMiniSize, {
			color: transparentColor,
			borderColor: Color.Green,
			borderWidth: 1.5,
			radius: 4
		})

		const miniLabel = count > 1 ? `U${i + 1}` : "USE"
		const labelSize = getCachedTextSize(miniLabel, 8, 800)
		const labelX = iconX + (iconSize - labelSize.x) / 2
		const labelY = iconY + iconSize - labelSize.y - 1

		drawBadgePos.x = labelX - 2
		drawBadgePos.y = labelY - 1
		drawBadgeSize.x = labelSize.x + 4
		drawBadgeSize.y = labelSize.y + 1
		hudCanvas.Rect(drawBadgePos, drawBadgeSize, {
			color: useLabelBgColor,
			radius: 2
		})

		drawTextVec.x = labelX
		drawTextVec.y = labelY
		hudCanvas.Text(miniLabel, drawTextVec, {
			color: Color.Green,
			size: 8,
			weight: 800,
			outline: true
		})
	}
}

function getSongUseLabel(abilName: string): Nullable<string> {
	if (!RHAPSODY_SONG_SET.has(abilName)) {
		return undefined
	}
	const rank = activeRhapsodySongsCache.indexOf(abilName)
	if (rank === -1) {
		return undefined
	}
	return activeRhapsodySongsCache.length > 1 ? `USE ${rank + 1}` : "USE"
}

InputEventSDK.on("MouseKeyDown", (key: VMouseKeys) => {
	if (
		key !== VMouseKeys.MK_LBUTTON ||
		!State.value ||
		!comboEnabled.value ||
		!showHudUseIndicator.value ||
		GameState.IsInputCaptured ||
		!InputManager.IsKeyDown(VKeys.SHIFT)
	) {
		return
	}

	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || hero.Name !== "npc_dota_hero_largo") {
		return
	}
	const selectedUnit = InputManager.SelectedUnit
	if (selectedUnit !== undefined && selectedUnit !== hero) {
		return
	}

	const hud = GUIInfo.LowerHUD
	if (!hud || !hud.AbilitiesRects) {
		return
	}

	const cursorPos = InputManager.CursorOnScreen
	let clickedIndex = -1
	for (let i = 0; i < hud.AbilitiesRects.length; i++) {
		if (hud.AbilitiesRects[i].Contains(cursorPos)) {
			clickedIndex = i
			break
		}
	}
	if (clickedIndex === -1) {
		return
	}

	let visibleIndex = 0
	for (const abil of hero.Spells) {
		if (!isAbilityVisibleOnHUD(abil)) {
			continue
		}
		if (visibleIndex === clickedIndex) {
			if (RHAPSODY_SONG_SET.has(abil.Name)) {
				toggleRhapsodySongHotkey(abil.Name)
				return false
			}
			return
		}
		visibleIndex++
	}
})

function drawDebugPanel(hero: Hero): void {
	const rhapsody = hero.GetAbilityByClass(largo_amphibian_rhapsody)
	const rhapsodySelf = getRhapsodySelfBuff(hero)

	const panelX = 24
	const panelY = 200
	const panelW = 800
	const pad = 10
	const lineH = 17
	const lineCount = 13
	const panelH = pad * 2 + lineCount * lineH

	debugPanelPos.x = panelX
	debugPanelPos.y = panelY
	debugPanelSize.x = panelW
	debugPanelSize.y = panelH
	hudCanvas.Rect(debugPanelPos, debugPanelSize, {
		color: debugBgColor,
		borderColor: debugBorderColor,
		borderWidth: 1,
		radius: 6
	})

	let y = panelY + pad
	const drawLine = (text: string, color: Color): void => {
		drawTextVec.x = panelX + pad
		drawTextVec.y = y
		hudCanvas.Text(text, drawTextVec, {
			color,
			size: 12,
			weight: 600,
			outline: true
		})
		y += lineH
	}

	let rhapsErr = ""
	const isToggled =
		rhapsody !== undefined
			? safeRead(
					() => rhapsody.IsToggled,
					false,
					err => {
						rhapsErr = formatErr(err)
					}
				)
			: false
	const beatAtVal: unknown =
		rhapsodySelf !== undefined
			? safeRead<unknown>(
					() =>
						(rhapsodySelf as Partial<modifier_largo_amphibian_rhapsody_self>)
							.BeatAt,
					"ERR",
					err => {
						rhapsErr = rhapsErr || `beatAt:${formatErr(err)}`
					}
				)
			: "-"
	const fadeVal: unknown =
		rhapsodySelf !== undefined
			? safeRead<unknown>(
					() => rhapsodySelf.NetworkFadeTime,
					"ERR",
					err => {
						rhapsErr = rhapsErr || `fade:${formatErr(err)}`
					}
				)
			: "-"
	const crVal: unknown =
		rhapsodySelf !== undefined
			? safeRead<unknown>(() => rhapsodySelf.CreationTime, "ERR")
			: "-"
	const intVal: unknown =
		rhapsody !== undefined
			? safeRead<unknown>(
					() => rhapsody.BeatInterval,
					"ERR",
					err => {
						rhapsErr = rhapsErr || `int:${formatErr(err)}`
					}
				)
			: "-"
	const graceVal: unknown =
		rhapsody !== undefined
			? safeRead<unknown>(
					() => rhapsody.BeatGrace,
					"ERR",
					err => {
						rhapsErr = rhapsErr || `grace:${formatErr(err)}`
					}
				)
			: "-"

	const beatIntNum = typeof intVal === "number" ? intVal : 0
	const halfGraceNum = typeof graceVal === "number" ? graceVal * 0.5 : 0
	const liveLandAt = GameState.RawGameTime + GameState.InputLag
	let liveSummary = "rhaps-off"
	if (
		rhapsody !== undefined &&
		rhapsody.IsValid &&
		(rhapsodySelf !== undefined || isToggled)
	) {
		const ok = readRhapsodyBeatTiming(
			rhapsody,
			rhapsodySelf,
			liveLandAt,
			beatIntNum,
			halfGraceNum,
			debugLiveTiming
		)
		liveSummary = ok
			? `src=${debugLiveTiming.source} since=${fmtNum(debugLiveTiming.sinceBeat, 3)} on=${debugLiveTiming.onBeat}${debugLiveTiming.error ? ` (${debugLiveTiming.error})` : ""}`
			: `FAIL(${debugLiveTiming.source})`
	}

	const keyBuffs = safeRead(() => {
		const names: string[] = []
		for (let i = 0; i < hero.Buffs.length; i++) {
			const n = hero.Buffs[i].Name
			if (n.includes("rhapsody") || n.includes("groovin") || n.includes("song_")) {
				names.push(
					n
						.replace("modifier_largo_", "")
						.replace("amphibian_rhapsody_", "rhaps_")
				)
			}
		}
		return names.length > 0 ? names.join(",") : "none"
	}, "err")

	const anchorInfo =
		cachedToggleBeatAnchor > 0
			? `${cachedToggleBeatAnchor.toFixed(2)}(t)`
			: cachedMatchBeatAnchor > 0
				? `${cachedMatchBeatAnchor.toFixed(2)}(m)`
				: "-"

	drawLine(
		`Largo Beat Debug | Combo:${comboEnabled.value} AutoSong:${autoRhapsodySpells.value} HumOff:${ExecuteOrder.DisableHumanizer}`,
		Color.White
	)
	drawLine(
		`Rhaps: tog=${isToggled} buff=${rhapsodySelf !== undefined} beatAt=${beatAtVal === "-" ? "-" : fmtNum(beatAtVal, 2)} fade=${fadeVal === "-" ? "-" : fmtNum(fadeVal, 2)} cr=${crVal === "-" ? "-" : fmtNum(crVal, 2)} int=${intVal === "-" ? "-" : fmtNum(intVal, 2)} gr=${graceVal === "-" ? "-" : fmtNum(graceVal, 2)} anc=${anchorInfo}${rhapsErr ? ` ERR=${rhapsErr}` : ""}`,
		debugDimColor
	)
	drawLine(`Live(t=${fmtNum(GameState.RawGameTime, 2)}): ${liveSummary}`, debugDimColor)
	drawLine(
		`Timing: inputLag=${fmtNum(GameState.InputLag, 3)} dly=${fmtNum(lastDispatchDelay, 3)} tick=${fmtNum(GameState.TickInterval, 3)} safeLim=${debugSafeLim} pause=${fmtNum(
			safeRead(() => ExecuteOrder.CastPauseLeft(hero), -1),
			3
		)}`,
		debugDimColor
	)
	drawLine(
		`Beat: since=${debugSinceBeat} onBeat=${debugOnBeat} strums=${strumsOnBeat} status=${debugLastDecision}`,
		Color.Yellow
	)
	drawLine(
		`ModKV: self=[${debugSelfKvSummary}] | trk=[${debugTrackerSummary}]`,
		debugDimColor
	)
	drawLine(`Hit/Miss: hit=${debugLastHit} | miss=${debugLastMiss}`, debugDimColor)
	drawLine(
		`Ev: ptl=${debugLastParticle} | mod=${debugLastModEvent} | ord=${debugLastOrderTrace}`,
		debugDimColor
	)
	drawLine(
		`Hero: alive=${hero.IsAlive} ch=${hero.IsChanneling} ph=${hero.IsInAbilityPhase} st=${hero.IsStunned} sil=${hero.IsSilenced} hex=${hero.IsHexed} mp=${Math.floor(hero.Mana)} b=[${keyBuffs}]`,
		debugDimColor
	)

	for (let i = 0; i < RHAPSODY_SONGS.length; i++) {
		const sName = RHAPSODY_SONGS[i]
		const en = rhapsodySongsSelector.IsEnabled(sName)
		const s = hero.GetAbilityByName(sName)
		const shortName = sName.replace("largo_song_", "")
		const songLine =
			s !== undefined
				? `${shortName}: en=${en} hid=${s.IsHidden} act=${s.IsActivated} lvl=${s.Level} cast=${safeRead<unknown>(() => s.CanBeCasted(), "err")} cd=${fmtNum(
						safeRead(() => s.Cooldown, -1),
						2
					)} mp=${fmtNum(s.ManaCost, 1)}`
				: `${shortName}: en=${en} NOT_FOUND`
		drawLine(songLine, en ? Color.Green : debugDimColor)
	}

	drawLine(`LastOrder: ${debugLastOrder}`, Color.White)
}

EventsSDK.on("Draw", () => {
	if (!State.value || !GameState.CanDrawOverlays) {
		clearCanvasIfDrawn()
		return
	}

	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsValid || hero.Name !== "npc_dota_hero_largo") {
		clearCanvasIfDrawn()
		return
	}

	const wantUseHud = comboEnabled.value && showHudUseIndicator.value
	const wantDebugHud = debugBeatLog.value
	if (!wantUseHud && !wantDebugHud) {
		clearCanvasIfDrawn()
		return
	}

	hasDrawnCanvas = true

	if (wantUseHud) {
		const selectedUnit = InputManager.SelectedUnit
		const hud = GUIInfo.LowerHUD
		if (
			(selectedUnit === undefined || selectedUnit === hero) &&
			hud !== undefined &&
			hud.AbilitiesRects !== undefined
		) {
			populateActiveRhapsodySongs(hero)
			const rhapsodyOn = isRhapsodyActive(hero)

			let visibleIndex = 0
			for (const abil of hero.Spells) {
				if (!isAbilityVisibleOnHUD(abil)) {
					continue
				}
				if (visibleIndex >= hud.AbilitiesRects.length) {
					break
				}

				const rect = hud.AbilitiesRects[visibleIndex]
				const useLabel = getSongUseLabel(abil.Name)
				if (useLabel !== undefined) {
					drawUseBadgeOnRect(rect, useLabel)
				}
				if (abil.Name === "largo_amphibian_rhapsody" && !rhapsodyOn) {
					drawArmedSongsAboveRhapsody(rect)
				}
				visibleIndex++
			}
		}
	}

	if (wantDebugHud) {
		drawDebugPanel(hero)
	}
})
