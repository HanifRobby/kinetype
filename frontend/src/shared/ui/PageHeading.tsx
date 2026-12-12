import styles from './PageHeading.module.css'

type PageHeadingProps = {
  eyebrow?: string
  title: string
  intro: string
}

export function PageHeading({ eyebrow, title, intro }: PageHeadingProps) {
  return (
    <div className={styles.heading}>
      {eyebrow && <span className={styles.eyebrow}>{eyebrow}</span>}
      <h1>{title}</h1>
      <p className={styles.intro}>{intro}</p>
    </div>
  )
}
