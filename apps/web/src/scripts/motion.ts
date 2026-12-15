/**
 * Capa de motion (GSAP + ScrollTrigger + SplitText + Lenis). La carga `components/motion/Motion.astro`
 * solo en las vistas que la usan.
 *
 * Mejora progresiva: sin JS o con `prefers-reduced-motion` todo se ve tal cual. El script
 * en línea de Motion.astro añade `html.motion` antes de pintar y el CSS esconde los
 * `[data-reveal]`; aquí se fija su estado inicial y se revelan al entrar en pantalla.
 *
 * Marcadores:
 * - `data-reveal`: el efecto se deduce del elemento. Titulares (h1–h3): línea a línea.
 *   Con foto o vídeo: máscara que sube y la imagen se asienta. Resto: fundido con
 *   desplazamiento. Se puede forzar con `data-reveal="lines" | "mask" | "fade"`.
 *   Elementos hermanos que entran a la vez se escalonan.
 * - `data-parallax`: la foto (o el vídeo de portada) se desplaza más despacio que la página.
 *   Valor opcional: `hero` para la portada a pantalla completa.
 *
 * Lenis suaviza la rueda solo con puntero fino (escritorio); en táctil el scroll es nativo.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

const root = document.documentElement;

if (root.classList.contains('motion')) {
  gsap.registerPlugin(ScrollTrigger, SplitText);
  // Tiempos contenidos: lentos y discretos (ver tokens --ease-out / --duration-slower).
  gsap.defaults({ ease: 'expo.out', duration: 1.2 });

  try {
    initLenis();
    initReveals();
    initParallax();
    root.classList.add('motion-ready');
  } catch (error) {
    // Ante cualquier fallo, la página se queda quieta pero entera.
    ScrollTrigger.killAll();
    gsap.set('[data-reveal], [data-reveal] *, [data-parallax] *', { clearProps: 'visibility,opacity,transform,clipPath' });
    root.classList.remove('motion');
    console.error(error);
  }

  // Cambios de altura sin redimensionar la ventana (fuentes, imágenes diferidas, filtro
  // de colecciones): recalcula los puntos de disparo.
  let pending = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => ScrollTrigger.refresh());
  }).observe(document.body);
}

function initLenis() {
  if (!matchMedia('(pointer: fine)').matches) return;
  const lenis = new Lenis({
    lerp: 0.1,
    // Los saltos a anclas los anima Lenis (el scroll suave nativo lo cancelaría). Respeta el
    // scroll-padding de global.css, así que la cabecera pegajosa no tapa el destino.
    anchors: true,
    // Menú, visor y cualquier zona con scroll propio conservan la rueda nativa.
    prevent: (node) => !!node.closest?.('[popover], dialog, .pswp, [data-lenis-prevent]'),
  });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  // Con el visor abierto la página no debe moverse por detrás.
  new MutationObserver(() => {
    if (document.querySelector('.pswp')) lenis.stop();
    else lenis.start();
  }).observe(document.body, { childList: true });
}

type Kind = 'lines' | 'mask' | 'fade';

function kindOf(el: HTMLElement): Kind {
  const v = el.dataset.reveal;
  if (v === 'lines' || v === 'mask' || v === 'fade') return v;
  if (/^H[1-3]$/.test(el.tagName)) return 'lines';
  if (el.querySelector('img, video')) return 'mask';
  return 'fade';
}

/** Zona que se enmascara: el marco de la foto (no el pie), o el propio elemento. */
function maskTarget(el: HTMLElement) {
  return el.querySelector<HTMLElement>('.fig__frame, .mux-video') ?? el;
}

/**
 * Retraso del escalonado. Con un temporizador y no con `delay` de GSAP: las animaciones se
 * crean en pausa al arrancar y aquí solo se reproducen. Una animación creada en mitad de un
 * `ScrollTrigger.refresh()` la revierte GSAP y el elemento se quedaría oculto.
 */
function later(seconds: number, fn: () => void) {
  if (seconds > 0) setTimeout(fn, seconds * 1000);
  else fn();
}

function initReveals() {
  const items = gsap.utils.toArray<HTMLElement>('[data-reveal]');
  const play = new Map<HTMLElement, (delay: number) => void>();

  for (const el of items) {
    const kind = kindOf(el);

    if (kind === 'lines') {
      let tween: gsap.core.Tween | undefined;
      let done = false;
      // autoSplit vuelve a partir al cargar las fuentes y al cambiar el ancho.
      SplitText.create(el, {
        type: 'lines',
        mask: 'lines',
        linesClass: 'motion-line',
        autoSplit: true,
        onSplit(self) {
          gsap.set(el, { autoAlpha: 1 });
          tween = gsap.fromTo(
            self.lines,
            { yPercent: 105 },
            { yPercent: 0, duration: 1.3, stagger: 0.1, paused: !done },
          );
          if (done) tween.progress(1);
          return tween;
        },
      });
      play.set(el, (delay) =>
        later(delay, () => {
          done = true;
          tween?.play();
        }),
      );
      continue;
    }

    if (kind === 'mask') {
      const frame = maskTarget(el);
      const media = frame.querySelector<HTMLElement>('img, video');
      const rest = [...el.children].filter((c) => c !== frame && !c.contains(frame));
      // Las fotos con parallax ya tienen su propia escala: no se tocan aquí.
      const settle = media && !el.closest('[data-parallax]');
      gsap.set(el, { autoAlpha: 1 });
      const tl = gsap.timeline({ paused: true });
      tl.fromTo(
        frame,
        { clipPath: 'inset(100% 0% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.4, ease: 'expo.inOut', clearProps: 'clipPath' },
      );
      if (settle) {
        // Sin la transición CSS del zoom mientras GSAP la escala; al acabar vuelve el zoom.
        tl.fromTo(
          media,
          { scale: 1.08, transition: 'none' },
          { scale: 1, duration: 1.8, clearProps: 'transform,transition' },
          0,
        );
      }
      if (rest.length) {
        tl.fromTo(
          rest,
          { autoAlpha: 0, y: 12 },
          { autoAlpha: 1, y: 0, duration: 1, clearProps: 'visibility,opacity,transform' },
          0.6,
        );
      }
      play.set(el, (delay) => later(delay, () => tl.play()));
      continue;
    }

    const tween = gsap.fromTo(
      el,
      { autoAlpha: 0, y: 24 },
      { autoAlpha: 1, y: 0, paused: true, clearProps: 'transform' },
    );
    play.set(el, (delay) => later(delay, () => tween.play()));
  }

  ScrollTrigger.batch(items, {
    start: 'top 88%',
    once: true,
    onEnter: (batch) => batch.forEach((el, i) => play.get(el as HTMLElement)?.(i * 0.12)),
  });
}

function initParallax() {
  for (const el of gsap.utils.toArray<HTMLElement>('[data-parallax]')) {
    if (el.dataset.parallax === 'hero') {
      // Portada: el vídeo se queda atrás mientras la sección sale de pantalla.
      const media = el.querySelector<HTMLElement>(':scope > .mux-video');
      if (!media) continue;
      gsap.to(media, {
        yPercent: 18,
        ease: 'none',
        scrollTrigger: { trigger: el, start: 'top top', end: 'bottom top', scrub: true },
      });
      continue;
    }

    const img = el.querySelector<HTMLElement>('.fig__frame .sanity-img');
    if (!img) continue;
    // La escala deja margen (6 % por lado) para un recorrido de ±5 %.
    gsap.fromTo(
      img,
      { scale: 1.12, yPercent: -5 },
      {
        yPercent: 5,
        ease: 'none',
        scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true },
      },
    );
  }
}
