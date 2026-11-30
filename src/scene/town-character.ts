import * as T from 'three';
import { batch, box, contactShadow, cylinder, ellipsoid, type Surface } from './geometry';
import { fixture } from './neighbourhood-craft';

const skin = 0xb97d59;
const coat = 0xdba03f;
const trousers = 0x405c61;
const boot = 0x594036;
const knit = 0xa65447;
const pack = 0x3c7976;
const thigh = .355;
const shin = .350;
const ankleHeight = .115;
const armDown = new T.Vector3(0, -1, 0);
const gripPosition = new T.Vector3();
const canopyGeometry = new T.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const shaftGeometry = new T.CylinderGeometry(.016, .016, .64, 6);
const scarfGeometry = new T.TorusGeometry(.137, .041, 6, 12);
const breathGeometry = new T.SphereGeometry(1, 7, 5);
const umbrellaColors = [0xbe6545, 0x4d818e, 0xa084ab, 0xebb850].map(color => new T.MeshStandardMaterial({ color, side: T.DoubleSide }));
const umbrellaShaft = new T.MeshStandardMaterial({ color: 0x594849 });
const scarfMaterial = new T.MeshStandardMaterial({ color: 0x923f4d, roughness: .92 });

export function createTownCharacter(material: Surface, jacket = coat) {
  const root = new T.Group();
  root.name = 'Town walker';
  const body = fixture(root, 'Walker facing', [0, 0, 0]);
  const hips = fixture(body, 'Walker hips', [0, .797, 0]);
  const torso = fixture(hips, 'Raincoat and backpack', [0, .025, 0]);

  box(hips, 'Trouser waist', [.38, .19, .26], [0, 0, 0], material, trousers, .070);
  box(torso, 'Raincoat', [.50, .49, .31], [0, .25, 0], material, jacket, .11);
  box(torso, 'Folded raincoat hem', [.46, .115, .32], [0, .043, 0], material, 0xc28737, .051);
  for (const side of [-1, 1]) {
    box(torso, 'Patch pocket', [.13, .13, .035], [side * .132, .175, .152], material, 0xc58a39, .021).rotation.z = side * .09;
    box(torso, 'Canvas shoulder strap', [.064, .373, .044], [side * .161, .273, .162], material, 0x395955, .021).rotation.z = side * .12;
    box(torso, 'Strap over the shoulder', [.062, .055, .31], [side * .179, .447, -.020], material, 0x466960, .022);
  }
  box(torso, 'Zip tape', [.019, .312, .023], [0, .285, .156], material, 0x9e6639, .008);
  box(torso, 'Canvas daypack', [.355, .405, .230], [0, .275, -.208], material, pack, .092);
  box(torso, 'Daypack flap', [.357, .117, .212], [0, .419, -.221], material, 0x54908a, .049);
  box(torso, 'Front pack pocket', [.244, .152, .064], [0, .224, -.325], material, 0x528884, .028);
  box(torso, 'Leather closure tab', [.041, .081, .022], [0, .375, -.331], material, 0xbd8a55, .010);
  box(torso, 'Leather pack label', [.075, .043, .015], [0, .226, -.358], material, 0xdfba82, .008);
  cylinder(torso, 'Coat collar', .125, .106, .105, [0, .502, 0], material, 0xc4883e);

  const head = fixture(torso, 'Walker head', [0, .642, .005]);
  ellipsoid(head, 'Rounded face', [.147, .169, .132], [0, 0, 0], material, skin);
  ellipsoid(head, 'Hair under the cap', [.149, .115, .103], [0, .035, -.048], material, 0x48332b);
  for (const side of [-1, 1]) {
    ellipsoid(head, 'Ear', [.026, .044, .028], [side * .142, -.014, .006], material, skin);
    ellipsoid(head, 'Eye', [.018, .023, .012], [side * .051, .011, .119], material, 0x352b29);
    ellipsoid(head, 'Rose cheek', [.024, .015, .008], [side * .086, -.037, .104], material, 0xc58363);
  }
  ellipsoid(head, 'Nose', [.029, .026, .034], [0, -.019, .133], material, skin);
  ellipsoid(head, 'Smile', [.033, .006, .008], [0, -.071, .119], material, 0x754a3a);
  ellipsoid(head, 'Knitted cap crown', [.158, .112, .149], [0, .115, -.006], material, knit);
  cylinder(head, 'Folded cap cuff', .155, .155, .065, [0, .086, -.006], material, 0xb45e4c, 24);
  ellipsoid(head, 'Cap pom-pom', [.060, .061, .060], [0, .227, -.032], material, 0xcc7555);

  const arms = [-1, 1].map(side => {
    const arm = fixture(torso, 'Swinging sleeve', [side * .253, .387, .005]);
    arm.rotation.z = side * .125;
    ellipsoid(arm, 'Rounded coat sleeve', [.082, .220, .085], [0, -.156, 0], material, jacket);
    box(arm, 'Raincoat cuff', [.134, .072, .147], [0, -.319, 0], material, 0x9d6436, .029);
    ellipsoid(arm, 'Mitten-shaped hand', [.058, .073, .062], [0, -.375, .011], material, skin);
    return arm;
  });

  const legs = [-1, 1].map(side => {
    const upper = fixture(hips, 'Walker thigh', [side * .115, 0, 0]);
    ellipsoid(upper, 'Trouser thigh', [.104, .231, .103], [0, -.150, 0], material, trousers);
    const lower = fixture(upper, 'Walker knee', [0, -thigh, 0]);
    ellipsoid(lower, 'Trouser shin', [.087, .211, .083], [0, -.143, 0], material, trousers);
    const foot = fixture(lower, 'Walker ankle', [0, -shin, 0]);
    box(foot, 'Leather walking boot', [.176, .167, .283], [0, -.016, .039], material, boot, .065);
    box(foot, 'Rubber boot sole', [.181, .039, .289], [0, -.094, .042], material, 0x322e30, .017);
    return { upper, lower, foot };
  });

  body.traverse(node => { if (node instanceof T.Group) batch(node, true); });
  body.traverse(node => { if (node instanceof T.Mesh) node.castShadow = false; });
  const shade = contactShadow(1.25, .98, .006);
  root.add(shade);

  let phase = 0;
  let blend = 1;
  let umbrella: T.Group | undefined;
  let scarf: T.Mesh | undefined;
  let breath: T.Mesh<T.SphereGeometry, T.MeshBasicMaterial> | undefined;

  function weatherGear(rain: boolean, cold: boolean, mist = 0, flutter = 0) {
    if (rain && !umbrella) {
      umbrella = fixture(body, 'Rain umbrella', [.28, 1.66, .12]);
      const cloth = new T.Mesh(canopyGeometry, umbrellaColors[jacket % umbrellaColors.length]);
      cloth.scale.set(.56, .20, .56);
      cloth.position.y = .22;
      const shaft = new T.Mesh(shaftGeometry, umbrellaShaft);
      shaft.position.y = -.08;
      umbrella.add(cloth, shaft);
    }
    if (umbrella) {
      umbrella.visible = rain;
      if (rain) {
        umbrella.rotation.z = -.13 + flutter * .16;
        arms[1].rotation.set(-.94, 0, -.07);
      }
    }
    if (cold && !scarf) {
      scarf = new T.Mesh(scarfGeometry, scarfMaterial);
      scarf.name = 'Wool scarf';
      scarf.rotation.x = -Math.PI / 2;
      scarf.position.set(0, .53, .013);
      torso.add(scarf);
    }
    if (scarf) scarf.visible = cold;
    if (cold && mist > 0 && !breath) {
      breath = new T.Mesh(breathGeometry, new T.MeshBasicMaterial({
        color: 0xd9e5e9, transparent: true, depthWrite: false, opacity: 0,
      }));
      breath.name = 'Cold breath';
      head.add(breath);
    }
    if (breath) {
      breath.visible = cold && mist > 0 && !rain;
      breath.position.set(0, -.06 + mist * .052, .15 + mist * .31);
      breath.scale.setScalar(.027 + mist * .092);
      breath.material.opacity = Math.sin(mist * Math.PI) * .25;
    }
  }

  function pose(distance: number, running: boolean, delta: number, reducedMotion: boolean) {
    const wasMoving = blend > 0;
    if (!wasMoving && (distance === 0 || reducedMotion)) return false;
    phase = (phase + distance / (running ? 1.75 : 1.26)) % 1;
    const target = Number(distance > 0 && !reducedMotion);
    blend = reducedMotion ? 0 : T.MathUtils.lerp(blend, target, 1 - Math.exp(-delta * 18));
    if (blend < .008) blend = 0;
    const wave = phase * Math.PI * 2;
    hips.position.y = .797 - blend * ((running ? .081 : .05) - Math.cos(2 * wave) * .017);
    torso.rotation.set((running ? .12 : .04) * blend, Math.sin(wave) * .09 * blend, Math.cos(wave) * .037 * blend);
    head.rotation.x = 0;
    head.rotation.y = -torso.rotation.y * .65;

    for (const [i, { upper, lower, foot }] of legs.entries()) {
      const t = (phase + i * .5) % 1;
      const stance = .54;
      const swing = T.MathUtils.clamp((t - stance) / (1 - stance), 0, 1);
      const z = (t < stance ? 1 - 2 * t / stance : -Math.cos(Math.PI * swing)) * (running ? .41 : .32) * blend;
      const lift = Math.sin(Math.PI * swing) * (running ? .235 : .143) * blend;
      const drop = hips.position.y - ankleHeight - lift;
      const reach = Math.min(Math.hypot(drop, z), thigh + shin - .001);
      const hipAngle = -Math.atan2(z, drop) - Math.acos(T.MathUtils.clamp((thigh ** 2 + reach ** 2 - shin ** 2) / (2 * thigh * reach), -1, 1));
      upper.rotation.set(hipAngle, 0, 0);
      lower.rotation.x = Math.PI - Math.acos(T.MathUtils.clamp((thigh ** 2 + shin ** 2 - reach ** 2) / (2 * thigh * shin), -1, 1));
      foot.rotation.x = -(upper.rotation.x + lower.rotation.x);
      arms[i].rotation.x = z * (running ? 1.65 : 1.25);
      arms[i].rotation.z = i === 0 ? -.125 : .125;
      arms[i].scale.y = 1;
    }
    return true;
  }

  function place(x: number, y: number, z: number, floor: number, yaw: number, cameraDistance: number) {
    root.position.set(x, floor, z);
    body.position.set(0, y - floor, 0);
    body.rotation.set(0, yaw, 0, 'YXZ');
    body.visible = cameraDistance > .88;
    shade.visible = true;
  }

  function impactPose(yaw: number, tilt: number, lift: number, ragdoll: number, time: number, bank: number) {
    if (umbrella) umbrella.visible = false;
    if (breath) breath.visible = false;
    const pivot = Math.sin(tilt);
    // Rotate around the hips so a toppled figure lands near the contact footprint.
    body.rotation.set(-tilt - Math.sin(time * 15) * ragdoll * .44, yaw, ragdoll * bank * .9, 'YXZ');
    body.position.set(0, .78, 0).applyQuaternion(body.quaternion).negate();
    body.position.y += .78 * Math.cos(tilt) + lift + pivot * .24;
    hips.position.y = .797;
    torso.rotation.set(ragdoll * Math.sin(time * 16) * .78, 0, ragdoll * bank * Math.cos(time * 14) * .54);
    head.rotation.x = ragdoll * Math.sin(time * 20 + 1) * .71;
    head.rotation.y = 0;
    for (const [i, { upper, lower, foot }] of legs.entries()) {
      const lag = i * 1.85;
      upper.rotation.set(-pivot * (.14 + i * .24) + ragdoll * Math.sin(time * 18 + lag) * 1.45, 0, 0);
      lower.rotation.x = pivot * (.45 - i * .21) + ragdoll * (.45 + .45 * Math.sin(time * 16 + lag + .45));
      foot.rotation.x = ragdoll * Math.sin(time * 21 + lag) * .55;
      arms[i].rotation.x = -tilt * (.57 + i * .26) - ragdoll * Math.sin(time * 17 + lag) * 1.65;
      arms[i].rotation.z = (i === 0 ? -1 : 1) * (.125 + ragdoll * (.7 + .31 * Math.sin(time * 19 + lag)));
      arms[i].scale.y = 1;
    }
    blend = 1; // Resume the walking pose even if the character is standing still.
  }

  function seated(hip: number, lean: number, knees: number, splay: number) {
    shade.visible = false;
    body.visible = true;
    body.position.set(0, 0, 0);
    body.rotation.set(0, 0, 0, 'YXZ');
    hips.position.y = hip;
    torso.rotation.set(lean, 0, 0);
    head.rotation.set(-lean * .61, 0, 0);
    for (const [i, { upper, lower, foot }] of legs.entries()) {
      upper.rotation.set(knees, 0, i === 0 ? -splay : splay, 'ZXY');
      lower.rotation.x = -knees + .06;
      foot.rotation.x = .01;
    }
    blend = 1;
  }

  function reachGrip(i: number) {
    const arm = arms[i];
    torso.worldToLocal(gripPosition).sub(arm.position);
    arm.scale.y = gripPosition.length() / .375;
    arm.quaternion.setFromUnitVectors(armDown, gripPosition.normalize());
  }

  function sitOnScooter(grips: readonly T.Object3D[], saddle?: T.Vector3) {
    root.scale.setScalar(1);
    root.position.set(0, saddle ? saddle.y - .86 : 0, saddle ? saddle.z + .14 : -.24);
    seated(.90, .46, -1.35, .12);
    for (const [i, grip] of grips.entries()) {
      grip.getWorldPosition(gripPosition);
      reachGrip(i);
    }
  }

  function sitAtControls(seat: T.Object3D, controls: T.Object3D) {
    root.scale.setScalar(seat.userData.scale as number);
    root.position.copy(seat.position);
    root.position.y -= .797 * root.scale.y;
    seated(.797, .05, -1.46, .05);
    const radius = controls.userData.rimRadius as number;
    for (const side of [-1, 1]) {
      controls.localToWorld(gripPosition.set(side * radius * .97, radius * .24, -.02));
      reachGrip(side < 0 ? 0 : 1);
    }
  }

  function sitAsPassenger(seat: T.Object3D) {
    root.scale.setScalar(seat.userData.scale as number);
    root.position.copy(seat.position);
    root.position.x *= -1;
    root.position.y -= .797 * root.scale.y;
    seated(.797, .06, -1.46, .08);
  }

  pose(0, false, 0, true);
  return { root, pose, place, impactPose, sitOnScooter, sitAtControls, sitAsPassenger, weatherGear };
}
