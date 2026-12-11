'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { AdaptiveDpr, Environment, Lightformer, useGLTF } from '@react-three/drei';
import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import * as T from 'three';

type Signals = { onReady: () => void; onFailure: () => void; onProgress: (p: number) => void };
type Props = Signals & { progress: RefObject<number>; active: boolean };
const aircraftUrl = '/flight/gulfstream.glb';

class SceneBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const ease = (x: number) => T.MathUtils.smoothstep(x,0,1);

type FlightMotion = { progress: number; distance: number; airTime: number; speed: number };
type MotionRef = RefObject<FlightMotion>;

const flightBeats = [
  // Progress, screen offset X/Y, following distance, bank, heading, pitch.
  [0,    -.066, -.28, 10.8,  .31, -.12,-.07],
  [.08,   .035, -.23, 11.2, -.30,  .13, .11],
  [.17,   .008, -.13, 11.5,  .27, -.08, .14],
  [.27,  -.068, -.20, 11.3,  .29, -.10, .12],
  [.36,   .015, -.16, 11.7, -.12,  .14, .12],
  [.46,   .048, -.15, 12.1, -.25,  .18, .08],
  [.55,   .013, -.19, 11.8,  .055,-.04, .10],
  [.65,  -.025, -.20, 11.5,  .15, -.07, .14],
  [.74,  -.050, -.16, 11.5,  .23,  .03, .13],
  [.84,   .018, -.18, 12.6, -.21,  .12, .13],
  [.92,   .030, -.11, 14.8,  .035, .06, .16],
  [1,     .18,   .16, 37.0,  .18, -.16, .21],
] as const;

function FlightWorld({ progress, onReady }: Pick<Props, 'progress' | 'onReady'>) {
  const motion = useRef<FlightMotion>({ progress:0,distance:0,airTime:0,speed:0 });
  useFrame(({camera}, dt) => {
    const frame = motion.current;
    const delta = Math.min(dt,.05);
    const previous = frame.progress;
    const p = frame.airTime === 0 ? progress.current : T.MathUtils.damp(previous,progress.current,5.8,delta);
    frame.speed = T.MathUtils.damp(frame.speed,Math.abs(p-previous)/Math.max(delta,.001),4,delta);
    frame.progress = p;
    frame.airTime += delta;
    frame.distance = 73*p + 9*p*p + frame.airTime*2.25;

    const sway = Math.sin(p*2.5*Math.PI);
    camera.position.set(.72*sway, .4 + 6.6*p, 12 - frame.distance);
    camera.rotation.set(.035 + .075*Math.sin(Math.PI*p),-.065*sway,.036*Math.sin(p*8*Math.PI),'YXZ');
    camera.updateMatrixWorld();
  },-3);
  return <>
    <Clouds motion={motion}/>
    <Slipstream motion={motion}/>
    <Suspense fallback={null}><Aircraft motion={motion} onReady={onReady}/></Suspense>
  </>;
}

function Aircraft({ motion, onReady }: Pick<Signals, 'onReady'> & { motion: MotionRef }) {
  const jet = useRef<T.Group>(null);
  const { performance,size } = useThree();
  const { scene } = useGLTF(aircraftUrl, false, true);
  const model = useMemo(() => {
    const asset = scene.clone();
    const box = new T.Box3().setFromObject(asset);
    const center = box.getCenter(new T.Vector3());
    const length = box.getSize(new T.Vector3()).z;
    asset.position.sub(center);
    const wrapper = new T.Group();
    wrapper.add(asset);
    wrapper.scale.setScalar(6.8 / length);
    return wrapper;
  }, [scene]);
  const signal = useRef(onReady);
  const notified = useRef(false);
  const flightPath = useMemo(() => new T.CubicInterpolant(
    Float32Array.from(flightBeats, beat => beat[0]),
    Float32Array.from(flightBeats.flatMap(beat=>beat.slice(1))),
    6,
  ),[]);
  const cameraOffset = useMemo(()=>new T.Vector3(),[]);

  useFrame(({camera},dt) => {
    const obj = jet.current;
    if (!obj) return;
    if (!notified.current) {
      notified.current = true;
      requestAnimationFrame(() => signal.current());
    }
    const {progress,airTime} = motion.current;
    const [x,y,distance,bank,heading,pitch] = flightPath.evaluate(progress);
    const aspect = size.width/size.height;
    const portrait = 1-T.MathUtils.smoothstep(aspect,.55,1.15);
    const frameHeight = 2*distance*Math.tan(T.MathUtils.degToRad(39/2));
    // Keep the wingspan readable in portrait while the jet stays in the same flight.
    const scale = Math.min(1.22,aspect*(.57+.56*portrait));
    cameraOffset.set(
      (x*(1-.18*portrait)+Math.sin(airTime*.71)*.006)*frameHeight*aspect,
      (y+.075*portrait+Math.sin(airTime*1.08)*.005)*frameHeight,
      -distance,
    );
    obj.position.copy(camera.localToWorld(cameraOffset));
    obj.scale.setScalar(scale);
    obj.rotation.set(
      pitch + Math.sin(airTime*.73)*.017,
      Math.PI + heading + camera.rotation.y,
      bank + camera.rotation.z + Math.sin(airTime*1.17)*.028,
      'ZXY',
    );
    if (dt > .040 && airTime > .85) performance.regress();
  },-2);
  return <group ref={jet}><primitive object={model}/></group>;
}

