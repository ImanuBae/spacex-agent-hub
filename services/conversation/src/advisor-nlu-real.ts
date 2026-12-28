import {createHash} from "node:crypto";
import {lstat,open} from "node:fs/promises";
import {join} from "node:path";
import {
  compileNluV03Scorer, compileNluV04Scorer, NLU_V04_SCHEMA, loadJsonArtifact, loadVerifiedProductionArtifact,
  NLU_V03_MAX_BYTES, NLU_V03_SCHEMA, type ModelRuntimeTracker,
} from "@spacex/ml-runtime";
import {createPublicCatalogNluBeta, type AdvisorNlu, type PublicCatalogNluBeta} from "./advisor-nlu.js";

const WEIGHTS_SHA = "a92f2ae5cfa12dc0278313465bc433e8ad718673852f39931a424281c9930c51";
const MANIFEST_SHA = "de55c7bb6965fcc3e547ae727d6a33f4a2b20eac2221857556ecd241c8bb186b";
const MANIFEST_SIZE = 429;
type Opt = Readonly<{ enabled: true; dataset: "synthetic"; mode: "shadow" | "on"; artifactDir: string }>;

// No request, env-path or live data config. The owner of an isolated test harness
// may construct this server dependency; historical quality is below release gates.
export async function createSyntheticAdvisorNlu(options?: Opt): Promise<AdvisorNlu | undefined> {
  if (process.env.NODE_ENV !== "test" || options?.enabled !== true ||
      options.dataset !== "synthetic" || !["shadow","on"].includes(options.mode) ||
      typeof options.artifactDir !== "string" || !options.artifactDir) return;
  const score = await loadPinned(options.artifactDir);
  if (!score) return;
  return Object.freeze({dataset:"synthetic" as const,mode:options.mode,
    predict:(text:string)=>process.env.NODE_ENV==="test"?score(text):null,
  });
}

// Separate explicit server construction path. Historical synthetic quality is
// not a release-gate pass; this can only emit a confirmation of a fixed public
// curriculum question, never a raw classifier access path.
export async function createPinnedPublicCatalogNluBeta(enabled: boolean, artifactDir?: string, tracker?: ModelRuntimeTracker): Promise<PublicCatalogNluBeta | undefined> {
  if (enabled !== true || typeof artifactDir !== "string" || !artifactDir) return;
  const score = await loadPinned(artifactDir);
  return score ? createPublicCatalogNluBeta(score, tracker) : undefined;
}

export async function createLiveAdvisorNlu(
  env: NodeJS.ProcessEnv,
  tracker: ModelRuntimeTracker,
): Promise<AdvisorNlu | undefined> {
  const mode = tracker.snapshot().configuredMode;
  if (mode === "off") {
    return undefined;
  }
  const artifactDir = env.ML_ARTIFACT_DIR_M1 || env.WEB_CHAT_PUBLIC_NLU_ARTIFACT_DIR;
  if (!artifactDir) {
    tracker.setArtifactFailed("ARTIFACT_DIR_MISSING");
    return undefined;
  }
  try {
    const loaded = await loadVerifiedProductionArtifact(
      artifactDir,
      { modelName: "nlu", maxBytes: NLU_V03_MAX_BYTES },
      (weights, manifest) => {
        if (manifest.featureSchemaVersion !== NLU_V04_SCHEMA) return compileNluV03Scorer(manifest, weights);
        if (mode === "on" && (manifest.version !== "m1-pilot-20261227-v1" ||
            manifest.sha256 !== "e9ed98bc1714920de01dd2d2093bc7dd26c1fa1d836192f75938ebed878b4655"))
          throw new Error("Unapproved M1 release");
        return compileNluV04Scorer(manifest, weights);
      },
    );
    tracker.setArtifactLoaded({
      version: loaded.version,
      sha256: loaded.sha256,
      dataset: loaded.dataset,
      schemaVersion: loaded.schemaVersion,
    });
    return Object.freeze({
      dataset: loaded.dataset,
      mode,
      allowProduction: true,
      tracker,
      predict: (text: string) => loaded.artifact.weights(text),
    });
  } catch (err) {
    tracker.setArtifactFailed(err instanceof Error ? err.message : "ARTIFACT_LOAD_FAILED");
    return undefined;
  }
}

async function loadPinned(artifactDir: string) {
  try {
    const path=join(artifactDir,"manifest.json");
    const named=await lstat(path);
    if (!named.isFile() || named.size!==MANIFEST_SIZE) return;
    const handle=await open(path,"r");
    try {
      const file=await handle.stat();
      if (!file.isFile() || file.size!==MANIFEST_SIZE) return;
      const bytes=Buffer.alloc(MANIFEST_SIZE+1);
      let n=0;
      while(n<bytes.length){const part=await handle.read(bytes,n,bytes.length-n,n);if(!part.bytesRead)break;n+=part.bytesRead}
      if(n!==MANIFEST_SIZE || createHash("sha256").update(bytes.subarray(0,n)).digest("hex")!==MANIFEST_SHA)return;
    } finally {await handle.close()}
    const artifact=await loadJsonArtifact(artifactDir,{
      modelName:"nlu",dataset:"synthetic",featureSchemaVersion:NLU_V03_SCHEMA,maxBytes:NLU_V03_MAX_BYTES,
    },x=>x);
    const m=artifact.manifest;
    if(m.sha256!==WEIGHTS_SHA || m.version!=="0.3.0-synthetic" ||
       m.metrics.intentMacroF1!==0.618615 || m.metrics.slotEntityF1!==0.25 ||
       m.metrics.p95CpuMs!==22.155 || Object.keys(m.metrics).length!==3 ||
       m.trainedAt!=="2026-12-23T11:02:53.129Z" ||
       m.thresholds.minIntentConfidence!==0.95 || Object.keys(m.thresholds).length!==1) return;
    return compileNluV03Scorer(m,artifact.weights);
  } catch {
    return undefined;
  }
}
