import {
  APPROVED_SQL_DATASET_IDS,
  APPROVED_SQL_DATASETS,
  pythonSumV1ConfigSchema,
  sqlFilterV1ConfigSchema,
  studentFlashcardsBlockSchema,
  studentSimulationBlockSchema,
  type StudentFlashcardsBlockV1,
  type StudentSimulationBlockV1,
} from '@spacex/contracts/dist/lesson-blocks.js';

export type InteractionResult<T> =
  | { readonly ok: true; readonly state: T }
  | { readonly ok: false; readonly error: string };

export interface FlashcardsTimerInstruction {
  readonly active: boolean;
  readonly autoAdvance: false;
  readonly revision: number;
  readonly cardId: string | null;
}

export interface SimulationTimerInstruction {
  readonly shouldRun: boolean;
  readonly revision: number;
}

// ============================================================================
// Flashcards (Pure Queue Reducer)
// ============================================================================

export interface FlashcardCard {
  readonly id: string;
  readonly front: string;
  readonly back: string;
}

export type FlashcardFace = 'front' | 'back';
export type FlashcardOutcome = 'remember' | 'review';

export interface FlashcardsState {
  readonly blockId: string;
  readonly revision: number;
  readonly cards: readonly FlashcardCard[];
  readonly queue: readonly string[];
  readonly currentCardId: string | null;
  readonly face: FlashcardFace;
  readonly outcomes: Readonly<Record<string, FlashcardOutcome>>;
  readonly round: number;
  readonly completed: boolean;
}

export type FlashcardsAction =
  | { readonly type: 'flip'; readonly cardId: string; readonly revision: number }
  | { readonly type: 'rate'; readonly cardId: string; readonly rating: FlashcardOutcome; readonly revision: number }
  | { readonly type: 'restartReview'; readonly revision: number }
  | { readonly type: 'reset'; readonly revision: number }
  | { readonly type: 'syncDeck'; readonly block: unknown; readonly revision: number };

function parseFlashcardsBlock(
  block: unknown,
): InteractionResult<{ readonly blockId: string; readonly cards: readonly FlashcardCard[] }> {
  const parsed = studentFlashcardsBlockSchema.safeParse(block);
  if (!parsed.success) {
    return { ok: false, error: 'INVALID_FLASHCARDS_BLOCK' };
  }
  const valid: StudentFlashcardsBlockV1 = parsed.data;
  const seen = new Set<string>();
  const cards: FlashcardCard[] = [];
  for (const card of valid.cards) {
    if (seen.has(card.id)) {
      return { ok: false, error: 'DUPLICATE_FLASHCARD_ID' };
    }
    seen.add(card.id);
    cards.push({ id: card.id, front: card.front, back: card.back });
  }
  return { ok: true, state: { blockId: valid.id, cards } };
}

function buildFlashcardsState(
  blockId: string,
  cards: readonly FlashcardCard[],
  revision: number,
): FlashcardsState {
  const queue = cards.map((card) => card.id);
  return {
    blockId,
    revision,
    cards,
    queue,
    currentCardId: queue[0] ?? null,
    face: 'front',
    outcomes: {},
    round: 1,
    completed: queue.length === 0,
  };
}

export function createFlashcardsState(block: unknown): InteractionResult<FlashcardsState> {
  const parsed = parseFlashcardsBlock(block);
  if (!parsed.ok) return parsed;
  return { ok: true, state: buildFlashcardsState(parsed.state.blockId, parsed.state.cards, 1) };
}

export function syncFlashcardsDeck(
  state: FlashcardsState,
  block: unknown,
): InteractionResult<FlashcardsState> {
  const parsed = parseFlashcardsBlock(block);
  if (!parsed.ok) return parsed;
  const { blockId, cards } = parsed.state;
  const unchanged =
    state.blockId === blockId &&
    state.cards.length === cards.length &&
    state.cards.every((c, i) => {
      const next = cards[i];
      return next !== undefined && c.id === next.id && c.front === next.front && c.back === next.back;
    });
  if (unchanged) return { ok: true, state };
  return { ok: true, state: buildFlashcardsState(blockId, cards, state.revision + 1) };
}

