/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { useThree } from "@react-three/fiber";
import { RoundedBoxGeometry } from "@react-three/drei/core/RoundedBox";
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { Object3D, type Group, type InstancedMesh } from "three";
import FortCanvas from "./FortCanvas";

type Placement = readonly [x: number, y: number, z: number, rotationY: number];

type Palette = {
  stone: string;
  crenel: string;
  app: string;
  gap: string;
  fill: string;
  key: string;
  shadow: string;
};

const BRICK_SIZE = [0.52, 0.25, 0.42] as const;
const CRENEL_SIZE = [0.45, 0.3, 0.42] as const;
const TOWER_SIZE = [1.05, 1.4, 1.05] as const;
const GAP_SIZE = [0.52, 0.25, 0.42] as const;

function readPalette(): Palette {
  const styles = getComputedStyle(document.documentElement);
  const isDark = document.documentElement.classList.contains("dark");
  return {
    stone: styles.getPropertyValue(isDark ? "--ink-2" : "--line").trim(),
    crenel: styles
      .getPropertyValue(isDark ? "--ink-2" : "--surface-2")
      .trim(),
    app: styles.getPropertyValue("--primary").trim(),
    gap: styles.getPropertyValue("--medium").trim(),
    fill: styles.getPropertyValue(isDark ? "--ink" : "--surface").trim(),
    key: styles.getPropertyValue("--medium").trim(),
    shadow: styles.getPropertyValue("--ink").trim(),
  };
}

function makeWallPlacements(): Placement[] {
  const placements: Placement[] = [];
  for (let side = 0; side < 4; side += 1) {
    for (let index = 0; index < 7; index += 1) {
      if (side === 0 && index === 3) continue;
      for (let height = 0; height < 3; height += 1) {
        placements.push(
          side % 2 === 0
            ? [(index - 3) * 0.55, 0.25 + height * 0.26, side === 0 ? 1.9 : -1.9, 0]
            : [side === 1 ? 1.9 : -1.9, 0.25 + height * 0.26, (index - 3) * 0.55, Math.PI / 2]
        );
      }
    }
  }
  return placements;
}

function makeCrenelPlacements(): Placement[] {
  const placements: Placement[] = [];
  for (let side = 0; side < 4; side += 1) {
    for (let index = 0; index < 7; index += 2) {
      placements.push(
        side % 2 === 0
          ? [(index - 3) * 0.55, 1.08, side === 0 ? 1.9 : -1.9, 0]
          : [side === 1 ? 1.9 : -1.9, 1.08, (index - 3) * 0.55, Math.PI / 2]
      );
    }
  }
  return placements;
}

function applyPlacements(
  mesh: InstancedMesh,
  placements: readonly Placement[],
  helper: Object3D
) {
  placements.forEach(([x, y, z, rotationY], index) => {
    helper.position.set(x, y, z);
    helper.rotation.set(0, rotationY, 0);
    helper.updateMatrix();
    mesh.setMatrixAt(index, helper.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

function InstancedPart({
  placements,
  size,
  radius,
  smoothness,
  color,
}: {
  placements: readonly Placement[];
  size: readonly [number, number, number];
  radius: number;
  smoothness: number;
  color: string;
}) {
  const mesh = useRef<InstancedMesh>(null);
  const helper = useMemo(() => new Object3D(), []);

  useLayoutEffect(() => {
    if (mesh.current) applyPlacements(mesh.current, placements, helper);
  }, [helper, placements]);

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, placements.length]}>
      <RoundedBoxGeometry
        args={[size[0], size[1], size[2]]}
        radius={radius}
        smoothness={smoothness}
        bevelSegments={1}
        creaseAngle={0.55}
      />
      <meshStandardMaterial color={color} roughness={0.88} />
    </instancedMesh>
  );
}

function Wall() {
  const palette = useMemo(readPalette, []);
  const wall = useMemo(makeWallPlacements, []);
  const crenels = useMemo(makeCrenelPlacements, []);
  const single = useMemo(() => [[0, 0, 0, 0] as Placement], []);
  const gap = useMemo(() => [[0, 0.12, 2.55, 0] as Placement], []);
  const turntable = useRef<Group>(null);
  const invalidate = useThree(state => state.invalidate);
  const drag = useRef({ active: false, lastX: 0 });

  const startDrag = (event: { stopPropagation: () => void; clientX: number }) => {
    event.stopPropagation();
    drag.current = { active: true, lastX: event.clientX };
  };
  const moveDrag = (event: { stopPropagation: () => void; clientX: number }) => {
    if (!drag.current.active || !turntable.current) return;
    event.stopPropagation();
    turntable.current.rotation.y += (event.clientX - drag.current.lastX) * 0.01;
    drag.current.lastX = event.clientX;
    invalidate();
  };
  const stopDrag = () => {
    drag.current.active = false;
  };

  return (
    <group
      ref={turntable}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
    >
      <InstancedPart
        placements={wall}
        size={BRICK_SIZE}
        radius={0.025}
        smoothness={1}
        color={palette.stone}
      />
      <InstancedPart
        placements={crenels}
        size={CRENEL_SIZE}
        radius={0.025}
        smoothness={1}
        color={palette.crenel}
      />
      <InstancedPart
        placements={single}
        size={TOWER_SIZE}
        radius={0.1}
        smoothness={2}
        color={palette.app}
      />
      <InstancedPart
        placements={gap}
        size={GAP_SIZE}
        radius={0.025}
        smoothness={1}
        color={palette.gap}
      />
    </group>
  );
}

function DemandInvalidation({
  rootRef,
}: {
  rootRef: RefObject<HTMLDivElement | null>;
}) {
  const invalidate = useThree(state => state.invalidate);

  useEffect(() => {
    const requestVisibleFrame = () => {
      const root = rootRef.current;
      if (!root || document.visibilityState === "hidden") return;
      const bounds = root.getBoundingClientRect();
      if (bounds.bottom > 0 && bounds.top < window.innerHeight) invalidate();
    };
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            if (entry?.isIntersecting) invalidate();
          });
    if (rootRef.current) observer?.observe(rootRef.current);
    document.addEventListener("visibilitychange", requestVisibleFrame);
    requestVisibleFrame();
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", requestVisibleFrame);
    };
  }, [invalidate, rootRef]);

  return null;
}

function ContactShadow({ color }: { color: string }) {
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, -0.05, 0]}
      scale={[2.8, 1.8, 1]}
    >
      <circleGeometry args={[1, 32]} />
      <meshBasicMaterial
        color={color}
        transparent
        opacity={0.18}
        depthWrite={false}
      />
    </mesh>
  );
}

export default function FortScene() {
  const rootRef = useRef<HTMLDivElement>(null);
  const palette = useMemo(readPalette, []);

  return (
    <div
      ref={rootRef}
      style={{ width: "100%", height: "100%", aspectRatio: "1 / 1" }}
      role="img"
      aria-label="Interactive 3D low-poly limestone fort with a repair gap; drag to rotate, or use the illustration toggle to return to the poster."
    >
      <FortCanvas>
        <DemandInvalidation rootRef={rootRef} />
        <ambientLight color={palette.fill} intensity={0.65} />
        <directionalLight
          color={palette.key}
          intensity={0.85}
          position={[3, 6, 3]}
        />
        <Wall />
        <ContactShadow color={palette.shadow} />
      </FortCanvas>
    </div>
  );
}
