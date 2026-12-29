import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

mkdirSync('public/vendor', { recursive: true });
mkdirSync('public/files', { recursive: true });
cpSync('node_modules/chart.js/dist/chart.umd.js', 'public/vendor/chart.umd.js');
cpSync('node_modules/lucide/dist/umd/lucide.min.js', 'public/vendor/lucide.min.js');

// Inline the @fontsource CSS and copy its font files next to the stylesheet.
const css = readFileSync('src/styles.css', 'utf8').replace(/@import '(@fontsource\/([^/]+))\/([^']+)';\n/g, (_, name, __, file) =>
  readFileSync(join('node_modules', name, file), 'utf8').replace(/url\(\.\/files\/([^)]+)\)/g, (_m, font) => {
    cpSync(join('node_modules', name, 'files', font), join('public/files', font));
    return `url(/files/${font})`;
  }));
writeFileSync('src/.styles.tmp.css', css);
execFileSync(process.execPath, ['node_modules/tailwindcss/lib/cli.js', '-i', 'src/.styles.tmp.css', '-o', 'public/styles.css', '--minify'], { stdio: 'inherit' });
rmSync('src/.styles.tmp.css');
