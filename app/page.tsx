"use client";

import { useState, useEffect, useCallback, useRef } from "react";

// ─── Types ───────────────────────────────────────────────────────
type GameState = "start" | "playing" | "settings";
type LetterCase = "upper" | "lower" | "mixed";
type AnimState = "idle" | "entering" | "waiting" | "correct" | "wrong" | "pickup" | "driving" | "celebration";

interface Progress {
  correctCount: number;
  masteredLetters: string[];
  currentPool: string[];
  letterCase: LetterCase;
  totalCorrect: number;
}

// ─── Sound generation via Web Audio ──────────────────────────────
function playTone(freq: number, duration: number, type: OscillatorType = "square", vol = 0.15) {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {}
}

function playCorrectSound() {
  playTone(523, 0.15, "square", 0.12);
  setTimeout(() => playTone(659, 0.15, "square", 0.12), 100);
  setTimeout(() => playTone(784, 0.2, "square", 0.12), 200);
}

function playWrongSound() {
  playTone(200, 0.3, "sawtooth", 0.08);
}

function playCelebrationSound() {
  [523, 587, 659, 698, 784, 880, 988, 1047].forEach((f, i) => {
    setTimeout(() => playTone(f, 0.15, "square", 0.1), i * 80);
  });
}

function playPickupSound() {
  playTone(150, 0.2, "sawtooth", 0.1);
  setTimeout(() => playTone(300, 0.15, "triangle", 0.1), 150);
}

function playHonk() {
  playTone(220, 0.3, "sawtooth", 0.15);
  setTimeout(() => playTone(277, 0.4, "sawtooth", 0.15), 200);
}

// ─── Letter helpers ──────────────────────────────────────────────
const ALL_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const INITIAL_POOL = ["A", "B", "C", "D", "E"];

function formatLetter(letter: string, letterCase: LetterCase): string {
  if (letterCase === "lower") return letter.toLowerCase();
  if (letterCase === "upper") return letter.toUpperCase();
  return Math.random() > 0.5 ? letter.toLowerCase() : letter.toUpperCase();
}

function pickChoices(pool: string[], count = 3): string[] {
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(count, shuffled.length));
}

function getProgress(): Progress {
  if (typeof window === "undefined") return defaultProgress();
  try {
    const saved = localStorage.getItem("trash-truck-progress");
    if (saved) return JSON.parse(saved);
  } catch {}
  return defaultProgress();
}

function defaultProgress(): Progress {
  return { correctCount: 0, masteredLetters: [], currentPool: [...INITIAL_POOL], letterCase: "upper", totalCorrect: 0 };
}

function saveProgress(p: Progress) {
  try { localStorage.setItem("trash-truck-progress", JSON.stringify(p)); } catch {}
}

// ─── SVG Components ──────────────────────────────────────────────

