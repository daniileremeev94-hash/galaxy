/* ==========================================================================
   Анимация зарождения жизни на выбранной планете.
   Рисуется процедурно на canvas: 5 сцен, ~10 секунд, можно пропустить.

   ORIGIN_ANIM.play(canvas, planet, bio, done)
   bio — объект из js/biosphere.js (origin, originName, events, wreck, stage).
   ========================================================================== */
(function (root) {
  'use strict';

  const DUR = 10000;          // мс на всю хронику

  const TINT = {
    ocean: ['#0b2b52', '#123f74', '#2b6fa8'],
    continental: ['#0d2a1c', '#1c5230', '#3f7a44'],
    desert: ['#3a2414', '#6b4423', '#a8763c'],
    metal: ['#1d1f24', '#3a3d44', '#6b6f78'],
    frozen: ['#12303f', '#2a5d72', '#79b6c8'],
    gasGiant: ['#3a2a1a', '#6b4c2a', '#b08a52'],
    solidGiant: ['#22242a', '#3c3f47', '#767b86']
  };

  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function rand(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(t) { return t * t * (3 - 2 * t); }

  function play(canvas, planet, bio, done, freezeAt) {
    if (!canvas || !canvas.getContext) { if (done) done(); return; }
    const frozen = typeof freezeAt === 'number' && freezeAt >= 0;
    const ctx = canvas.getContext('2d');
    const tint = TINT[planet && planet.typeKey] || TINT.desert;
    const seed = hash(String(planet && planet.id) + ':' + (bio && bio.origin));
    const rnd = rand(seed);

    const stars = [];
    for (let i = 0; i < 90; i++) stars.push({ x: rnd(), y: rnd(), r: 0.4 + rnd() * 1.2, a: 0.3 + rnd() * 0.7 });

    const motes = [];
    for (let i = 0; i < 120; i++) motes.push({ x: rnd(), y: rnd(), v: 0.2 + rnd() * 0.8, r: 0.7 + rnd() * 2.2, hue: rnd() });

    let W = 0, H = 0, dpr = 1;
    let frozenFrames = 0;
    let raf = 0, t0 = 0, finished = false;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = canvas.clientWidth || window.innerWidth;
      H = canvas.clientHeight || window.innerHeight;
      // страховка: если CSS не растянул канвас, берём окно
      if (W < 120) W = window.innerWidth;
      if (H < 120) H = window.innerHeight;
      if (canvas.style) {
        canvas.style.width = W + 'px';
        canvas.style.height = H + 'px';
      }
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function finish() {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('click', finish);
      window.removeEventListener('keydown', onKey);
      canvas.classList.add('origin-fade');
      setTimeout(function () {
        canvas.classList.add('hidden');
        canvas.classList.remove('origin-fade');
        if (done) done();
      }, 420);
    }

    function onKey(e) {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') finish();
    }

    canvas.addEventListener('click', finish);
    window.addEventListener('keydown', onKey);
    canvas.classList.remove('hidden');

    function drawStars(alpha) {
      ctx.fillStyle = 'rgba(255,255,255,' + alpha + ')';
      for (const s of stars) {
        ctx.beginPath();
        ctx.arc(s.x * W, s.y * H, s.r, 0, 6.2832);
        ctx.fill();
      }
    }

    function planetRadius() { return Math.min(W, H) * 0.22; }

    function drawPlanet(cx, cy, r, t) {
      const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
      g.addColorStop(0, tint[2]);
      g.addColorStop(0.55, tint[1]);
      g.addColorStop(1, tint[0]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 6.2832);
      ctx.fill();

      // лёгкая тень терминатора
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 6.2832);
      ctx.clip();
      const sh = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      sh.addColorStop(0, 'rgba(0,0,0,0)');
      sh.addColorStop(1, 'rgba(0,0,0,' + (0.55 * t) + ')');
      ctx.fillStyle = sh;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      ctx.restore();

      // атмосферный ореол
      const halo = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, r * 1.25);
      halo.addColorStop(0, 'rgba(120,180,255,0.18)');
      halo.addColorStop(1, 'rgba(120,180,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.25, 0, 6.2832);
      ctx.fill();
    }

    // --- сцена 2: механизм зарождения ---
    function drawOrigin(kind, cx, cy, r, p) {
      const k = ease(p);
      if (kind === 'meteor') {
        const x0 = cx + r * 1.9, y0 = cy - r * 1.8;
        const x = x0 + (cx - x0) * k, y = y0 + (cy - y0) * k;
        ctx.strokeStyle = 'rgba(255,220,140,' + (0.9 * (1 - k * 0.4)) + ')';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (x0 - cx) * 0.12, y + (y0 - cy) * 0.12);
        ctx.stroke();
        if (k > 0.96) {
          ctx.fillStyle = 'rgba(255,240,190,0.75)';
          ctx.beginPath(); ctx.arc(cx, cy - r * 0.2, r * 0.5, 0, 6.2832); ctx.fill();
        }
      } else if (kind === 'broth' || kind === 'mud') {
        ctx.strokeStyle = 'rgba(220,240,255,' + (0.85 * (1 - k * 0.5)) + ')';
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const bx = cx + (i - 1) * r * 0.45;
          const by = cy - r * 0.9;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + r * 0.12, by + r * 0.5);
          ctx.lineTo(bx - r * 0.08, by + r * 0.5);
          ctx.lineTo(bx + r * 0.06, by + r * 0.95);
          ctx.stroke();
        }
        if (kind === 'mud') {
          for (let i = 0; i < 7; i++) {
            const bx = cx + (rnd() - 0.5) * r * 1.2;
            const by = cy + (rnd() - 0.5) * r * 1.2;
            ctx.fillStyle = 'rgba(255,150,80,0.35)';
            ctx.beginPath(); ctx.arc(bx, by, 2 + rnd() * 4 * (0.4 + k), 0, 6.2832); ctx.fill();
          }
        }
      } else if (kind === 'vent' || kind === 'ice') {
        ctx.fillStyle = 'rgba(120,200,255,' + (0.5 * k) + ')';
        for (let i = 0; i < 5; i++) {
          const bx = cx + (rnd() - 0.5) * r * 1.4;
          const h = r * (0.25 + rnd() * 0.6) * k;
          ctx.beginPath();
          ctx.moveTo(bx - 3, cy + r * 0.35);
          ctx.quadraticCurveTo(bx, cy + r * 0.35 - h, bx + 3, cy + r * 0.35);
          ctx.fill();
        }
        if (kind === 'ice') {
          ctx.strokeStyle = 'rgba(190,235,255,' + (0.7 * k) + ')';
          ctx.lineWidth = 1.6;
          for (let i = 0; i < 4; i++) {
            const a = rnd() * 6.2832;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(a) * r * 0.2, cy + Math.sin(a) * r * 0.2);
            ctx.lineTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
            ctx.stroke();
          }
        }
      } else if (kind === 'wreck') {
        const y = cy - r * 1.6 + (r * 2.1) * k;
        ctx.save();
        ctx.translate(cx + r * 0.2, y);
        ctx.rotate(-0.5);
        ctx.fillStyle = 'rgba(200,210,230,0.9)';
        ctx.fillRect(-14, -5, 28, 10);
        ctx.fillStyle = 'rgba(120,200,255,0.9)';
        ctx.fillRect(-22, -2, 8, 4);
        ctx.restore();
        if (k > 0.9) {
          ctx.fillStyle = 'rgba(255,180,90,' + (0.6 * (k - 0.9) * 10) + ')';
          ctx.beginPath(); ctx.arc(cx + r * 0.2, cy, r * 0.35, 0, 6.2832); ctx.fill();
        }
      } else if (kind === 'radiation') {
        ctx.strokeStyle = 'rgba(150,255,140,' + (0.6 * k) + ')';
        ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          const rr = r * (0.3 + i * 0.22) * (0.6 + k * 0.6);
          ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.2832); ctx.stroke();
        }
      } else if (kind === 'clay') {
        ctx.strokeStyle = 'rgba(230,210,170,' + (0.75 * k) + ')';
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * 6.2832;
          const x1 = cx + Math.cos(a) * r * 0.9, y1 = cy + Math.sin(a) * r * 0.9;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      } else if (kind === 'thaw') {
        ctx.fillStyle = 'rgba(120,200,255,' + (0.5 * k) + ')';
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.arc(cx + (rnd() - 0.5) * r * 1.3, cy + (rnd() - 0.5) * r * 1.3, r * 0.12, 0, 6.2832);
          ctx.fill();
        }
      } else {
        // rna, virus, crust, meteor без спецэффекта — искры
        ctx.fillStyle = 'rgba(200,255,220,' + (0.6 * k) + ')';
        for (let i = 0; i < 14; i++) {
          const a = rnd() * 6.2832, d = r * (0.2 + rnd() * 0.7) * k;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.5, 0, 6.2832);
          ctx.fill();
        }
      }
    }

    // --- сцена 3: клетки и многоклеточные ---
    function drawLife(cx, cy, r, p) {
      const k = ease(p);
      for (const m of motes) {
        const life = clamp((k - m.hue * 0.55) / 0.45, 0, 1);
        if (life <= 0) continue;
        const dx = (m.x - 0.5) * 2, dy = (m.y - 0.5) * 2;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 1) continue;
        const x = cx + dx * r * 0.92;
        const y = cy + dy * r * 0.92;
        const size = m.r * (0.6 + life);
        ctx.fillStyle = life > 0.7
          ? 'rgba(150,240,160,' + (0.5 * life) + ')'
          : 'rgba(110,200,255,' + (0.45 * life) + ')';
        ctx.beginPath();
        ctx.arc(x, y, size, 0, 6.2832);
        ctx.fill();
      }
    }

    // --- сцена 4: разум ---
    function drawCiv(cx, cy, r, p, wreck) {
      const k = ease(p);
      if (wreck) {
        ctx.strokeStyle = 'rgba(255,190,120,' + (0.8 * k) + ')';
        ctx.lineWidth = 2;
        const bx = cx - r * 0.3, by = cy + r * 0.2;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + r * 0.25, by - r * 0.35);
        ctx.lineTo(bx + r * 0.5, by - r * 0.05);
        ctx.stroke();
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = 'rgba(255,210,150,' + (0.5 * k) + ')';
          ctx.beginPath();
          ctx.arc(cx + (i - 2) * r * 0.18, cy + r * 0.55, 2.5, 0, 6.2832);
          ctx.fill();
        }
        return;
      }
      const baseY = cy + r * 0.55;
      for (let i = 0; i < 9; i++) {
        const h = r * (0.12 + ((i * 37) % 10) / 20) * k;
        const x = cx + (i - 4) * r * 0.17;
        ctx.fillStyle = 'rgba(210,225,255,' + (0.65 * k) + ')';
        ctx.fillRect(x - 3, baseY - h, 6, h);
        ctx.fillStyle = 'rgba(255,220,140,' + (0.75 * k) + ')';
        for (let j = 0; j < 3; j++) {
          if (((i + j) % 2) === 0) ctx.fillRect(x - 2, baseY - h + 4 + j * 6, 3, 3);
        }
      }
    }

    function sceneCaption(ms, bio) {
      if (ms < 2000) return { t: 'Мёртвый мир', s: 'ни одной живой клетки' };
      if (ms < 3600) return { t: bio.originName, s: bio.wreck ? 'крушение и выжившие' : 'зарождение жизни' };
      if (ms < 6200) return { t: 'Первые организмы', s: 'клетки, колонии, многоклеточные' };
      if (ms < 8200) return { t: bio.wreck ? 'Забытая цивилизация' : 'Разум', s: bio.wreck ? 'пришельцы стали местными' : 'огонь, города, речь' };
      return { t: bio.originName + ' · уровень 7.0', s: bio.wreck ? 'выжившие забыли родной мир' : 'вид стал разумным' };
    }

    function frame(now) {
      if (!t0) t0 = now;
      const ms = frozen ? freezeAt : now - t0;

      // фон
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#04060c');
      bg.addColorStop(1, '#010204');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      drawStars(0.5);

      const cx = W * 0.5, cy = H * 0.46;
      const r = planetRadius();

      // планета появляется с 0 по 900 мс
      const appear = clamp(ms / 900, 0, 1);
      drawPlanet(cx, cy, r * (0.6 + 0.4 * ease(appear)), 0.4 + 0.6 * appear);

      if (ms >= 2000 && ms < 3600) {
        drawOrigin(bio.origin, cx, cy, r, (ms - 2000) / 1600);
      }
      if (ms >= 3600 && ms < 6200) {
        drawLife(cx, cy, r, (ms - 3600) / 2600);
      }
      if (ms >= 6200 && ms < 8200) {
        drawCiv(cx, cy, r, (ms - 6200) / 2000, bio.wreck);
      }

      // подпись сцены
      const cap = sceneCaption(ms, bio);
      const fade = ms > DUR - 900 ? clamp((DUR - ms) / 900, 0, 1) : 1;
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(235,244,255,0.95)';
      ctx.font = '600 22px "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cap.t, cx, H * 0.80);
      ctx.fillStyle = 'rgba(160,185,215,0.9)';
      ctx.font = '15px "Segoe UI", Roboto, sans-serif';
      ctx.fillText(cap.s, cx, H * 0.80 + 26);

      // финальная строка с историей
      if (ms > 8200) {
        const k = clamp((ms - 8200) / 800, 0, 1);
        ctx.globalAlpha = k * fade;
        ctx.fillStyle = 'rgba(150,190,240,0.85)';
        ctx.font = '13px "Segoe UI", Roboto, sans-serif';
        const line = 'вымираний: ' + (bio.extinctions || 0) + ' · возраст биосферы: ' + (bio.age || 0) + ' дн.';
        ctx.fillText(line, cx, H * 0.80 + 52);
      }
      ctx.globalAlpha = 1;

      // подсказка «пропустить»
      ctx.fillStyle = 'rgba(140,160,190,0.5)';
      ctx.font = '12px "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('нажмите, чтобы пропустить', W - 20, H - 18);

      if (frozen) {                             // статичный кадр для проверки/скриншота
        if (frozenFrames++ < 90) raf = requestAnimationFrame(frame);
        else finished = true;
        return;
      }
      if (ms >= DUR) { finish(); return; }
      raf = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener('resize', resize);
    if (frozen) {
      t0 = 0;
      frame(0);
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  const API = { play };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.ORIGIN_ANIM = API;
})(typeof self !== 'undefined' ? self : this);
