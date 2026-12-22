# Temple of Light

A wordless, first-person space for [Day 21 of Advent of AI Slop](https://advent-of-slop.quesma.com/day/21/). Follow the strip of sunlight. You can pause in the passage for as long as you like.

Click once to capture the mouse, then look freely and walk with WASD. Hold Shift to run. Press Escape to release the mouse. The arrow keys move and turn, and Q and E tilt the view. On a touchscreen, drag on the left to walk and on the right to look. The first brass-edged slab releases the door latch. Once you enter the hall and the doors settle, the roof opens in stages. The narrow shaft stays in place until you cross the matching slab between the pools.

## Light and air

An opening 15 metres above the hall shifts until its centre is 9.3 metres east of a fixed floor mirror. Sunlight arrives at 31.8° from vertical and bounces onto the stone face about 11 metres above the floor. Step across the mirror and watch the shadow climb the stone.

The renderer combines WebGL rasterization, planar reflections and ray tracing for specific light paths. It samples 32 directions across the [Sun’s 0.53° disc](https://ntrs.nasa.gov/api/citations/20220013453/downloads/TFAWS-2022-Short%20Course-Environments_Vector_Shading_MERGED.pptx.pdf#page=21). Each direction has two depth projections for the visitor. The same ray passes through the opening, reaches the mirror and continues to the wall.

Air over the warm channels mixes with a cool return near the roof, producing [steam fog](https://www.weather.gov/source/zhu/ZHU_Training_Page/fog_stuff/forecasting_fog/RADIATION_ADVECTION_FOG.html). A 3D grid transports the mixing fraction between saturated air at 29 °C and air at 9 °C and 92% relative humidity. The model estimates condensation and latent heating. It prescribes the circulation and samples scattered light along the view ray. Indirect lighting, extinction, rippled reflections and the three coloured lamps’ shadows are approximations.

Water bends rays onto the bed. The changing area of a ray bundle determines the brightness of the caustic. [Thin film interference](https://www.aoml.noaa.gov/ftp/hrd/annane/prelim_notes/Rusher.pdf#page=59) affects surface reflections. In the east gallery, stressed transparent discs sit between [crossed polarizers](https://sciencedemonstrations.fas.harvard.edu/presentations/photoelasticity). Walk around the end of the outer sheet. The colours disappear when the light reaches you through only one polarizer. Both effects use three representative wavelengths.

## Sources

[Three.js](https://threejs.org/) provides the WebGL renderer and geometry tools. All architecture, materials, dust, the visitor and [Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API) sounds are generated in the browser. The preview is a screenshot of the hall.

## How it was made

GPT-6 in Codex wrote the TypeScript and GLSL and reviewed the scene from multiple viewpoints in Chrome. The opening was refined by reviewing trailer frames and opening gameplay from [The Witness](https://store.steampowered.com/app/210970/), [The Talos Principle](https://store.steampowered.com/app/257510/), [The Vanishing of Ethan Carter](https://store.steampowered.com/app/258520/) and [Amnesia Rebirth](https://store.steampowered.com/app/999220/), along with [Astra Games](https://astra-games.ycombinator.com/) gallery previews. Six AI reviewers assessed the earlier opening. Six more answered 163 questions about successive screenshots, one at a time, without the design brief. These are simulated first impressions. Two further AI observers reviewed the entrance timing and floor cues in successive stills. The walkthrough recordings and audio measurements were made separately in Chrome. Exact token usage was unavailable.

Run `pnpm install` and `pnpm dev` for local development. Run `pnpm test` with the Node version in `.nvmrc` to check geometry, solar sampling, walking routes, motion at different frame rates, activation timing and mist. Run `pnpm build` to typecheck and build the static site in `dist/`.
