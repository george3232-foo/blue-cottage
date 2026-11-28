import * as T from 'three';
import { mesh, surfacePatch, type XYZ } from './geometry';
import type { FleetModel, FleetStyle } from './vehicle-catalog';
import type { coachwork } from './vehicle-coachwork';
import { vehiclePaint } from './vehicle-parts';

export const fixedEnamel = vehiclePaint.clone();
fixedEnamel.name = 'Two-tone enamel';

type Mark = 'parcel' | 'tools' | 'medical' | 'recycle' | 'fuel' | 'chevrons' | 'checker' | 'harbor'
  | 'POLICE' | 'TAXI' | 'HARBOR LOOP' | 'COAST' | 'SCHOOL BUS';

const graphics = new Map<Mark,T.MeshStandardMaterial>();

export function vehicleMark(mark: Mark) {
  const previous = graphics.get(mark);
  if (previous) return previous;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const polygon = (color: string, points: readonly [number,number][]) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.closePath();
    ctx.fill();
  };
  if (mark === 'parcel') {
    polygon('#f5ca60',[[62,32],[128,5],[194,32],[128,61]]);
    polygon('#eaa322',[[62,32],[128,61],[128,93],[62,64]]);
    polygon('#c97916',[[128,61],[194,32],[194,64],[128,93]]);
    polygon('#ffe7a1',[[85,24],[151,51],[151,64],[139,70],[139,56],[74,29]]);
  } else if (mark === 'medical') {
    ctx.fillStyle = '#be302d';
    ctx.fillRect(115,12,26,72);
    ctx.fillRect(80,36,96,24);
  } else if (mark === 'tools') {
    ctx.translate(128,47);
    for (const angle of [-.76,.76]) {
      ctx.save();
      ctx.rotate(angle);
      ctx.fillStyle = '#cf5b27';
      ctx.fillRect(-7,-28,14,62);
      polygon('#cf5b27',[[-18,-36],[-10,-40],[-7,-28],[6,-28],[9,-40],[18,-36],[17,-22],[7,-15],[-7,-15],[-17,-22]]);
      ctx.restore();
    }
  } else if (mark === 'fuel') {
    ctx.fillStyle = '#c94233';
    ctx.beginPath();
    ctx.moveTo(128,7);
    ctx.bezierCurveTo(116,27,94,49,94,63);
    ctx.bezierCurveTo(94,98,162,97,162,63);
    ctx.bezierCurveTo(162,47,140,23,128,7);
    ctx.fill();
  } else if (mark === 'harbor') {
    ctx.fillStyle = '#de843b';
    ctx.beginPath();
    ctx.arc(128,41,29,Math.PI,0);
    ctx.fill();
    for (const y of [50,66]) {
      ctx.beginPath();
      ctx.moveTo(45,y);
      ctx.bezierCurveTo(77,y-19,101,y-19,128,y);
      ctx.bezierCurveTo(155,y+19,179,y+19,211,y);
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#3481a7';
      ctx.stroke();
    }
  } else if (mark === 'checker') {
    ctx.fillStyle = '#27272a';
    for (let i=0;i<12;i++) ctx.fillRect(i*22,i%2 ? 48 : 0,22,48);
  } else if (mark === 'chevrons') {
    ctx.fillStyle = '#e55230';
    ctx.fillRect(0,0,256,96);
    for (let x=-56;x<310;x+=43) polygon('#f9ebd8',[[x,96],[x+21,96],[x+63,0],[x+42,0]]);
  } else {
    const sign = mark !== 'POLICE' && mark !== 'recycle';
    if (sign) {
      ctx.fillStyle = mark === 'TAXI' ? '#f1b721' : '#20272c';
      ctx.fillRect(0,0,256,96);
    }
    ctx.fillStyle = mark === 'POLICE' || mark === 'TAXI' ? '#181c21' : mark === 'recycle' ? '#ecf0dc' : '#f8d55b';
    ctx.font = `900 ${mark === 'recycle' ? 97 : mark.length > 7 ? 46 : 67}px system-ui,sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mark === 'recycle' ? '♻' : mark,128,49,236);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new T.MeshStandardMaterial({
    name: `${mark} vehicle graphic`, map, roughness:.49, transparent:true, depthWrite:false,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
  });
  graphics.set(mark,material);
  return material;
}

type Shell = ReturnType<typeof coachwork>;

export function fitLivery(body: T.Group,style: FleetStyle,spec: FleetModel,shell: Shell) {
  const { width,height,length } = spec;
  const end = length/2;
  const police = style === 'police' || style === 'patrol';
  for (const side of [-1,1]) {
    const sidePanel = (from: number,to: number,range: (u: number) => [number,number],depth: number,level = false) =>
      surfacePatch(52,6,(u,v) => {
        const t = side > 0 ? u : 1-u;
        const z = T.MathUtils.lerp(from,to,t);
        const [low,high] = range(t);
        let fraction = T.MathUtils.lerp(low,high,v);
        if (level) {
          const bottom = shell.side(side,z,0)[1], top = shell.shoulder(z);
          fraction = T.MathUtils.clamp((fraction*height-bottom)/(top-bottom),0,1);
        }
        const [x,y,pz] = shell.side(side,z,fraction);
        return [x+side*depth,y,pz];
      });
    const fill = (name: string,from: number,to: number,low: number,high: number,tint: number,level = false) =>
      mesh(body,name,sidePanel(from,to,()=>[low,high],.013,level),fixedEnamel,[0,0,0],tint);
    const stamp = (mark: Mark,from: number,to: number,low: number,high: number,level = false) =>
      mesh(body,mark,sidePanel(from,to,()=>[low,high],.017,level),vehicleMark(mark));
    if (police) {
      fill('White door panels',shell.cowl-.025,shell.tailWindow+.13,.16,.993,0xe5e0d2);
      const letterHeight = style === 'patrol' ? .455 : .435;
      stamp('POLICE',shell.cowl-.06,-.41,letterHeight,letterHeight+.103,true);
    } else if (style === 'taxi') {
      stamp('checker',.34,-.44,.397,.458,true);
    } else if (style === 'ambulance') {
      fill('Red ambulance side band',.76,-.95,.345,.400,0xbc342d,true);
    } else if (style === 'bus') {
      fill('Ivory Harbor Loop panel',.45,-.95,.294,.512,0xe9dfc5,true);
      stamp('harbor',.20,-.22,.36,.48,true);
    } else if (style === 'coach') {
      mesh(body,'Blue curved coach skirt',sidePanel(.77,-.95,t=>[.04,.22+.74*t*t],.009),fixedEnamel,[0,0,0],0x4294be);
    } else if (style === 'schoolbus') {
      for (const y of [.285,.402,.491]) fill('Black school bus safety rail',.53,-.95,y,y+.015,0x353430,true);
    } else if (style === 'fire') {
      fill('Fire engine reflective band',.90,shell.tail+.01,.339,.363,0xe8c89a,true);
    }
    if (style !== 'van' && style !== 'works' && style !== 'ambulance') continue;
    const mark = style === 'van' ? 'parcel' : style === 'works' ? 'chevrons' : 'medical';
    const center = style === 'ambulance' ? -.56 : -.49;
    const size = style === 'works' ? .76 : .33;
    const graphic = mesh(body,mark,new T.PlaneGeometry(length*size/2,height*(style === 'works' ? .107 : .241)),
      vehicleMark(mark),[side*width*.47,height*.657,center*end]);
    graphic.rotation.set(0,side*Math.PI/2,side*-.064,'YXZ');
  }

  if (style === 'taxi') {
    for (const sign of [-1,1]) {
      const label = mesh(body,'Taxi roof sign face',new T.PlaneGeometry(.43,.134),vehicleMark('TAXI'),[0,height+.061,sign*.122]);
      if (sign < 0) label.rotation.y = Math.PI;
    }
  }
  const route: Mark | undefined = style === 'bus' ? 'HARBOR LOOP' : style === 'coach' ? 'COAST' : style === 'schoolbus' ? 'SCHOOL BUS' : undefined;
  if (route) for (const rear of route === 'HARBOR LOOP' ? [false,true] : [false]) {
    const plane = surfacePatch(12,4,(u,v) => {
      if (!rear) {
        const [x,y,z] = shell.windshield((u*2-1)*.86,.83+.151*v);
        return [x,y,z+.017];
      }
      const x = (1-u*2)*shell.roofHalf*.89, w = .82+.16*v;
      return [x,T.MathUtils.lerp(shell.shoulder(shell.tailWindow),shell.roof,w),
        T.MathUtils.lerp(shell.tailWindow,shell.rearHeader,w)*end-.016];
    });
    const display = mesh(body,route,plane,vehicleMark(route));
    display.renderOrder = 2;
  }
}
