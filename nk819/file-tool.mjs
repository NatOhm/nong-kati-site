import fs from 'node:fs';
import crypto from 'node:crypto';
// usage: node file-tool.mjs info <path...> | cp <src> <dst> (dst mode 0644) | mv <src> <dst> | rmrf <path...>
const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'info') {
  for (const p of args) {
    if (!fs.existsSync(p)) { console.log(p + ' MISSING'); continue; }
    const st = fs.statSync(p);
    const h = st.isFile() ? crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') : '-';
    console.log(p + ' ' + (st.isDirectory() ? 'dir' : 'file') + ' bytes=' + st.size + ' mode=' + (st.mode & 0o777).toString(8) + ' sha256=' + h);
  }
} else if (cmd === 'cp') {
  const [src, dst] = args;
  fs.copyFileSync(src, dst);
  fs.chmodSync(dst, 0o644);
  const h = crypto.createHash('sha256').update(fs.readFileSync(dst)).digest('hex');
  console.log('COPIED ' + dst + ' bytes=' + fs.statSync(dst).size + ' sha256=' + h);
} else if (cmd === 'mv') {
  const [src, dst] = args;
  fs.renameSync(src, dst);
  const h = crypto.createHash('sha256').update(fs.readFileSync(dst)).digest('hex');
  console.log('MOVED ' + src + ' -> ' + dst + ' bytes=' + fs.statSync(dst).size + ' sha256=' + h);
} else if (cmd === 'rmrf') {
  for (const p of args) { fs.rmSync(p, { recursive: true, force: true }); console.log('REMOVED ' + p + ' exists=' + fs.existsSync(p)); }
} else {
  console.error('unknown command'); process.exit(2);
}
