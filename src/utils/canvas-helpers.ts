const scratchScreenA = new Vector2()
const scratchScreenB = new Vector2()
const scratchPos = new Vector2()
const scratchSize = new Vector2()
const scratchCursor = new Vector2()

/** One styled text row rendered inside {@link drawTextPanel}. */
export interface PanelTextLine {
	text: string
	color?: Color
	size?: number
	weight?: number
	lineHeight?: number
}

/** Layout and visual styling for {@link drawTextPanel}. */
export interface TextPanelOptions {
	bgColor?: Color
	borderColor?: Color
	borderWidth?: number
	radius?: number
	padX?: number
	padY?: number
	defaultSize?: number
	defaultWeight?: number
	lineGap?: number
	minWidth?: number
	anchorTopLeft?: boolean
}

/** Persistent position and drag state for {@link drawDraggableTextPanel}. */
export interface DraggablePanelState {
	pos: Vector2
	dragging: boolean
	offsetX?: number
	offsetY?: number
}

/** Draws an anti-aliased outlined circle centered at `centerPos`. */
export function drawOutlinedCircle(
	canvas: MenuSDK.Canvas,
	centerPos: Vector2,
	diameter: number,
	color: Color,
	width = 2
): void {
	canvas.Arc(centerPos, diameter * 0.5, width, 0, 360, color)
}

/**
 * Projects `worldPos` and draws a centered outlined circle pinned to the world point.
 */
export function drawWorldCircle(
	canvas: MenuSDK.Canvas,
	worldPos: Vector3,
	diameter: number,
	color: Color,
	width = 2
): void {
	if (RendererSDK.WorldToScreen(worldPos, true, scratchScreenA) === undefined) {
		return
	}
	canvas.Pin(worldPos.x, worldPos.y, worldPos.z)
	canvas.Arc(scratchScreenA, diameter * 0.5, width, 0, 360, color)
	canvas.Anchor()
}

/**
 * Projects `startWorld` and `endWorld` and draws a screen-space line between them.
 */
export function drawWorldLine(
	canvas: MenuSDK.Canvas,
	startWorld: Vector3,
	endWorld: Vector3,
	color: Color,
	width = 2
): void {
	if (RendererSDK.WorldToScreen(startWorld, true, scratchScreenA) === undefined) {
		return
	}
	if (RendererSDK.WorldToScreen(endWorld, true, scratchScreenB) === undefined) {
		return
	}
	canvas.Line(scratchScreenA, scratchScreenB, color, width)
}

/**
 * Measures and renders a background panel with optional border and stacked text lines.
 * Reuses internal `Vector2` instances to avoid per-frame allocations.
 */
export function drawTextPanel(
	canvas: MenuSDK.Canvas,
	x: number,
	y: number,
	lines: readonly PanelTextLine[],
	options?: TextPanelOptions
): void {
	if (lines.length === 0) {
		return
	}
	const padX = options?.padX ?? 10
	const padY = options?.padY ?? 8
	const defaultSize = options?.defaultSize ?? 14
	const defaultWeight = options?.defaultWeight ?? 400
	const lineGap = options?.lineGap ?? 4
	const bgColor = options?.bgColor ?? new Color(0, 0, 0, 220)
	const anchorTopLeft = options?.anchorTopLeft ?? false

	let maxWidth = options?.minWidth ?? 0
	let totalHeight = 0

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]
		const fontSize = line.size ?? defaultSize
		const fontWeight = line.weight ?? defaultWeight
		const rowHeight = line.lineHeight ?? fontSize + lineGap
		totalHeight += rowHeight
		if (line.text.length > 0) {
			const measured = MenuSDK.TextSize(line.text, {
				size: fontSize,
				weight: fontWeight
			})
			if (measured.x > maxWidth) {
				maxWidth = measured.x
			}
		}
	}

	const panelX = anchorTopLeft ? x : x - padX
	const panelY = anchorTopLeft ? y : y - padY
	const rectW = maxWidth + padX * 2
	const rectH = totalHeight + padY * 2

	scratchPos.SetVector(panelX, panelY)
	scratchSize.SetVector(rectW, rectH)
	canvas.Rect(scratchPos, scratchSize, {
		color: bgColor,
		borderColor: options?.borderColor,
		borderWidth: options?.borderWidth,
		radius: options?.radius
	})

	let curY = panelY + padY
	const textX = panelX + padX
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]
		const fontSize = line.size ?? defaultSize
		const fontWeight = line.weight ?? defaultWeight
		const rowHeight = line.lineHeight ?? fontSize + lineGap
		if (line.text.length > 0) {
			scratchCursor.SetVector(textX, curY)
			canvas.Text(line.text, scratchCursor, {
				color: line.color ?? Color.White,
				size: fontSize,
				weight: fontWeight
			})
		}
		curY += rowHeight
	}
}

/**
 * Renders a draggable text panel that persists position across frames.
 */
export function drawDraggableTextPanel(
	canvas: MenuSDK.Canvas,
	dragState: DraggablePanelState,
	lines: readonly PanelTextLine[],
	options?: TextPanelOptions
): void {
	if (lines.length === 0) {
		dragState.dragging = false
		return
	}
	const padX = options?.padX ?? 6
	const padY = options?.padY ?? 4
	const defaultSize = options?.defaultSize ?? 13
	const defaultWeight = options?.defaultWeight ?? 400
	const lineGap = options?.lineGap ?? 4

	let maxWidth = options?.minWidth ?? 0
	let totalHeight = 0
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]
		const fontSize = line.size ?? defaultSize
		const fontWeight = line.weight ?? defaultWeight
		const rowHeight = line.lineHeight ?? fontSize + lineGap
		totalHeight += rowHeight
		if (line.text.length > 0) {
			const measured = MenuSDK.TextSize(line.text, {
				size: fontSize,
				weight: fontWeight
			})
			if (measured.x > maxWidth) {
				maxWidth = measured.x
			}
		}
	}

	const rectW = maxWidth + padX * 2
	const rectH = totalHeight + padY * 2
	const mousePos = InputManager.CursorOnScreen
	const mouseDown = InputManager.IsMouseKeyDown(VMouseKeys.MK_LBUTTON)

	if (mouseDown) {
		if (!dragState.dragging) {
			const inside =
				mousePos.x >= dragState.pos.x &&
				mousePos.x <= dragState.pos.x + rectW &&
				mousePos.y >= dragState.pos.y &&
				mousePos.y <= dragState.pos.y + rectH
			if (inside) {
				dragState.dragging = true
				dragState.offsetX = mousePos.x - dragState.pos.x
				dragState.offsetY = mousePos.y - dragState.pos.y
			}
		}
		if (dragState.dragging) {
			dragState.pos.SetVector(
				mousePos.x - (dragState.offsetX ?? rectW * 0.5),
				mousePos.y - (dragState.offsetY ?? 12)
			)
		}
	} else {
		dragState.dragging = false
	}

	drawTextPanel(canvas, dragState.pos.x, dragState.pos.y, lines, {
		...options,
		padX,
		padY,
		defaultSize,
		defaultWeight,
		lineGap,
		anchorTopLeft: true
	})
}
