import type { Service } from "../api/types";
import styles from "./ServiceCard.module.css";

export function ServiceCard({ service }: { service: Service }) {
  return (
    <article className={styles.card}>
      <div>
        <p className={styles.id}>{service.serviceId}</p>
        <h2>{service.name}</h2>
        <p>{service.description}</p>
        <ul className={styles.tags}>
          {service.tags?.map((tag) => <li key={tag}>{tag}</li>)}
        </ul>
      </div>
      <a className={styles.link} href={service.url}>Open service <span aria-hidden="true">→</span></a>
    </article>
  );
}
