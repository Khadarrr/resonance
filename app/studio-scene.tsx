"use client";

import {
  Center,
  ContactShadows,
  Environment,
  Gltf,
  Lightformer,
  MeshReflectorMaterial,
  OrbitControls,
  PerspectiveCamera,
  RoundedBox,
} from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, N8AO, SMAA } from "@react-three/postprocessing";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import type { Analyser } from "tone";

const PAD_COLORS = ["#c98570", "#a18f9d", "#82a58d", "#c5a16d"];
const MASONRY_BLOCK_COUNT = 156;
const SPECTRUM_COUNT = 25;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToMotionPreference(onChange: () => void) {
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeToMotionPreference,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

function createConcreteTexture() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const hash = (x: number, y: number) => {
    let value = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  };
  const valueNoise = (x: number, y: number, frequency: number) => {
    const scaledX = (x / size) * frequency;
    const scaledY = (y / size) * frequency;
    const x0 = Math.floor(scaledX);
    const y0 = Math.floor(scaledY);
    const tx = scaledX - x0;
    const ty = scaledY - y0;
    const smoothX = tx * tx * (3 - 2 * tx);
    const smoothY = ty * ty * (3 - 2 * ty);
    const a = THREE.MathUtils.lerp(hash(x0, y0), hash((x0 + 1) % frequency, y0), smoothX);
    const b = THREE.MathUtils.lerp(hash(x0, (y0 + 1) % frequency), hash((x0 + 1) % frequency, (y0 + 1) % frequency), smoothX);
    return THREE.MathUtils.lerp(a, b, smoothY);
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const aggregate = (valueNoise(x, y, 4) - 0.5) * 34;
      const mottling = (valueNoise(x, y, 24) - 0.5) * 24;
      const grain = (hash(x, y) - 0.5) * 12;
      const value = Math.max(0, Math.min(255, Math.round(218 + aggregate + mottling + grain)));
      const warmth = (valueNoise(x, y, 12) - 0.5) * 4;
      const offset = (y * size + x) * 4;
      data[offset] = Math.min(255, value + Math.round(warmth));
      data[offset + 1] = value;
      data[offset + 2] = Math.max(0, value - Math.round(warmth * 0.6));
      data[offset + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

type StudioSceneProps = {
  analyserRef: { current: Analyser | null };
  accent: string;
  activeStep: number;
  playing: boolean;
  soundCloudPlaying: boolean;
  soundCloudPositionRef: { current: number };
  onPadHit: (pad: number) => void;
};

function getSoundCloudPulse(positionSeconds: number, offset = 0) {
  const phase = ((positionSeconds * 2.08 + offset) % 1 + 1) % 1;
  return Math.pow(1 - phase, 2.2);
}

function Surface({
  position,
  size,
  color = "#484a49",
  radius = 0.05,
  map,
}: {
  position: [number, number, number];
  size: [number, number, number];
  color?: string;
  radius?: number;
  map?: THREE.Texture;
}) {
  return (
    <RoundedBox position={position} args={size} radius={radius} smoothness={3} castShadow receiveShadow>
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.018}
        roughness={0.92}
        metalness={0.06}
        map={map}
        roughnessMap={map}
        bumpMap={map}
        bumpScale={map ? 0.014 : 0}
      />
    </RoundedBox>
  );
}

function WarehouseSetDressing() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(() => setReady(true), 900);
    return () => window.clearTimeout(timeout);
  }, []);

  if (!ready) return null;

  return (
    <Suspense fallback={null}>
      <group>
        <Surface
          position={[-5.35, 0.36, -3.15]}
          size={[1.3, 0.78, 0.85]}
          color="#303535"
          radius={0.04}
        />
        <Center top position={[-5.35, 0.75, -3.15]} scale={40}>
          <Gltf src="/models/BoomBox.glb" castShadow receiveShadow />
        </Center>
        <Center top position={[5.85, 0, -3.2]} rotation={[0, -Math.PI / 2, 0]}>
          <Gltf src="/models/Bench_01.glb" castShadow receiveShadow />
        </Center>
      </group>
    </Suspense>
  );
}

function DanceFloor({
  accent,
  playing,
  soundCloudPlaying,
  soundCloudPositionRef,
}: Pick<StudioSceneProps, "accent" | "playing" | "soundCloudPlaying" | "soundCloudPositionRef">) {
  const platformMaterial = useRef<THREE.MeshStandardMaterial>(null);
  const poleLight = useRef<THREE.PointLight>(null);
  const reducedMotion = usePrefersReducedMotion();

  useFrame(({ clock }) => {
    const position = soundCloudPlaying ? soundCloudPositionRef.current : clock.elapsedTime * 0.58;
    const pulse = playing && !reducedMotion ? getSoundCloudPulse(position) : 0;
    if (platformMaterial.current) platformMaterial.current.emissiveIntensity = 0.08 + pulse * 0.9;
    if (poleLight.current) poleLight.current.intensity = 1.4 + pulse * 3.2;
  });

  return (
    <group position={[0, 0, 0]}>
      <mesh position={[0, 0.07, 0]} receiveShadow>
        <cylinderGeometry args={[1.18, 1.24, 0.14, 48]} />
        <meshStandardMaterial color="#292d2e" roughness={0.48} metalness={0.6} />
      </mesh>
      <mesh position={[0, 0.145, 0]}>
        <torusGeometry args={[1.08, 0.025, 8, 48]} />
        <meshStandardMaterial
          ref={platformMaterial}
          color={accent}
          emissive={accent}
          emissiveIntensity={0.08}
          toneMapped={false}
          roughness={0.28}
          metalness={0.52}
        />
      </mesh>
      <mesh position={[0, 1.78, 0]} castShadow>
        <cylinderGeometry args={[0.038, 0.045, 3.2, 24]} />
        <meshStandardMaterial color="#a8b4b1" metalness={0.94} roughness={0.18} />
      </mesh>
      <mesh position={[0, 3.4, 0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.07, 24]} />
        <meshStandardMaterial color="#454b4b" metalness={0.82} roughness={0.3} />
      </mesh>
      <pointLight ref={poleLight} position={[0, 2.2, 0]} color={accent} intensity={0} distance={5} />
    </group>
  );
}