export function reduceFlashcards(state: FlashcardsState, action: FlashcardsAction): FlashcardsState {
  // Reject events from stale deck revisions, including after a review restart.
  if (action.revision !== state.revision) return state;
  if (action.type === 'syncDeck') {
    const synced = syncFlashcardsDeck(state, action.block);
    return synced.ok ? synced.state : state;
  }

  switch (action.type) {
    case 'flip': {
      if (state.completed || state.currentCardId === null || state.face !== 'front') return state;
      if (action.cardId !== state.currentCardId) return state;
      return { ...state, face: 'back' };
    }
    case 'rate': {
      if (state.completed || state.currentCardId === null || state.face !== 'back') return state;
      if (action.cardId !== state.currentCardId) return state;
      if (action.rating !== 'review' && action.rating !== 'remember') return state;
      if (Object.prototype.hasOwnProperty.call(state.outcomes, action.cardId)) return state;
      const idx = state.queue.indexOf(state.currentCardId);
      if (idx === -1) return state;
      const nextCardId = state.queue[idx + 1] ?? null;
      return {
        ...state,
        outcomes: { ...state.outcomes, [action.cardId]: action.rating },
        currentCardId: nextCardId,
        face: 'front',
        completed: nextCardId === null,
      };
    }
    case 'restartReview': {
      if (!state.completed) return state;
      const reviewQueue = state.cards
        .map((c) => c.id)
        .filter((id) => state.outcomes[id] === 'review');
      if (reviewQueue.length === 0) return state;
      return {
        ...state,
        revision: state.revision + 1,
        queue: reviewQueue,
        currentCardId: reviewQueue[0] ?? null,
        face: 'front',
        outcomes: {},
        round: state.round + 1,
        completed: false,
      };
    }
    case 'reset':
      return buildFlashcardsState(state.blockId, state.cards, state.revision + 1);
  }
}

export function getFlashcardsTimerInstruction(state: FlashcardsState): FlashcardsTimerInstruction {
  return {
    active: !state.completed && state.currentCardId !== null,
    autoAdvance: false,
    revision: state.revision,
    cardId: state.currentCardId,
  };
}

export function getFlashcardsStatusText(state: FlashcardsState): string {
  const total = state.queue.length;
  if (state.completed || state.currentCardId === null) {
    let reviewCount = 0;
    let rememberCount = 0;
    for (const id of state.queue) {
      if (state.outcomes[id] === 'review') reviewCount += 1;
      else if (state.outcomes[id] === 'remember') rememberCount += 1;
    }
    return reviewCount > 0
      ? `Hoàn thành lượt ${state.round}: đã nhớ ${rememberCount}/${total} thẻ, cần ôn lại ${reviewCount} thẻ.`
      : `Hoàn thành lượt ${state.round}: đã nhớ toàn bộ ${rememberCount}/${total} thẻ.`;
  }
  const pos = state.queue.indexOf(state.currentCardId) + 1;
  return state.face === 'front'
    ? `Thẻ ${pos}/${total}: đang ở mặt trước, hãy lật thẻ để xem đáp án.`
    : `Thẻ ${pos}/${total}: đã mở mặt sau, hãy chọn Cần ôn lại hoặc Đã nhớ.`;
}

// ============================================================================
// Python Sum Simulation (python-sum-v1)
// ============================================================================

const PYTHON_MIN_LEN = 1;
const PYTHON_MAX_LEN = 20;
const PYTHON_MIN_VAL = -10000;
const PYTHON_MAX_VAL = 10000;

