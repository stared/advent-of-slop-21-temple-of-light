# Temple of Light

A wordless, first-person walk for [Day 21 of Advent of AI Slop](https://advent-of-slop.quesma.com/day/21/). Follow the strip of sunlight. There are no puzzles or time limits.

[Enter the temple](https://p.migdal.pl/advent-of-slop-21-temple-of-light/). Click once to look around with the mouse. Walk with WASD, hold Shift to run and press Escape to release the mouse. The arrow keys move and turn. Q and E tilt the view. On a touchscreen, use the left side to walk and the right to look.

<details>
<summary>A few places worth a second look</summary>

Cross the first threshold and take your time. You can watch the whole opening from there. Look down at the floor mirror and move a little to one side. On the outer bank of the left pool, a short tread is linked to a bronze paddle. Step on it, then off again, and watch the pool bed and the stone across the light.

Brass edges mark the other floor panels that wake the machinery. Walk between the sheets of glass in the east aisle. On the other side of the hall, step between the three lamps and move closer to the wall.

Beyond the floor mirror, go around either side of the falling water. A side passage beside the water arches leads to the curved mirror. From the centre aisle, look for a fleck of blue. Two mirrors carry it around the corners of a low passage.

In the tall hall, follow the white beam as well as the spectrum. The side shutter leads back to the falling water. Cross to the middle of the far bank for a view of the rainbow. You can restart the laser from the original panel under the projector.

Continue along the centre of the tall hall to the round court. Step just inside and watch a full cycle from the rim. When only two spots remain, look at the brass centre mark. Walk down into the light, then turn back towards the two openings. The other passage leads home.

Return to the first hall and give the stone time to turn. Look down at the little images around the mirror, then back up. You passed those same shapes on the way in.

</details>

## Light and air

- The sky holds one instant of a partial eclipse. The renderer samples 32 directions across the visible portion of the [0.53° solar disc](https://ntrs.nasa.gov/api/citations/20220013453/downloads/TFAWS-2022-Short%20Course-Environments_Vector_Shading_MERGED.pptx.pdf#page=21), with limb darkening. The entrance, the main aperture and the last roof share that sky. The returning mechanism combines [pinhole images](https://science.nasa.gov/eclipses/safety/) and an ideal [11.2× Galilean telescope](https://wp.optics.arizona.edu/jgreivenkamp/wp-content/uploads/sites/11/2019/08/502-03-Imaging-with-a-Thin-Lens.pdf#page=27).
- A pair of lead screws draws a shutter across a 5.54 m bore at 0.46 m/s. It starts and stops outside the opening. The edge uncovers the floor mirror 3.4 seconds after the first stone. A separate twelve-blade diaphragm stops the beam down on the return visit. The slide, gates and rotating carriage accelerate and brake at the ends of their travel, with a steady drive in between.
- Warm air from the pools mixes with cool air from above, producing [steam fog](https://www.weather.gov/source/zhu/ZHU_Training_Page/fog_stuff/forecasting_fog/RADIATION_ADVECTION_FOG.html). Two grids transport moisture and estimate condensation and latent heating. A [heated mirror bed](https://www.mira3.org/docs2/OOS/Telescope/overview.html) helps keep the glass clear. The renderer integrates the mist along the incoming and reflected rays.
- The entrance pools start at rest. The paddle displaces 2.8 litres on a full stroke. A linear [gravity–capillary wave model](https://ocw.mit.edu/courses/18-357-interfacial-phenomena-fall-2010/229785489c81648500f89044a97c0e51_MIT18_357F10_Lecture19.pdf#page=2) supplies the height and slope for both the camera and the light. For moving water, eight bundles of four solar samples split by Fresnel reflectance and project onto the pool bed and a planar approximation of the west wall.
- The analyzer has a 100 nm [thin film](https://www.aoml.noaa.gov/ftp/hrd/annane/prelim_notes/Rusher.pdf#page=59) on its cover glass. The coating and the [loaded polymer between crossed polarizers](https://sciencedemonstrations.fas.harvard.edu/presentations/photoelasticity) share an interference integral over 380–740 nm. Each of the three lamps casts shadows from 32 positions across a square emitter.
- Entering the north passage starts the water. The projector waits for both the tread and the first full flow at the pool. The same ballistic parcels that appear on screen drive shallow-water waves and a low layer of spray. The left channel stays still. At the receiving bells, reflected and refracted rays project light onto the east wall and the outer trough bed.
- One laser path supplies the drawing on the [falling water](https://www.laserworld.com/en/laser-show-examples/laser-projection-on-fogscreen.html) and the light transmitted to the wall. Nine [water jets](https://www.oase.com/en-US/fountain-technology/jumpingjet-rainbow-flash-iii-dmx02-int) carry light by [total internal reflection](https://lecdem.physics.umd.edu/l/l5/970-l5-11.html). An [ellipsoidal mirror](https://www.montana.edu/jshaw/documents/17a%20EELE582_S15_TelescopeDesign.pdf#page=10) reunites diverging rays after a 25 m journey between its foci.
- A transmission grating with a [490 nm period](https://www.newport.com/medias/sys_master/npresources/h30/h1b/9954522529822/MKS%20Diffraction%20Grating%20Handbook/MKS-Diffraction-Grating-Handbook.pdf#page=23) disperses sunlight using [fits to the CIE colour matching functions](https://jcgt.org/published/0002/02/01/). Sixteen strips of reflected colour follow the dispersed band across the floor and wall. A tilted mirror sends part of the white order back to the falling water. Both sides of the shutter sample the same solar crescent and moving sheet. The [primary rainbow](https://bingweb.binghamton.edu/~suzuki/GeneralPhysNote_PDF/TOP02.pdf) depends on where you stand and on [water dispersion at 20 °C](https://refractiveindex.info/?shelf=main&book=H2O&page=Daimon-20.0C).
- In the round court a 405 nm pump drives type I down-conversion in a model of 1 mm BBO. The [ordinary](https://refractiveindex.info/?shelf=main&book=BaB2O4&page=Tamosauskas-o) and [extraordinary](https://refractiveindex.info/?shelf=main&book=BaB2O4&page=Tamosauskas-e) indices set the crystal angle for collinear emission at 810 nm. The visible band collected here is 475–684 nm. At 550 nm the partner is near 1536 nm. Their emission angles differ.
- An overhead RGB projector replays simulated detections. Both cameras map wavelength and angle to the same transverse momentum scale. The long exposure integrates the visible light. [Single shots](https://arxiv.org/abs/quant-ph/0502047) use a thermal occupation model. In sparse shots, a white mark represents the infrared partner. The final eight shots select one pair each to show [spatial correlations](https://www.nature.com/articles/s41598-018-26144-7). Your shadow blocks the projection locally. The air model advects mist inward from the rim and up through the light.

The renderer combines WebGL rasterization, [clipped planar reflections](https://terathon.com/blog/oblique-clipping.html) and ray tracing for specific light paths. Diffuse returns use finite patches and strips. Moving reflections reproject a planar view against approximate room boundaries. The water simulation uses linear waves, prescribed drainage and approximate spray transport. Multiple reflections, detector response and display colours are also approximations. Brightness is relative.

## Sources

[Three.js](https://threejs.org/) provides the renderer and geometry tools. All architecture, materials and animation are generated in the browser. [Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API) synthesizes mechanical contacts and [bubbles at water impacts](https://science.nasa.gov/earth/earth-observatory/listening-to-raindrops/). The preview is an in-game screenshot from the first hall.

## How it was made

GPT-6 in Codex wrote the TypeScript and GLSL. References for the pacing of the opening included [The Witness](https://store.steampowered.com/app/210970/), [The Talos Principle](https://store.steampowered.com/app/257510/), [The Vanishing of Ethan Carter](https://store.steampowered.com/app/258520/), [Amnesia Rebirth](https://store.steampowered.com/app/999220/) and [Astra Games](https://astra-games.ycombinator.com/) previews. Earlier builds had 29 AI reviews. Three more AI reviewers saw the new opening one image at a time without the design brief. They described where they wanted to look, how they felt and what they thought was happening. Three additional AI reviewers followed the rain, jets and returning sunlight in separate sequences. Three more AI reviewers followed the blue reflection and the changing projection in separate frame sequences. Human playtesting remains open. Automated walks in Chrome checked movement, sound and pacing. WebKit rendered the same rooms for comparison, including the opening in portrait orientation. Exact token usage was unavailable.

Run `pnpm install` and `pnpm dev` for local development. Use the Node version in `.nvmrc` for `pnpm test`. Run `pnpm build` to typecheck and build the static site in `dist/`.