function makeCloud(variant: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 144;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  const lattice = (x: number,y: number) => {
    const n = Math.sin(x*127.1 + y*311.7 + variant*37.13) * 43758.5453;
    return n - Math.floor(n);
  };
  const noise = (x: number,y: number) => {
    const a = Math.floor(x), b = Math.floor(y);
    const u = ease(x-a), v = ease(y-b);
    return T.MathUtils.lerp(T.MathUtils.lerp(lattice(a,b),lattice(a+1,b),u),T.MathUtils.lerp(lattice(a,b+1),lattice(a+1,b+1),u),v);
  };
  const density = (x: number,y: number) => {
    let dome = 0;
    for (let k=0;k<5;k++) {
      const cx = -.65 + k*.32, cy = -.06 - lattice(k,3)*.35;
      dome = Math.max(dome, 1 - ((x-cx)/(.31+lattice(k,5)*.2))**2 - ((y-cy)/(.42+lattice(k,1)*.28))**2);
    }
    return dome * .72 + .46*noise(x*4,y*4) + .23*noise(x*9,y*8) + .13*noise(x*21,y*18);
  };
  for(let y=0;y<canvas.height;y++) for(let x=0;x<canvas.width;x++) {
    const u = 2*x/(canvas.width-1)-1, v = 2*y/(canvas.height-1)-1;
    const d = density(u,v);
    const lighting = T.MathUtils.clamp(.57 + (d-density(u-.045,v-.045))*1.4 - v*.32,0,1);
    const i = (y*canvas.width+x)*4;
    const edge = 1 - ease((Math.max(Math.abs(u),Math.abs(v))-.73)/.27);
    pixels.data[i] = 172 + lighting*83;
    pixels.data[i+1] = 188 + lighting*67;
    pixels.data[i+2] = 218 + lighting*37;
    pixels.data[i+3] = ease((d-.45)/.43) * edge * 248;
  }
  ctx.putImageData(pixels,0,0);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function Clouds({ motion }: { motion: MotionRef }) {
  const mobile = useThree(state => state.size.width < 720);
  const sprites = useRef<(T.Sprite | null)[]>([]);
  const textures = useMemo(() => [0,1,2,3].map(makeCloud),[]);
  useEffect(() => () => textures.forEach(texture => texture.dispose()),[textures]);
  const banks = useMemo(() => Array.from({length: mobile ? 23 : 39}, (_, index) => ({
    index,
    x: (index%2===0?-1:1) * (.8+(index*41%61)*.38),
    y: -6.6 + (index*43%49)*.29,
    depth: 4 + (index*29%81),
    width: 4.4 + (index*37%21)*.6,
  })),[mobile]);

  useFrame(({camera}) => {
    const {progress,distance,airTime} = motion.current;
    const emergence = 1 - .68*ease((progress-.68)/.29);
    const spread = mobile ? .57 : 1;
    for (const bank of banks) {
      const sprite = sprites.current[bank.index];
      if (!sprite) continue;
      // Fade at either end of the corridor so a cloud can wrap back to the horizon.
      const depth = 2 + T.MathUtils.euclideanModulo(bank.depth-distance,88);
      sprite.position.set(bank.x*spread + Math.sin(airTime*.18+bank.index)*.65,bank.y,camera.position.z-depth);
      sprite.scale.set(bank.width,bank.width*.56,1);
      sprite.material.opacity = (.41 + (bank.index%4)*.075) * ease((depth-2)/6)
        * (1-ease((depth-61)/29)) * emergence;
    }
  },-1);
  return banks.map(({index}) => <sprite key={index} ref={mesh => { sprites.current[index] = mesh; }}><spriteMaterial map={textures[index%textures.length]} transparent opacity={0} depthWrite={false} fog/></sprite>);
}

const streakCount = 36;

function Slipstream({ motion }: { motion: MotionRef }) {
  const streaks = useRef<T.LineSegments<T.BufferGeometry,T.LineBasicMaterial>>(null);
  const buffers = useMemo(()=>{
    const positions = new T.BufferAttribute(new Float32Array(streakCount*6),3);
    positions.setUsage(T.DynamicDrawUsage);
    const colors = new Float32Array(streakCount*8);
    for(let i=0;i<streakCount;i++) colors.set([1,1,1,0,1,1,1,.85],i*8);
    return {positions,colors:new T.BufferAttribute(colors,4)};
  },[]);

  useFrame(({camera,size})=>{
    const lines = streaks.current;
    if(!lines) return;
    const {progress,speed,airTime} = motion.current;
    const power = (ease(progress/.09)-ease((progress-.89)/.11))*(.38+.62*ease(speed/.29));
    lines.material.opacity = power*(size.width<720 ? .50 : .66);
    if(power<.003) return;
    lines.position.copy(camera.position);
    lines.quaternion.copy(camera.quaternion);
    const aspect = size.width/size.height;
    const positions = lines.geometry.getAttribute('position');
    for(let i=0;i<streakCount;i++) {
      const angle = i*2.39996;
      const distance = (i*.613+airTime*.23+progress*7)%1;
      const radius = .32 + 3.4*distance*distance;
      const length = (.18+1.43*distance*distance)*(.48+.52*power);
      const x = Math.cos(angle)*aspect, y = Math.sin(angle);
      positions.setXYZ(i*2,x*radius,y*radius+.12,-7.7);
      positions.setXYZ(i*2+1,x*(radius+length),y*(radius+length)+.12,-7.7);
    }
    positions.needsUpdate = true;
  },-1);

  return <lineSegments ref={streaks} frustumCulled={false}>
    <bufferGeometry>
      <primitive object={buffers.positions} attach="attributes-position"/>
      <primitive object={buffers.colors} attach="attributes-color"/>
    </bufferGeometry>
    <lineBasicMaterial color="#fff7eb" vertexColors transparent depthWrite={false} fog={false} opacity={0}/>
  </lineSegments>;
}

function ContextObserver({ onFailure }: Pick<Signals,'onFailure'>) {
  const { gl } = useThree();
  const failure = useRef(onFailure);
  useEffect(() => {
    const handleLoss = (event: Event) => {
      event.preventDefault();
      failure.current();
    };
    gl.domElement.addEventListener('webglcontextlost',handleLoss);
    return () => gl.domElement.removeEventListener('webglcontextlost',handleLoss);
  },[gl]);
  return null;
}

export default function FlightScene(props: Props) {
  const begin = useRef(props.onProgress);
  useEffect(() => {
    const manager = T.DefaultLoadingManager;
    const previous = manager.onProgress;
    manager.onProgress = (url, loaded, total) => {
      previous?.(url, loaded, total);
      begin.current(Math.round(loaded / total * 94));
    };
    return () => { manager.onProgress = previous; };
  },[]);
  return <SceneBoundary onFailure={props.onFailure}>
    <Canvas aria-hidden="true" frameloop={props.active ? 'always' : 'never'} dpr={[.85,1.5]} performance={{min:.55,debounce:350}} camera={{position:[0,.35,11.2],fov:39,near:.2,far:150}} gl={{alpha:true,antialias:true,powerPreference:'low-power'}}>
      <ContextObserver onFailure={props.onFailure}/>
      <AdaptiveDpr pixelated={false}/>
      <fog attach="fog" args={['#e0e9f5',16,82]}/>
      <hemisphereLight args={['#e7f3ff','#879dbb',1.6]}/>
      <directionalLight position={[-7,10,6]} intensity={2.65} color="#ffecd8"/>
      <directionalLight position={[4,-3,-5]} intensity={.45} color="#a6ceff"/>
      <Environment resolution={128}>
        <Lightformer position={[-3,5,0]} rotation={[Math.PI/2,0,0]} scale={[9,6,1]} intensity={2.4}/>
        <Lightformer position={[5,1,-3]} rotation={[0,Math.PI/2,0]} scale={[4,6,1]} intensity={1.3} color="#a6c3eb"/>
      </Environment>
      <FlightWorld progress={props.progress} onReady={props.onReady}/>
    </Canvas>
  </SceneBoundary>;
}
