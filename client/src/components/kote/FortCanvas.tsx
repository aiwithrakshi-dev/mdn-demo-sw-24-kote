/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import {
  createRoot,
  events as createPointerEvents,
  extend,
  type ReconcilerRoot,
} from "@react-three/fiber";
import {
  AmbientLight,
  CircleGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from "three";
import {
  useInsertionEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";

// The stock Canvas registers the complete THREE namespace. This local root
// registers only the host objects used by the fort and its drei geometry.
extend({
  AmbientLight,
  CircleGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
});

const CAMERA = {
  position: [5, 5, 7] as [number, number, number],
  fov: 40,
};
const DPR: [number, number] = [1, 1.5];

type FortCanvasProps = {
  children?: ReactNode;
  style?: CSSProperties;
};

type CanvasSize = {
  width: number;
  height: number;
  top: number;
  left: number;
};

function readSize(element: HTMLDivElement): CanvasSize {
  const { width, height, top, left } = element.getBoundingClientRect();
  return { width, height, top, left };
}

/**
 * A deliberately small real R3F Canvas equivalent for the landing fort.
 * R3F's createRoot owns the WebGL renderer, scene, event store and context;
 * this component only supplies the DOM canvas and the size lifecycle that the
 * stock Canvas normally provides through react-use-measure.
 */
export default function FortCanvas({ children, style }: FortCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rootRef = useRef<ReconcilerRoot<HTMLCanvasElement> | null>(null);
  const activeRef = useRef(false);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const root = createRoot(canvas);
    rootRef.current = root;
    activeRef.current = true;

    const configure = () => {
      if (!activeRef.current) return;
      void root
        .configure({
          camera: CAMERA,
          dpr: DPR,
          events: createPointerEvents,
          frameloop: "demand",
          size: readSize(container),
        })
        .then(() => {
          if (activeRef.current) root.render(children);
        })
        .catch(error => {
          if (activeRef.current) console.error(error);
        });
    };

    configure();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(configure);
    observer?.observe(container);
    const onWindowResize = () => configure();
    window.addEventListener("resize", onWindowResize, { passive: true });

    return () => {
      activeRef.current = false;
      observer?.disconnect();
      window.removeEventListener("resize", onWindowResize);
    };
  }, []);

  useLayoutEffect(() => {
    if (activeRef.current && rootRef.current) rootRef.current.render(children);
  }, [children]);

  useInsertionEffect(() => {
    return () => {
      activeRef.current = false;
      const root = rootRef.current;
      rootRef.current = null;
      root?.unmount();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        ...style,
      }}
    >
      <canvas ref={canvasRef} style={{ display: "block", width: "100%", height: "100%" }} />
    </div>
  );
}
