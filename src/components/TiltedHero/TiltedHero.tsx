import * as React from "react";
import { useNavigate } from "react-router-dom";
import "./TiltedHero.css";

/* صف منحنٍ من الصور يدور داخل أسطوانة: الوسط مواجه مسطح، والأطراف تنحني
 * وتتلاشى. الصندوق في CSS لا ينحني، فكل بطاقة تُقص إلى شرائح رأسية، كل
 * شريحة سطح مستوٍ من الأسطوانة. البطاقة نفسها (preserve-3d) هي ما يتحرك.
 * الجذر يعرض الهندسة كمتغيرات CSS ليحيط النص بالبطاقة الوسطى بالضبط:
 *   --tgh-axis  مركز الصف رأسياً (% من ارتفاع الواجهة)
 *   --tgh-tile  ارتفاع البطاقة
 */

const SLICES = 16;
const CAMERA = 1.6;

function arc(bend: number) {
  return (CAMERA - 1 + Math.cos(bend)) / (2 * CAMERA * Math.sin(bend));
}

// سقف عرض البطاقة كنسبة من عرض الواجهة. على الشاشة الضيّقة ترتفع البطاقة
// إلى عرض الشاشة تقريباً، وإلا بقيت الصورة العريضة (4:1) أصغر من أن تُقرأ.
const WIDE_MAX = 48;
const NARROW_MAX = 80;
const NARROW_AT = 700;

function measure(
  width: number,
  height: number,
  tile: number,
  aspect: number,
  gap: number,
  bend: number,
  maxWidth: number,
) {
  const h = Math.min((tile / 100) * height, ((maxWidth / 100) * width) / aspect);
  const radius = width * arc(bend);
  if (!(h > 0) || !(radius > 0))
    return { columns: 2, sweep: 0, unit: 0, limit: 0 };
  const deg = (rad: number) => (rad * 180) / Math.PI;
  const unit = deg(h / radius);
  const pitch = (aspect + gap / 100) * unit;
  const limit = deg(bend) + (aspect * unit) / 2;
  const columns = Math.min(60, Math.max(2, Math.ceil((2 * limit) / pitch)));
  const round = (n: number) => +n.toFixed(4);
  const sweep = round((columns * pitch) / 2);
  return {
    columns,
    sweep,
    unit: round(unit),
    limit: round(Math.min(sweep, limit)),
  };
}

export type TiltedHeroImage = {
  src: string;
  alt?: string;
  /** مسار داخلي (/products) أو رابط خارجي — يجعل الصورة قابلة للنقر. */
  link?: string;
};

export type TiltedHeroProps = {
  images: TiltedHeroImage[];
  /** ثوانٍ لتقدّم الصف بطاقةً واحدة. */
  speed?: number;
  /** ارتفاع البطاقة كنسبة من ارتفاع الواجهة. */
  tileHeight?: number;
  aspectRatio?: number;
  /** المسافة بين البطاقات كنسبة من ارتفاع البطاقة. */
  gap?: number;
  /** مركز الصف رأسياً كنسبة من ارتفاع الواجهة. */
  axis?: number;
  /** زاوية انحناء الصف عند حافة الإطار بالدرجات (5–85). */
  curve?: number;
  /** عرض التلاشي عند كل طرف كنسبة من عرض الواجهة. */
  fade?: number;
  children?: React.ReactNode;
  className?: string;
};

