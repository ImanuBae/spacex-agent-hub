"use client";

import Link from "next/link";
import { useState } from "react";
import RelayIcon from "./RelayIcon";
import { stageIcons, type LearningPath } from "./roadmap-stages";

import { ChatButton } from "../chat/ChatWidget";

export default function Roadmap({ paths = [] }: { paths?: LearningPath[] }) {
  const [selected, setSelected] = useState(0);
  const [direction, setDirection] = useState(0);
  const path = paths[direction];
  const stage = path?.stages[selected];
  if (!stage)
    return (
      <section id="roadmap" className="relay-roadmap">
        <Link href="/khoa-hoc">Khám phá các khóa học</Link>
      </section>
    );
  const draft = `lộ trình ${path.name} · chặng ${stage.order} · ${stage.title}?`;
  return (
    <section className="relay-roadmap" id="roadmap" aria-labelledby="relay-roadmap-title">
      <div className="relay-roadmap-inner">
        <div className="relay-roadmap-heading">
          <span className="relay-label relay-accent">LỘ TRÌNH ĐÀO TẠO · TƯƠNG TÁC 3D</span>
          <h2 id="relay-roadmap-title">Khám phá lộ trình học tập</h2>
          <p className="relay-label relay-muted">Các chặng gợi ý theo danh mục hiện có</p>
          <select
            aria-label="Mục tiêu học tập"
            value={direction}
            onChange={(e) => {
              setDirection(Number(e.target.value));
              setSelected(0);
            }}
          >
            {paths.map(({ name }, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="relay-roadmap-grid">
          {path.stages.map(({ title, intro, level, meta, packageId }, index) => (
            <button
              type="button"
              className="relay-panel relay-stage"
              aria-pressed={selected === index}
              key={packageId}
              onClick={() => setSelected(index)}

              onPointerMove={(event) => {
                if (event.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
                const card = event.currentTarget;
                const bounds = card.getBoundingClientRect();
                card.style.setProperty(
                  "--relay-tilt-x",
                  `${(0.5 - (event.clientY - bounds.top) / bounds.height) * 14}deg`,
                );
                card.style.setProperty(
                  "--relay-tilt-y",
                  `${((event.clientX - bounds.left) / bounds.width - 0.5) * 16}deg`,
                );
              }}
              onPointerLeave={(event) => {
                event.currentTarget.style.removeProperty("--relay-tilt-x");
                event.currentTarget.style.removeProperty("--relay-tilt-y");
              }}
            >
              <span className="relay-stage-top">
                <span className="relay-label relay-chip relay-accent">Chặng {path.stages[index].order}</span>
                <RelayIcon name={stageIcons[index % stageIcons.length]} />
              </span>
              <strong>{title}</strong>
              <span className="relay-muted">{intro}</span>
              <span className="relay-stage-meta relay-label">
                <span className="relay-accent">{meta.split(" · ")[0]}</span>
                <span>{level}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="relay-panel relay-stage-detail">
          <div className="relay-stage-top">
            <span className="relay-label relay-accent">
              Chặng {stage.order} · {stage.level}
            </span>
            <ChatButton className="relay-button relay-primary relay-compact" data-draft={"Tư vấn " + draft}>
              Tư vấn lộ trình <RelayIcon name="north_east" />
            </ChatButton>
          </div>
          <div aria-live="polite">
            <h3>{stage.title}</h3>
            <p>Đầu vào · {stage.entry}</p>
            <p>{stage.intro}</p>
            <p className="relay-label relay-accent">{stage.meta}</p>
            <div className="advisor-actions">
              <Link href={"/khoa-hoc/" + stage.packageId}>Xem chi tiết khóa học</Link>
              <ChatButton data-draft={"Tùy chỉnh " + draft}>Tùy chỉnh lộ trình cho tôi</ChatButton>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
