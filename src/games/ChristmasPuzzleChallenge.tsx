import { useEffect, useRef, useState } from 'react';
import { RotateCcw, CheckCircle2, XCircle, Star } from 'lucide-react';
import { PUZZLE_QUESTIONS, shuffleIndices } from '../../shared/puzzleQuestions.ts';
import { setSfxMuted, sfx } from './sfx.ts';
import { MobileGameShell } from '../components/mobile/MobileGameShell.tsx';

interface PuzzleProps {
  onMatchEnd?: (coinsEarned: number) => void;
  onExit: () => void;
}

const QUESTIONS_PER_ROUND = 8;

const MEMORY_SYMBOLS = ['★', '❄', '♣', '◆', '♥', '●'];

interface CardItem {
  id: number;
  symbol: string;
  color: string;
  flipped: boolean;
  matched: boolean;
}

function createMemoryDeck(): CardItem[] {
  const palette = ['#E58A00', '#1C80E3', '#1D9C58', '#E03E45', '#D946EF', '#F59E0B'];
  const pairs = MEMORY_SYMBOLS.flatMap((symbol, i) => [
    { symbol, color: palette[i] },
    { symbol, color: palette[i] },
  ]);
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  return pairs.map((p, idx) => ({
    id: idx,
    symbol: p.symbol,
    color: p.color,
    flipped: false,
    matched: false,
  }));
}