export interface PythonSumStep {
  readonly step: number;
  readonly phase: 'init' | 'accumulate' | 'complete';
  readonly index: number | null;
  readonly currentValue: number | null;
  readonly previousTotal: number;
  readonly runningTotal: number;
  readonly countProcessed: number;
  readonly average: number | null;
  readonly expression: string;
}

export interface PythonSumState {
  readonly kind: 'python-sum-v1';
  readonly blockId: string;
  readonly description: string;
  readonly revision: number;
  readonly numbers: readonly number[];
  readonly steps: readonly PythonSumStep[];
  readonly stepIndex: number;
  readonly isPlaying: boolean;
  readonly isVisible: boolean;
}

export type PythonSumAction =
  | { readonly type: 'previous'; readonly revision?: number }
  | { readonly type: 'next'; readonly revision?: number }
  | { readonly type: 'play'; readonly revision?: number }
  | { readonly type: 'pause'; readonly revision?: number }
  | { readonly type: 'reset'; readonly revision?: number }
  | { readonly type: 'setVisibility'; readonly visible: boolean }
  | { readonly type: 'tick'; readonly revision: number; readonly isVisible?: boolean }
  | { readonly type: 'setNumbers'; readonly numbers: readonly number[]; readonly revision?: number }
  | { readonly type: 'updateNumber'; readonly index: number; readonly value: number; readonly revision?: number }
  | { readonly type: 'appendNumber'; readonly value: number; readonly revision?: number };

function validatePythonNumbers(numbers: readonly number[]): readonly number[] | null {
  if (!Array.isArray(numbers) || numbers.length < PYTHON_MIN_LEN || numbers.length > PYTHON_MAX_LEN) {
    return null;
  }
  const normalized: number[] = [];
  for (const n of numbers) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < PYTHON_MIN_VAL || n > PYTHON_MAX_VAL) {
      return null;
    }
    normalized.push(Object.is(n, -0) ? 0 : n);
  }
  if (!pythonSumV1ConfigSchema.safeParse({ template: 'python-sum-v1', numbers: normalized }).success) {
    return null;
  }
  return normalized;
}

function buildPythonSumTrace(numbers: readonly number[]): readonly PythonSumStep[] {
  const steps: PythonSumStep[] = [
    {
      step: 0,
      phase: 'init',
      index: null,
      currentValue: null,
      previousTotal: 0,
      runningTotal: 0,
      countProcessed: 0,
      average: null,
      expression: 'total = 0',
    },
  ];
  let running = 0;
  for (let i = 0; i < numbers.length; i += 1) {
    const val = numbers[i];
    if (val === undefined) continue;
    const prev = running;
    running = prev + val;
    const isLast = i === numbers.length - 1;
    steps.push({
      step: i + 1,
      phase: isLast ? 'complete' : 'accumulate',
      index: i,
      currentValue: val,
      previousTotal: prev,
      runningTotal: running,
      countProcessed: i + 1,
      average: isLast ? running / numbers.length : null,
      expression: `total = ${prev} + ${val} = ${running}`,
    });
  }
  return steps;
}

export function createPythonSumState(block: unknown): InteractionResult<PythonSumState> {
  const parsed = studentSimulationBlockSchema.safeParse(block);
  if (!parsed.success) return { ok: false, error: 'INVALID_SIMULATION_BLOCK' };
  const valid: StudentSimulationBlockV1 = parsed.data;
  if (valid.config.template !== 'python-sum-v1') return { ok: false, error: 'UNEXPECTED_TEMPLATE' };
  const numbers = validatePythonNumbers(valid.config.numbers);
  if (!numbers) return { ok: false, error: 'INVALID_PYTHON_NUMBERS' };
  return {
    ok: true,
    state: {
      kind: 'python-sum-v1',
      blockId: valid.id,
      description: valid.description,
      revision: 1,
      numbers,
      steps: buildPythonSumTrace(numbers),
      stepIndex: 0,
      isPlaying: false,
      isVisible: true,
    },
  };
}

