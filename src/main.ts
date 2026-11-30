import './style.css';
import { mountViewer, type ViewMode, type ViewPreset } from './scene/viewer';
import type { DoorId, ScenePart } from './scene/cottage';
import type { WalkInput } from './scene/town-walk';
import { mountEnvironmentHud } from './environment-hud';
import { mountCityHud } from './city-hud';

function element<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const original = element<HTMLImageElement>('source-image');
const download = element<HTMLAnchorElement>('download-reference');
const dialog = element<HTMLDialogElement>('reference-dialog');
const references = {
  cottage: { file: 'image-1.jpg', width: 740, height: 415, alt: 'Original illustration of a blue cottage with orange tiled roofs, a timber porch and a small cream dog on the steps.', download: 'blue-cottage-reference.jpg' },
  cafe: { file: 'coffee-shop.jpg', width: 645, height: 597, alt: 'Original coffee shop miniature with a striped awning, a raised cup sign and outdoor seating.', download: 'coffee-shop-reference.jpg' },
  town: { file: 'neighbourhood.jpg', width: 1913, height: 822, alt: 'Original coastal neighbourhood illustration with Blue Cottage, a row of colorful shops, a fenced fountain square, a lighthouse and a windmill.', download: 'neighbourhood-reference.jpg' },
};
const referenceKeys = Object.keys(references) as (keyof typeof references)[];
function showReference(key: keyof typeof references) {
  const reference = references[key];
  const url = `${import.meta.env.BASE_URL}reference/${reference.file}`;
  original.src = download.href = url;
  original.alt = reference.alt;
  original.width = reference.width;
  original.height = reference.height;
  download.download = reference.download;
  element('reference-dimensions').textContent = `Original image · ${reference.width} × ${reference.height}`;
  for (const choice of referenceKeys) element(`${choice}-reference`).setAttribute('aria-pressed', String(key === choice));
}
for (const choice of referenceKeys) element(`${choice}-reference`).onclick = () => showReference(choice);
showReference('town');
element('reference-button').addEventListener('click', () => dialog.showModal());
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

const stage = element('stage');
const host = element('canvas-host');
const load = element('load');
const inspector = element('inspector');
const district = element<HTMLSelectElement>('district-select');
const walk = element<HTMLButtonElement>('walk-button');
const exitWalk = element<HTMLButtonElement>('walk-exit');
const walkPad = element('walk-pad');
const explorationUi = element('exploration-ui');
const explorationStatus = element('exploration-status');
const environmentHud = element('environment-hud');
const environmentDialog = element<HTMLDialogElement>('environment-dialog');
const interact = element<HTMLButtonElement>('interact-button');
const interactLabel = interact.querySelector('span')!;
const onFootHint = element('on-foot-hint');
const drivingHint = element('driving-hint');
const brakeButton = element('brake-button');
const jumpButton = element('jump-button');
const drivingControls = element('driving-controls');
const driveCamera = element('drive-camera');
const vehicleLights = element('vehicle-lights');
const vehicleHorn = element('vehicle-horn');
const trafficSound = element('traffic-sound');
const walkKeys: Partial<Record<string, WalkInput>> = {
  w: 'forward', arrowup: 'forward', s: 'backward', arrowdown: 'backward',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right', shift: 'jog',
};
const action = element<HTMLButtonElement>('part-action');
const viewButtons: [ViewPreset, HTMLButtonElement][] = [
  ['front', element('front-button')], ['orbit', element('orbit-button')],
  ['street', element('street-button')], ['cafe', element('cafe-button')], ['town', element('town-button')],
];
const viewLabels: Record<ViewMode, string> = {
  front: 'Front view', orbit: 'Three-quarter view', street: 'Street view', cafe: 'Coffee shop view', custom: 'Free orbit',
  town: 'Fountain Square neighbourhood', park: 'Fountain Square', 'high-street': 'High Street',
  homes: 'Garden Lane', apartments: 'Apartment district', market: 'Market Court', waterfront: 'Waterfront', map: 'Whole town map', walk: 'Walking the town',
};
const explode = element<HTMLButtonElement>('explode-button');
const depthOfField = element<HTMLButtonElement>('depth-of-field-button');
const zoomOut = element<HTMLButtonElement>('zoom-out');
const zoomIn = element<HTMLButtonElement>('zoom-in');
const reset = element<HTMLButtonElement>('reset-button');
let selectedDoor: DoorId | undefined;
let walking = false;
let driving = false;

