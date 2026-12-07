---
name: octarine-assistant
description: "Use when giving the in-game AI chat a tool, the game's state, instructions or notes from a script (MenuSDK.Assistant)."
---

# The AI chat's tools

- `MenuSDK.Assistant.RegisterTool(spec, run)` gives the chat's model a tool of this package. Write the
  arguments as a JSON Schema object in `parameters`; the arguments `run` gets are typed from it (an
  `integer` with `required` arrives as `number`, an `enum` as its values), and the bridge refuses a call
  whose arguments do not fit before `run` sees it. `run` returns a JSON value (8192 bytes at most) or a
  promise of one within 5 s.
- `description` is how the model decides to call the tool: say what it gives and when it is the right
  one, in English, with `ru` / `zh` when the script has them (600 characters each).
- `kind: "act"` for a tool that changes something: the chat asks the user first when set to ask, and
  does not offer it in read-only mode. A `"read"` tool may set `cacheMs` (up to 600000) to answer the same
  arguments again without running.
- `MenuSDK.Assistant.SetContext(() => ({ … }))` sends a small object (1024 bytes) with every message: the
  state the model would otherwise ask for. It runs before each message and must return within 50 ms;
  return `undefined` when there is nothing to say. Never put other players' names in it.
- `SetPrompt(text, "append")` adds instructions of the package; `AddNote(id, text)` adds a note the chat
  finds when a message is about it.
- Register everything once when the script loads, under the package's own name: a change of the tools,
  prompt or notes is a new manifest the server checks before the model sees it. A local package's tools
  reach the chat only for developer accounts.

```ts
MenuSDK.Assistant.RegisterTool(
	{
		name: "wave_timer",
		description: "Seconds until the next wave of troopers spawns on a lane",
		parameters: {
			type: "object",
			properties: { lane: { type: "integer", minimum: 1, maximum: 4, description: "Lane, 1 to 4" } },
			required: ["lane"]
		},
		cacheMs: 1000
	},
	({ lane }) => ({ lane, seconds: NextWaveIn(lane) })
)
```