function StudioPad({
  index,
  position,
  playing,
  soundCloudPlaying,
  soundCloudPositionRef,
  activeStep,
  onHit,
}: {
  index: number;
  position: [number, number, number];
  playing: boolean;
  soundCloudPlaying: boolean;
  soundCloudPositionRef: { current: number };
  activeStep: number;
  onHit: (pad: number) => void;
}) {
  const accent = PAD_COLORS[Math.floor(index / 4)];
  const topMaterial = useRef<THREE.MeshStandardMaterial>(null);
  const hitUntil = useRef(0);

  useFrame(({ clock }) => {
    if (!topMaterial.current) return;
    const soundCloudStep = Math.floor(soundCloudPositionRef.current * 8.32) % 16;
    const isCurrent = (playing && activeStep % 16 === index) || (soundCloudPlaying && soundCloudStep === index);
    const impact = Math.max(0, Math.min(1, (hitUntil.current - performance.now() / 1000) / 0.18));
    const pulse = isCurrent ? 0.55 + Math.sin(clock.elapsedTime * 14) * 0.18 : 0.13 + impact * 0.95;
    topMaterial.current.emissiveIntensity = pulse;
  });

  return (
    <group
      position={position}
      onClick={(event) => {
        event.stopPropagation();
        hitUntil.current = performance.now() / 1000 + 0.18;
        onHit(index);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "";
      }}
    >
      <RoundedBox
        position={[0, 0, 0]}
        args={[0.53, 0.09, 0.38]}
        radius={0.045}
        smoothness={3}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <meshStandardMaterial color="#302d28" roughness={0.62} metalness={0.16} />
      </RoundedBox>
      <RoundedBox position={[0, 0.052, 0]} args={[0.45, 0.035, 0.3]} radius={0.035} smoothness={3}>
        <meshStandardMaterial
          ref={topMaterial}
          color={accent}
          emissive={accent}
          emissiveIntensity={0.13}
          roughness={0.34}
          metalness={0.12}
        />
      </RoundedBox>
      <mesh position={[0, 0.075, 0]}>
        <circleGeometry args={[0.023, 16]} />
        <meshBasicMaterial color="#fff4d8" toneMapped={false} />
      </mesh>
    </group>
  );
}

function ConcreteMasonry({ map }: { map: THREE.Texture }) {
  const blocks = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = blocks.current;
    if (!mesh) return;

    const block = new THREE.Object3D();
    const blockTones = ["#858782", "#969790", "#7a7f7d", "#a2a097"].map((tone) => new THREE.Color(tone));
    let index = 0;
    const placeBlock = (x: number, y: number, z: number, rotationY: number, row: number, column: number) => {
      block.position.set(x, y, z);
      block.rotation.set(0, rotationY, 0);
      block.scale.set(1.27, 0.82, 0.07);
      block.updateMatrix();
      mesh.setMatrixAt(index, block.matrix);
      mesh.setColorAt(index, blockTones[(row * 7 + column * 3) % blockTones.length]);
      index += 1;
    };

    for (let row = 0; row < 6; row += 1) {
      const startX = row % 2 === 0 ? -6.075 : -6.75;
      for (let column = 0; column < 10; column += 1) {
        placeBlock(startX + column * 1.35, 0.42 + row * 0.92, -5.235, 0, row, column);
      }
    }

    for (const side of [-1, 1]) {
      for (let row = 0; row < 6; row += 1) {
        for (let column = 0; column < 8; column += 1) {
          placeBlock(side * 6.47, 0.42 + row * 0.92, -4.725 + column * 1.35, Math.PI / 2, row + 2, column + (side + 1) * 4);
        }
      }
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);

  return (
    <instancedMesh ref={blocks} args={[undefined, undefined, MASONRY_BLOCK_COUNT]} castShadow receiveShadow>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial
        color="#ffffff"
        roughness={0.96}
        metalness={0.02}
        map={map}
        roughnessMap={map}
        bumpMap={map}
        bumpScale={0.024}
      />
    </instancedMesh>
  );
}

const CITY_BUILDINGS = [
  { x: -0.56, width: 0.17, height: 0.48 },
  { x: -0.36, width: 0.23, height: 0.82 },
  { x: -0.11, width: 0.18, height: 0.6 },
  { x: 0.1, width: 0.27, height: 1.02 },
  { x: 0.39, width: 0.19, height: 0.72 },
  { x: 0.59, width: 0.12, height: 0.43 },
];

