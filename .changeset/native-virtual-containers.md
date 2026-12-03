---
"@bedrock-core/ui": minor
"@bedrock-core/ui-runtime": minor
"@bedrock-core/navigation": minor
"@bedrock-core/ui-compiler": minor
---

Support compiled `<Container virtual>` screens through `render()` and navigation using the beta virtual-container API. Allocate up to 54 native slots, keep each screen on its native item collection, and return remaining author items when the container closes.

Wait for native container closure before opening another container or form, preserve navigation history when an open fails, and cancel superseded render requests. Accept the beta `@minecraft/server` versions that expose virtual containers.
