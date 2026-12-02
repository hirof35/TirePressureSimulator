# タイヤ空気圧・物理演算シミュレーター (Tire Pressure Simulator)

React + TypeScript + Tailwind CSS で作成した、タイヤ空気圧の変化と物理挙動をリアルタイムで体験できるインタラクティブ・シミュレーターです。

## 主な機能

- **ボイル＝シャルルの法則に基づく物理演算**
  - ゲージ圧に標準大気圧（`101.325 kPa`）を加えた絶対圧を基準に、温度変化による空気圧の増減を計算します。
  - 車両プリセットごとのタイヤ内容積（`L`）に応じて、加圧・減圧時の圧力変化スピードが変化します。
- **アナログ・デジタル複合エアゲージ**
  - 270度スイープの SVG アナログ指針、適正ゾーン／高圧ゾーン表示、デジタル表示窓を備えています。
  - `kPa` / `PSI` / `bar` の3単位を即時切り替えできます。
- **タイヤ断面・接地形状ビジュアライザー**
  - 空気圧に応じたサイドウォールの膨らみ、縦方向のたわみ、接地面幅、内部温度のヒートグローを SVG で描画します。
  - 現在の空気圧と推奨値との比率から、適正・不足・過多・バースト寸前・バーストの各状態を診断します。
- **車両プリセット & 環境・走行シミュレーション**
  - 普通乗用車（セダン/コンパクト）、軽自動車、SUV / ミニバン、スポーツカー、ロードバイク（700x25c）を切り替えられます。
  - 外気温（`-15℃` 〜 `45℃`）、走行テストと巡航速度（`30` 〜 `220 km/h`）、空気圧不足時の異常発熱、スローパンクチャー（微小な空気漏れ）を検証できます。

## フォルダ構成

```text
tire-pressure-simulator/
├── package.json
├── tsconfig.json
├── index.html
├── README.md
└── src/
    ├── main.tsx
    ├── index.css
    ├── App.tsx
    └── TirePressureSimulator.tsx
セットアップ手順
Vite（React + TypeScript）プロジェクトを作成します。
npm create vite@latest tire-pressure-simulator -- --template react-ts
cd tire-pressure-simulator
依存パッケージをインストールします。
npm install
npm install lucide-react
npm install -D tailwindcss @tailwindcss/vite
src/index.css に Tailwind CSS を読み込みます。
@import "tailwindcss";
src/TirePressureSimulator.tsx を配置し、src/App.tsx から読み込みます。
import TirePressureSimulator from './TirePressureSimulator';

export default function App() {
  return <TirePressureSimulator/>;
}
開発サーバーを起動します。
npm run dev
使用技術
React
TypeScript
Tailwind CSS
Lucide React
