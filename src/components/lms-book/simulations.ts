export interface SimulationProps {
  width: number;
  height: number;
  config?: Record<string, any>;
}

export interface SimulationInstance {
  mount: (canvas: HTMLCanvasElement, props: SimulationProps) => void;
  updateProps: (props: SimulationProps) => void;
  reset?: () => void;
  unmount: () => void;
}

export type SimulationFactory = () => SimulationInstance;

export const AVAILABLE_SIMULATIONS = [
  {
    id: 'physics.newton',
    kind: 'canvas' as const,
    subject: 'Fisika',
    label: 'Simulasi Gravitasi & Tumbukan (Newton — Lokal)',
    description: 'Bola bermassa dengan gravitasi & pantulan elastis. Siswa dapat menyeret & melempar bola.',
    defaultConfig: { numCircles: 5, gravity: 0.45, bounce: 0.82 },
  },
  {
    id: 'physics.wave',
    kind: 'canvas' as const,
    subject: 'Fisika',
    label: 'Simulasi Gelombang Sinus (Lokal)',
    description: 'Visualisasi gelombang transversal dengan amplitudo, frekuensi, dan kecepatan rambat.',
    defaultConfig: { amplitude: 55, frequency: 0.035, speed: 0.06 },
  },
  {
    id: 'precision-measurement',
    kind: 'simulation_iframe' as const,
    subject: 'Fisika',
    label: 'Lab EduOS: Jangka Sorong & Mikrometer Sekrup',
    description: 'Simulasi pengukuran presisi interaktif (lokal, cepat tanpa internet luar).',
    src: '/simulations/precision-measurement.html',
  },
  {
    id: 'phet-circuit-dc',
    kind: 'simulation_iframe' as const,
    subject: 'Fisika',
    label: 'PhET Lab: Rangkaian Listrik DC & Hukum Ohm',
    description: 'Rakit baterai, resistor, lampu, amperemeter, dan voltmeter secara virtual (Bahasa Indonesia).',
    src: 'https://phet.colorado.edu/sims/html/circuit-construction-kit-dc-virtual-lab/latest/circuit-construction-kit-dc-virtual-lab_all.html?locale=in',
  },
  {
    id: 'phet-projectile',
    kind: 'simulation_iframe' as const,
    subject: 'Fisika',
    label: 'PhET Lab: Gerak Parabola (Projectile Motion)',
    description: 'Ubah sudut elevasi, kecepatan awal, dan hambatan udara untuk menganalisis lintasan parabola.',
    src: 'https://phet.colorado.edu/sims/html/projectile-motion/latest/projectile-motion_all.html?locale=in',
  },
  {
    id: 'phet-ph-scale',
    kind: 'simulation_iframe' as const,
    subject: 'Kimia',
    label: 'PhET Lab: Skala pH & Larutan Asam-Basa',
    description: 'Uji nilai pH berbagai larutan, pengenceran air, dan konsentrasi ion H3O+/OH-.',
    src: 'https://phet.colorado.edu/sims/html/ph-scale/latest/ph-scale_all.html?locale=in',
  },
  {
    id: 'phet-build-atom',
    kind: 'simulation_iframe' as const,
    subject: 'Kimia',
    label: 'PhET Lab: Membangun Struktur Atom',
    description: 'Susun proton, neutron, dan elektron untuk membentuk unsur, isotop, dan ion.',
    src: 'https://phet.colorado.edu/sims/html/build-an-atom/latest/build-an-atom_all.html?locale=in',
  },
  {
    id: 'phet-balancing-chem',
    kind: 'simulation_iframe' as const,
    subject: 'Kimia',
    label: 'PhET Kimia: Penyetaraan Reaksi Kimia',
    description: 'Latih penyetaraan koefisien reaksi kimia secara visual dengan timbangan atom.',
    src: 'https://phet.colorado.edu/sims/html/balancing-chemical-equations/latest/balancing-chemical-equations_all.html?locale=in',
  },
  {
    id: 'phet-molecule-shapes',
    kind: 'simulation_iframe' as const,
    subject: 'Kimia',
    label: 'PhET Kimia: Bentuk Molekul & Teori VSEPR (3D)',
    description: 'Eksplorasi geometri molekul 3D, pasangan elektron bebas, dan sudut ikatan.',
    src: 'https://phet.colorado.edu/sims/html/molecule-shapes/latest/molecule-shapes_all.html?locale=in',
  },
  {
    id: 'phet-molarity',
    kind: 'simulation_iframe' as const,
    subject: 'Kimia',
    label: 'PhET Kimia: Molaritas & Konsentrasi Larutan',
    description: 'Ubah jumlah mol zat terlarut dan volume pelarut untuk mengamati kepekatan serta kejenuhan.',
    src: 'https://phet.colorado.edu/sims/html/molarity/latest/molarity_all.html?locale=in',
  },
  {
    id: 'phet-acid-base',
    kind: 'simulation_iframe' as const,
    subject: 'Kimia',
    label: 'PhET Kimia: Larutan Asam-Basa Kuat & Lemah',
    description: 'Bandingkan ionisasi asam/basa kuat vs lemah dengan pH meter, kertas lakmus, dan uji daya hantar listrik.',
    src: 'https://phet.colorado.edu/sims/html/acid-base-solutions/latest/acid-base-solutions_all.html?locale=in',
  },
  {
    id: 'molview-water',
    kind: 'simulation_iframe' as const,
    subject: 'Kimia',
    label: 'MolView 3D: Molekul Air (H2O) & Ikatan Kovalen',
    description: 'Putar & perbesar model 3D molekul air interaktif.',
    src: 'https://embed.molview.org/v1/?mode=balls&smiles=O',
  },
  {
    id: 'molview-methane',
    kind: 'simulation_iframe' as const,
    subject: 'Kimia',
    label: 'MolView 3D: Hidrokarbon Metana (CH4 — Tetrahedral)',
    description: 'Visualisasi 3D ikatan kovalen tunggal karbon pada alkana.',
    src: 'https://embed.molview.org/v1/?mode=balls&smiles=C',
  },
  {
    id: 'molview-benzene',
    kind: 'simulation_iframe' as const,
    subject: 'Kimia',
    label: 'MolView 3D: Cincin Benzena (C6H6 — Aromatik)',
    description: 'Model 3D senyawa aromatik benzena interaktif.',
    src: 'https://embed.molview.org/v1/?mode=balls&smiles=c1ccccc1',
  },
  {
    id: 'molview-ethanol',
    kind: 'simulation_iframe' as const,
    subject: 'Kimia',
    label: 'MolView 3D: Etanol (C2H5OH — Gugus Alkohol)',
    description: 'Model 3D gugus fungsi hidroksil (-OH) pada etanol.',
    src: 'https://embed.molview.org/v1/?mode=balls&smiles=CCO',
  },
  {
    id: 'desmos-graphing',
    kind: 'simulation_iframe' as const,
    subject: 'Matematika',
    label: 'Desmos: Kalkulator Grafik Fungsi Interaktif',
    description: 'Eksplorasi fungsi kuadrat, trigonometri, turunan, dan pertidaksamaan secara real-time.',
    src: 'https://www.desmos.com/calculator?embed',
  },
  {
    id: 'geogebra-graphing',
    kind: 'simulation_iframe' as const,
    subject: 'Matematika',
    label: 'GeoGebra: Grafik & Geometri Interaktif',
    description: 'Ruang eksplorasi geometri bidang, vektor, dan kurva aljabar.',
    src: 'https://www.geogebra.org/graphing?embed',
  },
];