export function TiltedHero({
  images,
  speed = 4,
  tileHeight = 26,
  aspectRatio = 16 / 9,
  gap = 6,
  axis = 56,
  curve = 80,
  fade = 12,
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & TiltedHeroProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const orbit = `tgh-o-${id}`;
  const tile = `tgh-t-${id}`;
  const [layout, setLayout] = React.useState<ReturnType<typeof measure> | null>(
    null,
  );
  const [shown, setShown] = React.useState<Record<number, number>>({});
  const [narrow, setNarrow] = React.useState(false);
  const maxWidth = narrow ? NARROW_MAX : WIDE_MAX;
  // البطاقة على الجوال تملأ الشاشة تقريباً، فانحناء عريض يمطّ طرفيها: نفرده.
  const turnDeg = narrow ? Math.min(curve, 42) : curve;
  const bend = (Math.min(85, Math.max(5, turnDeg)) * Math.PI) / 180;

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const wide = width < NARROW_AT ? NARROW_MAX : WIDE_MAX;
      setNarrow(width < NARROW_AT);
      const next = measure(
        width,
        height,
        tileHeight,
        aspectRatio,
        gap,
        bend,
        wide,
      );
      setLayout((prev) =>
        prev?.columns === next.columns &&
        prev.sweep === next.sweep &&
        prev.unit === next.unit
          ? prev
          : next,
      );
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [tileHeight, aspectRatio, gap, bend]);

  React.useEffect(() => {
    for (const { src } of images) new Image().src = src;
  }, [images]);

  const { columns, sweep, unit, limit } =
    layout ?? measure(1200, 560, tileHeight, aspectRatio, gap, bend, maxWidth);

  const tileSize = `min(${tileHeight}cqh, ${+(maxWidth / aspectRatio).toFixed(
    4,
  )}cqw)`;
  const u = (n: number) => `calc(${+n.toFixed(4)} * ${tileSize})`;

  const r = 100 * arc(bend);
  const radius = `${+r.toFixed(3)}cqw`;
  const turn = (deg: number) =>
    `translateZ(${radius}) rotateY(${+deg.toFixed(4)}deg) translateZ(-${radius})`;

  const hide = +(((sweep - limit) / (2 * sweep || 1)) * 100).toFixed(4);
  const css =
    `@keyframes ${orbit}{` +
    `from{transform:${turn(-sweep)}}to{transform:${turn(sweep)}}` +
    `0%,${hide}%,${100 - hide}%,100%{visibility:hidden}` +
    `${hide + 0.001}%,${100 - hide - 0.001}%{visibility:visible}}` +
    `@media(prefers-reduced-motion:reduce){.${tile}{animation-play-state:paused}}`;

  const share = aspectRatio / SLICES;
  const duration = columns * speed;
  const mask = `linear-gradient(90deg,transparent,#000 ${fade}%,#000 ${
    100 - fade
  }%,transparent)`;

  return (
    <div
      ref={ref}
      className={["tgh", className].filter(Boolean).join(" ")}
      {...props}
      style={
        {
          "--tgh-axis": `${axis}%`,
          "--tgh-tile": tileSize,
          ...props.style,
        } as React.CSSProperties
      }
    >
      <style>{css}</style>

      <div
        className="tgh-band"
        style={{
          opacity: layout ? 1 : 0,
          perspective: `${+(r * CAMERA).toFixed(3)}cqw`,
          perspectiveOrigin: `50% ${axis}%`,
          maskImage: mask,
          WebkitMaskImage: mask,
        }}
      >
        {Array.from({ length: columns }, (_, t) => {
          const first = columns - 1 - t;
          const img = images[(shown[t] ?? first) % Math.max(images.length, 1)];
          const link = img?.link;
          const external = !!link && /^https?:\/\//i.test(link);
          const Tag = (link ? "a" : "div") as "a";
          return (
            <Tag
              key={t}
              className={`${tile} tgh-tile`}
              href={link}
              target={external ? "_blank" : undefined}
              rel={external ? "noopener noreferrer" : undefined}
              aria-label={link ? img?.alt || "عرض" : undefined}
              onClick={
                link && !external
                  ? (e) => {
                      // رابط داخلي: نبقى داخل التطبيق دون إعادة تحميل.
                      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                      e.preventDefault();
                      navigate(link);
                    }
                  : undefined
              }
              style={{
                left: `calc(50% - ${u(aspectRatio / 2)})`,
                top: `calc(${axis}% - ${u(0.5)})`,
                width: u(aspectRatio),
                height: u(1),
                animation: `${orbit} ${duration}s linear ${-t * speed}s infinite`,
              }}
              onAnimationIteration={(e) => {
                const lap = Math.round(e.elapsedTime / duration);
                setShown((prev) => {
                  const next = lap * columns + first;
                  return prev[t] === next ? prev : { ...prev, [t]: next };
                });
              }}
            >
              {Array.from({ length: SLICES }, (_, k) => (
                <div
                  key={k}
                  className={[
                    "tgh-slice",
                    k === 0 ? "is-first" : "",
                    k === SLICES - 1 ? "is-last" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{
                    left: u((aspectRatio - share) / 2),
                    width:
                      k === SLICES - 1 ? u(share) : `calc(${u(share)} + 1px)`,
                    height: u(1),
                    transform: turn(
                      (aspectRatio / 2 - (k + 0.5) * share) * unit,
                    ),
                  }}
                >
                  {img ? (
                    <img
                      src={img.src}
                      alt={k === 0 ? (img.alt ?? "") : ""}
                      draggable={false}
                      style={{
                        left: u(-k * share),
                        width: u(aspectRatio),
                        height: u(1),
                      }}
                    />
                  ) : null}
                </div>
              ))}
            </Tag>
          );
        })}
      </div>

      {children}
    </div>
  );
}

export default TiltedHero;