function TrashTruck({ armUp, eyeHappy }: { armUp?: boolean; eyeHappy?: boolean }) {
  return (
    <svg viewBox="0 0 200 140" className="w-full h-full">
      {/* Body */}
      <rect x="30" y="40" width="140" height="60" rx="8" fill="#2E7D32" stroke="#1B5E20" strokeWidth="4"/>
      {/* Cabin */}
      <rect x="140" y="30" width="45" height="70" rx="6" fill="#43A047" stroke="#1B5E20" strokeWidth="4"/>
      {/* Window */}
      <rect x="148" y="38" width="28" height="22" rx="3" fill="#B3E5FC" stroke="#1B5E20" strokeWidth="2"/>
      {/* Eyes */}
      <circle cx="156" cy="47" r="4" fill="white"/>
      <circle cx="168" cy="47" r="4" fill="white"/>
      <circle cx={eyeHappy ? 157 : 156} cy={eyeHappy ? 46 : 47} r="2" fill="#1B5E20"/>
      <circle cx={eyeHappy ? 169 : 168} cy={eyeHappy ? 46 : 47} r="2" fill="#1B5E20"/>
      {eyeHappy && <>
        <path d="M152 50 Q156 53 160 50" stroke="#1B5E20" strokeWidth="1.5" fill="none"/>
        <path d="M164 50 Q168 53 172 50" stroke="#1B5E20" strokeWidth="1.5" fill="none"/>
      </>}
      {/* Mouth smile */}
      <path d={eyeHappy ? "M154 56 Q162 63 170 56" : "M156 56 Q162 60 168 56"} stroke="#1B5E20" strokeWidth="2" fill="none"/>
      {/* Hopper opening */}
      <rect x="35" y="42" width="30" height="15" rx="2" fill="#1B5E20"/>
      {/* Wheels */}
      <circle cx="70" cy="105" r="15" fill="#37474F" stroke="#263238" strokeWidth="3"/>
      <circle cx="70" cy="105" r="6" fill="#78909C"/>
      <circle cx="155" cy="105" r="15" fill="#37474F" stroke="#263238" strokeWidth="3"/>
      <circle cx="155" cy="105" r="6" fill="#78909C"/>
      {/* Mechanical arm */}
      <g transform={armUp ? "rotate(-45 35 70)" : "rotate(0 35 70)"} style={{ transition: "transform 0.5s ease-in-out" }}>
        <rect x="10" y="65" width="25" height="8" rx="2" fill="#FFB300" stroke="#F57F17" strokeWidth="2"/>
        <rect x="0" y="60" width="14" height="18" rx="2" fill="#FFB300" stroke="#F57F17" strokeWidth="2"/>
      </g>
      {/* Stripe detail */}
      <rect x="50" y="55" width="80" height="4" rx="2" fill="#66BB6A"/>
      <rect x="50" y="65" width="80" height="4" rx="2" fill="#66BB6A"/>
    </svg>
  );
}

function GarbageCan({ letter, onClick, state, index }: { letter: string; onClick: () => void; state: "normal" | "correct" | "wrong" | "picked"; index: number }) {
  const colors = ["#42A5F5", "#EF5350", "#AB47BC"];
  const darkColors = ["#1565C0", "#C62828", "#6A1B9A"];
  const fill = colors[index % 3];
  const dark = darkColors[index % 3];

  return (
    <button
      onClick={onClick}
      className={`transform transition-all duration-200 active:scale-95 ${
        state === "wrong" ? "wobble" : ""
      } ${state === "correct" ? "bounce-in" : ""} ${state === "picked" ? "opacity-0 -translate-y-20 transition-all duration-500" : ""}`}
      style={{ WebkitTapHighlightColor: "transparent" }}
    >
      <svg viewBox="0 0 100 130" className="w-24 h-32 sm:w-28 sm:h-36 drop-shadow-lg">
        {/* Can body */}
        <rect x="15" y="30" width="70" height="80" rx="6" fill={fill} stroke={dark} strokeWidth="4"/>
        {/* Can lid */}
        <rect x="10" y="20" width="80" height="16" rx="8" fill={dark} stroke="#263238" strokeWidth="3"/>
        {/* Handle */}
        <rect x="40" y="10" width="20" height="14" rx="4" fill={dark} stroke="#263238" strokeWidth="2"/>
        {/* Ridges */}
        <line x1="20" y1="55" x2="80" y2="55" stroke={dark} strokeWidth="2" opacity="0.4"/>
        <line x1="20" y1="75" x2="80" y2="75" stroke={dark} strokeWidth="2" opacity="0.4"/>
        <line x1="20" y1="95" x2="80" y2="95" stroke={dark} strokeWidth="2" opacity="0.4"/>
        {/* Letter */}
        <text x="50" y="80" textAnchor="middle" dominantBaseline="central"
          fontSize="36" fontWeight="bold" fontFamily="Arial, sans-serif"
          fill="white" stroke="#263238" strokeWidth="1.5">
          {letter}
        </text>
        {state === "correct" && (
          <circle cx="50" cy="70" r="45" fill="none" stroke="#FFD700" strokeWidth="4" className="pulse-glow" opacity="0.8"/>
        )}
      </svg>
    </button>
  );
}