export function reducePythonSum(state: PythonSumState, action: PythonSumAction): PythonSumState {
  if (action.type === 'setVisibility') {
    if (state.isVisible === action.visible) return state;
    return { ...state, isVisible: action.visible, isPlaying: action.visible ? state.isPlaying : false, revision: state.revision + Number(!action.visible && state.isPlaying) };
  }
  if (action.revision !== undefined && action.revision !== state.revision) return state;
  const maxStep = state.steps.length - 1;

  switch (action.type) {
    case 'previous':
      return { ...state, stepIndex: Math.max(0, state.stepIndex - 1), isPlaying: false, revision: state.revision + Number(state.isPlaying) };
    case 'next':
      return { ...state, stepIndex: Math.min(maxStep, state.stepIndex + 1), isPlaying: false, revision: state.revision + Number(state.isPlaying) };
    case 'play':
      if (!state.isVisible || state.stepIndex >= maxStep) return state;
      return { ...state, isPlaying: true };
    case 'pause':
      return state.isPlaying ? { ...state, isPlaying: false, revision: state.revision + 1 } : state;
    case 'reset':
      return { ...state, stepIndex: 0, isPlaying: false, revision: state.revision + 1 };
    case 'tick': {
      if (!state.isPlaying || !state.isVisible || action.isVisible === false) return state;
      if (state.stepIndex >= maxStep) return { ...state, isPlaying: false, revision: state.revision + 1 };
      const nextStep = state.stepIndex + 1;
      return { ...state, stepIndex: nextStep, isPlaying: nextStep < maxStep, revision: state.revision + Number(nextStep >= maxStep) };
    }
    case 'setNumbers':
    case 'updateNumber':
    case 'appendNumber': {
      let candidate: readonly number[] | null = null;
      if (action.type === 'setNumbers') candidate = action.numbers;
      else if (action.type === 'appendNumber') candidate = [...state.numbers, action.value];
      else if (Number.isInteger(action.index) && action.index >= 0 && action.index < state.numbers.length) {
        const updated = [...state.numbers];
        updated[action.index] = action.value;
        candidate = updated;
      }
      const nextNumbers = candidate ? validatePythonNumbers(candidate) : null;
      if (!nextNumbers) return state;
      return {
        ...state,
        numbers: nextNumbers,
        steps: buildPythonSumTrace(nextNumbers),
        stepIndex: 0,
        isPlaying: false,
        revision: state.revision + 1,
      };
    }
  }
}

export function getPythonSumTimerInstruction(state: PythonSumState): SimulationTimerInstruction {
  return {
    shouldRun: state.isPlaying && state.isVisible && state.stepIndex < state.steps.length - 1,
    revision: state.revision,
  };
}

export function getPythonSumStatusText(state: PythonSumState): string {
  const step = state.steps[state.stepIndex];
  const maxStep = state.steps.length - 1;
  if (!step) return 'Không có bước mô phỏng hợp lệ.';
  if (step.step === 0) {
    return `Bước 0/${maxStep}: khởi tạo tổng bằng 0 cho ${state.numbers.length} số.`;
  }
  if (step.average !== null) {
    const avg = Number.isInteger(step.average) ? String(step.average) : Number(step.average.toFixed(2)).toString();
    return `Bước ${step.step}/${maxStep} (hoàn tất): tổng ${step.runningTotal}, trung bình ${avg}.`;
  }
  return `Bước ${step.step}/${maxStep}: cộng ${step.currentValue}, tổng tích lũy ${step.runningTotal}.`;
}

// ============================================================================
// SQL Filter Simulation (sql-filter-v1, No SQL Execution)
// ============================================================================

