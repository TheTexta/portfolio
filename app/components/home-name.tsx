"use client";

import {
  motion,
  type MotionValue,
  useScroll,
  useTransform,
} from "framer-motion";
import { useEffect, useRef } from "react";

import { useTheme } from "@/app/components/theme/theme-provider";
import { useReducedMotion } from "@/app/hooks/use-reduced-motion";

// Red Hat Display Bold, in the font's 1000-unit em, with the baseline at y=0.
// Curves follow a centreline. Junctions have their own stroke order, driven
// by the same scroll progress as the rest of the name.
type InkProps = { fill: MotionValue<number> };

function XInk({ fill }: InkProps) {
  // Keep the first diagonal moving while the second travels through the
  // already painted intersection (39–60% of its length).
  const downstroke = useTransform(
    fill,
    [0, 0.34, 0.62, 0.74],
    [0, 0.55, 0.79, 1],
  );
  const crossStroke = useTransform(
    fill,
    [0.34, 0.62, 0.74, 1],
    [0, 0.39, 0.6, 1],
  );
  return (
    <g strokeWidth={112}>
      <motion.path d="M49 550L492 -35" style={{ pathLength: downstroke }} />
      <motion.path d="M482 550L38 -35" style={{ pathLength: crossStroke }} />
    </g>
  );
}

function TInk({ fill }: InkProps) {
  // Turn up from the foot, slowing through the junction while the two
  // lower corners of the bar fan out into its square terminals.
  const stem = useTransform(fill, [0, 0.55, 0.8, 1], [0, 0.68, 0.81, 1]);
  const bar = useTransform(
    fill,
    [0.55, 0.7, 0.89],
    [
      "M125 416L125 416H242L242 416Z",
      "M61 416L125 476H242L325 416Z",
      "M17 416L17 515H391L391 416Z",
    ],
  );
  return (
    <>
      <motion.path
        d="M406 57Q357 41 303 41Q183 41 183 150V674"
        strokeWidth={126}
        style={{ pathLength: stem }}
      />
      <motion.path d={bar} stroke="none" fill="currentColor" />
    </>
  );
}

function YInk({ fill }: InkProps) {
  // Start together at the stem, pivot at the crotch, then travel normal
  // to each arm. A shared vertex prevents a seam where the tips separate.
  const fork = useTransform(
    fill,
    [0, 0.42, 0.62, 0.86, 1],
    [
      "M-6 -4H692V0L346 0L-6 0Z",
      "M-6 -4H692V382L346 382L-6 382Z",
      "M-6 -4H692V400L346 630L-6 400Z",
      "M-6 -4H692V560L346 790L-6 560Z",
      "M-6 -4H692V703L346 795L-6 703Z",
    ],
  );
  return <motion.path d={fork} stroke="none" fill="currentColor" />;
}

// Dashes restart at each contour. For letters with holes, normalise the outer
// contour to one dash using the ratio of total length to outer length.
const e = {
  outlineLength: 1.288,
  outline:
    "M306 -9Q366 -9 415 8Q464 25 510 61L434 133Q412 112 379 101Q347 90 311 90Q272 90 238 106Q204 123 182 152Q160 181 152 219H546V250Q546 328 513 390Q480 451 423 487Q367 523 294 523Q221 523 162 488Q103 452 68 392Q33 332 33 257Q33 182 69 122Q106 61 168 26Q229 -9 306 -9ZM151 304Q159 341 179 368Q198 395 228 410Q257 425 292 425Q326 425 355 410Q383 394 403 367Q423 340 430 304Z",
  trail:
    "M476 102Q406 40 310 40C183 40 92 132 92 257C92 381 180 474 294 474C407 474 488 381 488 289Q488 261 458 261H172",
  width: 168,
};