export function ChristmasPuzzleChallenge({ onMatchEnd, onExit }: PuzzleProps) {
  const [tab, setTab] = useState<'riddles' | 'memory'>('riddles');
  const [muted, setMuted] = useState(false);

  // Shuffled non-repeating deck across all 28 festive questions
  const deckOrderRef = useRef<number[]>(shuffleIndices(PUZZLE_QUESTIONS.length));
  const deckCursorRef = useRef(0);
  const drawNextQuestionIndex = () => {
    if (deckCursorRef.current >= deckOrderRef.current.length) {
      const lastIndex = deckOrderRef.current[deckOrderRef.current.length - 1];
      deckOrderRef.current = shuffleIndices(PUZZLE_QUESTIONS.length, lastIndex);
      deckCursorRef.current = 0;
    }
    const idx = deckOrderRef.current[deckCursorRef.current];
    deckCursorRef.current += 1;
    return idx;
  };

  const [roundStep, setRoundStep] = useState(0);
  const [questionPoolIdx, setQuestionPoolIdx] = useState<number>(() => {
    const first = deckOrderRef.current[0];
    deckCursorRef.current = 1;
    return first;
  });
  const [rScore, setRScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [rDone, setRDone] = useState(false);
  const [coinsEarned, setCoinsEarned] = useState(0);

  const [deck, setDeck] = useState<CardItem[]>(() => createMemoryDeck());
  const [openIds, setOpenIds] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [memLocked, setMemLocked] = useState(false);

  const currentRiddle = PUZZLE_QUESTIONS[questionPoolIdx];
  const allMatched = deck.every((c) => c.matched);

  useEffect(() => {
    setSfxMuted(muted);
  }, [muted]);

  useEffect(() => {
    if (openIds.length !== 2) return;
    setMemLocked(true);
    const [aId, bId] = openIds;
    const cardA = deck.find((c) => c.id === aId);
    const cardB = deck.find((c) => c.id === bId);
    setMoves((m) => m + 1);

    const timer = setTimeout(() => {
      if (cardA && cardB && cardA.symbol === cardB.symbol) {
        sfx.coin();
        setDeck((prev) =>
          prev.map((c) => (c.id === aId || c.id === bId ? { ...c, matched: true, flipped: true } : c))
        );
      } else {
        setDeck((prev) =>
          prev.map((c) => (c.id === aId || c.id === bId ? { ...c, flipped: false } : c))
        );
      }
      setOpenIds([]);
      setMemLocked(false);
    }, 620);

    return () => clearTimeout(timer);
  }, [openIds, deck]);

  const handleRiddlePick = (choiceIdx: number) => {
    if (picked !== null) return;
    setPicked(choiceIdx);
    let nextScore = rScore;
    if (choiceIdx === currentRiddle.answer) {
      sfx.coin();
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      const gain = 100 + nextStreak * 25 - (showHint ? 30 : 0);
      nextScore = rScore + gain;
      setRScore(nextScore);
    } else {
      sfx.error();
      setStreak(0);
    }

    setTimeout(() => {
      if (roundStep + 1 >= QUESTIONS_PER_ROUND) {
        const reward = Math.min(180, Math.max(25, Math.round(nextScore / 10)));
        setCoinsEarned(reward);
        onMatchEnd?.(reward);
        setRDone(true);
        sfx.win();
      } else {
        setRoundStep((s) => s + 1);
        setQuestionPoolIdx(drawNextQuestionIndex());
        setPicked(null);
        setShowHint(false);
      }
    }, 900);
  };

  const resetRiddles = () => {
    setRoundStep(0);
    setQuestionPoolIdx(drawNextQuestionIndex());
    setRScore(0);
    setStreak(0);
    setShowHint(false);
    setPicked(null);
    setRDone(false);
    setCoinsEarned(0);
  };

  const handleCardFlip = (cardId: number) => {
    if (memLocked) return;
    const target = deck.find((c) => c.id === cardId);
    if (!target || target.flipped || target.matched) return;
    sfx.flip();
    setDeck((prev) => prev.map((c) => (c.id === cardId ? { ...c, flipped: true } : c)));
    setOpenIds((ids) => [...ids, cardId]);
  };

  const resetMemory = () => {
    setDeck(createMemoryDeck());
    setOpenIds([]);
    setMoves(0);
    setMemLocked(false);
  };

  return (
    <MobileGameShell
      title="Christmas Puzzle Challenge"
      subtitle={tab === 'riddles' ? 'Riddle Rush' : 'Memory Match'}
      exitLabel="Leave"
      floatingHud
      muted={muted}
      onToggleMute={() => setMuted((m) => !m)}
      onRestart={tab === 'riddles' ? resetRiddles : resetMemory}
      onExit={onExit}
      allowBodyScroll
      topLeftHud={
        <div className="relative flex items-center gap-2 pl-9 pr-4 py-1 rounded-2xl party-hud-pill min-w-[88px]">
          <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-gradient-to-b from-[#4FC2FF] to-[#1272D9] border-[2.5px] border-[#092042] flex items-center justify-center shadow">
            <Star className="w-6 h-6 text-[#FFE46B] fill-[#FFE46B]" />
          </div>
          <span className="text-lg font-black text-[#FFE46B] party-stroke-text tabular-nums leading-none">
            {tab === 'riddles' ? rScore : moves}
          </span>
        </div>
      }
      topRightHud={
        <div className="flex items-center p-0.5 rounded-2xl party-hud-pill">
          <button
            type="button"
            onClick={() => {
              sfx.click();
              setTab('riddles');
            }}
            className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase ${
              tab === 'riddles' ? 'bg-[#FFE46B] text-[#4A2500]' : 'text-white'
            }`}
          >
            Riddles
          </button>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              setTab('memory');
            }}
            className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase ${
              tab === 'memory' ? 'bg-[#FFE46B] text-[#4A2500]' : 'text-white'
            }`}
          >
            Memory
          </button>
        </div>
      }
    >
      <div className="relative min-h-full w-full flex items-center justify-center p-4 pt-16 bg-gradient-to-b from-[#1EA5FF] via-[#5CD1FF] to-[#AEEAFF]">
        {tab === 'riddles' ? (
          <div className="relative z-10 max-w-xl w-full p-5 sm:p-7 rounded-[32px] party-card my-auto">
            {rDone ? (
              <div className="text-center space-y-4 py-3">
                <p className="text-xs font-black uppercase tracking-[0.2em] text-[#1C66BD]">
                  Riddle Rush Complete
                </p>
                <h3 className="font-display text-4xl font-bold text-[#102B54] tabular-nums">
                  {rScore} pts
                </h3>
                {coinsEarned > 0 && (
                  <p className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fef3c7] border border-[#f59e0b] text-xs font-black text-[#92400e]">
                    +{coinsEarned} Coins Earned!
                  </p>
                )}
                <button
                  type="button"
                  onClick={resetRiddles}
                  className="game-btn-gold w-full py-3.5 rounded-2xl border-[3px] border-[#6E3B00] inline-flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider"
                >
                  <RotateCcw className="w-4 h-4" />
                  New Shuffled Round
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-black tabular-nums text-[#1C66BD]">
                  <span>
                    Question {roundStep + 1} / {QUESTIONS_PER_ROUND}
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] uppercase border ${
                        currentRiddle.difficulty === 'hard'
                          ? 'bg-[#fee2e2] border-[#dc2626] text-[#991b1b]'
                          : currentRiddle.difficulty === 'medium'
                            ? 'bg-[#fef3c7] border-[#d97706] text-[#92400e]'
                            : 'bg-[#dcfce7] border-[#16a34a] text-[#166534]'
                      }`}
                    >
                      {currentRiddle.difficulty}
                    </span>
                    <span>Streak {streak}x</span>
                  </div>
                </div>

                <h3 className="font-display text-xl sm:text-2xl leading-snug text-[#102B54]">
                  {currentRiddle.question}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {currentRiddle.options.map((opt, idx) => {
                    const isRight = idx === currentRiddle.answer;
                    const isSelected = idx === picked;
                    let styles =
                      'bg-white border-[#163A6B]/30 text-[#102B54] hover:border-[#1268CC] shadow-[0_3px_0_rgba(22,58,107,0.18)]';
                    if (picked !== null) {
                      if (isRight) styles = 'bg-[#D6FBE5] border-[#1A7D4A] text-[#0E4A2B]';
                      else if (isSelected) styles = 'bg-[#FFE0E2] border-[#C8282D] text-[#7D1216]';
                    }
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleRiddlePick(idx)}
                        className={`p-4 rounded-2xl border-[3px] text-sm font-black text-left flex items-center justify-between gap-2 active:scale-97 transition-transform ${styles}`}
                      >
                        <span>{opt}</span>
                        {picked !== null && isRight && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                        {picked !== null && isSelected && !isRight && (
                          <XCircle className="w-4 h-4 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-1">
                  {showHint ? (
                    <p className="text-xs font-black text-[#8F5800] bg-[#FFF3BD] border-2 border-[#C98A08] rounded-xl p-2.5">
                      Hint: {currentRiddle.hint}
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowHint(true)}
                      className="text-xs font-bold text-[#1C66BD] underline underline-offset-4"
                    >
                      Reveal hint (-30 pts)
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="relative z-10 max-w-md w-full p-5 rounded-[32px] party-card space-y-4 my-auto">
            <div className="flex items-center justify-between text-xs font-black tabular-nums text-[#1C66BD]">
              <span>Moves: {moves}</span>
              <button
                type="button"
                onClick={resetMemory}
                className="inline-flex items-center gap-1 hover:text-[#102B54]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Shuffle
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2.5">
              {deck.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => handleCardFlip(card.id)}
                  aria-label={card.flipped || card.matched ? `Symbol ${card.symbol}` : 'Hidden tile'}
                  className={`aspect-square rounded-2xl border-[3px] text-2xl sm:text-3xl font-bold flex items-center justify-center transition-transform duration-150 active:scale-95 shadow-[0_4px_0_rgba(16,44,82,0.28)] ${
                    card.matched
                      ? 'bg-[#D6FBE5] border-[#1A7D4A]'
                      : card.flipped
                        ? 'bg-white border-[#F0A018]'
                        : 'bg-gradient-to-b from-[#4FC2FF] to-[#1474D6] border-[#0A3066] text-white party-stroke-text'
                  }`}
                  style={{ color: card.flipped || card.matched ? card.color : undefined }}
                >
                  {card.flipped || card.matched ? card.symbol : '?'}
                </button>
              ))}
            </div>

            {allMatched && (
              <div className="p-4 rounded-2xl bg-[#D6FBE5] border-[3px] border-[#1A7D4A] text-center space-y-2.5">
                <p className="text-sm font-black text-[#0E4A2B]">
                  All pairs matched in {moves} moves!
                </p>
                <button
                  type="button"
                  onClick={resetMemory}
                  className="game-btn-gold px-6 py-2.5 rounded-2xl border-[3px] border-[#6E3B00] text-xs font-black uppercase"
                >
                  Play Again
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </MobileGameShell>
  );
}
