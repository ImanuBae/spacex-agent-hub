import { describe, expect, it } from 'vitest';
import type { StudentFlashcardsBlockV1, StudentSimulationBlockV1 } from '@spacex/contracts/dist/lesson-blocks.js';
import {
  createFlashcardsState,
  createPythonSumState,
  createSimulationState,
  createSqlFilterState,
  getFlashcardsStatusText,
  getFlashcardsTimerInstruction,
  getPythonSumStatusText,
  getPythonSumTimerInstruction,
  getSqlFilterOptions,
  getSqlFilterStatusText,
  getSqlFilterTimerInstruction,
  reduceFlashcards as strictReduceFlashcards,
  type FlashcardsState,
  type FlashcardsAction,
  type PythonSumAction,
  type SqlFilterAction,
  reducePythonSum,
  reduceSqlFilter,
  syncFlashcardsDeck,
} from './lesson-interactions';

// Immediate interactions in the original scenarios carry the current event identity.
type TestFlashcardsAction = FlashcardsAction extends infer A ? A extends FlashcardsAction ? Omit<A, 'revision' | 'cardId'> & { revision?: number; cardId?: string } : never : never;
function reduceFlashcards(state: FlashcardsState, action: TestFlashcardsAction): FlashcardsState {
  return strictReduceFlashcards(state, { revision: state.revision, cardId: state.currentCardId, ...action } as FlashcardsAction);
}

const BLOCK_ID = '11111111-1111-4111-8111-111111111111';
const CARD_1 = '22222222-2222-4222-8222-222222222221';
const CARD_2 = '22222222-2222-4222-8222-222222222222';
const CARD_3 = '22222222-2222-4222-8222-222222222223';
const CARD_UNKNOWN = '99999999-9999-4999-8999-999999999999';

function makeFlashcardsBlock(): StudentFlashcardsBlockV1 {
  return {
    kind: 'flashcards',
    schemaVersion: 1,
    id: BLOCK_ID,
    cards: [
      { id: CARD_1, front: 'Biến trong Python là gì?', back: 'Tên tham chiếu tới một giá trị.' },
      { id: CARD_2, front: 'WHERE dùng để làm gì?', back: 'Lọc các dòng thỏa điều kiện.' },
      { id: CARD_3, front: 'ORDER BY dùng để làm gì?', back: 'Sắp xếp thứ tự các dòng kết quả.' },
    ],
  };
}

function makePythonSimBlock(numbers: number[] = [3, 5, 2]): StudentSimulationBlockV1 {
  return {
    kind: 'simulation',
    schemaVersion: 1,
    id: BLOCK_ID,
    templateVersion: 1,
    description: 'Tính tổng tích lũy và trung bình danh sách số.',
    config: {
      template: 'python-sum-v1',
      numbers,
    },
  };
}

function makeSqlSimBlock(
  datasetId: 'demo-orders-v1' | 'demo-students-v1' | 'demo-courses-v1',
  columns: string[],
): StudentSimulationBlockV1 {
  return {
    kind: 'simulation',
    schemaVersion: 1,
    id: BLOCK_ID,
    templateVersion: 1,
    description: 'Mô phỏng lọc và sắp xếp bảng mẫu.',
    config: {
      template: 'sql-filter-v1',
      datasetId,
      columns,
    },
  } as StudentSimulationBlockV1;
}

