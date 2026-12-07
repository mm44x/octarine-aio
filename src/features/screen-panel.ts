import { Page, State } from "../menu"

const SURFACE = "mm44x-aio:panel"
// prettier-ignore
const TITLE = "mm44x AIO"

const shown = Page.AddToggle(
	"Screen panel",
	true,
	"Shows the match time and your hero's health in the top left corner"
)
const canvas = new MenuSDK.Canvas(SURFACE, MenuSDK.EPanelLayer.Screen)
const origin = new Vector2()
const size = new Vector2()
const cursor = new Vector2()
let status = ""

EventsSDK.on("PostDataUpdate", () => {
	if (!State.value || !shown.value) {
		return
	}
	const hero = LocalPlayer?.Hero
	const health = hero === undefined ? "-" : `${Math.round(hero.HPPercent)}%`
	status = `${Math.formatTime(GameState.RawGameTime)}  HP ${health}`
})

// Draw2D runs about 30 times a second, and what it draws stays on screen until the next pass: a panel
// that changes only with the game state costs that, not a frame's work. Not drawing in a pass takes it down.
EventsSDK.on("Draw2D", () => {
	if (!State.value || !shown.value || !GameState.CanDrawOverlays) {
		return
	}
	const colors = MenuSDK.HudColors
	const padding = GUIInfo.ScaleHeight(10)
	const font = GUIInfo.ScaleHeight(16)
	const line = GUIInfo.ScaleHeight(22)
	origin.SetVector(GUIInfo.ScaleWidth(16), GUIInfo.ScaleHeight(180))
	size.SetVector(GUIInfo.ScaleWidth(220), padding * 2 + line * 2)
	canvas.Rect(origin, size, { color: colors.glass, radius: padding })
	cursor.SetVector(origin.x + padding, origin.y + padding)
	canvas.Text(TITLE, cursor, { color: colors.accent, size: font, weight: 700 })
	cursor.SetVector(cursor.x, cursor.y + line)
	canvas.Text(status, cursor, { color: colors.title, size: font })
})