export type ApprovedSqlDatasetId = 'demo-orders-v1' | 'demo-students-v1' | 'demo-courses-v1';
export type SqlCellValue = string | number | boolean | null;
export type SqlRow = Readonly<Record<string, SqlCellValue>>;
export type SqlSortDirection = 'asc' | 'desc';
export type SqlTraceStage = 'source' | 'where' | 'orderBy';

export interface SqlFilterCondition {
  readonly column: string;
  readonly value: SqlCellValue;
}

export interface SqlSortSpec {
  readonly column: string;
  readonly direction: SqlSortDirection;
}

export interface SqlTraceStep {
  readonly stage: SqlTraceStage;
  readonly clause: string;
  readonly matchedIds: readonly string[];
  readonly rows: readonly SqlRow[];
}

export interface SqlFilterState {
  readonly kind: 'sql-filter-v1';
  readonly blockId: string;
  readonly description: string;
  readonly datasetId: ApprovedSqlDatasetId;
  readonly columns: readonly string[];
  readonly filter: SqlFilterCondition | null;
  readonly sort: SqlSortSpec | null;
  readonly steps: readonly [SqlTraceStep, SqlTraceStep, SqlTraceStep];
  readonly stepIndex: 0 | 1 | 2;
  readonly revision: number;
  readonly isPlaying: boolean;
  readonly isVisible: boolean;
}

export type SqlFilterAction =
  | { readonly type: 'previous'; readonly revision?: number }
  | { readonly type: 'next'; readonly revision?: number }
  | { readonly type: 'play'; readonly revision?: number }
  | { readonly type: 'pause'; readonly revision?: number }
  | { readonly type: 'reset'; readonly revision?: number }
  | { readonly type: 'setVisibility'; readonly visible: boolean }
  | { readonly type: 'tick'; readonly revision: number; readonly isVisible?: boolean }
  | { readonly type: 'setFilter'; readonly filter: SqlFilterCondition | null; readonly revision?: number }
  | { readonly type: 'setSort'; readonly sort: SqlSortSpec | null; readonly revision?: number };

interface ColumnMeta {
  readonly type: 'string' | 'number' | 'boolean';
  readonly nullable?: boolean;
}

const SQL_COLUMN_META: Readonly<Record<ApprovedSqlDatasetId, Readonly<Record<string, ColumnMeta>>>> = {
  'demo-orders-v1': {
    id: { type: 'string' },
    customer: { type: 'string' },
    category: { type: 'string' },
    amount: { type: 'number' },
    status: { type: 'string' },
  },
  'demo-students-v1': {
    id: { type: 'string' },
    name: { type: 'string' },
    cohort: { type: 'string' },
    score: { type: 'number', nullable: true },
    completed: { type: 'boolean' },
  },
  'demo-courses-v1': {
    id: { type: 'string' },
    code: { type: 'string' },
    title: { type: 'string' },
    level: { type: 'string' },
    credits: { type: 'number' },
  },
};

const SYNTHETIC_SQL_DATASETS: Readonly<Record<ApprovedSqlDatasetId, readonly SqlRow[]>> = {
  'demo-orders-v1': [
    { id: 'ORD-A', customer: 'Đơn vị A', category: 'Sách', amount: 120, status: 'paid' },
    { id: 'ORD-B', customer: 'Đơn vị B', category: 'Thiết bị', amount: 250, status: 'pending' },
    { id: 'ORD-C', customer: 'Đơn vị A', category: 'Sách', amount: 120, status: 'paid' },
    { id: 'ORD-D', customer: 'Đơn vị C', category: 'Phụ kiện', amount: 80, status: 'cancelled' },
    { id: 'ORD-E', customer: 'Đơn vị B', category: 'Thiết bị', amount: 250, status: 'paid' },
  ],
  'demo-students-v1': [
    { id: 'STU-A', name: 'Học viên A', cohort: 'K1', score: 85, completed: true },
    { id: 'STU-B', name: 'Học viên B', cohort: 'K2', score: 90, completed: true },
    { id: 'STU-C', name: 'Học viên C', cohort: 'K1', score: 85, completed: false },
    { id: 'STU-D', name: 'Học viên D', cohort: 'K2', score: null, completed: false },
    { id: 'STU-E', name: 'Học viên E', cohort: 'K1', score: 70, completed: true },
  ],
  'demo-courses-v1': [
    { id: 'CRS-A', code: 'PY-101', title: 'Python tổng hợp', level: 'Cơ bản', credits: 3 },
    { id: 'CRS-B', code: 'SQL-101', title: 'Truy vấn SQL cơ bản', level: 'Cơ bản', credits: 2 },
    { id: 'CRS-C', code: 'DA-201', title: 'Phân tích dữ liệu', level: 'Trung cấp', credits: 3 },
    { id: 'CRS-D', code: 'AL-201', title: 'Tư duy thuật toán', level: 'Trung cấp', credits: 4 },
  ],
};

