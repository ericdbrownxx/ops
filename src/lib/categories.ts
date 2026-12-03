// Category slug -> Google Drive folder (Archive/Course and Archive/Product) and the store's category path.
// Same mapping as the n8n "Download Link + Product Proof" workflow; slugs match memoja.com and academy.plotos.io.
export const CATEGORIES: { slug: string; label: string; folder: string; path?: string }[] = [
  { slug: 'filmmaking-editing', label: 'Filmmaking & Editing', folder: '1TUvtq6OPFksXyAxu_ophU5zHq6P0pnFK' },
  { slug: 'photography', label: 'Photography', folder: '1dzACEbwLdOUUkHKwWCGl8g9-rC3fDR7e' },
  { slug: 'wedding', label: 'Wedding', folder: '1sDxp57RURgL3FdiSYoNUPyd4uvPSZN8a' },
  { slug: 'business-marketing', label: 'Business & Marketing', folder: '1csTSmDi3FpCkSdWBYxyY_oG9MGVv4qtg' },
  { slug: 'content-creation', label: 'Content Creation', folder: '17qo3If-VEizhEFN4cHet-Pbow4OkFv6Q' },
  { slug: 'design-3d-vfx', label: 'Design, 3D & VFX', folder: '15kXWE023NTcBUMLL99MBUyS7dFEHLAsL' },
  { slug: 'ai-tech', label: 'AI & Tech', folder: '1dha0ogklB_5U1cJkf5kaMjYTH4hEUuhp' },
  { slug: 'personal-growth', label: 'Personal Growth', folder: '1n0V63iQrpt7ug-pfjK3BDc2esM2CX5SD' },
  { slug: 'trading', label: 'Trading', folder: '11inIJR9eDktvTnjNJeUu71Dv6qgyz41Y' },
  { slug: 'masterclass', label: 'Masterclass', folder: '1AbLUV1xs2KMgjPgBMhaIxnI2R-SB94jX' },
  { slug: 'free-courses', label: 'Free Courses', folder: '1MeilshiT2xiXmoJNju46p4I2XSriaP0D', path: 'free/free-courses' },
  { slug: 'editing-packs', label: 'Editing Packs', folder: '1QH6G2_3KOLKHwIh-Lil9Hrh5lk5DMEhE', path: 'creative-assets/editing-packs' },
  { slug: 'sfx', label: 'SFX', folder: '1S5GFL_uJJYe85NiC3iHiuUZH7bk0QHWm', path: 'creative-assets/sfx' },
  { slug: 'plugins', label: 'Plugins', folder: '1Dh9XLcc_TgLYq-hhooprYi3oDD0Qm1KY', path: 'creative-assets/plugins' },
  { slug: 'bundles', label: 'Bundles', folder: '1CdjCBWRi5apPeGVXsVx-sJv-a4zjBAam', path: 'creative-assets/bundles' },
  { slug: 'cinematic-luts', label: 'Cinematic LUTs', folder: '1D8IsCYxgQkQYIKNPT_6HhXmedLvaK5C6', path: 'creative-assets/luts-presets/cinematic-luts' },
  { slug: 'wedding-portrait-luts', label: 'Wedding & Portrait LUTs', folder: '1zvnXbXJtPyytPl0KsZk1fVF1SVmgNUHb', path: 'creative-assets/luts-presets/wedding-portrait-luts' },
  { slug: 'ebooks', label: 'Ebooks', folder: '18CjJBfFgKp5ktcjGrQRBldyJLOyLMZ4w' },
  { slug: 'software', label: 'Software', folder: '1jhw-or32cpnepW1x4dTuqnldqqFj77bz' },
  { slug: 'free-assets', label: 'Free Assets', folder: '18WvFLeB5yTjQGj_W5zXf2vQsCx6pKBA_', path: 'free/free-assets' },
];

// Old slugs still found in older sheet rows.
const LEGACY: Record<string, string> = {
  'photo-video': 'filmmaking-editing', editing: 'filmmaking-editing', 'money-making': 'business-marketing',
  'self-development': 'personal-growth', 'it-tech': 'ai-tech', 'graphics-design': 'design-3d-vfx',
  overlays: 'editing-packs', motionvfx: 'plugins', 'wedding-luts': 'wedding-portrait-luts', ebook: 'ebooks', softwares: 'software',
};

export const normCategory = (s: string) => { const r = String(s || '').trim().toLowerCase(); return LEGACY[r] || r; };
export const category = (slug: string) => CATEGORIES.find((c) => c.slug === normCategory(slug));
export const internalLink = (slug: string) => { const c = category(slug); return c ? `/downloads/category/${c.path || c.slug}/` : ''; };
