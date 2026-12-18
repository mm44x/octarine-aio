// What you typed in the launcher. The name and the description stay on one line however long they are:
// prettier-ignore keeps the formatter from moving them.
const TAB = "Utility"
// prettier-ignore
const TITLE = "mm44x AIO"
// prettier-ignore
const TOOLTIP = ""

/** The script's page in the menu. Each feature adds its own rows to it. */
export const Page = Menu.AddEntry(TAB).AddNode(TITLE, Menu.Icons.Puzzle, TOOLTIP)
Page.SortNodes = false

/** The master switch on the page's header. Every feature returns early while it is off. */
export const State = Page.AddToggle("State", true)
Page.HeaderControl = State
Page.Gate = State

/** Parent node for all migrated hero combo scripts. */
export const ComboNode = Page.AddNode("Combo Heroes", Menu.Icons.IconJuggernaut)
ComboNode.SortNodes = false

/** Toggle to show all hero combo pages or filter down to only the currently played hero. */
export const ShowAllComboHeroes = ComboNode.AddToggle(
	"Show All Heroes",
	false,
	"Show all hero combo menus even while playing another hero or outside a match (when off, shows only your active hero)",
	-1
)

interface RegisteredComboHero {
	heroName: string
	node: MenuSDK.Node
}

const registeredComboHeroes: RegisteredComboHero[] = []
let lastVisibleHeroFilterKey = ""

function getActiveComboHeroName(): string {
	const hero = LocalPlayer?.Hero
	if (hero !== undefined && hero.IsValid) {
		return hero.Name
	}
	const playerId = LocalPlayer?.PlayerID ?? -1
	if (playerId >= 0) {
		const selectedHeroId =
			PlayerResource?.PlayerTeamData[playerId]?.SelectedHeroID ?? 0
		if (selectedHeroId > 0) {
			return UnitData.GetHeroNameByID(selectedHeroId)
		}
	}
	return ""
}

/** Updates visibility of all registered hero combo nodes based on `ShowAllComboHeroes` and active hero. */
export function updateComboHeroVisibility(force = false): void {
	const showAll = ShowAllComboHeroes.value
	const activeHeroName = showAll ? "" : getActiveComboHeroName()
	const filterKey = `${showAll ? "1" : "0"}:${activeHeroName}`
	if (!force && filterKey === lastVisibleHeroFilterKey) {
		return
	}
	lastVisibleHeroFilterKey = filterKey

	for (let i = 0; i < registeredComboHeroes.length; i++) {
		const entry = registeredComboHeroes[i]
		entry.node.IsHidden = !showAll && entry.heroName !== activeHeroName
	}
}

/** Creates and registers a hero combo node under `ComboNode` with automatic active-hero visibility filtering. */
export function addHeroComboNode(
	displayName: string,
	heroName: string,
	priority = 0
): MenuSDK.Node {
	const node = ComboNode.AddNode(
		displayName,
		ImageData.GetHeroTexture(heroName, true),
		"",
		undefined,
		priority
	)
	registeredComboHeroes.push({ heroName, node })
	lastVisibleHeroFilterKey = ""
	updateComboHeroVisibility(true)
	return node
}

ShowAllComboHeroes.OnValue(() => updateComboHeroVisibility(true))
EventsSDK.on("GameStarted", () => updateComboHeroVisibility(true))
EventsSDK.on("GameEnded", () => updateComboHeroVisibility(true))
EventsSDK.on("PlayerResourceUpdated", () => updateComboHeroVisibility())
EventsSDK.on("PostDataUpdate", () => updateComboHeroVisibility())