function House({ color, index }: { color: string; index: number }) {
  const roofColors = ["#C62828", "#AD1457", "#4527A0", "#00695C"];
  const roof = roofColors[index % roofColors.length];
  return (
    <svg viewBox="0 0 120 120" className="w-20 h-20 sm:w-24 sm:h-24">
      {/* Roof */}
      <polygon points="10,60 60,15 110,60" fill={roof} stroke="#263238" strokeWidth="3"/>
      {/* Wall */}
      <rect x="20" y="58" width="80" height="55" fill={color} stroke="#263238" strokeWidth="3"/>
      {/* Door */}
      <rect x="45" y="78" width="25" height="35" rx="2" fill="#5D4037" stroke="#3E2723" strokeWidth="2"/>
      <circle cx="64" cy="96" r="2.5" fill="#FFD54F"/>
      {/* Window */}
      <rect x="28" y="66" width="14" height="14" rx="1" fill="#B3E5FC" stroke="#263238" strokeWidth="2"/>
      <rect x="78" y="66" width="14" height="14" rx="1" fill="#B3E5FC" stroke="#263238" strokeWidth="2"/>
      {/* Window cross */}
      <line x1="35" y1="66" x2="35" y2="80" stroke="#263238" strokeWidth="1"/>
      <line x1="28" y1="73" x2="42" y2="73" stroke="#263238" strokeWidth="1"/>
      <line x1="85" y1="66" x2="85" y2="80" stroke="#263238" strokeWidth="1"/>
      <line x1="78" y1="73" x2="92" y2="73" stroke="#263238" strokeWidth="1"/>
    </svg>
  );
}

function Cloud({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 60" className={`w-20 h-10 sm:w-28 sm:h-14 ${className || ""}`}>
      <ellipse cx="60" cy="35" rx="50" ry="20" fill="white" opacity="0.9"/>
      <ellipse cx="40" cy="28" rx="30" ry="18" fill="white" opacity="0.9"/>
      <ellipse cx="80" cy="30" rx="28" ry="16" fill="white" opacity="0.9"/>
      <ellipse cx="55" cy="22" rx="25" ry="15" fill="white" opacity="0.95"/>
    </svg>
  );
}

function Sun() {
  return (
    <svg viewBox="0 0 80 80" className="w-16 h-16 sm:w-20 sm:h-20">
      <circle cx="40" cy="40" r="20" fill="#FFD54F" stroke="#F9A825" strokeWidth="3"/>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
        <line key={angle} x1="40" y1="40" x2={40 + 32 * Math.cos((angle * Math.PI) / 180)} y2={40 + 32 * Math.sin((angle * Math.PI) / 180)} stroke="#FFD54F" strokeWidth="3" strokeLinecap="round"/>
      ))}
      {/* Happy face */}
      <circle cx="34" cy="37" r="2" fill="#F57F17"/>
      <circle cx="46" cy="37" r="2" fill="#F57F17"/>
      <path d="M34 44 Q40 50 46 44" stroke="#F57F17" strokeWidth="2" fill="none"/>
    </svg>
  );
}

function Confetti() {
  const colors = ["#E53935", "#1E88E5", "#FDD835", "#43A047", "#AB47BC", "#FF7043", "#00ACC1"];
  const pieces = Array.from({ length: 40 }, (_, i) => ({
    id: i,
    left: Math.random() * 100,
    delay: Math.random() * 2,
    duration: 2 + Math.random() * 2,
    color: colors[i % colors.length],
    size: 8 + Math.random() * 12,
    shape: Math.random() > 0.5 ? "circle" : "rect",
  }));

  return (
    <div className="fixed inset-0 pointer-events-none z-50">
      {pieces.map((p) => (
        <div
          key={p.id}
          className="absolute"
          style={{
            left: `${p.left}%`,
            top: "-20px",
            width: p.size,
            height: p.shape === "rect" ? p.size * 0.6 : p.size,
            backgroundColor: p.color,
            borderRadius: p.shape === "circle" ? "50%" : "2px",
            animation: `confetti-fall ${p.duration}s linear ${p.delay}s forwards`,
          }}
        />
      ))}
    </div>
  );
}

