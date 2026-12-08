// What this device gets. Phones and tablets (touch is the main input: no hover, a coarse pointer) do not get the
// 3D island: its WebGL view next to the 2D world is too heavy for their GPUs (the 2D world lost its graphics).
// There the portal opens the Enchanting Guide instead. Laptops with a touch screen still get the island.
export const ISLAND_ENABLED = !window.matchMedia('(hover: none) and (pointer: coarse)').matches;