const letters = [
  {
    x: 0,
    outlineLength: 1.641,
    outline:
      "M68 0H325Q404 0 471 26Q538 53 588 100Q638 147 666 211Q694 274 694 349Q694 424 666 488Q638 552 588 600Q538 647 471 674Q404 700 325 700H68ZM191 110V590H325Q376 590 420 571Q464 553 497 521Q530 488 548 444Q567 400 567 349Q567 298 548 255Q530 212 497 179Q464 146 420 128Q376 110 325 110Z",
    trail:
      "M129 350V590Q129 645 184 645H325C498 645 631 518 631 349C631 176 498 55 325 55H184Q129 55 129 110V350",
    width: 208,
  },
  { x: 732, ...e },
  {
    x: 1274,
    outline:
      "M0 0H132L265 178L397 0H534L332 264L522 515H390L267 349L144 515H7L199 263Z",
    Ink: XInk,
  },
  {
    x: 1799,
    outline:
      "M288 -9Q310 -9 339 -5Q368 -1 388 6V103Q369 97 352 94Q336 91 315 91Q275 91 258 107Q242 123 242 161V416H391V515H242V673L125 646V515H17V416H125V136Q125 65 167 28Q208 -9 288 -9Z",
    Ink: TInk,
  },
  { x: 2197, ...e },
  {
    x: 2776,
    outline:
      "M57 0H174V340Q194 381 227 403Q261 425 303 425Q320 425 336 422Q353 419 367 412V516Q348 526 313 526Q269 526 234 507Q198 488 174 453V515H57Z",
    trail: "M115 0V388Q115 453 179 466Q231 475 307 475Q343 475 381 465",
    width: 216,
  },
  {
    x: 3369,
    outline: "M281 0H404V272L689 700H552L346 382L140 700H-3L281 273Z",
    Ink: YInk,
  },
  {
    x: 3922,
    outlineLength: 1.596,
    outline:
      "M304 -10Q381 -10 442 25Q504 61 540 121Q576 182 576 257Q576 332 540 393Q504 453 442 489Q381 524 304 524Q228 524 167 489Q105 453 69 393Q33 332 33 257Q33 182 69 121Q105 61 167 25Q228 -10 304 -10ZM304 92Q261 92 225 114Q189 136 169 174Q148 211 148 257Q148 304 169 341Q189 378 225 400Q261 422 304 422Q348 422 384 400Q419 378 440 341Q461 304 461 257Q461 211 440 174Q419 136 384 114Q348 92 304 92Z",
    trail:
      "M304 473C182 473 90 379 90 257C90 135 182 41 304 41C426 41 518 135 518 257C518 379 426 473 304 473",
    width: 140,
  },
  {
    x: 4531,
    outline:
      "M256 -10Q346 -10 406 47V0H523V515H406V152Q387 123 357 107Q327 91 289 91Q235 91 203 124Q170 157 170 212V515H54V193Q54 133 79 87Q105 41 151 16Q197 -10 256 -10Z",
    trail:
      "M112 515V203C112 102 177 41 273 41Q354 41 407 52Q465 64 465 122V515",
    width: 214,
  },
  {
    x: 5110,
    outline:
      "M57 0H174V364Q194 392 223 408Q253 423 291 423Q345 423 377 391Q409 359 409 303V0H526V321Q526 382 500 428Q474 473 429 499Q383 525 324 525Q233 525 174 467V515H57Z",
    trail:
      "M116 0V393Q116 451 174 463Q227 474 307 474C403 474 468 413 468 312V0",
    width: 214,
  },
  {
    x: 5689,
    outlineLength: 1.349,
    outline:
      "M313 -214Q432 -214 495 -160Q558 -105 558 -4V515H442V476Q411 499 373 511Q336 523 296 523Q222 523 163 488Q103 453 68 394Q33 334 33 260Q33 187 68 127Q102 67 162 32Q221 -3 292 -3Q375 -3 441 47V-3Q441 -59 408 -88Q375 -117 310 -117Q270 -117 230 -106Q189 -96 145 -74L103 -165Q147 -189 201 -201Q255 -214 313 -214ZM309 97Q264 97 228 118Q191 140 170 177Q148 214 148 260Q148 306 170 343Q191 379 227 401Q264 422 310 422Q349 422 383 408Q418 393 441 368V151Q418 125 384 111Q350 97 309 97Z",
    // Ease out of the bowl so the wide stroke doesn't nick the descender.
    trail:
      "M441 94C370 94 364 47 301 47C183 47 91 138 91 260C91 383 183 473 301 473Q377 473 435 462Q500 450 500 389V-3Q500 -166 310 -166Q216 -166 120 -115",
    width: 220,
  },
];