export const createNewtonSimulation: SimulationFactory = () => {
  let rafId: number | null = null;
  let canvasRef: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  const W = 800;
  const H = 480;

  let circles: { x: number; y: number; vx: number; vy: number; r: number; color: string }[] = [];
  let isDragging = false;
  let draggedIdx = -1;
  let pointerX = 0;
  let pointerY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let propsRef: SimulationProps = { width: W, height: H };

  const initCircles = () => {
    const count = Math.max(2, Math.min(12, Number(propsRef.config?.numCircles ?? 5)));
    const colors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];
    circles = Array.from({ length: count }).map((_, i) => ({
      x: 80 + ((i * 130) % (W - 160)),
      y: 60 + (i % 3) * 55,
      vx: (Math.random() - 0.5) * 6,
      vy: 0,
      r: 22 + (i % 3) * 8,
      color: colors[i % colors.length],
    }));
  };

  const toLogical = (e: PointerEvent) => {
    if (!canvasRef) return { x: 0, y: 0 };
    const rect = canvasRef.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * W,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * H,
    };
  };

  const onDown = (e: PointerEvent) => {
    const pt = toLogical(e);
    pointerX = lastPointerX = pt.x;
    pointerY = lastPointerY = pt.y;
    for (let i = circles.length - 1; i >= 0; i--) {
      const c = circles[i];
      if (Math.hypot(pt.x - c.x, pt.y - c.y) <= c.r + 8) {
        isDragging = true;
        draggedIdx = i;
        canvasRef?.setPointerCapture?.(e.pointerId);
        e.stopPropagation();
        break;
      }
    }
  };

  const onMove = (e: PointerEvent) => {
    if (!isDragging) return;
    const pt = toLogical(e);
    lastPointerX = pointerX;
    lastPointerY = pointerY;
    pointerX = pt.x;
    pointerY = pt.y;
    e.stopPropagation();
  };

  const onUp = () => {
    if (isDragging && draggedIdx >= 0 && circles[draggedIdx]) {
      circles[draggedIdx].vx = (pointerX - lastPointerX) * 0.65;
      circles[draggedIdx].vy = (pointerY - lastPointerY) * 0.65;
    }
    isDragging = false;
    draggedIdx = -1;
  };

  const step = () => {
    const gravity = Number(propsRef.config?.gravity ?? 0.45);
    const bounce = Number(propsRef.config?.bounce ?? 0.82);

    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      if (isDragging && draggedIdx === i) {
        c.x = pointerX;
        c.y = pointerY;
        c.vx = 0;
        c.vy = 0;
        continue;
      }
      c.vy += gravity;
      c.vx *= 0.992;
      c.vy *= 0.992;
      c.x += c.vx;
      c.y += c.vy;

      if (c.y + c.r > H) { c.y = H - c.r; c.vy *= -bounce; }
      if (c.y - c.r < 0) { c.y = c.r; c.vy *= -bounce; }
      if (c.x + c.r > W) { c.x = W - c.r; c.vx *= -bounce; }
      if (c.x - c.r < 0) { c.x = c.r; c.vx *= -bounce; }
    }

    // Simple elastic ball-ball collisions
    for (let i = 0; i < circles.length; i++) {
      for (let j = i + 1; j < circles.length; j++) {
        const a = circles[i];
        const b = circles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.r + b.r;
        if (dist > 0 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) / 2;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
          const dvx = a.vx - b.vx;
          const dvy = a.vy - b.vy;
          const dot = dvx * nx + dvy * ny;
          if (dot > 0) {
            a.vx -= dot * nx * bounce;
            a.vy -= dot * ny * bounce;
            b.vx += dot * nx * bounce;
            b.vy += dot * ny * bounce;
          }
        }
      }
    }
  };

  const draw = () => {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = 0; y <= H; y += 40) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();

    for (const c of circles) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fillStyle = c.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = '#64748b';
    ctx.font = '600 14px sans-serif';
    ctx.fillText('Tarik & lempar bola untuk mengamati gravitasi dan tumbukan', 16, 26);
  };

  const loop = () => {
    step();
    draw();
    rafId = requestAnimationFrame(loop);
  };

  return {
    mount: (canvas, props) => {
      canvasRef = canvas;
      ctx = canvas.getContext('2d');
      propsRef = props;
      canvas.width = W;
      canvas.height = H;
      initCircles();
      canvas.addEventListener('pointerdown', onDown);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      loop();
    },
    updateProps: (props) => {
      const prevCount = propsRef.config?.numCircles;
      propsRef = props;
      if (props.config?.numCircles !== prevCount) initCircles();
    },
    reset: () => initCircles(),
    unmount: () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      canvasRef?.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      canvasRef = null;
      ctx = null;
    },
  };
};

