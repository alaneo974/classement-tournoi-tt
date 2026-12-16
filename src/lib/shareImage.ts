import { downloadBlob } from '../data/backup';

export interface ImageRow {
  rank: string;
  name: string;
  value: string;
}

/** Dessine un classement en image PNG (format adapté à WhatsApp). */
export async function rankingImage(opts: { title: string; subtitle: string; rows: ImageRow[]; footer?: string }): Promise<Blob> {
  const W = 1080;
  const rowH = 76;
  const top = 250;
  const H = top + Math.max(1, opts.rows.length) * rowH + 110;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b1220';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#e11d48';
  g.fillRect(0, 0, W, 14);
  const font = (w: number, s: number) => `${w} ${s}px system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`;
  g.fillStyle = '#f8fafc';
  g.font = font(800, 60);
  g.fillText(opts.title, 60, 110, W - 120);
  g.fillStyle = '#94a3b8';
  g.font = font(500, 34);
  g.fillText(opts.subtitle, 60, 170, W - 120);
  const medal = ['#fbbf24', '#cbd5e1', '#fdba74'];
  opts.rows.forEach((r, i) => {
    const y = top + i * rowH;
    if (i % 2 === 0) {
      g.fillStyle = '#111a2e';
      g.fillRect(40, y - 52, W - 80, rowH);
    }
    const rk = Number(r.rank.replace(/\D/g, ''));
    g.fillStyle = rk >= 1 && rk <= 3 ? medal[rk - 1] : '#334155';
    g.beginPath();
    g.arc(100, y - 14, 26, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = rk >= 1 && rk <= 3 ? '#0b1220' : '#f8fafc';
    g.font = font(800, 28);
    g.textAlign = 'center';
    g.fillText(r.rank, 100, y - 4);
    g.textAlign = 'left';
    g.fillStyle = '#f8fafc';
    g.font = font(600, 36);
    g.fillText(r.name, 150, y - 2, 650);
    g.textAlign = 'right';
    g.font = font(800, 36);
    g.fillText(r.value, W - 70, y - 2);
    g.textAlign = 'left';
  });
  g.fillStyle = '#64748b';
  g.font = font(500, 26);
  g.fillText(opts.footer ?? `Généré le ${new Date().toLocaleDateString('fr-FR')}`, 60, H - 45);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Image impossible'))), 'image/png'));
}

/** Partage via le menu natif (WhatsApp…) si disponible, sinon téléchargement. */
export async function shareOrDownload(blob: Blob, filename: string, title: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared';
    }
  }
  downloadBlob(filename, blob);
  return 'downloaded';
}
