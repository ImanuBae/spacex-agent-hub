import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InsightChart } from "../app/dashboard/components/InsightUI";

describe("accessible report charts", () => {
  it("renders stacked counts with the same values in the equivalent data table", () => {
    const html = renderToStaticMarkup(<InsightChart labels={["21/12"]} stacked series={[
      { name: "Đạt đủ", values: [6] }, { name: "Một phần", values: [3] }, { name: "Chưa xong", values: [1] },
    ]} />);
    expect(html).toContain("Bảng dữ liệu biểu đồ");
    expect(html).toContain("<td>6</td><td>3</td><td>1</td>");
    expect(html).not.toMatch(/NaN|Infinity/);
  });
  it("keeps a gap in the line where a day has no measured denominator", () => {
    const html = renderToStaticMarkup(<InsightChart labels={["19/12", "20/12", "21/12"]} line series={[{ name: "Tỷ lệ", values: [80, null, 90] }]} />);
    const path = html.match(/<path[^>]+d="([^"]+)"/)?.[1] ?? "";
    expect(path.match(/M/g)).toHaveLength(2); expect(path).not.toContain("L");
    expect(html).toContain("—");
  });
  it("keeps zero distinct from missing data and offers keyboard targets for day selection", () => {
    const html = renderToStaticMarkup(<InsightChart labels={["20/12", "21/12"]} select={() => undefined} series={[{ name: "Bài", values: [0, null] }]} />);
    expect(html).toContain('role="button"'); expect(html).toContain('tabindex="0"');
    expect(html).toContain("<td>0</td>"); expect(html).toContain("<td>—</td>");
    expect(html).not.toMatch(/NaN|Infinity/);
  });
});