export const createWaveSimulation: SimulationFactory = () => {
  let rafId: number | null = null;
  let canvasRef: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  const W = 800;
  const H = 400;
  let t = 0;
  let propsRef: SimulationProps = { width: W, height: H };

  const loop = () => {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, W, H);

    // Axis
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();

    const amp = Number(propsRef.config?.amplitude ?? 60);
    const freq = Number(propsRef.config?.frequency ?? 0.03);
    const speed = Number(propsRef.config?.speed ?? 0.06);

    ctx.beginPath();
    ctx.strokeStyle = '#4f46e5';
    ctx.lineWidth = 4;
    for (let x = 0; x <= W; x += 2) {
      const y = H / 2 + Math.sin(x * freq - t) * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Moving particle marker on wave
    const px = 220;
    const py = H / 2 + Math.sin(px * freq - t) * amp;
    ctx.beginPath();
    ctx.arc(px, py, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();

    ctx.fillStyle = '#475569';
    ctx.font = '600 14px sans-serif';
    ctx.fillText(`Gelombang Sinus  |  A = ${amp}px   f = ${(freq * 100).toFixed(1)}`, 16, 26);

    t += speed;
    rafId = requestAnimationFrame(loop);
  };

  return {
    mount: (canvas, props) => {
      canvasRef = canvas;
      ctx = canvas.getContext('2d');
      propsRef = props;
      canvas.width = W;
      canvas.height = H;
      loop();
    },
    updateProps: (props) => {
      propsRef = props;
    },
    reset: () => { t = 0; },
    unmount: () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      canvasRef = null;
      ctx = null;
    },
  };
};

export function getSimulationFactory(componentName?: string): SimulationFactory | null {
  if (componentName === 'physics.newton') return createNewtonSimulation;
  if (componentName === 'physics.wave') return createWaveSimulation;
  return null;
}
