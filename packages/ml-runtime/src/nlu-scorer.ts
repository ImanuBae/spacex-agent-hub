// v3 uses NB with a greedy/Viterbi switch. v4 uses normalized SVM margins and a CRF.
export const NLU_V04_SCHEMA = "nlu-svm-crf-v4";
export const NLU_V03_SCHEMA = "nlu-1a-v3";
export const NLU_V03_MAX_BYTES = 2 * 1024 * 1024;
const INTENTS = ["adjust","career","clarify","compare","detail","handoff","out_of_scope","roadmap","schedule","search","social"] as const;
const SLOTS = ["AVAILABILITY","BACKGROUND","BRANCH","GOAL","KNOWN_SKILL","LANGUAGE","LEVEL","MISSING_SKILL","MODE","REFUSED"] as const;
type Intent = typeof INTENTS[number];
type Kind = typeof SLOTS[number];
type Tag = `${"B" | "I"}-${Kind}` | "O";
type Previous = Tag | "^";
type Obj = Record<string, unknown>;
type Features = Map<string, number>;
type Ranking<K> = ReadonlyArray<{ label: K; value: number }>;
const TAGS: Tag[] = [...SLOTS.map(s => `B-${s}` as const), ...SLOTS.map(s => `I-${s}` as const), "O"];
export type NluV03Score = Readonly<{
  intent: Intent;
  rawIntent: Intent;
  // Confidence belongs to the original ranking before any guard override.
  rawIntentConfidence: number;
  handoffGuard: "affirmed" | "negated" | "none";
  slotPath: "baseline" | "viterbi" | "empty";
  slots: ReadonlyArray<{ type: Kind; startToken: number; endToken: number }>;
}>;