function isApprovedDatasetId(id: string): id is ApprovedSqlDatasetId {
  return (
    (APPROVED_SQL_DATASET_IDS as readonly string[]).includes(id) &&
    Object.prototype.hasOwnProperty.call(SYNTHETIC_SQL_DATASETS, id)
  );
}

function isSafeSqlValue(datasetId: ApprovedSqlDatasetId, column: string, value: SqlCellValue): boolean {
  const meta = SQL_COLUMN_META[datasetId][column];
  if (!meta) return false;
  if (value === null) return meta.nullable === true;
  if (meta.type === 'number') {
    return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1_000_000;
  }
  if (meta.type === 'boolean') return typeof value === 'boolean';
  if (typeof value !== 'string' || value.length === 0 || value.length > 100) return false;
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) < 32) return false;
  }
  return true;
}

function formatSqlCell(value: SqlCellValue): string {
  if (value === null) return 'NULL';
  if (typeof value === 'string') return `'${value.replace(/'/g, "''")}'`;
  return String(value);
}

function formatSqlPredicate(filter: SqlFilterCondition): string {
  return filter.value === null ? `${filter.column} IS NULL` : `${filter.column} = ${formatSqlCell(filter.value)}`;
}

function projectRow(row: SqlRow, columns: readonly string[]): SqlRow {
  const out: Record<string, SqlCellValue> = {};
  for (const col of columns) {
    out[col] = row[col] ?? null;
  }
  return out;
}

function compareCells(a: SqlCellValue, b: SqlCellValue, direction: SqlSortDirection): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  let diff = 0;
  if (typeof a === 'number' && typeof b === 'number') diff = a - b;
  else if (typeof a === 'boolean' && typeof b === 'boolean') diff = Number(a) - Number(b);
  else if (typeof a === 'string' && typeof b === 'string') diff = a < b ? -1 : a > b ? 1 : 0;
  return direction === 'asc' ? diff : -diff;
}

function buildSqlTrace(
  datasetId: ApprovedSqlDatasetId,
  columns: readonly string[],
  filter: SqlFilterCondition | null,
  sort: SqlSortSpec | null,
): readonly [SqlTraceStep, SqlTraceStep, SqlTraceStep] {
  const includeId = columns.includes('id');
  const sourceEntries = SYNTHETIC_SQL_DATASETS[datasetId].map((raw, index) => ({
    index,
    key: includeId ? String(raw['id']) : `row-${index + 1}`,
    raw,
  }));
  const filtered = filter
    ? sourceEntries.filter((entry) => (entry.raw[filter.column] ?? null) === filter.value)
    : sourceEntries;
  const sorted = sort
    ? [...filtered].sort((a, b) => {
        const cmp = compareCells(a.raw[sort.column] ?? null, b.raw[sort.column] ?? null, sort.direction);
        return cmp !== 0 ? cmp : a.index - b.index;
      })
    : filtered;
  const toStep = (stage: SqlTraceStage, clause: string, list: typeof sourceEntries): SqlTraceStep => ({
    stage,
    clause,
    matchedIds: list.map((e) => e.key),
    rows: list.map((e) => projectRow(e.raw, columns)),
  });
  return [
    toStep('source', `FROM ${datasetId}`, sourceEntries),
    toStep(
      'where',
      filter ? `WHERE ${formatSqlPredicate(filter)}` : 'WHERE (không lọc)',
      filtered,
    ),
    toStep(
      'orderBy',
      sort ? `ORDER BY ${sort.column} ${sort.direction.toUpperCase()} NULLS LAST` : 'ORDER BY (giữ nguyên)',
      sorted,
    ),
  ];
}

