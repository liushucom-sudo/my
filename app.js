const state = {
  workDir: null,
  targetDir: null,
  files: [],
  zoom: 1,
  panX: 0,
  panY: 0,
  selected: new Set(),
  cfg: JSON.parse(localStorage.getItem('media_canvas_cfg') || '{}')
};

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif'];
const VIDEO_EXT = ['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v'];

const $ = id => document.getElementById(id);
const stage = $('canvasStage');
const viewport = $('canvasViewport');

function persist() { localStorage.setItem('media_canvas_cfg', JSON.stringify(state.cfg)); }

function setPathLabel() {
  $('workPath').textContent = state.workDir?.name || '未选择';
  $('targetPath').textContent = state.targetDir?.name || '未选择';
}

async function pickDir(kind) {
  const h = await window.showDirectoryPicker();
  state[kind] = h;
  setPathLabel();
}

async function collectFiles(dir) {
  const arr = [];
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'file') continue;
    const ext = name.split('.').pop().toLowerCase();
    const isImg = IMAGE_EXT.includes(ext);
    const isVid = VIDEO_EXT.includes(ext);
    if ((isImg && $('showImages').checked) || (isVid && $('showVideos').checked)) {
      arr.push({ name, ext, handle, kind: isVid ? 'video' : 'image' });
    }
  }
  return arr.sort((a, b) => a.name.localeCompare(b.name));
}

async function refreshFiles() {
  if (!state.workDir) return;
  state.files = await collectFiles(state.workDir);
  renderList(); renderCanvas();
}

function renderList() {
  const ul = $('fileList'); ul.innerHTML = '';
  state.files.forEach((f, i) => {
    const li = document.createElement('li');
    li.textContent = `${i + 1}. ${f.name}`;
    li.ondblclick = () => openAsset(f);
    li.onclick = e => selectIndex(i, e);
    if (state.selected.has(i)) li.classList.add('selected');
    ul.appendChild(li);
  });
}

function selectIndex(i, e) {
  if (!e.ctrlKey && !e.shiftKey) state.selected.clear();
  if (e.shiftKey && state.selected.size) {
    const last = [...state.selected].pop();
    const [a, b] = [last, i].sort((x, y) => x - y);
    for (let k = a; k <= b; k++) state.selected.add(k);
  } else {
    state.selected.has(i) ? state.selected.delete(i) : state.selected.add(i);
  }
  renderList();
}

async function openAsset(f) {
  const file = await f.handle.getFile();
  window.open(URL.createObjectURL(file));
}

async function renderCanvas() {
  stage.innerHTML = '';
  let x = 40, y = 40;
  for (const f of state.files) {
    const file = await f.handle.getFile();
    const url = URL.createObjectURL(file);
    const box = document.createElement('div');
    box.className = 'asset';
    box.style.left = `${x}px`; box.style.top = `${y}px`;
    box.innerHTML = f.kind === 'video' ? `<video controls src="${url}"></video>` : `<img src="${url}" alt="${f.name}"/>`;
    stage.appendChild(box);
    x += 300; if (x > 2200) { x = 40; y += 220; }
  }
}

function applyTransform() {
  stage.style.transform = `translate(${state.panX}px,${state.panY}px) scale(${state.zoom})`;
}

viewport.addEventListener('wheel', e => {
  e.preventDefault();
  state.zoom = Math.max(0.2, Math.min(3, state.zoom + (e.deltaY > 0 ? -0.1 : 0.1)));
  applyTransform();
}, { passive: false });

let dragging = false, sx = 0, sy = 0;
viewport.onmousedown = e => { if (e.button === 1 || e.button === 0) { dragging = true; sx = e.clientX; sy = e.clientY; } };
window.onmouseup = () => dragging = false;
window.onmousemove = e => {
  if (!dragging) return;
  state.panX += e.clientX - sx; state.panY += e.clientY - sy; sx = e.clientX; sy = e.clientY; applyTransform();
};

function bindFav(selectId, key, getDir, setDir) {
  const sel = $(selectId);
  const list = state.cfg[key] || [];
  sel.innerHTML = '<option value="">快捷切换</option>' + list.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  sel.onchange = async () => {
    const idx = Number(sel.value);
    if (Number.isNaN(idx)) return;
    const picked = await window.showDirectoryPicker();
    if (picked.name === list[idx]) { setDir(picked); setPathLabel(); refreshFiles(); }
  };
}

function updatePreview() {
  const p = $('namePrefix').value || 'prefix';
  const n = Number($('startNumber').value || 1);
  $('namePreview').textContent = `${p}_${String(n).padStart(3, '0')}_v001`;
  state.cfg.prefix = p; state.cfg.start = n; persist();
}

async function copyOrganized() {
  if (!state.workDir || !state.targetDir) return;
  const prefix = $('namePrefix').value || 'prefix';
  let n = Number($('startNumber').value || 1);
  for (const f of state.files) {
    const file = await f.handle.getFile();
    const sub = await state.targetDir.getDirectoryHandle(f.kind, { create: true });
    const newName = `${prefix}_${String(n).padStart(3, '0')}_v001.${f.ext}`;
    const w = await sub.getFileHandle(newName, { create: true });
    const ws = await w.createWritable();
    await ws.write(file); await ws.close();
    n++;
  }
  alert('复制完成');
}

$('pickFolderBtn').onclick = () => pickDir('workDir');
$('pickTargetBtn').onclick = () => pickDir('targetDir');
$('refreshBtn').onclick = refreshFiles;
$('showImages').onchange = refreshFiles; $('showVideos').onchange = refreshFiles;
$('copyAllBtn').onclick = copyOrganized;
$('namePrefix').value = state.cfg.prefix || '';
$('startNumber').value = state.cfg.start || 1;
$('namePrefix').oninput = updatePreview; $('startNumber').oninput = updatePreview;
$('minusStart').onclick = () => { $('startNumber').value = Math.max(1, Number($('startNumber').value) - 1); updatePreview(); };
$('plusStart').onclick = () => { $('startNumber').value = Number($('startNumber').value) + 1; updatePreview(); };
$('saveWorkFavBtn').onclick = () => {
  if (!state.workDir) return;
  state.cfg.workFav = [...new Set([...(state.cfg.workFav || []), state.workDir.name])]; persist(); bindFav('workFavorites', 'workFav', () => state.workDir, v => state.workDir = v);
};
$('saveTargetFavBtn').onclick = () => {
  if (!state.targetDir) return;
  state.cfg.targetFav = [...new Set([...(state.cfg.targetFav || []), state.targetDir.name])]; persist(); bindFav('targetFavorites', 'targetFav', () => state.targetDir, v => state.targetDir = v);
};
$('clearWorkFavBtn').onclick = () => { state.cfg.workFav = []; persist(); bindFav('workFavorites', 'workFav', null, null); };
$('clearTargetFavBtn').onclick = () => { state.cfg.targetFav = []; persist(); bindFav('targetFavorites', 'targetFav', null, null); };
$('openWorkBtn').onclick = () => alert('浏览器限制：请在系统文件管理器中打开已选择目录。');
$('openTargetBtn').onclick = () => alert('浏览器限制：请在系统文件管理器中打开已选择目录。');
$('pickCurrentBtn').onclick = () => pickDir('workDir');

bindFav('workFavorites', 'workFav', () => state.workDir, v => state.workDir = v);
bindFav('targetFavorites', 'targetFav', () => state.targetDir, v => state.targetDir = v);
updatePreview();
