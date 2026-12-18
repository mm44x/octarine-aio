import { Page, State } from "../menu"
import { drawTextPanel } from "../utils/canvas-helpers"

const SURFACE = "mm44x-aio:auto-ban"
const HERO_PICK_MAX_GAME_STATE = 4

const tree = Page.AddNode("Auto Ban Heroes")
const enabled = tree.AddToggle("Enabled", true, "Master ON/OFF toggle for Auto Ban")
const debugToggle = tree.AddToggle(
	"Debug Overlay",
	true,
	"Display drafting state and selected bans on screen",
	10
)

const strengthNode = tree.AddNode("Strength Heroes")
const agilityNode = tree.AddNode("Agility Heroes")
const intellectNode = tree.AddNode("Intelligence Heroes")
const universalNode = tree.AddNode("Universal Heroes")

const canvas = new MenuSDK.Canvas(SURFACE, MenuSDK.EPanelLayer.Screen)

let strengthSelector: Nullable<MenuSDK.ImageSelector>
let agilitySelector: Nullable<MenuSDK.ImageSelector>
let intellectSelector: Nullable<MenuSDK.ImageSelector>
let universalSelector: Nullable<MenuSDK.ImageSelector>
let populated = false

function getSelectedHeroIds(): number[] {
	const bannedHeroIds: number[] = []
	const selectors = [
		strengthSelector,
		agilitySelector,
		intellectSelector,
		universalSelector
	]

	for (let i = 0; i < selectors.length; i++) {
		const selector = selectors[i]
		if (selector === undefined) {
			continue
		}
		for (let j = 0; j < selector.values.length; j++) {
			const heroName = selector.values[j]
			if (!selector.IsEnabled(heroName)) {
				continue
			}
			const id = UnitData.GetHeroID(heroName)
			if (id > 0 && !bannedHeroIds.includes(id)) {
				bannedHeroIds.push(id)
			}
		}
	}
	return bannedHeroIds
}

// Note: ToggleBanHeroes (legacy Octarine GC ban API) was removed in Dota2SDK;
// hero selections and drafting status remain tracked for UI and overlay visibility.
function syncNativeBans(): void {
	if (!State.value || !enabled.value) {
		return
	}
	getSelectedHeroIds()
}

function populateAndRefresh(): void {
	if (populated) {
		syncNativeBans()
		return
	}
	if (UnitData.globalStorage.size === 0) {
		return
	}

	const strengthHeroes: string[] = []
	const agilityHeroes: string[] = []
	const intellectHeroes: string[] = []
	const universalHeroes: string[] = []

	for (const [name, data] of UnitData.globalStorage) {
		if (!name.startsWith("npc_dota_hero_") || data.HeroID <= 0 || !data.HeroEnabled) {
			continue
		}
		switch (data.AttributePrimary) {
			case Attributes.DOTA_ATTRIBUTE_STRENGTH:
				strengthHeroes.push(name)
				break
			case Attributes.DOTA_ATTRIBUTE_AGILITY:
				agilityHeroes.push(name)
				break
			case Attributes.DOTA_ATTRIBUTE_INTELLECT:
				intellectHeroes.push(name)
				break
			case Attributes.DOTA_ATTRIBUTE_ALL:
				universalHeroes.push(name)
				break
		}
	}

	const sortAlphabetically = (a: string, b: string) => a.localeCompare(b)
	strengthHeroes.sort(sortAlphabetically)
	agilityHeroes.sort(sortAlphabetically)
	intellectHeroes.sort(sortAlphabetically)
	universalHeroes.sort(sortAlphabetically)

	if (strengthHeroes.length > 0) {
		strengthSelector = strengthNode.AddImageSelector(
			"Strength Heroes",
			strengthHeroes
		)
		strengthSelector.OnValue(() => syncNativeBans())
	}
	if (agilityHeroes.length > 0) {
		agilitySelector = agilityNode.AddImageSelector("Agility Heroes", agilityHeroes)
		agilitySelector.OnValue(() => syncNativeBans())
	}
	if (intellectHeroes.length > 0) {
		intellectSelector = intellectNode.AddImageSelector(
			"Intelligence Heroes",
			intellectHeroes
		)
		intellectSelector.OnValue(() => syncNativeBans())
	}
	if (universalHeroes.length > 0) {
		universalSelector = universalNode.AddImageSelector(
			"Universal Heroes",
			universalHeroes
		)
		universalSelector.OnValue(() => syncNativeBans())
	}

	populated = true
	syncNativeBans()
}

enabled.OnValue(() => syncNativeBans())
State.OnValue(toggle => {
	if (!toggle.value) {
		canvas.Clear()
	} else {
		syncNativeBans()
	}
})

EventsSDK.on("UnitAbilityDataUpdated", populateAndRefresh)
EventsSDK.on("ServerInfo", populateAndRefresh)
EventsSDK.on("GameStateChanged", syncNativeBans)
EventsSDK.on("GameStarted", syncNativeBans)
EventsSDK.on("GameEnded", () => {
	canvas.Clear()
	syncNativeBans()
})

EventsSDK.on("Draw2D", () => {
	if (!State.value || !debugToggle.value || !GameState.CanDrawOverlays) {
		return
	}
	const rules = GameRules
	if (rules === undefined || rules.GameState > HERO_PICK_MAX_GAME_STATE) {
		return
	}

	const selectedIds = getSelectedHeroIds()
	const selectedNames = selectedIds
		.map(
			id => UnitData.GetHeroNameByID(id).replace("npc_dota_hero_", "") || String(id)
		)
		.join(", ")

	const bannedInGame = rules.BannedHeroesIDs.map(
		id => UnitData.GetHeroNameByID(id).replace("npc_dota_hero_", "") || String(id)
	).join(", ")

	drawTextPanel(
		canvas,
		50,
		200,
		[
			{
				text: `[Auto Ban] Enabled=${enabled.value} (ToggleBanHeroes API removed in Dota2SDK)`,
				color: Color.Yellow
			},
			{
				text: `  Selected (${selectedIds.length}): [${selectedNames || "NONE"}]`
			},
			{
				text: `  Game State: ${rules.GameState} | Mode: ${rules.GameMode}`
			},
			{
				text: `  Server Banned: [${bannedInGame || "None"}]`
			}
		],
		{
			bgColor: new Color(15, 18, 24, 255),
			borderColor: new Color(255, 60, 60, 255),
			borderWidth: 1.5,
			padX: 12,
			padY: 10,
			defaultSize: 14,
			lineGap: 4
		}
	)
})

populateAndRefresh()
