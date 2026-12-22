// AI 관절 인식을 화면과 따로 도는 백그라운드(워커)에서 실행 → 분석 중에도 화면이 멈추지 않음
self.exports = {}; self.module = { exports: self.exports };
importScripts('./vision_bundle_cjs.js');
(() => {
const MPV = self.module.exports;
let lmk = null;
function backShape(a, mw, mh, lm) {
  const near = (lm[23].visibility + lm[11].visibility) >= (lm[24].visibility + lm[12].visibility);
  const [S, Hh, Ear] = near ? [11, 23, 7] : [12, 24, 8];
  const facing = Math.sign(lm[0].x - lm[Ear].x) || 1;
  const sx = lm[S].x * mw, sy = lm[S].y * mh, hx = lm[Hh].x * mw, hy = lm[Hh].y * mh;
  const ax = sx - hx, ay = sy - hy, len = Math.hypot(ax, ay);
  if (len < 25) return null;
  let nx = ay / len, ny = -ax / len;
  if (Math.sign(nx) === facing) { nx = -nx; ny = -ny; } // 등 쪽(바라보는 반대쪽)
  const at = (x, y) => { const xi = Math.round(x), yi = Math.round(y); return xi < 0 || yi < 0 || xi >= mw || yi >= mh ? 0 : a[yi * mw + xi]; };
  const pts = [];
  for (let t = 0.1; t <= 0.621; t += 0.04) {
    const px = hx + ax * t, py = hy + ay * t;
    if (at(px, py) < 0.5) return null;
    let d = 0;
    while (d < len * 0.7 && at(px + nx * d, py + ny * d) >= 0.5) d++;
    if (d >= len * 0.7) return null;
    pts.push({ x: (px + nx * d) / mw, y: (py + ny * d) / mh, d });
  }
  const d0 = pts[0].d, dN = pts[pts.length - 1].d;
  let dev = -Infinity;
  // 점마다 직선(엉덩이~등 위쪽)에서 바깥으로 튀어나온 정도(몸통 길이 대비)도 같이 넘김 → 화면에서 튀어나온 구간만 빨갛게
  const dv = pts.map((p, i) => (p.d - (d0 + (dN - d0) * i / (pts.length - 1))) / len);
  pts.forEach((p, i) => { if (i && i < pts.length - 1) dev = Math.max(dev, p.d - (d0 + (dN - d0) * i / (pts.length - 1))); });
  return { v: dev / len, pts: pts.map((p, i) => [p.x, p.y, dv[i]]) };
}
async function init(d) {
  const txt = await (await fetch('./pose_full_model.js')).text();
  const b64 = txt.slice(txt.indexOf('"') + 1, txt.lastIndexOf('"'));
  const bin = atob(b64), buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const fs = await MPV.FilesetResolver.forVisionTasks(new URL('./', self.location.href).href);
  let err;
  for (const delegate of d.cpuOnly ? ['CPU'] : ['GPU', 'CPU']) {
    try {
      lmk = await MPV.PoseLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetBuffer: buf, delegate }, runningMode: 'VIDEO', numPoses: 1,
        minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5, outputSegmentationMasks: !!d.masks && delegate === 'GPU', // CPU+윤곽은 MediaPipe 버그로 엔진이 멈춤(Aborted)
      });
      return delegate;
    } catch (e) { err = e; }
  }
  throw err;
}
function detect(d) {
  const out = { lm: null, back: null, contour: null, zero: 0, ok: 0, nul: 0 };
  try {
    lmk.detectForVideo(d.bmp, d.ms, res => {
      out.lm = res.landmarks?.[0] ? res.landmarks[0].map(p => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility })) : null;
      out.wl = res.worldLandmarks?.[0] ? res.worldLandmarks[0].map(p => ({ x: p.x, y: p.y, z: p.z })) : null; // 3D 좌표(미터): 대각선 각도용
      const m = res.segmentationMasks?.[0];
      if (out.lm && m && d.wantBack) {
        try {
          const arr = m.getAsFloat32Array(), L = out.lm;
          const hx = Math.round((L[23].x + L[24].x + L[11].x + L[12].x) / 4 * m.width), hy = Math.round((L[23].y + L[24].y + L[11].y + L[12].y) / 4 * m.height);
          if (!(arr[hy * m.width + hx] > 0)) out.zero = 1;
          const b = backShape(arr, m.width, m.height, L);
          if (b) { out.back = b.v; out.contour = b.pts; out.ok = 1; } else out.nul = 1;
        } catch (e) { out.nul = 1; }
      }
    });
  } finally { try { d.bmp.close(); } catch { } }
  return out;
}
self.onmessage = async e => {
  const d = e.data;
  try {
    if (d.type === 'init') self.postMessage({ id: d.id, delegate: await init(d) });
    else if (d.type === 'detect') self.postMessage({ id: d.id, ...detect(d) });
  } catch (err) { self.postMessage({ id: d.id, error: String(err && err.message || err) }); }
};
})();