export function createSqlFilterState(block: unknown): InteractionResult<SqlFilterState> {
  const parsed = studentSimulationBlockSchema.safeParse(block);
  if (!parsed.success) return { ok: false, error: 'INVALID_SIMULATION_BLOCK' };
  const valid: StudentSimulationBlockV1 = parsed.data;
  if (valid.config.template !== 'sql-filter-v1') return { ok: false, error: 'UNEXPECTED_TEMPLATE' };
  const cfg = sqlFilterV1ConfigSchema.safeParse(valid.config);
  if (!cfg.success || !isApprovedDatasetId(cfg.data.datasetId)) {
    return { ok: false, error: 'INVALID_SQL_CONFIG' };
  }
  const datasetId = cfg.data.datasetId;
  const declared: readonly string[] = APPROVED_SQL_DATASETS[datasetId];
  const columns = [...cfg.data.columns];
  if (columns.length < 1 || columns.length > 5 || new Set(columns).size !== columns.length) {
    return { ok: false, error: 'INVALID_SQL_COLUMNS' };
  }
  for (const col of columns) {
    if (!declared.includes(col) || !Object.prototype.hasOwnProperty.call(SQL_COLUMN_META[datasetId], col)) {
      return { ok: false, error: 'UNAPPROVED_SQL_COLUMN' };
    }
  }
  return {
    ok: true,
    state: {
      kind: 'sql-filter-v1',
      blockId: valid.id,
      description: valid.description,
      datasetId,
      columns,
      filter: null,
      sort: null,
      steps: buildSqlTrace(datasetId, columns, null, null),
      stepIndex: 0,
      revision: 1,
      isPlaying: false,
      isVisible: true,
    },
  };
}

