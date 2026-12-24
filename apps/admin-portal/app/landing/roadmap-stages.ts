export const stageIcons = ["database", "functions", "hub", "shield"] as const;

export type LearningPath = {
  name: string;
  stages: {
    order: number;
    title: string;
    intro: string;
    level: string;
    packageId: string;
    meta: string;
    entry: string;
  }[];
};
