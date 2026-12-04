import Link from 'next/link';
import styles from './auth.module.css';

// app-view: 48px control floor on buttons and inputs (globals.css)
export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={`${styles.page} app-view`}>
      <main className={styles.frame}>
        <p className={styles.brand}>
          <Link href="/" style={{ textDecoration: 'none' }}>
            {"L'Essence Pilates"}
          </Link>
        </p>
        {children}
      </main>
    </div>
  );
}