describe('flashcards reducer', () => {
  it('blocks rating while on front face, never auto-grades, and completes exact once', () => {
    const init = createFlashcardsState(makeFlashcardsBlock());
    expect(init.ok).toBe(true);
    if (!init.ok) return;

    let state = init.state;
    expect(state.currentCardId).toBe(CARD_1);
    expect(state.face).toBe('front');
    expect(getFlashcardsTimerInstruction(state)).toEqual({
      active: true,
      autoAdvance: false,
      revision: 1,
      cardId: CARD_1,
    });
    expect(getFlashcardsStatusText(state)).toContain('Thẻ 1/3: đang ở mặt trước');

    // Cannot rate before flipping
    const denied = reduceFlashcards(state, { type: 'rate', cardId: CARD_1, rating: 'remember' });
    expect(denied).toBe(state);
    expect(Object.keys(denied.outcomes)).toHaveLength(0);

    // Flip then rate card 1 (review)
    state = reduceFlashcards(state, { type: 'flip', cardId: CARD_1 });
    expect(state.face).toBe('back');
    expect(getFlashcardsStatusText(state)).toContain('đã mở mặt sau');

    state = reduceFlashcards(state, { type: 'rate', cardId: CARD_1, rating: 'review' });
    expect(state.currentCardId).toBe(CARD_2);
    expect(state.face).toBe('front');

    // Card 2 (remember)
    state = reduceFlashcards(state, { type: 'flip', cardId: CARD_2 });
    state = reduceFlashcards(state, { type: 'rate', cardId: CARD_2, rating: 'remember' });
    expect(state.currentCardId).toBe(CARD_3);

    // Final card 3 (review) completes exact once
    state = reduceFlashcards(state, { type: 'flip', cardId: CARD_3 });
    state = reduceFlashcards(state, { type: 'rate', cardId: CARD_3, rating: 'review' });
    expect(state.completed).toBe(true);
    expect(state.currentCardId).toBeNull();
    expect(getFlashcardsTimerInstruction(state).active).toBe(false);
    expect(getFlashcardsStatusText(state)).toContain('đã nhớ 1/3 thẻ, cần ôn lại 2 thẻ');

    // No repeated submission after completion
    expect(reduceFlashcards(state, { type: 'flip' })).toBe(state);
    expect(reduceFlashcards(state, { type: 'rate', cardId: CARD_3, rating: 'remember' })).toBe(state);
  });

  it('repeats only review-marked cards in original stable order and prevents infinite loop', () => {
    const init = createFlashcardsState(makeFlashcardsBlock());
    if (!init.ok) throw new Error('expected valid flashcards');

    // Cannot restartReview before completion
    expect(reduceFlashcards(init.state, { type: 'restartReview' })).toBe(init.state);

    let state = init.state;
    // Mark CARD_1 review, CARD_2 remember, CARD_3 review
    state = reduceFlashcards(reduceFlashcards(state, { type: 'flip' }), {
      type: 'rate',
      cardId: CARD_1,
      rating: 'review',
    });
    state = reduceFlashcards(reduceFlashcards(state, { type: 'flip' }), {
      type: 'rate',
      cardId: CARD_2,
      rating: 'remember',
    });
    state = reduceFlashcards(reduceFlashcards(state, { type: 'flip' }), {
      type: 'rate',
      cardId: CARD_3,
      rating: 'review',
    });

    // Restart review round preserves stable original order [CARD_1, CARD_3]
    state = reduceFlashcards(state, { type: 'restartReview' });
    expect(state.round).toBe(2);
    expect(state.revision).toBe(2);
    expect(state.queue).toEqual([CARD_1, CARD_3]);
    expect(state.currentCardId).toBe(CARD_1);
    expect(state.completed).toBe(false);

    // Complete all as remember
    state = reduceFlashcards(reduceFlashcards(state, { type: 'flip' }), {
      type: 'rate',
      cardId: CARD_1,
      rating: 'remember',
    });
    state = reduceFlashcards(reduceFlashcards(state, { type: 'flip' }), {
      type: 'rate',
      cardId: CARD_3,
      rating: 'remember',
    });
    expect(state.completed).toBe(true);
    expect(getFlashcardsStatusText(state)).toContain('đã nhớ toàn bộ 2/2 thẻ');

    // No review cards left -> restartReview is a no-op (no infinite loop)
    expect(reduceFlashcards(state, { type: 'restartReview' })).toBe(state);
  });

  it('rejects duplicate/invalid IDs, stale revisions, invalid syncDeck, and keeps inputs immutable', () => {
    const raw = makeFlashcardsBlock();
    const dup = createFlashcardsState({
      ...raw,
      cards: [raw.cards[0], { ...raw.cards[0] }],
    });
    expect(dup.ok).toBe(false);

    const init = createFlashcardsState(raw);
    if (!init.ok) throw new Error('expected valid flashcards');

    // Mutating original input does not mutate state
    raw.cards[0]!.front = 'MUTATED';
    raw.cards.push({ id: CARD_UNKNOWN, front: 'Extra', back: 'Extra' });
    expect(init.state.cards).toHaveLength(3);
    expect(init.state.cards[0]?.front).toBe('Biến trong Python là gì?');

    // Invalid cardId on flip and rate are no-ops
    const flippedWrong = reduceFlashcards(init.state, { type: 'flip', cardId: CARD_UNKNOWN });
    expect(flippedWrong).toBe(init.state);

    const flipped = reduceFlashcards(init.state, { type: 'flip', cardId: CARD_1 });
    expect(reduceFlashcards(flipped, { type: 'rate', cardId: CARD_2, rating: 'remember' })).toBe(flipped);
    expect(reduceFlashcards(flipped, { type: 'rate', cardId: CARD_UNKNOWN, rating: 'remember' })).toBe(
      flipped,
    );

    // Reset increments revision; stale revision action is ignored
    const reset = reduceFlashcards(flipped, { type: 'reset' });
    expect(reset.revision).toBe(2);
    expect(reset.face).toBe('front');
    expect(reset.currentCardId).toBe(CARD_1);
    expect(reduceFlashcards(reset, { type: 'flip', revision: 1 })).toBe(reset);

    // syncDeck preserves unchanged deck, resets changed deck, fails closed on invalid deck
    const unchanged = syncFlashcardsDeck(flipped, makeFlashcardsBlock());
    expect(unchanged.ok && unchanged.state).toBe(flipped);

    const changedBlock = makeFlashcardsBlock();
    changedBlock.cards[0]!.front = 'Câu hỏi mới';
    const changed = syncFlashcardsDeck(flipped, changedBlock);
    expect(changed.ok).toBe(true);
    if (changed.ok) {
      expect(changed.state.revision).toBe(flipped.revision + 1);
      expect(changed.state.face).toBe('front');
    }

    const badSync = reduceFlashcards(flipped, { type: 'syncDeck', block: { invalid: true } });
    expect(badSync).toBe(flipped);
  });
});

