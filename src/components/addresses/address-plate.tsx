import { type PointerEvent, type ReactNode, useId, useRef } from "react";
import { animationsEnabled } from "@/lib/motion";
import "./address-plate.css";

const MAX_TILT = 9;
const STIFFNESS = 190;
const DAMPING = 2 * Math.sqrt(STIFFNESS);
const REST = { x: 0, y: 0 };
const DEPTH = [1, 2, 3, 4, 5, 6];

const OUTLINE =
  "M12 0H292a12 12 0 0 1 12 12V60a12 12 0 0 1-12 12H12a12 12 0 0 1-12-12V12a12 12 0 0 1 12-12Z";
const HOLES =
  "M22 36a5 5 0 1 0-10 0a5 5 0 1 0 10 0ZM292 36a5 5 0 1 0-10 0a5 5 0 1 0 10 0Z";

// Follows the pointer on a critically damped spring. Position and velocity carry over
// when the target moves, so a quick change of direction bends the motion.
function useTilt() {
  const plate = useRef<HTMLDivElement>(null);
  const glow = useRef<SVGRadialGradientElement>(null);
  const spring = useRef({ at: REST, velocity: REST, target: REST, frame: 0 });

  function draw() {
    const { at } = spring.current;
    const el = plate.current;
    if (!el) return;
    el.style.transform = `rotateX(${(-at.y * MAX_TILT).toFixed(2)}deg) rotateY(${(at.x * MAX_TILT).toFixed(2)}deg)`;
    glow.current?.setAttribute("cx", `${50 + at.x * 42}%`);
    glow.current?.setAttribute("cy", `${30 + at.y * 50}%`);
  }

  function run() {
    const s = spring.current;
    if (s.frame) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      const ease = (axis: "x" | "y") => {
        const pull = STIFFNESS * (s.target[axis] - s.at[axis]);
        const velocity =
          s.velocity[axis] + (pull - DAMPING * s.velocity[axis]) * dt;
        return { velocity, at: s.at[axis] + velocity * dt };
      };
      const x = ease("x");
      const y = ease("y");
      s.at = { x: x.at, y: y.at };
      s.velocity = { x: x.velocity, y: y.velocity };
      const still =
        Math.hypot(s.target.x - s.at.x, s.target.y - s.at.y) < 0.002 &&
        Math.hypot(s.velocity.x, s.velocity.y) < 0.002;
      if (still) s.at = s.target;
      draw();
      s.frame = still || !plate.current ? 0 : requestAnimationFrame(step);
    };
    s.frame = requestAnimationFrame(step);
  }

  return {
    plate,
    glow,
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      if (e.pointerType !== "mouse" || !animationsEnabled()) return;
      const box = e.currentTarget.getBoundingClientRect();
      spring.current.target = {
        x: ((e.clientX - box.left) / box.width) * 2 - 1,
        y: ((e.clientY - box.top) / box.height) * 2 - 1,
      };
      run();
    },
    onPointerLeave() {
      spring.current.target = REST;
      run();
    },
  };
}

export function AddressPlate({
  blank,
  children,
}: {
  blank: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const { plate, glow, ...pointer } = useTilt();

  return (
    <div className="address-plate-stage" {...pointer}>
      <div ref={plate} className="address-plate" data-blank={blank}>
        <span aria-hidden className="address-plate-shadow" />
        {DEPTH.map((z) => (
          <svg
            key={z}
            aria-hidden
            viewBox="0 0 304 72"
            style={{ transform: `translateZ(${-z}px)` }}
          >
            <path
              d={`${OUTLINE}${HOLES}`}
              fillRule="evenodd"
              fill={z === DEPTH.length ? "#55565e" : "#7f8089"}
            />
          </svg>
        ))}
        <svg aria-hidden viewBox="0 0 304 72">
          <defs>
            <linearGradient id={`${id}-metal`} x1="0" y1="0" x2="0.9" y2="1">
              <stop offset="0" stopColor="#f4f4f7" />
              <stop offset="0.55" stopColor="#b7b8c0" />
              <stop offset="1" stopColor="#dedfe5" />
            </linearGradient>
            <linearGradient id={`${id}-bevel`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="1" stopColor="#8d8e97" />
            </linearGradient>
            <pattern
              id={`${id}-brush`}
              width="3"
              height="72"
              patternUnits="userSpaceOnUse"
            >
              <path d="M0.5 0V72" stroke="#fff" strokeOpacity="0.14" />
            </pattern>
            <radialGradient ref={glow} id={`${id}-glow`} cx="50%" cy="30%">
              <stop offset="0" stopColor="#fff" stopOpacity="0.75" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
          </defs>
          {["metal", "brush", "glow"].map((paint) => (
            <path
              key={paint}
              d={`${OUTLINE}${HOLES}`}
              fillRule="evenodd"
              fill={`url(#${id}-${paint})`}
            />
          ))}
          <path
            d={OUTLINE}
            fill="none"
            stroke={`url(#${id}-bevel)`}
            strokeWidth="1.5"
          />
          <path
            d={HOLES}
            fill="none"
            stroke="#fff"
            strokeOpacity="0.7"
            transform="translate(0 0.75)"
          />
        </svg>
        <div className="address-plate-face">{children}</div>
      </div>
    </div>
  );
}
