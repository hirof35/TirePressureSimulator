import { useState, useEffect, useRef } from 'react';
import {
  Gauge,
  Thermometer,
  //Wind,
  AlertTriangle,
  RefreshCw,
  Plus,
  Minus,
  Play,
  Pause,
  Car,
  Bike,
  Truck,
  Flame,
  Droplets,
  Activity,
  CheckCircle2,
  XCircle,
  Zap,
  Info
} from 'lucide-react';

// ==========================================
// 型定義 & 定数
// ==========================================

type PressureUnit = 'kPa' | 'PSI' | 'bar';

interface VehiclePreset {
  id: string;
  name: string;
  category: 'car' | 'bike' | 'truck';
  recommendedKpa: number;
  minSafeKpa: number;
  maxSafeKpa: number;
  burstKpa: number;
  volumeLiters: number; // タイヤ内容積（空気の入りやすさに影響）
  description: string;
}

const VEHICLE_PRESETS: VehiclePreset[] = [
  {
    id: 'sedan',
    name: '普通乗用車 (セダン/コンパクト)',
    category: 'car',
    recommendedKpa: 240,
    minSafeKpa: 200,
    maxSafeKpa: 280,
    burstKpa: 550,
    volumeLiters: 35,
    description: '一般的な乗用車の標準設定。乗り心地と燃費のバランス重視。'
  },
  {
    id: 'kei',
    name: '軽自動車',
    category: 'car',
    recommendedKpa: 220,
    minSafeKpa: 185,
    maxSafeKpa: 255,
    burstKpa: 480,
    volumeLiters: 22,
    description: '車重が軽いためやや低めの設定。容積が小さく空気圧変化が早い。'
  },
  {
    id: 'suv',
    name: 'SUV / ミニバン',
    category: 'truck',
    recommendedKpa: 260,
    minSafeKpa: 220,
    maxSafeKpa: 310,
    burstKpa: 620,
    volumeLiters: 52,
    description: '高荷重に対応するため高めの空気圧が必要。内容積が大きい。'
  },
  {
    id: 'sports',
    name: 'スポーツカー (サーキット/高速)',
    category: 'car',
    recommendedKpa: 230,
    minSafeKpa: 200,
    maxSafeKpa: 270,
    burstKpa: 600,
    volumeLiters: 38,
    description: '走行後の熱膨張を見越し、冷間時はやや低めにセットすることも多い。'
  },
  {
    id: 'roadbike',
    name: 'ロードバイク (700x25c)',
    category: 'bike',
    recommendedKpa: 700,
    minSafeKpa: 550,
    maxSafeKpa: 850,
    burstKpa: 1100,
    volumeLiters: 1.8,
    description: '高圧・極小容積。ポンピング数回で一気に圧力が上昇する。'
  }
];

const ATMOSPHERIC_KPA = 101.325; // 標準大気圧 (kPa)

// ==========================================
// ユーティリティ関数
// ==========================================

const convertPressure = (kpa: number, unit: PressureUnit): number => {
  switch (unit) {
    case 'kPa':
      return kpa;
    case 'PSI':
      return kpa * 0.1450377;
    case 'bar':
      return kpa * 0.01;
  }
};

const formatPressure = (kpa: number, unit: PressureUnit): string => {
  const val = convertPressure(kpa, unit);
  if (unit === 'kPa') return Math.round(val).toString();
  if (unit === 'PSI') return val.toFixed(1);
  return val.toFixed(2);
};

// ==========================================
// メインコンポーネント
// ==========================================

