# Temple of Light

A wordless, first-person walk for [Day 21 of Advent of AI Slop](https://advent-of-slop.quesma.com/day/21/). Follow the strip of sunlight. There are no puzzles or time limits.

Click once to capture the mouse. Look freely, walk with WASD, hold Shift to run and press Escape to release the mouse. The arrow keys move and turn. Q and E tilt the view. On a touchscreen, use the left side to walk and the right to look.

The brass edges mark floor panels that wake the machinery. Past the floor mirror, go around either side of the water curtain. A side passage off the water arches leads to a curved mirror. The central aisle continues to a circular instrument. A passage to its right leads back to the original hall.

## Light and air

An opening 15 metres above the hall shifts until its centre is 9.3 metres east of a fixed floor mirror. Sunlight arrives at 31.8° from vertical and bounces onto stone about 11 metres up. The renderer samples 32 directions across the [Sun’s 0.53° disc](https://ntrs.nasa.gov/api/citations/20220013453/downloads/TFAWS-2022-Short%20Course-Environments_Vector_Shading_MERGED.pptx.pdf#page=21). Step across the mirror and watch your shadow climb the stone.

Warm, saturated air over the pools mixes with cool air from above, producing [steam fog](https://www.weather.gov/source/zhu/ZHU_Training_Page/fog_stuff/forecasting_fog/RADIATION_ADVECTION_FOG.html). A 3D grid transports the mixing fraction and estimates condensation and latent heating. Water bends bundles of rays onto the bed. Their changing area determines caustic brightness. [Thin films](https://www.aoml.noaa.gov/ftp/hrd/annane/prelim_notes/Rusher.pdf#page=59) and [stressed polymer between crossed polarizers](https://sciencedemonstrations.fas.harvard.edu/presentations/photoelasticity) use three representative wavelengths.

## Beyond the north door

- One laser path supplies the swept beam, the drawing on a [screen of falling water](https://www.laserworld.com/en/laser-show-examples/laser-projection-on-fogscreen.html) and the image transmitted to the wall. The scan texture also measures how much light the water intercepts.
- Nine [water jets](https://www.oase.com/en-US/fountain-technology/jumpingjet-rainbow-flash-iii-dmx02-int) guide light by [total internal reflection](https://lecdem.physics.umd.edu/l/l5/970-l5-11.html). Their speed and radius vary along the parabola. The renderer traces a ray in the plane of each jet and tests the critical angle at each reflection.
- An [ellipsoidal mirror](https://www.montana.edu/jshaw/documents/17a%20EELE582_S15_TelescopeDesign.pdf#page=10) brings light from a rotating lamp housing to a ceramic globe. The path between the two geometric foci is 25 metres at every angle. A bundle of rays checks how much light your body blocks.
- The circular display counts [photon pairs](https://www.nature.com/articles/ncomms1988). A model of [type II down-conversion](https://materias.df.uba.ar/onla2020c2/files/2020/09/2018_Couteau_ContPhys_Spontaneous-parametric-down-conversion.pdf#page=8) in a 1.4 mm [BBO crystal](https://www.opt-ron.com/wp-content/uploads/bbo.pdf#page=2) samples phase matching for a 405 nm pump and narrow filtering around 810 nm. The cones are infrared. A simulated relay enlarges their angles and a coincidence counter lights two pixels only when both photons arrive.
- A [transmission grating](https://www.newport.com/medias/sys_master/npresources/h30/h1b/9954522529822/MKS%20Diffraction%20Grating%20Handbook/MKS-Diffraction-Grating-Handbook.pdf#page=23) with a 490 nm period splits sunlight at the last roof. The surface colour integrates the visible interval of wavelengths using [fits to the CIE colour matching functions](https://jcgt.org/published/0002/02/01/).

The renderer combines WebGL rasterization, planar reflections and ray tracing for specific light paths. The water follows ideal ballistic trajectories with procedural breakup. Circulation, beam brightness, indirect light, mirror surroundings, detector response and display colours are approximations.

## Sources

[Three.js](https://threejs.org/) provides the renderer and geometry tools. All architecture, materials and animation are generated in the browser. [Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API) synthesizes the mechanical contacts and [bubbles at water impacts](https://science.nasa.gov/earth/earth-observatory/listening-to-raindrops/). The preview is a screenshot of the spectral hall.

## How it was made

GPT-6 in Codex wrote the TypeScript and GLSL. The opening drew on reviews of [The Witness](https://store.steampowered.com/app/210970/), [The Talos Principle](https://store.steampowered.com/app/257510/), [The Vanishing of Ethan Carter](https://store.steampowered.com/app/258520/), [Amnesia Rebirth](https://store.steampowered.com/app/999220/) and [Astra Games](https://astra-games.ycombinator.com/) gallery previews. Fourteen AI reviewers assessed earlier versions. Seven more saw the new rooms one screenshot at a time without the design brief. These were simulated first impressions. Automated walkthroughs in Chrome checked movement, sound and pacing. WebKit rendered the same rooms for comparison. Exact token usage was unavailable.

Run `pnpm install` and `pnpm dev` for local development. Use the Node version in `.nvmrc` for `pnpm test`. The tests cover walking, timing, air, optical geometry and obstructions in the rendered meshes. Run `pnpm build` to typecheck and build the static site in `dist/`.