function WarehouseWindow({ accent }: { accent: string }) {
  return (
    <>
      <mesh position={[0, 0, 0.052]}>
        <planeGeometry args={[1.36, 2.52]} />
        <meshBasicMaterial color="#26343b" />
      </mesh>
      <mesh position={[0, 0.67, 0.053]}>
        <planeGeometry args={[1.34, 1.18]} />
        <meshBasicMaterial color="#748187" transparent opacity={0.16} depthWrite={false} />
      </mesh>
      {CITY_BUILDINGS.map((building, buildingIndex) => (
        <group key={building.x}>
          <mesh position={[building.x, -1.25 + building.height / 2, 0.057]}>
            <planeGeometry args={[building.width, building.height]} />
            <meshBasicMaterial color={buildingIndex % 2 === 0 ? "#1b252a" : "#202a2e"} />
          </mesh>
          {Array.from({ length: 3 }, (_, floor) =>
            Array.from({ length: building.width > 0.2 ? 2 : 1 }, (_, column) => {
              const isLit = (buildingIndex * 3 + floor * 5 + column) % 3 !== 1;
              if (!isLit) return null;
              const columns = building.width > 0.2 ? 2 : 1;
              const x = building.x + (column - (columns - 1) / 2) * 0.075;
              const y = -1.18 + (floor + 0.6) * (building.height / 4);
              return (
                <mesh key={`${floor}-${column}`} position={[x, y, 0.061]}>
                  <planeGeometry args={[0.022, 0.032]} />
                  <meshBasicMaterial
                    color={(floor + buildingIndex) % 4 === 0 ? accent : "#c99b61"}
                    toneMapped={false}
                  />
                </mesh>
              );
            }),
          )}
        </group>
      ))}
      <mesh position={[0.47, -0.13, 0.062]}>
        <boxGeometry args={[0.31, 0.014, 0.012]} />
        <meshBasicMaterial color="#536066" />
      </mesh>
      <mesh position={[0.52, -0.48, 0.062]}>
        <boxGeometry args={[0.016, 0.7, 0.012]} />
        <meshBasicMaterial color="#536066" />
      </mesh>
      <mesh position={[0.1, -0.21, 0.064]}>
        <sphereGeometry args={[0.018, 8, 6]} />
        <meshBasicMaterial color="#c85e47" toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.076]}>
        <planeGeometry args={[1.32, 2.48]} />
        <meshPhysicalMaterial
          color="#a6b8b4"
          metalness={0.28}
          roughness={0.16}
          clearcoat={1}
          clearcoatRoughness={0.12}
          transparent
          opacity={0.2}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}

function PadTable({
  accent,
  activeStep,
  playing,
  soundCloudPlaying,
  soundCloudPositionRef,
  onPadHit,
}: Pick<StudioSceneProps, "accent" | "activeStep" | "playing" | "soundCloudPlaying" | "soundCloudPositionRef" | "onPadHit">) {
  return (
    <group>
      <Surface position={[0, 0.78, 0.7]} size={[3.15, 0.2, 2.45]} color="#3a342d" radius={0.12} />
      {[-1.28, 1.28].flatMap((x) =>
        [-0.26, 1.58].map((z) => (
          <Surface key={`${x}-${z}`} position={[x, 0.36, z]} size={[0.16, 0.76, 0.16]} color="#292621" radius={0.045} />
        )),
      )}
      <Surface position={[0, 0.89, 0.7]} size={[2.85, 0.06, 2.16]} color="#292722" radius={0.08} />
      {Array.from({ length: 16 }, (_, index) => {
        const row = Math.floor(index / 4);
        const column = index % 4;
        return (
          <StudioPad
            key={index}
            index={index}
            position={[-0.93 + column * 0.62, 0.97, 0.16 + row * 0.38]}
            playing={playing}
            soundCloudPlaying={soundCloudPlaying}
            soundCloudPositionRef={soundCloudPositionRef}
            activeStep={activeStep}
            onHit={onPadHit}
          />
        );
      })}
      <mesh position={[0, 0.936, -0.32]}>
        <boxGeometry args={[0.9, 0.018, 0.025]} />
        <meshBasicMaterial color={accent} toneMapped={false} />
      </mesh>
    </group>
  );
}

