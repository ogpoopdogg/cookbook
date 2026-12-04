// The little extras: confetti, the avatar waving, and sounds. Only Melissa's Recipes turns the
// animations on (config.fun); the beeps for the timer are used by both versions.

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function confetti(opts) {
    if (reduced()) return;
    const o = Object.assign({ count: 160, duration: 3200 }, opts || {});
    const c = document.createElement("canvas");
    c.className = "confetti";
    document.body.appendChild(c);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = c.width = innerWidth * dpr, H = c.height = innerHeight * dpr;
    const ctx = c.getContext("2d");
    const colors = ["#c8102e", "#1f8a4c", "#ffcc33", "#ff7aa2", "#3b82f6", "#ffffff", "#ff9f1c"];
    const shapes = ["rect", "rect", "circle", "heart"];
    const bits = Array.from({ length: o.count }, () => ({
        x: W / 2 + (Math.random() - .5) * W * .3,
        y: H * .55,
        vx: (Math.random() - .5) * 26 * dpr,
        vy: (-14 - Math.random() * 18) * dpr,
        r: (5 + Math.random() * 7) * dpr,
        a: Math.random() * Math.PI,
        va: (Math.random() - .5) * .3,
        color: colors[Math.floor(Math.random() * colors.length)],
        shape: shapes[Math.floor(Math.random() * shapes.length)]
    }));
    const start = performance.now();
    function heart(x, y, s) {
        ctx.beginPath();
        ctx.moveTo(x, y + s * .3);
        ctx.bezierCurveTo(x, y, x - s * .5, y, x - s * .5, y + s * .3);
        ctx.bezierCurveTo(x - s * .5, y + s * .6, x, y + s * .8, x, y + s);
        ctx.bezierCurveTo(x, y + s * .8, x + s * .5, y + s * .6, x + s * .5, y + s * .3);
        ctx.bezierCurveTo(x + s * .5, y, x, y, x, y + s * .3);
        ctx.fill();
    }
    (function frame(now) {
        const t = now - start;
        ctx.clearRect(0, 0, W, H);
        ctx.globalAlpha = t > o.duration - 600 ? Math.max(0, (o.duration - t) / 600) : 1;
        bits.forEach(b => {
            b.vy += .55 * dpr; b.vx *= .985; b.vy *= .985;
            b.x += b.vx; b.y += b.vy; b.a += b.va;
            ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); ctx.fillStyle = b.color;
            if (b.shape === "circle") { ctx.beginPath(); ctx.arc(0, 0, b.r * .6, 0, 7); ctx.fill(); }
            else if (b.shape === "heart") heart(0, -b.r / 2, b.r * 1.4);
            else ctx.fillRect(-b.r / 2, -b.r / 4, b.r, b.r / 2);
            ctx.restore();
        });
        if (t < o.duration) requestAnimationFrame(frame); else c.remove();
    })(start);
}

// Replays a CSS animation class on an element.
export function play(el, cls) {
    if (!el || reduced()) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
}

export function greeting(name, date) {
    const h = (date || new Date()).getHours();
    const part = h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    return part + ", " + name + "!";
}

// What the avatar says when tapped.
export const QUIPS = [
    "Hi Mel! 👋", "What are we cooking? 🍲", "You're the best cook! ⭐", "Smells amazing! 😋",
    "Love you, Mom! ❤️", "Don't forget to taste it! 🥄", "Ho ho ho! 🦌", "Chef Melissa in the house! 👩‍🍳"
];

export const CHEERS = ["You did it, Mel! 🎉", "Chef's kiss! 😘", "Looks delicious! 🤩", "Another masterpiece! 🏆"];

// ---------- sounds (Web Audio, nothing to download) ----------
let audio = null;
function ctx() {
    if (!audio) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audio = new AC();
    }
    if (audio.state === "suspended") audio.resume();
    return audio;
}
// Call from a tap so phones allow sound later (timer alarm).
export function unlockAudio() { ctx(); }

export function beep(freq, ms, when) {
    const a = ctx();
    if (!a) return;
    const t = a.currentTime + (when || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = "sine"; o.frequency.value = freq || 880;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (ms || 200) / 1000);
    o.connect(g).connect(a.destination);
    o.start(t); o.stop(t + (ms || 200) / 1000 + 0.05);
}

export function chime() {
    beep(660, 160, 0); beep(880, 160, .16); beep(1320, 300, .32);
}
