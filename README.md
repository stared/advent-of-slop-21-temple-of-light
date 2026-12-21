# Temple of Light

A wordless, first-person space for [Day 21 of Advent of AI Slop](https://advent-of-slop.quesma.com/day/21/). Follow the strip of sunlight. You can pause in the passage for as long as you like.

Click once to capture the mouse, then look freely and walk with WASD. Press Escape to release the mouse. The arrow keys move and turn, and Q and E tilt the view. On a touchscreen, drag on the left to walk and on the right to look. Sound starts on interaction.

## Light

A slit in the passage roof and an adjustable aperture in the hall admit the same parallel sunlight. The main aperture opens 15 metres above the floor, then widens and shifts west until its centre is 9.3 metres east of the fixed mirror. Sunlight arrives at about 31.8° from vertical. The floor mirror reverses the vertical component of the ray, placing the returning spot 9.3 metres west of centre on the ceiling.

The renderer samples the illuminated air along each sightline. Six shadow maps track the visitor in the entrance beam, the direct and reflected paths in the hall, and the three coloured lamps in the side bay. Reflected cameras handle the wall, floor and their shared second reflection. Haze, surface finishes, indirect light and glare are real-time approximations.

## Sources

[Three.js](https://threejs.org/) provides the WebGL renderer and geometry tools. All architecture, materials, dust, the visitor and [Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API) sounds are generated in the browser. The preview is a screenshot of the approach.

## How it was made

GPT-6 in Codex wrote the TypeScript and GLSL and reviewed the scene from multiple viewpoints in Chrome. The opening was refined by reviewing trailer frames and opening gameplay from [The Witness](https://store.steampowered.com/app/210970/), [The Talos Principle](https://store.steampowered.com/app/257510/), [The Vanishing of Ethan Carter](https://store.steampowered.com/app/258520/) and [Amnesia Rebirth](https://store.steampowered.com/app/999220/), along with [Astra Games](https://astra-games.ycombinator.com/) gallery previews. Six AI reviewers in three pairs assessed successive screenshots, one at a time, without the design brief. These were simulated reactions. Exact token usage was unavailable.

Run `pnpm install` and `pnpm dev` for local development. Run `pnpm build` to typecheck and build the static site in `dist/`.
