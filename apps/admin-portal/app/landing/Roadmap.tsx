"use client";

import Link from "next/link";
import { useState } from "react";
import RelayIcon from "./RelayIcon";
import { roadmapStages } from "./roadmap-stages";

export default function Roadmap({ lessons }: { lessons?: (number | null)[] }) {
  const [selected, setSelected] = useState(0);
  const stage = roadmapStages[selected];

  return (
    <section className="relay-roadmap" id="roadmap" aria-labelledby="relay-roadmap-title">
      <div className="relay-roadmap-inner">
        <div className="relay-roadmap-heading">
          <span className="relay-label relay-accent">LỘ TRÌNH ĐÀO TẠO · TƯƠNG TÁC 3D</span>
          <h2 id="relay-roadmap-title">Lộ trình học từ nền tảng đến AI</h2>
          <p className="relay-label relay-muted">Chọn từng chặng để xem khóa học gợi ý</p>
        </div>
        <div className="relay-roadmap-grid">
          {roadmapStages.map(({ title, short, intro, level, icon }, index) => (
            <button
              type="button"
              className="relay-panel relay-stage"
              aria-pressed={selected === index}
              key={title}
              onClick={() => setSelected(index)}
              onPointerEnter={(event) => { if (event.pointerType === "mouse") setSelected(index); }}
              onPointerMove={(event) => {
                if (event.pointerType !== "mouse") return;
                const card = event.currentTarget;
                const bounds = card.getBoundingClientRect();
                card.style.setProperty("--relay-tilt-x", `${(0.5 - (event.clientY - bounds.top) / bounds.height) * 14}deg`);
                card.style.setProperty("--relay-tilt-y", `${((event.clientX - bounds.left) / bounds.width - 0.5) * 16}deg`);
              }}
              onPointerLeave={(event) => {
                event.currentTarget.style.removeProperty("--relay-tilt-x");
                event.currentTarget.style.removeProperty("--relay-tilt-y");
              }}
            >
              <span className="relay-stage-top"><span className="relay-label relay-chip relay-accent">Chặng {index + 1}</span><RelayIcon name={icon} /></span>
              <strong>{short}</strong>
              <span className="relay-muted">{intro}</span>
              <span className="relay-stage-meta relay-label">
                {lessons?.[index] != null && <span className="relay-accent">{lessons[index]} bài</span>}
                <span>{level}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="relay-panel relay-stage-detail">
          <div className="relay-stage-top">
            <span className="relay-label relay-accent">Chặng {selected + 1} · {stage.label}</span>
            <Link className="relay-button relay-primary relay-compact" href="/chat">
              Tư vấn lộ trình <RelayIcon name="north_east" />
            </Link>
          </div>
          <div aria-live="polite" aria-atomic="true">
            <h3>{stage.title}</h3>
            <p>{stage.description}</p>
            <p className="relay-label relay-accent">Khóa gợi ý: {stage.courses}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
