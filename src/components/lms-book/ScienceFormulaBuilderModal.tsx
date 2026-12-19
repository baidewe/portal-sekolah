import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  Sigma,
  FlaskConical,
  Atom,
  Calculator,
  BookMarked,
  Check,
  Eraser,
  Search,
  Plus,
} from 'lucide-react';
import 'katex/dist/katex.min.css';
import { renderLatexToHtml } from '../shared/scienceMathParser';

interface KeypadButton {
  label: React.ReactNode;
  snippet: string;
  /** Optional relative cursor offset from end of snippet (e.g. -1 puts cursor inside `{}`) */
  cursorBack?: number;
  hint?: string;
}

interface PresetFormula {
  subject: 'Matematika' | 'Fisika' | 'Kimia';
  topic: string;
  title: string;
  latex: string;
}

const StackedFractionIcon: React.FC<{ top: string; bottom: string; prefix?: string }> = ({
  top,
  bottom,
  prefix,
}) => (
  <span className="inline-flex items-center justify-center gap-0.5 leading-none">
    {prefix && <span className="text-[11px] font-bold">{prefix}</span>}
    <span className="inline-flex flex-col items-center justify-center leading-none">
      <span className="text-[10px] leading-none">{top}</span>
      <span className="w-4 border-t border-current my-[2px]" />
      <span className="text-[10px] leading-none">{bottom}</span>
    </span>
  </span>
);

const KEYPAD_TABS: Record<
  'basic' | 'calculus' | 'physics' | 'chemistry',
  { title: string; buttons: KeypadButton[] }
