import { Link } from "react-router-dom";
import type { Service } from "../api/types";
import styles from "../styles/ServiceCard.module.css";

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
      <Link 
        to={`/service/${encodeURIComponent(service.serviceId)}`} 
        className={styles.link}
      >
        Open service <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}
