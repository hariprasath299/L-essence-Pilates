'use client';

import { useEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

// Motion layer for the landing page (Harry, 2026-07-20): GSAP ScrollTrigger
// storytelling over the verbatim-ported markup. Additive only — no copy, no
// markup, no at-rest styles change; with JS off or prefers-reduced-motion on,
// the page renders exactly as ported. Every entrance runs once (the page
// assembles as you read down); only the parallax and the progress hairline
// scrub. The masthead selector also matches a <video> so the hero footage
// Harry drops in later inherits the settle + parallax without edits.
const POSTER = '.masthead > .image-slot, .masthead > video';

export function HomeFx() {
  useEffect(() => {
    const scope = document.querySelector<HTMLElement>('.pg-home');
    if (!scope) return;

    const mm = gsap.matchMedia();

    mm.add('(prefers-reduced-motion: no-preference)', () => {
      // Count-up rewrites .stat-num text; snapshot to restore on unmount.
      const numerals = Array.from(scope.querySelectorAll<HTMLElement>('.stat-num'));
      const originals = numerals.map((el) => el.textContent ?? '');

      const ctx = gsap.context(() => {
        // — arrival: the first frame settles, the type takes its place —
        gsap
          .timeline({ defaults: { ease: 'power3.out' } })
          .from(POSTER, { scale: 1.05, duration: 2.6, ease: 'power2.out' }, 0)
          .from('.nav-over', { autoAlpha: 0, y: -14, duration: 0.9 }, 0.15)
          .from('.display .line', { autoAlpha: 0, y: 42, duration: 1.3 }, 0.3)
          .from('.hero .sub', { autoAlpha: 0, y: 28, duration: 1.0 }, 0.65)
          .from('.hero .row', { autoAlpha: 0, y: 21, duration: 0.9 }, 0.85);

        // — reading progress: one gold hairline, the only fixed chrome —
        gsap.to('.scroll-progress', {
          scaleX: 1,
          ease: 'none',
          scrollTrigger: { trigger: scope, start: 'top top', end: 'bottom bottom', scrub: 0.3 },
        });

        // — the masthead hands over: footage drifts slower than the page,
        //   the hero copy recedes into the scrim —
        gsap.to(POSTER, {
          yPercent: 12,
          ease: 'none',
          scrollTrigger: { trigger: '.masthead', start: 'top top', end: 'bottom top', scrub: true },
        });
        gsap.to('.hero', {
          autoAlpha: 0,
          yPercent: -16,
          ease: 'none',
          scrollTrigger: { trigger: '.masthead', start: 'top top', end: 'bottom 40%', scrub: true },
        });

        // — hairline seams draw themselves across as they arrive —
        gsap.utils.toArray<HTMLElement>('.rule').forEach((rule) => {
          gsap.from(rule, {
            scaleX: 0,
            transformOrigin: 'left center',
            duration: 1.2,
            ease: 'power3.inOut',
            scrollTrigger: { trigger: rule, start: 'top 92%', once: true },
          });
        });

        // — kickers announce each chapter —
        gsap.utils.toArray<HTMLElement>('.kicker').forEach((k) => {
          gsap.from(k, {
            autoAlpha: 0,
            y: 14,
            duration: 0.8,
            ease: 'power3.out',
            scrollTrigger: { trigger: k, start: 'top 88%', once: true },
          });
        });

        // — the studio, by the numbers: tabular numerals count up in place —
        const statsTl = gsap.timeline({
          scrollTrigger: { trigger: '.stats', start: 'top 82%', once: true },
        });
        numerals.forEach((el, i) => {
          const end = parseInt(el.textContent ?? '0', 10);
          const counter = { n: 0 };
          el.textContent = '0';
          statsTl.to(
            counter,
            {
              n: end,
              duration: 1.4,
              ease: 'power2.out',
              onUpdate() {
                el.textContent = String(Math.round(counter.n));
              },
            },
            i * 0.12,
          );
        });
        statsTl.from(
          '.stat-label',
          { autoAlpha: 0, y: 14, duration: 0.8, stagger: 0.12, ease: 'power3.out' },
          0.1,
        );

        // — column chapters rise in sequence; the drawn column rules grow
        //   top-down alongside (via the --colrule variable on ::before/::after) —
        gsap.utils.toArray<HTMLElement>('.cols').forEach((cols) => {
          gsap.from(cols.children, {
            autoAlpha: 0,
            y: 28,
            duration: 1,
            stagger: 0.14,
            ease: 'power3.out',
            scrollTrigger: { trigger: cols, start: 'top 80%', once: true },
          });
          gsap.fromTo(
            cols,
            { '--colrule': 0 },
            {
              '--colrule': 1,
              duration: 1.6,
              ease: 'power3.inOut',
              scrollTrigger: { trigger: cols, start: 'top 80%', once: true },
            },
          );
        });

        // — spring coils snap in one by one (the signature mark earns the
        //   page's one springy ease) —
        gsap.utils.toArray<HTMLElement>('.springs').forEach((row) => {
          gsap
            .timeline({ scrollTrigger: { trigger: row, start: 'top 85%', once: true } })
            .from(row.querySelectorAll('.spring'), {
              scale: 0,
              autoAlpha: 0,
              duration: 0.45,
              ease: 'back.out(2.5)',
              stagger: 0.09,
            })
            .from(row.querySelector('.lbl'), { autoAlpha: 0, x: -8, duration: 0.5 }, '-=0.2');
        });

        // — offer band, studio split, close, footer: quiet rises; the plate
        //   photograph alone drifts against the scroll —
        gsap.utils.toArray<HTMLElement>('.offer-band, .close, .foot-grid').forEach((section) => {
          gsap.from(section.children, {
            autoAlpha: 0,
            y: 21,
            duration: 0.9,
            stagger: 0.1,
            ease: 'power3.out',
            scrollTrigger: { trigger: section, start: 'top 82%', once: true },
          });
        });
        gsap.from('.split-copy > *', {
          autoAlpha: 0,
          y: 28,
          duration: 1,
          stagger: 0.12,
          ease: 'power3.out',
          scrollTrigger: { trigger: '.split', start: 'top 78%', once: true },
        });
        gsap.fromTo(
          '.split-figure',
          { y: 36 },
          {
            y: -36,
            ease: 'none',
            scrollTrigger: { trigger: '.split', start: 'top bottom', end: 'bottom top', scrub: true },
          },
        );
        gsap.from('.pg-home footer', {
          autoAlpha: 0,
          duration: 1,
          scrollTrigger: { trigger: 'footer', start: 'top 95%', once: true },
        });
      }, scope);

      return () => {
        ctx.revert();
        numerals.forEach((el, i) => {
          el.textContent = originals[i];
        });
      };
    });

    // Reduced motion: hold the hero footage on its first frame.
    mm.add('(prefers-reduced-motion: reduce)', () => {
      scope.querySelector<HTMLVideoElement>('.masthead > video')?.pause();
    });

    // Cormorant/Lora swap in late enough to move trigger positions.
    document.fonts?.ready.then(() => ScrollTrigger.refresh());

    return () => mm.revert();
  }, []);

  return <div className="scroll-progress" aria-hidden="true" />;
}