function fillInspector(part?: ScenePart) {
  inspector.hidden = !part;
  selectedDoor = part?.id === 'door' || part?.id === 'cafe-door' ? part.id : undefined;
  action.hidden = selectedDoor === undefined;
  if (!part) return;
  element('part-category').textContent = part.category;
  element('part-name').textContent = part.label;
  element('part-description').textContent = part.description;
}

requestAnimationFrame(() => {
  try {
    let showEnvironment: ReturnType<typeof mountEnvironmentHud> | undefined;
    let city: ReturnType<typeof mountCityHud> | undefined;
    const viewer = mountViewer(host, stage, {
      selection(part) {
        fillInspector(part);
        if (selectedDoor) action.textContent = viewer.isDoorOpen(selectedDoor) ? 'Close door' : 'Open door';
      },
      view(mode, exploded) {
        walking = mode === 'walk';
        for (const [preset, button] of viewButtons) button.setAttribute('aria-pressed', String(mode === preset));
        walk.setAttribute('aria-pressed', String(walking));
        explode.setAttribute('aria-pressed', String(exploded));
        stage.dataset.walking = String(walking);
        element('district-picker').hidden = element('orbit-guide').hidden = walking;
        exitWalk.hidden = walkPad.hidden = explorationUi.hidden = element('walk-guide').hidden = !walking;
        environmentHud.hidden = !walking;
        city?.show(walking);
        if (!walking && environmentDialog.open) environmentDialog.close();
        element('view-label').textContent = exploded ? 'Exploded view' : viewLabels[mode];
        district.value = Array.from(district.options).some(option => option.value === mode) ? mode : 'town';
      },
      explore(inVehicle, action, status) {
        driving = inVehicle;
        stage.dataset.driving = String(driving);
        element('view-label').textContent = driving ? 'Driving the town' : viewLabels.walk;
        onFootHint.hidden = driving;
        jumpButton.hidden = driving;
        drivingHint.hidden = brakeButton.hidden = !driving;
        drivingControls.hidden = !driving;
        interact.hidden = !action;
        interactLabel.textContent = action;
        explorationStatus.textContent = status;
      },
      environment: state => showEnvironment?.(state),
      city: () => city?.refresh(),
    });
    showEnvironment = mountEnvironmentHud(viewer.environment, viewer.unlockEnvironmentAudio);
    const canvas = host.querySelector('canvas')!;
    city = mountCityHud(viewer.game, () => { if (walking) canvas.focus({ preventScroll: true }); });
    environmentDialog.addEventListener('close', () => {
      if (walking) canvas.focus({ preventScroll: true });
    });
    load.hidden = true;
    for (const [preset, button] of viewButtons) button.onclick = () => viewer.setView(preset);
    walk.onclick = exitWalk.onclick = viewer.toggleWalk;
    interact.onclick = viewer.interact;
    const toggleChase = () => driveCamera.setAttribute('aria-pressed', String(viewer.toggleSpeedCamera()));
    const toggleSound = () => trafficSound.setAttribute('aria-pressed', String(viewer.toggleSound()));
    driveCamera.onclick = toggleChase;
    trafficSound.onclick = toggleSound;
    vehicleLights.onclick = viewer.toggleLights;
    vehicleHorn.onclick = viewer.horn;
    for (const button of walkPad.querySelectorAll('button')) {
      const direction = button.dataset.walkDirection as WalkInput;
      button.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.preventDefault();
        canvas.focus({ preventScroll: true });
        button.setPointerCapture(event.pointerId);
        viewer.setWalkInput(`touch:${event.pointerId}`, direction);
      });
      const release = (event: PointerEvent) => viewer.setWalkInput(`touch:${event.pointerId}`);
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('lostpointercapture', release);
      const source = `pad:${direction}`;
      button.addEventListener('keydown', event => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        viewer.setWalkInput(source, direction);
      });
      button.addEventListener('keyup', event => {
        if (event.key === ' ' || event.key === 'Enter') viewer.setWalkInput(source);
      });
      button.addEventListener('blur', () => viewer.setWalkInput(source));
    }
    district.onchange = () => viewer.setView(district.value as ViewPreset);
    explode.onclick = viewer.toggleExplode;
    depthOfField.onclick = () => depthOfField.setAttribute('aria-pressed', String(viewer.toggleDepthOfField()));
    zoomOut.onclick = () => viewer.zoom(1 / 1.21);
    zoomIn.onclick = () => viewer.zoom(1.21);
    reset.onclick = viewer.reset;
    element('dismiss-part').onclick = () => {
      fillInspector();
      canvas.focus({ preventScroll: true });
    };
    action.onclick = () => {
      if (selectedDoor) action.textContent = viewer.toggleDoor(selectedDoor) ? 'Close door' : 'Open door';
    };
    const shortcuts: Record<string, () => void> = {
      '1': () => viewer.setView('front'), '2': () => viewer.setView('orbit'),
      '3': () => viewer.setView('street'), '4': () => viewer.setView('cafe'), e: viewer.toggleExplode,
      '5': () => viewer.setView('town'), '6': () => viewer.setView('park'), '7': () => viewer.setView('high-street'),
      '8': () => viewer.setView('homes'), '9': () => viewer.setView('market'), '0': () => viewer.setView('map'),
      r: viewer.reset, '+': () => viewer.zoom(1.21),
      '=': () => viewer.zoom(1.21), '-': () => viewer.zoom(1 / 1.21),
      Escape: () => { if (walking) viewer.toggleWalk(); else fillInspector(); },
    };
    document.addEventListener('keydown', event => {
      if (dialog.open || environmentDialog.open || city?.dialog.open || event.target === environmentHud || event.target === district ||
          event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (walking && (key === 'j' || key === 'g' || key === 'b' && driving)) {
        event.preventDefault();
        if (!event.repeat) {
          if (key === 'b') city?.cycle();
          else city?.open(key === 'g' ? 'map' : 'work');
        }
        return;
      }
      if (walking && key === 'f') {
        event.preventDefault();
        if (!event.repeat) viewer.interact();
        return;
      }
      if (walking && (key === 'm' || (driving && ['c', 'l', 'h'].includes(key)))) {
        event.preventDefault();
        if (!event.repeat) {
          if (key === 'm') toggleSound();
          else if (key === 'c') toggleChase();
          else if (key === 'l') viewer.toggleLights();
          else viewer.horn();
        }
        return;
      }
      const direction = walking && key === ' ' && event.target === canvas ? (driving ? 'brake' : 'jump') : walkKeys[key];
      if (walking && direction) {
        event.preventDefault();
        viewer.setWalkInput(`key:${event.code || event.key}`, direction);
        return;
      }
      const handle = shortcuts[event.key] ?? shortcuts[key];
      if (!handle || (event.repeat && ['r', 'e'].includes(key))) return;
      event.preventDefault();
      handle();
    });
    document.addEventListener('keyup', event => viewer.setWalkInput(`key:${event.code || event.key}`));
  } catch (error) {
    console.error(error);
    load.textContent = 'The 3D viewer could not start. You can still open the reference images above.';
    for (const control of [...viewButtons.map(([, button]) => button), walk, district, explode, depthOfField, zoomOut, zoomIn, reset]) control.disabled = true;
  }
});