export function reduceSqlFilter(state: SqlFilterState, action: SqlFilterAction): SqlFilterState {
  if (action.type === 'setVisibility') {
    if (state.isVisible === action.visible) return state;
    return { ...state, isVisible: action.visible, isPlaying: action.visible ? state.isPlaying : false, revision: state.revision + Number(!action.visible && state.isPlaying) };
  }
  if (action.revision !== undefined && action.revision !== state.revision) return state;

  switch (action.type) {
    case 'previous': {
      const next = (state.stepIndex > 0 ? state.stepIndex - 1 : 0) as 0 | 1 | 2;
      return { ...state, stepIndex: next, isPlaying: false, revision: state.revision + Number(state.isPlaying) };
    }
    case 'next': {
      const next = (state.stepIndex < 2 ? state.stepIndex + 1 : 2) as 0 | 1 | 2;
      return { ...state, stepIndex: next, isPlaying: false, revision: state.revision + Number(state.isPlaying) };
    }
    case 'play':
      if (!state.isVisible || state.stepIndex >= 2) return state;
      return { ...state, isPlaying: true };
    case 'pause':
      return state.isPlaying ? { ...state, isPlaying: false, revision: state.revision + 1 } : state;
    case 'reset':
      return {
        ...state,
        filter: null,
        sort: null,
        steps: buildSqlTrace(state.datasetId, state.columns, null, null),
        stepIndex: 0,
        isPlaying: false,
        revision: state.revision + 1,
      };
    case 'tick': {
      if (!state.isPlaying || !state.isVisible || action.isVisible === false) return state;
      if (state.stepIndex >= 2) return { ...state, isPlaying: false, revision: state.revision + 1 };
      const next = (state.stepIndex + 1) as 0 | 1 | 2;
      return { ...state, stepIndex: next, isPlaying: next < 2, revision: state.revision + Number(next >= 2) };
    }
    case 'setFilter': {
      const nextFilter = action.filter;
      if (nextFilter !== null) {
        if (typeof nextFilter !== 'object' || !nextFilter || !state.columns.includes(nextFilter.column)) return state;
        if (!isSafeSqlValue(state.datasetId, nextFilter.column, nextFilter.value)) return state;
      }
      const cloned = nextFilter ? { column: nextFilter.column, value: nextFilter.value } : null;
      return {
        ...state,
        filter: cloned,
        steps: buildSqlTrace(state.datasetId, state.columns, cloned, state.sort),
        stepIndex: 0,
        isPlaying: false,
        revision: state.revision + 1,
      };
    }
    case 'setSort': {
      const nextSort = action.sort;
      if (nextSort !== null) {
        if (typeof nextSort !== 'object' || !nextSort || !state.columns.includes(nextSort.column)) return state;
        if (nextSort.direction !== 'asc' && nextSort.direction !== 'desc') return state;
      }
      const cloned = nextSort ? { column: nextSort.column, direction: nextSort.direction } : null;
      return {
        ...state,
        sort: cloned,
        steps: buildSqlTrace(state.datasetId, state.columns, state.filter, cloned),
        stepIndex: 0,
        isPlaying: false,
        revision: state.revision + 1,
      };
    }
  }
}

export function getSqlFilterOptions(state: SqlFilterState, column: string): readonly SqlCellValue[] {
  if (!state.columns.includes(column)) return [];
  const seen = new Set<SqlCellValue>();
  const values: SqlCellValue[] = [];
  for (const row of SYNTHETIC_SQL_DATASETS[state.datasetId]) {
    const val = row[column] ?? null;
    if (!seen.has(val)) {
      seen.add(val);
      values.push(val);
    }
  }
  return values;
}

export function getSqlFilterTimerInstruction(state: SqlFilterState): SimulationTimerInstruction {
  return { shouldRun: state.isPlaying && state.isVisible && state.stepIndex < 2, revision: state.revision };
}

export function getSqlFilterStatusText(state: SqlFilterState): string {
  const step = state.steps[state.stepIndex];
  const sourceCount = state.steps[0].rows.length;
  if (step.stage === 'source') {
    return `Bước 1/3 (Nguồn dữ liệu): ${step.rows.length} dòng từ ${state.datasetId}.`;
  }
  if (step.stage === 'where') {
    return state.filter
      ? `Bước 2/3 (Lọc WHERE): còn ${step.rows.length}/${sourceCount} dòng khớp ${formatSqlPredicate(state.filter)}.`
      : `Bước 2/3 (Lọc WHERE): không lọc, giữ nguyên ${step.rows.length} dòng.`;
  }
  return state.sort
    ? `Bước 3/3 (Sắp xếp ORDER BY): ${step.rows.length} dòng theo ${state.sort.column} (${state.sort.direction === 'asc' ? 'tăng dần' : 'giảm dần'}).`
    : `Bước 3/3 (Sắp xếp ORDER BY): giữ nguyên thứ tự ${step.rows.length} dòng.`;
}

export function createSimulationState(
  block: unknown,
): InteractionResult<PythonSumState | SqlFilterState> {
  const parsed = studentSimulationBlockSchema.safeParse(block);
  if (!parsed.success) return { ok: false, error: 'INVALID_SIMULATION_BLOCK' };
  return parsed.data.config.template === 'python-sum-v1'
    ? createPythonSumState(parsed.data)
    : createSqlFilterState(parsed.data);
}
