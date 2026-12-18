let orderIssuedThisFrame = false

// Reset the flag at the start of every PostDataUpdate tick.
// Imported before feature modules in src/index.ts so this handler runs first.
EventsSDK.on("PostDataUpdate", () => {
	orderIssuedThisFrame = false
})
EventsSDK.on("GameEnded", () => {
	orderIssuedThisFrame = false
})
EventsSDK.on("GameStarted", () => {
	orderIssuedThisFrame = false
})

/** Peek at whether any script has already issued an order this frame. */
export function hasOrderBeenIssued(): boolean {
	return orderIssuedThisFrame
}

/** Claim the order slot for this frame so subsequent scripts skip. */
export function claimOrder(): void {
	orderIssuedThisFrame = true
}

const PL_ILLUSION_MODIFIERS = new Set([
	"modifier_phantom_lancer_juxtapose_illusion",
	"modifier_phantom_lancer_juxtapose_illusion_uncontrollable",
	"modifier_phantom_lancer_doppelwalk_illusion",
	"modifier_illusion"
])

/**
 * Determines if a hero entity is a real hero, filtering out illusions
 * (including Phantom Lancer Juxtapose/Doppelwalk illusions).
 */
export function isRealHero(hero: Nullable<Hero>): hero is Hero {
	if (hero === undefined || !hero.IsValid || !hero.IsAlive) {
		return false
	}
	if (!hero.IsRealHero || hero.IsIllusion) {
		return false
	}
	if (hero.Name === "npc_dota_hero_phantom_lancer") {
		return !hero.Buffs.some(
			buff => buff.IsValid && PL_ILLUSION_MODIFIERS.has(buff.Name)
		)
	}
	return true
}
