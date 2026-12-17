/* =========================================================
   КОЛЕСО РУЛЕТКИ на <canvas>
   Сегменты подписаны «?», чтобы не было видно названий.
   По ободу — лампочки, как на вывеске старого кинотеатра:
   во время вращения они бегут по кругу.
   ========================================================= */

(function () {
  'use strict';

  const TAU = Math.PI * 2;

  // Фиолетовый, коралл, мята, сливочный — палитра сайта
  const SEGMENTS = [
    { fill: '#6B4CF5', text: '#FFFFFF' },
    { fill: '#FFD46B', text: '#1D1538' },
    { fill: '#FF5A7A', text: '#FFFFFF' },
    { fill: '#BFF1E1', text: '#1D1538' }
  ];
  const INK = '#1D1538';
  const BRASS = '#FFFFFF';
  const BULBS = 28;

  class Wheel {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.count = 0;
      this.rotation = 0;
      this.spinning = false;
      this.chase = 0;
      this.size = 0;
      this.onTick = null; // вызывается, когда под стрелкой меняется сегмент

      if ('ResizeObserver' in window) {
        new ResizeObserver(() => this.resize()).observe(canvas);
      } else {
        window.addEventListener('resize', () => this.resize());
      }
      this.resize();
    }

    // Чёткость на телефонах: canvas в разрешении экрана
    resize() {
      const width = this.canvas.clientWidth;
      if (!width) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.size = width;
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(width * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.draw();
    }

    setCount(n) {
      this.count = n;
      this.draw();
    }

    segmentAtPointer() {
      if (!this.count) return -1;
      const seg = TAU / this.count;
      const angle = ((-this.rotation % TAU) + TAU) % TAU;
      return Math.floor(angle / seg) % this.count;
    }

    // Соседние сегменты не совпадают по цвету
    styleFor(k) {
      const n = this.count;
      if (n > 1 && k === n - 1 && k % SEGMENTS.length === 0) return SEGMENTS[2];
      return SEGMENTS[k % SEGMENTS.length];
    }

    draw() {
      const { ctx, size } = this;
      if (!size) return;

      const c = size / 2;
      const rim = Math.max(16, size * 0.07);
      const r = c - rim;

      ctx.clearRect(0, 0, size, size);

      // Обод из тёмного дерева с латунными кантами
      ctx.beginPath();
      ctx.arc(c, c, c - 1, 0, TAU);
      const wood = ctx.createRadialGradient(c, c, r, c, c, c);
      wood.addColorStop(0, '#FFFFFF');
      wood.addColorStop(1, '#E3DCF5');
      ctx.fillStyle = wood;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(107, 76, 245, 0.25)';
      ctx.beginPath();
      ctx.arc(c, c, c - 2, 0, TAU);
      ctx.stroke();

      this.drawBulbs(c, c - rim / 2, rim);

      if (!this.count) {
        ctx.beginPath();
        ctx.arc(c, c, r, 0, TAU);
        ctx.fillStyle = '#F4F1FB';
        ctx.fill();
        ctx.setLineDash([5, 9]);
        ctx.beginPath();
        ctx.arc(c, c, r * 0.76, 0, TAU);
        ctx.strokeStyle = 'rgba(107, 76, 245, 0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const seg = TAU / this.count;
        const startOf = (k) => this.rotation + k * seg - Math.PI / 2;

        for (let k = 0; k < this.count; k++) {
          ctx.beginPath();
          ctx.moveTo(c, c);
          ctx.arc(c, c, r, startOf(k), startOf(k) + seg);
          ctx.closePath();
          ctx.fillStyle = this.styleFor(k).fill;
          ctx.fill();
        }

        // Объём: лёгкое затемнение к краю
        const shade = ctx.createRadialGradient(c, c, r * 0.35, c, c, r);
        shade.addColorStop(0, 'rgba(0,0,0,0)');
        shade.addColorStop(1, 'rgba(29,21,56,0.16)');
        ctx.beginPath();
        ctx.arc(c, c, r, 0, TAU);
        ctx.fillStyle = shade;
        ctx.fill();

        if (this.count > 1) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
          ctx.lineWidth = Math.max(1.5, size * 0.005);
          for (let k = 0; k < this.count; k++) {
            const a = startOf(k);
            ctx.beginPath();
            ctx.moveTo(c, c);
            ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
            ctx.stroke();
          }
        }

        if (seg > 0.14) {
          const fontSize = Math.min(r * 0.2, seg * r * 0.48);
          ctx.font = '700 ' + fontSize + 'px "Unbounded", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (let k = 0; k < this.count; k++) {
            const mid = startOf(k) + seg / 2;
            ctx.save();
            // Знак стоит ровно, как бы ни повернулось колесо
            ctx.translate(c + Math.cos(mid) * r * 0.68, c + Math.sin(mid) * r * 0.68);
            ctx.fillStyle = this.styleFor(k).text;
            ctx.fillText('?', 0, 0);
            ctx.restore();
          }
        }
      }

      // Внутренний латунный кант
      ctx.beginPath();
      ctx.arc(c, c, r, 0, TAU);
      ctx.lineWidth = 3;
      ctx.strokeStyle = BRASS;
      ctx.stroke();

      // Ступица — как линза лупы
      const hub = r * 0.17;
      ctx.beginPath();
      ctx.arc(c, c, hub, 0, TAU);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.lineWidth = Math.max(3, size * 0.013);
      ctx.strokeStyle = BRASS;
      ctx.stroke();
      const lens = ctx.createRadialGradient(c - hub * 0.3, c - hub * 0.3, hub * 0.05, c, c, hub * 0.75);
      lens.addColorStop(0, 'rgba(255, 255, 255, 0.5)');
      lens.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.beginPath();
      ctx.arc(c, c, hub * 0.72, 0, TAU);
      ctx.fillStyle = lens;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(c, c, hub * 0.22, 0, TAU);
      ctx.fillStyle = BRASS;
      ctx.fill();
    }

    drawBulbs(c, radius, rim) {
      const { ctx } = this;
      const bulbR = rim * 0.19;
      for (let i = 0; i < BULBS; i++) {
        const a = (i / BULBS) * TAU - Math.PI / 2;
        const on = this.spinning ? (i + this.chase) % 3 === 0 : true;
        ctx.beginPath();
        ctx.arc(c + Math.cos(a) * radius, c + Math.sin(a) * radius, bulbR, 0, TAU);
        if (on) {
          ctx.shadowColor = 'rgba(255, 90, 122, 0.9)';
          ctx.shadowBlur = this.spinning ? rim * 0.9 : rim * 0.5;
          ctx.fillStyle = '#FF8DA3';
        } else {
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#D9D2EE';
        }
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
    }

    // Крутит колесо так, чтобы под стрелкой остановился сегмент index
    spin(index, duration) {
      return new Promise((resolve) => {
        const seg = TAU / this.count;
        const landing = 0.2 + Math.random() * 0.6;
        const target = -((index + landing) * seg);
        const start = this.rotation;
        const delta = (((target - start) % TAU) + TAU) % TAU;
        const turns = duration < 2000 ? 1 : 5 + Math.floor(Math.random() * 2);
        const end = start + turns * TAU + delta;
        const t0 = performance.now();
        let lastSegment = this.segmentAtPointer();

        this.spinning = true;

        const frame = (now) => {
          const t = Math.min(1, (now - t0) / duration);
          const eased = 1 - Math.pow(1 - t, 4); // плавное торможение
          this.rotation = start + (end - start) * eased;
          this.chase = Math.floor(now / 110);

          const current = this.segmentAtPointer();
          if (current !== lastSegment) {
            lastSegment = current;
            if (this.onTick) this.onTick();
          }

          this.draw();

          if (t < 1) {
            requestAnimationFrame(frame);
          } else {
            this.spinning = false;
            this.rotation = ((this.rotation % TAU) + TAU) % TAU;
            this.draw();
            resolve();
          }
        };

        requestAnimationFrame(frame);
      });
    }
  }

  window.KD = window.KD || {};
  window.KD.Wheel = Wheel;
})();