export default function TirePressureSimulator() {
  // 選択中の車両プリセット
  const [selectedPresetId, setSelectedPresetId] = useState<string>('sedan');
  const preset = VEHICLE_PRESETS.find((p) => p.id === selectedPresetId) || VEHICLE_PRESETS[0];

  // 表示単位
  const [unit, setUnit] = useState<PressureUnit>('kPa');

  // 物理状態 (基準温度20℃時のゲージ圧をベースとした物質量係数で管理)
  // P_abs * V / T = n * R = constant (空気漏れや充填がない限り一定)
  const [baseGaugeKpaAt20C, setBaseGaugeKpaAt20C] = useState<number>(240);
  const [ambientTempC, setAmbientTempC] = useState<number>(20); // 外気温 (℃)
  const [tireTempC, setTireTempC] = useState<number>(20); // タイヤ内部空気温度 (℃)

  // 走行・環境シミュレーション状態
  const [isDriving, setIsDriving] = useState<boolean>(false);
  const [speedKmh, setSpeedKmh] = useState<number>(80);
  const [hasSlowPuncture, setHasSlowPuncture] = useState<boolean>(false);
  const [isBurst, setIsBurst] = useState<boolean>(false);

  // 操作ボタン長押し用インターバル
  const holdIntervalRef = useRef<number | null>(null);

  // 現在の実際のゲージ圧 (kPa) をボイル＝シャルルの法則で計算
  // P_current_abs = P_base_abs * (T_current_K / T_base_K)
  const calculateCurrentKpa = (): number => {
    if (isBurst) return 0;
    const baseAbsKpa = baseGaugeKpaAt20C + ATMOSPHERIC_KPA;
    const baseTempK = 20 + 273.15;
    const currentTempK = tireTempC + 273.15;
    const currentAbsKpa = baseAbsKpa * (currentTempK / baseTempK);
    return Math.max(0, currentAbsKpa - ATMOSPHERIC_KPA);
  };

  const currentKpa = calculateCurrentKpa();

  // プリセット変更時のリセット
  const handleSelectPreset = (id: string) => {
    const newPreset = VEHICLE_PRESETS.find((p) => p.id === id);
    if (!newPreset) return;
    setSelectedPresetId(id);
    setBaseGaugeKpaAt20C(newPreset.recommendedKpa);
    setTireTempC(ambientTempC);
    setIsBurst(false);
    setHasSlowPuncture(false);
    setIsDriving(false);
  };

  // 外気温変更時、走行中でなければタイヤ温度も追従させる
  const handleAmbientTempChange = (newTemp: number) => {
    setAmbientTempC(newTemp);
    if (!isDriving) {
      setTireTempC(newTemp);
    }
  };

  // 空気の充填・排出 (容積に応じて変化量を調整)
  const adjustAir = (direction: 'inflate' | 'deflate', amountMultiplier = 1) => {
    if (isBurst) return;

    // 基準容積35Lに対する比率で変化スピードを調整（小さいタイヤほど早く変化）
    const volumeFactor = 35 / preset.volumeLiters;
    // 現在の温度を考慮して20℃換算の基準圧を操作
    const tempRatio = (20 + 273.15) / (tireTempC + 273.15);
    const deltaKpa = (direction === 'inflate' ? 4 : -4) * volumeFactor * amountMultiplier * tempRatio;

    setBaseGaugeKpaAt20C((prev) => {
      const next = Math.max(-ATMOSPHERIC_KPA + 1, prev + deltaKpa);
      // リアルタイム圧力チェックによるバースト判定
      const nextCurrentKpa = (next + ATMOSPHERIC_KPA) * ((tireTempC + 273.15) / (20 + 273.15)) - ATMOSPHERIC_KPA;
      if (nextCurrentKpa >= preset.burstKpa) {
        setIsBurst(true);
        setIsDriving(false);
        return 0;
      }
      return next;
    });
  };

  // ボタン長押しハンドラ
  const startHold = (direction: 'inflate' | 'deflate') => {
    adjustAir(direction, 0.5);
    if (holdIntervalRef.current) window.clearInterval(holdIntervalRef.current);
    holdIntervalRef.current = window.setInterval(() => {
      adjustAir(direction, 0.6);
    }, 60);
  };

  const stopHold = () => {
    if (holdIntervalRef.current) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopHold();
  }, []);

  // リアルタイム物理シミュレーションループ (走行発熱・自然冷却・スローパンクチャー)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (isBurst) return;

      // 1. 温度変化の計算
      setTireTempC((prevTemp) => {
        if (isDriving) {
          // 空気圧不足だとタイヤのたわみ（スタンディングウェーブ現象等）により異常発熱する
          const pressureRatio = currentKpa / preset.recommendedKpa;
          const underInflationPenalty = pressureRatio < 0.85 ? (0.85 - pressureRatio) * 85 : 0;

          // 目標平衡温度 = 外気温 + 速度による発熱 + 低圧による異常発熱
          const targetTemp = ambientTempC + speedKmh * 0.28 + underInflationPenalty;
          const diff = targetTemp - prevTemp;
          return prevTemp + diff * 0.05;
        } else {
          // 停車中は外気温に向かって徐々に冷却・順応
          const diff = ambientTempC - prevTemp;
          if (Math.abs(diff) < 0.05) return ambientTempC;
          return prevTemp + diff * 0.04;
        }
      });

      // 2. スローパンクチャーによる空気漏れ
      if (hasSlowPuncture) {
        setBaseGaugeKpaAt20C((prev) => {
          const leakRate = Math.max(0.2, (prev / preset.recommendedKpa) * 1.4);
          return Math.max(0, prev - leakRate);
        });
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [isDriving, speedKmh, ambientTempC, hasSlowPuncture, isBurst, currentKpa, preset.recommendedKpa]);

  // バースト監視（温度上昇によるバースト）
  useEffect(() => {
    if (!isBurst && currentKpa >= preset.burstKpa) {
      setIsBurst(true);
      setIsDriving(false);
    }
  }, [currentKpa, preset.burstKpa, isBurst]);

  // 適正値にワンクリック調整（冷間調整・または現在温度での調整）
  const setToRecommended = () => {
    setIsBurst(false);
    // 現在のタイヤ温度において推奨値になるよう物質量をセット
    const targetAbsKpa = preset.recommendedKpa + ATMOSPHERIC_KPA;
    const baseAbsKpa = targetAbsKpa * ((20 + 273.15) / (tireTempC + 273.15));
    setBaseGaugeKpaAt20C(baseAbsKpa - ATMOSPHERIC_KPA);
  };

  // ==========================================
  // ステータス判定
  // ==========================================
  type StatusType = 'burst' | 'danger-low' | 'warning-low' | 'optimal' | 'warning-high' | 'danger-high';

  const getStatus = (): {
    type: StatusType;
    label: string;
    color: string;
    bgColor: string;
    borderColor: string;
    advice: string;
  } => {
    if (isBurst) {
      return {
        type: 'burst',
        label: 'タイヤバースト (破裂)',
        color: 'text-red-500',
        bgColor: 'bg-red-950/60',
        borderColor: 'border-red-500',
        advice: '限界空気圧を超過しタイヤが破裂しました。新品タイヤへの交換（リセット）が必要です。'
      };
    }
    if (currentKpa < preset.minSafeKpa * 0.75) {
      return {
        type: 'danger-low',
        label: '危険：極度の空気圧不足',
        color: 'text-red-400',
        bgColor: 'bg-red-950/40',
        borderColor: 'border-red-500/60',
        advice: '走行不能レベルです。高速走行するとスタンディングウェーブ現象によりバーストの危険が極めて高い状態です。'
      };
    }
    if (currentKpa < preset.minSafeKpa) {
      return {
        type: 'warning-low',
        label: '注意：空気圧不足',
        color: 'text-amber-400',
        bgColor: 'bg-amber-950/40',
        borderColor: 'border-amber-500/60',
        advice: '転がり抵抗が増えて燃費が悪化し、タイヤの両肩（ショルダー部）が偏摩耗しやすくなります。補充してください。'
      };
    }
    if (currentKpa <= preset.maxSafeKpa) {
      return {
        type: 'optimal',
        label: '適正空気圧 (良好)',
        color: 'text-emerald-400',
        bgColor: 'bg-emerald-950/40',
        borderColor: 'border-emerald-500/60',
        advice: 'メーカー指定の適正範囲内です。グリップ力・乗り心地・耐摩耗性のバランスが最適化されています。'
      };
    }
    if (currentKpa < preset.burstKpa * 0.85) {
      return {
        type: 'warning-high',
        label: '注意：空気圧過多',
        color: 'text-amber-400',
        bgColor: 'bg-amber-950/40',
        borderColor: 'border-amber-500/60',
        advice: '接地面積が減少し、路面の凹凸を拾いやすく乗り心地が悪化します。トレッド中央部が偏摩耗します。'
      };
    }
    return {
      type: 'danger-high',
      label: '危険：バースト寸前 (超高圧)',
      color: 'text-red-400',
      bgColor: 'bg-red-950/50',
      borderColor: 'border-red-500',
      advice: 'タイヤの構造限界に近づいています！直ちにエア抜きを行ってください。'
    };
  };

  const status = getStatus();

  // ==========================================
  // アナログゲージ計算
  // ==========================================
  const gaugeMaxKpa = preset.id === 'roadbike' ? 1200 : 600;
  const clampedKpa = Math.min(gaugeMaxKpa, Math.max(0, currentKpa));
  // -135度 〜 +135度 (270度スイープ)
  const needleAngle = -135 + (clampedKpa / gaugeMaxKpa) * 270;

  // 適正ゾーンの円弧角度計算
  const startSafeAngle = -135 + (preset.minSafeKpa / gaugeMaxKpa) * 270;
  const endSafeAngle = -135 + (Math.min(gaugeMaxKpa, preset.maxSafeKpa) / gaugeMaxKpa) * 270;

  const polarToCartesian = (cx: number, cy: number, r: number, angleInDegrees: number) => {
    const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
    return {
      x: cx + r * Math.cos(angleInRadians),
      y: cy + r * Math.sin(angleInRadians)
    };
  };

  const describeArc = (cx: number, cy: number, r: number, startAngle: number, endAngle: number) => {
    const start = polarToCartesian(cx, cy, r, endAngle);
    const end = polarToCartesian(cx, cy, r, startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
    return ['M', start.x, start.y, 'A', r, r, 0, largeArcFlag, 0, end.x, end.y].join(' ');
  };

  // ==========================================
  // タイヤ断面変形ビジュアル計算
  // ==========================================
  // 推奨値に対する比率 (0.0 〜 2.0+)
  const pressureRatio = isBurst ? 0.1 : Math.min(2.0, Math.max(0.15, currentKpa / preset.recommendedKpa));
  // 低圧ほど潰れ（縦に縮み、横に膨らむ）、高圧ほど丸くパンパンになる
  const tireSquashY = isBurst ? 22 : Math.max(-6, (1 - pressureRatio) * 24);
  const sidewallBulgeX = isBurst ? 28 : Math.max(-8, (1 - pressureRatio) * 26);
  const contactPatchWidth = isBurst ? 130 : Math.min(125, Math.max(36, 76 + (1 - pressureRatio) * 55));

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6 font-sans selection:bg-cyan-500/30">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* ヘッダー */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-cyan-500/10 border border-cyan-500/30 rounded-xl text-cyan-400">
              <Gauge className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                タイヤ空気圧・物理演算シミュレーター
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  TS / Physics
                </span>
              </h1>
              <p className="text-xs md:text-sm text-slate-400 mt-0.5">
                ボイル＝シャルルの法則に基づく温度変化・走行発熱・接地面変形のリアルタイム検証
              </p>
            </div>
          </div>

          {/* 単位切り替え & リセット */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
              {(['kPa', 'PSI', 'bar'] as PressureUnit[]).map((u) => (
                <button
                  key={u}
                  onClick={() => setUnit(u)}
                  className={`px-3.5 py-1.5 rounded-lg text-sm font-mono font-semibold transition-all ${
                    unit === u
                      ? 'bg-cyan-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>

            <button
              onClick={setToRecommended}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm font-medium text-slate-200 transition-colors"
              title="現在の温度でメーカー推奨値に調整"
            >
              <RefreshCw className="w-4 h-4 text-cyan-400" />
              <span>適正値に調整</span>
            </button>
          </div>
        </header>

        {/* 車両プリセット選択バー */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {VEHICLE_PRESETS.map((item) => {
            const isSelected = item.id === selectedPresetId;
            return (
              <button
                key={item.id}
                onClick={() => handleSelectPreset(item.id)}
                className={`text-left p-3 rounded-xl border transition-all flex flex-col justify-between ${
                  isSelected
                    ? 'bg-cyan-950/40 border-cyan-500/70 shadow-lg shadow-cyan-950/20'
                    : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className={isSelected ? 'text-cyan-400' : 'text-slate-400'}>
                    {item.category === 'car' && <Car className="w-4 h-4" />}
                    {item.category === 'truck' && <Truck className="w-4 h-4" />}
                    {item.category === 'bike' && <Bike className="w-4 h-4" />}
                  </span>
                  <span className="text-xs font-mono text-slate-400">
                    指定: {formatPressure(item.recommendedKpa, unit)} {unit}
                  </span>
                </div>
                <div className="font-semibold text-xs sm:text-sm text-slate-100 line-clamp-1">
                  {item.name}
                </div>
              </button>
            );
          })}
        </section>

        {/* メインダッシュボード: 3カラム構成 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 左カラム: 精密エアプレッシャーゲージ (5カラム) */}
          <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-between shadow-xl relative overflow-hidden">
            <div className="w-full flex items-center justify-between text-xs text-slate-400 font-mono mb-2">
              <span>PRECISION TIRE GAUGE</span>
              <span>MAX: {formatPressure(gaugeMaxKpa, unit)} {unit}</span>
            </div>

            {/* SVG アナログ・デジタル複合ゲージ */}
            <div className="relative w-full max-w-[300px] aspect-square flex items-center justify-center my-2">
              <svg viewBox="0 0 260 260" className="w-full h-full drop-shadow-2xl">
                {/* 外枠ベゼル */}
                <circle cx="130" cy="130" r="122" fill="#0f172a" stroke="#334155" strokeWidth="4" />
                <circle cx="130" cy="130" r="114" fill="#020617" stroke="#1e293b" strokeWidth="2" />

                {/* 背景トラック弧 */}
                <path
                  d={describeArc(130, 130, 96, -135, 135)}
                  fill="none"
                  stroke="#1e293b"
                  strokeWidth="12"
                  strokeLinecap="round"
                />

                {/* 適正空気圧グリーンゾーン */}
                <path
                  d={describeArc(130, 130, 96, startSafeAngle, endSafeAngle)}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="12"
                  strokeOpacity="0.45"
                />

                {/* 高圧危険ゾーン */}
                <path
                  d={describeArc(130, 130, 96, endSafeAngle, 135)}
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="12"
                  strokeOpacity="0.35"
                />

                {/* 目盛り線と数値 */}
                {Array.from({ length: 13 }).map((_, idx) => {
                  const ratio = idx / 12;
                  const angle = -135 + ratio * 270;
                  const valKpa = ratio * gaugeMaxKpa;
                  const isMajor = idx % 2 === 0;
                  const p1 = polarToCartesian(130, 130, isMajor ? 82 : 87, angle);
                  const p2 = polarToCartesian(130, 130, 96, angle);
                  const textPos = polarToCartesian(130, 130, 68, angle);

                  return (
                    <g key={idx}>
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={isMajor ? '#cbd5e1' : '#64748b'}
                        strokeWidth={isMajor ? 2.5 : 1.5}
                      />
                      {isMajor && (
                        <text
                          x={textPos.x}
                          y={textPos.y}
                          fill="#94a3b8"
                          fontSize="10"
                          fontFamily="monospace"
                          fontWeight="bold"
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          {unit === 'bar'
                            ? convertPressure(valKpa, unit).toFixed(1)
                            : Math.round(convertPressure(valKpa, unit))}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* デジタル表示窓 (ゲージ下部) */}
                <rect
                  x="76"
                  y="162"
                  width="108"
                  height="42"
                  rx="8"
                  fill="#090d16"
                  stroke="#334155"
                  strokeWidth="1.5"
                />
                <text
                  x="130"
                  y="181"
                  fill={isBurst ? '#ef4444' : '#22d3ee'}
                  fontSize="19"
                  fontFamily="monospace"
                  fontWeight="bold"
                  textAnchor="middle"
                >
                  {isBurst ? 'ERR' : formatPressure(currentKpa, unit)}
                </text>
                <text
                  x="130"
                  y="196"
                  fill="#64748b"
                  fontSize="9"
                  fontFamily="monospace"
                  textAnchor="middle"
                >
                  {unit} (GAUGE)
                </text>

                {/* ゲージ指針 */}
                <g transform={`rotate(${needleAngle} 130 130)`}>
                  <polygon points="127,138 133,138 130.8,36 129.2,36" fill="#f43f5e" />
                  <circle cx="130" cy="130" r="11" fill="#1e293b" stroke="#64748b" strokeWidth="2.5" />
                  <circle cx="130" cy="130" r="4" fill="#f43f5e" />
                </g>
              </svg>
            </div>

            {/* 空気充填・減圧コントロールボタン */}
            <div className="w-full grid grid-cols-2 gap-3 mt-2">
              <button
                onMouseDown={() => startHold('deflate')}
                onMouseUp={stopHold}
                onMouseLeave={stopHold}
                onTouchStart={(e) => {
                  e.preventDefault();
                  startHold('deflate');
                }}
                onTouchEnd={stopHold}
                disabled={isBurst || currentKpa <= 0}
                className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 disabled:opacity-40 border border-slate-700 font-semibold text-sm transition-all select-none"
              >
                <Minus className="w-4 h-4 text-amber-400" />
                <span>エア抜き (減圧)</span>
              </button>

              <button
                onMouseDown={() => startHold('inflate')}
                onMouseUp={stopHold}
                onMouseLeave={stopHold}
                onTouchStart={(e) => {
                  e.preventDefault();
                  startHold('inflate');
                }}
                onTouchEnd={stopHold}
                disabled={isBurst}
                className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 active:bg-cyan-400 disabled:opacity-40 text-slate-950 font-bold text-sm shadow-lg shadow-cyan-950/40 transition-all select-none"
              >
                <Plus className="w-4 h-4" />
                <span>コンプレッサー充填</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-2 text-center">
              ※ボタン長押しで連続充填・減圧（容積 {preset.volumeLiters}L に応じて速度変化）
            </p>
          </div>

          {/* 中央カラム: タイヤ断面＆接地面ビジュアライザー (4カラム) */}
          <div className="lg:col-span-4 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-cyan-400" />
                  タイヤ断面・接地形状モデル
                </h2>
                <span className="text-xs font-mono text-slate-400">
                  推奨比: {Math.round((currentKpa / preset.recommendedKpa) * 100)}%
                </span>
              </div>

              {/* SVG タイヤ断面図 */}
              <div className="bg-slate-950/90 border border-slate-800/80 rounded-xl p-4 flex flex-col items-center justify-center relative h-[240px]">
                {/* 温度ヒートグロー */}
                <div
                  className="absolute inset-0 rounded-xl transition-opacity duration-500 pointer-events-none"
                  style={{
                    background: `radial-gradient(circle at 50% 60%, rgba(239, 68, 68, ${Math.min(
                      0.35,
                      Math.max(0, (tireTempC - 35) / 140)
                    )}), transparent 70%)`
                  }}
                />

                <svg viewBox="0 0 240 200" className="w-full h-full overflow-visible">
                  {/* 路面 */}
                  <line x1="15" y1="175" x2="225" y2="175" stroke="#475569" strokeWidth="3" />
                  <rect x="15" y="175" width="210" height="14" fill="#1e293b" opacity="0.5" />

                  {/* 接地面ハイライト（荷重分布） */}
                  {!isBurst && (
                    <line
                      x1={120 - contactPatchWidth / 2}
                      y1="175"
                      x2={120 + contactPatchWidth / 2}
                      y2="175"
                      stroke={
                        status.type === 'optimal'
                          ? '#10b981'
                          : status.type.includes('warning')
                          ? '#f59e0b'
                          : '#ef4444'
                      }
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                  )}

                  {/* タイヤゴム断面（空気圧でサイドウォールの膨らみと高さが変化） */}
                  {!isBurst ? (
                    <path
                      d={`
                        M 82 55
                        C ${55 - sidewallBulgeX} ${95 + tireSquashY * 0.4},
                          ${42 - sidewallBulgeX * 1.2} ${155 + tireSquashY * 0.5},
                          ${120 - contactPatchWidth / 2} 173
                        L ${120 + contactPatchWidth / 2} 173
                        C ${198 + sidewallBulgeX * 1.2} ${155 + tireSquashY * 0.5},
                          ${185 + sidewallBulgeX} ${95 + tireSquashY * 0.4},
                          158 55
                        Z
                      `}
                      fill="#1e293b"
                      stroke={tireTempC > 65 ? '#f97316' : '#64748b'}
                      strokeWidth="7"
                      strokeLinejoin="round"
                    />
                  ) : (
                    /* バースト時の破裂表現 */
                    <g>
                      <path
                        d="M 82 55 Q 45 110 55 173 L 95 173 L 85 135 L 105 120"
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth="6"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 158 55 Q 195 110 185 173 L 145 173 L 155 135 L 135 120"
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth="6"
                        strokeLinecap="round"
                      />
                      <text
                        x="120"
                        y="135"
                        fill="#ef4444"
                        fontSize="14"
                        fontWeight="bold"
                        textAnchor="middle"
                      >
                        BURST!
                      </text>
                    </g>
                  )}

                  {/* 内部空気圧インジケーター矢印 */}
                  {!isBurst && currentKpa > 20 && (
                    <g opacity={Math.min(1, 0.3 + pressureRatio * 0.5)} stroke="#38bdf8" strokeWidth="1.5">
                      <line x1="120" y1="115" x2="120" y2="155" />
                      <polyline points="116,150 120,156 124,150" fill="none" />
                      <line x1="120" y1="115" x2={80 - sidewallBulgeX * 0.4} y2="125" />
                      <line x1="120" y1="115" x2={160 + sidewallBulgeX * 0.4} y2="125" />
                    </g>
                  )}

                  {/* ホイールリム（上部） */}
                  <path
                    d="M 76 30 L 164 30 L 160 58 L 80 58 Z"
                    fill="#334155"
                    stroke="#94a3b8"
                    strokeWidth="2"
                  />
                  <rect x="92" y="18" width="56" height="12" rx="2" fill="#475569" />

                  {/* 接地面幅の寸法線 */}
                  <text x="120" y="195" fill="#94a3b8" fontSize="10" fontFamily="monospace" textAnchor="middle">
                    接地面幅: {isBurst ? '---' : `${Math.round(contactPatchWidth * 2.2)} mm`} / タイヤ内温:{' '}
                    {tireTempC.toFixed(1)}℃
                  </text>
                </svg>
              </div>
            </div>

            {/* 診断ステータスカード */}
            <div className={`mt-4 p-4 rounded-xl border ${status.bgColor} ${status.borderColor} transition-colors`}>
              <div className="flex items-center gap-2 font-bold text-sm mb-1.5">
                {status.type === 'optimal' ? (
                  <CheckCircle2 className={`w-5 h-5 ${status.color} shrink-0`} />
                ) : status.type === 'burst' ? (
                  <XCircle className={`w-5 h-5 ${status.color} shrink-0`} />
                ) : (
                  <AlertTriangle className={`w-5 h-5 ${status.color} shrink-0`} />
                )}
                <span className={status.color}>{status.label}</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{status.advice}</p>
            </div>
          </div>

          {/* 右カラム: 環境・走行条件シミュレーター (3カラム) */}
          <div className="lg:col-span-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between shadow-xl space-y-5">
            <div className="space-y-5">
              <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2 border-b border-slate-800 pb-3">
                <Zap className="w-4 h-4 text-amber-400" />
                環境 & 走行シミュレーション
              </h2>

              {/* 外気温スライダー */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 flex items-center gap-1.5 font-medium">
                    <Thermometer className="w-3.5 h-3.5 text-cyan-400" />
                    外気温 (季節変化)
                  </span>
                  <span className="font-mono font-bold text-cyan-300">{ambientTempC} ℃</span>
                </div>
                <input
                  type="range"
                  min={-15}
                  max={45}
                  step={1}
                  value={ambientTempC}
                  onChange={(e) => handleAmbientTempChange(Number(e.target.value))}
                  className="w-full accent-cyan-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>真冬 -15℃</span>
                  <span>標準 20℃</span>
                  <span>猛暑 45℃</span>
                </div>
              </div>

              {/* 走行シミュレーション */}
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-orange-400" />
                    走行テスト (摩擦発熱)
                  </span>
                  <button
                    onClick={() => !isBurst && setIsDriving(!isDriving)}
                    disabled={isBurst}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                      isDriving
                        ? 'bg-orange-500 text-slate-950'
                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    {isDriving ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    <span>{isDriving ? '走行中' : '停車中'}</span>
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>巡航速度</span>
                    <span className="font-mono text-slate-200">{speedKmh} km/h</span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={220}
                    step={10}
                    value={speedKmh}
                    onChange={(e) => setSpeedKmh(Number(e.target.value))}
                    className="w-full accent-orange-500 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 text-xs">
                  <span className="text-slate-400">タイヤ内温度:</span>
                  <span
                    className={`font-mono font-bold ${
                      tireTempC > 60 ? 'text-orange-400' : 'text-slate-200'
                    }`}
                  >
                    {tireTempC.toFixed(1)} ℃
                  </span>
                </div>
              </div>

              {/* トラブル再現: スローパンクチャー */}
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-rose-400" />
                    スローパンクチャー
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">釘踏み等による微小な空気漏れ</div>
                </div>
                <button
                  onClick={() => setHasSlowPuncture(!hasSlowPuncture)}
                  disabled={isBurst}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    hasSlowPuncture
                      ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {hasSlowPuncture ? '漏れ発生中' : 'OFF'}
                </button>
              </div>
            </div>

            {/* 物理データサマリー */}
            <div className="bg-slate-950 rounded-xl p-3.5 border border-slate-800/90 space-y-1.5 text-xs font-mono">
              <div className="flex items-center gap-1 text-slate-400 mb-1">
                <Info className="w-3.5 h-3.5 text-cyan-400" />
                <span>物理パラメータ</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">絶対圧 (Abs):</span>
                <span className="text-slate-300">
                  {isBurst ? '101.3' : (currentKpa + ATMOSPHERIC_KPA).toFixed(1)} kPa
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">冷間20℃換算圧:</span>
                <span className="text-slate-300">
                  {isBurst ? '0' : formatPressure(baseGaugeKpaAt20C, unit)} {unit}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">タイヤ内容積:</span>
                <span className="text-slate-300">{preset.volumeLiters} L</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