function DeckPlatter({
  position,
  radius,
  accent,
  playing,
  padIndex,
  onPadHit,
}: {
  position: [number, number, number];
  radius: number;
  accent: string;
  playing: boolean;
  padIndex: number;
  onPadHit: (pad: number) => void;
}) {
  const record = useRef<THREE.Group>(null);
  const reducedMotion = usePrefersReducedMotion();

  useFrame((_, delta) => {
    if (record.current && playing && !reducedMotion) {
      record.current.rotation.y = (record.current.rotation.y + delta * 2.8) % (Math.PI * 2);
    }
  });

  return (
    <group
      position={position}
      onClick={(event) => {
        event.stopPropagation();
        onPadHit(padIndex);
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "";
      }}
    >
      <mesh position={[0, 0.012, 0]}>
        <cylinderGeometry args={[radius + 0.035, radius + 0.035, 0.045, 48]} />
        <meshStandardMaterial color="#202426" roughness={0.42} metalness={0.76} />
      </mesh>
      <group ref={record} position={[0, 0.04, 0]}>
        <mesh>
          <cylinderGeometry args={[radius, radius, 0.018, 48]} />
          <meshStandardMaterial color="#111516" roughness={0.68} metalness={0.24} />
        </mesh>
        {[0.3, 0.37, 0.44].map((ring) => (
          <mesh key={ring} position={[0, 0.011, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[radius * ring, 0.003, 5, 48]} />
            <meshStandardMaterial color="#343839" roughness={0.82} metalness={0.18} />
          </mesh>
        ))}
        {Array.from({ length: 16 }, (_, index) => {
          const angle = (index / 16) * Math.PI * 2;
          const tickRadius = radius * 0.84;
          return (
            <mesh
              key={index}
              position={[Math.cos(angle) * tickRadius, 0.011, Math.sin(angle) * tickRadius]}
              rotation={[0, -angle, 0]}
            >
              <boxGeometry args={[index % 4 === 0 ? 0.015 : 0.007, 0.003, 0.035]} />
              <meshBasicMaterial color="#929895" />
            </mesh>
          );
        })}
        <mesh position={[0, 0.012, 0]}>
          <cylinderGeometry args={[radius * 0.24, radius * 0.24, 0.008, 32]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={playing ? 0.32 : 0.08} roughness={0.38} />
        </mesh>
        <mesh position={[0, 0.019, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.012, 16]} />
          <meshStandardMaterial color="#d1c6a9" metalness={0.78} roughness={0.28} />
        </mesh>
      </group>
    </group>
  );
}

function SynthAltar({
  accent,
  playing,
  onPadHit,
}: Pick<StudioSceneProps, "accent" | "playing" | "onPadHit">) {
  return (
    <group position={[-3.4, 0, 0.55]} rotation={[0, 0.08, 0]}>
      <Surface position={[0, 0.94, 0]} size={[2.45, 0.16, 2.12]} color="#35393a" radius={0.035} />
      <Surface position={[0, 1.04, -0.53]} size={[2.24, 0.06, 0.76]} color="#24292a" radius={0.018} />
      <DeckPlatter position={[-0.48, 1.055, 0.22]} radius={0.49} accent={accent} playing={playing} padIndex={0} onPadHit={onPadHit} />
      <RoundedBox position={[0.66, 1.09, -0.53]} args={[0.62, 0.022, 0.31]} radius={0.015}>
        <meshStandardMaterial color="#101d1c" emissive="#173c35" emissiveIntensity={0.35} roughness={0.28} />
      </RoundedBox>
      <mesh position={[0.66, 1.103, -0.51]}>
        <planeGeometry args={[0.52, 0.21]} />
        <meshBasicMaterial color="#1a332e" />
      </mesh>
      {Array.from({ length: 10 }, (_, index) => (
        <mesh key={index} position={[0.43 + index * 0.05, 1.108, -0.51]}>
          <boxGeometry args={[0.018, 0.025 + ((index * 7) % 4) * 0.025, 0.006]} />
          <meshBasicMaterial color={index % 3 === 0 ? accent : "#9bc5a8"} toneMapped={false} />
        </mesh>
      ))}
      {[-0.55, -0.18, 0.19, 0.56].map((x, index) => (
        <group key={x} position={[x + 0.63, 1.12, -0.12]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.058, 0.065, 0.055, 24]} />
            <meshStandardMaterial color="#747b79" metalness={0.72} roughness={0.34} />
          </mesh>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[0.008, 0.018, 0.008]} />
            <meshBasicMaterial color={index === 0 ? accent : "#d0c8b7"} />
          </mesh>
        </group>
      ))}
      <mesh position={[1.02, 1.075, 0.34]}>
        <boxGeometry args={[0.025, 0.012, 0.54]} />
        <meshStandardMaterial color="#111516" />
      </mesh>
      <mesh position={[1.02, 1.09, 0.4]}>
        <boxGeometry args={[0.1, 0.055, 0.09]} />
        <meshStandardMaterial color="#c0c4bd" roughness={0.42} metalness={0.38} />
      </mesh>
      {Array.from({ length: 3 }, (_, index) => (
        <group
          key={index}
          position={[0.3 + index * 0.38, 1.07, 0.78]}
          onClick={(event) => {
            event.stopPropagation();
            onPadHit(index === 0 ? 0 : index === 1 ? 4 : 8);
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <mesh>
            <cylinderGeometry args={[0.075, 0.075, 0.045, 20]} />
            <meshStandardMaterial color={index === 0 ? accent : "#6b7371"} metalness={0.52} roughness={0.42} />
          </mesh>
          <mesh position={[0, 0.027, 0]}>
            <cylinderGeometry args={[0.018, 0.018, 0.008, 12]} />
            <meshBasicMaterial color="#e2ddd0" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function MixerTower({
  accent,
  playing,
  soundCloudPlaying,
  soundCloudPositionRef,
  onPadHit,
}: Pick<StudioSceneProps, "accent" | "playing" | "soundCloudPlaying" | "soundCloudPositionRef" | "onPadHit">) {
  const meterMaterials = useRef<Array<THREE.MeshBasicMaterial | null>>(Array(24).fill(null));

  useFrame(({ clock }) => {
    for (let index = 0; index < meterMaterials.current.length; index += 1) {
      const material = meterMaterials.current[index];
      if (!material) continue;
      const channel = Math.floor(index / 6);
      const bar = index % 6;
      const soundCloudLevel = Math.floor(
        getSoundCloudPulse(soundCloudPositionRef.current, channel * 0.19) * 6,
      );
      const level = soundCloudPlaying
        ? soundCloudLevel
        : playing
          ? (Math.sin(clock.elapsedTime * 6 + channel * 1.7) + 1) * 2.5
          : 0;
      material.opacity = (playing || soundCloudPlaying) && bar <= level ? 1 : 0.16;
    }
  });

  return (
    <group position={[3.37, 0, 0.58]} rotation={[0, -0.08, 0]}>
      <Surface position={[0, 0.94, 0]} size={[2.8, 0.16, 2.12]} color="#35393a" radius={0.035} />
      <Surface position={[0.32, 1.04, -0.54]} size={[2.16, 0.06, 0.74]} color="#24292a" radius={0.018} />
      <DeckPlatter position={[-0.88, 1.055, 0.28]} radius={0.4} accent={accent} playing={playing || soundCloudPlaying} padIndex={12} onPadHit={onPadHit} />
      {Array.from({ length: 4 }, (_, channel) => (
        <group
          key={channel}
          position={[-0.06 + channel * 0.37, 0, 0]}
          onClick={(event) => {
            event.stopPropagation();
            onPadHit(channel * 4);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerOver={(event) => {
            event.stopPropagation();
            document.body.style.cursor = "pointer";
          }}
          onPointerOut={() => {
            document.body.style.cursor = "";
          }}
        >
          <mesh position={[0, 1.04, -0.06]}>
            <boxGeometry args={[0.055, 0.018, 0.88]} />
            <meshStandardMaterial color="#211f1b" />
          </mesh>
          <mesh position={[0, 1.055, 0.13 + (channel % 2) * 0.14]}>
            <boxGeometry args={[0.14, 0.07, 0.11]} />
            <meshStandardMaterial color={channel === 3 ? accent : "#857b6c"} metalness={0.25} roughness={0.48} />
          </mesh>
          <mesh position={[0, 1.055, -0.52]}>
            <sphereGeometry args={[0.035, 12, 8]} />
            <meshBasicMaterial color={channel === 0 ? accent : "#8a8b8e"} />
          </mesh>
        </group>
      ))}
      {Array.from({ length: 4 }, (_, channel) => (
        <group key={`meter-${channel}`}>
          {Array.from({ length: 6 }, (_, index) => (
            <mesh key={index} position={[0.05 + channel * 0.37, 1.03 + index * 0.075, -0.61]}>
              <boxGeometry args={[0.035, 0.047, 0.04]} />
              <meshBasicMaterial
                ref={(material) => {
                  meterMaterials.current[channel * 6 + index] = material;
                }}
                color={index > 4 ? "#d85843" : index > 2 ? "#d3a45d" : "#73a986"}
                transparent
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function SpectrumWall({
  accent,
  activeStep,
  playing,
  soundCloudPlaying,
  soundCloudPositionRef,
  analyserRef,
}: Pick<StudioSceneProps, "accent" | "activeStep" | "playing" | "soundCloudPlaying" | "soundCloudPositionRef" | "analyserRef">) {
  const bars = useRef<THREE.InstancedMesh>(null);
  const object = useMemo(() => new THREE.Object3D(), []);
  const reducedMotion = usePrefersReducedMotion();
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 0.34,
        roughness: 0.3,
      }),
    [accent],
  );

  useFrame(({ clock }) => {
    if (!bars.current) return;
    const spectrum = playing ? analyserRef.current?.getValue() : null;
    const frequencies = spectrum instanceof Float32Array ? spectrum : null;
    for (let index = 0; index < SPECTRUM_COUNT; index += 1) {
      const bin = frequencies
        ? Math.min(frequencies.length - 1, Math.floor((index * frequencies.length) / SPECTRUM_COUNT))
        : 0;
      const toneLevel = frequencies ? Math.max(0, (frequencies[bin] + 72) / 72) : 0;
      const soundCloudLevel = soundCloudPlaying
        ? getSoundCloudPulse(soundCloudPositionRef.current, index * 0.11) * 0.72
        : 0;
      const level = Math.max(toneLevel, soundCloudLevel);
      const idle = Math.max(0, Math.sin(clock.elapsedTime * 0.6 + index * 0.47)) * 0.08;
      const kick = !reducedMotion && index % 4 === activeStep % 4 ? 0.18 : 0;
      const height = 0.16 + (reducedMotion ? 0 : level * 1.05) + idle + kick;
      object.position.set(-4.3 + index * 0.36, 4.58 + height / 2, 0.08);
      object.scale.set(0.065, height, 0.055);
      object.updateMatrix();
      bars.current.setMatrixAt(index, object.matrix);
    }
    bars.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={bars} args={[undefined, material, SPECTRUM_COUNT]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
    </instancedMesh>
  );
}

function ResponsiveCamera() {
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);
  const size = useThree((state) => state.size);

  useEffect(() => {
    const camera = cameraRef.current;
    if (!camera) return;
    const portrait = size.width / size.height < 0.95;
    const targetHeight = portrait ? 2.4 : 2.2;
    camera.position.set(0, portrait ? 5.8 : 5.5, portrait ? 10.8 : 9.6);
    camera.fov = 40;
    camera.lookAt(0, targetHeight, 0);
    camera.updateProjectionMatrix();
  }, [size.height, size.width]);

  return <PerspectiveCamera ref={cameraRef} makeDefault position={[0, 5.5, 9.6]} fov={38} />;
}

function ReactiveRoomLights({
  accent,
  analyserRef,
  playing,
  soundCloudPlaying,
  soundCloudPositionRef,
}: Pick<StudioSceneProps, "accent" | "analyserRef" | "playing" | "soundCloudPlaying" | "soundCloudPositionRef">) {
  const accentLight = useRef<THREE.PointLight>(null);
  const warmLight = useRef<THREE.PointLight>(null);
  const leftLight = useRef<THREE.PointLight>(null);
  const rightLight = useRef<THREE.PointLight>(null);
  const sweepLight = useRef<THREE.PointLight>(null);
  const sweepTarget = useMemo(() => new THREE.Vector3(), []);
  const reducedMotion = usePrefersReducedMotion();

  useFrame(({ clock }, delta) => {
    let toneLevel = 0;
    const spectrum = playing ? analyserRef.current?.getValue() : null;
    if (spectrum instanceof Float32Array) {
      const bassBins = Math.min(12, spectrum.length);
      for (let index = 0; index < bassBins; index += 1) {
        toneLevel += Math.max(0, Math.min(1, (spectrum[index] + 82) / 72));
      }
      toneLevel /= bassBins || 1;
    }

    const position = soundCloudPlaying ? soundCloudPositionRef.current : clock.elapsedTime;
    const soundCloudLevel = soundCloudPlaying ? getSoundCloudPulse(position) : 0;
    const activity = reducedMotion ? 0 : Math.max(toneLevel, soundCloudLevel);
    const leftPulse = soundCloudPlaying ? getSoundCloudPulse(position, 0.31) : toneLevel;
    const rightPulse = soundCloudPlaying ? getSoundCloudPulse(position, 0.63) : toneLevel;

    if (accentLight.current) accentLight.current.intensity = 0.12 + activity * 8.5;
    if (warmLight.current) warmLight.current.intensity = 0.08 + (reducedMotion ? 0 : Math.max(toneLevel, rightPulse)) * 5.5;
    if (leftLight.current) leftLight.current.intensity = 0.04 + (reducedMotion ? 0 : Math.max(toneLevel, leftPulse)) * 5.2;
    if (rightLight.current) rightLight.current.intensity = 0.04 + (reducedMotion ? 0 : Math.max(toneLevel, rightPulse)) * 5.8;

    if (sweepLight.current) {
      const sweep = soundCloudPlaying ? position : clock.elapsedTime;
      sweepTarget.set(
        Math.sin(sweep * 0.34) * 4.8,
        2.1 + Math.sin(sweep * 0.61) * 0.8,
        Math.cos(sweep * 0.27) * 3.6,
      );
      sweepLight.current.position.lerp(sweepTarget, 1 - Math.exp(-delta * 3));
      sweepLight.current.intensity = reducedMotion
        ? 0
        : soundCloudPlaying
          ? 0.15 + soundCloudLevel * 9
          : playing
            ? 0.15 + toneLevel * 6
            : 0;
      sweepLight.current.color.setHSL(0.48 + Math.sin(sweep * 0.11) * 0.11, 0.62, 0.55);
    }
  });

  return (
    <>
      <pointLight ref={accentLight} position={[0, 3.2, -3.8]} intensity={0.12} color={accent} distance={12} />
      <pointLight ref={warmLight} position={[0, 5.1, 3]} intensity={0.08} color="#d4b17b" distance={14} />
      <pointLight ref={leftLight} position={[-3.4, 2.7, 1.6]} intensity={0.04} color="#c98570" distance={5} />
      <pointLight ref={rightLight} position={[3.4, 2.8, 1.4]} intensity={0.04} color="#8da79b" distance={5} />
      <pointLight ref={sweepLight} position={[0, 2.1, 3.6]} intensity={0} color="#64c8c0" distance={8} />
    </>
  );
}

function Room({
  accent,
  activeStep,
  playing,
  soundCloudPlaying,
  soundCloudPositionRef,
  onPadHit,
  analyserRef,
}: StudioSceneProps) {
  const compact = useThree((state) => state.size.width / state.size.height < 0.95);
  const targetHeight = compact ? 2.4 : 2.2;
  const concreteMap = useMemo(() => createConcreteTexture(), []);
  const floorMap = useMemo(() => {
    const map = concreteMap.clone();
    map.repeat.set(8, 7);
    map.needsUpdate = true;
    return map;
  }, [concreteMap]);

  return (
    <>
      <color attach="background" args={["#131516"]} />
      <fog attach="fog" args={["#131516", 14, 30]} />
      <hemisphereLight args={["#d7dcda", "#17191b", 0.42]} />
      <ambientLight intensity={0.22} />
      <directionalLight position={[-4, 8, 5]} intensity={0.72} color="#d7d4cb" />
      <ReactiveRoomLights
        accent={accent}
        analyserRef={analyserRef}
        playing={playing}
        soundCloudPlaying={soundCloudPlaying}
        soundCloudPositionRef={soundCloudPositionRef}
      />
      <Suspense fallback={null}>
        <Environment
          files="/environments/warehouse.hdr"
          background={false}
          environmentIntensity={0.12}
          frames={1}
          resolution={128}
        >
          <Lightformer position={[0, 5.4, -1.5]} scale={[8, 2.5, 1]} intensity={1.1} color="#e2d9c6" />
          <Lightformer position={[-5, 2.4, 1]} scale={[3, 2, 1]} intensity={0.7} color={accent} />
          <Lightformer position={[5, 3, -1]} scale={[3, 2, 1]} intensity={0.55} color="#8da79b" />
        </Environment>
      </Suspense>
      <ResponsiveCamera />
      <OrbitControls
        makeDefault
        target={[0, targetHeight, 0]}
        enableDamping
        dampingFactor={0.08}
        minDistance={5.5}
        maxDistance={18}
        minAzimuthAngle={-0.62}
        maxAzimuthAngle={0.62}
        minPolarAngle={0.25}
        maxPolarAngle={Math.PI / 2 - 0.04}
      />

      <Surface position={[0, -0.18, 0]} size={[13.4, 0.3, 11]} color="#414445" radius={0.025} map={concreteMap} />
      <Surface position={[0, 2.8, -5.38]} size={[13.4, 5.9, 0.24]} color="#626463" radius={0.02} map={concreteMap} />
      <Surface position={[-6.58, 2.78, 0]} size={[0.22, 5.8, 10.9]} color="#4a4d4e" radius={0.02} map={concreteMap} />
      <Surface position={[6.58, 2.78, 0]} size={[0.22, 5.8, 10.9]} color="#4a4d4e" radius={0.02} map={concreteMap} />
      <Surface position={[0, 5.82, 0]} size={[13.4, 0.24, 11]} color="#303435" radius={0.02} map={concreteMap} />
      <ConcreteMasonry map={concreteMap} />
      <WarehouseSetDressing />
      {[-3.1, 0, 3.1].map((x) => (
        <Surface
          key={`pier-${x}`}
          position={[x, 2.8, -5.13]}
          size={[0.25, 5.6, 0.18]}
          color="#4a4e4b"
          radius={0.012}
          map={concreteMap}
        />
      ))}
      {[-3.1, 0, 3.1].flatMap((x) =>
        [1.05, 2.8, 4.55].map((y) => (
          <mesh
            key={`form-tie-${x}-${y}`}
            position={[x, y, -5.03]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[0.03, 0.03, 0.018, 12]} />
            <meshStandardMaterial color="#292e2d" roughness={0.94} metalness={0.12} />
          </mesh>
        )),
      )}
      {[-1.8, 1.8].map((x) => (
        <group key={`window-reveal-${x}`}>
          <Surface position={[x, 4.22, -5.11]} size={[2.38, 0.28, 0.18]} color="#4d514f" radius={0.012} map={concreteMap} />
          <Surface position={[x, 1.22, -5.11]} size={[2.38, 0.28, 0.18]} color="#4d514f" radius={0.012} map={concreteMap} />
        </group>
      ))}
      <mesh position={[0, -0.024, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[13, 10.6]} />
        <MeshReflectorMaterial
          resolution={compact ? 128 : 256}
          blur={compact ? [48, 24] : [96, 48]}
          mirror={0.1}
          mixBlur={0.88}
          mixStrength={0.22}
          roughness={0.78}
          metalness={0.1}
          color="#5b605e"
          map={floorMap}
          roughnessMap={floorMap}
          bumpMap={floorMap}
          bumpScale={0.022}
          depthScale={0.12}
          minDepthThreshold={0.8}
          maxDepthThreshold={1.2}
        />
      </mesh>

      {[-4.8, -1.6, 1.6, 4.8].map((x) => (
        <mesh key={x} position={[x, -0.021, 0]}>
          <boxGeometry args={[0.018, 0.006, 10.7]} />
          <meshStandardMaterial color="#2a2d2e" roughness={0.96} />
        </mesh>
      ))}
      {[-4, 0, 4].map((z) => (
        <mesh key={z} position={[0, -0.021, z]}>
          <boxGeometry args={[13.1, 0.006, 0.018]} />
          <meshStandardMaterial color="#2a2d2e" roughness={0.96} />
        </mesh>
      ))}

      {[-3, -0.6, 1.8, 4.2].map((z) => (
        <mesh key={`ceiling-panel-${z}`} position={[0, 5.675, z]} castShadow receiveShadow>
          <boxGeometry args={[13, 0.05, 2.24]} />
          <meshStandardMaterial
            color="#424745"
            roughness={0.96}
            metalness={0.03}
            map={concreteMap}
            roughnessMap={concreteMap}
            bumpMap={concreteMap}
            bumpScale={0.035}
          />
        </mesh>
      ))}
      {[-4.8, 0, 4.8].map((x) => (
        <group key={x}>
          <mesh position={[x, 5.48, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.08, 0.22, 10.55]} />
            <meshStandardMaterial color="#343a3a" roughness={0.72} metalness={0.58} />
          </mesh>
          {[5.62, 5.34].map((y) => (
            <mesh key={y} position={[x, y, 0]} castShadow>
              <boxGeometry args={[0.24, 0.04, 10.55]} />
              <meshStandardMaterial color="#292e2f" roughness={0.72} metalness={0.58} />
            </mesh>
          ))}
          <mesh position={[x, 5.31, 0]}>
            <boxGeometry args={[0.045, 0.014, 8.6]} />
            <meshBasicMaterial color="#c9cbc5" toneMapped={false} />
          </mesh>
        </group>
      ))}
      {[-4.2, -1.8, 0.6, 3].map((z) => (
        <group key={`ceiling-girder-${z}`}>
          <mesh position={[0, 5.59, z]} castShadow receiveShadow>
            <boxGeometry args={[13.1, 0.1, 0.08]} />
            <meshStandardMaterial color="#383e3d" roughness={0.8} metalness={0.52} />
          </mesh>
          {[5.65, 5.52].map((y) => (
            <mesh key={y} position={[0, y, z]} castShadow>
              <boxGeometry args={[13.1, 0.035, 0.24]} />
              <meshStandardMaterial color="#303635" roughness={0.78} metalness={0.55} />
            </mesh>
          ))}
        </group>
      ))}
      <group position={[2.4, 0, 0]}>
        <mesh position={[0, 5.42, 0]}>
          <boxGeometry args={[0.46, 0.025, 10.1]} />
          <meshStandardMaterial color="#414848" roughness={0.66} metalness={0.64} />
        </mesh>
        {[-0.21, 0.21].map((x) => (
          <mesh key={x} position={[x, 5.49, 0]}>
            <boxGeometry args={[0.025, 0.14, 10.1]} />
            <meshStandardMaterial color="#414848" roughness={0.66} metalness={0.64} />
          </mesh>
        ))}
        {[-0.12, 0, 0.12].map((x, index) => (
          <mesh key={x} position={[x, 5.47, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 9.8, 8]} />
            <meshStandardMaterial
              color={["#b7865d", "#555f61", "#8d9b8a"][index]}
              roughness={0.52}
              metalness={0.38}
            />
          </mesh>
        ))}
      </group>
      {[-5.45, 5.45].map((x) => (
        <mesh key={`ceiling-conduit-${x}`} position={[x, 5.43, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.032, 0.032, 10.2, 10]} />
          <meshStandardMaterial color="#4d5453" roughness={0.58} metalness={0.72} />
        </mesh>
      ))}
      {[-4.2, -1.4, 1.4, 4.2].map((x, index) => (
        <group key={`pendant-${x}`}>
            <mesh position={[x, 5.42, -1.8]}>
              <cylinderGeometry args={[0.012, 0.012, 0.4, 8]} />
              <meshStandardMaterial color="#292e2d" roughness={0.76} metalness={0.68} />
            </mesh>
            <mesh position={[x, 5.13, -1.8]}>
              <boxGeometry args={[1.12, 0.12, 0.3]} />
              <meshStandardMaterial color="#292e2d" roughness={0.7} metalness={0.62} />
            </mesh>
            <mesh position={[x, 5.075, -1.66]} rotation={[Math.PI / 4, 0, 0]}>
              <boxGeometry args={[0.88, 0.012, 0.16]} />
              <meshBasicMaterial color="#f1d8a8" toneMapped={false} />
            </mesh>
            <pointLight
              position={[x, 4.98, -1.8]}
              intensity={0.65}
              color={index % 2 === 0 ? "#e2c99a" : "#c98570"}
              distance={4.5}
            />
        </group>
      ))}
      {[-5.9, 5.9].map((x) => (
        <mesh key={x} position={[x, 2.78, -5.08]} castShadow receiveShadow>
          <boxGeometry args={[0.28, 5.75, 0.38]} />
          <meshStandardMaterial color="#515555" roughness={0.93} metalness={0.04} />
        </mesh>
      ))}

      <group position={[0, 0, -5.22]}>
        <Surface position={[-1.8, 2.8, 0]} size={[2.5, 3.65, 0.05]} color="#515554" radius={0.015} map={concreteMap} />
        <Surface position={[1.8, 2.8, 0]} size={[2.5, 3.65, 0.05]} color="#515554" radius={0.015} map={concreteMap} />
        <Surface position={[0, 4.65, 0]} size={[4.2, 0.065, 0.04]} color={accent} radius={0.01} />
        <Surface position={[0, 1.04, 0]} size={[10.2, 0.035, 0.04]} color="#282c2d" radius={0.005} />
        {[-4.7, -4.32, 4.32, 4.7].map((x) => (
          <mesh key={x} position={[x, 2.8, -0.04]}>
            <boxGeometry args={[0.025, 3.2, 0.025]} />
            <meshStandardMaterial color="#313536" roughness={0.68} metalness={0.55} />
          </mesh>
        ))}
        {[-1, 1].map((x) => (
          <group key={x} position={[x * 1.8, 2.72, -0.02]}>
            <RoundedBox args={[1.55, 2.72, 0.07]} radius={0.015}>
              <meshStandardMaterial color="#333839" roughness={0.58} metalness={0.58} />
            </RoundedBox>
            <WarehouseWindow accent={accent} />
            {[-0.68, -0.42, 0.42, 0.68].map((x) => (
              <mesh key={x} position={[x, 0, 0.06]}>
                <boxGeometry args={[x === -0.68 || x === 0.68 ? 0.055 : 0.035, 2.5, 0.06]} />
                <meshStandardMaterial color="#444b4a" roughness={0.54} metalness={0.7} />
              </mesh>
            ))}
            {[-1.23, -0.02, 0.9, 1.23].map((y) => (
              <mesh key={y} position={[0, y, 0.06]}>
                <boxGeometry args={[1.4, y === -1.23 || y === 1.23 ? 0.055 : 0.035, 0.06]} />
                <meshStandardMaterial color="#444b4a" roughness={0.54} metalness={0.7} />
              </mesh>
            ))}
            <mesh position={[0, -0.52, 0.07]}>
              <planeGeometry args={[1.32, 0.74]} />
              <meshBasicMaterial color="#a6b0ad" transparent opacity={0.06} />
            </mesh>
            {Array.from({ length: 5 }, (_, index) => (
              <mesh key={index} position={[-0.52 + index * 0.26, 1.06, 0.07]}>
                <boxGeometry args={[0.04, 0.12 + ((index * 7) % 4) * 0.08, 0.02]} />
                <meshBasicMaterial color={index % 2 === 0 ? accent : "#c8c6b8"} toneMapped={false} />
              </mesh>
            ))}
          </group>
        ))}
        <SpectrumWall
          accent={accent}
          activeStep={activeStep}
          playing={playing}
          soundCloudPlaying={soundCloudPlaying}
          soundCloudPositionRef={soundCloudPositionRef}
          analyserRef={analyserRef}
        />
      </group>

      <group position={[0, 0, 2.2]} scale={compact ? 0.84 : 1}>
        <Surface
          position={[0, 0.27, 0.62]}
          size={[compact ? 4.6 : 8.4, 0.12, compact ? 4.25 : 2.65]}
          color="#28241f"
          radius={0.14}
        />
        <Surface
          position={[0, 0.18, 0.62]}
          size={[compact ? 4.35 : 7.6, 0.08, compact ? 4 : 2.35]}
          color="#51463a"
          radius={0.1}
        />
        {compact ? (
          <>
            <group position={[0.4, 1, -1.23]} scale={0.42}><SynthAltar accent={accent} playing={playing || soundCloudPlaying} onPadHit={onPadHit} /></group>
            <group position={[-0.4, 1, -1.23]} scale={0.42}><MixerTower accent={accent} playing={playing} soundCloudPlaying={soundCloudPlaying} soundCloudPositionRef={soundCloudPositionRef} onPadHit={onPadHit} /></group>
          </>
        ) : (
          <>
            <SynthAltar accent={accent} playing={playing || soundCloudPlaying} onPadHit={onPadHit} />
            <MixerTower accent={accent} playing={playing} soundCloudPlaying={soundCloudPlaying} soundCloudPositionRef={soundCloudPositionRef} onPadHit={onPadHit} />
          </>
        )}
        <PadTable
          accent={accent}
          activeStep={activeStep}
          onPadHit={onPadHit}
          playing={playing}
          soundCloudPlaying={soundCloudPlaying}
          soundCloudPositionRef={soundCloudPositionRef}
        />
      </group>
      <Suspense fallback={null}>
        <DanceFloor
          accent={accent}
          playing={playing || soundCloudPlaying}
          soundCloudPlaying={soundCloudPlaying}
          soundCloudPositionRef={soundCloudPositionRef}
        />
      </Suspense>
      <ContactShadows position={[0, -0.015, 0.6]} opacity={0.18} scale={12} blur={2.5} far={4.5} frames={1} />
      <EffectComposer
        enableNormalPass
        multisampling={0}
        resolutionScale={compact ? 0.55 : 0.8}
      >
        <N8AO
          aoRadius={0.45}
          distanceFalloff={1.2}
          intensity={1.25}
          quality={compact ? "performance" : "medium"}
          halfRes
        />
        <Bloom luminanceThreshold={1.15} luminanceSmoothing={0.2} intensity={0.24} mipmapBlur />
        <SMAA />
      </EffectComposer>
    </>
  );
}

export default function StudioScene(props: StudioSceneProps) {
  return (
    <Canvas
      aria-label="Interactive 3D techno warehouse with a city skyline, a centered dance pole, clickable DJ decks and sequencer pads. Drag to orbit and scroll to zoom."
      dpr={[1, 1.5]}
      gl={{ alpha: false, antialias: false, powerPreference: "high-performance", toneMappingExposure: 1.25 }}
    >
      <Room {...props} />
    </Canvas>
  );
}
