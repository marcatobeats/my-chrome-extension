/**
 * DropSync celebration — confetti + achievement toast.
 */
(function () {
  'use strict';

  var toastTimer = null;
  var confettiRunning = false;

  function fireConfetti(durationMs) {
    if (confettiRunning) return;
    confettiRunning = true;

    var canvas = document.createElement('canvas');
    canvas.id = 'overlay-celebrate-confetti';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText =
      'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483647';
    document.body.appendChild(canvas);

    var ctx = canvas.getContext('2d');
    var w = 0;
    var h = 0;
    var particles = [];
    var colors = ['#0e7cf2', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#06b6d4'];
    var totalMs = durationMs || 3200;
    var start = performance.now();

    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w;
      canvas.height = h;
    }

    function spawn(count) {
      for (var i = 0; i < count; i += 1) {
        particles.push({
          x: Math.random() * w,
          y: -12 - Math.random() * h * 0.35,
          w: 6 + Math.random() * 7,
          h: 4 + Math.random() * 6,
          color: colors[(Math.random() * colors.length) | 0],
          rot: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 0.28,
          vx: (Math.random() - 0.5) * 2.4,
          vy: 2.2 + Math.random() * 3.6,
          drag: 0.992 + Math.random() * 0.006,
        });
      }
    }

    resize();
    spawn(90);
    window.addEventListener('resize', resize);

    function frame(now) {
      var elapsed = now - start;
      ctx.clearRect(0, 0, w, h);

      for (var i = 0; i < particles.length; i += 1) {
        var p = particles[i];
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + 0.08;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.spin;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }

      if (elapsed < totalMs * 0.35 && particles.length < 160 && (elapsed | 0) % 120 < 16) {
        spawn(8);
      }

      if (elapsed < totalMs) {
        requestAnimationFrame(frame);
      } else {
        window.removeEventListener('resize', resize);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        confettiRunning = false;
      }
    }

    requestAnimationFrame(frame);
  }

  function ensureAchievementToast() {
    var el = document.getElementById('overlay-achievement-toast');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'overlay-achievement-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');

    var badge = document.createElement('div');
    badge.className = 'overlay-achievement-badge';

    var row = document.createElement('div');
    row.className = 'overlay-achievement-row';

    var icon = document.createElement('span');
    icon.className = 'overlay-achievement-icon';
    icon.setAttribute('aria-hidden', 'true');

    var body = document.createElement('div');
    body.className = 'overlay-achievement-body';

    var title = document.createElement('div');
    title.className = 'overlay-achievement-title';

    var sub = document.createElement('div');
    sub.className = 'overlay-achievement-sub';

    body.appendChild(title);
    body.appendChild(sub);
    row.appendChild(icon);
    row.appendChild(body);
    el.appendChild(badge);
    el.appendChild(row);
    document.body.appendChild(el);

    el._badge = badge;
    el._icon = icon;
    el._title = title;
    el._sub = sub;
    return el;
  }

  function showAchievement(opts) {
    opts = opts || {};
    var el = ensureAchievementToast();
    if (el._badge) el._badge.textContent = opts.badge || 'Achievement unlocked';
    if (el._icon) el._icon.textContent = opts.icon || '\uD83C\uDFC6';
    if (el._title) el._title.textContent = opts.title || 'Nice work';
    if (el._sub) el._sub.textContent = opts.subtitle || '';

    el.classList.remove('is-visible');
    void el.offsetWidth;
    el.classList.add('is-visible');

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.classList.remove('is-visible');
    }, opts.duration || 4200);
  }

  function achievement(opts) {
    fireConfetti(opts && opts.confettiMs);
    showAchievement(opts);
  }

  window.OverlayCelebrate = {
    confetti: fireConfetti,
    achievement: achievement,
    achievementToast: showAchievement,
  };
})();
