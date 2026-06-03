import React from 'react';
import Link from 'next/link';
import styles from './Footer.module.css';

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className={`${styles.container} container`}>
        <div className={styles.content}>
          <div className={styles.brand}>
            <Link href="/" className={styles.logo}>
              <span>Tech</span>Portal<span className={styles.dot}>.</span>
            </Link>
            <p className={styles.description}>
              探索技术前沿，融合人工智能。以零维护、高性能的架构打造极速的个人知识库与作品展示中心。
            </p>
          </div>

          <div className={styles.linksGroup}>
            <div className={styles.linksCol}>
              <h4 className={styles.colTitle}>导航</h4>
              <ul className={styles.colList}>
                <li><Link href="/">首页</Link></li>
                <li><Link href="/projects">项目展示</Link></li>
                <li><Link href="/blog">技术博客</Link></li>
              </ul>
            </div>

            <div className={styles.linksCol}>
              <h4 className={styles.colTitle}>联系我</h4>
              <ul className={styles.colList}>
                <li><a href="mailto:username@example.com">Email</a></li>
                <li><a href="https://github.com" target="_blank" rel="noopener noreferrer">GitHub</a></li>
                <li><a href="https://linkedin.com" target="_blank" rel="noopener noreferrer">LinkedIn</a></li>
              </ul>
            </div>
          </div>
        </div>

        <div className={styles.bottom}>
          <p className={styles.copyright}>
            © {currentYear} TechPortal. All Rights Reserved. Built with Next.js & Vanilla CSS.
          </p>
          <div className={styles.aiStatus}>
            <span className={styles.statusIndicator}></span>
            AI Assistant: <span className={styles.statusText}>路由感知流式问答已接入</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