> = {
  basic: {
    title: 'Dasar & Pecahan',
    buttons: [
      {
        label: <StackedFractionIcon top="a" bottom="b" />,
        snippet: '\\dfrac{}{}',
        cursorBack: 3,
        hint: 'Pecahan susun atas-bawah (besar & jelas)',
      },
      {
        label: <StackedFractionIcon top="a+b" bottom="c" />,
        snippet: '\\dfrac{a + b}{c}',
        cursorBack: 0,
        hint: 'Pecahan susun majemuk',
      },
      {
        label: <StackedFractionIcon prefix="a" top="b" bottom="c" />,
        snippet: 'a\\dfrac{b}{c}',
        cursorBack: 0,
        hint: 'Pecahan campuran',
      },
      {
        label: <StackedFractionIcon top="1" bottom="x" />,
        snippet: '\\dfrac{1}{}',
        cursorBack: 1,
        hint: 'Seper (1 per ...)',
      },
      { label: 'xⁿ', snippet: '^{}', cursorBack: 1, hint: 'Pangkat' },
      { label: 'xₙ', snippet: '_{}', cursorBack: 1, hint: 'Subskrip / Indeks' },
      { label: '√x', snippet: '\\sqrt{}', cursorBack: 1, hint: 'Akar kuadrat' },
      { label: 'ⁿ√x', snippet: '\\sqrt[n]{}', cursorBack: 1, hint: 'Akar pangkat n' },
      { label: '( )', snippet: '\\left(  \\right)', cursorBack: 8, hint: 'Kurung tinggi otomatis' },
      { label: '|x|', snippet: '\\left|  \\right|', cursorBack: 8, hint: 'Nilai mutlak' },
      { label: '±', snippet: '\\pm ', hint: 'Plus-minus' },
      { label: '×', snippet: '\\times ', hint: 'Kali' },
      { label: '·', snippet: '\\cdot ', hint: 'Titik kali' },
      { label: '÷', snippet: '\\div ', hint: 'Bagi' },
      { label: '≠', snippet: '\\neq ', hint: 'Tidak sama dengan' },
      { label: '≤', snippet: '\\le ', hint: 'Kurang dari sama dengan' },
      { label: '≥', snippet: '\\ge ', hint: 'Lebih dari sama dengan' },
      { label: '≈', snippet: '\\approx ', hint: 'Mendekati' },
    ],
  },
  calculus: {
    title: 'Kalkulus & Matriks',
    buttons: [
      { label: '∫ dx', snippet: '\\int  \\, dx', cursorBack: 6, hint: 'Integral tak tentu' },
      { label: '∫ₐᵇ', snippet: '\\int_{a}^{b}  \\, dx', cursorBack: 6, hint: 'Integral tentu' },
      {
        label: <StackedFractionIcon top="dy" bottom="dx" />,
        snippet: '\\dfrac{dy}{dx}',
        hint: 'Turunan pertama',
      },
      {
        label: <StackedFractionIcon top="d" bottom="dx" />,
        snippet: '\\dfrac{d}{dx}',
        hint: 'Operator turunan',
      },
      { label: 'lim', snippet: '\\lim_{x \\to 0} ', hint: 'Limit' },
      { label: '∑', snippet: '\\sum_{i=1}^{n} ', hint: 'Notasi Sigma' },
      { label: 'logₐ', snippet: '\\log_{a}(b)', cursorBack: 1, hint: 'Logaritma' },
      { label: 'ln', snippet: '\\ln()', cursorBack: 1, hint: 'Logaritma natural' },
      { label: 'sin θ', snippet: '\\sin(\\theta)', hint: 'Sinus' },
      { label: 'cos θ', snippet: '\\cos(\\theta)', hint: 'Kosinus' },
      { label: 'tan θ', snippet: '\\tan(\\theta)', hint: 'Tangen' },
      { label: '∞', snippet: '\\infty ', hint: 'Tak hingga' },
      {
        label: 'Matriks 2×2',
        snippet: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
        hint: 'Matriks 2×2',
      },
      {
        label: 'Matriks 3×3',
        snippet: '\\begin{pmatrix} a & b & c \\\\ d & e & f \\\\ g & h & i \\end{pmatrix}',
        hint: 'Matriks 3×3',
      },
      { label: '⇒', snippet: '\\Rightarrow ', hint: 'Implikasi' },
      { label: '⇔', snippet: '\\Leftrightarrow ', hint: 'Biimplikasi' },
      { label: '∈ ℝ', snippet: '\\in \\mathbb{R}', hint: 'Anggota bilangan real' },
      { label: 'π', snippet: '\\pi ', hint: 'Pi' },
    ],
  },
  physics: {
    title: 'Fisika & Yunani',
    buttons: [
      { label: 'F⃗', snippet: '\\vec{F}', cursorBack: 1, hint: 'Vektor' },
      { label: 'î', snippet: '\\hat{i}', cursorBack: 1, hint: 'Vektor satuan' },
      { label: 'Δ', snippet: '\\Delta ', hint: 'Perubahan (Delta)' },
      {
        label: <StackedFractionIcon top="Δv" bottom="Δt" />,
        snippet: '\\dfrac{\\Delta v}{\\Delta t}',
        hint: 'Perubahan per waktu',
      },
      { label: 'α', snippet: '\\alpha ', hint: 'Alfa' },
      { label: 'β', snippet: '\\beta ', hint: 'Beta' },
      { label: 'γ', snippet: '\\gamma ', hint: 'Gamma' },
      { label: 'θ', snippet: '\\theta ', hint: 'Teta (sudut)' },
      { label: 'λ', snippet: '\\lambda ', hint: 'Lambda (panjang gelombang)' },
      { label: 'μ', snippet: '\\mu ', hint: 'Mu (koefisien gesek / mikro)' },
      { label: 'ρ', snippet: '\\rho ', hint: 'Rho (massa jenis)' },
      { label: 'σ', snippet: '\\sigma ', hint: 'Sigma kecil' },
      { label: 'Φ', snippet: '\\Phi ', hint: 'Fluks magnetik / listrik' },
      { label: 'ω', snippet: '\\omega ', hint: 'Omega (kecepatan sudut)' },
      { label: 'Ω', snippet: '\\Omega ', hint: 'Ohm (hambatan listrik)' },
      { label: '°C', snippet: '\\,^{\\circ}\\text{C}', hint: 'Derajat Celcius' },
      { label: 'm/s²', snippet: '\\,\\text{m/s}^2', hint: 'Satuan percepatan' },
      { label: '×10ⁿ', snippet: '\\times 10^{}', cursorBack: 1, hint: 'Notasi ilmiah' },
    ],
  },
  chemistry: {
    title: 'Kimia (mhchem)',
    buttons: [
      { label: '\\ce{...}', snippet: '\\ce{}', cursorBack: 1, hint: 'Bungkus rumus/reaksi kimia' },
      { label: '→ Reaksi', snippet: '\\ce{A + B -> C + D}', hint: 'Reaksi satu arah' },
      { label: '⇌ Setimbang', snippet: '\\ce{A + B <=> C + D}', hint: 'Reaksi kesetimbangan' },
      { label: '→[Δ]', snippet: '\\ce{A ->[\\Delta] B}', hint: 'Reaksi dengan pemanasan/katalis' },
      { label: '↓ Endapan', snippet: '\\ce{AgCl v}', hint: 'Endapan (presipitat)' },
      { label: '↑ Gas', snippet: '\\ce{H2 ^}', hint: 'Pelepasan gas' },
      { label: 'Ion +', snippet: '\\ce{Fe^2+}', hint: 'Kation bermuatan' },
      { label: 'Ion −', snippet: '\\ce{SO4^2-}', hint: 'Anion poliatomik' },
      { label: 'Isotop', snippet: '\\ce{^{14}_{6}C}', hint: 'Notasi nomor massa & atom' },
      { label: 'H₂O', snippet: '\\ce{H2O}', hint: 'Air' },
      { label: 'H₂SO₄', snippet: '\\ce{H2SO4}', hint: 'Asam sulfat' },
      { label: 'NaOH', snippet: '\\ce{NaOH}', hint: 'Natrium hidroksida' },
      { label: 'CO₂', snippet: '\\ce{CO2}', hint: 'Karbon dioksida' },
      { label: 'NH₄⁺', snippet: '\\ce{NH4+}', hint: 'Ion amonium' },
      { label: '(aq)', snippet: '(aq)', hint: 'Larutan berair' },
      { label: '(s)/(l)/(g)', snippet: '(s)', hint: 'Fasa padat/cair/gas' },
      { label: '[H⁺]', snippet: '[\\ce{H+}]', hint: 'Konsentrasi ion H+' },
      { label: 'pH', snippet: '\\text{pH} = -\\log[\\ce{H+}]', hint: 'Rumus pH' },
    ],
  },
};

