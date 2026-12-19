/**
 * Strict, XSS-safe Embed URL Parsers for EduOS Interactive Books.
 *
 * Zero-Storage SaaS Policy:
 * - Videos use privacy-enhanced embeds (YouTube, Google Drive, Vimeo) so cPanel storage/bandwidth stays Rp 0.
 * - Simulations allowlist ONLY local `/simulations/*.html` and trusted educational labs
 *   (PhET Colorado, GeoGebra, Desmos).
 */

export interface ResolvedVideoEmbed {
  kind: 'iframe' | 'direct';
  provider: 'youtube' | 'gdrive' | 'vimeo' | 'direct';
  providerLabel: string;
  embedUrl: string;
}

export interface ResolvedSimulationEmbed {
  provider: 'eduos' | 'phet' | 'geogebra' | 'desmos' | 'molview';
  providerLabel: string;
  embedUrl: string;
}

export function resolveVideoEmbed(rawUrl?: string | null): ResolvedVideoEmbed | null {
  const input = String(rawUrl || '').trim();
  if (!input) return null;

  // Allow existing local uploaded direct video files (backward compatibility)
  if (input.startsWith('/uploads/') && /\.(mp4|webm|ogg)(\?.*)?$/i.test(input)) {
    return { kind: 'direct', provider: 'direct', providerLabel: 'Video Lokal', embedUrl: input };
  }

  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // 1. YouTube (watch, youtu.be, shorts, embed, youtube-nocookie)
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com'
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2] || '';
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2] || '';
    } else {
      videoId = parsed.searchParams.get('v') || '';
    }
    if (/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return {
        kind: 'iframe',
        provider: 'youtube',
        providerLabel: 'YouTube Embed',
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
      };
    }
    return null;
  }

  // 2. Google Drive (/file/d/<ID>/view or ?id=<ID>)
  if (host === 'drive.google.com') {
    let fileId = '';
    const m = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m) fileId = m[1];
    else fileId = parsed.searchParams.get('id') || '';

    if (/^[a-zA-Z0-9_-]{10,}$/.test(fileId)) {
      return {
        kind: 'iframe',
        provider: 'gdrive',
        providerLabel: 'Google Drive Video',
        embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
      };
    }
    return null;
  }

  // 3. Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = parsed.pathname.match(/\/(?:video\/)?(\d{5,15})/);
    if (m) {
      return {
        kind: 'iframe',
        provider: 'vimeo',
        providerLabel: 'Vimeo Embed',
        embedUrl: `https://player.vimeo.com/video/${m[1]}`,
      };
    }
    return null;
  }

  // 4. Direct HTTPS MP4/WebM link (optional fallback)
  if (parsed.protocol === 'https:' && /\.(mp4|webm)(\?.*)?$/i.test(parsed.pathname)) {
    return {
      kind: 'direct',
      provider: 'direct',
      providerLabel: 'Video Direct URL',
      embedUrl: parsed.toString(),
    };
  }

  return null;
}

export function resolveSimulationEmbedUrl(rawUrl?: string | null): ResolvedSimulationEmbed | null {
  const input = String(rawUrl || '').trim();
  if (!input) return null;

  // 1. Local EduOS Simulations (`/simulations/<safe-name>.html`)
  if (input.startsWith('/simulations/')) {
    if (input.includes('..') || !/^\/simulations\/[a-zA-Z0-9._\-\/]+\.html(\?.*)?$/i.test(input)) {
      return null;
    }
    return {
      provider: 'eduos',
      providerLabel: 'Lab Lokal EduOS',
      embedUrl: input,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();

  // 2. PhET Interactive Simulations (University of Colorado — Free & Indonesian Locale)
  if (host === 'phet.colorado.edu') {
    // Allow direct HTML5 sim URLs (`/sims/html/...`)
    if (parsed.pathname.startsWith('/sims/html/')) {
      return {
        provider: 'phet',
        providerLabel: 'PhET Colorado',
        embedUrl: parsed.toString(),
      };
    }
    // Convert PhET landing page URL (`/en/simulations/<slug>` or `/in/simulations/<slug>`) to direct HTML5 embed!
    const slugMatch = parsed.pathname.match(/\/simulations\/([a-z0-9\-]+)/i);
    if (slugMatch) {
      const slug = slugMatch[1].toLowerCase();
      return {
        provider: 'phet',
        providerLabel: 'PhET Colorado',
        embedUrl: `https://phet.colorado.edu/sims/html/${slug}/latest/${slug}_all.html?locale=in`,
      };
    }
    return null;
  }

  // 3. GeoGebra (Graphing, Geometry, 3D, or shared material `/m/<id>`)
  if (host === 'www.geogebra.org' || host === 'geogebra.org') {
    const matMatch = parsed.pathname.match(/^\/(?:m|classic|graphing|geometry|3d)\/([a-zA-Z0-9]{6,20})/);
    if (matMatch) {
      const id = matMatch[1];
      return {
        provider: 'geogebra',
        providerLabel: 'GeoGebra',
        embedUrl: `https://www.geogebra.org/material/iframe/id/${id}/width/800/height/500/border/888888/sfsb/true/smb/false/stb/false/stbh/false/ai/false/asb/false/sri/false/rc/false/ld/false/sdz/true/ctl/false`,
      };
    }
    if (
      parsed.pathname.startsWith('/material/iframe/') ||
      /^\/(graphing|geometry|3d|classic|calculator)\/?$/i.test(parsed.pathname)
    ) {
      if (!parsed.searchParams.has('embed') && !parsed.pathname.startsWith('/material/iframe/')) {
        parsed.searchParams.set('embed', '');
      }
      return {
        provider: 'geogebra',
        providerLabel: 'GeoGebra',
        embedUrl: parsed.toString(),
      };
    }
    return null;
  }

  // 4. Desmos (Graphing / Geometry / Scientific / 3D)
  if (host === 'www.desmos.com' || host === 'desmos.com') {
    if (/^\/(calculator|geometry|3d|scientific)(\/[a-zA-Z0-9]+)?\/?$/i.test(parsed.pathname)) {
      if (!parsed.searchParams.has('embed')) {
        parsed.searchParams.set('embed', '');
      }
      return {
        provider: 'desmos',
        providerLabel: 'Desmos',
        embedUrl: parsed.toString(),
      };
    }
    return null;
  }

  // 5. MolView 3D Chemistry Molecular Viewer (Free & Open Educational Chemistry)
  if (host === 'embed.molview.org' || host === 'molview.org' || host === 'www.molview.org') {
    if (host === 'embed.molview.org') {
      return {
        provider: 'molview',
        providerLabel: 'MolView 3D Kimia',
        embedUrl: parsed.toString(),
      };
    }
    const q = parsed.searchParams.get('q') || parsed.searchParams.get('smiles') || parsed.searchParams.get('cid');
    if (q) {
      const paramKey = parsed.searchParams.get('cid')
        ? 'cid'
        : parsed.searchParams.get('smiles')
          ? 'smiles'
          : 'q';
      return {
        provider: 'molview',
        providerLabel: 'MolView 3D Kimia',
        embedUrl: `https://embed.molview.org/v1/?mode=balls&${paramKey}=${encodeURIComponent(q)}`,
      };
    }
    return {
      provider: 'molview',
      providerLabel: 'MolView 3D Kimia',
      embedUrl: 'https://embed.molview.org/v1/?mode=balls&smiles=O',
    };
  }

  return null;
}