function SettingsPanel({ progress, onClose, onReset, onCaseChange }: {
  progress: Progress;
  onClose: () => void;
  onReset: () => void;
  onCaseChange: (c: LetterCase) => void;
}) {
  return (
    <div className="fixed inset-0 bg-black/50 z-40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-sm w-full shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-2xl font-bold text-gray-800 mb-4 text-center">⚙️ Settings</h2>

        <div className="mb-6">
          <p className="font-semibold text-gray-700 mb-2">Letter Style</p>
          <div className="flex gap-2">
            {(["upper", "lower", "mixed"] as LetterCase[]).map((c) => (
              <button
                key={c}
                onClick={() => onCaseChange(c)}
                className={`flex-1 py-3 rounded-xl font-bold text-lg transition-all ${
                  progress.letterCase === c
                    ? "bg-green-500 text-white shadow-lg scale-105"
                    : "bg-gray-100 text-gray-600"
                }`}
              >
                {c === "upper" ? "ABC" : c === "lower" ? "abc" : "AaBb"}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-6 bg-blue-50 rounded-xl p-4">
          <p className="text-sm text-gray-600">Letters learned: <span className="font-bold text-blue-600">{progress.masteredLetters.length}/26</span></p>
          <p className="text-sm text-gray-600">Total correct: <span className="font-bold text-green-600">{progress.totalCorrect}</span></p>
          <p className="text-sm text-gray-600">Current pool: <span className="font-bold">{progress.currentPool.join(", ")}</span></p>
        </div>

        <button
          onClick={onReset}
          className="w-full py-3 bg-red-400 hover:bg-red-500 text-white rounded-xl font-bold mb-3 transition-colors"
        >
          🔄 Reset Progress
        </button>

        <button
          onClick={onClose}
          className="w-full py-3 bg-green-500 hover:bg-green-600 text-white rounded-xl font-bold text-lg transition-colors"
        >
          ✅ Done
        </button>
      </div>
    </div>
  );
}

// ─── Main Game ───────────────────────────────────────────────────
export default function Home() {
  const [gameState, setGameState] = useState<GameState>("start");
  const [progress, setProgress] = useState<Progress>(defaultProgress);
  const [choices, setChoices] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const [animState, setAnimState] = useState<AnimState>("idle");
  const [canStates, setCanStates] = useState<("normal" | "correct" | "wrong" | "picked")[]>(["normal", "normal", "normal"]);
  const [showCelebration, setShowCelebration] = useState(false);
  const [truckX, setTruckX] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [houseColor, setHouseColor] = useState("#FDD835");
  const [houseIndex, setHouseIndex] = useState(0);
  const [encourageText, setEncourageText] = useState("");
  const correctInRow = useRef(0);

  // Load progress on mount
  useEffect(() => {
    setProgress(getProgress());
  }, []);

  const setupRound = useCallback((prog: Progress) => {
    const pool = prog.currentPool.length >= 3 ? prog.currentPool : [...INITIAL_POOL];
    const ch = pickChoices(pool, 3);
    const tgt = ch[Math.floor(Math.random() * ch.length)];
    setChoices(ch.map((l) => formatLetter(l, prog.letterCase)));
    setTarget(formatLetter(tgt, prog.letterCase));
    setCanStates(["normal", "normal", "normal"]);
    setAnimState("waiting");
    setEncourageText("");
    setHouseColor(["#FDD835", "#EF5350", "#42A5F5", "#AB47BC", "#FF7043", "#66BB6A"][Math.floor(Math.random() * 6)]);
    setHouseIndex((i) => i + 1);
  }, []);

  const startGame = () => {
    const prog = getProgress();
    setProgress(prog);
    setGameState("playing");
    setTruckX(0);
    setTimeout(() => {
      setupRound(prog);
    }, 500);
  };

  const handleCanTap = (index: number) => {
    if (animState !== "waiting") return;

    const tapped = choices[index];
    if (tapped.toUpperCase() === target.toUpperCase()) {
      // Correct!
      playCorrectSound();
      setAnimState("correct");
      const newStates: ("normal" | "correct" | "wrong" | "picked")[] = [...canStates];
      newStates[index] = "correct";
      setCanStates(newStates);

      correctInRow.current++;

      setTimeout(() => {
        playPickupSound();
        setAnimState("pickup");
        const pickStates: ("normal" | "correct" | "wrong" | "picked")[] = [...newStates];
        pickStates[index] = "picked";
        setCanStates(pickStates);
      }, 800);

      setTimeout(() => {
        // Update progress
        const newProg = { ...progress };
        newProg.correctCount++;
        newProg.totalCorrect++;

        // Expand pool every 3 correct for a letter group
        if (newProg.correctCount % 3 === 0 && newProg.currentPool.length < 26) {
          const nextIdx = newProg.currentPool.length;
          const toAdd = ALL_LETTERS.slice(nextIdx, nextIdx + 2);
          newProg.currentPool = [...newProg.currentPool, ...toAdd];
        }

        setProgress(newProg);
        saveProgress(newProg);

        // Check celebration
        if (newProg.totalCorrect % 5 === 0) {
          playCelebrationSound();
          playHonk();
          setShowCelebration(true);
          setAnimState("celebration");
          setTimeout(() => {
            setShowCelebration(false);
            driveToNext(newProg);
          }, 3000);
        } else {
          driveToNext(newProg);
        }
      }, 1500);
    } else {
      // Wrong
      playWrongSound();
      correctInRow.current = 0;
      const newStates: ("normal" | "correct" | "wrong" | "picked")[] = [...canStates];
      newStates[index] = "wrong";
      setCanStates(newStates);
      setEncourageText("Try again! 💪");
      setAnimState("wrong");
      setTimeout(() => {
        newStates[index] = "normal";
        setCanStates([...newStates]);
        setAnimState("waiting");
      }, 600);
    }
  };

  const driveToNext = (prog: Progress) => {
    setAnimState("driving");
    setTruckX(110);
    setTimeout(() => {
      setTruckX(-110);
      setTimeout(() => {
        setTruckX(0);
        setupRound(prog);
      }, 300);
    }, 800);
  };

  const handleReset = () => {
    const fresh = defaultProgress();
    fresh.letterCase = progress.letterCase;
    setProgress(fresh);
    saveProgress(fresh);
  };

  const handleCaseChange = (c: LetterCase) => {
    const updated = { ...progress, letterCase: c };
    setProgress(updated);
    saveProgress(updated);
  };

  // ─── Start Screen ─────────────────────────────────────────────
  if (gameState === "start") {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-sky-300 via-sky-200 to-green-300 overflow-hidden">
        {/* Sky decorations */}
        <div className="absolute top-4 left-4"><Sun /></div>
        <div className="absolute top-8 right-8 float"><Cloud /></div>
        <div className="absolute top-20 left-1/4 float" style={{ animationDelay: "1s" }}><Cloud /></div>

        {/* Title */}
        <div className="mb-2 sm:mb-4">
          <h1 className="text-4xl sm:text-6xl font-black text-center leading-tight">
            <span className="text-red-500 drop-shadow-md">Trash </span>
            <span className="text-green-600 drop-shadow-md">Truck</span>
          </h1>
          <h2 className="text-5xl sm:text-7xl font-black text-center text-yellow-400 drop-shadow-lg" style={{ WebkitTextStroke: "2px #F57F17" }}>
            ABCs
          </h2>
        </div>

        {/* Truck */}
        <div className="w-48 h-32 sm:w-64 sm:h-40 mb-4 float">
          <TrashTruck eyeHappy />
        </div>

        {/* Play button */}
        <button
          onClick={startGame}
          className="bg-green-500 hover:bg-green-600 active:bg-green-700 text-white font-black text-3xl sm:text-4xl px-12 sm:px-16 py-5 sm:py-6 rounded-full shadow-xl transform hover:scale-105 active:scale-95 transition-all border-b-4 border-green-700 pulse-glow"
        >
          ▶ PLAY!
        </button>

        {/* Settings gear */}
        <button
          onClick={() => { setProgress(getProgress()); setShowSettings(true); }}
          className="mt-6 text-3xl opacity-60 hover:opacity-100 transition-opacity"
        >
          ⚙️
        </button>

        {progress.totalCorrect > 0 && (
          <p className="mt-3 text-green-800 font-bold text-sm">⭐ {progress.totalCorrect} letters found!</p>
        )}

        {showSettings && (
          <SettingsPanel
            progress={progress}
            onClose={() => setShowSettings(false)}
            onReset={handleReset}
            onCaseChange={handleCaseChange}
          />
        )}

        {/* Ground */}
        <div className="absolute bottom-0 left-0 right-0 h-16 bg-green-500" />
        <div className="absolute bottom-12 left-0 right-0 h-8 bg-gray-500" />
      </div>
    );
  }

  // ─── Game Screen ───────────────────────────────────────────────
  return (
    <div className="fixed inset-0 flex flex-col bg-gradient-to-b from-sky-300 via-sky-200 to-sky-100 overflow-hidden">
      {showCelebration && <Confetti />}

      {/* Sky */}
      <div className="relative flex-shrink-0 h-20 sm:h-24">
        <div className="absolute top-2 right-4"><Sun /></div>
        <div className="absolute top-4 left-8 float"><Cloud /></div>
        {/* Settings */}
        <button
          onClick={() => { setShowSettings(true); }}
          className="absolute top-3 left-3 text-2xl z-30 bg-white/40 rounded-full w-10 h-10 flex items-center justify-center"
        >
          ⚙️
        </button>
        {/* Score */}
        <div className="absolute top-3 right-3 bg-white/60 rounded-full px-3 py-1 z-30">
          <span className="font-bold text-green-700">⭐ {progress.totalCorrect}</span>
        </div>
      </div>

      {/* Prompt */}
      <div className="flex-shrink-0 text-center py-2 sm:py-3 px-4">
        {animState === "waiting" || animState === "wrong" ? (
          <div className="bounce-in">
            <p className="text-2xl sm:text-3xl font-black text-gray-800 drop-shadow">
              Find the letter
            </p>
            <p className="text-5xl sm:text-6xl font-black text-yellow-500 mt-1" style={{ WebkitTextStroke: "2px #F57F17" }}>
              {target}
            </p>
          </div>
        ) : animState === "correct" || animState === "pickup" ? (
          <p className="text-3xl sm:text-4xl font-black text-green-500 bounce-in">🎉 Yes! That&apos;s {target}!</p>
        ) : animState === "celebration" ? (
          <div className="bounce-in">
            <p className="text-3xl sm:text-4xl font-black text-yellow-500">🌟 GREAT JOB! 🌟</p>
            <p className="text-xl font-bold text-green-600 mt-1">You found {progress.totalCorrect} letters!</p>
          </div>
        ) : animState === "driving" ? (
          <p className="text-2xl font-bold text-blue-600">🚛 Driving to the next house...</p>
        ) : null}
      </div>

      {/* Encouragement */}
      {encourageText && (
        <p className="text-center text-xl font-bold text-orange-500 bounce-in">{encourageText}</p>
      )}

      {/* Scene */}
      <div className="flex-1 relative min-h-0">
        {/* Houses background */}
        <div className="absolute top-0 left-0 right-0 flex justify-center gap-6 sm:gap-10 px-4">
          <House color={houseColor} index={houseIndex} />
          <House color="#B3E5FC" index={houseIndex + 1} />
        </div>

        {/* Garbage Cans */}
        <div className="absolute bottom-32 sm:bottom-36 left-0 right-0 flex justify-center gap-3 sm:gap-5 px-4">
          {choices.map((letter, i) => (
            <GarbageCan
              key={`${letter}-${i}-${houseIndex}`}
              letter={letter}
              index={i}
              state={canStates[i]}
              onClick={() => handleCanTap(i)}
            />
          ))}
        </div>

        {/* Truck */}
        <div
          className={`absolute bottom-8 sm:bottom-10 w-36 h-24 sm:w-44 sm:h-28 transition-all duration-700 ease-in-out ${animState === "driving" || animState === "entering" ? "" : "truck-bounce"}`}
          style={{
            left: "50%",
            transform: `translateX(calc(-50% + ${truckX}%))`,
          }}
        >
          <TrashTruck
            armUp={animState === "pickup"}
            eyeHappy={animState === "correct" || animState === "celebration" || animState === "pickup"}
          />
        </div>

        {/* Road */}
        <div className="absolute bottom-0 left-0 right-0">
          <div className="h-10 sm:h-12 bg-gray-600"/>
          <div className="absolute top-4 sm:top-5 left-0 right-0 flex justify-center gap-8">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="w-8 h-2 bg-yellow-300 rounded-full"/>
            ))}
          </div>
          <div className="h-4 bg-green-600"/>
        </div>
      </div>

      {showSettings && (
        <SettingsPanel
          progress={progress}
          onClose={() => setShowSettings(false)}
          onReset={handleReset}
          onCaseChange={handleCaseChange}
        />
      )}
    </div>
  );
}
