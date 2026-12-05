import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ACESFilmicToneMapping, Box3, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial,
  OrthographicCamera, Scene, Sphere, sRGBEncoding, WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export function createSatellite(frame: HTMLElement) {
  const canvas = frame.querySelector("canvas")!;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.outputEncoding = sRGBEncoding;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 12);
  camera.position.set(0, 0.65, 4.5);
  camera.lookAt(0, 0, 0);
  const satellite = new Group();
  satellite.rotation.set(0.26, -0.42, -0.2);
  const key = new DirectionalLight(0xffebce, 1.3);
  key.position.set(-3, 4, 5);
  const rim = new DirectionalLight(0x8abaff, 0.95);
  rim.position.set(2, -1, -3);
  scene.add(satellite, key, rim, new HemisphereLight(0xc1d9ff, 0x485371, 0.6));

  const render = () => renderer.render(scene, camera);
  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = frame;
    if (!width || !height || renderer.getContext().isContextLost()) return;
    const aspect = width / height;
    camera.top = Math.max(1.03, 1.19 / aspect);
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    render();
    frame.dataset.ready = "true";
  });
  const showPoster = () => { delete frame.dataset.ready; };
  canvas.addEventListener("webglcontextlost", showPoster);

  let active = true;
  let animation: gsap.core.Tween | undefined;
  let disposeModel: (() => void) | undefined;
  new GLTFLoader().load("/landsat-7.glb", ({ scene: model }) => {
    const meshes: Mesh[] = [];
    model.traverse((child) => {
      if (child instanceof Mesh) meshes.push(child);
    });
    const geometries = new Set(meshes.map(mesh => mesh.geometry));
    const materials = new Set(meshes.flatMap(mesh => mesh.material));
    disposeModel = () => {
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
    };
    if (!active) {
      disposeModel();
      return;
    }

    // Soften the source model's mirror-like surfaces for the directional lighting.
    materials.forEach(material => {
      if (material instanceof MeshStandardMaterial) {
        material.roughness = Math.max(material.roughness, 0.32);
        if (material.name === "LandsatSolarPanelSolar") material.color.set(0x325a9b);
      }
    });
    const bounds = new Box3().setFromObject(model).getBoundingSphere(new Sphere());
    model.position.copy(bounds.center).multiplyScalar(-1);
    satellite.add(model);
    satellite.scale.setScalar(1 / bounds.radius);
    resize.observe(frame);

    gsap.registerPlugin(ScrollTrigger);
    animation = gsap.to(satellite.rotation, {
      x: 0.58,
      y: 0.65,
      ease: "none",
      onUpdate: render,
      scrollTrigger: { trigger: frame, start: "top bottom", end: "bottom top", scrub: 0.35 },
    });
  }, undefined, () => renderer.dispose());

  return () => {
    active = false;
    animation?.scrollTrigger?.kill();
    animation?.kill();
    resize.disconnect();
    canvas.removeEventListener("webglcontextlost", showPoster);
    showPoster();
    disposeModel?.();
    renderer.dispose();
  };
}
