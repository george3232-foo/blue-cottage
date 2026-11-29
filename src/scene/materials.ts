import * as T from 'three';
import { random } from './geometry';

type Finish = 'board' | 'bark' | 'clay' | 'leaf' | 'mineral' | 'copper' | 'fur';

function textureCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  return { canvas, context };
}

function maps(kind: Finish, seed: number) {
  const rng = random(seed);
  const size = kind === 'board' ? 512 : 256;
  const { canvas: albedo, context: color } = textureCanvas(size, size);
  const { canvas: bump, context: relief } = textureCanvas(size, size);
  const { canvas: roughness, context: gloss } = textureCanvas(128, 128);
  color.fillStyle = 'rgb(229,227,220)';
  color.fillRect(0, 0, size, size);
  relief.fillStyle = '#808080';
  relief.fillRect(0, 0, size, size);

  const lines = kind === 'board' || kind === 'bark' || kind === 'copper' || kind === 'fur';
  const horizontal = kind === 'board';
  if (lines) {
    const streaks = kind === 'fur' ? 700 : 280;
    for (let i = 0; i < streaks; i++) {
      const start = rng() * size;
      const cross = rng() * size;
      const length = (rng() ** 2 * .71 + .025) * size;
      const wave = (rng() - .5) * (horizontal ? 24 : 11);
      color.strokeStyle = rng() < .53 ? `rgba(48,43,36,${rng() * .16})` : `rgba(255,255,251,${rng() * .36})`;
      relief.strokeStyle = rng() < .5 ? `rgba(30,30,30,${rng() * .45})` : `rgba(220,220,220,${rng() * .42})`;
      for (const context of [color, relief]) {
        context.lineWidth = rng() * (kind === 'bark' ? 5 : 2) + .35;
        context.beginPath();
        if (horizontal) {
          context.moveTo(start, cross);
          context.bezierCurveTo(start + length * .33, cross + wave, start + length * .7, cross - wave, start + length, cross + wave * .3);
        } else {
          context.moveTo(cross, start);
          context.bezierCurveTo(cross + wave, start + length * .33, cross - wave, start + length * .7, cross + wave * .3, start + length);
        }
        context.stroke();
      }
    }
  }

  const specks = kind === 'leaf' ? 12500 : 5200;
  for (let i = 0; i < specks; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const width = rng() ** 3 * (kind === 'leaf' ? 5 : 3) + .5;
    const height = width * (.55 + rng() * .45);
    color.fillStyle = rng() < .55 ? `rgba(38,33,25,${rng() * (kind === 'leaf' ? .16 : .18)})` : `rgba(255,255,245,${rng() * (kind === 'leaf' ? .29 : .5)})`;
    color.fillRect(x, y, width, height);
    relief.fillStyle = rng() < .5 ? `rgba(19,19,19,${rng() * .6})` : `rgba(239,239,239,${rng() * .57})`;
    relief.fillRect(x, y, width, height);
  }

  for (let i = 0; i < 110; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const radius = 5 + rng() ** 2 * size * .16;
    const cloud = color.createRadialGradient(x, y, 0, x, y, radius);
    cloud.addColorStop(0, rng() < .52 ? 'rgba(65,54,38,.13)' : 'rgba(255,250,224,.13)');
    cloud.addColorStop(1, 'rgba(140,130,108,0)');
    color.fillStyle = cloud;
    color.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  const glossData = gloss.createImageData(128, 128);
  for (let i = 0; i < glossData.data.length; i += 4) {
    const x = (i / 4) % 128;
    const y = Math.floor(i / 512);
    const value = 208 + 18 * Math.sin(y * .32) * Math.cos(x * .23) + rng() * 23;
    glossData.data.set([value, value, value, 255], i);
  }
  gloss.putImageData(glossData, 0, 0);

  const wrap = (canvas: HTMLCanvasElement, isColor = false) => {
    const map = new T.CanvasTexture(canvas);
    if (isColor) map.colorSpace = T.SRGBColorSpace;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    return map;
  };
  return { map: wrap(albedo, true), bumpMap: wrap(bump), roughnessMap: wrap(roughness) };
}

export function makeMaterials() {
  const material = (name: string, roughness: number, finish?: Finish, bumpScale = .018, metalness = 0) => new T.MeshStandardMaterial({
    name, color: 0xffffff, vertexColors: true, roughness, metalness, bumpScale,
    ...(finish && maps(finish, name.length * 173)),
  });
  const stone = material('stone and brick', .96, 'mineral', .009);
  const alternate = (base: T.MeshStandardMaterial, name: string) => Object.assign(base.clone(), { name });
  const glass = material('window glass', .29);
  return {
    wood: material('painted wood', .89, 'board', .008),
    bark: material('bark', .98, 'bark', .015),
    tile: material('terracotta', .90, 'clay', .009),
    leaves: material('foliage', .98, 'leaf', .0048),
    stone,
    road: alternate(stone, 'asphalt'),
    copper: material('copper', .71, 'copper', .004, .13),
    glass,
    dwelling: alternate(glass, 'residential glazing'),
    shopGlass: [alternate(glass, 'early shop glazing'), alternate(glass, 'daytime shop glazing'), alternate(glass, 'late shop glazing')],
    lantern: material('lantern glass', .38),
    blossom: material('seasonal flowers', .82),
    festive: material('seasonal decorations', .46),
    iron: material('painted metal', .57, 'mineral', .008, .16),
    fur: material('fur', .98, 'fur', .019),
    plain: material('small fittings', .75),
  };
}

export type Materials = ReturnType<typeof makeMaterials>;