describe('python-sum-v1 simulation reducer', () => {
  it('computes steps 0..N cumulative sums and average at end for [3,5,2] and +4', () => {
    const res = createSimulationState(makePythonSimBlock([3, 5, 2]));
    expect(res.ok).toBe(true);
    if (!res.ok || res.state.kind !== 'python-sum-v1') return;

    const s = res.state;
    expect(s.steps).toHaveLength(4);
    expect(s.steps.map((st) => st.runningTotal)).toEqual([0, 3, 8, 10]);
    expect(s.steps[0]?.average).toBeNull();
    expect(s.steps[2]?.average).toBeNull();
    expect(s.steps[3]?.average).toBeCloseTo(10 / 3, 10);
    expect(getPythonSumStatusText(s)).toContain('Bước 0/3');

    // Append 4 -> [3, 5, 2, 4], resets trace & bumps revision
    const moved = reducePythonSum(s, { type: 'next' });
    expect(moved.stepIndex).toBe(1);
    const updated = reducePythonSum(moved, { type: 'appendNumber', value: 4 });
    expect(updated.stepIndex).toBe(0);
    expect(updated.revision).toBe(2);
    expect(updated.numbers).toEqual([3, 5, 2, 4]);
    expect(updated.steps.map((st) => st.runningTotal)).toEqual([0, 3, 8, 10, 14]);
    expect(updated.steps[4]?.average).toBe(3.5);

    const atEnd = reducePythonSum(
      reducePythonSum(
        reducePythonSum(reducePythonSum(updated, { type: 'next' }), { type: 'next' }),
        { type: 'next' },
      ),
      { type: 'next' },
    );
    expect(getPythonSumStatusText(atEnd)).toContain('tổng 14, trung bình 3.5');
  });

  it('handles play/pause/tick, stale ticks, hidden visibility, manual stop, reset, bounds, and immutability', () => {
    const rawNumbers = [3, 5, 2];
    const init = createPythonSumState(makePythonSimBlock(rawNumbers));
    if (!init.ok) throw new Error('expected valid python simulation');

    // Mutating caller input does not mutate state
    rawNumbers[0] = 999;
    expect(init.state.numbers).toEqual([3, 5, 2]);

    let state = reducePythonSum(init.state, { type: 'play' });
    expect(state.isPlaying).toBe(true);
    expect(getPythonSumTimerInstruction(state)).toEqual({ shouldRun: true, revision: 1 });

    // Stale tick does not advance
    expect(reducePythonSum(state, { type: 'tick', revision: 999 })).toBe(state);

    // Hidden tick does not advance
    expect(reducePythonSum(state, { type: 'tick', revision: 1, isVisible: false })).toBe(state);

    // Valid tick advances
    state = reducePythonSum(state, { type: 'tick', revision: 1 });
    expect(state.stepIndex).toBe(1);
    expect(state.isPlaying).toBe(true);

    // Hiding pauses playback and blocks play
    const hidden = reducePythonSum(state, { type: 'setVisibility', visible: false });
    expect(hidden.isPlaying).toBe(false);
    expect(getPythonSumTimerInstruction(hidden).shouldRun).toBe(false);
    expect(reducePythonSum(hidden, { type: 'play' }).isPlaying).toBe(false);

    // Manual step stops playback
    const manual = reducePythonSum(state, { type: 'previous' });
    expect(manual.stepIndex).toBe(0);
    expect(manual.isPlaying).toBe(false);

    // Reset bumps revision so old tick cannot advance
    const playing = reducePythonSum(manual, { type: 'play' });
    const reset = reducePythonSum(playing, { type: 'reset' });
    expect(reset.revision).toBe(3);
    expect(reset.isPlaying).toBe(false);
    expect(reducePythonSum(reset, { type: 'tick', revision: 1 })).toBe(reset);

    // Exact bounds validation: reject out-of-range, non-integer, empty, >20
    expect(reducePythonSum(reset, { type: 'setNumbers', numbers: [] })).toBe(reset);
    expect(reducePythonSum(reset, { type: 'setNumbers', numbers: Array(21).fill(1) })).toBe(reset);
    expect(reducePythonSum(reset, { type: 'setNumbers', numbers: [1.5] })).toBe(reset);
    expect(reducePythonSum(reset, { type: 'setNumbers', numbers: [10001] })).toBe(reset);
    expect(reducePythonSum(reset, { type: 'setNumbers', numbers: [-10001] })).toBe(reset);
    expect(reducePythonSum(reset, { type: 'updateNumber', index: 0, value: Number.NaN })).toBe(reset);

    // Boundary values accepted
    const bounds = reducePythonSum(reset, { type: 'setNumbers', numbers: [-10000, 10000] });
    expect(bounds.numbers).toEqual([-10000, 10000]);
    expect(bounds.steps[2]?.runningTotal).toBe(0);
    expect(bounds.steps[2]?.average).toBe(0);
  });
});