const PRESET_FORMULAS: PresetFormula[] = [
  // ===================== MATEMATIKA SMA (15) =====================
  {
    subject: 'Matematika',
    topic: 'Aljabar X',
    title: 'Rumus ABC (Persamaan Kuadrat)',
    latex: 'x_{1,2} = \\dfrac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
  },
  {
    subject: 'Matematika',
    topic: 'Aljabar X',
    title: 'Diskriminan & Akar Kuadrat',
    latex: 'D = b^2 - 4ac, \\quad x_1 + x_2 = -\\dfrac{b}{a}, \\quad x_1 \\cdot x_2 = \\dfrac{c}{a}',
  },
  {
    subject: 'Matematika',
    topic: 'Eksponen & Log X',
    title: 'Sifat Logaritma Dasar',
    latex: '^a\\log(b \\cdot c) = {^a\\log b} + {^a\\log c}, \\quad ^a\\log\\left(\\dfrac{b}{c}\\right) = {^a\\log b} - {^a\\log c}',
  },
  {
    subject: 'Matematika',
    topic: 'Barisan & Deret X',
    title: 'Barisan & Deret Aritmetika',
    latex: 'U_n = a + (n - 1)b, \\quad S_n = \\dfrac{n}{2}\\big(2a + (n - 1)b\\big)',
  },
  {
    subject: 'Matematika',
    topic: 'Barisan & Deret X',
    title: 'Barisan & Deret Geometri',
    latex: 'U_n = a \\cdot r^{n-1}, \\quad S_n = \\dfrac{a(r^n - 1)}{r - 1}, \\quad S_{\\infty} = \\dfrac{a}{1 - r}',
  },
  {
    subject: 'Matematika',
    topic: 'Trigonometri X–XI',
    title: 'Teorema Pythagoras & Identitas',
    latex: 'c = \\sqrt{a^2 + b^2}, \\quad \\sin^2\\theta + \\cos^2\\theta = 1',
  },
  {
    subject: 'Matematika',
    topic: 'Trigonometri XI',
    title: 'Aturan Sinus & Cosinus',
    latex: '\\dfrac{a}{\\sin A} = \\dfrac{b}{\\sin B} = \\dfrac{c}{\\sin C}, \\quad a^2 = b^2 + c^2 - 2bc\\cos A',
  },
  {
    subject: 'Matematika',
    topic: 'Geometri XI',
    title: 'Persamaan Lingkaran & Gradien',
    latex: '(x - a)^2 + (y - b)^2 = r^2, \\quad m = \\dfrac{y_2 - y_1}{x_2 - x_1}',
  },
  {
    subject: 'Matematika',
    topic: 'Matriks XI',
    title: 'Invers Matriks 2×2',
    latex: 'A^{-1} = \\dfrac{1}{ad - bc} \\begin{pmatrix} d & -b \\\\ -c & a \\end{pmatrix}',
  },
  {
    subject: 'Matematika',
    topic: 'Kalkulus XI',
    title: 'Limit Fungsi Aljabar',
    latex: '\\lim_{x \\to a} \\dfrac{f(x)}{g(x)}, \\quad \\lim_{x \\to 0} \\dfrac{\\sin ax}{bx} = \\dfrac{a}{b}',
  },
  {
    subject: 'Matematika',
    topic: 'Kalkulus XI',
    title: 'Turunan Fungsi Pangkat & Pembagian',
    latex: "f'(x) = n x^{n-1}, \\quad \\left(\\dfrac{u}{v}\\right)' = \\dfrac{u'v - uv'}{v^2}",
  },
  {
    subject: 'Matematika',
    topic: 'Kalkulus XI–XII',
    title: 'Integral Tak Tentu & Integral Tentu',
    latex: '\\int x^n\\,dx = \\dfrac{1}{n+1}x^{n+1} + C, \\quad \\int_{a}^{b} f(x)\\,dx = F(b) - F(a)',
  },
  {
    subject: 'Matematika',
    topic: 'Kaidah Pencacahan XII',
    title: 'Permutasi & Kombinasi',
    latex: 'P(n,r) = \\dfrac{n!}{(n-r)!}, \\quad C(n,r) = \\dfrac{n!}{r!(n-r)!}',
  },
  {
    subject: 'Matematika',
    topic: 'Peluang XII',
    title: 'Peluang Kejadian & Frekuensi Harapan',
    latex: 'P(A) = \\dfrac{n(A)}{n(S)}, \\quad F_h(A) = P(A) \\times N',
  },
  {
    subject: 'Matematika',
    topic: 'Statistika XII',
    title: 'Mean Data Berkelompok & Simpangan Baku',
    latex: '\\bar{x} = \\dfrac{\\sum f_i x_i}{\\sum f_i}, \\quad s = \\sqrt{\\dfrac{\\sum f_i (x_i - \\bar{x})^2}{n}}',
  },

  // ===================== FISIKA SMA (15) =====================
  {
    subject: 'Fisika',
    topic: 'Kinematika X–XI',
    title: 'Gerak Lurus Berubah Beraturan (GLBB)',
    latex: 'v_t = v_0 + a t, \\quad s = v_0 t + \\dfrac{1}{2}a t^2, \\quad v_t^2 = v_0^2 + 2as',
  },
  {
    subject: 'Fisika',
    topic: 'Kinematika XI',
    title: 'Gerak Parabola (Tinggi & Jarak Maks)',
    latex: 'h_{\\text{maks}} = \\dfrac{v_0^2 \\sin^2\\theta}{2g}, \\quad x_{\\text{maks}} = \\dfrac{v_0^2 \\sin 2\\theta}{g}',
  },
  {
    subject: 'Fisika',
    topic: 'Dinamika X–XI',
    title: 'Hukum II Newton & Gaya Gesek',
    latex: '\\sum \\vec{F} = m \\cdot \\vec{a}, \\quad f_s = \\mu_s \\cdot N',
  },
  {
    subject: 'Fisika',
    topic: 'Usaha & Energi X–XI',
    title: 'Usaha, Energi Kinetik & Potensial',
    latex: 'W = F \\cdot s \\cos\\theta, \\quad E_k = \\dfrac{1}{2}m v^2, \\quad E_p = m g h',
  },
  {
    subject: 'Fisika',
    topic: 'Momentum XI',
    title: 'Impuls & Hukum Kekekalan Momentum',
    latex: 'I = F \\cdot \\Delta t = m(v_2 - v_1), \\quad m_1 v_1 + m_2 v_2 = m_1 v_1\' + m_2 v_2\'',
  },
  {
    subject: 'Fisika',
    topic: 'Gravitasi X–XI',
    title: 'Hukum Gravitasi Newton',
    latex: 'F = G \\dfrac{m_1 m_2}{r^2}, \\quad g = G \\dfrac{M}{R^2}',
  },
  {
    subject: 'Fisika',
    topic: 'Fluida Statis XI',
    title: 'Tekanan Hidrostatis & Gaya Archimedes',
    latex: 'P_h = \\rho g h, \\quad F_A = \\rho_f \\cdot g \\cdot V_{bf}, \\quad \\dfrac{F_1}{A_1} = \\dfrac{F_2}{A_2}',
  },
  {
    subject: 'Fisika',
    topic: 'Suhu & Kalor XI',
    title: 'Kalor & Asas Black',
    latex: 'Q = m \\cdot c \\cdot \\Delta T, \\quad Q_{\\text{lepas}} = Q_{\\text{terima}}',
  },
  {
    subject: 'Fisika',
    topic: 'Termodinamika XI',
    title: 'Gas Ideal & Hukum I Termodinamika',
    latex: 'P \\cdot V = n \\cdot R \\cdot T, \\quad \\Delta U = Q - W',
  },
  {
    subject: 'Fisika',
    topic: 'Gelombang & Bunyi XI',
    title: 'Cepat Rambat Gelombang & Efek Doppler',
    latex: 'v = \\lambda \\cdot f, \\quad f_p = \\dfrac{v \\pm v_p}{v \\pm v_s} \\cdot f_s',
  },
  {
    subject: 'Fisika',
    topic: 'Optik Geometri XI',
    title: 'Rumus Cermin / Lensa & Perbesaran',
    latex: '\\dfrac{1}{f} = \\dfrac{1}{s} + \\dfrac{1}{s\'}, \\quad M = \\left|\\dfrac{s\'}{s}\\right| = \\left|\\dfrac{h\'}{h}\\right|',
  },
  {
    subject: 'Fisika',
    topic: 'Listrik Statis XII',
    title: 'Hukum Coulomb & Medan Listrik',
    latex: 'F = k \\dfrac{q_1 q_2}{r^2}, \\quad E = \\dfrac{F}{q} = k \\dfrac{Q}{r^2}',
  },
  {
    subject: 'Fisika',
    topic: 'Listrik Dinamis XII',
    title: 'Hukum Ohm, Daya & Rangkaian Paralel',
    latex: 'V = I \\cdot R, \\quad P = \\dfrac{V^2}{R}, \\quad \\dfrac{1}{R_p} = \\dfrac{1}{R_1} + \\dfrac{1}{R_2}',
  },
  {
    subject: 'Fisika',
    topic: 'Induksi Magnetik XII',
    title: 'Gaya Lorentz & GGL Induksi Faraday',
    latex: 'F = B I L \\sin\\theta, \\quad \\varepsilon = -N \\dfrac{\\Delta \\Phi}{\\Delta t}',
  },
  {
    subject: 'Fisika',
    topic: 'Fisika Modern XII',
    title: 'Energi Foton & Kesetaraan Massa-Energi',
    latex: 'E = h f = \\dfrac{h c}{\\lambda}, \\quad E = m c^2',
  },

  // ===================== KIMIA SMA (15) =====================
  {
    subject: 'Kimia',
    topic: 'Stoikiometri X',
    title: 'Konsep Mol (Massa, Partikel & Volume STP)',
    latex: 'n = \\dfrac{m}{M_r} = \\dfrac{N}{6{,}02 \\times 10^{23}} = \\dfrac{V_{\\text{STP}}}{22{,}4}',
  },
  {
    subject: 'Kimia',
    topic: 'Stoikiometri X–XI',
    title: 'Molaritas & Pengenceran Larutan',
    latex: 'M = \\dfrac{m}{M_r} \\times \\dfrac{1000}{V\\text{ (mL)}}, \\quad M_1 V_1 = M_2 V_2',
  },
  {
    subject: 'Kimia',
    topic: 'Reaksi Kimia X',
    title: 'Netralisasi Asam-Basa',
    latex: '\\ce{H2SO4(aq) + 2NaOH(aq) -> Na2SO4(aq) + 2H2O(l)}',
  },
  {
    subject: 'Kimia',
    topic: 'Hidrokarbon XI',
    title: 'Pembakaran Sempurna Metana',
    latex: '\\ce{CH4(g) + 2O2(g) -> CO2(g) + 2H2O(g)}',
  },
  {
    subject: 'Kimia',
    topic: 'Termokimia XI',
    title: 'Perubahan Entalpi Reaksi (ΔH)',
    latex: '\\Delta H_{\\text{reaksi}} = \\sum \\Delta H_f^{\\circ}(\\text{produk}) - \\sum \\Delta H_f^{\\circ}(\\text{reaktan})',
  },
  {
    subject: 'Kimia',
    topic: 'Laju Reaksi XI',
    title: 'Persamaan Laju Reaksi',
    latex: 'v = k [\\ce{A}]^x [\\ce{B}]^y',
  },
  {
    subject: 'Kimia',
    topic: 'Kesetimbangan XI',
    title: 'Kesetimbangan Haber-Bosch',
    latex: '\\ce{N2(g) + 3H2(g) <=> 2NH3(g)}',
  },
  {
    subject: 'Kimia',
    topic: 'Kesetimbangan XI',
    title: 'Tetapan Kesetimbangan Kc & Kp',
    latex: 'K_c = \\dfrac{[\\ce{NH3}]^2}{[\\ce{N2}][\\ce{H2}]^3}, \\quad K_p = K_c (R T)^{\\Delta n}',
  },
  {
    subject: 'Kimia',
    topic: 'Asam-Basa XI',
    title: 'pH Asam Lemah & Basa Lemah',
    latex: '[\\ce{H+}] = \\sqrt{K_a \\cdot M_a}, \\quad \\text{pH} = -\\log[\\ce{H+}]',
  },
  {
    subject: 'Kimia',
    topic: 'Titrasi XI',
    title: 'Rumus Titrasi Asam-Basa',
    latex: 'M_a \\cdot V_a \\cdot a = M_b \\cdot V_b \\cdot b',
  },
  {
    subject: 'Kimia',
    topic: 'Buffer XI',
    title: 'Larutan Penyangga (Buffer Asam)',
    latex: '[\\ce{H+}] = K_a \\cdot \\dfrac{n_{\\text{asam lemah}}}{n_{\\text{basa konjugasi}}}',
  },
  {
    subject: 'Kimia',
    topic: 'Hidrolisis XI',
    title: 'Hidrolisis Garam Asam',
    latex: '[\\ce{H+}] = \\sqrt{\\dfrac{K_w}{K_b} \\cdot M_{\\text{garam}}}',
  },
  {
    subject: 'Kimia',
    topic: 'Sifat Koligatif XII',
    title: 'Kenaikan Titik Didih & Tekanan Osmotik',
    latex: '\\Delta T_b = K_b \\cdot m \\cdot i, \\quad \\pi = M \\cdot R \\cdot T \\cdot i',
  },
  {
    subject: 'Kimia',
    topic: 'Elektrokimia XII',
    title: 'Potensial Sel Volta',
    latex: 'E^{\\circ}_{\\text{sel}} = E^{\\circ}_{\\text{katoda}} - E^{\\circ}_{\\text{anoda}}',
  },
  {
    subject: 'Kimia',
    topic: 'Elektrolisis XII',
    title: 'Hukum I Faraday (Massa Endapan)',
    latex: 'w = \\dfrac{e \\cdot i \\cdot t}{96500}, \\quad e = \\dfrac{A_r}{\\text{valensi}}',
  },
];

