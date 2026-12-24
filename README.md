# Temple of Light

A wordless, first-person walk for [Day 21 of Advent of AI Slop](https://advent-of-slop.quesma.com/day/21/). Follow a shaft of sunlight into a buried observatory. A beam can leave one hall and change what you see in another. There are no puzzles or time limits.

[Enter the temple](https://p.migdal.pl/advent-of-slop-21-temple-of-light/). Click once to look around with the mouse. Walk with WASD, hold Shift to run and press Escape to release the mouse. The arrow keys move and turn. Q and E tilt the view. On a touchscreen, use the left side to walk and the right to look.

<details>
<summary>A few places worth a second look</summary>

Pause at the first threshold. Follow the sunlight down to the mirror, then up the opposite wall. On the outer bank of the left pool, step on the short brass tread and step off again. The moving light on the glass below the turning stone is also visible from the back aisle.

The glass sheets in the east aisle leave enough space to walk between them. Come back to the middle of the hall and turn towards the glass across the still pool nearest the entrance. Compare the pale disc with its reflection.

Beyond the floor mirror, go around either side of the falling water. Both routes loop back.

- Under the water arches, follow the amber strands west. From the far wall of the mirror chamber, look back through the doorway. Watch what disappears when one stream breaks. Two more mirrors carry a sliver of blue around the turns of the north passage.
- The side shutter beside the falling water opens from either side. Follow the white light to its turning mirror or back to the middle of the far bank for the rainbow. Look just beyond the dark band and take a few steps sideways. Return to the tread under the projector to see the laser again.
- In the tall hall, stand just uphill of one of the round windows in the spectrum. Watch the white circle on the far wall as your shadow crosses the window. Then walk between the three projectors and the wall.

Continue along the centre of the tall hall to the round court. Step just inside and watch a full cycle from the rim. When only two spots remain, look at the brass centre mark. Walk down into the light, then turn back towards the two openings. The other passage leads home. Watch the mirror at the turn from both sides.

Return to the first hall and give the stone time to turn. Look down at the little images around the mirror, then back up. You passed those same shapes on the way in.

</details>

## Light and air

<details>
<summary>How the light travels, with optical references</summary>

I count 17 optical effects across eight overlapping paths. That groups the two rainbows together and counts the production and detection of correlated pairs once. The same shaft of sunlight can split across several paths.

| Path | What to look for |
| --- | --- |
| Roof → floor mirror → turning stone | Solar penumbra, scattering in mist, specular reflection |
| Sunlit water → bed and two faces of a wall | Refraction and moving caustics |
| Stressed glass → coated analyzer → still pool | Photoelasticity, thin-film interference, polarization revealed by reflection |
| Laser and reflected sunlight → falling water | Scanned projection, primary and secondary rainbows |
| Jets → fibres → mirror → second focus | Total internal reflection and equal optical paths |
| Grating → three collectors → one white disc | Diffraction and additive colour with complementary shadows |
| Crystal model → two detectors → one projection | Correlated photon pairs from down-conversion |
| Same roof on returning | Pinhole images and telescopic magnification |

- The sky holds one instant of a partial eclipse. The renderer samples 32 directions across the visible portion of the [0.53° solar disc](https://ntrs.nasa.gov/api/citations/20220013453/downloads/TFAWS-2022-Short%20Course-Environments_Vector_Shading_MERGED.pptx.pdf#page=21), with limb darkening. Each sample represents an area of the crescent. The renderer uses the spread of angles within that area to estimate how much light clears a moving edge. The entrance, the main aperture and the last roof share that sky. The returning mechanism combines [pinhole images](https://science.nasa.gov/eclipses/safety/) and an ideal [11.2× Galilean telescope](https://wp.optics.arizona.edu/jgreivenkamp/wp-content/uploads/sites/11/2019/08/502-03-Imaging-with-a-Thin-Lens.pdf#page=27).
- A pair of lead screws draws a shutter across a 5.54 m bore at 0.46 m/s. It starts and stops outside the opening. The edge uncovers the floor mirror 3.4 seconds after the first stone. A separate twelve-blade diaphragm stops the beam down on the return visit. The slide, gates and rotating carriage accelerate and brake at the ends of their travel, with a steady drive in between.
- Warm air from the pools mixes with cool air from above, producing [steam fog](https://www.weather.gov/source/zhu/ZHU_Training_Page/fog_stuff/forecasting_fog/RADIATION_ADVECTION_FOG.html). Two grids transport moisture and estimate condensation and latent heating. A [heated mirror bed](https://www.mira3.org/docs2/OOS/Telescope/overview.html) helps keep the glass clear. The renderer integrates the mist along the incoming and reflected rays.
- The entrance pools start at rest. The paddle displaces 2.8 litres on a full stroke. A linear [gravity–capillary wave model](https://ocw.mit.edu/courses/18-357-interfacial-phenomena-fall-2010/229785489c81648500f89044a97c0e51_MIT18_357F10_Lecture19.pdf#page=2) supplies the height and slope for both the camera and the light. For moving water, eight bundles of four solar samples split by Fresnel reflectance and project onto the pool bed and the west wall. Both faces of a ground-glass plate share the same caustic field.
- The analyzer has a 100 nm [thin film](https://www.aoml.noaa.gov/ftp/hrd/annane/prelim_notes/Rusher.pdf#page=59) on its cover glass. The coating and the [loaded polymer between crossed polarizers](https://sciencedemonstrations.fas.harvard.edu/presentations/photoelasticity) share an interference integral over 380–740 nm. Two discs are under compression. The third is a uniform wave plate. After the analyzer a [patterned retarder](https://www.meadowlark.com/wp-content/uploads/2024/11/LCPG-Operating-Principles.pdf) changes the polarization across the exit glass. The two [Fresnel reflectances](https://optics.byu.edu/docs/OpticsBook.pdf#page=92) of the still water reveal this difference. The polished floor uses the same calculation with an effective index.
- Entering the north passage starts the water. The projector waits for both the tread and the first full flow at the pool. The same ballistic parcels that appear on screen drive shallow-water waves and a low layer of spray. The left channel stays still. At the receiving bells, reflected and refracted rays project light onto the east wall and the outer trough bed.
- One laser path supplies the drawing on the [falling water](https://www.laserworld.com/en/laser-show-examples/laser-projection-on-fogscreen.html) and the light transmitted to the wall. Nine [water jets](https://www.oase.com/en-US/fountain-technology/jumpingjet-rainbow-flash-iii-dmx02-int) carry light by [total internal reflection](https://lecdem.physics.umd.edu/l/l5/970-l5-11.html). Each receiving bell diverts a modelled 32% of its light into a separate fibre bundle. A cut in a jet darkens the corresponding collimator in the rocking head. An [ellipsoidal mirror](https://www.montana.edu/jshaw/documents/17a%20EELE582_S15_TelescopeDesign.pdf#page=10) reunites diverging rays after a 25 m journey between its foci. A finite Gaussian beam integral accounts for the direction of view and interruption by the visitor.
- A transmission grating with a [490 nm period](https://www.newport.com/medias/sys_master/npresources/h30/h1b/9954522529822/MKS%20Diffraction%20Grating%20Handbook/MKS-Diffraction-Grating-Handbook.pdf#page=23) disperses sunlight using [fits to the CIE colour matching functions](https://jcgt.org/published/0002/02/01/). Fifteen strips of reflected colour follow the dispersed band across the floor and wall. A tilted mirror sends part of the white order back to the falling water. Both sides of the shutter sample the same solar crescent and moving sheet. One and two internal reflections give the [primary and secondary rainbows](https://animations.physics.unsw.edu.au/jw/light/chromatic_dispersion_rainbows_Alexanders_dark_band.htm). Their appearance depends on where you stand and on [water dispersion at 20 °C](https://refractiveindex.info/?shelf=main&book=H2O&page=Daimon-20.0C).
- Three collectors centred on 466, 534 and 606 nm intercept finite bands of the dispersed sunlight. A matrix solve sets neutral attenuators for a white field after the unequal fibre runs. Light scattered through the covers comes out of the same transmission budget. The renderer integrates the shaded spectrum over each window, then casts shadows from 32 positions on each exit pupil. Negative RGB components survive until the beams combine.
- In the round court a 405 nm pump drives type I down-conversion in a model of 1 mm BBO. The [ordinary](https://refractiveindex.info/?shelf=main&book=BaB2O4&page=Tamosauskas-o) and [extraordinary](https://refractiveindex.info/?shelf=main&book=BaB2O4&page=Tamosauskas-e) indices set the crystal angle for collinear emission at 810 nm. The visible band collected here is 475–684 nm. At 550 nm the partner is near 1536 nm. Their emission angles differ.
- An overhead RGB projector replays simulated detections. Both cameras map wavelength and angle to the same transverse momentum scale. The long exposure integrates the visible light. [Single shots](https://arxiv.org/abs/quant-ph/0502047) use a thermal occupation model. In sparse shots, a white mark represents the infrared partner. The final eight shots select one pair each to show [spatial correlations](https://www.nature.com/articles/s41598-018-26144-7). Your shadow blocks the projection locally. The illuminated stone supplies the reflection in the brass and diffuse light on the walls. The air model advects mist inward from the rim and up through the light.
- The return mirror bisects the directions to the centres of the projection and the first sunbeam. The gate opens from its tread or during the pause after the last pair. From either side of the bend, you can see into the other room.

The renderer combines WebGL rasterization, [clipped planar reflections](https://terathon.com/blog/oblique-clipping.html) and ray tracing for specific light paths. Diffuse returns use finite patches and strips. Moving reflections reproject a planar view against approximate room boundaries. The water simulation uses linear waves, prescribed drainage and approximate spray transport. Cable transmission, multiple reflections, detector response and display colours are approximations. The sound model estimates first arrivals around door jambs in plan and filters occluded water sources. Brightness is relative.

</details>

## Sources

[Three.js](https://threejs.org/) provides the renderer and geometry tools. All architecture, materials and animation are generated in the browser. [Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API) synthesizes mechanical contacts and [bubbles at water impacts](https://science.nasa.gov/earth/earth-observatory/listening-to-raindrops/). The preview is an in-game screenshot from the first hall.

## How it was made

GPT-6 in Codex wrote the TypeScript and GLSL. References for the pacing of the opening included [The Witness](https://store.steampowered.com/app/210970/), [The Talos Principle](https://store.steampowered.com/app/257510/), [The Vanishing of Ethan Carter](https://store.steampowered.com/app/258520/), [Amnesia Rebirth](https://store.steampowered.com/app/999220/) and [Astra Games](https://astra-games.ycombinator.com/) previews. Reviewers saw individual screenshots in order without the design brief. Nine further AI reviewers followed the 38 earlier reviews. They explored the opening, the amber paths, the colour collectors, the rainbows, the glass and the return to the first hall. They described where they wanted to look, how they felt and what they thought was happening. Human playtesting remains open. Automated walks in Chrome and WebKit checked movement, sound and pacing, including the return route and portrait orientation. Separate runs checked keyboard and pointer input in the built game and recovery after loss of the WebGL context. Exact token usage was unavailable.

Run `pnpm install` and `pnpm dev` for local development. Use the Node version in `.nvmrc` for `pnpm test`. Run `pnpm build` to typecheck and build the static site in `dist/`.