describe('sql-filter-v1 simulation reducer', () => {
  it('enforces column allowlist, rejects duplicates, prevents hidden column leakage, and preserves immutability', () => {
    // Reject unknown column, cross-dataset column, duplicate columns, empty/over-5 columns
    expect(createSqlFilterState(makeSqlSimBlock('demo-orders-v1', ['id', 'secret'])).ok).toBe(false);
    expect(createSqlFilterState(makeSqlSimBlock('demo-orders-v1', ['id', 'score'])).ok).toBe(false);
    expect(createSqlFilterState(makeSqlSimBlock('demo-orders-v1', ['id', 'id'])).ok).toBe(false);
    expect(createSqlFilterState(makeSqlSimBlock('demo-orders-v1', [])).ok).toBe(false);
    expect(
      createSqlFilterState(
        makeSqlSimBlock('demo-orders-v1', ['id', 'customer', 'category', 'amount', 'status', 'extra']),
      ).ok,
    ).toBe(false);

    // Valid subset without 'id' or 'status'
    const cols = ['customer', 'amount'];
    const res = createSqlFilterState(makeSqlSimBlock('demo-orders-v1', cols));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Input array immutability
    cols.push('status');
    expect(res.state.columns).toEqual(['customer', 'amount']);

    // No hidden column leakage in rows, matchedIds, filter options, or filter/sort actions
    for (const row of res.state.steps[0].rows) {
      expect(Object.keys(row)).toEqual(['customer', 'amount']);
    }
    expect(res.state.steps[0].matchedIds).toEqual(['row-1', 'row-2', 'row-3', 'row-4', 'row-5']);
    expect(getSqlFilterOptions(res.state, 'status')).toEqual([]);
    expect(
      reduceSqlFilter(res.state, { type: 'setFilter', filter: { column: 'status', value: 'paid' } }),
    ).toBe(res.state);
    expect(
      reduceSqlFilter(res.state, { type: 'setSort', sort: { column: 'status', direction: 'asc' } }),
    ).toBe(res.state);

    // demo-courses-v1 includes expected educational title
    const courses = createSqlFilterState(makeSqlSimBlock('demo-courses-v1', ['id', 'title', 'credits']));
    expect(courses.ok).toBe(true);
    if (courses.ok) {
      expect(courses.state.steps[0].rows[0]?.['title']).toBe('Python tổng hợp');
    }
  });

  it('applies type-correct equality filters and stable numeric/string/null sorting across source->WHERE->ORDER BY', () => {
    const res = createSqlFilterState(
      makeSqlSimBlock('demo-students-v1', ['id', 'name', 'cohort', 'score', 'completed']),
    );
    if (!res.ok) throw new Error('expected valid sql state');

    let state = res.state;
    // Reject type mismatches
    expect(reduceSqlFilter(state, { type: 'setFilter', filter: { column: 'score', value: '85' } })).toBe(
      state,
    );
    expect(
      reduceSqlFilter(state, { type: 'setFilter', filter: { column: 'score', value: Number.NaN } }),
    ).toBe(state);
    expect(
      reduceSqlFilter(state, { type: 'setFilter', filter: { column: 'completed', value: 'true' } }),
    ).toBe(state);
    expect(reduceSqlFilter(state, { type: 'setFilter', filter: { column: 'cohort', value: null } })).toBe(
      state,
    );

    // Stable numeric + null sort ASC: 70 (E), 85 (A), 85 (C), 90 (B), null (D)
    const sortNumAsc = reduceSqlFilter(state, {
      type: 'setSort',
      sort: { column: 'score', direction: 'asc' },
    });
    expect(sortNumAsc.steps[2].matchedIds).toEqual(['STU-E', 'STU-A', 'STU-C', 'STU-B', 'STU-D']);

    // Stable numeric + null sort DESC: 90 (B), 85 (A before C), 70 (E), null (D)
    const sortNumDesc = reduceSqlFilter(state, {
      type: 'setSort',
      sort: { column: 'score', direction: 'desc' },
    });
    expect(sortNumDesc.steps[2].matchedIds).toEqual(['STU-B', 'STU-A', 'STU-C', 'STU-E', 'STU-D']);

    // Stable string sort ASC on cohort preserves A -> C -> E for K1, B -> D for K2
    const sortStrAsc = reduceSqlFilter(state, {
      type: 'setSort',
      sort: { column: 'cohort', direction: 'asc' },
    });
    expect(sortStrAsc.steps[2].matchedIds).toEqual(['STU-A', 'STU-C', 'STU-E', 'STU-B', 'STU-D']);

    // Exact null filter on nullable score column
    const nullFiltered = reduceSqlFilter(state, {
      type: 'setFilter',
      filter: { column: 'score', value: null },
    });
    expect(nullFiltered.steps[1].matchedIds).toEqual(['STU-D']);

    // Combine WHERE (cohort = 'K1') and ORDER BY (score DESC)
    state = reduceSqlFilter(state, { type: 'setFilter', filter: { column: 'cohort', value: 'K1' } });
    state = reduceSqlFilter(state, { type: 'setSort', sort: { column: 'score', direction: 'desc' } });
    expect(state.steps[0].matchedIds).toHaveLength(5);
    expect(state.steps[1].matchedIds).toEqual(['STU-A', 'STU-C', 'STU-E']);
    expect(state.steps[2].matchedIds).toEqual(['STU-A', 'STU-C', 'STU-E']);
    expect(getSqlFilterStatusText(state)).toContain('Bước 1/3');

    const step1 = reduceSqlFilter(state, { type: 'next' });
    expect(getSqlFilterStatusText(step1)).toContain('Bước 2/3');
    const step2 = reduceSqlFilter(step1, { type: 'next' });
    expect(getSqlFilterStatusText(step2)).toContain('Bước 3/3');
  });

  it('resets step and invalidates stale ticks on filter/sort/reset and pauses when hidden', () => {
    const res = createSqlFilterState(makeSqlSimBlock('demo-courses-v1', ['id', 'level', 'credits']));
    if (!res.ok) throw new Error('expected valid sql state');

    let state = reduceSqlFilter(res.state, { type: 'play' });
    expect(getSqlFilterTimerInstruction(state)).toEqual({ shouldRun: true, revision: 1 });
    state = reduceSqlFilter(state, { type: 'tick', revision: 1 });
    expect(state.stepIndex).toBe(1);

    // Changing filter resets stepIndex to 0, pauses playback, bumps revision
    const filtered = reduceSqlFilter(state, {
      type: 'setFilter',
      filter: { column: 'level', value: 'Cơ bản' },
    });
    expect(filtered.stepIndex).toBe(0);
    expect(filtered.isPlaying).toBe(false);
    expect(filtered.revision).toBe(2);

    // Stale tick from revision 1 is ignored
    expect(reduceSqlFilter(filtered, { type: 'tick', revision: 1 })).toBe(filtered);

    // Visibility false pauses and blocks tick
    const playing = reduceSqlFilter(filtered, { type: 'play' });
    const hidden = reduceSqlFilter(playing, { type: 'setVisibility', visible: false });
    expect(hidden.isPlaying).toBe(false);
    expect(reduceSqlFilter(hidden, { type: 'tick', revision: 2 })).toBe(hidden);

    // Explicit reset clears filter/sort and bumps revision
    const reset = reduceSqlFilter(hidden, { type: 'reset' });
    expect(reset.filter).toBeNull();
    expect(reset.sort).toBeNull();
    expect(reset.stepIndex).toBe(0);
    expect(reset.revision).toBe(4);
  });
});


