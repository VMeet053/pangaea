// Add dark equivalents alongside the existing CSS, including generated utilities.
const colorPattern = /#[\da-f]{3,8}\b|\brgba?\((?:[^()]|\([^()]*\))*\)|\b(?:white|black)\b/gi;

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  const light = (max + min) / 2;
  if (!delta) return [0, 0, light];
  const saturation = delta / (1 - Math.abs(2 * light - 1));
  const hue = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return [(hue * 60 + 360) % 360, saturation, light];
}

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const channels = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return channels.map(value => Math.round((value + m) * 255));
}

function parseColor(value) {
  const lower = value.toLowerCase();
  if (lower === 'white' || lower === 'black') return { rgb: lower === 'white' ? [255, 255, 255] : [0, 0, 0] };
  if (lower.startsWith('#')) {
    let hex = lower.slice(1);
    if (![3, 4, 6, 8].includes(hex.length)) return null;
    if (hex.length <= 4) hex = [...hex].map(char => char + char).join('');
    return { rgb: [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)), alpha: hex.length === 8 ? String(parseInt(hex.slice(6), 16) / 255) : undefined };
  }
  const match = lower.match(/^rgba?\(\s*(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)([\s\S]*?)\)$/);
  if (!match) return null;
  const alpha = match[4].trim().replace(/^[,/]\s*/, '');
  return { rgb: match.slice(1, 4).map(Number), alpha: alpha || undefined };
}

function darkColor(value, kind) {
  const parsed = parseColor(value);
  if (!parsed) return value;
  const [h, s, l] = rgbToHsl(...parsed.rgb);
  const neutral = Math.max(...parsed.rgb) - Math.min(...parsed.rgb) < 40;
  let next;
  if (kind === 'surface' && l >= 0.82) {
    next = neutral ? [215, 0.28, l > 0.97 ? 0.16 : l > 0.90 ? 0.13 : 0.20] : [h, Math.min(s, 0.52), 0.19];
  } else if (kind === 'text' && l < 0.56) {
    next = neutral ? [215, 0.23, l < 0.30 ? 0.91 : 0.72] : [h, Math.min(s, 0.85), 0.75];
  } else if (kind === 'border' && l >= 0.70) {
    next = [s < 0.15 ? 215 : h, Math.min(s, 0.45) || 0.24, 0.29];
  }
  if (!next) return value;
  const rgb = hslToRgb(...next).join(' ');
  return `rgb(${rgb}${parsed.alpha ? ` / ${parsed.alpha}` : ''})`;
}

function darkDeclaration(decl) {
  const prop = decl.prop.toLowerCase();
  if (prop.startsWith('--') || /url\(/i.test(decl.value)) return null;
  const kind = /^background(?:-color|-image)?$/.test(prop) ? 'surface'
    : /^(?:color|fill|stroke|caret-color)$/.test(prop) ? 'text'
    : /^(?:border(?:-.+)?|outline(?:-color)?|box-shadow)$/.test(prop) ? 'border' : null;
  if (!kind) return null;
  const value = decl.value.replace(colorPattern, color => darkColor(color, kind));
  return value === decl.value ? null : value;
}

function darkSelector(selector) {
  if (/^:root\b|^html\b/.test(selector)) return selector.replace(/^(:root|html)\b/, '$1[data-theme="dark"]');
  return `:where([data-theme="dark"]) ${selector}`;
}

export default function themeColors() {
  return {
    postcssPlugin: 'crm-theme-colors',
    OnceExit(root) {
      const rules = [];
      root.walkRules(rule => {
        if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
        if (rule.selector.includes('[data-theme=')) return;
        rules.push(rule);
      });
      for (const rule of rules) {
        const declarations = [];
        rule.walkDecls(decl => {
          const value = darkDeclaration(decl);
          if (value) declarations.push(decl.clone({ value }));
        });
        if (!declarations.length) continue;
        const darkRule = rule.clone({ selectors: rule.selectors.map(darkSelector), nodes: [] });
        darkRule.append(declarations);
        rule.after(darkRule);
      }
    },
  };
}