interface ScienceFormulaBuilderModalProps {
  isOpen: boolean;
  mode: 'formula' | 'insert_inline';
  initialLatex?: string;
  initialCaption?: string;
  onClose: () => void;
  onApply: (payload: { latex: string; caption?: string; displayMode?: boolean }) => void;
}

export const ScienceFormulaBuilderModal: React.FC<ScienceFormulaBuilderModalProps> = ({
  isOpen,
  mode,
  initialLatex = '',
  initialCaption = '',
  onClose,
  onApply,
}) => {
  const [latex, setLatex] = useState(initialLatex);
  const [caption, setCaption] = useState(initialCaption);
  const [activeTab, setActiveTab] = useState<'basic' | 'calculus' | 'physics' | 'chemistry' | 'presets'>('basic');
  const [insertAsBlock, setInsertAsBlock] = useState(false);

  // Quick stacked-fraction helper state (Atas / Bawah)
  const [fracTop, setFracTop] = useState('');
  const [fracBottom, setFracBottom] = useState('');

  // Preset SMA filter & search
  const [presetSubject, setPresetSubject] = useState<'Semua' | 'Matematika' | 'Fisika' | 'Kimia'>('Semua');
  const [presetQuery, setPresetQuery] = useState('');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setLatex(initialLatex);
      setCaption(initialCaption);
      setFracTop('');
      setFracBottom('');
    }
  }, [isOpen, initialLatex, initialCaption]);

  const preview = useMemo(() => renderLatexToHtml(latex, true), [latex]);

  const filteredPresets = useMemo(() => {
    const q = presetQuery.trim().toLowerCase();
    return PRESET_FORMULAS.filter((p) => {
      if (presetSubject !== 'Semua' && p.subject !== presetSubject) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.topic.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        p.latex.toLowerCase().includes(q)
      );
    });
  }, [presetSubject, presetQuery]);

  if (!isOpen) return null;

  const insertAtCursor = (snippet: string, cursorBack = 0) => {
    const el = textareaRef.current;
    if (!el) {
      setLatex((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? latex.length;
    const end = el.selectionEnd ?? latex.length;
    const next = latex.slice(0, start) + snippet + latex.slice(end);
    setLatex(next);
    const nextPos = Math.max(0, start + snippet.length - cursorBack);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleInsertStackedFraction = () => {
    const top = fracTop.trim() || 'a';
    const bottom = fracBottom.trim() || 'b';
    insertAtCursor(`\\dfrac{${top}}{${bottom}}`, 0);
    setFracTop('');
    setFracBottom('');
  };

  const handleApply = () => {
    const trimmed = latex.trim();
    if (!trimmed) return;
    onApply({
      latex: trimmed,
      caption: caption.trim() || undefined,
      displayMode: mode === 'formula' ? true : insertAsBlock,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-500 flex items-center justify-center">
              <Sigma className="w-4 h-4 text-white" />
            </div>
            <h3 className="text-sm font-bold">
              {mode === 'formula' ? 'Editor Persamaan Sains (Matematika, Fisika & Kimia)' : 'Sisipkan Rumus ke Teks'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Live Preview */}
          <div className="rounded-xl border border-indigo-100 bg-gradient-to-b from-indigo-50/60 to-white p-4 min-h-[84px] flex flex-col items-center justify-center">
            {latex.trim() ? (
              <>
                <div
                  className="text-slate-900 text-lg sm:text-xl max-w-full overflow-x-auto text-center"
                  dangerouslySetInnerHTML={{ __html: preview.html }}
                />
                {preview.error && (
                  <p className="mt-2 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                    Periksa kurung kurawal {'{ }'} atau simbol yang belum lengkap.
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-400">
                Klik tombol simbol di bawah atau pilih Preset SMA untuk melihat pratinjau persamaan di sini.
              </p>
            )}
          </div>

          {/* Formula Input */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">
                Kode Persamaan (LaTeX / Kimia <code>\ce{'{...}'}</code>)
              </label>
              {latex && (
                <button
                  type="button"
                  onClick={() => setLatex('')}
                  className="text-[11px] text-slate-500 hover:text-red-600 inline-flex items-center gap-1"
                >
                  <Eraser className="w-3 h-3" /> Bersihkan
                </button>
              )}
            </div>
            <textarea
              ref={textareaRef}
              rows={2}
              value={latex}
              onChange={(e) => setLatex(e.target.value)}
              placeholder="Contoh: \dfrac{v_2 - v_1}{t_2 - t_1} atau \ce{2H2 + O2 -> 2H2O}"
              className="w-full px-3 py-2 text-xs sm:text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Optional Caption (for formula card) or inline/block choice */}
          {mode === 'formula' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Keterangan Singkat di Bawah Rumus (Opsional)
              </label>
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Contoh: Hukum II Newton — F = gaya (N), m = massa (kg), a = percepatan (m/s²)"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          ) : (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={insertAsBlock}
                onChange={(e) => setInsertAsBlock(e.target.checked)}
                className="rounded accent-indigo-600"
              />
              Tampilkan rata tengah di baris tersendiri (<code>$$...$$</code>)
            </label>
          )}

          {/* Category Tabs */}
          <div>
            <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 mb-3">
              <button
                type="button"
                onClick={() => setActiveTab('basic')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
                  activeTab === 'basic'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" /> Dasar &amp; Pecahan
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('calculus')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
                  activeTab === 'calculus'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Sigma className="w-3.5 h-3.5" /> Kalkulus
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('physics')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
                  activeTab === 'physics'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Atom className="w-3.5 h-3.5" /> Fisika &amp; Yunani
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('chemistry')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
                  activeTab === 'chemistry'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5" /> Kimia
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('presets')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
                  activeTab === 'presets'
                    ? 'bg-violet-600 text-white'
                    : 'bg-violet-50 text-violet-800 hover:bg-violet-100'
                }`}
              >
                <BookMarked className="w-3.5 h-3.5" /> Preset SMA ({PRESET_FORMULAS.length})
              </button>
            </div>

            {activeTab === 'presets' ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1">
                    {(['Semua', 'Matematika', 'Fisika', 'Kimia'] as const).map((subj) => (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => setPresetSubject(subj)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                          presetSubject === subj
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {subj}
                      </button>
                    ))}
                  </div>
                  <div className="relative flex-1 min-w-[160px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={presetQuery}
                      onChange={(e) => setPresetQuery(e.target.value)}
                      placeholder="Cari rumus (GLBB, pH, Logaritma, Faraday)..."
                      className="w-full pl-8 pr-3 py-1 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                </div>

                {filteredPresets.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-6">
                    Rumus tidak ditemukan. Coba kata kunci lain.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                    {filteredPresets.map((preset, idx) => {
                      const mini = renderLatexToHtml(preset.latex, false);
                      return (
                        <button
                          key={`${preset.subject}-${idx}`}
                          type="button"
                          onClick={() => {
                            setLatex(preset.latex);
                            if (mode === 'formula') setCaption(preset.title);
                          }}
                          className="text-left p-2.5 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 transition"
                        >
                          <div className="flex items-center justify-between gap-1.5 mb-1">
                            <span className="text-[11px] font-bold text-slate-800 truncate">{preset.title}</span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                                preset.subject === 'Kimia'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : preset.subject === 'Fisika'
                                    ? 'bg-sky-100 text-sky-800'
                                    : 'bg-indigo-100 text-indigo-800'
                              }`}
                            >
                              {preset.topic}
                            </span>
                          </div>
                          <div
                            className="text-xs text-slate-700 overflow-x-auto"
                            dangerouslySetInnerHTML={{ __html: mini.html }}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {/* Visual Stacked-Fraction Quick Builder inside Dasar tab */}
                {activeTab === 'basic' && (
                  <div className="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200/80 flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-2 flex-1 min-w-[210px]">
                      <div className="flex flex-col items-stretch flex-1 gap-1">
                        <input
                          type="text"
                          value={fracTop}
                          onChange={(e) => setFracTop(e.target.value)}
                          placeholder="Pembilang (Atas), mis. v_2 - v_1"
                          className="px-2.5 py-1 text-xs font-mono bg-white border border-indigo-200 rounded-md text-center focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <div className="h-[2px] bg-indigo-900 rounded-full mx-1" />
                        <input
                          type="text"
                          value={fracBottom}
                          onChange={(e) => setFracBottom(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleInsertStackedFraction();
                            }
                          }}
                          placeholder="Penyebut (Bawah), mis. t_2 - t_1"
                          className="px-2.5 py-1 text-xs font-mono bg-white border border-indigo-200 rounded-md text-center focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleInsertStackedFraction}
                      className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> Sisipkan Pecahan Susun
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {KEYPAD_TABS[activeTab].buttons.map((btn, idx) => (
                    <button
                      key={idx}
                      type="button"
                      title={btn.hint}
                      onClick={() => insertAtCursor(btn.snippet, btn.cursorBack || 0)}
                      className="px-2 py-2 min-h-[40px] rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-xs font-semibold text-slate-800 transition flex items-center justify-center"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!latex.trim()}
            onClick={handleApply}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white inline-flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            {mode === 'formula' ? 'Terapkan Rumus' : 'Sisipkan ke Teks'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ScienceFormulaBuilderModal;
