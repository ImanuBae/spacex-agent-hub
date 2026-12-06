export const loadLearners = Array.from({ length: 50 }, (_, index) => {
  const suffix = String(index + 1).padStart(12, "0");
  return {
    id: `d4000000-0000-4000-8000-${suffix}`,
    learnerId: `d5000000-0000-4000-8000-${suffix}`,
    email: `python-load-${index + 1}@example.test`,
  };
});