// Supersample only the static stroke. The SVG remains the source of the
// contours, the entrance animation, and the live scroll-driven ink.
function paintOutline(canvas: HTMLCanvasElement, svg: SVGSVGElement) {
  const box = canvas.getBoundingClientRect();
  const output = canvas.getContext("2d");
  const buffer = document.createElement("canvas");
  const pen = buffer.getContext("2d");
  if (!output || !pen || !box.width || !box.height) return;

  const ratio = window.devicePixelRatio;
  const width = Math.round(box.width * ratio);
  const height = Math.round(box.height * ratio);
  // A 2:1 reduction averages all four samples even with bilinear filtering.
  // Larger jumps skip samples in WebKit and bring the jagged edges back.
  buffer.width = width * 2;
  buffer.height = height * 2;
  pen.scale(buffer.width / box.width, buffer.height / box.height);
  pen.strokeStyle = getComputedStyle(svg).color;

  for (const path of svg.querySelectorAll<SVGPathElement>(".name-outline")) {
    const matrix = path.getScreenCTM();
    if (!matrix) return;
    pen.save();
    pen.translate(matrix.e - box.x, matrix.f - box.y);
    pen.scale(matrix.a, matrix.d);
    pen.lineWidth = parseFloat(getComputedStyle(path).strokeWidth);
    pen.stroke(new Path2D(path.getAttribute("d")!));
    pen.restore();
  }

  canvas.width = width;
  canvas.height = height;
  output.drawImage(buffer, 0, 0, width, height);
  canvas.setAttribute("data-painted", "");
}

export default function HomeName() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const { darkMode } = useTheme();
  const reducedMotion = useReducedMotion();
  const { scrollY } = useScroll();
  // Finish while the whole wordmark is still below the sticky header.
  const fill = useTransform(scrollY, [0, 224], [0, 1]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const svg = svgRef.current!;
    let resolution: MediaQueryList | undefined;
    function repaint() {
      paintOutline(canvas, svg);
      // Moving between displays can change pixel density without a resize.
      if (resolution?.matches) return;
      resolution = window.matchMedia(
        `(resolution: ${window.devicePixelRatio}dppx)`,
      );
      resolution.addEventListener("change", repaint, { once: true });
    }
    const observer = new ResizeObserver(repaint);
    let disposed = false;
    const entrance = svg.getAnimations({ subtree: true });
    Promise.allSettled(entrance.map((animation) => animation.finished)).then(
      () => {
        if (disposed) return;
        observer.observe(canvas);
        observer.observe(svg);
      },
    );
    return () => {
      disposed = true;
      observer.disconnect();
      resolution?.removeEventListener("change", repaint);
    };
  }, [darkMode]);

  return (
    <h1 className="framed-title relative [translate:var(--frame-shift,none)] px-1 pb-3 sm:pb-5">
      <span className="relative">
        <span className="text-transparent">Dexter Young</span>
        <svg
          ref={svgRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full overflow-visible"
          viewBox="0 0 6303 700"
          shapeRendering="geometricPrecision"
          fill="none"
          stroke="currentColor"
        >
          {letters.map(({ x, outline, outlineLength = 1, ...ink }, index) => (
            <g key={x} transform={`translate(${x} 700) scale(1 -1)`}>
              <clipPath id={`name-clip-${x}`}>
                <use href={`#name-outline-${x}`} />
              </clipPath>
              {!reducedMotion && (
                <g clipPath={`url(#name-clip-${x})`} strokeLinecap="butt">
                  {ink.Ink ? (
                    <ink.Ink fill={fill} />
                  ) : (
                    <motion.path
                      d={ink.trail}
                      strokeWidth={ink.width}
                      style={{ pathLength: fill }}
                    />
                  )}
                </g>
              )}
              <path
                id={`name-outline-${x}`}
                className="name-outline"
                d={outline}
                pathLength={outlineLength}
                style={{ animationDelay: `${index * 16}ms` }}
              />
            </g>
          ))}
        </svg>
      </span>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full"
      />
    </h1>
  );
}
