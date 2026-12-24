// apps/admin-portal/app/dashboard/audit/page.tsx
"use client";

import { useState, useEffect } from "react";
import { getAuditLogs, type AuditLog } from "../../../lib/services/audit";
import { dateTime } from "../../../lib/services/classes";

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void getAuditLogs(controller.signal).then(logs => {
      if (!controller.signal.aborted) setLogs(logs);
    }).catch(error => {
      if (!controller.signal.aborted) setErrorMessage(error instanceof Error
        ? `Không thể tải nhật ký hệ thống: ${error.message}` : "Không thể tải nhật ký hệ thống.");
    }).finally(() => {
      if (!controller.signal.aborted) setIsLoading(false);
    });
    return () => controller.abort();
  }, []);

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      {/* Tiêu đề trang & Nút hành động */}
      <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-800">
            Nhật ký Hệ thống
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Theo dõi 100 sự kiện tiếp quản và trả hội thoại gần nhất.
          </p>
        </div>
        {errorMessage && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {errorMessage}
          </p>
        )}
      </section>

      {/* Bảng hiển thị danh sách Audit Log */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-800">
            Danh sách sự kiện ({logs.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-5 py-4">ID</th>
                <th className="px-5 py-4">Hành động</th>
                <th className="px-5 py-4">Người thực hiện</th>
                <th className="px-5 py-4">Thời gian</th>
                <th className="px-5 py-4">Chi tiết thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm text-slate-600">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-16 text-center text-slate-400 italic"
                  >
                    Đang tải nhật ký hệ thống...
                  </td>
                </tr>
              ) : errorMessage ? null : logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-16 text-center text-slate-400 italic"
                  >
                    Chưa có ghi nhận nhật ký hoạt động nào.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="px-5 py-4 font-medium text-slate-500">
                      #{log.id.slice(0, 8)}
                    </td>
                    <td className="px-5 py-4 font-semibold text-slate-800">
                      <span className="inline-flex items-center rounded-md bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                        {log.action === "mode.HUMAN" ? "Tiếp quản hội thoại" : "Trả hội thoại cho AI"}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-700">
                      {log.performedBy ?? "Tài khoản không còn trong danh bạ"}
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-500">
                      <time dateTime={log.createdAt}>{dateTime(log.createdAt)}</time>
                    </td>
                    <td className="px-5 py-4 text-slate-600">Hội thoại · {log.conversationId.slice(0, 8)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
