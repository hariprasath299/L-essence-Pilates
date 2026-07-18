import styles from './page.module.css';

// Phase 1 token proof — not a marketing page. Copy fragments are lifted
// verbatim from prototype/index.html so the system can be eyeballed against
// it side by side; the real pages arrive in Phases 4 and 7.
export default function TokenProof() {
  return (
    <main className={`wrap ${styles.proof}`}>
      <section className={styles.block}>
        <span className="kicker">The method</span>
        <h1 className={styles.display}>
          <span className={styles.line}>{'Strength, quietly built.'}</span>
        </h1>
        <p className={`${styles.sub} measure`}>
          {'Reformer Pilates in Northcote. Fifty minutes on the machine, twelve reformers, never a class you can hide in.'}
        </p>
      </section>

      <hr className="rule" />

      <section className={styles.block}>
        <h2 className={styles.colTitle}>{'The machine'}</h2>
        <p className={`${styles.body} justified measure`}>
          {'A reformer is a sprung carriage that glides on rails inside a timber frame, with a footbar at one end and straps at the other. You push, pull and hold against the springs’ resistance. It was designed by Joseph Pilates in 1914 and has barely needed changing since.'}
        </p>
        <div className={styles.row}>
          <a className="btn btn-primary" href="#intro">
            {'Book an intro class'}
          </a>
          <a className="btn btn-secondary" href="#intro">
            {'Sign in'}
          </a>
          <a className="btn btn-ghost" href="#intro">
            {'Not now'}
          </a>
        </div>
      </section>

      <hr className="rule" />

      <section className={styles.block} id="intro">
        <div className="card">
          <span className="kicker">Intro offer</span>
          <p className={`${styles.price} tnum`}>{'$45'}</p>
          <p className={styles.offer}>{'New here? Three classes, $45, valid 14 days.'}</p>
          <p className={styles.meta}>{'50 min · no experience assumed'}</p>
        </div>
      </section>

      <hr className="rule" />

      <footer className={styles.foot}>
        {'Design-token proof — Phase 1. The site itself arrives in later phases.'}
      </footer>
    </main>
  );
}
