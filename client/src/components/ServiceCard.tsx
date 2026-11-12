import { useState } from "react";
import type { Service } from "../api/types";
import { ServiceModal } from "./ServiceModal";
import styles from "./ServiceCard.module.css";

export function ServiceCard({ service }: { service: Service }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <article className={styles.card}>
        <div>
          <p className={styles.id}>{service.serviceId}</p>
          <h2>{service.name}</h2>
          <p>{service.description}</p>
          <ul className={styles.tags}>
            {service.tags?.map((tag) => <li key={tag}>{tag}</li>)}
          </ul>
        </div>
        <button 
          type="button" 
          className={styles.link} 
          onClick={() => setIsOpen(true)}
          style={{ background: "none", border: "none", padding: 0, textAlign: "left", cursor: "pointer", font: "inherit" }}
        >
          Open service <span aria-hidden="true">→</span>
        </button>
      </article>

      {isOpen && <ServiceModal service={service} onClose={() => setIsOpen(false)} />}
    </>
  );
}