function object(value: unknown): Obj {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new Error("Invalid NLU record");
  return value as Obj;
}
function fields(raw: Obj, expected: readonly string[]) {
  if (Object.keys(raw).length !== expected.length || !expected.every(k => Object.hasOwn(raw,k)))
    throw new Error("Invalid NLU fields");
}
function finite(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || Math.abs(raw) > 1000)
    throw new Error("Invalid NLU numeric weight");
  return raw;
}
function compileHead<K extends string>(raw: unknown, labels: readonly K[]) {
  const head = object(raw);
  fields(head, ["idf","classes"]);
  const idf = new Map<string, number>();
  for (const [key, value] of Object.entries(object(head.idf))) {
    if (idf.size >= 9000 || key.length > 64 || !key.includes(":")) throw new Error("Invalid NLU feature budget");
    const n = finite(value);
    if (n <= 0) throw new Error("Invalid NLU feature weight");
    idf.set(key,n);
  }
  if (!idf.size) throw new Error("Empty NLU features");
  const classes = object(head.classes);
  fields(classes, labels);
  let size = 0;
  const parameters = labels.map(label => {
    const values = classes[label];
    if (!Array.isArray(values) || values.length !== 3) throw new Error("Invalid NLU class");
    const delta = new Map<string, number>();
    for (const [feature, weight] of Object.entries(object(values[2]))) {
      if (++size > 25000 || !idf.has(feature)) throw new Error("Invalid NLU class feature");
      delta.set(feature,finite(weight));
    }
    return { label, prior:finite(values[0]), base:finite(values[1]), delta };
  });
  function ranked(counts: Features, normalize = false): Ranking<K> {
    const entries: [string, number][] = [];
    let sum = 0, squared = 0;
    for (const [key, count] of counts) {
      const weight = idf.get(key);
      if (weight !== undefined) {
        const v = (1 + Math.log(count)) * weight;
        entries.push([key,v]);
        sum += v;
        if (normalize) squared += v*v;
      }
    }
    const norm = Math.sqrt(squared) || 1;
    return parameters.map(({label,prior,base,delta}) => {
      let margin = 0;
      for (const [key,v] of entries) margin += v * (delta.get(key) ?? 0);
      return {label,value:prior + (sum*base + margin)/norm};
    }).sort((a,b) => b.value-a.value || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  }
  return {idf,ranked};
}

const tokenPattern = /[\p{L}\p{N}]+/gu;
// Deliberately limit to parity-tested Latin/Vietnamese text, ordinary separators and punctuation.
// Python exact Unicode combining semantics for other scripts are not implemented.
const supportedBase = /^[\t\n\r\u0020-\u007E\u00A0\u00C0-\u024F\u1E00-\u1EFF\u2000-\u206F]$/u;
function supported(text: string) {
  return Array.from(text).every(char => {
    const point=char.codePointAt(0)!;
    return supportedBase.test(char) || (point>=0x0300 && point<=0x036f);
  });
}
function fold(value: string) {
  return value.toLowerCase().replaceAll("đ","d").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
}
function features(words: string[]): Features {
  const count: Features = new Map();
  const add = (value: string) => count.set(value,(count.get(value) ?? 0)+1);
  for (const word of words) add("w:"+word);
  for (let i=1;i<words.length;i++) add("w2:"+words[i-1]+"/"+words[i]);
  const text = "^"+words.join(" ")+"$";
  for (const n of [3,4,5]) {
    for (let i=0;i<=text.length-n;i++) {
      const unit=text.slice(i,i+n);
      if (!unit.includes(" ")) add("c:"+unit);
    }
  }
  return count;
}
function slotFeatures(words: string[], i: number, rich: boolean): Features {
  const w=words[i], p=words[i-1] ?? "^", n=words[i+1] ?? "$";
  const count: Features=new Map([
    ["t:"+w,1], ["p:"+p,1], ["n:"+n,1], ["pt:"+p+"/"+w,1], ["tn:"+w+"/"+n,1],
    ["pre:"+w.slice(0,3),1],["suf:"+w.slice(-3),1],["pp:"+(words[i-2] ?? "^"),1],
    ["num:"+(/^[0-9]+$/.test(w) ? "True" : "False"),1],
  ]);
  if (rich) for (const j of [-3,-2,2,3]) count.set(`ctx${j}:`+(words[i+j] ?? "#edge"),1);
  return count;
}
const confidence = (rank: Ranking<Intent>) =>
  1 / rank.reduce((s,{value}) => s+Math.exp(value-rank[0].value),0);

const human = "(?:tu van(?: vien)?|nhan vien|nguoi that|nguoi ho tro)";
const left = String.raw`(?<![\p{L}\p{N}_])`;
const right = String.raw`(?![\p{L}\p{N}_])`;
const negation = new RegExp(left+String.raw`(?:khong|ko|hok|k|chang|chua|dung|khoi)\s+(?:muon\s+|can\s+|de\s+)?(?:gap|hoi|noi chuyen|ket noi|chuyen|nho|goi|yeu cau|nhan)`+right+
  String.raw`[^\n]{0,28}`+left+human+right,"u");
const affirmation = new RegExp(left+String.raw`(?:xin|nho|cho|muon)\s+(?:(?:cho|toi|minh|em)\s+)?(?:gap|noi chuyen|ket noi|chuyen)`+right+
  String.raw`[^\n]{0,27}`+left+human+right,"u");
const strongNegation = new RegExp(left+"(?:khong|ko|hok|chang|chua|dung|khoi|thoi khoi)"+right+
  String.raw`[^\n]{0,60}`+left+"(?:tu van|nguoi that|nhan vien)"+right,"u");
const declineContact = /\b(?:khong|ko|khum|hong|hok|k|chua|dung|khoi|chang)(?: (?:muon|can|nen|phai|duoc)){0,2} (?:lien (?:he|lac)|goi|nhan tin|noi may|chuyen may|ket noi|gap|noi chuyen)\b/;
const splitClause = new RegExp(String.raw`[,;.!?\n]|`+left+"(?:nhung|thay vao do)"+right,"u");
const reset = /^ *(?:(?:toi|minh|em) +)?(?:khong|ko|hok|chua) +(?:muon +|can +)?tu hoc nua +(?=(?:xin|nho|cho) )/;
function guard(text: string, words: string[]): NluV03Score["handoffGuard"] {
  const clauses=fold(text).split(splitClause).map(s=>s.trim().replace(reset,""));
  if (clauses.some(s=>!negation.test(s) && affirmation.test(s))) return "affirmed";
  if (clauses.some(s=>negation.test(s)) || strongNegation.test(words.join(" "))) return "negated";
  return "none";
}
const legal = (p: Previous, tag: Tag) => !tag.startsWith("I-") || p===tag || p===`B-${tag.slice(2)}`;
function spanList(tags: Tag[]): NluV03Score["slots"] {
  const spans: {type:Kind;startToken:number;endToken:number}[]=[];
  let start=-1, kind: Kind | undefined;
  for (let n=0;n<=tags.length;n++) {
    const tag=tags[n] ?? "O";
    if (kind!==undefined && tag!==`I-${kind}`) {
      spans.push({type:kind,startToken:start,endToken:n});
      kind=undefined;
    }
    if (tag.startsWith("B-")) {
      kind=tag.slice(2) as Kind;
      start=n;
    }
  }
  return spans;
}

export function compileNluV03Scorer(metadata: unknown, raw: unknown) {
  return compileNlu(metadata,raw,false);
}

export function compileNluV04Scorer(metadata: unknown, raw: unknown) {
  return compileNlu(metadata,raw,true);
}

function compileNlu(metadata: unknown, raw: unknown, crf: boolean): (text: unknown) => NluV03Score | null {
  const m=object(metadata);
  if (m.modelName!=="nlu" || m.dataset!=="synthetic" || m.runtime!=="json-weights" ||
      (crf ? m.featureSchemaVersion!==NLU_V04_SCHEMA :
        m.version!=="0.3.0-synthetic" || m.featureSchemaVersion!==NLU_V03_SCHEMA))
    throw new Error("Unsupported NLU model/schema");
  const w=object(raw);
  fields(w,crf ? ["intent","slot","transitionWeights"] : ["baselineSlot","intent","slot","transitionWeights","vocabulary"]);
  const intent=compileHead(w.intent,INTENTS), baseline=crf ? undefined : compileHead(w.baselineSlot,TAGS), slot=compileHead(w.slot,TAGS);
  const wordsInModel=crf ? [] : w.vocabulary;
  if (!Array.isArray(wordsInModel) || (!crf && !wordsInModel.length) || wordsInModel.length>1000) throw new Error("Invalid NLU vocabulary");
  const vocabulary=new Set<string>();
  for (const word of wordsInModel) {
    if (typeof word!=="string" || word.length>64 || !/^[\p{L}\p{N}]+$/u.test(word) || vocabulary.has(word))
      throw new Error("Invalid NLU vocabulary word");
    vocabulary.add(word);
  }
  const predecessors: Previous[]=["^",...TAGS];
  const source=object(w.transitionWeights);
  fields(source,predecessors);
  const transitions=new Map<Previous,Map<Tag,number>>();
  for (const prev of predecessors) {
    const row=object(source[prev]);
    fields(row,TAGS);
    transitions.set(prev,new Map(TAGS.map(tag=>[tag,finite(row[tag])])));
  }
  return text => {
    if (typeof text!=="string" || text.length>400 || !supported(text) || text.includes("\u034F")) return null;
    const tokens=Array.from(text.toLowerCase().matchAll(tokenPattern));
    const words=tokens.map(t=>fold(t[0]));
    if (words.length>80) return null;
    const ranked=intent.ranked(features(words),crf);
    const rawIntent=ranked[0].label;
    const flag=crf && declineContact.test(words.join(" ")) ? "negated" : guard(text,words);
    const answer=flag==="affirmed" ? "handoff" : flag==="negated" && rawIntent==="handoff" ? "clarify" : rawIntent;
    const common={intent:answer,rawIntent,rawIntentConfidence:confidence(ranked),handoffGuard:flag} as const;
    if (!words.length) return {...common,slotPath:"empty",slots:[]};
    const outOfVocabulary=(w: string)=>!baseline?.idf.has("t:"+w);
    if (baseline && !words.some((w,i)=>i>0 && outOfVocabulary(w) && outOfVocabulary(words[i-1]))) {
      const tags: Tag[]=[];
      for (let i=0;i<words.length;i++) {
        const rankedTags=baseline.ranked(slotFeatures(words,i,false));
        tags.push(rankedTags.find(({label})=>legal(tags.at(-1) ?? "^",label))!.label);
      }
      return {...common,slotPath:"baseline",slots:spanList(tags)};
    }
    const unit=crf ? words : words.map(w=>vocabulary.has(w) ? w : "#unknown");
    const separator=(i:number)=>i>0 && i<tokens.length &&
      text.slice(tokens[i-1].index+tokens[i-1][0].length,tokens[i].index).trim().length>0;
    type Node = {label:Previous;value:number;parent?:Node};
    let path: Node[]=[{label:"^",value:0}];
    for (let i=0;i<unit.length;i++) {
      const next: Node[]=[];
      const attrs=slotFeatures(unit,i,true);
      if (crf) {
        attrs.set("bias:1",1);
        attrs.set("pair:"+(unit[i-2] ?? "^")+"/"+(unit[i-1] ?? "^"),1);
        if (separator(i)) attrs.set("break:left",1);
        if (separator(i+1)) attrs.set("break:right",1);
      }
      for (const {label,value} of slot.ranked(attrs)) {
        let winner: Node | undefined;
        for (const parent of path) {
          if (!legal(parent.label,label)) continue;
          const total=parent.value+value+transitions.get(parent.label)!.get(label)!;
          if (!winner || total>winner.value) winner={label,value:total,parent};
        }
        if (winner) next.push(winner);
      }
      path=next;
    }
    let best: Node | undefined=path.reduce((a,b)=>a.value>=b.value ? a : b);
    const tags: Tag[]=[];
    while (best && best.label!=="^") {
      tags.push(best.label);
      best=best.parent;
    }
    return {...common,slotPath:"viterbi",slots:spanList(tags.reverse())};
  };
}
