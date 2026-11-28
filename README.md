# Blue Cottage

A procedural Three.js coastal neighbourhood based on the [neighbourhood](public/reference/neighbourhood.jpg), [Blue Cottage](public/reference/image-1.jpg) and [Coffee Shop](public/reference/coffee-shop.jpg) illustrations. All three original JPEGs are viewable and downloadable under **References**.

[Open the live diorama on GitHub Pages](https://george3232-foo.github.io/blue-cottage/).

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 5179
```

Open [http://127.0.0.1:5179/](http://127.0.0.1:5179/). `npm run build` type-checks the project and creates the static site in `dist/`.

- **Town** opens the reference-inspired panorama. Use **Explore a district** to move between Fountain Square, High Street, Garden Lane, the apartments, Market Court, the waterfront and the overhead map.
- **Walk** starts near the south entrance to Fountain Square. Follow the roads and bridges into new neighborhoods with homes, shops, markets, and parks. Traffic changes by district and time of day, with marked crossings, parking courts, and Harbor Loop passenger stops. Use **WASD** or the **arrow keys** to walk, hold **Shift** to jog, and drag to look around. Press **F** or use the on-screen action button to enter a stopped vehicle, open a shop door, or switch a park fountain on or off.
- **Driving and riding:** Press **F** near a stopped vehicle or the blue scooter beside Fountain Square’s east fence. Hold **W** or **↑** to accelerate, **S** or **↓** to slow down and back up, and **A/D** or **←/→** to steer. Hold **Space** to brake, then press **F** when stopped to get off or switch vehicles. On touchscreens, use the on-screen arrows, **Brake**, and the action button. **C** toggles the speed-responsive chase camera, **L** toggles headlamps, **H** sounds the horn, and **M** mutes traffic audio. Press **Esc** or select **Exit walk** to return to Town; **Walk** resumes where you left off.
- Drag to orbit, right-drag to pan, scroll or pinch to zoom, and select a feature to inspect it. Fountain water, the windmill, butterflies and pets animate in close views, respecting the device’s reduced-motion setting.
- **Front**, **Orbit**, **Street** and **Café** retain the original cottage and café views. Select either front door to open or close it. **Explode** separates the original cottage and café assemblies.
- Keyboard: `1`–`4` for the original views, `5` for Town, `6` for the park, `7` for High Street, `8` for Garden Lane, `9` for Market Court, `0` for the map, `E` to explode, `+`/`−` to zoom, and `R` to reset to the original cottage front. Focus the scene and use the arrow keys to orbit or Shift-arrow keys to pan.

One scene unit is one metre, based on an assumed 2.24 m cottage door. Building dimensions and the elevations hidden in each reference are inferred.