describe('independent adversarial review', () => {
  it('denies missing or stale flashcard action identity even when the card ID repeats in a new deck', () => {
    const init=createFlashcardsState(makeFlashcardsBlock()); if(!init.ok) throw new Error(init.error);
    const s=init.state; const flip={type:'flip',cardId:CARD_1,revision:s.revision} as const;
    expect(strictReduceFlashcards(s,{type:'flip',cardId:CARD_1} as FlashcardsAction)).toBe(s);
    expect(strictReduceFlashcards(s,{type:'flip',revision:s.revision} as FlashcardsAction)).toBe(s);
    const changed=makeFlashcardsBlock(); changed.cards[0]!.front='New card content';
    const next=strictReduceFlashcards(s,{type:'syncDeck',block:changed,revision:s.revision});
    expect(next.revision).toBe(2); expect(strictReduceFlashcards(next,flip)).toBe(next);
    expect(strictReduceFlashcards(next,{type:'syncDeck',block:makeFlashcardsBlock(),revision:1})).toBe(next);
    const back=strictReduceFlashcards(next,{...flip,revision:2});
    expect(strictReduceFlashcards(back,{type:'rate',cardId:CARD_1,rating:'review',revision:1})).toBe(back);
    expect(s.cards[0]?.front).not.toBe(next.cards[0]?.front);
  });
  it('rejects duplicate late flashcard rating after the same review card returns',()=>{
    const b=makeFlashcardsBlock();b.cards=b.cards.slice(0,1);const i=createFlashcardsState(b);if(!i.ok)throw new Error(i.error);
    const s=i.state;const old={type:'rate',cardId:CARD_1,rating:'review',revision:1} as const;
    const back=strictReduceFlashcards(s,{type:'flip',cardId:CARD_1,revision:1});
    const complete=strictReduceFlashcards(back,old);const review=strictReduceFlashcards(complete,{type:'restartReview',revision:1});
    const backAgain=strictReduceFlashcards(review,{type:'flip',cardId:CARD_1,revision:2});
    expect(strictReduceFlashcards(backAgain,old)).toBe(backAgain);
    expect(complete.outcomes[CARD_1]).toBe('review'); expect(backAgain.outcomes).toEqual({});
  });
  it('rejects Python stale ticks after pause/resume, hidden/resume, manual stepping and completion/replay',()=>{
    const i=createPythonSumState(makePythonSimBlock([1,2]));if(!i.ok)throw new Error(i.error);const s=i.state;
    const playing=reducePythonSum(s,{type:'play'}); const old={type:'tick',revision:playing.revision} as const;
    for (const stopped of [reducePythonSum(playing,{type:'pause'}),reducePythonSum(playing,{type:'setVisibility',visible:false}),reducePythonSum(playing,{type:'previous'})]) {
      const visible=reducePythonSum(stopped,{type:'setVisibility',visible:true}); const resumed=reducePythonSum(visible,{type:'play'});
      expect(resumed.isPlaying).toBe(true);expect(reducePythonSum(resumed,old)).toBe(resumed);
    }
    const stage1=reducePythonSum(playing,old);const done=reducePythonSum(stage1,old);expect(done.isPlaying).toBe(false);
    const replay=reducePythonSum(reducePythonSum(done,{type:'previous'}),{type:'play'});expect(reducePythonSum(replay,old)).toBe(replay);
  });
  it('rejects unbounded or malformed type-asserted Python input and does not mutate arrays',()=>{
    const i=createPythonSumState(makePythonSimBlock());if(!i.ok)throw new Error(i.error);const s=i.state;
    expect(reducePythonSum(s,{type:'setNumbers',numbers:null} as unknown as PythonSumAction)).toBe(s);
    expect(reducePythonSum(s,{type:'setNumbers',numbers:Array(10000).fill(1)})).toBe(s);
    const values=[-10000,0,10000];const n=reducePythonSum(s,{type:'setNumbers',numbers:values});values[0]=99;
    expect(n.numbers).toEqual([-10000,0,10000]);expect(n.steps.at(-1)?.runningTotal).toBe(0);expect(s.numbers).toEqual([3,5,2]);
  });
  it('SQL teaching clauses use IS NULL, quoted literals, and explicit NULLS LAST consistent with computed rows',()=>{
    const i=createSqlFilterState(makeSqlSimBlock('demo-students-v1',['name','score','completed']));if(!i.ok)throw new Error(i.error);let s=i.state;
    s=reduceSqlFilter(s,{type:'setFilter',filter:{column:'score',value:null}});expect(s.steps[1].clause).toBe('WHERE score IS NULL');
    expect(s.steps[1].rows).toHaveLength(1);expect(s.steps[1].matchedIds).toEqual(['row-4']);expect(Object.keys(s.steps[1].rows[0]!).sort()).toEqual(['completed','name','score']);
    const sorted=reduceSqlFilter(s,{type:'setSort',sort:{column:'score',direction:'desc'}});expect(sorted.steps[2].clause).toBe('ORDER BY score DESC NULLS LAST');
    const quoted=reduceSqlFilter(s,{type:'setFilter',filter:{column:'name',value:"O'Neil"}});expect(quoted.steps[1].clause).toBe("WHERE name = 'O''Neil'");expect(quoted.steps[1].rows).toHaveLength(0);
    expect(reduceSqlFilter(s,{type:'setFilter',filter:undefined} as unknown as SqlFilterAction)).toBe(s);
    expect(reduceSqlFilter(s,{type:'setSort',sort:undefined} as unknown as SqlFilterAction)).toBe(s);
  });
  it('SQL stale callbacks cannot advance restarted playback and projection never leaks hidden ID',()=>{
    const i=createSqlFilterState(makeSqlSimBlock('demo-orders-v1',['amount']));if(!i.ok)throw new Error(i.error);const s=i.state;
    const playing=reduceSqlFilter(s,{type:'play'});const tick={type:'tick',revision:playing.revision} as const;
    for(const stopped of [reduceSqlFilter(playing,{type:'pause'}),reduceSqlFilter(playing,{type:'setVisibility',visible:false}),reduceSqlFilter(playing,{type:'previous'})]){
      const resumed=reduceSqlFilter(reduceSqlFilter(stopped,{type:'setVisibility',visible:true}),{type:'play'});expect(reduceSqlFilter(resumed,tick)).toBe(resumed);
    }
    const result=reduceSqlFilter(s,{type:'setSort',sort:{column:'amount',direction:'asc'}});
    expect(result.steps[2].matchedIds).toEqual(['row-4','row-1','row-3','row-2','row-5']);for(const row of result.steps.flatMap(x=>x.rows))expect(Object.keys(row)).toEqual(['amount']);
    expect(JSON.stringify(result)).not.toContain('ORD-');expect(getSqlFilterOptions(s,'id')).toEqual([]);
  });
});
